/**
 * The Book's shelves and pages (docs/tasks/steering-book.md): which files stand on which shelf,
 * a file cut into pages (one per `##` section), what differs from main, who owns a file, and the
 * libraries themselves, read once per commit and shared with the chat. Free of I/O but for
 * `createLibraries`.
 */
import { slugOf, type ShelfId, type Swatch, type VersionView } from '../shared/book.js';
import type { Role } from '../shared/types.js';
import type { GitHub } from './github.js';
import {
  buildLibrary,
  pictureBytes,
  type Doc,
  type Heading,
  type Library,
  type Picture,
} from './library.js';
import { pileOf, sessionIdOf } from './sessions.js';

// --- the libraries -----------------------------------------------------------------------------

/** Libraries held at once: main's, a session's, a build being read and one being replaced. */
const HELD = 4;

export interface Reading {
  key: 'main' | 'session';
  sha: string;
  label: string;
}

export interface Libraries {
  /** What can be read now: main, and the newest open session's branch when one waits. */
  readings(): Promise<{ main: Reading; session: Reading | null }>;
  /** The library at a commit, built on first use; the commit becomes one this server knows. */
  at(sha: string): Promise<Library>;
  /** The library at a commit this server has read, or null: an unknown ref is never built. */
  known(sha: string): Promise<Library | null>;
  /** A picture's bytes and blob at a commit this server has read, or null. */
  picture(
    sha: string,
    path: string,
  ): Promise<{ type: string; bytes: Uint8Array; blob: string } | null>;
  /** `work`, `main` or a commit of main's history: what the Book's picker may ask for. */
  version(v: string): Promise<{ version: VersionView; lib: Library; main: Library | null } | null>;
}

/** No main branch: nothing can be read. */
export class NoMain extends Error {
  constructor() {
    super('GitHub shows no main branch.');
  }
}

export function createLibraries(gh: GitHub): Libraries {
  const libraries = new Map<string, Promise<Library>>();
  let newest: Library | null = null;
  const seen = new Set<string>();

  async function at(sha: string): Promise<Library> {
    const held = libraries.get(sha);
    if (held !== undefined) {
      // The most recently used last.
      libraries.delete(sha);
      libraries.set(sha, held);
      return held;
    }
    const building = buildLibrary(gh, sha, newest).then((lib) => {
      newest = lib;
      return lib;
    });
    libraries.set(sha, building);
    building.catch(() => {
      if (libraries.get(sha) === building) libraries.delete(sha);
    });
    while (libraries.size > HELD) {
      const oldest = libraries.keys().next().value;
      if (oldest === undefined) break;
      libraries.delete(oldest);
    }
    seen.add(sha);
    return building;
  }

  async function readings(): Promise<{ main: Reading; session: Reading | null }> {
    const [mainSha, open] = await Promise.all([gh.branchSha('main'), gh.listPulls('open')]);
    if (mainSha === null) throw new NoMain();
    const top = pileOf(open).pop();
    const id = top === undefined ? null : sessionIdOf(top.head);
    return {
      main: { key: 'main', sha: mainSha, label: 'main' },
      session:
        top === undefined
          ? null
          : {
              key: 'session',
              sha: top.headSha,
              label: `${id === null ? `#${String(top.number)}` : `session ${id}`}, not yet taken in`,
            },
    };
  }

  return {
    readings,
    at,
    async known(sha) {
      return seen.has(sha) ? at(sha) : null;
    },
    async picture(sha, path) {
      if (!seen.has(sha)) return null;
      const lib = await at(sha);
      const blob = lib.pictures.get(path)?.sha;
      const found = await pictureBytes(gh, lib, path);
      return found === null || blob === undefined ? null : { ...found, blob };
    },
    async version(v) {
      const all = await readings();
      if (v === 'main' || (v === 'work' && all.session === null)) {
        const lib = await at(all.main.sha);
        return {
          version: { key: 'main', sha: all.main.sha, label: 'Taken in (main)' },
          lib,
          main: null,
        };
      }
      if (v === 'work' && all.session !== null) {
        const [lib, main] = await Promise.all([at(all.session.sha), at(all.main.sha)]);
        return {
          version: {
            key: 'work',
            sha: all.session.sha,
            label: `Latest work (${all.session.label})`,
          },
          lib,
          main,
        };
      }
      if (!/^[0-9a-f]{40}$/.test(v)) return null;
      const builds = await gh.listCommits('main', 30);
      if (!builds.some((c) => c.sha === v) && !seen.has(v)) return null;
      return {
        version: { key: 'build', sha: v, label: `Build ${v.slice(0, 7)}` },
        lib: await at(v),
        main: null,
      };
    },
  };
}

