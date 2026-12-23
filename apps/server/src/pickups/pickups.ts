import {
  CURRENT_TELLING,
  INTERACTABLES,
  InventoryReason,
  itemDef,
  pickupDef,
  pickupPackFullText,
  roomTemplates,
  type InteractablesData,
  type PickupDef,
  type PickupsResponse,
  type PickupTakeResponse,
  type Place,
} from '@iot/shared';
import { encounterOf } from '@iot/sim';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../db/client.js';
import { kindled, pickupClaims, pickupPoolClaims, pickupPools, runs } from '../db/schema.js';
import type { ApplyError, Inventory } from '../inventory/index.js';
import { knownEncounter, tuningFor } from '../runs/runs.js';

/**
 * Pickups (docs/design/inventory.md "Pickups"; Game design -> Interactables,
 * "Why Take is its own type" and "Claims and what the player sees"). A Take
 * is one press: the client names a definition of interactables.json and
 * nothing else. The server looks the definition up itself (its item, its
 * quantity, who may take it), checks the thing stands where the Kindled is,
 * spends the claim and grants the item through `inventory.apply` (reason
 * `pickup`), all in one transaction: a refused grant (a full pack) rolls the
 * claim back with it, so a claim is written only when the grant succeeds.
 *
 * - `one-per-player`: one row of `pickup_claims` per Kindled and definition,
 *   spent once, never given back.
 * - `first-come`, `shared-pool`: one counter of `pickup_pools` per definition
 *   and world, stopping at 1 or at the definition's `pool`, and one row of
 *   `pickup_pool_claims` per Kindled, definition and world (#455): a Kindled
 *   takes at most one share, so one Kindled can neither empty a pool nor
 *   take a first-come thing in the same world twice. Never given back.
 *
 * **Where the Kindled is.** The only place a pickup can stand today is a
 * room template, and the only time a Kindled is in one is a run. So a Take
 * needs an open run of the Kindled whose rooms (`roomsPlayed`) include a room
 * the definition is placed in; a definition placed nowhere can't be taken. The server does
 * not know where in the room the player stands when the press comes (a run
 * is replayed only at its end), so the cell and Calm are the client's to
 * hold to; what a false press can gain is exactly one share: the
 * definition's quantity, once per Kindled (and world, for a counted one).
 */

export type PickupError =
  /** No such Kindled. */
  | 'unknown-kindled'
  /** No pickup of that id, or none where this Kindled is. */
  | 'no-pickup'
  /** The claim is spent: this Kindled took it (its own, or its one share of a counted one), or it is gone from the world. */
  | 'already-taken'
  /** What `inventory.apply` refused the grant with: a full pack, mostly. */
  | ApplyError;

export type PickupResult<T> = { ok: true; value: T } | { ok: false; error: PickupError; message: string };

export interface Pickups {
  /** The press of Take on the pickup `pickupId`, by this Kindled. */
  take(kindledId: string, pickupId: string, now: Date): Promise<PickupResult<PickupTakeResponse>>;
  /** The pickups no longer in this Kindled's world (taken by it, or run out), in the file's order. */
  gone(kindledId: string): Promise<PickupsResponse>;
}

export interface PickupsOptions {
  /** The definitions and placements (default: the shipped interactables.json; tests feed fixtures). */
  data?: InteractablesData;
  /**
   * The world a `first-come` or `shared-pool` counter belongs to. Every
   * Kindled shares one world today, so it is the Telling's id; a shared
   * space with worlds of its own (a party's Shard) passes its own key.
   */
  world?: string;
}

/** A one-per-player Take's ref in the ledger: the grant applies once per Kindled and definition, whatever the claim table says. */
export const pickupRef = (pickupId: string, kindledId: string): string => `pickup:${pickupId}:${kindledId}`;
/** A counted Take's ref: the n-th take of the definition in its world. */
export const pickupPoolRef = (pickupId: string, world: string, n: number): string => `pickup:${pickupId}:${world}:${n}`;

