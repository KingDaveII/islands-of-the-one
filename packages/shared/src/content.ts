import { validateApiData } from './api-data.js';
import { validateAwayScript } from './away.js';
import { validateCreationData } from './creation.js';
import { validateEconomyData } from './economy.js';
import { validateGuestbookData } from './guestbook.js';
import { PLOT_KINDS, STATIONS, validateHoldingData, validateStationsData, type PlotKindDef, type StationDef } from './holding.js';
import { validateInteractablesData } from './interactables.js';
import { ITEMS, itemIconProblems, validateItemsData, type ItemDef, type ItemRef } from './items.js';
import { validateKeshData } from './kesh.js';
import { validatePiecesData } from './pieces.js';
import { validateInventoryData } from './places.js';
import { roomTemplates, validateRoomsData, type RoomTemplate } from './rooms.js';
import { validateScaffoldData } from './scaffold.js';
import type { ScriptRefs } from './script.js';
import { itemIconsSheet } from './sheets.js';
import { rawItemRefs, rawPlotKindIds, rawWordIds, shippedProblems } from './shipped.js';
import { validateSigilData } from './sigil.js';
import { validateSkillsData } from './skills.js';
import { validateTideData } from './tide.js';
import { validateWordsData, WORDS, type WordDef } from './words.js';
import { validateWritData } from './writ-data.js';

/**
 * The content registry (docs/design/content.md): every file under
 * `packages/shared/data/`, with the validator that checks it or the reason it
 * is out of scope. `pnpm content:check` and the tests walk this list, and a
 * test fails when a file in `data/` (or `data/script/`) is not on it, so no
 * new content file goes unvalidated.
 */

/** Reads another content file of the set being checked (parsed JSON), or undefined when it is not there. */
export type ReadContent = (file: string) => unknown;

/** A content file with a validator. */
export interface CheckedContentFile {
  /** The file's path under `packages/shared/data/`, with `/` between parts. */
  file: string;
  /** Whose values are in it (the format and the validator are always MAIN's). */
  values: string;
  /**
   * Every problem with `data`, one line each as `<path> (<id>): <what is
   * wrong>; <what to do>`; an empty list is a file that passes. Ids from
   * another file (an item, a word, a plot kind, a station) are read from the
   * set being checked through `read`, never from the shipped data directly;
   * from the shipped data when that file is missing or has problems of its
   * own (which it reports itself); when the shipped file has problems too,
   * from the ids the set's file still names (items, words, plot kinds), and
   * with none of those the one line of `notChecked`.
   */
  validate: (data: unknown, read: ReadContent) => string[];
}

/** A data file the content check leaves alone, and why. */
export interface UnscopedContentFile {
  file: string;
  outOfScope: string;
}

export type ContentFile = CheckedContentFile | UnscopedContentFile;

const problemsOf = (result: { ok: true } | { ok: false; problems: string[] }): string[] => (result.ok ? [] : result.problems);

/**
 * What a validator reads from another content file: the values, or the file
 * that keeps them from being read. The set being checked always comes before
 * the shipped data, in this order (#361):
 *
 * 1. the set's file, when it passes its own validator;
 * 2. for a reader of ids alone (`itemsFrom`, `wordIdsFrom`,
 *    `plotKindIdsFrom`): the ids the set's file still names, when it has
 *    problems (which it reports itself) and names any;
 * 3. the shipped data, when the set's file is missing, names no id any more,
 *    or the reader needs the entries in full;
 * 4. when the shipped file failed too (`shippedProblems`: only while
 *    `pnpm content:check` collects), nothing: it says so with `notChecked`.
 *
 * On the shipped directory the set's file is the shipped one, so 2 and 4 are
 * what a broken shipped file gets, as its module does when it loads.
 */
type Ref<T> = { ok: true; value: T } | { ok: false; file: string };

const shippedOr = <T>(file: string, value: T): Ref<T> => (shippedProblems().has(file) ? { ok: false, file } : { ok: true, value });

