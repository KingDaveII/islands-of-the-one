import {
  CONSUMABLE_SLOT_COUNT,
  defaultTuning,
  fillSlots,
  foundPerTide,
  InventoryReason,
  isSlotItem,
  normalizeSlots,
  roomTemplates,
  runItems,
  runPaceOk,
  tideIndex,
  type InventoryResponse,
  type RunEndResponse,
  type RunEndStatus,
  type RunSettledItem,
  type RunSlot,
  type RunStartResponse,
} from '@iot/shared';
import {
  createRun,
  DEFAULT_ENCOUNTER,
  encounterNames,
  encounterOf,
  hashRunState,
  isWeaponAvailable,
  stepRun,
  withEncounter,
  type RoomTemplate,
  type Tuning,
} from '@iot/sim';
import { and, eq, isNull, isNotNull } from 'drizzle-orm';
import type { Database, Transaction } from '../db/client.js';
import { kindled, runs, type RunRow } from '../db/schema.js';
import { giveKit, runWeaponRefusal } from '../holding/rack.js';
import type { Inventory, ItemChange } from '../inventory/index.js';
import { assignFound, capFinds, placeChanges, tallyRun, type ChestOpen } from './settle.js';

/**
 * Runs (docs/design/inventory.md "Runs"). The client plays a run with the
 * sim; the server fixes what matters at its start and decides what it was
 * worth at its end:
 *
 * - **start**: the weapon must be the one taken from the Kindled's rack
 *   (#272; the kit is given first to a Kindled who owns no weapon, as a
 *   holding request gives it). The seed, the weapon, the encounter (EF-6; any of
 *   the shipped tuning's `run.encounters` while the encounter picker is on,
 *   #330, else only the default, its `run.encounter`) and the
 *   rooms are recorded, and each
 *   assigned consumable slot is filled with up to its cap from the pack. The
 *   counts go back to the client as the run config's `items`: the sim never
 *   reads the inventory. Nothing moves yet; the Rations stay in the pack. A
 *   run of the Kindled still open is closed as abandoned, settling nothing.
 * - **end**: the client sends the input log; the server replays it with its
 *   own tuning (playing the recorded encounter) and rooms and settles the consumables in one
 *   `inventory.apply` (reason `run`, ref `run:<id>`): the used ones off the
 *   pack, the found ones onto it, what doesn't fit into the store (with
 *   `overfillStore`: a run always ends on the holding, nothing is lost and
 *   nothing refused). A second end answers the first one's result. A run
 *   whose recorded encounter the server no longer knows (a later release
 *   renamed or removed it; combat.md §9 keeps names append-only) can't be
 *   replayed: its end closes it as abandoned, settling nothing, and answers
 *   `no-run`, as for a run abandoned by a later start.
 */

/** The shipped tuning, as the client's runs start from it; the replay uses it, never the client's. */
const TUNING: Tuning = defaultTuning;

export type RunError =
  /** A weapon the sim can't run, an encounter the tuning has not, a room template that isn't in rooms.json, or a slot or item that can't be. */
  | 'bad-request'
  /** A run's weapon not on the Kindled's rack (#272). */
  | 'not-owned'
  /** A run's weapon on the rack but not the one taken (#272). */
  | 'not-taken'
  /** No open or settled run with that id for this Kindled. */
  | 'no-run'
  /** A log longer than the real time since the run's start allows (runPaceOk); the run stays open. */
  | 'too-fast';

export type RunResult<T> = { ok: true; value: T } | { ok: false; error: RunError; message: string };

