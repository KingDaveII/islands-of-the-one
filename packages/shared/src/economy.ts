import economyJson from '../data/economy.json' with { type: 'json' };
import { isDuplicate, isObject, ownerFix, problem, unknownFields, type ContentResult } from './content-checks.js';
import { SHIPPED_ITEM_REFS, type ItemRef } from './items.js';
import { shippedFailed } from './shipped.js';

/**
 * Economy v1 as data (data/economy.json, docs/design/content.md "Economy
 * numbers"; the book: game-design.md, Holding & village, Economy v1): the
 * ring multipliers, a Writ line's cost, the Weighing's rates, Puzur-Amurri's
 * stock and what the Wet House pays. GAME DESIGN's starting values, validated
 * on load like every content file.
 *
 * Two are read today: `plotRenameGin` (plots.ts, a plot's rename) and line
 * 2's fee (the Writ panel's greyed line). The rest waits: the Weighing, the
 * stalls and the Writing desk are M3 and M4, and so is settling a run's
 * glass. This module holds the numbers and the one piece of math the book
 * states over them (`writLineCost`), so that nothing in apps or the sim
 * spells a number out.
 * Every price is in sealed gin, whole beads.
 */

/** The rings of the Hollow map, I to V: `ringGlassPermille` has one entry for each. */
export const RING_COUNT = 5;

/** A rate at the Weigh-House counter: `items` of `itemId` weigh to `gin` sealed gin. */
export interface WeighingRate {
  itemId: string;
  items: number;
  gin: number;
}

/** A price at a stall, for one of `itemId`; `perTide` is the most per player per tide (left out: no limit). */
export interface Offer {
  itemId: string;
  gin: number;
  perTide?: number;
}

export interface EconomyData {
  /** What a ring multiplies an enemy's Sparkglass drop by, rings I to V, in permille. */
  ringGlassPermille: readonly number[];
  /** The scribe's fee for Writ line 2, in gin. */
  lineGin: number;
  /** Each further line's fee is the line before's times this. */
  lineGinFactor: number;
  /** The one Writ clay every new line needs, in gin. */
  lineClayGin: number;
  /** Line n needs Scribing level this times (n - 1). */
  lineScribingPerLine: number;
  /**
   * The part of the unprocessed materials carried that a death leaves, in
   * permille; the rest sinks. The wild glass's half is the sim's
   * (`tuning.json` `run.sparkglassKeptOnDeath`), not this.
   */
  deathMaterialsKeptPermille: number;
  /** What changing an already named plot's sentence costs, in gin; the first naming is free. */
  plotRenameGin: number;
  weighing: {
    /** The Concord rate, for a certified Writ. */
    certified: readonly WeighingRate[];
    /** The rate for a Writ without its rim-band, for the items it names. */
    uncertified: readonly WeighingRate[];
  };
  /** Puzur-Amurri's stall: what he buys (he pays gin) and sells (he takes gin). */
  puzur: { buys: readonly Offer[]; sells: readonly Offer[] };
  /** What the Wet House pays for one of an item. */
  wetHouse: { buys: readonly Offer[] };
}

const KEYS = [
  '$comment',
  'ringGlassPermille',
  'lineGin',
  'lineGinFactor',
  'lineClayGin',
  'lineScribingPerLine',
  'deathMaterialsKeptPermille',
  'plotRenameGin',
  'weighing',
  'puzur',
  'wetHouse',
];

const design = (action: string): string => ownerFix('GAME DESIGN', action);
const NEW_FIELD = ownerFix('MAIN', 'adds a field to the format first');
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** A parsed entry and where it stands in the file (`puzur.buys[0]`), for the checks across lists. */
interface Parsed<T> {
  value: T;
  at: string;
}