/** The one line of a file that could not be checked because a file it reads from has problems. */
export function notChecked(file: string): string[] {
  return [`not checked: it reads from ${file}, which has problems or is not checked itself; fix that first, then run pnpm content:check again`];
}

/** The items of the set being checked, in full (a script slot draws their names). */
function itemDefsFrom(read: ReadContent): Ref<readonly ItemDef[]> {
  const file = read('items.json');
  const result = file === undefined ? null : validateItemsData(file);
  return result?.ok ? { ok: true, value: result.items } : shippedOr('items.json', ITEMS);
}

/**
 * The items a station, a piece, the pack, the Writ, the kit or Kesh may name:
 * ids and kinds. With no checked items anywhere, the items as the set's
 * items.json still names them (as the modules read them when they load), so
 * one bad item doesn't hold six files back; a file without any leaves nothing
 * to check against.
 */
function itemsFrom(read: ReadContent): Ref<readonly ItemRef[]> {
  const file = read('items.json');
  const result = file === undefined ? null : validateItemsData(file);
  if (result?.ok) return { ok: true, value: result.items };
  const raw = rawItemRefs(file);
  return raw.length > 0 ? { ok: true, value: raw } : shippedOr('items.json', ITEMS);
}

/** The stations and plot kinds of the set being checked. */
function stationsFrom(read: ReadContent): Ref<{ stations: readonly StationDef[]; plotKinds: readonly PlotKindDef[] }> {
  const checked = checkedStations(read);
  return checked ? { ok: true, value: checked } : shippedOr('stations.json', { stations: STATIONS, plotKinds: PLOT_KINDS });
}

/** The set's own stations.json when it passes its validator against the set's items; null when it is missing or has problems. */
function checkedStations(read: ReadContent): { stations: readonly StationDef[]; plotKinds: readonly PlotKindDef[] } | null {
  const file = read('stations.json');
  const items = itemsFrom(read);
  const result = file === undefined || !items.ok ? null : validateStationsData(file, items.value);
  return result?.ok ? { stations: result.stations, plotKinds: result.plotKinds } : null;
}

/**
 * The plot kind ids a word or a piece may name. With no checked stations
 * anywhere, the ids as the set's stations.json has them, the way words.ts and
 * pieces.ts read them when they load; a file without any leaves nothing to
 * check against.
 */
function plotKindIdsFrom(read: ReadContent): Ref<readonly string[]> {
  const checked = checkedStations(read);
  if (checked) return { ok: true, value: checked.plotKinds.map((p) => p.id) };
  const raw = rawPlotKindIds(read('stations.json'));
  if (raw.length > 0) return { ok: true, value: raw };
  const shipped = shippedOr('stations.json', PLOT_KINDS);
  return shipped.ok ? { ok: true, value: shipped.value.map((p) => p.id) } : shipped;
}

/** The words of the set being checked, in full (a script slot draws their epithets). */
function wordDefsFrom(read: ReadContent): Ref<readonly WordDef[]> {
  const checked = checkedWords(read);
  return checked ? { ok: true, value: checked } : shippedOr('words.json', WORDS);
}

/** The set's own words.json when it passes its validator against the set's plot kinds; null when it is missing or has problems. */
function checkedWords(read: ReadContent): readonly WordDef[] | null {
  const file = read('words.json');
  const plotKindIds = plotKindIdsFrom(read);
  const result = file === undefined || !plotKindIds.ok ? null : validateWordsData(file, plotKindIds.value);
  return result?.ok ? result.words : null;
}

/** The word ids Kesh's gift may name. With no checked words anywhere, the ids the set's words.json still names; a file without any leaves nothing to check against. */
function wordIdsFrom(read: ReadContent): Ref<readonly string[]> {
  const checked = checkedWords(read);
  if (checked) return { ok: true, value: checked.map((word) => word.id) };
  const raw = rawWordIds(read('words.json'));
  if (raw.length > 0) return { ok: true, value: raw };
  const shipped = shippedOr('words.json', WORDS);
  return shipped.ok ? { ok: true, value: shipped.value.map((word) => word.id) } : shipped;
}

