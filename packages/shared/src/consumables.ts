import type { InventoryEntry, RunSlot } from './api.js';
import { defaultTuning } from './data.js';
import { itemDef } from './items.js';

/**
 * The consumable slots (docs/design/inventory.md "The consumable slots"):
 * Q and F, each a choice of one consumable saved on the profile, not a
 * place. At the start of a run the server fills each assigned slot with up
 * to its cap from the pack (`fillSlots`); the inventory draws the same
 * counts, so what a slot shows is what the next run takes.
 */

/** How many consumable slots there are (tuning.json `consumables.slots`). */
export const CONSUMABLE_SLOT_COUNT: number = Math.max(1, Math.trunc(defaultTuning.consumables.slots));

/**
 * The most of a consumable one slot holds, or 0 for an item the run doesn't
 * know. The sim's rounding (`consumableKinds` in @iot/sim: max(1, round(stackMax))),
 * so the count the server fills a slot with is the count the sim keeps.
 */
export function slotCap(itemId: string): number {
  const entry: unknown = (defaultTuning.consumables as Record<string, unknown>)[itemId];
  if (typeof entry !== 'object' || entry === null) return 0;
  const cap = (entry as { stackMax?: unknown }).stackMax;
  return typeof cap === 'number' && Number.isFinite(cap) ? Math.max(1, Math.round(cap)) : 0;
}

/** An item a slot can hold: of kind `consumable`, and one the run knows (a cap in the tuning). */
export function isSlotItem(itemId: string): boolean {
  return itemDef(itemId)?.kind === 'consumable' && slotCap(itemId) > 0;
}

/** The stored choice as `CONSUMABLE_SLOT_COUNT` entries: an item a slot can hold, else null. */
export function normalizeSlots(stored: unknown): (string | null)[] {
  const list = Array.isArray(stored) ? (stored as unknown[]) : [];
  return Array.from({ length: CONSUMABLE_SLOT_COUNT }, (_, i) => {
    const id = list[i];
    return typeof id === 'string' && isSlotItem(id) ? id : null;
  });
}

/**
 * What each slot takes from the pack: in slot order, up to the slot's cap
 * of what the pack still has of its item (two slots of one item share it).
 */
export function fillSlots(slots: readonly (string | null)[], pack: readonly InventoryEntry[]): RunSlot[] {
  const left = new Map(pack.map((e) => [e.itemId, e.quantity]));
  return slots.map((itemId) => {
    if (itemId === null) return { itemId: null, count: 0 };
    const count = Math.max(0, Math.min(slotCap(itemId), left.get(itemId) ?? 0));
    left.set(itemId, (left.get(itemId) ?? 0) - count);
    return { itemId, count };
  });
}

/** The slots as the sim's run config takes them (`RunConfig.items`): an empty slot is id ''. Client and server build it alike. */
export function runItems(slots: readonly RunSlot[]): { id: string; count: number }[] {
  return slots.map((s) => ({ id: s.itemId ?? '', count: s.itemId === null ? 0 : s.count }));
}
