import { isSlotItem, packSlotCount, PACK_SLOTS, type InventoryEntry, type RunSettledItem, type RunSlot } from '@iot/shared';
import type { ItemSlot } from '@iot/sim';

/**
 * The arithmetic of settling a run's consumables (docs/design/inventory.md
 * "Runs"), apart from the database so it is tested on its own. The replay
 * says what the slots started with, what they ended with and what each chest
 * held; from that, how many were used and found, and where the difference
 * lands: the pack first, the store for what no longer fits.
 */

/**
 * Death takes no consumables: they are processed goods, like gear, and the
 * run's own (the slots' and the run's loot) are kept (GAME DESIGN, The
 * Ration). David is asked to confirm this on ticket #209; if death should
 * take them, set this to true: a death then takes off the pack what the
 * slots started with and keeps nothing found.
 */
export const DEATH_TAKES_CONSUMABLES = false;

/** One consumable's count through a run. */
export interface Tally {
  itemId: string;
  /** In the slots at the start (taken from the pack, still counted there). */
  start: number;
  /** In the slots at the end. */
  end: number;
  /** What the run's chests held of it. */
  found: number;
  /** Of that, what went into the slots (the rest waited in the run's loot). */
  taken: number;
}

/** The tallies of a replayed run, by item in first-seen order: start slots, end slots, then the chests. */
export function tallyRun(
  start: readonly RunSlot[],
  end: readonly ItemSlot[],
  chests: readonly { item: string; count: number; found: number }[],
): Tally[] {
  const out = new Map<string, Tally>();
  const of = (itemId: string): Tally => {
    let t = out.get(itemId);
    if (!t) {
      t = { itemId, start: 0, end: 0, found: 0, taken: 0 };
      out.set(itemId, t);
    }
    return t;
  };
  for (const s of start) if (s.itemId !== null && s.count > 0) of(s.itemId).start += s.count;
  for (const s of end) if (s.id !== '' && s.count > 0) of(s.id).end += s.count;
  for (const c of chests) {
    if (c.item === '' || c.found <= 0) continue;
    const t = of(c.item);
    t.found += c.found;
    t.taken += c.count;
  }
  return [...out.values()];
}

/** How many were used: what the slots had and took in, less what they end with. */
export function usedOf(t: Tally): number {
  return Math.max(0, t.start + t.taken - t.end);
}

/** The pack's net change the run asks for: found less used, or on a death with DEATH_TAKES_CONSUMABLES everything the slots started with. */
export function netChange(t: Tally, died: boolean, deathTakes: boolean = DEATH_TAKES_CONSUMABLES): number {
  if (died && deathTakes) return -t.start;
  return t.found - usedOf(t);
}

/**
 * Where each net change lands, against the pack and store as they are now:
 * a gain fills the pack while it has room (`packSlots`, the slots counted
 * over every stack), the rest goes to the store; a loss comes off the pack,
 * then the store if the pack no longer has them (moved during the run), and
 * never below zero. Items are placed in the given order, each seeing the
 * pack the earlier ones left.
 */
export function placeChanges(
  tallies: readonly Tally[],
  died: boolean,
  pack: readonly InventoryEntry[],
  store: readonly InventoryEntry[],
  deathTakes: boolean = DEATH_TAKES_CONSUMABLES,
  packSlots: number = PACK_SLOTS,
): RunSettledItem[] {
  const packNow = new Map(pack.map((e) => [e.itemId, e.quantity]));
  const storeNow = new Map(store.map((e) => [e.itemId, e.quantity]));
  const stacks = (): InventoryEntry[] => [...packNow].map(([itemId, quantity]) => ({ itemId, quantity }));
  const out: RunSettledItem[] = [];
  for (const t of tallies) {
    const net = netChange(t, died, deathTakes);
    const inPack = packNow.get(t.itemId) ?? 0;
    let toPack = 0;
    let toStore = 0;
    if (net > 0) {
      while (toPack < net) {
        packNow.set(t.itemId, inPack + toPack + 1);
        if (packSlotCount(stacks()) > packSlots) break;
        toPack++;
      }
      packNow.set(t.itemId, inPack + toPack);
      toStore = net - toPack;
    } else if (net < 0) {
      toPack = -Math.min(-net, inPack) || 0;
      packNow.set(t.itemId, inPack + toPack);
      toStore = -Math.min(-net + toPack, storeNow.get(t.itemId) ?? 0) || 0;
    }
    storeNow.set(t.itemId, (storeNow.get(t.itemId) ?? 0) + toStore);
    out.push({ itemId: t.itemId, used: usedOf(t), found: t.found, pack: toPack, store: toStore });
  }
  return out;
}

/** The profile's slots after a run: a consumable found that no slot holds goes into the first empty one (as the sim put it). */
export function assignFound(slots: readonly (string | null)[], tallies: readonly Tally[]): (string | null)[] {
  const out = [...slots];
  for (const t of tallies) {
    if (t.found <= 0 || !isSlotItem(t.itemId) || out.includes(t.itemId)) continue;
    const empty = out.indexOf(null);
    if (empty >= 0) out[empty] = t.itemId;
  }
  return out;
}
