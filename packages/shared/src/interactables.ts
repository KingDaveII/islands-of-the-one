import interactablesJson from '../data/interactables.json' with { type: 'json' };
import { isDuplicate, isKebabId, isObject, ownerFix, problem, unknownFields, type ContentResult } from './content-checks.js';
import { itemIdIn, SHIPPED_ITEM_REFS, type ItemRef } from './items.js';
import { reachFromStart, roomTemplates, type RoomTemplate } from './rooms.js';
import { parseScriptLine, type ScriptLine } from './script.js';
import { shippedFailed } from './shipped.js';

/**
 * Interactables as data (docs/design/content.md "Interactables",
 * docs/tasks/content-pipeline.md CP3): the things in a room that need an
 * interact press, in data/interactables.json. **Definitions** say what a
 * thing is (its type, its tooltip, a Pickup's item and who may take it);
 * **placements** put a definition on a cell of a room template of rooms.json,
 * which stays geometry.
 *
 * The data decides nothing of value. The client reads the placements to draw
 * the prompt; what a press does is the server's. A Take is a grant the server
 * makes through `inventory.apply`, checking the definition's item and claim
 * itself (`pickupDef`; apps/server/src/pickups, docs/design/inventory.md
 * "Pickups"): nothing here grants.
 *
 * The holding's things (stations, plots, the store, the rack, the post,
 * Kesh's rock) stay in holding.json.
 */

/**
 * Game design's seven interactable types, each with its one verb (Game design
 * -> Interactables). The verb on the prompt comes from the type, never from
 * the data, so a prompt can't drift from this table.
 */
export const INTERACTABLE_VERBS = {
  inspect: 'Look',
  talk: 'Talk',
  use: 'Use',
  station: 'Work',
  board: 'Board',
  sign: 'Sign',
  pickup: 'Take',
} as const;
export type InteractableType = keyof typeof INTERACTABLE_VERBS;
export const INTERACTABLE_TYPES = Object.keys(INTERACTABLE_VERBS) as InteractableType[];

/** The verb a type's prompt shows: "Take" for a Pickup. */
export function interactableVerb(type: InteractableType): string {
  return INTERACTABLE_VERBS[type];
}

/**
 * Who may take a Pickup (Game design, "Why Take is its own type"):
 * `one-per-player` each player takes their own, and it leaves only their
 * world; `first-come` the first player to take it takes it from everyone;
 * `shared-pool` it holds `pool` takes in all, each press takes one, and it
 * leaves the world when the pool is empty. The server keeps the claim.
 */
export const PICKUP_CLAIMS = ['one-per-player', 'first-come', 'shared-pool'] as const;
export type PickupClaim = (typeof PICKUP_CLAIMS)[number];

interface InteractableBase {
  /** Kebab-case, unique in the file, permanent once shipped. */
  id: string;
  /** The thing's tooltip, a script line in the `tooltip` voice with no slots. */
  tooltip: ScriptLine<'tooltip'>;
}

/** A Pickup: one press, no panel; the server puts `quantity` of `itemId` in the pack and the thing leaves the world. */
export interface PickupDef extends InteractableBase {
  type: 'pickup';
  /** An item of items.json. */
  itemId: string;
  /** How many one Take gives; 1 when the file doesn't say. */
  quantity: number;
  claim: PickupClaim;
  /** How many takes the thing holds in all (a player takes at most one of them): there exactly when `claim` is `shared-pool`. */
  pool?: number;
}

/** An interactable of another type: it has no fields of its own yet. */
export interface PlainInteractableDef extends InteractableBase {
  type: Exclude<InteractableType, 'pickup'>;
}

export type InteractableDef = PickupDef | PlainInteractableDef;

/** A definition placed on a cell of a room template. */
export interface InteractablePlacement {
  /** The `name` of a template of rooms.json. */
  template: string;
  /** A definition's id. */
  id: string;
  /** The cell, from 0 at the room's west wall and its north wall. */
  col: number;
  row: number;
}

