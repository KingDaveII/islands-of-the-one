import guestbookJson from '../data/script/guestbook.json' with { type: 'json' };
import { isObject, problem, tooLong, type ContentResult } from './content-checks.js';
import { isSafe } from './safe-letters.js';
import { shippedFailed } from './shipped.js';
import { baseLabelOf, fillLine, parseScriptLine, type ScriptLine, type ScriptRefs, type SlotSpec, type Speaker } from './script.js';
import { PLOT_KINDS } from './holding.js';
import { ITEMS } from './items.js';
import { WORDS } from './words.js';

const SHIPPED_REFS: ScriptRefs = { items: ITEMS, words: WORDS, plotKinds: PLOT_KINDS };

/**
 * A guestbook's system entries as data (docs/design/content.md "Guestbook
 * pools", docs/tasks/content-pipeline.md CP4): a faded plot's entry built from
 * LORE's pools (Lore §14.30) and the Youth's generic weekly entries (Lore
 * §15.10), in data/script/guestbook.json. The template is GAME DESIGN's
 * (game-design.md, Holding & village -> Visits): opening + keeping line +
 * waiting line + thanks line, then the signature.
 *
 * This module reads and checks the file and builds an entry from a choice
 * already made (`fadedPlotEntry`, `youthEntry`). Which lines a plot picks, the
 * Youth's shuffle and the guestbook panel are M5's (#253), not here.
 */

/** A system entry may run to this many characters before its signature (GAME DESIGN, Visits: "Length of a system entry"); a longer one is a text bug, never cut. */
export const GUESTBOOK_MAX_CHARS = 360;

/**
 * At most this many lines on the guestbook panel (GAME DESIGN, Visits). Not
 * checked yet: the panel's width comes with guestbooks in M5, and only then
 * can a line be wrapped and counted.
 */
export const GUESTBOOK_MAX_LINES = 8;

/** The slots the game fills in each faded-plot line (the file's slot names). */
const FADED_FILLS = {
  openingVirtue: ['epithet', 'ground'],
  openingBare: ['ground'],
  keeping: [],
  waiting: [],
  thanksOwn: [],
  thanksNeighbour: [],
  signatureOwn: ['label'],
  signatureNeighbour: ['label', 'name'],
} as const satisfies Readonly<Record<string, readonly string[]>>;
type FadedField = keyof typeof FADED_FILLS;
/** The faded plot's pools: lists of lines, one picked. The other fields are one line each. */
const FADED_POOLS = ['keeping', 'waiting'] as const satisfies readonly FadedField[];
type FadedPool = (typeof FADED_POOLS)[number];
type FadedSingle = Exclude<FadedField, FadedPool>;

/** The slots of the file and their kinds; the file must declare exactly these. */
const GUESTBOOK_SLOTS: Readonly<Record<string, SlotSpec>> = {
  epithet: { kind: 'epithet-lower' },
  ground: { kind: 'ground' },
  label: { kind: 'label' },
  name: { kind: 'tiles' },
};

/** A Youth entry: its line and the first generic slot it may fill (1 = any). */
export interface YouthEntry {
  line: ScriptLine<'youth'>;
  earliestSlot: number;
}

export interface GuestbookData {
  faded: Readonly<Record<FadedSingle, ScriptLine<'faded'>>> & Readonly<Record<FadedPool, readonly ScriptLine<'faded'>[]>>;
  youth: { entries: readonly YouthEntry[]; signature: ScriptLine<'youth'> };
}

/** A system entry as the book shows it: the body, capped, and the signature under it. */
export interface GuestbookEntry {
  body: string;
  signature: string;
}

/** Which book a faded plot's entry goes into: its owner's, or a neighbour's (game-design.md, Visits). */
export type GuestbookBook = 'own' | 'neighbour';

