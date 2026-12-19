import { describe, expect, it } from 'vitest';
import economyJson from '../data/economy.json' with { type: 'json' };
import { economyData, isItemId, itemDef, RING_COUNT, validateEconomyData, writLineCost, type EconomyData, type ItemRef } from '../src/index.js';

/**
 * economy.json (docs/design/content.md "Economy numbers"): Economy v1's
 * numbers as data, pinned against what the book says (game-design.md, Holding
 * & village, Economy v1 and "The Writ and erosion"; Social mechanics, The
 * city's counters and boards). A value changes here only when the book's does.
 */
const ITEMS: readonly ItemRef[] = [
  { id: 'gin', kind: 'currency' },
  { id: 'sliver', kind: 'sparkglass' },
  { id: 'chip', kind: 'sparkglass' },
  { id: 'log', kind: 'material' },
  { id: 'bread', kind: 'consumable' },
];
/** A file that passes against the fixture items; each test breaks one thing. */
const good = (): Record<string, unknown> => ({
  ringGlassPermille: [1000, 1100, 1200, 1300, 1400],
  lineGin: 20,
  lineGinFactor: 2,
  lineClayGin: 10,
  lineScribingPerLine: 5,
  deathMaterialsKeptPermille: 500,
  plotRenameGin: 1,
  weighing: { certified: [{ itemId: 'sliver', items: 4, gin: 3 }], uncertified: [{ itemId: 'sliver', items: 5, gin: 3 }] },
  puzur: { buys: [{ itemId: 'sliver', gin: 1, perTide: 10 }], sells: [{ itemId: 'bread', gin: 2, perTide: 5 }, { itemId: 'log', gin: 1 }] },
  wetHouse: { buys: [] },
});
const problemsOf = (data: unknown): string[] => {
  const result = validateEconomyData(data, ITEMS);
  return result.ok ? [] : result.problems;
};