export interface Runs {
  start(kindledId: string, req: { seed: number; weapon: string; encounter?: string; rooms?: string[] }, now: Date): Promise<RunResult<RunStartResponse>>;
  end(kindledId: string, req: { runId: string; inputs: readonly number[] }, now: Date): Promise<RunResult<RunEndResponse>>;
  /** Assign a consumable to a slot, or clear it (null). Answers the inventory. */
  setSlot(kindledId: string, slot: number, itemId: string | null): Promise<RunResult<InventoryResponse>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The room templates a run plays, by name, in rooms.json's order (as the client filters them); null: all. */
function templatesOf(names: readonly string[] | null): RoomTemplate[] {
  if (names === null) return [...roomTemplates];
  return roomTemplates.filter((t) => names.includes(t.name));
}

/** The encounter a start without one plays: the shipped tuning's `run.encounter`, else the sim's default (`cave`). */
const DEFAULT_RUN_ENCOUNTER: string = TUNING.run.encounter ?? DEFAULT_ENCOUNTER;

/** True when the server can replay a run on this encounter (null: the tuning's default). */
export function knownEncounter(encounter: string | null): boolean {
  return encounter === null || encounterNames(TUNING).includes(encounter);
}

/** The tuning a run's replay plays: the server's, with the run's encounter (null: the tuning's default). */
export function tuningFor(encounter: string | null): Tuning {
  return encounter === null ? TUNING : withEncounter(TUNING, encounter);
}

/** What a settled run stored: its answer but the inventory, which is read fresh. */
interface StoredResult {
  status: RunEndStatus;
  ticks: number;
  hash: number;
  items: RunSettledItem[];
}

function isStoredResult(value: unknown): value is StoredResult {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.status === 'string' && typeof v.ticks === 'number' && typeof v.hash === 'number' && Array.isArray(v.items);
}

/** The run's ref in the ledger: its settle applies once. */
export const runRef = (runId: string): string => `run:${runId}`;

/**
 * Replay a run as recorded at its start with the client's inputs: the
 * server's tuning playing the run's encounter, the rooms, the seed, the
 * weapon, the slots. Stops at the
 * end of the run (inputs past it are ignored, as the sim does).
 */
export function replay(row: Pick<RunRow, 'seed' | 'weapon' | 'encounter' | 'rooms' | 'slots'>, inputs: readonly number[]) {
  const run = createRun({
    seed: row.seed,
    tuning: tuningFor(row.encounter),
    rooms: templatesOf(row.rooms),
    weapon: row.weapon,
    items: runItems(row.slots),
  });
  const chests: ChestOpen[] = [];
  for (const input of inputs) {
    if (run.state.status !== 'playing') break;
    for (const e of stepRun(run, input)) if (e.type === 'chestOpened') chests.push(e);
  }
  const s = run.state;
  const status: RunEndStatus = s.status === 'playing' ? 'left' : s.status;
  return { run, status, ticks: s.endTick || s.tick, hash: hashRunState(s), chests };
}

export interface RunsOptions {
  /**
   * Playtests (outside production only): accept `rooms` from the client and skip the pace check, so
   * the smoke and the screenshot tools can pick rooms and play at `setSpeed(5)`. Off in production.
   */
  playtest?: boolean;
  /**
   * The encounter picker (#330), a development and testing tool: a start may name an encounter other than the
   * tuning's default. Off (production unless `ENCOUNTER_PICKER` is set), such a start is refused: in the game an
   * encounter belongs to a place, and the player does not choose it.
   */
  encounterPicker?: boolean;
}

/** The finds credited by a Kindled's runs settled in `tide`, by item (each settled run's `result.items[].found`). */
async function creditedFinds(tx: Transaction, kindledId: string, tide: number): Promise<Map<string, number>> {
  const rows = await tx
    .select({ result: runs.result })
    .from(runs)
    .where(and(eq(runs.kindledId, kindledId), eq(runs.tide, tide), isNotNull(runs.result)));
  const out = new Map<string, number>();
  for (const { result } of rows) {
    if (!isStoredResult(result)) continue;
    for (const item of result.items) out.set(item.itemId, (out.get(item.itemId) ?? 0) + item.found);
  }
  return out;
}

export function createRuns(db: Database, inventory: Inventory, { playtest = false, encounterPicker = false }: RunsOptions = {}): Runs {
  const lockKindled = async (tx: Transaction, kindledId: string) => {
    const [row] = await tx.select().from(kindled).where(eq(kindled.id, kindledId)).for('no key update');
    return row;
  };

  return {
    async start(kindledId, req, now) {
      if (!isWeaponAvailable(TUNING, req.weapon))
        return { ok: false, error: 'bad-request', message: `The weapon ${req.weapon} can't fight yet.` };
      if (req.rooms && !playtest)
        return { ok: false, error: 'bad-request', message: 'Room templates are for playtests.' };
      const rooms = req.rooms ? [...new Set(req.rooms)] : null;
      if (rooms && (rooms.some((n) => !roomTemplates.some((t) => t.name === n)) || templatesOf(rooms).length === 0))
        return { ok: false, error: 'bad-request', message: 'No such room template.' };
      const encounter = req.encounter ?? null;
      // The picker is off: only the default encounter (named or not) starts. Checked before the name, so a refusal
      // says nothing of which encounters exist.
      if (!encounterPicker && encounter !== null && encounter !== DEFAULT_RUN_ENCOUNTER)
        return { ok: false, error: 'bad-request', message: 'Picking an encounter is for development and testing.' };
      if (!knownEncounter(encounter))
        return { ok: false, error: 'bad-request', message: 'No such encounter.' };
      // An encounter that names its room templates needs them among the run's (a playtest's room list can leave one out).
      const given = templatesOf(rooms);
      const missing = encounterOf(tuningFor(encounter)).rooms.find(
        (r) => r.template !== undefined && !given.some((t) => t.name === r.template),
      );
      if (missing) return { ok: false, error: 'bad-request', message: `That encounter needs the room ${missing.template}.` };
      return db.transaction(async (tx) => {
        const k = await lockKindled(tx, kindledId);
        if (!k) return { ok: false, error: 'no-run', message: 'No such Kindled.' } as const;
        // The weapon is the one taken from the rack (#272). A Kindled who owns none yet gets the kit first, as from a
        // holding request (a run started before the start screen's holding answer came back). The kit is due either way
        // (holding.md §14) and given once by its ref, so it is the one write a refused start may make: a refusal below
        // records no run and leaves an open run open, but a kit just given stays given.
        await giveKit(tx, inventory, k.id, await inventory.holdings(k.id, tx));
        const refused = runWeaponRefusal(await inventory.holdings(k.id, tx), k.runWeapon, req.weapon);
        if (refused) return { ok: false, ...refused } as const;
        // An earlier run still open was never ended (a closed tab): it is abandoned, and settles nothing.
        await tx
          .update(runs)
          .set({ endedAt: now, status: 'abandoned' })
          .where(and(eq(runs.kindledId, k.id), isNull(runs.endedAt)));
        const view = await inventory.view(k.id, tx);
        const slots: RunSlot[] = fillSlots(normalizeSlots(k.consumableSlots), view.pack);
        const [row] = await tx
          .insert(runs)
          .values({ kindledId: k.id, seed: req.seed >>> 0, weapon: req.weapon, encounter, rooms, slots, startedAt: now })
          .returning({ id: runs.id });
        if (!row) throw new Error('run insert returned nothing');
        return { ok: true, value: { runId: row.id, slots } } as const;
      });
    },

    async end(kindledId, req, now) {
      const noRun = { ok: false, error: 'no-run', message: 'No such run.' } as const;
      if (!UUID.test(req.runId)) return noRun;
      return db.transaction(async (tx): Promise<RunResult<RunEndResponse>> => {
        const k = await lockKindled(tx, kindledId);
        if (!k) return noRun;
        const [row] = await tx
          .select()
          .from(runs)
          .where(and(eq(runs.id, req.runId), eq(runs.kindledId, k.id)))
          .for('update');
        if (!row) return noRun;
        if (row.endedAt !== null) {
          // Settled before: the same answer (the inventory as it is now). Abandoned: there is nothing to settle.
          if (!isStoredResult(row.result)) return noRun;
          return { ok: true, value: { ...row.result, inventory: await inventory.view(k.id, tx) } };
        }
        // An encounter this release no longer has can't be replayed: the run is closed as abandoned and settles nothing
        // (its consumables never left the pack), so a later start or end finds nothing open.
        if (!knownEncounter(row.encounter)) {
          await tx.update(runs).set({ endedAt: now, status: 'abandoned' }).where(eq(runs.id, row.id));
          return { ok: false, error: 'no-run', message: 'That run\'s encounter is gone: it was closed and settled nothing.' };
        }
        // A log longer than the clock allows was not played (a scripted loop to a chest): refused, the run stays open.
        if (!playtest && !runPaceOk(req.inputs.length, now.getTime() - row.startedAt.getTime()))
          return { ok: false, error: 'too-fast', message: 'That run is longer than the clock allows.' };
        const { run, status, ticks, hash, chests } = replay(row, req.inputs);
        // The outcome decides which finds count (a death: none; a left run: only chests opened in a cleared room), then the per-tide
        // cap on finds (the credited finds of this Kindled's runs settled in the running tide).
        const tide = tideIndex(now);
        const credited = await creditedFinds(tx, k.id, tide);
        const tallies = capFinds(
          tallyRun(row.slots, run.state.player.items, chests, status).filter((t) => isSlotItem(t.itemId)),
          credited,
          foundPerTide,
        );
        const before = await inventory.view(k.id, tx);
        const items = placeChanges(tallies, before.pack, before.store);
        const changes: ItemChange[] = [];
        for (const it of items) {
          if (it.pack !== 0) changes.push({ kindledId: k.id, itemId: it.itemId, place: 'pack', delta: it.pack });
          if (it.store !== 0) changes.push({ kindledId: k.id, itemId: it.itemId, place: 'store', delta: it.store });
        }
        if (changes.length > 0) {
          const applied = await inventory.apply(changes, InventoryReason.Run, { ref: runRef(row.id), tx, overfillStore: true });
          if (!applied.ok) throw new Error(`run ${row.id}: the settle was refused (${applied.message})`);
        }
        const slots = normalizeSlots(k.consumableSlots);
        const assigned = assignFound(slots, tallies);
        if (assigned.some((id, i) => id !== slots[i]))
          await tx.update(kindled).set({ consumableSlots: assigned }).where(eq(kindled.id, k.id));
        const result: StoredResult = { status, ticks, hash, items };
        await tx
          .update(runs)
          .set({ endedAt: now, status, result: { ...result }, tide })
          .where(eq(runs.id, row.id));
        return { ok: true, value: { ...result, inventory: await inventory.view(k.id, tx) } };
      });
    },

    async setSlot(kindledId, slot, itemId) {
      if (slot < 0 || slot >= CONSUMABLE_SLOT_COUNT)
        return { ok: false, error: 'bad-request', message: `There are ${CONSUMABLE_SLOT_COUNT} consumable slots.` };
      if (itemId !== null && !isSlotItem(itemId))
        return { ok: false, error: 'bad-request', message: 'Only a consumable goes in a slot.' };
      return db.transaction(async (tx) => {
        const k = await lockKindled(tx, kindledId);
        if (!k) return { ok: false, error: 'no-run', message: 'No such Kindled.' } as const;
        const slots = normalizeSlots(k.consumableSlots);
        slots[slot] = itemId;
        await tx.update(kindled).set({ consumableSlots: slots }).where(eq(kindled.id, k.id));
        return { ok: true, value: await inventory.view(k.id, tx) } as const;
      });
    },
  };
}