/** interactables.json once checked. */
export interface InteractablesData {
  /**
   * The one line a refused Take shows when the pack is full, for any pickup
   * (LORE's words, a line in the `hint` voice with no slots): the server's
   * answer carries it. Null in a file that has none, which is a file that
   * defines no pickup.
   */
  packFull: ScriptLine<'hint'> | null;
  /** No player start, spawn point or chest within this many tiles of a placement (the square round its cell). */
  clearTiles: number;
  definitions: readonly InteractableDef[];
  placements: readonly InteractablePlacement[];
}

/** What the validator reads from other content files: the items and the room templates. Tests feed fixtures. */
export interface InteractableRefs {
  items: readonly ItemRef[];
  rooms: readonly RoomTemplate[];
}

/** The longest id a definition may have: the server stores it with a claim, and a Take names it in its body. */
export const MAX_INTERACTABLE_ID_LENGTH = 64;

const FILE_KEYS = ['$comment', 'clearTiles', 'packFull', 'definitions', 'placements'];
const DEFINITION_KEYS = ['id', 'type', 'tooltip'];
const PICKUP_KEYS = ['itemId', 'quantity', 'claim', 'pool'];
const PLACEMENT_KEYS = ['template', 'id', 'col', 'row'];
const isPositiveInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const isCellNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const main = (action: string): string => ownerFix('MAIN', action);
const design = (action: string): string => ownerFix('GAME DESIGN', action);
const NEW_FIELD = main('adds the field to the format first, or it goes');
/** What a placement's cell must be, and what must not stand near it. */
const FLOOR = '.';
const KEEP_CLEAR: Readonly<Record<string, string>> = { P: 'the player start', S: 'a spawn point', C: 'a chest' };

/**
 * Check interactables.json-shaped data; every problem is listed, not just the
 * first, each as `<path> (<id>): <what is wrong>; <who does what>`
 * (docs/design/content.md). The file: `clearTiles`; `packFull`, a line in the
 * `hint` voice with no slots, there whenever a definition is a pickup. Each definition: a
 * kebab-case id, unique; a type of `INTERACTABLE_TYPES`; its tooltip, a line
 * in the `tooltip` voice with no slots; for a Pickup, `itemId` an item of
 * `refs.items`, `quantity` a positive whole number when given, `claim` one of
 * `PICKUP_CLAIMS`, `pool` a positive whole number exactly when the claim is
 * `shared-pool`; and none of those four on another type. Each placement: a
 * definition's id; a template of `refs.rooms`; a cell inside it that is plain
 * floor, can be walked to from the player start, has no player start, spawn
 * point or chest within `clearTiles` tiles, and holds no other placement.
 */
