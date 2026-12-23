import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contentFileName, listDataFiles, readDataFiles, runContentCheck } from '../cli/content-run.js';
import {
  checkContent,
  CONTENT_FILES,
  CONTENT_OWNERS,
  contentFile,
  isCheckedContentFile,
  isDuplicate,
  isKebabId,
  isKnownId,
  ownerFix,
  problem,
  retiredWord,
  tooLong,
  undrawableChars,
  undrawableText,
  unknownFields,
  unsafeLetters,
  type ContentFile,
} from '../src/index.js';
import * as index from '../src/index.js';

/**
 * The content check (docs/design/content.md): the registry of every file in
 * packages/shared/data, the shared checks and the message format, and what
 * `pnpm content:check` prints. The shipped data passes; a file nobody
 * registered fails here, so no new content file goes unvalidated.
 */
const DATA_DIR = fileURLToPath(new URL('../data', import.meta.url));
const FIXTURE_DIR = fileURLToPath(new URL('./fixtures/content', import.meta.url));

describe('the content registry (CONTENT_FILES)', () => {
  it('names every .json file in data/ (and data/script/), and no file that is not there', () => {
    expect(CONTENT_FILES.map((entry) => entry.file).sort()).toEqual(listDataFiles(DATA_DIR));
  });

  it('names each file once, with a validator or a reason it is out of scope', () => {
    const files = CONTENT_FILES.map((entry) => entry.file);
    expect(new Set(files).size).toBe(files.length);
    for (const entry of CONTENT_FILES) {
      if (isCheckedContentFile(entry)) expect(entry.values.trim(), entry.file).not.toBe('');
      else expect(entry.outOfScope.trim(), entry.file).not.toBe('');
    }
    expect(contentFile('rooms.json')).toBeDefined();
    expect(contentFile('nothing.json')).toBeUndefined();
  });

  it('passes the shipped data: every checked file, no problems (this is pnpm content:check inside pnpm check)', () => {
    const files = listDataFiles(DATA_DIR);
    const read = readDataFiles(DATA_DIR, files);
    expect(read.problems).toEqual([]);
    const reports = checkContent(read.parsed);
    expect(reports.map((r) => r.file)).toEqual(CONTENT_FILES.filter(isCheckedContentFile).map((entry) => entry.file));
    expect(reports.flatMap((r) => r.problems.map((p) => `${r.file} ${p}`))).toEqual([]);
    const result = runContentCheck({ dir: DATA_DIR, only: [], registry: CONTENT_FILES, check: checkContent });
    expect(result).toEqual({
      problems: [],
      summary: `content:check: ${reports.length} files checked, ${CONTENT_FILES.length - reports.length} out of scope, no problems`,
      code: 0,
    });
  });

  it("reads another file's ids from the set being checked, not from the shipped data", () => {
    const read = readDataFiles(DATA_DIR, ['words.json', 'stations.json']);
    const stations = JSON.parse(JSON.stringify(read.parsed.get('stations.json'))) as { plotKinds: { id: string }[] };
    const kind = stations.plotKinds[0];
    if (!kind) throw new Error('no plot kind');
    const was = kind.id;
    kind.id = 'orchard-of-the-fixture';
    const words = checkContent(new Map<string, unknown>([['words.json', read.parsed.get('words.json')], ['stations.json', stations]])).find(
      (r) => r.file === 'words.json',
    );
    expect(words?.problems.some((p) => p.includes('a Ground builds a plot kind of stations.json'))).toBe(true);
    expect(was).not.toBe(kind.id);
    // Without a stations.json in the set, the shipped plot kinds stand in.
    expect(checkContent(new Map([['words.json', read.parsed.get('words.json')]]))).toEqual([{ file: 'words.json', problems: [] }]);
  });

  it("checks the files that name items against the set's own items.json, not the shipped items (#338)", () => {
    const named = ['stations.json', 'pieces.json', 'inventory.json', 'writ.json', 'scaffold.json', 'kesh.json', 'economy.json'];
    const read = readDataFiles(DATA_DIR, ['items.json', 'words.json', ...named]);
    expect(read.problems).toEqual([]);
    const problemsOf = (set: Map<string, unknown>, file: string): string[] => checkContent(set).find((r) => r.file === file)?.problems ?? ['not in the set'];
    // A set whose items.json has other ids and no Sling (the weapons keep theirs: tuning.json names them): every file that names an item says so.
    const items = JSON.parse(JSON.stringify(read.parsed.get('items.json'))) as { items: { id: string; kind: string }[] };
    items.items = items.items.filter((item) => item.id !== 'sling');
    for (const item of items.items) if (item.kind !== 'weapon') item.id = `fixture-${item.id}`;
    expect(checkContent(new Map([['items.json', items]]))[0]?.problems.filter((p) => !p.includes('item-icons'))).toEqual([]);
    const renamed = new Map(read.parsed).set('items.json', items);
    expect(problemsOf(renamed, 'stations.json').some((p) => p.includes('must be an item of items.json'))).toBe(true);
    expect(problemsOf(renamed, 'pieces.json').some((p) => p.includes('itemId must be an item of items.json'))).toBe(true);
    expect(problemsOf(renamed, 'inventory.json')).toEqual(['consumables: ration is not a consumable item']);
    expect(problemsOf(renamed, 'writ.json').some((p) => p.startsWith('feeds: unknown item '))).toBe(true);
    expect(problemsOf(renamed, 'scaffold.json')).toEqual([]);
    expect(problemsOf(renamed, 'economy.json').some((p) => p.includes('itemId must be an item of items.json'))).toBe(true);
    expect(problemsOf(new Map(renamed).set('scaffold.json', { m2Scaffold: false, kit: ['sling'] }), 'scaffold.json')).toEqual([
      'kit must be a list of weapon item ids (items.json, kind weapon)',
    ]);
    expect(problemsOf(renamed, 'kesh.json')).toEqual(['gifts.seeds must be { itemId (items.json), quantity (a positive integer) }']);
    // And an item only the set has is one its files may name: the shipped items would refuse it.
    const writ = JSON.parse(JSON.stringify(read.parsed.get('writ.json'))) as { feeds: Record<string, number> };
    writ.feeds['fixture-wild-sliver'] = 1;
    expect(problemsOf(new Map(read.parsed).set('writ.json', writ), 'writ.json')).toEqual(['feeds: unknown item fixture-wild-sliver (see items.json)']);
    const both = JSON.parse(JSON.stringify(read.parsed.get('items.json'))) as { items: { id: string }[] };
    const first = both.items.find((item) => item.id === 'wild-sliver');
    if (!first) throw new Error('no wild-sliver');
    both.items.push({ ...first, id: 'fixture-wild-sliver' });
    expect(problemsOf(new Map(read.parsed).set('writ.json', writ).set('items.json', both), 'writ.json')).toEqual([]);
    // Without an items.json in the set, the shipped items stand in.
    for (const file of named) expect(problemsOf(new Map([[file, read.parsed.get(file)]]), file), file).toEqual([]);
  });

  it("checks Kesh's gift against the set's own words.json (#338)", () => {
    const read = readDataFiles(DATA_DIR, ['words.json', 'kesh.json']);
    const words = JSON.parse(JSON.stringify(read.parsed.get('words.json'))) as { words: { id: string }[] };
    const gift = (read.parsed.get('kesh.json') as { gifts: { word: string } }).gifts.word;
    const word = words.words.find((w) => w.id === gift);
    if (!word) throw new Error('no gift word');
    word.id = 'fixture-word';
    const kesh = checkContent(new Map<string, unknown>([['kesh.json', read.parsed.get('kesh.json')], ['words.json', words]])).find((r) => r.file === 'kesh.json');
    expect(kesh?.problems).toEqual(['gifts.word must be a word of words.json']);
  });

  it("checks a set against the ids its own broken file still names, before the shipped ids (--dir, #361)", () => {
    const read = readDataFiles(DATA_DIR, ['items.json', 'words.json', 'stations.json', 'writ.json', 'kesh.json']);
    expect(read.problems).toEqual([]);
    const problemsOf = (set: Map<string, unknown>, file: string): string[] => checkContent(set).find((r) => r.file === file)?.problems ?? ['not in the set'];
    const copyOf = (file: string): unknown => JSON.parse(JSON.stringify(read.parsed.get(file)));
    // items.json: an item only the set has, and one bad entry that breaks the file. The Writ may name the set's item; the shipped items would refuse it.
    const items = copyOf('items.json') as { items: Record<string, unknown>[] };
    const sliver = items.items.find((item) => item.id === 'wild-sliver');
    if (!sliver) throw new Error('no wild-sliver');
    items.items.push({ ...sliver, id: 'fixture-wild-sliver' }, { id: 'Not Kebab' });
    const writ = copyOf('writ.json') as { feeds: Record<string, number> };
    writ.feeds['fixture-wild-sliver'] = 1;
    const brokenItems = new Map(read.parsed).set('items.json', items).set('writ.json', writ);
    expect(problemsOf(brokenItems, 'items.json').filter((p) => !p.includes('item-icons'))).not.toEqual([]);
    expect(problemsOf(brokenItems, 'writ.json')).toEqual([]);
    // And an id the broken file no longer names is unknown, though the shipped items have it.
    items.items = items.items.filter((item) => item.id !== 'wild-sliver');
    expect(problemsOf(brokenItems, 'writ.json')).toEqual(['feeds: unknown item wild-sliver (see items.json)']);
    // A broken file that names no id at all leaves the shipped ids to stand in.
    expect(problemsOf(new Map(read.parsed).set('items.json', { items: 'none' }), 'writ.json')).toEqual([]);

    // words.json: Kesh's gift is read from the set's broken words.json.
    const words = copyOf('words.json') as { words: Record<string, unknown>[] };
    const gift = (read.parsed.get('kesh.json') as { gifts: { word: string } }).gifts.word;
    const word = words.words.find((w) => w.id === gift);
    if (!word) throw new Error('no gift word');
    word.id = 'fixture-word';
    words.words.push({ id: 'Not Kebab' });
    const brokenWords = new Map(read.parsed).set('words.json', words);
    expect(problemsOf(brokenWords, 'words.json')).not.toEqual([]);
    expect(problemsOf(brokenWords, 'kesh.json')).toEqual(['gifts.word must be a word of words.json']);

    // stations.json: a word's plot kind is read from the set's broken stations.json.
    const stations = copyOf('stations.json') as { plotKinds: Record<string, unknown>[] };
    const kind = stations.plotKinds[0];
    if (!kind) throw new Error('no plot kind');
    kind.id = 'orchard-of-the-fixture';
    stations.plotKinds.push({ id: 'Not Kebab' });
    const brokenStations = new Map(read.parsed).set('stations.json', stations);
    expect(problemsOf(brokenStations, 'stations.json')).not.toEqual([]);
    expect(problemsOf(brokenStations, 'words.json').some((p) => p.includes('a Ground builds a plot kind of stations.json'))).toBe(true);
  });
});