/** A faded plot's entry, as already chosen: the plot and the lines picked (pool indexes, from 0). */
export interface FadedPlotChoice {
  /** The plot kind id (stations.json `plotKinds`): "field". */
  kind: string;
  /** The Virtue's word id, or null for a plot with none. */
  virtue: string | null;
  keeping: number;
  waiting: number;
  book: GuestbookBook;
  /** The plot's label as the away card writes it (`plotLabel`): "Old field", "Field 2". */
  label: string;
  /** The owner's island Name in Old Letters, in a neighbour's book; null when the reader can't be shown it. */
  name?: string | null;
}

/**
 * Build a faded plot's entry from the lines chosen. In a neighbour's book the
 * signature goes on with the owner's island Name, but only for letters that
 * pass the safe-letters filter, strict (as the Writ named them, `validateIslandName`):
 * any other value, or none, and the signature stops at the label (Lore §14.30:
 * "If the book's reader cannot be shown the Name, the signature stops at the
 * label"). Throws on a pool index the data does not have: the pick is the caller's bug.
 */
export function fadedPlotEntry(choice: FadedPlotChoice, data: GuestbookData = GUESTBOOK, refs?: ScriptRefs): GuestbookEntry {
  const { faded } = data;
  const keeping = faded.keeping[choice.keeping];
  const waiting = faded.waiting[choice.waiting];
  if (keeping === undefined || waiting === undefined) throw new Error(`fadedPlotEntry: no keeping line ${choice.keeping} or waiting line ${choice.waiting}`);
  const fill = (line: ScriptLine, values: Readonly<Record<string, string>> = {}): string => (refs === undefined ? fillLine(line, values) : fillLine(line, values, refs));
  const opening = choice.virtue === null ? fill(faded.openingBare, { ground: choice.kind }) : fill(faded.openingVirtue, { epithet: choice.virtue, ground: choice.kind });
  const thanks = choice.book === 'own' ? faded.thanksOwn : faded.thanksNeighbour;
  const body = [opening, fill(keeping), fill(waiting), fill(thanks)].join(' ');
  const name = choice.book === 'neighbour' ? (choice.name ?? null) : null;
  const showName = name !== null && name.trim() !== '' && isSafe(name, { strict: true }).ok;
  const signature = showName ? fill(faded.signatureNeighbour, { label: choice.label, name }) : fill(faded.signatureOwn, { label: choice.label });
  return { body, signature };
}

/** The Youth's generic entry at `index` (from 0; its number in Lore §15.10 less one), with his signature. */
export function youthEntry(index: number, data: GuestbookData = GUESTBOOK): GuestbookEntry {
  const entry = data.youth.entries[index];
  if (entry === undefined) throw new Error(`youthEntry: no entry ${index}`);
  return { body: fillLine(entry.line), signature: fillLine(data.youth.signature) };
}

/** The safe sample Name the combinations sign with: the Name has passed the filter before it gets here, and only its being there matters to the body. */
const SAMPLE_NAME = 'אמת';

/**
 * Every faded-plot entry the data can build: every plot kind with no Virtue
 * and with each Virtue that has an epithet, times every keeping line, every
 * waiting line, both books, and (in a neighbour's book) the signature with and
 * without the Name.
 */
export function fadedCombinations(data: GuestbookData, refs: ScriptRefs = SHIPPED_REFS): { choice: FadedPlotChoice; entry: GuestbookEntry }[] {
  const out: { choice: FadedPlotChoice; entry: GuestbookEntry }[] = [];
  const virtues = [null, ...refs.words.filter((w) => w.epithet !== null)];
  for (const kind of refs.plotKinds)
    for (const virtue of virtues)
      for (let keeping = 0; keeping < data.faded.keeping.length; keeping++)
        for (let waiting = 0; waiting < data.faded.waiting.length; waiting++)
          for (const [book, name] of [['own', null], ['neighbour', null], ['neighbour', SAMPLE_NAME]] as const) {
            const choice: FadedPlotChoice = { kind: kind.id, virtue: virtue?.id ?? null, keeping, waiting, book, label: baseLabelOf(virtue?.epithet ?? null, kind.name), name };
            out.push({ choice, entry: fadedPlotEntry(choice, data, refs) });
          }
  return out;
}

