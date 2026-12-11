import {
  AWAY_FIXED_TEXTS,
  AWAY_TEXT,
  awayLines,
  duration,
  holdingLayout,
  HOUR_MS,
  ITEMS,
  LEVEL_ARROW,
  MET,
  pressedWrit,
  SKILL_JOIN,
  SKILL_NAMES,
  SKILLS,
  SLEEP_TEXT,
  TIDE_MS,
  TOAST_TEXT,
  toWritView,
  type AwayCard,
  type PlotView,
  type WritView,
} from '../src/index.js';

/**
 * What the away card, the sleep screen and the toasts say for a fixed set of
 * inputs (docs/tasks/content-pipeline.md, CP2): every station kind, one and
 * several baskets, the Writ lit, flickering, dark and faded, every skill,
 * every item. `away-pin.test.ts` compares it with test/golden/away-text.json,
 * which was written from the text tables while they were still code
 * (`AWAY_TEXT`, `SLEEP_TEXT`, `TOAST_TEXT` in away.ts), so moving the lines
 * into data/script/away.json could not change a byte of them.
 */
const T0 = Date.parse('2026-10-17T12:00:00Z');
const MIN = 60_000;
const at = (ms: number): string => new Date(T0 + ms).toISOString();

function writAt(chargeMs: number, named = true): WritView {
  const stored = { ...pressedWrit(T0), emptyAt: T0 + chargeMs, name: named ? 'Black Rock' : null, letters: named ? 'בלקרק' : null };
  return toWritView(stored, T0);
}

const unnamedPlot = (id: string): PlotView => ({ id, ground: null, virtue: null, namedAt: null, virtueSetAt: null, sownAt: null, kind: null, pieces: [], level: 1, state: 'lit' });
const field = (id: string): PlotView => ({ ...unnamedPlot(id), ground: 'adamah', namedAt: at(0), sownAt: at(0), kind: 'field' });

const DURATIONS = [
  -5,
  0,
  9 * MIN,
  10 * MIN,
  39 * MIN + 59_000,
  59 * MIN,
  HOUR_MS,
  2 * HOUR_MS,
  23 * HOUR_MS + 59 * MIN,
  TIDE_MS,
  TIDE_MS + 40 * MIN,
  TIDE_MS + HOUR_MS,
  TIDE_MS + 3 * HOUR_MS,
  2 * TIDE_MS,
  2 * TIDE_MS + HOUR_MS,
  2 * TIDE_MS + 23 * HOUR_MS,
  40 * TIDE_MS + 7 * HOUR_MS,
];

/** The Writ's charge for each state: lit at several lengths, flickering, dark in the grace, and faded by one line. */
const CHARGES = [6 * TIDE_MS, 4 * TIDE_MS, 2 * TIDE_MS, 30 * HOUR_MS, 20 * HOUR_MS, HOUR_MS, -5 * HOUR_MS, -(TIDE_MS + 2 * HOUR_MS), -(2 * TIDE_MS + 4 * HOUR_MS), -(9 * TIDE_MS)];