/** How many takes a counted pickup gives in one world: 1 for `first-come`, `pool` for `shared-pool`; null for `one-per-player`. */
export function poolLimit(def: PickupDef): number | null {
  if (def.claim === 'first-come') return 1;
  if (def.claim === 'shared-pool') return def.pool ?? 0;
  return null;
}

/** Where a pickup's item lands: the pack, or the purse for currency (which lives nowhere else). */
function placeOf(itemId: string): Place {
  return itemDef(itemId)?.kind === 'currency' ? 'purse' : 'pack';
}

/**
 * The room templates a run can be in, by name. An encounter that names a template for every one of its rooms plays
 * those and no other (`createRun`), whatever `rooms` says; one with a room that names none draws that room from the
 * run's templates (`rooms`; null: every template of rooms.json), so any of them may come. An encounter the server no
 * longer has plays nothing.
 */
export function roomsPlayed(run: { rooms: readonly string[] | null; encounter: string | null }): string[] {
  if (!knownEncounter(run.encounter)) return [];
  const named = encounterOf(tuningFor(run.encounter)).rooms.map((r) => r.template);
  if (named.every((name) => name !== undefined)) return [...new Set(named)];
  return run.rooms ? [...run.rooms] : roomTemplates.map((t) => t.name);
}

/** Whether `def` stands in a room of a run that plays the templates `played` (`roomsPlayed`). */
export function placedIn(def: PickupDef, played: readonly string[], data: InteractablesData): boolean {
  return data.placements.some((p) => p.id === def.id && played.includes(p.template));
}

/** Rolls the Take's transaction back from inside it, carrying the answer. */
class Refused extends Error {
  constructor(readonly result: { ok: false; error: PickupError; message: string }) {
    super(result.message);
  }
}