const LORE_FIX = "don't change the text, flag it to LORE";

/**
 * Check data/script/guestbook.json-shaped data; every problem is listed. Each
 * line through `parseScriptLine` (its speaker, drawable, no Old Letters typed,
 * only the slots the game fills there), the slot declarations, the pools,
 * each Youth entry's `earliestSlot` (and that the first slots can all be
 * filled), and every body the data can build, against `GUESTBOOK_MAX_CHARS`.
 */
export function validateGuestbookData(data: unknown, refs: ScriptRefs = SHIPPED_REFS): ContentResult<GuestbookData> {
  if (!isObject(data)) return { ok: false, problems: ['expected an object'] };
  const problems: string[] = [];
  const say = (here: string, what: string, fix?: string): void => void problems.push(problem(here, null, what, fix));
  const extra = Object.keys(data).filter((k) => !['$comment', 'slots', 'faded', 'youth'].includes(k));
  if (extra.length > 0) problems.push(`unknown field(s) ${extra.join(', ')}`);

  // The slots: exactly the code's, each of its kind (a new slot or kind is the code's first).
  const slots = isObject(data.slots) ? data.slots : null;
  if (slots === null) say('slots', 'must be an object: each slot name with { kind }');
  else
    for (const name of new Set([...Object.keys(GUESTBOOK_SLOTS), ...Object.keys(slots)])) {
      const want = GUESTBOOK_SLOTS[name];
      const got = slots[name];
      if (want === undefined) say(`slots.${name}`, 'the game fills no slot of this name in a guestbook', 'a new slot is a code change first, MAIN adds it (lead-dev)');
      else if (!isObject(got) || got.kind !== want.kind || Object.keys(got).length !== 1) say(`slots.${name}`, `must be { "kind": "${want.kind}" }`);
    }

  const read = <W extends Speaker>(entry: unknown, here: string, speaker: W, filled: readonly string[], fields: readonly string[] = []): { line: ScriptLine<W> | null; extra: Record<string, unknown> } | null =>
    parseScriptLine<W>(entry, here, problems, { speakers: [speaker], slots: GUESTBOOK_SLOTS, filled, fields, refs });

  // A faded plot's lines.
  const faded: Partial<Record<FadedSingle, ScriptLine<'faded'>>> & Partial<Record<FadedPool, ScriptLine<'faded'>[]>> = {};
  if (!isObject(data.faded)) say('faded', 'must be an object: the opening, the pools, the thanks lines and the signatures');
  else {
    const fadedData = data.faded;
    const unknown = Object.keys(fadedData).filter((k) => !Object.hasOwn(FADED_FILLS, k));
    if (unknown.length > 0) say('faded', `unknown field(s) ${unknown.join(', ')}`, 'a new line is a code change first, MAIN adds it (lead-dev)');
    for (const field of Object.keys(FADED_FILLS) as FadedField[]) {
      const here = `faded.${field}`;
      const value = fadedData[field];
      if (value === undefined) {
        say(here, 'missing: the entry is built from it', "LORE's text goes back in, word for word");
        continue;
      }
      if ((FADED_POOLS as readonly string[]).includes(field)) {
        if (!Array.isArray(value) || value.length === 0) {
          say(here, 'must be a non-empty list of lines { who, text }');
          continue;
        }
        const pool: ScriptLine<'faded'>[] = [];
        value.forEach((entry, i) => {
          const line = read(entry, `${here}[${i}]`, 'faded', FADED_FILLS[field])?.line;
          if (line) pool.push(line);
        });
        faded[field as FadedPool] = pool;
      } else {
        const line = read(value, here, 'faded', FADED_FILLS[field])?.line;
        if (line) faded[field as FadedSingle] = line;
      }
    }
  }

  // The Youth's entries.
  const entries: YouthEntry[] = [];
  let signature: ScriptLine<'youth'> | null = null;
  if (!isObject(data.youth)) say('youth', 'must be an object: entries and signature');
  else {
    const youth = data.youth;
    const unknown = Object.keys(youth).filter((k) => !['entries', 'signature'].includes(k));
    if (unknown.length > 0) say('youth', `unknown field(s) ${unknown.join(', ')}`);
    signature = read(youth.signature, 'youth.signature', 'youth', [])?.line ?? null;
    const list: unknown = youth.entries;
    if (!Array.isArray(list) || list.length === 0) say('youth.entries', 'must be a non-empty list of { who, text, earliestSlot }');
    else {
      const count = list.length;
      list.forEach((entry: unknown, i) => {
        const here = `youth.entries[${i}]`;
        const parsed = read(entry, here, 'youth', [], ['earliestSlot']);
        if (parsed === null) return;
        const slot = parsed.extra.earliestSlot;
        if (typeof slot !== 'number' || !Number.isSafeInteger(slot) || slot < 1 || slot > count)
          say(here, `earliestSlot must be a whole number from 1 to ${count} (the entries in the bank)`, 'GAME DESIGN sets it (game-designer)');
        else if (parsed.line) entries.push({ line: parsed.line, earliestSlot: slot });
      });
      // Generic slots 1..p need p entries allowed by then, or the server's shuffle has nothing to put there.
      if (entries.length === count)
        for (let p = 1; p <= entries.length; p++) {
          const allowed = entries.filter((e) => e.earliestSlot <= p).length;
          if (allowed < p) {
            say('youth.entries', `only ${allowed} entr${allowed === 1 ? 'y' : 'ies'} may fill the first ${p} generic slots`, 'GAME DESIGN lowers an earliestSlot (game-designer)');
            break;
          }
        }
    }
  }

  if (problems.length > 0) return { ok: false, problems };
  const parsed: GuestbookData = {
    faded: faded as GuestbookData['faded'],
    youth: { entries, signature: signature as ScriptLine<'youth'> },
  };

  // Every body the data builds, against the cap, by the lines that make it.
  for (const { choice, entry } of fadedCombinations(parsed, refs)) {
    // The Name is in the signature only, so the body with it is the body without it.
    if (choice.name !== null && choice.name !== undefined) continue;
    const long = tooLong(entry.body, GUESTBOOK_MAX_CHARS);
    if (long === null) continue;
    const virtue = choice.virtue === null ? 'no Virtue' : `Virtue ${choice.virtue}`;
    say('faded', `the ${choice.kind} with ${virtue}, keeping[${choice.keeping}], waiting[${choice.waiting}] and thanks${choice.book === 'own' ? 'Own' : 'Neighbour'} build an entry of ${long} before the signature`, LORE_FIX);
  }
  entries.forEach((entry, i) => {
    const long = tooLong(fillLine(entry.line, {}, refs), GUESTBOOK_MAX_CHARS);
    if (long !== null) say(`youth.entries[${i}]`, `${long} before the signature`, LORE_FIX);
  });
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, data: parsed };
}

function loadGuestbook(): GuestbookData {
  const result = validateGuestbookData(guestbookJson);
  if (!result.ok) {
    const none: ScriptLine<'faded'> = { who: 'faded', text: '' };
    const noSignature: ScriptLine<'youth'> = { who: 'youth', text: '' };
    return shippedFailed('script/guestbook.json', result.problems, {
      faded: { openingVirtue: none, openingBare: none, keeping: [], waiting: [], thanksOwn: none, thanksNeighbour: none, signatureOwn: none, signatureNeighbour: none },
      youth: { entries: [], signature: noSignature },
    });
  }
  return result.data;
}

/** data/script/guestbook.json, checked. */
export const GUESTBOOK: GuestbookData = loadGuestbook();