export function validateInteractablesData(
  data: unknown,
  refs: InteractableRefs = { items: SHIPPED_ITEM_REFS, rooms: roomTemplates },
): ContentResult<InteractablesData> {
  if (!isObject(data) || !Array.isArray(data.definitions) || !Array.isArray(data.placements))
    return { ok: false, problems: [problem('', null, 'expected { clearTiles, definitions: [...], placements: [...] }', main("restores the file's shape"))] };
  const problems: string[] = [];
  const extra = unknownFields(data, FILE_KEYS);
  if (extra) problems.push(problem('', null, extra, NEW_FIELD));
  const { clearTiles } = data;
  const clearOk = isCellNumber(clearTiles);
  if (!clearOk) problems.push(problem('clearTiles', null, 'must be a whole number of tiles, 0 or more', design('sets it')));
  // The full-pack line: one for every pickup, so it is the file's, not a definition's.
  let packFull: ScriptLine<'hint'> | null = null;
  const packFullBefore = problems.length;
  if (data.packFull !== undefined) packFull = parseScriptLine(data.packFull, 'packFull', problems, { speakers: ['hint'] })?.line ?? null;
  const packFullOk = problems.length === packFullBefore;

  // The definitions.
  const isItem = itemIdIn(refs.items);
  const definitions: InteractableDef[] = [];
  const seen = new Set<string>();
  const types: readonly string[] = INTERACTABLE_TYPES;
  const claims: readonly string[] = PICKUP_CLAIMS;
  data.definitions.forEach((entry: unknown, i) => {
    const path = `definitions[${i}]`;
    if (!isObject(entry)) {
      problems.push(problem(path, null, 'not an object', design('writes it as { id, type, tooltip: { who, text } }')));
      return;
    }
    const { id, type, itemId, quantity, claim, pool } = entry;
    if (!isKebabId(id)) {
      problems.push(problem(path, null, 'id must be kebab-case (lowercase letters, digits and dashes, starting with a letter)', design('names it')));
      return;
    }
    const before = problems.length;
    const add = (what: string, fix: string): void => void problems.push(problem(path, id, what, fix));
    if (isDuplicate(seen, id)) add('another definition already has this id', design('renames the new one (a shipped id is never renamed)'));
    if (id.length > MAX_INTERACTABLE_ID_LENGTH) add(`id is ${id.length} characters; at most ${MAX_INTERACTABLE_ID_LENGTH}`, design('shortens it before it ships'));
    const unknown = unknownFields(entry, [...DEFINITION_KEYS, ...PICKUP_KEYS]);
    if (unknown) add(unknown, NEW_FIELD);
    const knownType = typeof type === 'string' && types.includes(type);
    if (!knownType) add(`type must be one of ${types.join(', ')}`, design('picks the type; a new type is a code change first'));
    // The tooltip: a script line, checked like every other (the voice, drawable, no Old Letters typed); it has no slots.
    let tooltip: ScriptLine<'tooltip'> | null = null;
    if (entry.tooltip === undefined) add('tooltip is missing: a line { "who": "tooltip", "text": "..." }', 'LORE writes the text (lore-writer)');
    else tooltip = parseScriptLine(entry.tooltip, `${path}.tooltip`, problems, { speakers: ['tooltip'] })?.line ?? null;

    if (knownType && type !== 'pickup') {
      // Only a Pickup gives an item: on another type these fields would be a grant nobody checks.
      const stray = PICKUP_KEYS.filter((key) => entry[key] !== undefined);
      if (stray.length > 0)
        add(`${stray.join(', ')}: only a pickup has ${stray.length === 1 ? 'this field' : 'these fields'} (this is ${type})`, design('takes them out, or makes it a pickup'));
    }
    if (type === 'pickup') {
      if (!isItem(itemId)) add('itemId must be an item of items.json', design('names the item; a new item goes into items.json first'));
      if (quantity !== undefined && !isPositiveInt(quantity)) add('quantity must be a positive whole number (1 when left out)', design('sets it'));
      const knownClaim = typeof claim === 'string' && claims.includes(claim);
      if (!knownClaim) add(`claim must be one of ${claims.join(', ')}`, design('says who may take it'));
      else if (claim === 'shared-pool') {
        if (!isPositiveInt(pool)) add('pool must be a positive whole number for a shared-pool pickup: how many takes it holds in all', design('sets it'));
      } else if (pool !== undefined) add(`pool is for a shared-pool pickup only (this claim is ${claim})`, design('takes it out, or makes the claim shared-pool'));
    }
    if (problems.length > before || tooltip === null) return;
    if (type === 'pickup')
      definitions.push({
        id,
        type,
        tooltip,
        itemId: itemId as string,
        quantity: quantity === undefined ? 1 : (quantity as number),
        claim: claim as PickupClaim,
        ...(pool === undefined ? {} : { pool: pool as number }),
      });
    else definitions.push({ id, type: type as PlainInteractableDef['type'], tooltip });
  });

  // The placements. A definition with problems of its own is still one a placement may name: it reports itself.
  const placements: InteractablePlacement[] = [];
  const taken = new Set<string>();
  const reach = new Map<string, ReturnType<typeof reachFromStart>>();
  data.placements.forEach((entry: unknown, i) => {
    const path = `placements[${i}]`;
    if (!isObject(entry)) {
      problems.push(problem(path, null, 'not an object', design('writes it as { template, id, col, row }')));
      return;
    }
    const { template, id, col, row } = entry;
    const before = problems.length;
    const add = (what: string, fix: string): void => void problems.push(problem(path, typeof id === 'string' ? id : null, what, fix));
    const unknown = unknownFields(entry, PLACEMENT_KEYS);
    if (unknown) add(unknown, NEW_FIELD);
    if (typeof id !== 'string' || !seen.has(id)) add('id must be the id of a definition in this file', design('places a thing that is defined, or defines it first'));
    const room = typeof template === 'string' ? refs.rooms.find((t) => t.name === template) : undefined;
    if (!room) add(`template must be the name of a room of rooms.json (${refs.rooms.map((t) => t.name).join(', ')})`, design('names the room'));
    const cellOk = isCellNumber(col) && isCellNumber(row);
    if (!cellOk) add('col and row must be whole numbers, 0 or more: the cell, counted from the west and the north wall', design('sets them'));
    if (room && cellOk && typeof template === 'string') {
      const where = `(${col}, ${row})`;
      const at = (c: number, r: number): string => room.tiles[r]?.[c] ?? '#';
      const rows = room.tiles.length;
      const cols = room.tiles[0]?.length ?? 0;
      if (col >= cols || row >= rows) add(`${where} is outside ${room.name}, which is ${cols} by ${rows} tiles`, design('moves it into the room'));
      else if (at(col, row) !== FLOOR) add(`${where} in ${room.name} is "${at(col, row)}", not plain floor (.)`, design('moves it to a floor tile'));
      else {
        if (!reach.has(room.name)) reach.set(room.name, reachFromStart(room));
        const reached = reach.get(room.name);
        if (reached && !reached(col, row)) add(`${where} in ${room.name} can't be reached from the player start over floor`, design('moves it, or opens a way to it'));
        if (clearOk) {
          const near: string[] = [];
          // Only the part of the square that is inside the room: clearTiles has no upper bound, and a typo in it must not hang the check (#361).
          for (let r = Math.max(0, row - clearTiles); r <= Math.min(rows - 1, row + clearTiles); r++)
            for (let c = Math.max(0, col - clearTiles); c <= Math.min(cols - 1, col + clearTiles); c++) {
              const what = KEEP_CLEAR[at(c, r)];
              if (what !== undefined) near.push(`${what} at (${c}, ${r})`);
            }
          if (near.length > 0)
            add(`${where} in ${room.name} is within ${clearTiles} tile${clearTiles === 1 ? '' : 's'} (clearTiles) of ${near.join(', ')}`, design('moves it clear'));
        }
        if (isDuplicate(taken, `${room.name}\n${col},${row}`)) add(`${where} in ${room.name} already holds another placement`, design('moves one'));
      }
    }
    if (problems.length === before) placements.push({ template: template as string, id: id as string, col: col as number, row: row as number });
  });

  // A refused Take needs its line: a file that defines a pickup and has none would leave the server without words.
  if (data.packFull === undefined && packFullOk && data.definitions.some((entry: unknown) => isObject(entry) && entry.type === 'pickup'))
    problems.push(
      problem('packFull', null, 'is missing, and the file defines a pickup: the line a refused Take shows when the pack is full, { "who": "hint", "text": "..." }', 'LORE writes the text (lore-writer)'),
    );

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, data: { clearTiles: clearTiles as number, packFull, definitions, placements } };
}

