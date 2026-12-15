/**
 * The Book tab's server (docs/tasks/steering-book.md): pages and addresses, the marks against
 * main, the search, notes and their two bodies, the role table, the shot tables, and what the
 * routes refuse. Everything runs on fixtures: no test reads the real book or the real tables.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  bookHash,
  BOOK_TASK_LINE,
  fold,
  markRanges,
  parseBookHash,
  parseQuery,
  slugOf,
  sourceMarker,
  type BatchView,
  type NoteSource,
  type OutlineResponse,
  type PageView,
  type PicturesResponse,
  type SearchResponse,
  type ShelvesResponse,
} from '../src/shared/book.js';
import { buildApp } from '../src/server/app.js';
import {
  buildNote,
  buildRemarkBody,
  buildTaskBody,
  parseNotes,
  parseRemark,
  parseTaskBody,
  taskTitle,
  type NoteBody,
} from '../src/server/bodies.js';
import { checkNote, isLibraryPath } from '../src/server/book-api.js';
import { DEMO_BATCH, DEMO_PICTURE_PATH } from '../src/server/chat-fixtures.js';
import {
  createMemoryGitHub,
  demoSeed,
  SESSION_SHA,
  type MemoryGitHub,
} from '../src/server/fixtures.js';
import { makeDoc } from '../src/server/library.js';
import { changedHeadings, findPage, pageAt, pagesOf, roleFor } from '../src/server/shelf.js';
import { parseManifest, parseShotTable } from '../src/server/shots.js';

const NOW = new Date('2026-12-07T15:00:00Z');
const HOST = 'localhost:5180';
const ORIGIN = 'http://localhost:5180';
const LORE = 'docs/design-book/lore-and-setting.md';
const GAME = 'docs/design-book/game-design.md';
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

const README = readFileSync(new URL('../../../steering/README.md', import.meta.url), 'utf8');

/** The first ```markdown block after a heading of steering/README.md. */
function example(heading: string): string {
  const at = README.indexOf(heading);
  expect(at, heading).toBeGreaterThan(-1);
  const m = /```markdown\n([\s\S]*?)```/.exec(README.slice(at));
  if (m?.[1] === undefined) throw new Error(`no markdown example under ${heading}`);
  return m[1];
}

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

/** The demo's repository, with more files on main when a test brings its own. */
function setup(more: { allowedHosts?: string[]; files?: Record<string, string> } = {}) {
  const seed = demoSeed(NOW);
  Object.assign(seed.files, more.files ?? {});
  const gh: MemoryGitHub = createMemoryGitHub(seed, () => NOW);
  app = buildApp({
    github: gh,
    demo: true,
    now: () => NOW,
    cacheMs: 0,
    ...(more.allowedHosts === undefined ? {} : { allowedHosts: more.allowedHosts }),
  });
  return { app, gh };
}

const get = (a: FastifyInstance, url: string, headers: Record<string, string> = {}) =>
  a.inject({ method: 'GET', url, headers: { host: HOST, ...headers } });

const post = (a: FastifyInstance, url: string, payload: unknown) =>
  a.inject({
    method: 'POST',
    url,
    headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json' },
    payload: JSON.stringify(payload),
  });

async function json<T>(a: FastifyInstance, url: string): Promise<T> {
  const res = await get(a, url);
  expect(res.statusCode, `${url}: ${res.payload.slice(0, 300)}`).toBe(200);
  return res.json<T>();
}

const page = (a: FastifyInstance, path: string, slug = '', v = 'work') =>
  json<PageView>(a, `/api/book/page?v=${v}&path=${encodeURIComponent(path)}&slug=${slug}`);

const source = (s: Partial<NoteSource> = {}): NoteSource => ({
  sha: SHA,
  path: LORE,
  heading: ['The Unwritten', 'Husk'],
  from: 11,
  to: 11,
  ...s,
});

const note = (n: Partial<NoteBody> = {}): NoteBody => ({
  kind: 'note',
  text: 'Too kind. A Husk should not get a sentence of pity.',
  quote: 'A Husk is a shell that kept walking.',
  source: source(),
  ...n,
});

// ---------------------------------------------------------------------------------------------