describe("the package index and the check's own tools (src/shipped.ts)", () => {
  it('does not export what turns the collecting on, or the raw readers of a broken file (#361)', () => {
    for (const name of ['collectShippedProblems', 'shippedProblems', 'shippedFailed', 'rawItemRefs', 'rawWordIds', 'rawPlotKindIds']) expect(index, name).not.toHaveProperty(name);
    // Left in on purpose: read-only views of the shipped ids and a guard, which the validators' default arguments use.
    expect(index.SHIPPED_ITEM_REFS).toBe(index.ITEMS);
    expect(index.SHIPPED_WORD_IDS).toEqual(index.WORDS.map((word) => word.id));
  });
});

describe('pnpm content:check (runContentCheck)', () => {
  it('prints one line per problem, file first, grouped by file, naming who fixes it: exact lines on a fixture directory', () => {
    const result = runContentCheck({
      dir: FIXTURE_DIR,
      only: ['rooms.json', 'data/skills.json', 'packages/shared/data/tide.json', 'stray.json', 'script/away.json'],
      registry: CONTENT_FILES,
      check: checkContent,
    });
    const tide = result.problems.find((line) => line.startsWith('tide.json'));
    expect(tide).toMatch(/^tide\.json: not valid JSON \(.+\); fix the syntax, the content check reads nothing else of the file until then$/);
    expect(result.problems).toEqual([
      // A script file (CP2): the shipped away.json with six mistakes; the line and the slot by name, and who acts.
      "script/away.json lines.title: the game doesn't fill {duration} in this line (it fills none here); take it out, or ask MAIN to fill it here (lead-dev)",
      "script/away.json lines.away: {days} is a slot this file doesn't declare (it declares {duration}, {label}, {made}, {where}, {skill}, {from}, {to}, {level}, {charge}, {lines}, {reading}, {items}); use a declared slot, or ask MAIN for a new one (lead-dev)",
      'script/away.json lines.writDark: the fonts can\'t draw "\u2603"; don\'t change the text, flag it to LORE',
      'script/away.json lines.toastWritDark: Old Letters are typed into the text; they are drawn from the letter sheet: MAIN gives the line a slot of kind tiles for them (lead-dev)',
      'script/away.json lines.goodNight: the game shows no line of this name; a new line is a code change first, MAIN adds it (lead-dev)',
      "script/away.json lines.more: missing: the game shows this line; LORE's or GAME DESIGN's text goes back in, word for word",
      'rooms.json templates[0] (Ragged): row 2 is 6 wide, the first row is 8; GAME DESIGN evens the rows (nothing pads them) (game-designer)',
      'rooms.json templates[0] (Ragged): row 3 has "x", not in the legend (# o . P S D C); GAME DESIGN uses a legend character (game-designer)',
      'rooms.json templates[1] (Twins): 2 player starts (P) at (1, 1) (6, 1); there must be exactly one; GAME DESIGN keeps one (game-designer)',
      'rooms.json templates[2] (Twins): another template is already named "Twins"; GAME DESIGN renames one (game-designer)',
      tide,
      'skills.json levels: 3 levels, there must be 200; MAIN regenerates the file with tools/skills-table.mjs (lead-dev)',
      'skills.json levels[2]: not above the level before; MAIN regenerates the file with tools/skills-table.mjs (lead-dev)',
      'stray.json: not in the content registry; MAIN registers it with a validator in packages/shared/src/content.ts (lead-dev)',
    ]);
    expect(result.summary).toBe('content:check: 14 problems in 5 files (3 checked, 0 out of scope)');
    expect(result.code).toBe(1);
  });

  it('with file names, prints only those files; a name that is no content file is a problem', () => {
    const one = runContentCheck({ dir: FIXTURE_DIR, only: ['skills.json'], registry: CONTENT_FILES, check: checkContent });
    expect(one.problems.every((line) => line.startsWith('skills.json '))).toBe(true);
    expect(one.problems).toHaveLength(2);
    const none = runContentCheck({ dir: DATA_DIR, only: ['guestbook.json'], registry: CONTENT_FILES, check: checkContent });
    expect(none.problems).toEqual([`guestbook.json: no such content file; the content files are ${CONTENT_FILES.map((e) => e.file).join(', ')}`]);
    expect(none.code).toBe(1);
    expect(contentFileName('packages/shared/data/script/away.json')).toBe('script/away.json');
    expect(contentFileName('items.json')).toBe('items.json');
  });

  it('reports a registered file that is missing and a file nobody registered', () => {
    const registry: ContentFile[] = [
      { file: 'skills.json', values: 'generated', validate: () => [] },
      { file: 'gone.json', values: 'nobody', validate: () => ['never read'] },
      { file: 'stray.json', outOfScope: 'a fixture' },
    ];
    const result = runContentCheck({
      dir: FIXTURE_DIR,
      only: [],
      registry,
      check: (files) => registry.filter(isCheckedContentFile).filter((e) => files.has(e.file)).map((e) => ({ file: e.file, problems: e.validate(files.get(e.file), () => undefined) })),
    });
    expect(result.problems).toEqual([
      'gone.json: the file is missing; MAIN restores it, or takes it off the registry in packages/shared/src/content.ts (lead-dev)',
      'rooms.json: not in the content registry; MAIN registers it with a validator in packages/shared/src/content.ts (lead-dev)',
      'script/away.json: not in the content registry; MAIN registers it with a validator in packages/shared/src/content.ts (lead-dev)',
      'tide.json: not in the content registry; MAIN registers it with a validator in packages/shared/src/content.ts (lead-dev)',
    ]);
    expect(result.summary).toBe('content:check: 4 problems in 4 files (1 checked, 1 out of scope)');
  });

  it('is wired as the root script content:check, through tsx with the source condition (-C, not --filter: no stray line on a failing run)', () => {
    const root = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(root.scripts['content:check']).toBe('pnpm -C packages/shared exec tsx --conditions=source cli/content-check.ts');
  });
});