function loadInteractables(): InteractablesData {
  const result = validateInteractablesData(interactablesJson);
  if (!result.ok) return shippedFailed('interactables.json', result.problems, { clearTiles: 0, packFull: null, definitions: [], placements: [] });
  return result.data;
}

/** interactables.json, checked on load. */
export const INTERACTABLES: InteractablesData = loadInteractables();

/** The definition with this id, from `data` (the shipped file unless a test feeds its own). */
export function interactableDef(id: string, data: InteractablesData = INTERACTABLES): InteractableDef | undefined {
  return data.definitions.find((def) => def.id === id);
}

/**
 * The Pickup with this id, or undefined when there is none or the thing is no
 * Pickup: what the server's Take reads (the item, the quantity, the claim)
 * before it grants anything. The client's word for it is never trusted.
 */
export function pickupDef(id: string, data: InteractablesData = INTERACTABLES): PickupDef | undefined {
  const def = interactableDef(id, data);
  return def?.type === 'pickup' ? def : undefined;
}

/** The line a refused Take answers with when the pack is full: the file's `packFull`, LORE's words. */
export function pickupPackFullText(data: InteractablesData = INTERACTABLES): string | null {
  return data.packFull?.text ?? null;
}

/** The placements in the room template of this name, in file order. */
export function placementsIn(template: string, data: InteractablesData = INTERACTABLES): InteractablePlacement[] {
  return data.placements.filter((placement) => placement.template === template);
}