describe('pages and addresses', () => {
  const doc = makeDoc(
    'docs/design-book/x.md',
    'sha',
    [
      '# The file',
      '',
      'Before any section.',
      '',
      '## 2.1 The Fountain of Bowls',
      '',
      'Water.',
      '',
      '### Séfer',
      '',
      'A book.',
      '',
      '## Notes',
      '',
      'One.',
      '',
      '## Notes',
      '',
      'Two.',
    ].join('\n'),
  );

  it('cuts a file into one page per ## section, with the text before the first as the first', () => {
    const { pages } = pagesOf(doc);
    expect(pages.map((p) => [p.slug, p.title, p.from, p.to])).toEqual([
      ['top', '', 1, 4],
      ['2-1-the-fountain-of-bowls', '2.1 The Fountain of Bowls', 5, 12],
      ['notes', 'Notes', 13, 16],
      ['notes-2', 'Notes', 17, 19],
    ]);
  });

  it('gives a file without sections one page', () => {
    const { pages } = pagesOf(makeDoc('docs/design/a.md', 's', '# Only\n\nText.\n'));
    expect(pages).toHaveLength(1);
    expect(pages[0]?.slug).toBe('top');
  });

  it('makes slugs from titles, accents aside', () => {
    expect(slugOf('2.1 The Fountain of Bowls')).toBe('2-1-the-fountain-of-bowls');
    expect(slugOf('Séfer & Writ')).toBe('sefer-writ');
    expect(slugOf('—')).toBe('section');
  });

  it('opens the page a sub-heading is on, at that heading', () => {
    const got = findPage(doc, 'sefer');
    expect(got.page.slug).toBe('2-1-the-fountain-of-bowls');
    expect(got.anchor).toBe(9);
    expect(got.missing).toBe(false);
  });

  it('says so when a heading is gone, and shows the first page', () => {
    const got = findPage(doc, 'no-such-heading');
    expect(got.missing).toBe(true);
    expect(got.page.slug).toBe('top');
  });

  it('finds the page of a line', () => {
    expect(pageAt(doc, 11).slug).toBe('2-1-the-fountain-of-bowls');
    expect(pageAt(doc, 19).slug).toBe('notes-2');
  });

  it('writes an address and reads it back', () => {
    const a = {
      path: LORE,
      slug: 'the-unwritten',
      pictures: null,
      line: 11,
      query: 'kept "a shell"',
    };
    const hash = bookHash(a);
    expect(hash.startsWith(`#book/${LORE}/the-unwritten?l=11&q=`)).toBe(true);
    expect(parseBookHash(hash)).toEqual(a);
    expect(parseBookHash('#book')).toEqual({
      path: null,
      slug: null,
      pictures: null,
      line: null,
      query: '',
    });
    expect(parseBookHash('#book/pictures/husks')?.pictures).toBe('husks');
    expect(parseBookHash('#book/pictures')?.pictures).toBe('');
    expect(parseBookHash('#/board/12')).toBeNull();
    // A file in a folder of the design system: the path ends at the file, the slug follows.
    expect(
      parseBookHash('#book/docs/design-system/components/Button/README.md/states'),
    ).toMatchObject({
      path: 'docs/design-system/components/Button/README.md',
      slug: 'states',
    });
  });

  it('serves a page by its address, with its neighbours', async () => {
    const { app: a } = setup();
    const p = await page(a, GAME, 'combat');
    expect(p).toMatchObject({
      path: GAME,
      shelf: 'book',
      heading: 'Combat',
      slug: 'combat',
      missing: false,
    });
    expect(p.prev?.slug).toBe('vision-pillars');
    expect(p.next?.slug).toBe('open-questions');
    expect(p.html).toContain('Rooms are fought one at a time.');
    expect(p.html).not.toContain('Whether the room banner');
    // A heading inside the page opens the page at it.
    const husk = await page(a, GAME, 'husk');
    expect(husk.slug).toBe('combat');
    expect(husk.anchor).toBeGreaterThan(husk.from);
    const gone = await page(a, GAME, 'was-here-once');
    expect(gone.missing).toBe(true);
    expect(gone.index).toBe(0);
  });

  it('lists the shelves, the design system among them', async () => {
    const { app: a } = setup();
    const s = await json<ShelvesResponse>(a, '/api/book/shelves');
    const files = (id: string) => s.shelves.find((x) => x.id === id)?.files.map((f) => f.path);
    expect(files('book')?.slice(0, 3)).toEqual(['docs/design-book/README.md', GAME, LORE]);
    expect(files('system')).toEqual([
      'docs/design-system/README.md',
      'docs/design-system/tokens.json',
      'docs/design-system/components/Button/README.md',
    ]);
    expect(files('rules')).toContain('docs/design/combat.md');
    expect(s.batches).toEqual([{ id: 'husks', title: expect.any(String) as string, pictures: 3 }]);
    expect(s.versions.map((v) => v.key)).toEqual(['work', 'main']);
  });

  it('shows tokens.json as swatches and a page of the design system as text', async () => {
    const { app: a } = setup();
    const tokens = await page(a, 'docs/design-system/tokens.json');
    expect(tokens.swatches.map((x) => x.name)).toEqual([
      'hollow-light',
      'hollow-deep',
      'spark-amber',
    ]);
    const button = await page(a, 'docs/design-system/components/Button/README.md', 'states');
    expect(button.html).toContain('Raised, pressed, disabled.');
    expect(button.role).toBe('art');
  });
});

// ---------------------------------------------------------------------------------------------

describe('the page as HTML', () => {
  const DIRTY = [
    '# Dirty',
    '',
    '## Section',
    '',
    '<script>alert(1)</script>',
    '',
    '<div onclick="x()">raw</div>',
    '',
    '[click](javascript:alert(1))',
    '',
    '![far](https://example.com/x.png)',
    '',
    '![near: a husk](media/art-09-husk-concept-sheet.png)',
    '',
    '[the lore](lore-and-setting.md#husk) and [code](../../apps/client/src/main.ts)',
    '',
  ].join('\n');

  async function dirty(): Promise<string> {
    const { app: a } = setup({ files: { 'docs/design-book/dirty.md': DIRTY } });
    return (await page(a, 'docs/design-book/dirty.md', 'section', 'main')).html;
  }

  it('shows a script tag and raw HTML as text, never as markup', async () => {
    const html = await dirty();
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toMatch(/<div/i);
    expect(html).not.toMatch(/<[^>]+\sonclick=/i);
  });

  it('drops a javascript: link', async () => {
    const html = await dirty();
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).toContain('click');
  });

  it('never loads a remote picture', async () => {
    const html = await dirty();
    expect(html).not.toMatch(/<img[^>]+example\.com/);
    expect(html).not.toMatch(/src="https?:/);
  });

  it('serves a picture of the library from this server, at the page’s commit, pixelated', async () => {
    const html = await dirty();
    const img = /<img[^>]*>/.exec(html)?.[0] ?? '';
    expect(img).toContain('class="pixel"');
    expect(img).toMatch(
      /src="api\/book\/picture\?ref=[0-9a-f]{40}&amp;path=docs%2Fdesign-book%2Fmedia%2F/,
    );
    expect(img).toContain('loading="lazy"');
  });

  it('opens a link to another file of the Book in the Book, any other in a new tab', async () => {
    const html = await dirty();
    expect(html).toContain(`href="#book/${LORE}/husk"`);
    const code = /<a[^>]*apps\/client[^>]*>/.exec(html)?.[0] ?? '';
    expect(code).toMatch(
      /href="https:\/\/github\.com\/[^"]+\/blob\/[0-9a-f]{40}\/apps\/client\/src\/main\.ts"/,
    );
    expect(code).toContain('target="_blank"');
    expect(code).toContain('noopener');
  });
});

