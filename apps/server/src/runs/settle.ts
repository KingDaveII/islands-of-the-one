import { isSlotItem, packSlotCount, PACK_SLOTS, RUN_LOST_PROTOCOL, type InventoryEntry, type RunSettledItem, type RunSlot } from '@iot/shared';
import type { ItemSlot } from '@iot/sim';

/**
 * The arithmetic of settling a run's consumables (docs/design/inventory.md
 * "Runs"), apart from the database so it is tested on its own. The replay
 * says what the slots started with, what they ended with and what each chest
 * held; from that, how many were used and found, and where the difference
 * lands: the pack first, the store for what no longer fits.
 */

/** One consumable's count through a run. */
export interface Tally {
  itemId: string;
  /** In the slots at the start (taken from the pack, still counted there). */
  start: number;
  /** In the slots at the end. */
  end: number;
  /**
   * The finds credited: what the run's chests held that the outcome keeps (a death: none; a left run: only chests
   * opened in a cleared room), then cut to the per-tide cap by `capFinds`.
   */
  found: number;
  /** Everything the run's chests held of it, credited or not; `foundAll − found` is the uncredited finds (U). */
  foundAll: number;
  /** What went into the slots from every chest, kept or not (what the slots could have used). */
  taken: number;
}

/** How a replayed run ended: cleared, dead, or left before either. */
export type Outcome = 'cleared' | 'dead' | 'left';

/** One chest as the replay saw it open (the sim's `chestOpened`). */
export interface ChestOpen {
  item: string;
  count: number;
  found: number;
  roomCleared: boolean;
}

/**
 * Whether a run's outcome keeps a chest's finds (GAME DESIGN, The Ration, "Into a run and out of it"): a cleared
 * run keeps all of them; a death none (David, 2026-12-11, #209: death costs the Rations found in the run, eaten or
 * still in its loot); a left run only those of chests opened while their room was already Calm, fully cleared. (An
 * abandoned run is never replayed: it settles nothing.)
 */
export function keepsFinds(outcome: Outcome, chest: Pick<ChestOpen, 'roomCleared'>): boolean {
  if (outcome === 'dead') return false;
  return outcome !== 'left' || chest.roomCleared;
}

/** The tallies of a replayed run, by item in first-seen order: start slots, end slots, then the chests. */
export function tallyRun(
  start: readonly RunSlot[],
  end: readonly ItemSlot[],
  chests: readonly ChestOpen[],
  outcome: Outcome = 'cleared',
): Tally[] {
  const out = new Map<string, Tally>();
  const of = (itemId: string): Tally => {
    let t = out.get(itemId);
    if (!t) {
      t = { itemId, start: 0, end: 0, found: 0, foundAll: 0, taken: 0 };
      out.set(itemId, t);
    }
    return t;
  };
  for (const s of start) if (s.itemId !== null && s.count > 0) of(s.itemId).start += s.count;
  for (const s of end) if (s.id !== '' && s.count > 0) of(s.id).end += s.count;
  for (const c of chests) {
    if (c.item === '' || c.found <= 0) continue;
    const t = of(c.item);
    if (keepsFinds(outcome, c)) t.found += c.found;
    t.foundAll += c.found;
    t.taken += c.count;
  }
  return [...out.values()];
}

/**
 * The per-tide cap on found consumables (GAME DESIGN, The Ration, "Found"): each tally's finds credited only up to
 * what is left of its item's `foundPerTide` after the finds already credited this tide (`creditedThisTide`).
 * Chests past the cap still opened in the run; the surplus is not added. An item without a cap keeps all.
 */
export function capFinds(
  tallies: readonly Tally[],
  creditedThisTide: ReadonlyMap<string, number>,
  capOf: (itemId: string) => number | null,
): Tally[] {
  return tallies.map((t) => {
    const cap = capOf(t.itemId);
    if (cap === null) return t;
    const left = Math.max(0, cap - (creditedThisTide.get(t.itemId) ?? 0));
    return { ...t, found: Math.min(t.found, left) };
  });
}

/** How many were used: what the slots had and took in, less what they end with. */
export function usedOf(t: Tally): number {
  return Math.max(0, t.start + t.taken - t.end);
}

/**
 * The pack's net change the run asks for (GAME DESIGN, The Ration, "Into a run and out of it"): the credited finds
 * are added, and the pack loses only the Rations used beyond the uncredited finds, max(0, used − U), U being every
 * find not credited (all of them on a death, chests opened while their room fought on a left run, finds over the
 * per-tide cap on any run): a Ration found and eaten in the run costs the pack nothing, credited or not, so only
 * Rations brought and eaten are taken. The outcome is already in the tally (`tallyRun`'s `found`).
 */
export function netChange(t: Tally): number {
  return t.found - Math.max(0, usedOf(t) - lostOf(t));
}

/**
 * The finds the settle did not credit (U above; the results line's LOST, GAME DESIGN, The Ration, "What the results
 * screen says"): everything the run's chests held less the credited finds, whole. All of them on a death, those of
 * chests opened in a fighting room on a left run, the surplus over the per-tide cap on any run. The Rations eaten
 * do not lessen it: they offset what the pack loses (`netChange`), not what the line says was lost.
 */
export function lostOf(t: Tally): number {
  return Math.max(0, t.foundAll - t.found);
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
  pack: readonly InventoryEntry[],
  store: readonly InventoryEntry[],
  packSlots: number = PACK_SLOTS,
): RunSettledItem[] {
  const packNow = new Map(pack.map((e) => [e.itemId, e.quantity]));
  const storeNow = new Map(store.map((e) => [e.itemId, e.quantity]));
  const stacks = (): InventoryEntry[] => [...packNow].map(([itemId, quantity]) => ({ itemId, quantity }));
  const out: RunSettledItem[] = [];
  for (const t of tallies) {
    const net = netChange(t);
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
    out.push({ itemId: t.itemId, used: usedOf(t), found: t.found, pack: toPack, store: toStore, lost: lostOf(t) });
  }
  return out;
}

/**
 * A run's settled items as a client of `protocol` reads them (`clientProtocol` of its `PROTOCOL_HEADER`): `lost`
 * only from `RUN_LOST_PROTOCOL` on. An older client's guard refuses a field it does not know, and the run is
 * already settled by then, so it gets the answer it was built for. A run settled before `lost` has none to send.
 */
export function itemsFor(items: readonly RunSettledItem[], protocol: number): RunSettledItem[] {
  if (protocol >= RUN_LOST_PROTOCOL) return items.map((it) => ({ ...it }));
  return items.map(({ itemId, used, found, pack, store }) => ({ itemId, used, found, pack, store }));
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