/** The items, words and plot kinds a script file's slots read: each in full, since a slot draws their names. */
function scriptRefsFrom(read: ReadContent): Ref<ScriptRefs> {
  const items = itemDefsFrom(read);
  if (!items.ok) return items;
  const stations = stationsFrom(read);
  if (!stations.ok) return stations;
  const words = wordDefsFrom(read);
  if (!words.ok) return words;
  return { ok: true, value: { items: items.value, words: words.value, plotKinds: stations.value.plotKinds } };
}

/** The room templates of the set being checked, in full: an interactable's placement reads a room's tiles. */
function roomsFrom(read: ReadContent): Ref<readonly RoomTemplate[]> {
  const file = read('rooms.json');
  const result = file === undefined ? null : validateRoomsData(file);
  return result?.ok ? { ok: true, value: result.data.templates } : shippedOr('rooms.json', roomTemplates);
}

/** A validator's problems with what it reads from another file, or the one line that says it could not be checked. */
const withRef = <T>(ref: Ref<T>, validate: (value: T) => string[]): string[] => (ref.ok ? validate(ref.value) : notChecked(ref.file));

export const CONTENT_FILES: readonly ContentFile[] = [
  {
    file: 'items.json',
    values: "LORE: name, plural, description. GAME DESIGN: kind, stackLimit, skill, from, kit. ART: each item's icon cell.",
    validate: (data) => {
      const result = validateItemsData(data);
      return result.ok ? itemIconProblems(result.items, itemIconsSheet) : result.problems;
    },
  },
  {
    file: 'words.json',
    values: 'LORE: letters, say, meaning, card, epithet. GAME DESIGN: slot, element, builds, effect.',
    validate: (data, read) => withRef(plotKindIdsFrom(read), (ids) => problemsOf(validateWordsData(data, ids))),
  },
  {
    file: 'kesh.json',
    values: "LORE: every line's text. GAME DESIGN: the gifts, tosses and conditions.",
    validate: (data, read) => withRef(itemsFrom(read), (items) => withRef(wordIdsFrom(read), (wordIds) => problemsOf(validateKeshData(data, items, wordIds)))),
  },
  {
    file: 'script/away.json',
    values: "LORE and GAME DESIGN: every line's text. MAIN: the line ids and the slots.",
    validate: (data, read) => withRef(scriptRefsFrom(read), (refs) => problemsOf(validateAwayScript(data, refs))),
  },
  {
    file: 'script/guestbook.json',
    values: "LORE: every line's text. GAME DESIGN: each Youth entry's earliestSlot. MAIN: the fields and the slots.",
    validate: (data, read) => withRef(scriptRefsFrom(read), (refs) => problemsOf(validateGuestbookData(data, refs))),
  },
  {
    file: 'stations.json',
    values: 'GAME DESIGN: yields, cycles, XP. LORE: names and lines.',
    validate: (data, read) => withRef(itemsFrom(read), (items) => problemsOf(validateStationsData(data, items))),
  },
  {
    file: 'holding.json',
    values: 'GAME DESIGN: the layout and its numbers.',
    validate: (data, read) => withRef(stationsFrom(read), ({ stations }) => problemsOf(validateHoldingData(data, stations))),
  },
  {
    file: 'pieces.json',
    values: 'GAME DESIGN: costs, footprints, effects. LORE: names and lines.',
    validate: (data, read) => withRef(itemsFrom(read), (items) => withRef(plotKindIdsFrom(read), (ids) => problemsOf(validatePiecesData(data, ids, items)))),
  },
  {
    file: 'inventory.json',
    values: 'GAME DESIGN: pack slots, slot sizes, store limits.',
    validate: (data, read) => withRef(itemsFrom(read), (items) => problemsOf(validateInventoryData(data, items))),
  },
  {
    file: 'creation.json',
    values: "LORE: every line. GAME DESIGN: the timings.",
    validate: (data) => problemsOf(validateCreationData(data)),
  },
  {
    file: 'rooms.json',
    values: 'GAME DESIGN: the layouts and the size cap.',
    validate: (data) => problemsOf(validateRoomsData(data)),
  },
  {
    file: 'interactables.json',
    values: "GAME DESIGN: the types, a pickup's item, quantity, claim and pool, the placements, clearTiles. LORE: each tooltip's text and packFull.",
    validate: (data, read) =>
      withRef(itemsFrom(read), (items) => withRef(roomsFrom(read), (rooms) => problemsOf(validateInteractablesData(data, { items, rooms })))),
  },
  { file: 'writ.json', values: 'GAME DESIGN: the numbers.', validate: (data, read) => withRef(itemsFrom(read), (items) => problemsOf(validateWritData(data, items))) },
  {
    file: 'economy.json',
    values: 'GAME DESIGN: every number, and which items the counters take.',
    validate: (data, read) => withRef(itemsFrom(read), (items) => problemsOf(validateEconomyData(data, items))),
  },
  { file: 'tide.json', values: 'GAME DESIGN: the hour and the time zone.', validate: (data) => problemsOf(validateTideData(data)) },
  { file: 'sigil.json', values: 'LORE: the square of chambers.', validate: (data) => problemsOf(validateSigilData(data)) },
  {
    file: 'scaffold.json',
    values: "MAIN: M2's scaffolding switch.",
    validate: (data, read) => withRef(itemsFrom(read), (items) => problemsOf(validateScaffoldData(data, items))),
  },
  { file: 'api.json', values: "MAIN: how long the client waits for a request's answer, and how long before it says it is waiting.", validate: (data) => problemsOf(validateApiData(data)) },
  {
    file: 'skills.json',
    values: 'Generated by tools/skills-table.mjs; never edited by hand.',
    validate: (data) => problemsOf(validateSkillsData(data)),
  },
  {
    file: 'tuning.json',
    outOfScope: 'not content: the balance and feel numbers MAIN commits from playtests, in the shape the F2 panel exports; TypeScript checks the shape',
  },
  { file: 'controls.json', outOfScope: 'not content: the bindings, the menu timings (`ui`) and the touch layout; TypeScript checks the shape' },
  { file: 'palette.json', outOfScope: "ART's colour tokens, checked by the sprite and palette tests" },
  { file: 'names.json', outOfScope: 'two numbers (how many Old Letters a Name has), read by the Name rules' },
  { file: 'telling.json', outOfScope: 'one value, the current Telling' },
  { file: 'safe-letters.json', outOfScope: 'the safe-letters filter itself, with its own tests; never spelled out, never edited by a design role' },
];

/** The registry's entry for a file of `data/`, if it has one. */
export function contentFile(file: string): ContentFile | undefined {
  return CONTENT_FILES.find((entry) => entry.file === file);
}

export function isCheckedContentFile(entry: ContentFile): entry is CheckedContentFile {
  return 'validate' in entry;
}

/** One checked file's problems (none is a file that passes). */
export interface ContentReport {
  file: string;
  problems: string[];
}

/**
 * Validate a set of content files, parsed JSON by file name: every file of
 * the set that has a validator, in registry order. Files out of scope, files
 * the registry doesn't know and registered files missing from the set are not
 * reported here (the command reports the last two; `contentFile` tells them
 * apart).
 */
export function checkContent(files: ReadonlyMap<string, unknown>): ContentReport[] {
  const read: ReadContent = (file) => files.get(file);
  return CONTENT_FILES.filter(isCheckedContentFile)
    .filter((entry) => files.has(entry.file))
    .map((entry) => ({ file: entry.file, problems: entry.validate(files.get(entry.file), read) }));
}