// ---------------------------------------------------------------------------------------------

describe('what is new since main', () => {
  it('marks a section whose text differs or that main does not have', () => {
    const main = makeDoc('a.md', 'm', '# A\n\n## One\n\nSame.\n\n## Two\n\nOld.\n');
    const work = makeDoc(
      'a.md',
      'w',
      '# A\n\n## One\n\nSame.\n\n## Two\n\nNew.\n\n## Three\n\nAdded.\n',
    );
    expect([...changedHeadings(work, main)].map((h) => h.title)).toEqual(['A', 'Two', 'Three']);
    expect(changedHeadings(work, makeDoc('a.md', 'w', work.text)).size).toBe(0);
    // A file main does not have: all of it.
    expect(changedHeadings(work, undefined).size).toBe(4);
  });

  it('marks the files, headings and pages of the session’s work, and nothing on main', async () => {
    const { app: a } = setup();
    const s = await json<ShelvesResponse>(a, '/api/book/shelves?v=work');
    expect(s.compares).toBe(true);
    const book = s.shelves.find((x) => x.id === 'book')?.files ?? [];
    expect(book.find((f) => f.path === LORE)?.changed).toBeGreaterThan(0);
    expect(book.find((f) => f.path === GAME)?.changed).toBe(0);

    const outline = await json<OutlineResponse>(a, `/api/book/outline?v=work&path=${LORE}`);
    const marks = Object.fromEntries(outline.outline.map((o) => [o.title, o.changed]));
    expect(marks).toEqual({ 'The Unwritten': true, Husk: false, 'The haze-bank': true });

    expect((await page(a, LORE, 'the-unwritten')).changed).toBe(true);
    expect((await page(a, GAME, 'combat')).changed).toBe(false);

    const main = await json<ShelvesResponse>(a, '/api/book/shelves?v=main');
    expect(main.compares).toBe(false);
    expect(main.shelves.flatMap((x) => x.files).every((f) => f.changed === 0)).toBe(true);
    expect((await page(a, LORE, 'the-unwritten', 'main')).changed).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------

describe('search', () => {
  const find = (a: FastifyInstance, q: string, more = '') =>
    json<SearchResponse>(a, `/api/book/search?q=${encodeURIComponent(q)}${more}`);
  const paths = (r: SearchResponse) =>
    r.groups.flatMap((g) => g.hits.map((h) => `${h.path}#${h.slug}`));

  it('reads words and quoted phrases, case and accents aside', () => {
    expect(parseQuery('  Husk  "Room Banner" husk')).toEqual(['husk', 'room banner']);
    expect(fold('Séfer ÉCRIT')).toBe('sefer ecrit');
    expect(markRanges('The Séfer and the sefer', ['sefer'])).toEqual([
      [4, 9],
      [18, 23],
    ]);
  });

  it('finds the sections that hold every word, wherever each stands in the section', async () => {
    const { app: a } = setup();
    // "telegraph" and "far edge" stand on different lines of the Husk section.
    const r = await find(a, 'telegraph edge shell');
    expect(paths(r)).toEqual([`${GAME}#combat`]);
    expect(r.groups[0]?.hits[0]?.trail).toEqual(['Game design', 'Combat', 'Enemies', 'Husk']);
    // A word no section has beside the others: nothing.
    expect(paths(await find(a, 'telegraph haze-bank'))).toEqual([]);
  });

  it('takes a quoted phrase exactly', async () => {
    const { app: a } = setup();
    expect(paths(await find(a, '"kept walking"'))).toEqual([`${LORE}#the-unwritten`]);
    expect(paths(await find(a, '"walking kept"'))).toEqual([]);
    // The same two words unquoted are found wherever they stand.
    expect(paths(await find(a, 'walking kept'))).toContain(`${LORE}#the-unwritten`);
  });

  it('ignores case and accents', async () => {
    const { app: a } = setup({
      files: { 'docs/design/names.md': '# Names\n\n## Old Letters\n\nThe Séfer is a book.\n' },
    });
    for (const q of ['sefer', 'SÉFER', 'Sefer']) {
      expect(paths(await find(a, q, '&v=main')), q).toEqual(['docs/design/names.md#old-letters']);
    }
  });

  it('keeps to the shelves the chips leave on', async () => {
    const { app: a } = setup();
    const all = await find(a, 'husk');
    expect(new Set(all.groups.map((g) => g.shelf))).toEqual(new Set(['book', 'rules']));
    expect(all.pictures.length).toBeGreaterThan(0);
    const rules = await find(a, 'husk', '&shelves=rules');
    expect(rules.groups.map((g) => g.path)).toEqual(['docs/design/glossary.md']);
    expect(rules.pictures).toEqual([]);
    const pictures = await find(a, 'husk', '&shelves=pictures');
    expect(pictures.groups).toEqual([]);
    expect(pictures.pictures.map((p) => p.path)).toContain(DEMO_PICTURE_PATH);
  });

  it('gives each hit the line to open at, on the page that holds it', async () => {
    const { app: a } = setup();
    const r = await find(a, 'haze-bank');
    const hit = r.groups[0]?.hits[0];
    expect(hit).toMatchObject({ path: LORE, slug: 'the-unwritten' });
    const p = await page(a, LORE, hit?.slug ?? '');
    expect(hit?.line).toBeGreaterThanOrEqual(p.from);
    expect(hit?.line).toBeLessThanOrEqual(p.to);
    expect(hit?.text.toLowerCase()).toContain('haze-bank');
    // The page's blocks carry their lines, so the tab can scroll to it.
    expect(p.html).toMatch(/data-l="\d+"/);
    // The session's text is not on main.
    expect(paths(await find(a, 'haze-bank', '&v=main'))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------

describe('a note and its source', () => {
  it('writes a selection’s source with its lines and its commit', () => {
    expect(sourceMarker(source({ from: 120, to: 124 }))).toBe(
      `[[${LORE} → The Unwritten → Husk:120-124]] at ${SHA}`,
    );
    expect(sourceMarker(source())).toBe(`[[${LORE} → The Unwritten → Husk:11]] at ${SHA}`);
  });

  it('writes a heading’s and a picture’s source', () => {
    // A heading: its own line. A picture: the path alone.
    expect(sourceMarker(source({ heading: ['The Unwritten'], from: 3, to: 3 }))).toBe(
      `[[${LORE} → The Unwritten:3]] at ${SHA}`,
    );
    expect(
      sourceMarker(source({ path: DEMO_PICTURE_PATH, heading: [], from: null, to: null })),
    ).toBe(`[[${DEMO_PICTURE_PATH}]] at ${SHA}`);
  });

  it('checks a note from the page and gives it the role that owns the file', () => {
    const raw = { text: ' Why? ', quote: 'A Husk  is\na shell', source: source() };
    expect(checkNote(raw)).toEqual({
      kind: 'note',
      text: 'Why?',
      quote: 'A Husk is a shell',
      source: source(),
      role: 'lore',
    });
    expect(checkNote({ ...raw, role: 'design' })).toMatchObject({ role: 'design' });
    const picture = checkNote({
      kind: 'pick',
      text: '',
      quote: `${DEMO_BATCH}husk-walking-pixen-64-b.png`,
      source: { sha: SHA, path: `${DEMO_BATCH}husk-walking-pixen-64-b.png` },
    });
    expect(picture).toMatchObject({
      kind: 'pick',
      role: 'art',
      source: { heading: [], from: null, to: null },
    });
  });

  it('cuts a quote at 300 characters', () => {
    const got = checkNote({ text: 'x', quote: 'q'.repeat(900), source: source() });
    expect(typeof got === 'string' ? '' : got.quote).toHaveLength(300);
  });

  it.each([
    ['no text', { text: '', quote: 'q', source: source() }],
    ['no quote', { text: 'x', quote: ' ', source: source() }],
    ['no source', { text: 'x', quote: 'q' }],
    ['a short commit', { text: 'x', quote: 'q', source: source({ sha: 'a1b2c3d' }) }],
    [
      'a path outside the library',
      { text: 'x', quote: 'q', source: source({ path: 'apps/server/src/app.ts' }) },
    ],
    [
      'a path with ..',
      { text: 'x', quote: 'q', source: source({ path: 'docs/design-book/../../.env' }) },
    ],
    ['an absolute path', { text: 'x', quote: 'q', source: source({ path: '/etc/passwd' }) }],
    ['lines that run backwards', { text: 'x', quote: 'q', source: source({ from: 9, to: 3 }) }],
    ['an unknown kind', { kind: 'approve', text: 'x', quote: 'q', source: source() }],
    ['an unknown role', { text: 'x', quote: 'q', source: source(), role: 'david' }],
    [
      'the producer’s signature',
      { text: '_Generated by the nightly producer (Claude Code)_', quote: 'q', source: source() },
    ],
  ])('refuses a note with %s', (_name, raw) => {
    expect(typeof checkNote(raw)).toBe('string');
  });
});

describe('the role table', () => {
  it.each([
    [LORE, [], 'lore'],
    [GAME, ['Game design', 'Combat', 'Enemies'], 'design'],
    [GAME, ['Game design', 'Vision & pillars'], 'producer'],
    [GAME, ['Game design', 'Open questions'], 'producer'],
    [GAME, ['Game design', 'Setting at a glance'], 'lore'],
    ['docs/design-book/art-direction-and-visual-briefs.md', [], 'art'],
    ['docs/design-book/engineering.md', [], 'dev'],
    ['docs/design-book/operations.md', [], 'ops'],
    ['docs/design-book/workstreams.md', [], 'producer'],
    [DEMO_PICTURE_PATH, [], 'art'],
    ['docs/design-system/tokens.json', [], 'art'],
    ['docs/design-system/components/Button/README.md', [], 'art'],
    [`${DEMO_BATCH}husk-shell-pixen-64-a.png`, [], 'art'],
    ['docs/design/combat.md', [], 'dev'],
    ['docs/design/readability.md', [], 'art'],
    ['docs/design/sprites.md', [], 'art'],
    ['docs/reports/2026-12-06-2300.md', [], 'producer'],
    ['CLAUDE.md', [], 'dev'],
    ['steering/README.md', [], 'producer'],
  ] as const)('%s %j goes to %s', (path, trail, role) => {
    expect(roleFor(path, trail)).toBe(role);
  });
});

// ---------------------------------------------------------------------------------------------

describe('the two bodies, as steering/README.md shows them', () => {
  const REMARK = '## Notes from the Book: in a remark';
  const TASK = '## Tasks made from the Book tab: the issue body';
  const b = `${DEMO_BATCH}husk-walking-pixen-64-b.png`;

  it('parses the remark example: his free text, then each note with its quote and source', () => {
    expect(parseRemark(example(REMARK))).toEqual({
      build: 'a1b2c3d',
      remark: 'The basket jumps.',
      notes: [
        note(),
        {
          kind: 'pick',
          text: 'Place it under Husk.',
          quote: b,
          source: { sha: SHA, path: b, heading: [], from: null, to: null },
        },
      ],
      areas: ['art', 'lore'],
      kind: 'auto',
      howBad: 'auto',
      scope: 'auto',
      where: null,
    });
  });

  it('builds the remark example byte for byte from what it parses to', () => {
    const body = example(REMARK);
    expect(buildRemarkBody(parseRemark(body))).toBe(body);
  });

  it('parses the task example and builds it back byte for byte', () => {
    const body = example(TASK);
    const notes = parseTaskBody(body);
    expect(notes).toEqual([
      {
        kind: 'note',
        text: 'The telegraph is 30 ticks here and 24 in combat.md. Which one?',
        quote: 'Its telegraph lasts 30 ticks.',
        source: {
          sha: SHA,
          path: GAME,
          heading: ['Combat', 'Enemies', 'Husk'],
          from: 22,
          to: 23,
        },
      },
    ]);
    expect(buildTaskBody(notes ?? [])).toBe(body);
    expect(body.trimEnd().endsWith(BOOK_TASK_LINE)).toBe(true);
  });

  it('reads back whatever it writes: several lines, a pick without words, a remark without free text', () => {
    const notes: NoteBody[] = [
      note({ text: 'First line.\n\nA second paragraph, with a > in it.' }),
      note({
        kind: 'pick',
        text: '',
        quote: b,
        source: source({ path: b, heading: [], from: null, to: null }),
      }),
      note({
        kind: 'none',
        text: 'Too round.',
        quote: 'husk-shell',
        source: source({
          path: `${DEMO_BATCH}husk-shell-pixen-64-a.png`,
          heading: [],
          from: null,
          to: null,
        }),
      }),
      note({ kind: 'not', text: '' }),
    ];
    expect(parseNotes(notes.map(buildNote).join('\n\n'))).toEqual(notes);
    const body = buildRemarkBody({
      build: SHA.slice(0, 7),
      remark: '',
      notes,
      areas: ['lore'],
      kind: 'auto',
      howBad: 'auto',
      scope: 'auto',
      where: null,
    });
    const back = parseRemark(body);
    expect(back.remark).toBe('');
    expect(back.notes).toEqual(notes);
  });

  it('keeps a line of his that looks like a source from ending the note', () => {
    const tricky = note({ text: `See this:\n[[x.md]] at ${SHA}\nand then?` });
    const back = parseNotes(buildNote(tricky));
    expect(back).toHaveLength(1);
    expect(back[0]?.source).toEqual(tricky.source);
  });

  it('is not a Book task without its last line', () => {
    expect(parseTaskBody('### Needs\n\ndecision\n')).toBeNull();
    expect(parseTaskBody(buildNote(note()))).toBeNull();
  });

  it('titles a task by its note, a pick by its picture, several by their batch', () => {
    expect(
      taskTitle([note({ text: 'Why is the Husk pitied here at all, when it has no Name?' })], null),
    ).toBe('Why is the Husk pitied here at all,…');
    const pick = note({
      kind: 'pick',
      text: '',
      source: source({ path: b, heading: [], from: null, to: null }),
    });
    expect(taskTitle([pick], null)).toBe('Place husk-walking-pixen-64-b.png in the book');
    expect(taskTitle([pick, pick], 'husks')).toBe('Book pictures: my picks from husks');
  });
});

// ---------------------------------------------------------------------------------------------

describe('sending notes', () => {
  const raw = (more: Record<string, unknown> = {}) => ({
    kind: 'note',
    text: 'Too kind.',
    quote: 'A Husk is a shell that kept walking.',
    source: {
      sha: SESSION_SHA,
      path: LORE,
      heading: ['Lore and setting', 'The Unwritten', 'Husk'],
      from: 9,
      to: 9,
    },
    ...more,
  });

  it('files notes with a remark, in the README’s shape, and lists them beside their page', async () => {
    const { app: a, gh } = setup();
    const res = await post(a, '/api/remarks', {
      build: 'a1b2c3d',
      text: 'And one more thing.',
      notes: [raw()],
    });
    expect(res.statusCode, res.payload).toBe(201);
    const issue = await gh.getIssue(res.json<{ number: number }>().number);
    const back = parseRemark(issue.body);
    expect(back.build).toBe(SESSION_SHA.slice(0, 7));
    expect(back.remark).toBe('And one more thing.');
    expect(back.areas).toEqual(['lore']);
    expect(back.notes).toEqual([
      {
        kind: 'note',
        text: 'Too kind.',
        quote: 'A Husk is a shell that kept walking.',
        source: {
          sha: SESSION_SHA,
          path: LORE,
          heading: ['Lore and setting', 'The Unwritten', 'Husk'],
          from: 9,
          to: 9,
        },
      },
    ]);
    expect(issue.labels).toEqual(expect.arrayContaining(['steer:remark', 'triage:new']));
    // The open note shows in the margin of its page, and of no other.
    const p = await page(a, LORE, 'the-unwritten');
    expect(p.notes.map((n) => n.number)).toEqual([issue.number]);
    expect((await page(a, GAME, 'combat')).notes).toEqual([]);
  });

  it('files notes alone: the remark needs no other text then', async () => {
    const { app: a, gh } = setup();
    const res = await post(a, '/api/remarks', { build: 'a1b2c3d', notes: [raw()] });
    expect(res.statusCode, res.payload).toBe(201);
    const issue = await gh.getIssue(res.json<{ number: number }>().number);
    expect(issue.title).toBe('Remark: Too kind.');
    expect(parseRemark(issue.body).notes).toHaveLength(1);
    expect((await post(a, '/api/remarks', { build: 'a1b2c3d', notes: [] })).statusCode).toBe(400);
  });

  it('makes a task: one issue with the owner’s role label and agent:ready', async () => {
    const { app: a, gh } = setup();
    const res = await post(a, '/api/book/task', { notes: [raw()] });
    expect(res.statusCode, res.payload).toBe(201);
    const issue = await gh.getIssue(res.json<{ number: number }>().number);
    expect(issue.labels).toEqual(['role:lore', 'agent:ready']);
    expect(issue.title).toBe('Too kind.');
    expect(parseTaskBody(issue.body)?.[0]?.source.path).toBe(LORE);
    // Another role, when he says so.
    const other = await post(a, '/api/book/task', { notes: [raw()], role: 'design' });
    expect((await gh.getIssue(other.json<{ number: number }>().number)).labels).toContain(
      'role:design',
    );
    expect((await post(a, '/api/book/task', { notes: [raw()], role: 'nobody' })).statusCode).toBe(
      400,
    );
    expect((await post(a, '/api/book/task', { notes: [] })).statusCode).toBe(400);
  });

  it('makes one task from several picks, and the picks then show as picked', async () => {
    const { app: a, gh } = setup();
    const b = `${DEMO_BATCH}husk-walking-pixen-64-b.png`;
    const picks = [
      { kind: 'pick', text: '', quote: b, source: { sha: SESSION_SHA, path: b } },
      {
        kind: 'none',
        text: 'A walnut.',
        quote: 'husk-shell',
        source: { sha: SESSION_SHA, path: `${DEMO_BATCH}husk-shell-pixen-64-a.png` },
      },
    ];
    const res = await post(a, '/api/book/task', { notes: picks, batch: 'husks' });
    expect(res.statusCode, res.payload).toBe(201);
    const issue = await gh.getIssue(res.json<{ number: number }>().number);
    expect(issue.title).toBe('Book pictures: my picks from husks');
    expect(issue.labels).toEqual(['role:art', 'agent:ready']);
    expect(issue.body).toContain('Pick this picture.');
    expect(issue.body).toContain('None of these pictures is right. A walnut.');
    const batch = await json<BatchView>(a, '/api/book/batch?id=husks');
    const picked = batch.shots
      .flatMap((s) => s.candidates)
      .filter((c) => c.state === 'picked')
      .map((c) => c.path);
    expect(picked).toEqual([b]);
  });

  it('refuses what may not be public, before anything is posted', async () => {
    const { app: a, gh } = setup({ allowedHosts: [HOST, 'steer.playtest.example'] });
    const before = (await gh.listIssues({ state: 'open' })).length;
    const bad = [
      raw({ text: 'It is on steer.playtest.example now.' }),
      raw({ text: 'The server is 203.0.113.7.' }),
      raw({ text: 'x', quote: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789' }),
    ];
    for (const n of bad) {
      for (const [url, payload] of [
        ['/api/book/check', { notes: [n] }],
        ['/api/book/task', { notes: [n] }],
        ['/api/remarks', { build: 'a1b2c3d', text: 'Fine.', notes: [n] }],
      ] as const) {
        const res = await a.inject({
          method: 'POST',
          url,
          headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json' },
          payload: JSON.stringify(payload),
        });
        expect(res.statusCode, `${url} ${res.payload}`).toBe(422);
        expect(res.json<{ code: string; problems: unknown[] }>().problems.length).toBeGreaterThan(
          0,
        );
        // The refusal names the kind of thing, never the thing.
        expect(res.payload).not.toContain('203.0.113.7');
        expect(res.payload).not.toContain('ghp_');
      }
    }
    expect((await gh.listIssues({ state: 'open' })).length).toBe(before);
    expect((await post(a, '/api/book/check', { notes: [raw()] })).json()).toEqual({ ok: true });
  });
});

// ---------------------------------------------------------------------------------------------

describe('the shot tables', () => {
  it('reads a table: number, shot, source, files, verdict', () => {
    const t = parseShotTable(
      [
        '# Art job book-raft: the Raft',
        '',
        '| # | Shot | Source | Tool, size | Files | Verdict |',
        '|---|---|---|---|---|---|',
        '| 1 | **raft-waking** | L 2.1 | pro 344x192 | `raft-waking-pro-344x192-a/b.png` | b is the one |',
        '| 2 | the bowls | lore → The Fountain of Bowls; G Husk | pixen 64 | `bowls-pixen-64-a.png`, `bowls-pixen-64-b.png` | a\\|b both fine |',
      ].join('\n'),
    );
    expect(t.title).toBe('book-raft: the Raft');
    expect(t.skipped).toBe(0);
    expect(t.rows).toEqual([
      {
        n: '1',
        name: 'raft-waking',
        source: 'L 2.1',
        verdict: 'b is the one',
        files: ['raft-waking-pro-344x192-a.png', 'raft-waking-pro-344x192-b.png'],
      },
      {
        n: '2',
        name: 'the bowls',
        source: 'lore → The Fountain of Bowls; G Husk',
        verdict: 'a|b both fine',
        files: ['bowls-pixen-64-a.png', 'bowls-pixen-64-b.png'],
      },
    ]);
  });

  it('reads other column names and orders, and skips tables that are not shot tables', () => {
    const t = parseShotTable(
      [
        '| Tool | Cost |',
        '| --- | --- |',
        '| pixen | 1 |',
        '',
        '| Source | Beat (what it shows) | Picture |',
        '| :-- | :-: | --: |',
        '| G Combat | the banner | banner-pixen-128-a.png |',
      ].join('\n'),
    );
    expect(t.rows).toEqual([
      {
        n: '',
        name: 'the banner',
        source: 'G Combat',
        verdict: '',
        files: ['banner-pixen-128-a.png'],
      },
    ]);
    expect(t.skipped).toBe(0);
  });

  it('counts a broken row and keeps the rest', () => {
    const t = parseShotTable(
      [
        '| # | Shot | Source | Tool | Files | Verdict |',
        '|---|---|---|---|---|---|',
        '| 1 | one | L Husk | pixen | `one-pixen-64-a.png` | ok |',
        '| 2 | too few cells |',
        '| 3 |  | L Husk | pixen | | no name |',
        '| 4 | four | L Husk | `four-pixen-64-a.png`: fine |',
        '| 5 | five | L Husk | pixen | | |',
        'not a row at all',
      ].join('\n'),
    );
    // A row a cell or two short is read by its first columns; its files are looked for in the rest.
    expect(t.rows.map((r) => [r.name, r.source, r.files])).toEqual([
      ['one', 'L Husk', ['one-pixen-64-a.png']],
      ['four', 'L Husk', ['four-pixen-64-a.png']],
      ['five', 'L Husk', []],
    ]);
    expect(t.skipped).toBe(2);
  });

  it('makes nothing of a text without a table, or of a broken manifest', () => {
    expect(parseShotTable('# Notes\n\nNo table here.\n| not | a table\n')).toMatchObject({
      rows: [],
      skipped: 0,
    });
    expect(parseManifest('{ not json').size).toBe(0);
    expect(parseManifest('[1, 2]').size).toBe(0);
  });

  it('gives a section its candidates, each with the verdict the session wrote down', async () => {
    const { app: a } = setup();
    const p = await page(a, LORE, 'the-unwritten');
    expect(p.candidates.map((c) => c.path.split('/').pop())).toEqual([
      'husk-walking-pixen-64-a.png',
      'husk-walking-pixen-64-b.png',
      'husk-shell-pixen-64-a.png',
    ]);
    // The first is the very picture the book shows already.
    expect(p.candidates[0]?.state).toBe('placed');
    expect(p.candidates[1]).toMatchObject({
      state: null,
      verdict: expect.stringContaining('two eyes') as string,
    });
    // The other file the first shot names has its candidates too; a page no shot names has none.
    expect((await page(a, GAME, 'combat')).candidates).toHaveLength(2);
    expect((await page(a, GAME, 'open-questions')).candidates).toEqual([]);
  });

  it('shows a batch: contact sheet first, shots with their sections, the broken row counted', async () => {
    const { app: a } = setup();
    const batch = await json<BatchView>(a, '/api/book/batch?id=husks');
    expect(batch.contacts).toEqual([`${DEMO_BATCH}contact.png`]);
    expect(batch.shots.map((s) => [s.name, s.candidates.length])).toEqual([
      ['husk-walking', 2],
      ['husk-shell', 1],
    ]);
    expect(batch.shots[0]?.sections.map((s) => s.href)).toEqual([
      `#book/${LORE}/husk`,
      `#book/${GAME}/husk`,
    ]);
    expect(batch.skipped).toBe(1);
    expect(batch.role).toBe('art');
    expect((await get(a, '/api/book/batch?id=nope')).statusCode).toBe(404);
    const front = await json<PicturesResponse>(a, '/api/book/pictures');
    expect(front.placed.map((p) => p.path)).toEqual([DEMO_PICTURE_PATH]);
    expect(front.placed[0]?.href).toMatch(new RegExp(`^#book/${GAME}/combat\\?l=\\d+$`));
    expect(front.batches.map((x) => x.id)).toEqual(['husks']);
  });
});

// ---------------------------------------------------------------------------------------------

describe('what the routes refuse', () => {
  const PIC = encodeURIComponent(DEMO_PICTURE_PATH);

  /** A commit the server has read: the page's own. */
  async function known(a: FastifyInstance): Promise<string> {
    return (await page(a, LORE)).version.sha;
  }

  it('only knows paths the library could hold', () => {
    expect(isLibraryPath(LORE)).toBe(true);
    expect(isLibraryPath(DEMO_PICTURE_PATH)).toBe(true);
    expect(isLibraryPath('docs/design-system/tokens.json')).toBe(true);
    expect(isLibraryPath(`${DEMO_BATCH}contact.png`)).toBe(true);
    for (const path of [
      'apps/steering/src/server/app.ts',
      '.env',
      'docs/design-book/../../.env',
      '/etc/passwd',
      'docs\\design-book\\lore-and-setting.md',
      'docs/design-book/media/x.svg',
      'steering/config.json',
    ]) {
      expect(isLibraryPath(path), path).toBe(false);
    }
  });

  it.each([
    ['a path with ..', 'docs/design-book/../../.env', 400],
    ['an encoded ..', 'docs/design-book/%2e%2e/%2e%2e/.env', 400],
    ['an absolute path', '/etc/passwd', 400],
    ['a backslash path', 'docs\\design-book\\..\\x.md', 400],
    ['no path', '', 400],
    ['a path outside the library', 'apps/steering/package.json', 404],
    ['the config the app writes', 'steering/config.json', 404],
    ['a file the library does not hold', 'docs/design-book/nope.md', 404],
  ])('refuses %s on every route that takes one', async (_name, path, status) => {
    const { app: a } = setup();
    const sha = await known(a);
    const p = path.includes('%') ? path : encodeURIComponent(path);
    for (const url of [
      `/api/book/page?path=${p}`,
      `/api/book/outline?path=${p}`,
      `/api/book/source?ref=${sha}&path=${p}`,
      `/api/book/picture?ref=${sha}&path=${p}`,
      `/api/chat/source?ref=${sha}&path=${p}`,
      `/api/chat/picture?ref=${sha}&path=${p}`,
    ]) {
      const res = await get(a, url);
      expect(res.statusCode, url).toBe(status);
      expect(res.headers['content-type'], url).toContain('application/json');
    }
  });

  it.each([
    ['a branch name', 'main'],
    ['a short hash', 'a1b2c3d'],
    ['something that is no hash', '../../etc'],
    ['an upper-case hash', 'A'.repeat(40)],
  ])('refuses %s as a picture’s or a source’s ref', async (_name, ref) => {
    const { app: a } = setup();
    await known(a);
    for (const url of [
      `/api/book/picture?ref=${encodeURIComponent(ref)}&path=${PIC}`,
      `/api/book/source?ref=${encodeURIComponent(ref)}&path=${LORE}`,
    ]) {
      expect((await get(a, url)).statusCode, url).toBe(400);
    }
  });

  it('refuses a commit it did not choose itself, even a real-looking one', async () => {
    const { app: a } = setup();
    await known(a);
    const unknown = 'f'.repeat(40);
    expect((await get(a, `/api/book/picture?ref=${unknown}&path=${PIC}`)).statusCode).toBe(404);
    expect((await get(a, `/api/book/source?ref=${unknown}&path=${LORE}`)).statusCode).toBe(404);
  });

  it.each([
    ['a branch that is not main', 'claude/session-x', 400],
    ['a short hash', 'a1b2c3d', 400],
    ['a traversal', '../main', 400],
    ['a commit that is not a build of main', 'e'.repeat(40), 404],
  ])('refuses %s as the version', async (_name, v, status) => {
    const { app: a } = setup();
    for (const url of [
      `/api/book/shelves?v=${encodeURIComponent(v)}`,
      `/api/book/page?v=${encodeURIComponent(v)}&path=${LORE}`,
      `/api/book/outline?v=${encodeURIComponent(v)}&path=${LORE}`,
      `/api/book/search?v=${encodeURIComponent(v)}&q=husk`,
      `/api/book/pictures?v=${encodeURIComponent(v)}`,
      `/api/book/batch?v=${encodeURIComponent(v)}&id=husks`,
    ]) {
      expect((await get(a, url)).statusCode, url).toBe(status);
    }
  });

  it('reads a build of main when the picker names one', async () => {
    const { app: a, gh } = setup();
    const main = await gh.branchSha('main');
    const s = await json<ShelvesResponse>(a, `/api/book/shelves?v=${main ?? ''}`);
    expect(s.version).toMatchObject({ key: 'build', sha: main });
  });

  it('serves a picture with its blob as ETag, cached for good, and answers 304 to it', async () => {
    const { app: a } = setup();
    const sha = await known(a);
    for (const name of ['book', 'chat']) {
      const url = `/api/${name}/picture?ref=${sha}&path=${PIC}`;
      const res = await get(a, url);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable');
      const etag = res.headers.etag;
      expect(etag).toMatch(/^"[0-9a-f]{40}"$/);
      const again = await get(a, url, { 'if-none-match': String(etag) });
      expect(again.statusCode).toBe(304);
      expect(again.rawPayload.length).toBe(0);
      expect(again.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    }
    // A candidate under art/raw/book/ is served the same way.
    const candidate = await get(
      a,
      `/api/book/picture?ref=${sha}&path=${encodeURIComponent(`${DEMO_BATCH}husk-walking-pixen-64-b.png`)}`,
    );
    expect(candidate.statusCode).toBe(200);
    expect(candidate.headers.etag).toBeDefined();
    // Everything else the Book answers is never stored.
    expect((await get(a, `/api/book/page?path=${LORE}`)).headers['cache-control']).toBe('no-store');
  });

  it('needs a same-origin POST with a JSON body, like every other write', async () => {
    const { app: a } = setup();
    const res = await a.inject({
      method: 'POST',
      url: '/api/book/task',
      headers: {
        host: HOST,
        origin: 'https://elsewhere.example',
        'content-type': 'application/json',
      },
      payload: '{}',
    });
    expect(res.statusCode).toBe(403);
  });
});
