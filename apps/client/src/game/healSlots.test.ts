import { describe, expect, it } from 'vitest';
import { HealSlots } from './healSlots.js';

/** The sim's two slots: a used-up slot's id is cleared ('' and 0), as `useItem` leaves it. */
const slots = (a: number, b: number): { id: string; count: number }[] => [a, b].map((count) => ({ id: count > 0 ? 'ration' : '', count }));
const lit = (h: HealSlots, items: { count: number }[], healLeft: number): boolean[] => h.states(items, healLeft).map((s) => s.ready);

describe("which consumable slot's frame is lit while a Ration heals (#608)", () => {
  it('the last Ration of a stack lights its slot, though the slot is now empty', () => {
    const h = new HealSlots();
    h.used(0, true);
    expect(h.states(slots(0, 0), 300)).toEqual([
      { empty: true, ready: true },
      { empty: true, ready: false },
    ]);
  });

  it('with Rations in both slots only the slot eaten from is lit', () => {
    const h = new HealSlots();
    h.used(1, true);
    expect(h.states(slots(5, 4), 300)).toEqual([
      { empty: false, ready: false },
      { empty: false, ready: true },
    ]);
  });

  it('the frame stays lit for the whole heal and goes with its last tick', () => {
    const h = new HealSlots();
    h.used(0, true);
    for (let left = 300; left >= 1; left--) expect(lit(h, slots(2, 2), left)).toEqual([true, false]);
    expect(lit(h, slots(2, 2), 0)).toEqual([false, false]);
  });

  it('a second Ration from the other slot while the first heals: both are lit until the one heal ends', () => {
    const h = new HealSlots();
    h.used(0, true);
    expect(lit(h, slots(4, 5), 200)).toEqual([true, false]);
    h.used(1, false);
    expect(lit(h, slots(4, 4), 300)).toEqual([true, true]);
    expect(lit(h, slots(4, 4), 1)).toEqual([true, true]);
    expect(lit(h, slots(4, 4), 0)).toEqual([false, false]);
  });

  it('a second Ration from the same slot keeps that one slot lit', () => {
    const h = new HealSlots();
    h.used(1, true);
    h.used(1, false);
    expect(lit(h, slots(5, 3), 300)).toEqual([false, true]);
  });

  it('a heal that has ended is forgotten: the next heal lights only its own slot', () => {
    const h = new HealSlots();
    h.used(0, true);
    expect(lit(h, slots(4, 5), 1)).toEqual([true, false]);
    expect(lit(h, slots(4, 5), 0)).toEqual([false, false]);
    h.used(1, true);
    expect(lit(h, slots(4, 4), 300)).toEqual([false, true]);
  });

  it('a heal ends and a Ration is eaten from the other slot before the next drawn frame: only the new slot is lit (#605)', () => {
    const h = new HealSlots();
    h.used(0, true);
    expect(lit(h, slots(4, 5), 1)).toEqual([true, false]);
    // The frame steps the sim twice: the heal's last tick, then the Ration eaten. `states` never sees `healLeft` 0;
    // the use says no heal ran when it was eaten.
    h.used(1, true);
    expect(lit(h, slots(4, 4), 300)).toEqual([false, true]);
  });

  it('the same from the same slot: it stays lit, alone', () => {
    const h = new HealSlots();
    h.used(0, true);
    h.used(1, false);
    expect(lit(h, slots(4, 4), 1)).toEqual([true, true]);
    h.used(0, true);
    expect(lit(h, slots(3, 4), 300)).toEqual([true, false]);
  });

  it('a heal whose use it never saw lights no frame, whatever the slots hold', () => {
    expect(lit(new HealSlots(), slots(5, 5), 120)).toEqual([false, false]);
  });

  it('no heal, nothing lit; a slot with nothing left is empty', () => {
    expect(new HealSlots().states(slots(3, 0), 0)).toEqual([
      { empty: false, ready: false },
      { empty: true, ready: false },
    ]);
  });
});