export function awayPinOutputs(): Record<string, unknown> {
  const layout = holdingLayout();
  const allFields = layout.plots.map((p) => field(p.id));
  const oneField = layout.plots.map((p, i) => (i === 0 ? field(p.id) : unnamedPlot(p.id)));
  const lit = writAt(4 * TIDE_MS);
  const card = (over: Partial<AwayCard> = {}): AwayCard => ({ from: at(-5 * HOUR_MS), to: at(0), made: {}, levels: {}, ...over });
  const stationIds = layout.stations.map((s) => s.id);
  const plotIds = layout.plots.map((p) => p.id);
  const everyStation: AwayCard['made'] = {};
  stationIds.forEach((id, i) => (everyStation[id] = { itemId: id === 'stone-outcrop' ? 'black-stone' : 'twisted-log', quantity: 18 + i }));
  plotIds.forEach((id, i) => (everyStation[id] = { itemId: 'pale-grain', quantity: 14 + i }));
  const everySkill: AwayCard['levels'] = {};
  SKILLS.forEach((s, i) => (everySkill[s] = { from: 1 + i, to: 3 + 2 * i }));

  return {
    constants: { MET, LEVEL_ARROW, SKILL_JOIN, TIDE_MS },
    duration: DURATIONS.map((ms) => [ms, duration(ms)]),
    away: {
      TITLE: AWAY_TEXT.TITLE,
      PRESS_ANY: AWAY_TEXT.PRESS_ANY,
      MORE: AWAY_TEXT.MORE,
      BASKET: AWAY_TEXT.BASKET,
      BASKETS: AWAY_TEXT.BASKETS,
      KIND: AWAY_TEXT.KIND,
      away: DURATIONS.map((ms) => AWAY_TEXT.away(ms)),
      made: Object.values(AWAY_TEXT.KIND).flatMap((label) =>
        ITEMS.flatMap((item) => [AWAY_TEXT.made(label.one, item.id, 1, 1), AWAY_TEXT.made(label.one, item.id, 18, 1), AWAY_TEXT.made(label.many, item.id, 1288, 3)]),
      ),
      madeUnknown: [AWAY_TEXT.made('pond', 'salt-reed', 1, 1), AWAY_TEXT.made('pond', 'salt-reed', 2, 2)],
      levels: Object.values(SKILL_NAMES).flatMap((name) => [AWAY_TEXT.levels(name, 1, 2), AWAY_TEXT.levels(name, 7, 9), AWAY_TEXT.levels(name, 199, 200)]),
      writ: ['less than a day', 'about a day', 'about two days', 'about four days', 'about six days'].map((words) => AWAY_TEXT.writ(words)),
      writDark: DURATIONS.map((ms) => AWAY_TEXT.writDark(ms)),
      writFaded: [1, 2, 3, 12].flatMap((faded) => [AWAY_TEXT.writFaded(49 * HOUR_MS, faded), AWAY_TEXT.writFaded(80 * HOUR_MS, faded)]),
    },
    sleep: { ...SLEEP_TEXT },
    toast: {
      WRIT_LOW: TOAST_TEXT.WRIT_LOW,
      WRIT_DARK: TOAST_TEXT.WRIT_DARK,
      PACK_FULL: TOAST_TEXT.PACK_FULL,
      skillLevel: SKILLS.flatMap((s) => [TOAST_TEXT.skillLevel(s, 2), TOAST_TEXT.skillLevel(s, 200)]),
      storeFull: [...ITEMS.map((item) => TOAST_TEXT.storeFull(item.id)), TOAST_TEXT.storeFull('salt-reed')],
    },
    fixed: [...AWAY_FIXED_TEXTS],
    cards: {
      nothing: awayLines(card(), layout, oneField, lit, T0),
      minutes: awayLines(card({ from: at(-40 * MIN) }), layout, oneField, lit, T0),
      tides: awayLines(card({ from: at(-(TIDE_MS + 3 * HOUR_MS)) }), layout, oneField, lit, T0),
      badDates: awayLines(card({ from: 'yesterday' }), layout, oneField, lit, T0),
      // Each station and each plot alone: one basket of its kind.
      ...Object.fromEntries(
        [...stationIds, ...plotIds].map((id) => [`alone ${id}`, awayLines(card({ made: { [id]: { itemId: everyStation[id]?.itemId ?? 'pale-grain', quantity: 1 } } }), layout, allFields, lit, T0)]),
      ),
      oneFieldOfSeveral: awayLines(card({ made: { [plotIds[0] ?? '']: { itemId: 'pale-grain', quantity: 14 } } }), layout, allFields, lit, T0),
      unnamedPlotMakesNothing: awayLines(card({ made: { [plotIds[1] ?? '']: { itemId: 'pale-grain', quantity: 14 } } }), layout, oneField, lit, T0),
      everyStation: awayLines(card({ made: everyStation }), layout, allFields, lit, T0),
      everySkill: awayLines(card({ levels: everySkill }), layout, oneField, lit, T0),
      ...Object.fromEntries(SKILLS.map((s) => [`skill ${s}`, awayLines(card({ levels: { [s]: { from: 7, to: 9 } } }), layout, oneField, lit, T0)])),
      everything: awayLines(card({ made: everyStation, levels: everySkill }), layout, allFields, lit, T0),
      ...Object.fromEntries(CHARGES.map((charge) => [`writ ${charge / HOUR_MS} h`, awayLines(card(), layout, oneField, writAt(charge), T0)])),
      writAnHourLater: awayLines(card(), layout, oneField, writAt(-5 * HOUR_MS), T0 + HOUR_MS),
      unnamedIsland: awayLines(card(), layout, oneField, writAt(4 * TIDE_MS, false), T0),
    },
  };
}