export function createPickups(db: Database, inventory: Inventory, { data = INTERACTABLES, world = CURRENT_TELLING }: PickupsOptions = {}): Pickups {
  const noPickup = { ok: false, error: 'no-pickup', message: 'There is nothing to take here.' } as const;
  const taken = { ok: false, error: 'already-taken', message: 'It is already taken.' } as const;

  const take = async (tx: Transaction, kindledId: string, def: PickupDef, now: Date): Promise<PickupResult<PickupTakeResponse>> => {
    // The Kindled's lock: two presses by one Kindled are judged one after the other.
    const [k] = await tx.select({ id: kindled.id }).from(kindled).where(eq(kindled.id, kindledId)).for('no key update');
    if (!k) return { ok: false, error: 'unknown-kindled', message: 'No such Kindled.' };
    const [run] = await tx
      .select({ rooms: runs.rooms, encounter: runs.encounter })
      .from(runs)
      .where(and(eq(runs.kindledId, k.id), isNull(runs.endedAt)))
      .limit(1);
    if (!run || !placedIn(def, roomsPlayed(run), data)) return noPickup;

    // The claim. A counted pickup's counter is raised here and rolled back with the transaction if the grant is refused.
    const limit = poolLimit(def);
    let ref: string;
    if (limit === null) {
      const [claimed] = await tx
        .select({ pickupId: pickupClaims.pickupId })
        .from(pickupClaims)
        .where(and(eq(pickupClaims.kindledId, k.id), eq(pickupClaims.pickupId, def.id)));
      if (claimed) return taken;
      ref = pickupRef(def.id, k.id);
    } else {
      // One share per Kindled and world (#455), read under the Kindled's lock and before the counter: a Kindled who
      // took its share never touches the pool again.
      const [share] = await tx
        .select({ pickupId: pickupPoolClaims.pickupId })
        .from(pickupPoolClaims)
        .where(and(eq(pickupPoolClaims.kindledId, k.id), eq(pickupPoolClaims.pickupId, def.id), eq(pickupPoolClaims.world, world)));
      if (share) return taken;
      // One statement: the row's lock makes racing presses count one at a time, and the WHERE stops at the limit.
      const [counter] = await tx
        .insert(pickupPools)
        .values({ pickupId: def.id, world, taken: 1, updatedAt: now })
        .onConflictDoUpdate({
          target: [pickupPools.pickupId, pickupPools.world],
          set: { taken: sql`${pickupPools.taken} + 1`, updatedAt: now },
          setWhere: sql`${pickupPools.taken} < ${limit}`,
        })
        .returning({ taken: pickupPools.taken });
      if (!counter || counter.taken > limit) throw new Refused(taken);
      ref = pickupPoolRef(def.id, world, counter.taken);
    }

    const granted = await inventory.apply([{ kindledId: k.id, itemId: def.itemId, place: placeOf(def.itemId), delta: def.quantity }], InventoryReason.Pickup, { ref, tx });
    if (!granted.ok) {
      // A full pack, and a pack that already holds all it may of the item (its stack limit, #456), read LORE's line.
      const packRefused = granted.error === 'pack-full' || (granted.error === 'stack-limit' && granted.change?.place === 'pack');
      const message = packRefused ? (pickupPackFullText(data) ?? granted.message) : granted.message;
      throw new Refused({ ok: false, error: granted.error, message });
    }
    // The ref was in the ledger already: this grant was made before (a claim row lost, never a second item).
    if (granted.duplicate) throw new Refused(taken);
    // The taker's claim, written only now that the grant stands. Its primary key cannot be hit while every Take
    // holds the Kindled's lock above (the read of the claim comes after the lock, so it sees an earlier Take's row).
    // If it ever were, the violation is not caught here: the transaction rolls back whole (no item, no ledger row,
    // the counter back) and the request fails as a server error, not as `already-taken`.
    if (limit === null) await tx.insert(pickupClaims).values({ kindledId: k.id, pickupId: def.id, tellingId: CURRENT_TELLING, takenAt: now });
    else await tx.insert(pickupPoolClaims).values({ kindledId: k.id, pickupId: def.id, world, takenAt: now });
    // Taken, it has left the taker's world, whatever the claim: this Kindled can take no more of it.
    return {
      ok: true,
      value: { pickupId: def.id, itemId: def.itemId, quantity: def.quantity, gone: true, inventory: await inventory.view(k.id, tx) },
    };
  };

  return {
    async take(kindledId, pickupId, now) {
      // The definition is the server's own: the item, the quantity and the claim never come from the request.
      const def = pickupDef(pickupId, data);
      if (!def) return noPickup;
      try {
        return await db.transaction(async (tx) => {
          const result = await take(tx, kindledId, def, now);
          // Nothing is kept of a refused Take.
          if (!result.ok) throw new Refused(result);
          return result;
        });
      } catch (err) {
        if (err instanceof Refused) return err.result;
        throw err;
      }
    },

    async gone(kindledId) {
      const claims = await db.select({ pickupId: pickupClaims.pickupId }).from(pickupClaims).where(eq(pickupClaims.kindledId, kindledId));
      const pools = await db.select({ pickupId: pickupPools.pickupId, taken: pickupPools.taken }).from(pickupPools).where(eq(pickupPools.world, world));
      const shares = await db
        .select({ pickupId: pickupPoolClaims.pickupId })
        .from(pickupPoolClaims)
        .where(and(eq(pickupPoolClaims.kindledId, kindledId), eq(pickupPoolClaims.world, world)));
      const claimed = new Set(claims.map((c) => c.pickupId));
      const shared = new Set(shares.map((c) => c.pickupId));
      const counted = new Map(pools.map((p) => [p.pickupId, p.taken]));
      const gone: string[] = [];
      for (const def of data.definitions) {
        if (def.type !== 'pickup') continue;
        const limit = poolLimit(def);
        // A counted one is gone for the Kindled that took its share, and for everyone once it has run out.
        if (limit === null ? claimed.has(def.id) : shared.has(def.id) || (counted.get(def.id) ?? 0) >= limit) gone.push(def.id);
      }
      return { gone };
    },
  };
}