// --- shelves -----------------------------------------------------------------------------------

const BOOK = 'docs/design-book/';
/** The book's files in reading order; any other `.md` there follows, by name. */
const BOOK_ORDER = [
  'README.md',
  'game-design.md',
  'lore-and-setting.md',
  'art-direction-and-visual-briefs.md',
  'engineering.md',
  'operations.md',
  'workstreams.md',
];
const SYSTEM = 'docs/design-system/';
const TOKENS = `${SYSTEM}tokens.json`;
const RULES = 'docs/design/';
const RULE_FILES = ['CLAUDE.md', 'steering/README.md'];
const REPORTS = 'docs/reports/';
export const MEDIA = `${BOOK}media/`;

const flat = (path: string, prefix: string): boolean =>
  path.startsWith(prefix) && !path.slice(prefix.length).includes('/');

/** The shelf a file stands on, or null: the library holds it but the Book does not show it. */
export function shelfOf(path: string): ShelfId | null {
  if (flat(path, BOOK) && path.endsWith('.md')) return 'book';
  if (path === TOKENS || (path.startsWith(SYSTEM) && path.endsWith('.md'))) return 'system';
  if ((flat(path, RULES) && path.endsWith('.md')) || RULE_FILES.includes(path)) return 'rules';
  if (flat(path, REPORTS) && path.endsWith('.md')) return 'reports';
  return null;
}

/** A shelf's files in the order they are read. */
export function shelfFiles(lib: Library, shelf: ShelfId): string[] {
  const paths = [...lib.docs.keys()].filter((p) => shelfOf(p) === shelf);
  const name = (p: string): string => p.split('/').pop() ?? p;
  if (shelf === 'book') {
    const rank = (p: string): number => {
      const i = BOOK_ORDER.indexOf(name(p));
      return i === -1 ? BOOK_ORDER.length : i;
    };
    return paths.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }
  if (shelf === 'system') {
    // The brand book first, then the other top-level files, the tokens, then each component.
    const rank = (p: string): number =>
      p === `${SYSTEM}README.md` ? 0 : flat(p, SYSTEM) ? (p === TOKENS ? 2 : 1) : 3;
    return paths.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }
  if (shelf === 'rules') {
    const rank = (p: string): number => (p === 'CLAUDE.md' ? 0 : p.startsWith(RULES) ? 1 : 2);
    return paths.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }
  // Reports: newest first; the folder's README last.
  return paths.sort(
    (a, b) =>
      Number(name(a) === 'README.md') - Number(name(b) === 'README.md') || b.localeCompare(a),
  );
}

/** What a file is called on the shelf: its top heading, else its name. */
export function titleOf(doc: Doc): string {
  const top = doc.headings.find((h) => h.level === 1) ?? doc.headings[0];
  const name = doc.path.split('/').pop() ?? doc.path;
  if (doc.path.startsWith(REPORTS)) return name.replace(/\.md$/, '');
  if (doc.path.startsWith(`${SYSTEM}components/`) || doc.path.startsWith(`${SYSTEM}assets/`)) {
    return doc.path.slice(SYSTEM.length).replace(/\/README\.md$/, '');
  }
  return top?.title ?? name;
}

// --- pages -------------------------------------------------------------------------------------

export interface Page {
  index: number;
  /** '' for the file's first page (its text before the first `##`). */
  title: string;
  slug: string;
  from: number;
  to: number;
}