/** The entries of a list of `{ itemId, ...numbers }`, each checked against the items; problems go to `problems`. */
function parseEntries<T extends { itemId: string }>(
  list: unknown,
  path: string,
  shape: string,
  required: readonly string[],
  optional: readonly string[],
  itemProblem: (item: ItemRef) => string | null,
  items: readonly ItemRef[],
  problems: string[],
): Parsed<T>[] {
  if (!Array.isArray(list)) {
    problems.push(problem(path, null, `must be a list of ${shape}`, design('writes it')));
    return [];
  }
  const seen = new Set<string>();
  const entries: Parsed<T>[] = [];
  list.forEach((entry: unknown, i) => {
    const at = `${path}[${i}]`;
    if (!isObject(entry)) {
      problems.push(problem(at, null, 'not an object', design(`writes it as ${shape}`)));
      return;
    }
    const id = typeof entry.itemId === 'string' ? entry.itemId : null;
    const before = problems.length;
    const add = (what: string, fix: string): void => void problems.push(problem(at, id, what, fix));
    const extra = unknownFields(entry, ['itemId', ...required, ...optional]);
    if (extra) add(extra, NEW_FIELD);
    const item = items.find((ref) => ref.id === id);
    if (!item) add('itemId must be an item of items.json', design('names an item that exists'));
    else {
      const wrong = itemProblem(item);
      if (wrong) add(wrong, design('names another item'));
      if (isDuplicate(seen, item.id)) add('this item is listed twice', design('keeps one entry'));
    }
    for (const key of required) if (!isCount(entry[key])) add(`${key} must be a positive whole number`, design('sets it'));
    for (const key of optional)
      if (entry[key] !== undefined && !isCount(entry[key])) add(`${key} must be a positive whole number, or left out`, design('sets it or takes it out'));
    if (problems.length > before || id === null) return;
    const parsed: Record<string, unknown> = { itemId: id };
    for (const key of [...required, ...optional]) if (entry[key] !== undefined) parsed[key] = entry[key];
    entries.push({ value: parsed as T, at });
  });
  return entries;
}

/** An object with exactly these lists, or null (and a problem). */
function section(data: Record<string, unknown>, key: string, lists: readonly string[], problems: string[]): Record<string, unknown> | null {
  const value = data[key];
  if (!isObject(value)) {
    problems.push(problem(key, null, `must be { ${lists.join(', ')} }`, design('writes it')));
    return null;
  }
  const extra = unknownFields(value, lists);
  if (extra) problems.push(problem(key, null, extra, NEW_FIELD));
  return value;
}

const RATE_SHAPE = '{ itemId, items, gin }';
const OFFER_SHAPE = '{ itemId, gin, perTide? }';
const mustBeGlass = (item: ItemRef): string | null => (item.kind === 'sparkglass' ? null : `only Sparkglass is weighed (this is ${item.kind === '' ? 'no kind' : item.kind})`);
const notCurrency = (item: ItemRef): string | null => (item.kind === 'currency' ? 'gin is not traded for gin' : null);

/**
 * Check economy.json-shaped data against the items of items.json (`items`);
 * every problem is listed, not just the first, each as `<path> (<item>):
 * <what is wrong>; <what to do>`.
 */
