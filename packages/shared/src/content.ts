import { validateAwayScript } from './away.js';
import { validateCreationData } from './creation.js';
import { validateGuestbookData } from './guestbook.js';
import { PLOT_KINDS, STATIONS, validateHoldingData, validateStationsData, type PlotKindDef, type StationDef } from './holding.js';
import { ITEMS, itemIconProblems, validateItemsData } from './items.js';
import { validateKeshData } from './kesh.js';
import { validatePiecesData } from './pieces.js';
import { validateInventoryData } from './places.js';
import { validateRoomsData } from './rooms.js';
import { validateScaffoldData } from './scaffold.js';
import type { ScriptRefs } from './script.js';
import { itemIconsSheet } from './sheets.js';
import { validateSigilData } from './sigil.js';
import { validateSkillsData } from './skills.js';
import { validateTideData } from './tide.js';
import { validateWordsData, WORDS } from './words.js';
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
   * another file (a plot kind, a station) are read from the set being
   * checked through `read`, and from the shipped data when that file is
   * missing or has problems of its own (which it reports itself).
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

/** The stations of the set being checked, or the shipped ones when its stations.json is missing or broken. */
function stationsFrom(read: ReadContent): { stations: readonly StationDef[]; plotKinds: readonly PlotKindDef[]; plotKindIds: readonly string[] } {
  const file = read('stations.json');
  const result = file === undefined ? null : validateStationsData(file);
  const found = result?.ok ? { stations: result.stations, plotKinds: result.plotKinds } : { stations: STATIONS, plotKinds: PLOT_KINDS };
  return { ...found, plotKindIds: found.plotKinds.map((p) => p.id) };
}

/** The items, words and plot kinds a script file's slots read, from the set being checked, or the shipped ones when that file is missing or broken. */
function scriptRefsFrom(read: ReadContent): ScriptRefs {
  const itemsFile = read('items.json');
  const items = itemsFile === undefined ? null : validateItemsData(itemsFile);
  const wordsFile = read('words.json');
  const { plotKinds, plotKindIds } = stationsFrom(read);
  const words = wordsFile === undefined ? null : validateWordsData(wordsFile, plotKindIds);
  return { items: items?.ok ? items.items : ITEMS, words: words?.ok ? words.words : WORDS, plotKinds };
}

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
    validate: (data, read) => problemsOf(validateWordsData(data, stationsFrom(read).plotKindIds)),
  },
  {
    file: 'kesh.json',
    values: "LORE: every line's text. GAME DESIGN: the gifts, tosses and conditions.",
    validate: (data) => problemsOf(validateKeshData(data)),
  },
  {
    file: 'script/away.json',
    values: "LORE and GAME DESIGN: every line's text. MAIN: the line ids and the slots.",
    validate: (data, read) => problemsOf(validateAwayScript(data, scriptRefsFrom(read))),
  },
  {
    file: 'script/guestbook.json',
    values: "LORE: every line's text. GAME DESIGN: each Youth entry's earliestSlot. MAIN: the fields and the slots.",
    validate: (data, read) => problemsOf(validateGuestbookData(data, scriptRefsFrom(read))),
  },
  {
    file: 'stations.json',
    values: 'GAME DESIGN: yields, cycles, XP. LORE: names and lines.',
    validate: (data) => problemsOf(validateStationsData(data)),
  },
  {
    file: 'holding.json',
    values: 'GAME DESIGN: the layout and its numbers.',
    validate: (data, read) => problemsOf(validateHoldingData(data, stationsFrom(read).stations)),
  },
  {
    file: 'pieces.json',
    values: 'GAME DESIGN: costs, footprints, effects. LORE: names and lines.',
    validate: (data, read) => problemsOf(validatePiecesData(data, stationsFrom(read).plotKindIds)),
  },
  {
    file: 'inventory.json',
    values: 'GAME DESIGN: pack slots, slot sizes, store limits.',
    validate: (data) => problemsOf(validateInventoryData(data)),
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
  { file: 'writ.json', values: 'GAME DESIGN: the numbers.', validate: (data) => problemsOf(validateWritData(data)) },
  { file: 'tide.json', values: 'GAME DESIGN: the hour and the time zone.', validate: (data) => problemsOf(validateTideData(data)) },
  { file: 'sigil.json', values: 'LORE: the square of chambers.', validate: (data) => problemsOf(validateSigilData(data)) },
  { file: 'scaffold.json', values: "MAIN: M2's scaffolding switch.", validate: (data) => problemsOf(validateScaffoldData(data)) },
  {
    file: 'skills.json',
    values: 'Generated by tools/skills-table.mjs; never edited by hand.',
    validate: (data) => problemsOf(validateSkillsData(data)),
  },
  {
    file: 'tuning.json',
    outOfScope: 'not content: the balance and feel numbers MAIN commits from playtests, in the shape the F2 panel exports; TypeScript checks the shape',
  },
  { file: 'controls.json', outOfScope: 'not content: the bindings and the touch layout; TypeScript checks the shape' },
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