const paged = new WeakMap<Doc, { pages: Page[]; slugs: Map<Heading, string> }>();

/**
 * A file's pages and every heading's slug. A page is one `##` section; the text before the
 * first `##` is the first page; a `#` after it starts a page too. A file without a `##` is one
 * page. Slugs are unique in the file (`rooms`, `rooms-2`); the first page's is `top`.
 */
export function pagesOf(doc: Doc): { pages: Page[]; slugs: Map<Heading, string> } {
  const held = paged.get(doc);
  if (held !== undefined) return held;
  const slugs = new Map<Heading, string>();
  const used = new Map<string, number>([['top', 1]]);
  for (const h of doc.headings) {
    const base = slugOf(h.title);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    slugs.set(h, n === 1 ? base : `${base}-${String(n)}`);
  }
  const first = doc.headings.findIndex((h) => h.level === 2);
  const starts = first === -1 ? [] : doc.headings.filter((h, i) => i >= first && h.level <= 2);
  const pages: Page[] = [];
  const firstEnd = (starts[0]?.line ?? doc.lines.length + 1) - 1;
  // The first page: skipped only when the file opens with a `##` on its first line.
  if (firstEnd >= 1) pages.push({ index: 0, title: '', slug: 'top', from: 1, to: firstEnd });
  starts.forEach((h, i) => {
    pages.push({
      index: pages.length,
      title: h.title,
      slug: slugs.get(h) ?? 'section',
      from: h.line,
      to: (starts[i + 1]?.line ?? doc.lines.length + 1) - 1,
    });
  });
  if (pages.length === 0) pages.push({ index: 0, title: '', slug: 'top', from: 1, to: 1 });
  const out = { pages, slugs };
  paged.set(doc, out);
  return out;
}

/**
 * The page an address names: a page's own slug, or the slug of a heading on it (then `anchor`
 * is that heading's line). A slug the file does not have gives the first page, `missing`.
 */
export function findPage(
  doc: Doc,
  slug: string | null,
): { page: Page; missing: boolean; anchor: number | null } {
  const { pages, slugs } = pagesOf(doc);
  const first = pages[0] as Page;
  if (slug === null || slug === '' || slug === first.slug) {
    return { page: first, missing: false, anchor: null };
  }
  const own = pages.find((p) => p.slug === slug);
  if (own !== undefined) return { page: own, missing: false, anchor: null };
  for (const [h, s] of slugs) {
    if (s !== slug) continue;
    const page = pages.find((p) => p.from <= h.line && h.line <= p.to) ?? first;
    return { page, missing: false, anchor: h.line };
  }
  // A reference written by hand names a heading loosely: `2-1` for `2-1-the-fountain-of-bowls`.
  for (const loose of [(s: string) => s.startsWith(`${slug}-`), (s: string) => s.includes(slug)]) {
    for (const [h, s] of slugs) {
      if (!loose(s)) continue;
      const page = pages.find((p) => p.from <= h.line && h.line <= p.to) ?? first;
      return { page, missing: false, anchor: page.from === h.line ? null : h.line };
    }
  }
  return { page: first, missing: true, anchor: null };
}

/** The page a line is on. */
export function pageAt(doc: Doc, line: number): Page {
  const { pages } = pagesOf(doc);
  return pages.find((p) => p.from <= line && line <= p.to) ?? (pages[0] as Page);
}

const sectionText = (doc: Doc, h: Heading): string => doc.lines.slice(h.line - 1, h.end).join('\n');

/**
 * The headings of a file whose section differs from main's: the section under the same trail
 * there has other text, or there is none. `main` undefined: the file is new, all of it changed.
 */
