/**
 * Which of the run HUD's consumable slots have their frame lit (#608; GAME DESIGN, The Ration → "What the player
 * reads"): a slot's frame is lit while a Ration eaten from it heals, the last one of its stack too, and no other
 * slot's is. Pure, so the rule is tested without a browser (healSlots.test.ts); `render/hud.ts` draws by it and the
 * run's scene tells it of each `itemUsed` event.
 *
 * The slot comes from the sim's `itemUsed` event and not from what the slot holds: the sim clears a used-up slot's
 * item id, and both slots may hold the same item. The heal itself is the sim's `player.healLeft`.
 *
 * - **Eaten from both slots during one heal:** both frames are lit until it ends. The sim has one heal: a second
 *   Ration adds to its pool and restarts its time, so both slots' Rations are healing until then.
 * - **The heal ends** (`healLeft` 0): no frame is lit, and what was eaten is forgotten.
 * - **A new run:** its scene makes a new HUD, so nothing carries over; a run also starts with no heal, which
 *   forgets everything by the rule above.
 * - **A heal whose `itemUsed` this never saw** (a HUD made mid-heal; the game has none today, every run's HUD is
 *   made on its first tick): no frame is lit. It does not guess the slot from what the slots hold.
 *
 * - **A heal that ends and a Ration eaten right after it, inside one drawn frame** (a frame can step the sim more
 *   than once, and `states` reads `healLeft` once a frame, so it never sees the 0 between them): the use says it
 *   starts a heal (`fresh`: no heal ran on the tick before it, `Session.startsHeal`), which forgets the slots of the
 *   heal before, so only the new heal's slot is lit (#605).
 * - **Eaten from both slots on the same tick, no heal running:** the first use is the fresh one and the second
 *   is not (`Session.startsHeal` marks only a step's first use), so both frames are lit (#613).
 *
 * For the day a second consumable exists: `used` lights a slot for any `itemUsed` during a heal, not only a
 * Ration's. Today the Ration is the only consumable and every use heals; an item that does not heal must not be
 * passed here (or this must be told what was used), else its slot's frame lights while a Ration's heal runs.
 */
export class HealSlots {
  /** The slots eaten from during the heal that runs, in the order eaten. */
  private eaten: number[] = [];

  /**
   * The sim's `itemUsed`: a consumable was used from this slot, so its heal starts (`fresh`: none ran, and the slots
   * of an earlier heal are forgotten) or goes on, longer.
   */
  used(slot: number, fresh: boolean): void {
    if (fresh) this.eaten = [];
    if (!this.eaten.includes(slot)) this.eaten.push(slot);
  }

  /**
   * Each slot as the HUD draws it this frame, from the sim's slots and `player.healLeft`: `empty` (sunken, none to
   * use) and `ready` (the frame lit: a Ration eaten from this slot heals). Called once a frame; with no heal left
   * it forgets the slots eaten from.
   */
  states(items: readonly { count: number }[], healLeft: number): { empty: boolean; ready: boolean }[] {
    if (healLeft <= 0) this.eaten = [];
    return items.map((item, i) => ({ empty: item.count === 0, ready: this.eaten.includes(i) }));
  }
}