describe('the shared content checks (content-checks.ts)', () => {
  it('writes a problem as "<path> (<id>): <what is wrong>; <what to do>" and names the owner with its agent', () => {
    expect(problem('items[9]', 'ration', 'no 16 px cell "ration" in item-icons', ownerFix('ART', 'adds it'))).toBe(
      'items[9] (ration): no 16 px cell "ration" in item-icons; ART adds it (art-director)',
    );
    expect(problem('lines.writDark', null, 'empty')).toBe('lines.writDark: empty');
    expect(problem('', null, 'expected an object')).toBe('expected an object');
    expect(CONTENT_OWNERS).toEqual({ MAIN: 'lead-dev', 'GAME DESIGN': 'game-designer', LORE: 'lore-writer', ART: 'art-director' });
  });

  it('checks ids: kebab-case, and unique in their file', () => {
    for (const id of ['ration', 'pale-grain', 'tier-2']) expect(isKebabId(id), id).toBe(true);
    for (const id of ['Ration', 'pale_grain', '-grain', 'grain-', '2-tier', '', 7, null]) expect(isKebabId(id), String(id)).toBe(false);
    const seen = new Set<string>();
    expect([isDuplicate(seen, 'a'), isDuplicate(seen, 'b'), isDuplicate(seen, 'a')]).toEqual([false, false, true]);
    expect(isKnownId('field', ['field', 'grove'])).toBe(true);
    expect(isKnownId('pond', ['field', 'grove'])).toBe(false);
    expect(isKnownId(3, ['3'])).toBe(false);
  });

  it('names unknown fields, and the characters the fonts cannot draw, without touching the text', () => {
    expect(unknownFields({ id: 'a', colour: 1, weight: 2 }, ['id'])).toBe('unknown field(s) colour, weight');
    expect(unknownFields({ id: 'a' }, ['id', 'name'])).toBeNull();
    expect(undrawableChars('Wait \u2603 no \u2603 wait\u05e9')).toEqual(['\u2603', '\u05e9']);
    expect(undrawableText('The post is dark.')).toBeNull();
    expect(undrawableText('Wait \u2603 no')).toBe('the fonts can\'t draw "\u2603"; don\'t change the text, flag it to LORE');
    expect(undrawableText('5 \u2603 6', 'GAME DESIGN')).toBe('the fonts can\'t draw "\u2603"; don\'t change the text, flag it to GAME DESIGN');
  });

  it('finds a retired word as a whole word, caps a length, and puts Old Letters through the safe-letters filter', () => {
    expect(retiredWord('Void Salt')).toBe('void');
    expect(retiredWord('shard-dust')).toBe('shard');
    expect(retiredWord('Avoidance')).toBeUndefined();
    expect(tooLong('abc', 3)).toBeNull();
    expect(tooLong('abcd', 3)).toBe('4 characters, the most is 3');
    // Positions, never spelled: the 1st and 2nd letters pass; the 10th twice is a strict pair.
    const letter = (position: number): string => String.fromCodePoint(0x5d0 + position - 1);
    expect(unsafeLetters(letter(1) + letter(2), true)).toBeNull();
    expect(unsafeLetters(letter(10) + letter(10), true)).toBe('letters fail the safe-letters filter (strict-pair)');
  });
});