export function changedHeadings(doc: Doc, main: Doc | undefined): Set<Heading> {
  const out = new Set<Heading>();
  if (main === undefined) {
    for (const h of doc.headings) out.add(h);
    return out;
  }
  if (main.sha === doc.sha) return out;
  const theirs = new Map<string, string[]>();
  for (const h of main.headings) {
    const key = h.trail.join('\u0000');
    theirs.set(key, [...(theirs.get(key) ?? []), sectionText(main, h)]);
  }
  for (const h of doc.headings) {
    const same = theirs.get(h.trail.join('\u0000'));
    if (same === undefined || !same.includes(sectionText(doc, h))) out.add(h);
  }
  return out;
}

/** Whether a page's text differs from main's page of the same name. */
export function pageChanged(doc: Doc, page: Page, main: Doc | undefined): boolean {
  if (main === undefined) return true;
  if (main.sha === doc.sha) return false;
  const text = doc.lines.slice(page.from - 1, page.to).join('\n');
  return !pagesOf(main).pages.some(
    (p) => p.title === page.title && main.lines.slice(p.from - 1, p.to).join('\n') === text,
  );
}

// --- who owns what -----------------------------------------------------------------------------

/**
 * The role a note about a file goes to: the one table for it (CLAUDE.md's ownership table).
 * The book by file, and in `game-design.md` by section; the design system and `art/` are art's;
 * `docs/design/` is dev's but for art's two files; the reports are the producer's.
 */
export function roleFor(path: string, trail: readonly string[] = []): Role {
  const name = path.split('/').pop() ?? path;
  if (path.startsWith(MEDIA) || path.startsWith(SYSTEM) || path.startsWith('art/')) return 'art';
  if (path.startsWith(BOOK)) {
    if (name === 'lore-and-setting.md') return 'lore';
    if (name === 'art-direction-and-visual-briefs.md') return 'art';
    if (name === 'engineering.md') return 'dev';
    if (name === 'operations.md') return 'ops';
    if (name === 'game-design.md') {
      const titles = trail.map((t) => t.toLowerCase());
      if (titles.some((t) => t.startsWith('setting at a glance'))) return 'lore';
      if (titles.some((t) => /^(vision (&|and) pillars|open questions)/.test(t))) return 'producer';
      return 'design';
    }
    return 'producer';
  }
  if (path.startsWith(RULES)) {
    return name === 'readability.md' || name === 'sprites.md' ? 'art' : 'dev';
  }
  if (path.startsWith(REPORTS) || path === 'steering/README.md') return 'producer';
  return 'dev';
}

// --- small things a page shows -----------------------------------------------------------------

/** `tokens.json` as swatches: every `{ name, value }` whose value is a colour. */
export function swatchesOf(text: string): Swatch[] {
  const out: Swatch[] = [];
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return out;
  }
  const walk = (v: unknown, depth: number): void => {
    if (depth > 8 || typeof v !== 'object' || v === null) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    if (
      typeof o.name === 'string' &&
      typeof o.value === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(o.value)
    ) {
      out.push({
        name: o.name,
        value: o.value.toLowerCase(),
        usage: typeof o.usage === 'string' ? o.usage.slice(0, 300) : '',
      });
    }
    for (const x of Object.values(o)) walk(x, depth + 1);
  };
  walk(root, 0);
  return out.slice(0, 200);
}

/** The pictures placed in the book, each with the first page that embeds it. */
export function placedPictures(
  lib: Library,
): { picture: Picture; doc: Doc | null; line: number }[] {
  const pics = [...lib.pictures.values()].filter((p) => p.path.startsWith(MEDIA));
  const where = new Map<string, { doc: Doc; line: number }>();
  for (const doc of lib.docs.values()) {
    if (shelfOf(doc.path) !== 'book') continue;
    doc.lines.forEach((text, i) => {
      for (const m of text.matchAll(/!\[[^\]]*\]\((?:\.\/)?media\/([^)\s]+)/g)) {
        const path = `${MEDIA}${m[1] ?? ''}`;
        if (!where.has(path)) where.set(path, { doc, line: i + 1 });
      }
    });
  }
  return pics.map((picture) => {
    const at = where.get(picture.path);
    return { picture, doc: at?.doc ?? null, line: at?.line ?? 0 };
  });
}