export function validateEconomyData(data: unknown, items: readonly ItemRef[] = SHIPPED_ITEM_REFS): ContentResult<EconomyData> {
  if (!isObject(data)) return { ok: false, problems: [problem('', null, 'expected an object', ownerFix('MAIN', "restores the file's shape"))] };
  const problems: string[] = [];
  const extra = unknownFields(data, KEYS);
  if (extra) problems.push(problem('', null, extra, NEW_FIELD));

  const rings = data.ringGlassPermille;
  if (!Array.isArray(rings) || rings.length !== RING_COUNT || !rings.every(isCount))
    problems.push(problem('ringGlassPermille', null, `must be ${RING_COUNT} positive whole numbers, rings I to V, in permille`, design('sets them')));
  else if (rings.some((value: number, i) => i > 0 && value < (rings[i - 1] as number)))
    problems.push(problem('ringGlassPermille', null, 'a deeper ring gives less than the ring before', design('orders them')));

  for (const key of ['lineGin', 'lineGinFactor', 'lineClayGin', 'lineScribingPerLine', 'plotRenameGin'])
    if (!isCount(data[key])) problems.push(problem(key, null, 'must be a positive whole number', design('sets it')));
  const kept = data.deathMaterialsKeptPermille;
  if (typeof kept !== 'number' || !Number.isSafeInteger(kept) || kept < 0 || kept > 1000)
    problems.push(problem('deathMaterialsKeptPermille', null, 'must be a whole number from 0 to 1000 (permille)', design('sets it')));

  const weighing = section(data, 'weighing', ['certified', 'uncertified'], problems);
  const certified = weighing ? parseEntries<WeighingRate>(weighing.certified, 'weighing.certified', RATE_SHAPE, ['items', 'gin'], [], mustBeGlass, items, problems) : [];
  const uncertified = weighing ? parseEntries<WeighingRate>(weighing.uncertified, 'weighing.uncertified', RATE_SHAPE, ['items', 'gin'], [], mustBeGlass, items, problems) : [];
  if (weighing && Array.isArray(weighing.certified) && weighing.certified.length === 0)
    problems.push(problem('weighing.certified', null, 'is empty: the counter weighs nothing', design('adds the Concord rates')));
  for (const { value: rate, at } of uncertified) {
    const full = certified.find((c) => c.value.itemId === rate.itemId)?.value;
    if (!full) problems.push(problem(at, rate.itemId, 'has no certified rate: the counter does not weigh it', design('adds its certified rate, or takes this out')));
    // Compared as cross products, so no rate is ever divided.
    else if (rate.gin * full.items > full.gin * rate.items)
      problems.push(problem(at, rate.itemId, 'pays more than the certified rate', design('lowers it: an uncertified Writ never weighs better')));
  }

  const puzur = section(data, 'puzur', ['buys', 'sells'], problems);
  const buys = puzur ? parseEntries<Offer>(puzur.buys, 'puzur.buys', OFFER_SHAPE, ['gin'], ['perTide'], notCurrency, items, problems) : [];
  const sells = puzur ? parseEntries<Offer>(puzur.sells, 'puzur.sells', OFFER_SHAPE, ['gin'], ['perTide'], notCurrency, items, problems) : [];
  for (const { value: buy, at } of buys) {
    const sell = sells.find((s) => s.value.itemId === buy.itemId)?.value;
    if (sell && buy.gin > sell.gin)
      problems.push(problem(at, buy.itemId, `he pays ${buy.gin} gin for what he sells at ${sell.gin}`, design('closes the gap: it mints gin')));
  }

  const wetHouse = section(data, 'wetHouse', ['buys'], problems);
  const wetBuys = wetHouse ? parseEntries<Offer>(wetHouse.buys, 'wetHouse.buys', OFFER_SHAPE, ['gin'], ['perTide'], notCurrency, items, problems) : [];

  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    data: {
      ringGlassPermille: rings as number[],
      lineGin: data.lineGin as number,
      lineGinFactor: data.lineGinFactor as number,
      lineClayGin: data.lineClayGin as number,
      lineScribingPerLine: data.lineScribingPerLine as number,
      deathMaterialsKeptPermille: kept as number,
      plotRenameGin: data.plotRenameGin as number,
      weighing: { certified: certified.map((e) => e.value), uncertified: uncertified.map((e) => e.value) },
      puzur: { buys: buys.map((e) => e.value), sells: sells.map((e) => e.value) },
      wetHouse: { buys: wetBuys.map((e) => e.value) },
    },
  };
}

function loadEconomyData(): EconomyData {
  const result = validateEconomyData(economyJson);
  if (!result.ok)
    return shippedFailed('economy.json', result.problems, {
      ringGlassPermille: [],
      lineGin: 0,
      lineGinFactor: 0,
      lineClayGin: 0,
      lineScribingPerLine: 0,
      deathMaterialsKeptPermille: 0,
      plotRenameGin: 0,
      weighing: { certified: [], uncertified: [] },
      puzur: { buys: [], sells: [] },
      wetHouse: { buys: [] },
    });
  return result.data;
}

export const economyData: EconomyData = loadEconomyData();

/** What scribing a Writ line takes: the scribe's fee and the clay, in gin, and the Scribing level. */
export interface WritLineCost {
  /** The scribe's fee at the Writing desk. */
  gin: number;
  /** One Writ clay. */
  clayGin: number;
  /** The Scribing level the line needs. */
  scribing: number;
}

/**
 * What Writ line `line` costs (the book: "line n (n ≥ 2) costs 20 × 2^(n−2)
 * gin … plus one Writ clay (10 gin, flat), needs … Scribing level
 * 5 × (n − 1)"). Line 1 is the Name and is never scribed, so it, and anything
 * that is no whole line from 2 on, throws: a caller checks what a client sent
 * before it asks.
 */
export function writLineCost(line: number, economy: EconomyData = economyData): WritLineCost {
  if (!Number.isSafeInteger(line) || line < 2) throw new RangeError(`no Writ line ${line} is scribed: lines start at 2`);
  let gin = economy.lineGin;
  // Checked at every step, so a far line throws after the few steps the fee takes to outgrow a safe integer
  // instead of looping `line` times first; a fee that no longer changes (a factor of 1) needs no more steps.
  for (let n = 2; n < line; n += 1) {
    const next = gin * economy.lineGinFactor;
    if (next === gin) break;
    gin = next;
    if (!Number.isSafeInteger(gin)) break;
  }
  if (!Number.isSafeInteger(gin)) throw new RangeError(`Writ line ${line} costs more than can be counted`);
  return { gin, clayGin: economy.lineClayGin, scribing: economy.lineScribingPerLine * (line - 1) };
}