describe('economy.json', () => {
  it('validates, and is what the module loaded', () => {
    expect(validateEconomyData(economyJson)).toEqual({ ok: true, data: economyData });
  });

  it("holds the book's ring multipliers: I 1.0, II 1.25, III 1.5, IV 2.0, V 2.5", () => {
    expect(economyData.ringGlassPermille).toEqual([1000, 1250, 1500, 2000, 2500]);
    expect(economyData.ringGlassPermille).toHaveLength(RING_COUNT);
  });

  it("holds a Writ line's cost: 20 gin for line 2, doubling, one clay at 10 gin, Scribing 5 a line", () => {
    expect(economyData).toMatchObject({ lineGin: 20, lineGinFactor: 2, lineClayGin: 10, lineScribingPerLine: 5 });
    expect(writLineCost(2)).toEqual({ gin: 20, clayGin: 10, scribing: 5 });
    expect(writLineCost(3)).toEqual({ gin: 40, clayGin: 10, scribing: 10 });
    expect(writLineCost(4)).toEqual({ gin: 80, clayGin: 10, scribing: 15 });
  });

  it("adds up to the book's table of a Telling's sinks, lines 2 to 11", () => {
    // Economy v1 section 4: the cost with its clay, then the running total.
    const table = [
      [2, 30, 30],
      [3, 50, 80],
      [4, 90, 170],
      [5, 170, 340],
      [6, 330, 670],
      [7, 650, 1320],
      [8, 1290, 2610],
      [9, 2570, 5180],
      [10, 5130, 10310],
      [11, 10250, 20560],
    ] as const;
    let total = 0;
    for (const [line, cost, cumulative] of table) {
      const { gin, clayGin } = writLineCost(line);
      expect(gin + clayGin, `line ${line}`).toBe(cost);
      total += gin + clayGin;
      expect(total, `through line ${line}`).toBe(cumulative);
    }
  });

  it('scribes no line 1 and no part of a line', () => {
    for (const line of [1, 0, -2, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => writLineCost(line), String(line)).toThrow(RangeError);
    expect(() => writLineCost(80)).toThrow('more than can be counted');
    // A far line is a valid whole number: it throws once the fee outgrows a safe integer, not after `line` steps.
    const started = performance.now();
    expect(() => writLineCost(1e15)).toThrow('more than can be counted');
    expect(() => writLineCost(Number.MAX_SAFE_INTEGER)).toThrow('more than can be counted');
    // A factor of 1 never outgrows anything: the fee is flat, and it too is answered without `line` steps.
    expect(writLineCost(1e15, { ...economyData, lineGinFactor: 1 })).toEqual({ gin: 20, clayGin: 10, scribing: 5 * (1e15 - 1) });
    expect(performance.now() - started).toBeLessThan(1000);
    // The math reads the data it is given, not the shipped numbers.
    const other: EconomyData = { ...economyData, lineGin: 7, lineGinFactor: 3, lineClayGin: 1, lineScribingPerLine: 2 };
    expect(writLineCost(4, other)).toEqual({ gin: 63, clayGin: 1, scribing: 6 });
  });

  it('holds the Weighing: 4 slivers = 3 gin, humming glass 4, deep glass 25; uncertified 5 slivers = 3', () => {
    expect(economyData.weighing).toEqual({
      certified: [
        { itemId: 'wild-sliver', items: 4, gin: 3 },
        { itemId: 'glass-chip', items: 1, gin: 4 },
        { itemId: 'deep-glass', items: 1, gin: 25 },
      ],
      uncertified: [{ itemId: 'wild-sliver', items: 5, gin: 3 }],
    });
  });

  it("holds Puzur-Amurri's stock: a sliver for 1 gin up to 10 a tide, a Glowing Shell whole for 5 gin with no tide limit (#501); a Ration 2 gin up to 5 a tide; grey seeds 1 gin, no limit", () => {
    expect(economyData.puzur).toEqual({
      buys: [
        { itemId: 'wild-sliver', gin: 1, perTide: 10 },
        { itemId: 'glowing-shell', gin: 5 },
      ],
      sells: [
        { itemId: 'ration', gin: 2, perTide: 5 },
        { itemId: 'grey-seeds', gin: 1 },
      ],
    });
  });

  it('holds what the Wet House pays for a Glowing Shell whole, 6 gin, and the half of the materials a death leaves', () => {
    expect(economyData.wetHouse).toEqual({ buys: [{ itemId: 'glowing-shell', gin: 6 }] });
    expect(economyData.deathMaterialsKeptPermille).toBe(500);
  });

  it('pays less for a Shell at the stall than at the Wet House, and more than its glass weighs broken (the book: 5, 6, and 4 slivers = 3 gin)', () => {
    const stall = economyData.puzur.buys.find((o) => o.itemId === 'glowing-shell');
    const wetHouse = economyData.wetHouse.buys.find((o) => o.itemId === 'glowing-shell');
    expect(stall).toEqual({ itemId: 'glowing-shell', gin: 5 });
    expect(stall?.gin).toBeLessThan(wetHouse?.gin ?? 0);
    expect(stall?.gin).toBeGreaterThan(3);
  });

  it("holds a plot's rename: 1 sealed gin (the book: Holding & village, \"renaming 1 gin\"; the first naming is free)", () => {
    expect(economyData.plotRenameGin).toBe(1);
  });

  it('names only real items: Sparkglass at the Weighing, never gin for gin', () => {
    const { weighing, puzur, wetHouse } = economyData;
    for (const rate of [...weighing.certified, ...weighing.uncertified]) {
      expect(isItemId(rate.itemId), rate.itemId).toBe(true);
      expect(itemDef(rate.itemId)?.kind, rate.itemId).toBe('sparkglass');
    }
    for (const offer of [...puzur.buys, ...puzur.sells, ...wetHouse.buys]) {
      expect(isItemId(offer.itemId), offer.itemId).toBe(true);
      expect(itemDef(offer.itemId)?.kind, offer.itemId).not.toBe('currency');
    }
  });

  it('leaves out the numbers that are not settled or not built', () => {
    // The hands' speed-up (#228), the Telling's length (#229), the Scratcher's (#217, #218) and the Eclipse's drain wait.
    expect(Object.keys(economyJson).sort()).toEqual(
      ['$comment', 'deathMaterialsKeptPermille', 'lineClayGin', 'lineGin', 'lineGinFactor', 'lineScribingPerLine', 'plotRenameGin', 'puzur', 'ringGlassPermille', 'weighing', 'wetHouse'].sort(),
    );
  });
});

describe('validateEconomyData', () => {
  it('passes the fixture, and hands back the numbers without the comment', () => {
    const data = { $comment: 'a note', ...good() };
    const result = validateEconomyData(data, ITEMS);
    expect(result).toEqual({ ok: true, data: good() });
  });

  it('refuses what is not an object, and unknown fields at every level', () => {
    expect(problemsOf([])).toEqual(["expected an object; MAIN restores the file's shape (lead-dev)"]);
    const data = good();
    data.eclipseDrainFactor = 2;
    data.weighing = { certified: [{ itemId: 'sliver', items: 4, gin: 3, seal: true }], uncertified: [], scriptorium: [] };
    expect(problemsOf(data)).toEqual([
      'unknown field(s) eclipseDrainFactor; MAIN adds a field to the format first (lead-dev)',
      'weighing: unknown field(s) scriptorium; MAIN adds a field to the format first (lead-dev)',
      'weighing.certified[0] (sliver): unknown field(s) seal; MAIN adds a field to the format first (lead-dev)',
    ]);
  });

  it('refuses ring multipliers that are not five whole numbers, or that fall with depth', () => {
    const ring = 'ringGlassPermille: must be 5 positive whole numbers, rings I to V, in permille; GAME DESIGN sets them (game-designer)';
    for (const bad of [[1000, 1250, 1500, 2000], [1000, 1250, 1500, 2000, 2500, 3000], [1, 1.25, 1.5, 2, 2.5], [0, 1, 2, 3, 4], '1000', undefined])
      expect(problemsOf({ ...good(), ringGlassPermille: bad }), JSON.stringify(bad)).toEqual([ring]);
    expect(problemsOf({ ...good(), ringGlassPermille: [1000, 1250, 1200, 2000, 2500] })).toEqual([
      'ringGlassPermille: a deeper ring gives less than the ring before; GAME DESIGN orders them (game-designer)',
    ]);
    expect(problemsOf({ ...good(), ringGlassPermille: [1000, 1000, 1000, 1000, 1000] })).toEqual([]);
  });

  it('refuses a line cost that is not a positive whole number, and a kept part outside 0 to 1000', () => {
    expect(problemsOf({ ...good(), lineGin: 0, lineGinFactor: 1.5, lineClayGin: '10', lineScribingPerLine: -5, plotRenameGin: 0, deathMaterialsKeptPermille: 0.5 })).toEqual([
      'lineGin: must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'lineGinFactor: must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'lineClayGin: must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'lineScribingPerLine: must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'plotRenameGin: must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'deathMaterialsKeptPermille: must be a whole number from 0 to 1000 (permille); GAME DESIGN sets it (game-designer)',
    ]);
    expect(problemsOf({ ...good(), deathMaterialsKeptPermille: 1001 })).toHaveLength(1);
    expect(problemsOf({ ...good(), deathMaterialsKeptPermille: 0 })).toEqual([]);
    expect(problemsOf({ ...good(), deathMaterialsKeptPermille: 1000 })).toEqual([]);
  });

  it('refuses a missing section and a list that is none', () => {
    const data = good();
    delete data.weighing;
    data.puzur = { buys: 'slivers', sells: [] };
    data.wetHouse = [];
    expect(problemsOf(data)).toEqual([
      'weighing: must be { certified, uncertified }; GAME DESIGN writes it (game-designer)',
      'puzur.buys: must be a list of { itemId, gin, perTide? }; GAME DESIGN writes it (game-designer)',
      'wetHouse: must be { buys }; GAME DESIGN writes it (game-designer)',
    ]);
  });

  it('refuses an item items.json does not have, anything but Sparkglass at the Weighing, and gin for gin', () => {
    const data = good();
    data.weighing = { certified: [{ itemId: 'sliver', items: 4, gin: 3 }, { itemId: 'log', items: 1, gin: 1 }, { itemId: 'moonstone', items: 1, gin: 9 }], uncertified: [] };
    data.puzur = { buys: [{ itemId: 'gin', gin: 1 }], sells: [{ itemId: 'writ-clay', gin: 10 }, 'bread'] };
    data.wetHouse = { buys: [{ gin: 6 }] };
    expect(problemsOf(data)).toEqual([
      'weighing.certified[1] (log): only Sparkglass is weighed (this is material); GAME DESIGN names another item (game-designer)',
      'weighing.certified[2] (moonstone): itemId must be an item of items.json; GAME DESIGN names an item that exists (game-designer)',
      'puzur.buys[0] (gin): gin is not traded for gin; GAME DESIGN names another item (game-designer)',
      'puzur.sells[0] (writ-clay): itemId must be an item of items.json; GAME DESIGN names an item that exists (game-designer)',
      'puzur.sells[1]: not an object; GAME DESIGN writes it as { itemId, gin, perTide? } (game-designer)',
      'wetHouse.buys[0]: itemId must be an item of items.json; GAME DESIGN names an item that exists (game-designer)',
    ]);
  });

  it('refuses an item listed twice, a number that is none, and a perTide that is no count', () => {
    const data = good();
    data.weighing = { certified: [{ itemId: 'sliver', items: 4, gin: 3 }, { itemId: 'sliver', items: 0, gin: 0.75 }], uncertified: [] };
    data.puzur = { buys: [{ itemId: 'sliver', gin: 1, perTide: 0 }], sells: [{ itemId: 'bread', perTide: 5 }] };
    expect(problemsOf(data)).toEqual([
      'weighing.certified[1] (sliver): this item is listed twice; GAME DESIGN keeps one entry (game-designer)',
      'weighing.certified[1] (sliver): items must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'weighing.certified[1] (sliver): gin must be a positive whole number; GAME DESIGN sets it (game-designer)',
      'puzur.buys[0] (sliver): perTide must be a positive whole number, or left out; GAME DESIGN sets it or takes it out (game-designer)',
      'puzur.sells[0] (bread): gin must be a positive whole number; GAME DESIGN sets it (game-designer)',
    ]);
  });

  it('refuses an empty Weighing, an uncertified rate with no certified one, and one that pays more', () => {
    expect(problemsOf({ ...good(), weighing: { certified: [], uncertified: [] } })).toEqual([
      'weighing.certified: is empty: the counter weighs nothing; GAME DESIGN adds the Concord rates (game-designer)',
    ]);
    const certified = [{ itemId: 'sliver', items: 4, gin: 3 }];
    expect(problemsOf({ ...good(), weighing: { certified, uncertified: [{ itemId: 'chip', items: 1, gin: 3 }] } })).toEqual([
      'weighing.uncertified[0] (chip): has no certified rate: the counter does not weigh it; GAME DESIGN adds its certified rate, or takes this out (game-designer)',
    ]);
    expect(problemsOf({ ...good(), weighing: { certified, uncertified: [{ itemId: 'sliver', items: 3, gin: 3 }] } })).toEqual([
      'weighing.uncertified[0] (sliver): pays more than the certified rate; GAME DESIGN lowers it: an uncertified Writ never weighs better (game-designer)',
    ]);
    // The same rate as the certified one is allowed (8 for 6 is 4 for 3).
    expect(problemsOf({ ...good(), weighing: { certified, uncertified: [{ itemId: 'sliver', items: 8, gin: 6 }] } })).toEqual([]);
  });

  it('refuses a stall that pays more for a thing than it sells it for', () => {
    const data = good();
    data.puzur = { buys: [{ itemId: 'log', gin: 2 }], sells: [{ itemId: 'log', gin: 1 }] };
    expect(problemsOf(data)).toEqual(['puzur.buys[0] (log): he pays 2 gin for what he sells at 1; GAME DESIGN closes the gap: it mints gin (game-designer)']);
    data.puzur = { buys: [{ itemId: 'log', gin: 1 }], sells: [{ itemId: 'log', gin: 1 }] };
    expect(problemsOf(data)).toEqual([]);
  });
});
