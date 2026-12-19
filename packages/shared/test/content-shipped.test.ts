import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFailureLines, readDataFiles, runContentCheck, type ContentCheckResult } from '../cli/content-run.js';
import type * as ContentModule from '../src/content.js';
import { CONTENT_FILES, isCheckedContentFile } from '../src/index.js';

/**
 * `pnpm content:check` when the shipped data itself has problems (#303,
 * docs/design/content.md "The command"): the data modules throw on a bad
 * shipped file, the command turns that into a note (src/shipped.ts) and one
 * run reports every file. Nothing here edits the shipped data: a broken file
 * is given to the modules in place of the shipped one (`vi.doMock` of its
 * JSON import) and written to a copy of `data/` for the command to read, which
 * is what the command sees when the file on disk is the broken one.
 */
const DATA_DIR = fileURLToPath(new URL('../data', import.meta.url));
const CHECKED = CONTENT_FILES.filter(isCheckedContentFile).map((entry) => entry.file);
const shippedJson = (file: string): Record<string, unknown> => {
  const read = readDataFiles(DATA_DIR, [file]);
  expect(read.problems).toEqual([]);
  return read.parsed.get(file) as Record<string, unknown>;
};

const dirs: string[] = [];
let mocked: string[] = [];
afterEach(() => {
  for (const file of mocked) vi.doUnmock(`../data/${file}`);
  mocked = [];
  vi.resetModules();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The data modules, loaded afresh with these files in place of the shipped ones. */
async function loadWith(broken: Readonly<Record<string, unknown>>, collect: boolean): Promise<{ content: typeof ContentModule; noted: ReadonlyMap<string, readonly string[]> }> {
  vi.resetModules();
  for (const [file, data] of Object.entries(broken)) {
    vi.doMock(`../data/${file}`, () => ({ default: data }));
    mocked.push(file);
  }
  const shipped = await import('../src/shipped.js');
  if (collect) shipped.collectShippedProblems();
  const content = await import('../src/content.js');
  return { content, noted: shipped.shippedProblems() };
}

/** What the command does on a shipped directory where these files are the broken ones. */
async function checkShippedWith(broken: Readonly<Record<string, unknown>>): Promise<ContentCheckResult & { noted: ReadonlyMap<string, readonly string[]> }> {
  const { content, noted } = await loadWith(broken, true);
  const dir = mkdtempSync(join(tmpdir(), 'iot-content-'));
  dirs.push(dir);
  cpSync(DATA_DIR, dir, { recursive: true });
  for (const [file, data] of Object.entries(broken)) {
    const path = join(dir, ...file.split('/'));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(data));
  }
  return { ...runContentCheck({ dir, only: [], registry: content.CONTENT_FILES, check: content.checkContent }), noted };
}

const filesIn = (result: ContentCheckResult): string[] => [...new Set(result.problems.map((line) => line.slice(0, line.search(/[ :]/))))];

describe('pnpm content:check on shipped data with problems', () => {
  it('reports two broken shipped files in one run, each with all its problems', async () => {
    const tide = { ...shippedJson('tide.json'), fullOfTide: '25:99' };
    const skills = { ...shippedJson('skills.json'), levels: [0, 40, 40] };
    const result = await checkShippedWith({ 'tide.json': tide, 'skills.json': skills });
    expect(result.problems).toEqual([
      'tide.json fullOfTide must be "HH:MM" (24 h)',
      'skills.json levels: 3 levels, there must be 200; MAIN regenerates the file with tools/skills-table.mjs (lead-dev)',
      'skills.json levels[2]: not above the level before; MAIN regenerates the file with tools/skills-table.mjs (lead-dev)',
    ]);
    expect(result.summary).toBe(`content:check: 3 problems in 2 files (${CHECKED.length} checked, ${CONTENT_FILES.length - CHECKED.length} out of scope)`);
    expect(result.code).toBe(1);
    // The modules noted the same problems when they loaded: the same validators, run on load.
    expect([...result.noted.keys()].sort()).toEqual(['skills.json', 'tide.json']);
    expect(result.problems).toEqual([...result.noted.get('tide.json') ?? []].map((p) => `tide.json ${p}`).concat([...result.noted.get('skills.json') ?? []].map((p) => `skills.json ${p}`)));
  });

  it('still throws on a bad shipped file everywhere else: the game never loads one', async () => {
    const tide = { ...shippedJson('tide.json'), fullOfTide: '25:99' };
    await expect(loadWith({ 'tide.json': tide }, false)).rejects.toThrow('data/tide.json:\nfullOfTide must be "HH:MM" (24 h)');
  });

  it('says a file was not checked when the file it reads from has problems and nothing can stand in', async () => {
    // stations.json with no plot kinds at all: words.json, pieces.json, holding.json and the script files read from it.
    const stations = { ...shippedJson('stations.json'), plotKinds: 'none' };
    const result = await checkShippedWith({ 'stations.json': stations, 'tide.json': { ...shippedJson('tide.json'), fullOfTide: '25:99' } });
    const notChecked = 'not checked: it reads from stations.json, which has problems or is not checked itself; fix that first, then run pnpm content:check again';
    for (const file of ['words.json', 'script/away.json', 'script/guestbook.json', 'holding.json', 'pieces.json'])
      expect(result.problems.filter((line) => line.startsWith(`${file} `)), file).toEqual([`${file} ${notChecked}`]);
    // Kesh's gift is a word, and no word could be checked in full: it is checked against the word ids words.json names.
    expect(result.problems.filter((line) => line.startsWith('kesh.json '))).toEqual([]);
    expect(result.problems.some((line) => line.startsWith('stations.json '))).toBe(true);
    expect(result.problems).toContain('tide.json fullOfTide must be "HH:MM" (24 h)');
    expect(filesIn(result).sort()).toEqual(['holding.json', 'pieces.json', 'script/away.json', 'script/guestbook.json', 'stations.json', 'tide.json', 'words.json']);
  });

  it('checks words.json and pieces.json against the plot kinds a broken stations.json still names', async () => {
    const stations = { ...shippedJson('stations.json'), offByOne: true };
    const words = shippedJson('words.json') as { words: Record<string, unknown>[] };
    const broken = { ...words, words: words.words.map((word, i) => (i === 0 ? { ...word, colour: 'red' } : word)) };
    const result = await checkShippedWith({ 'stations.json': stations, 'words.json': broken });
    expect(result.problems.filter((line) => line.startsWith('stations.json '))).toHaveLength(1);
    const wordLines = result.problems.filter((line) => line.startsWith('words.json '));
    expect(wordLines).toHaveLength(1);
    expect(wordLines[0]).toContain('colour');
    expect(result.problems.filter((line) => line.startsWith('pieces.json '))).toEqual([]);
  });

  it('checks the files that name items when items.json has problems, against the items it still names (#338)', async () => {
    const items = shippedJson('items.json') as { items: Record<string, unknown>[] };
    const broken = { ...items, items: items.items.map((item, i) => (i === 0 ? { ...item, colour: 'red' } : item)) };
    const result = await checkShippedWith({ 'items.json': broken });
    expect(result.problems.filter((line) => line.startsWith('items.json '))).toHaveLength(1);
    // Only the script files wait: a slot draws an item's name, which needs the items checked in full.
    const waits = 'not checked: it reads from items.json, which has problems or is not checked itself; fix that first, then run pnpm content:check again';
    expect(result.problems.filter((line) => !line.startsWith('items.json '))).toEqual([`script/away.json ${waits}`, `script/guestbook.json ${waits}`]);
    // The modules loaded against the same items, so none of them noted a problem that is not its own.
    expect([...result.noted.keys()]).toEqual(['items.json']);
  });

  it('still reports a file that names an item a broken items.json no longer has (#338)', async () => {
    const items = shippedJson('items.json') as { items: Record<string, unknown>[] };
    const broken = { ...items, colour: 'red', items: items.items.filter((item) => item.id !== 'hookblade') };
    const result = await checkShippedWith({ 'items.json': broken });
    expect(result.problems.filter((line) => line.startsWith('scaffold.json '))).toEqual(['scaffold.json kit must be a list of weapon item ids (items.json, kind weapon)']);
    expect(result.problems.filter((line) => line.startsWith('writ.json '))).toEqual([]);
  });

  it("checks Kesh against the word ids a broken words.json still names (#338)", async () => {
    const words = shippedJson('words.json') as { words: Record<string, unknown>[] };
    const broken = { ...words, words: words.words.map((word, i) => (i === 0 ? { ...word, colour: 'red' } : word)) };
    const result = await checkShippedWith({ 'words.json': broken });
    expect(result.problems.filter((line) => line.startsWith('words.json '))).toHaveLength(1);
    expect(result.problems.filter((line) => line.startsWith('kesh.json '))).toEqual([]);
    expect(result.noted.has('kesh.json')).toBe(false);
  });

  it.each(CHECKED)('goes on past %s when it is an empty object: the modules load, and the file is reported', async (file) => {
    const result = await checkShippedWith({ [file]: {} });
    expect(result.noted.has(file)).toBe(true);
    const own = result.problems.filter((line) => line.startsWith(`${file} `));
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((line) => line.startsWith(`${file} not checked`))).toBe(false);
    // No other file gets a problem it doesn't have: one that reads from this file says it was not checked, the rest pass.
    // A validator that reports here reads another file's shipped values directly: it takes them as refs, from the registry's `read` (#338).
    const others = result.problems.filter((line) => !line.startsWith(`${file} `));
    for (const line of others) expect(line).toMatch(/^\S+ not checked: it reads from \S+\.json, which has problems or is not checked itself; /);
    expect(result.code).toBe(1);
  });

  it('names every registered file in one run when all of them are broken: its problems, or the file it waits for', async () => {
    const result = await checkShippedWith(Object.fromEntries(CHECKED.map((file) => [file, {}])));
    expect(filesIn(result).sort()).toEqual([...CHECKED].sort());
    const waiting = result.problems.filter((line) => / not checked: /.test(line)).map((line) => line.slice(0, line.indexOf(' ')));
    expect(waiting.sort()).toEqual(['economy.json', 'holding.json', 'interactables.json', 'inventory.json', 'kesh.json', 'pieces.json', 'scaffold.json', 'script/away.json', 'script/guestbook.json', 'stations.json', 'words.json', 'writ.json']);
    expect([...result.noted.keys()].sort()).toEqual([...CHECKED].sort());
  });

  it('prints what the modules noted when the registry still would not load', () => {
    const noted = new Map([['items.json', ['items[2] (ration): duplicate id', 'items[3]: id must be kebab-case']]]);
    expect(loadFailureLines(new Error('boom\n  at load'), noted)).toEqual([
      'items.json items[2] (ration): duplicate id',
      'items.json items[3]: id must be kebab-case',
      'content:check: the shipped data would not load: boom at load',
    ]);
  });
});
