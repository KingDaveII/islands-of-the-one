import {
  BUILD_TEXT,
  defaultTuning,
  holdingLayout,
  holdingTemplate,
  measureText,
  PLOT_TEXT,
  pressedWrit,
  silkscreenFont,
  stationIconsSheet,
  tiny5Font,
  TOAST_MAX,
  TOAST_TEXT,
  toWritView,
  type HoldingResponse,
  type InventoryResponse,
  FEED_SLEEP_WAIT_MS,
} from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { buildZoneTakes } from './buildView.js';
import { fitUi, fitWorldView, viewInUi, viewInUiExact } from './view.js';
import {
  chipState,
  flowButtons,
  liveSkill,
  clockOffset,
  countOf,
  cycleProgress,
  cyclesDone,
  directionGlyphs,
  holdingBack,
  holdingChipStops,
  holdingHudActs,
  holdingHudControlActs,
  holdingInventoryBinding,
  holdingOpensAway,
  holdingOpensInventory,
  holdingPointerDown,
  holdingPressOnHud,
  holdingFeedHoldsSleep,
  holdingFeedLineGoes,
  holdingFeeds,
  holdingSleeps,
  holdingTellsFirstFeeding,
  holdingTouchClaims,
  holdingTipSpot,
  plotTipPlace,
  holdingTouchEndsWalk,
  holdingTouchTap,
  holdingUse,
  holdingWorldTipShows,
  hudRects,
  type HoldingCover,
  type WorldTipContext,
  interactPoint,
  lineParts,
  nearestPart,
  nearestStation,
  nearestStationPart,
  nearKesh,
  opaqueBoundsIn,
  packFill,
  panelsBehind,
  pointInRects,
  propBase,
  propIdlePlays,
  purseGin,
  rectsOverlap,
  serverTime,
  standsOnGround,
  stationIconCell,
  stationInitials,
  holdsItem,
  stationLines,
  takeFloat,
  takeResultLine,
  talkSpot,
  TOAST_GAP,
  TOAST_GLYPH,
  TOAST_PITCH,
  TOAST_ROW,
  toastStripBottom,
  toastStripHeight,
  toastTextWidth,
  xpFraction,
} from './holdingView.js';

/**
 * The holding scene's logic (docs/design/holding.md): the ring and XP bar
 * values, the chip's states, the station panel's lines, the take-all line,
 * the prompt's station and the pack button.
 */
const T0 = Date.parse('2026-10-17T12:00:00.000Z');
const iso = (ms: number): string => new Date(T0 + ms).toISOString();
const working: HoldingResponse = {
  layoutId: 'first-holding',
  baskets: {
    'writ-post': [],
    'holding-store': [],
    'weapon-rack': [],
    'twisted-trees': [{ itemId: 'twisted-log', quantity: 3 }],
    'stone-outcrop': [],
  },
  activity: { stationId: 'twisted-trees', startedAt: iso(0), cycleMs: 4000 },
  now: iso(13_000),
  skills: {
    woodcutting: { xp: 44, level: 2, into: 4, toNext: 1099 },
    mining: { xp: 0, level: 1, into: 0, toNext: 40 },
    farming: { xp: 0, level: 1, into: 0, toNext: 40 },
  },
  writ: toWritView(pressedWrit(T0), T0 + 13_000),
  kesh: {
    firstGiven: false,
    due: 'first',
    nextTideAt: new Date(T0 + 6 * 3_600_000).toISOString(),
    wordDue: false,
    seedsDue: false,
  },
  words: [],
  plots: holdingLayout().plots.map((p) => ({
    id: p.id,
    ground: null,
    virtue: null,
    namedAt: null,
    virtueSetAt: null,
    sownAt: null,
    kind: null,
    pieces: [],
    level: 1,
    state: 'lit' as const,
  })),
  cycles: { 'twisted-trees': { cycleMs: 1_200_000, cycledUntil: iso(0), bonusPermille: 0 } },
  away: null,
  rack: { weapons: [{ itemId: 'hookblade', ready: true }], chosen: 'hookblade' },
};
const idle: HoldingResponse = { ...working, activity: null };
/** The same holding with plot-1 a sown field, plot-2 named but not sown, plot-3 a field with ישן on a faded line. */
const fields: HoldingResponse = {
  ...idle,
  baskets: {
    ...idle.baskets,
    'plot-1': [{ itemId: 'pale-grain', quantity: 12 }],
    'plot-2': [],
    'plot-3': [{ itemId: 'pale-grain', quantity: 2 }],
    'plot-4': [],
  },
  skills: { ...idle.skills, farming: { xp: 60, level: 2, into: 20, toNext: 1083 } },
  plots: [
    {
      id: 'plot-1',
      ground: 'adamah',
      virtue: null,
      namedAt: iso(0),
      virtueSetAt: null,
      sownAt: iso(0),
      kind: 'field',
      pieces: [],
      level: 1,
      state: 'lit',
    },
    {
      id: 'plot-2',
      ground: 'adamah',
      virtue: null,
      namedAt: iso(0),
      virtueSetAt: null,
      sownAt: null,
      kind: 'field',
      pieces: [],
      level: 1,
      state: 'lit',
    },
    {
      id: 'plot-3',
      ground: 'adamah',
      virtue: 'yashan',
      namedAt: iso(0),
      virtueSetAt: iso(0),
      sownAt: iso(0),
      kind: 'field',
      pieces: [],
      level: 1,
      state: 'faded',
    },
    {
      id: 'plot-4',
      ground: null,
      virtue: null,
      namedAt: null,
      virtueSetAt: null,
      sownAt: null,
      kind: null,
      pieces: [],
      level: 1,
      state: 'lit',
    },
  ],
  cycles: {
    'twisted-trees': { cycleMs: 1_200_000, cycledUntil: iso(0), bonusPermille: 0 },
    'plot-1': { cycleMs: 900_000, cycledUntil: iso(0), bonusPermille: 0 },
    'plot-3': { cycleMs: 900_000, cycledUntil: iso(0), bonusPermille: 30 },
  },
};

describe('the server clock and the cycle ring', () => {
  it('keeps the offset between the server and the client, and reads the server time from it', () => {
    expect(clockOffset(iso(13_000), T0 + 10_000)).toBe(3000);
    expect(clockOffset('soon', T0)).toBe(0);
    expect(serverTime(3000, T0 + 10_000)).toBe(T0 + 13_000);
  });

  it('draws the ring from the start, the cycle and the server time: 0 at a cycle boundary, under 1 just before one', () => {
    const a = working.activity;
    if (!a) throw new Error('no activity');
    expect(cycleProgress(a, T0)).toBe(0);
    expect(cycleProgress(a, T0 + 1000)).toBe(0.25);
    expect(cycleProgress(a, T0 + 3999)).toBeCloseTo(0.99975, 5);
    expect(cycleProgress(a, T0 + 4000)).toBe(0);
    expect(cycleProgress(a, T0 + 13_000)).toBe(0.25);
    // A clock behind the start (the server's answer arrived before the client clock caught up): still a fraction.
    expect(cycleProgress(a, T0 - 1000)).toBe(0.75);
    expect(cycleProgress({ ...a, cycleMs: 0 }, T0 + 1000)).toBe(0);
  });

  it('counts the cycles done for the "+1" prediction', () => {
    const a = working.activity;
    if (!a) throw new Error('no activity');
    expect(cyclesDone(a, T0 + 3999)).toBe(0);
    expect(cyclesDone(a, T0 + 4000)).toBe(1);
    expect(cyclesDone(a, T0 + 13_000)).toBe(3);
    expect(cyclesDone(a, T0 - 5000)).toBe(0);
  });
});

describe('the active-action chip', () => {
  it('is empty while idle, else the station icon, the skill and level, the ring and the XP bar', () => {
    expect(chipState(null, T0)).toBeNull();
    expect(chipState(idle, T0)).toBeNull();
    expect(chipState(working, T0 + 13_000)).toEqual({
      stationId: 'twisted-trees',
      icon: 'trees',
      initials: 'TT',
      skill: 'WOODCUTTING 2',
      ring: 0.25,
      xp: 4 / 1103,
    });
    expect(xpFraction({ xp: 0, level: 1, into: 0, toNext: 40 })).toBe(0);
    expect(xpFraction({ xp: 39, level: 1, into: 39, toNext: 1 })).toBe(0.975);
    expect(stationInitials('stone-outcrop')).toBe('SO');
    expect(stationInitials('writ-post')).toBe('WP');
  });

  it("names ART's station icon by the station's kind (#280), and leaves the initials to a kind without a cell", () => {
    expect(stationIconCell('twisted-trees')).toBe('trees');
    expect(stationIconCell('stone-outcrop')).toBe('outcrop');
    // A kind the sheet has no cell for, and an unknown id: no icon, so the chip draws the initials.
    expect(stationIconCell('writ-post')).toBeNull();
    expect(stationIconCell('holding-store')).toBeNull();
    expect(stationIconCell('no-such-station')).toBeNull();
    const noTrees = { ...stationIconsSheet, cells: stationIconsSheet.cells.filter((c) => c.name !== 'trees') };
    expect(stationIconCell('twisted-trees', null, noTrees)).toBeNull();
    expect(stationIconCell('stone-outcrop', null, noTrees)).toBe('outcrop');
  });

  it("moves the XP bar with each cycle completed since the answer, not only on the next heartbeat", () => {
    // Answered at 13 s (3 cycles of 4 s credited); at 21 s two more have completed, 4 XP each.
    expect(liveSkill(working, 'woodcutting', T0 + 13_000)).toEqual(working.skills.woodcutting);
    expect(liveSkill(working, 'woodcutting', T0 + 15_999)).toEqual(working.skills.woodcutting);
    expect(liveSkill(working, 'woodcutting', T0 + 21_000)).toEqual({ xp: 52, level: 2, into: 12, toNext: 1091 });
    expect(chipState(working, T0 + 21_000)?.xp).toBe(12 / 1103);
    // Another skill, an idle Kindled, a clock behind the answer: the answer's numbers.
    expect(liveSkill(working, 'mining', T0 + 21_000)).toEqual(working.skills.mining);
    expect(liveSkill(idle, 'woodcutting', T0 + 21_000)).toEqual(working.skills.woodcutting);
    expect(liveSkill(working, 'woodcutting', T0 + 5_000)).toEqual(working.skills.woodcutting);
    // Crossing a level shows the new level at once.
    const nearly: HoldingResponse = {
      ...working,
      skills: { ...working.skills, woodcutting: { xp: 36, level: 1, into: 36, toNext: 4 } },
    };
    expect(liveSkill(nearly, 'woodcutting', T0 + 16_000)).toEqual({ xp: 40, level: 2, into: 0, toNext: 1103 });
    expect(chipState(nearly, T0 + 16_000)?.skill).toBe('WOODCUTTING 2');
  });

  it("gives the station panel's skill line the live XP", () => {
    expect(stationLines('twisted-trees', working, T0 + 13_000)?.skill).toBe('Woodcutting 2 · 1099 XP to next');
    expect(stationLines('twisted-trees', working, T0 + 21_000)?.skill).toBe('Woodcutting 2 · 1091 XP to next');
  });
});

describe('the station panel', () => {
  it('names the station, its labelled rates, the basket, the skill, and the buttons; "You:" with the item\'s full name in place of By hand while working here', () => {
    expect(stationLines('twisted-trees', working)).toEqual({
      title: 'TWISTED TREES',
      letters: null,
      level: null,
      // Working here: the By hand line becomes the highlighted You line, so never three rate lines (GAME DESIGN 2026-10-18).
      rate: null,
      // The trees' trickle (Task 5): six trees at one log each every 2 h fill the shared basket one log every 20 min.
      cycle: 'By itself: 1 twisted log every 20 min',
      bonus: null,
      basket: 'Basket: 3 twisted logs',
      next: 'Next in 20 min',
      you: 'You: 1 twisted log every 4 s',
      skill: 'Woodcutting 2 · 1099 XP to next',
      note: null,
      seeds: null,
      work: 'STOP WORKING',
      take: 'TAKE ALL',
      working: true,
      buttons: ['work', 'take'],
    });
    expect(stationLines('twisted-trees', working, T0 + 13 * 60_000)?.next).toBe('Next in 7 min');
    expect(stationLines('stone-outcrop', working)).toEqual({
      title: 'STONE OUTCROP',
      letters: null,
      level: null,
      // The outcrop has no By itself line: stone never comes by itself.
      rate: 'By hand: 1 black stone every 6 s',
      cycle: null,
      bonus: null,
      basket: 'Basket: empty',
      next: null,
      you: null,
      skill: 'Mining 1 · 40 XP to next',
      note: null,
      seeds: null,
      work: 'WORK HERE',
      take: 'TAKE ALL',
      working: false,
      buttons: ['work', 'take'],
    });
    expect(stationLines('twisted-trees', null)?.skill).toBe('Woodcutting');
    expect(stationLines('twisted-trees', null)?.next).toBeNull();
    // The post, the store and the rack have no station panel: Use opens the Writ panel, the inventory with the store
    // pane, or the rack panel (M2 Task 8).
    expect(stationLines('writ-post', working)).toBeNull();
    expect(stationLines('holding-store', working)).toBeNull();
    expect(stationLines('weapon-rack', working)).toBeNull();
    expect(stationLines('field', working)).toBeNull();
    // An unnamed plot has no panel of this kind (Use opens the plot sentence panel).
    expect(stationLines('plot-1', working)).toBeNull();
    expect(stationLines('plot-1', null)).toBeNull();
    expect(countOf('twisted-log', 1)).toBe('1 twisted log');
    // The plural is items.json's: a count noun takes its s, a mass noun stays, grey seeds stay (MAIN 2026-10-19).
    expect(countOf('twisted-log', 3)).toBe('3 twisted logs');
    expect(countOf('black-stone', 12)).toBe('12 black stone');
    expect(countOf('grey-seeds', 4)).toBe('4 grey seeds');
  });

  it('a field\'s panel (Task 5): the sentence, the level, both rates, the basket, "Next in …" and RENAME; not sown: the note and SOW; faded: the line and no buttons', () => {
    const now = T0 + 3 * 60_000;
    expect(stationLines('plot-1', fields, now)).toEqual({
      title: 'FIELD',
      letters: 'אדמה',
      level: 'Level 1',
      rate: 'By hand: 1 pale grain every 20 s',
      cycle: 'By itself: 1 pale grain every 15 min',
      bonus: null,
      basket: 'Basket: 12 pale grain',
      next: 'Next in 12 min',
      you: null,
      skill: 'Farming 2 · 1083 XP to next',
      note: null,
      seeds: null,
      work: 'WORK HERE',
      take: 'TAKE ALL',
      working: false,
      buttons: ['work', 'take', 'build', 'rename'],
    });
    // With a piece standing (M2 Task 6): the real level, the real cycle from the clock ("By itself"), "By hand" unchanged.
    const channel = { pieceId: 'clay-channel', col: 7, row: 7, rotation: 0 as const };
    const built: HoldingResponse = {
      ...fields,
      plots: fields.plots.map((p) =>
        p.id === 'plot-1' ? { ...p, pieces: [channel], level: 2 } : p,
      ),
      cycles: {
        ...fields.cycles,
        'plot-1': { cycleMs: 720_000, cycledUntil: iso(0), bonusPermille: 0 },
      },
    };
    expect(stationLines('plot-1', built, now)).toMatchObject({
      level: 'Level 2',
      rate: 'By hand: 1 pale grain every 20 s',
      cycle: 'By itself: 1 pale grain every 12 min',
      next: 'Next in 9 min',
      buttons: ['work', 'take', 'build', 'rename'],
    });
    // Without a clock in the answer, the length comes from the pieces themselves.
    expect(stationLines('plot-1', { ...built, cycles: {} }, now)?.cycle).toBe(
      'By itself: 1 pale grain every 12 min',
    );
    expect(
      stationLines(
        'plot-1',
        { ...fields, activity: { stationId: 'plot-1', startedAt: iso(0), cycleMs: 20_000 } },
        now,
      ),
    ).toMatchObject({
      rate: null,
      you: 'You: 1 pale grain every 20 s',
      work: 'STOP WORKING',
      working: true,
    });
    // Dark: "Resting" in place of "Next in …".
    const dark = { ...fields, writ: toWritView(pressedWrit(T0 - 60 * 3_600_000), T0) };
    expect(stationLines('plot-1', dark, now)?.next).toBe('Resting while your Writ is dark.');
    expect(stationLines('twisted-trees', dark, now)?.next).toBe('Resting while your Writ is dark.');
    // Not sown: only the note and SOW.
    expect(stationLines('plot-2', fields, now)).toEqual({
      title: 'FIELD 2',
      letters: 'אדמה',
      level: 'Level 1',
      rate: null,
      cycle: null,
      bonus: null,
      basket: null,
      next: null,
      you: null,
      skill: null,
      note: 'Not sown yet.',
      seeds: null,
      work: 'WORK HERE',
      take: 'TAKE ALL',
      working: false,
      buttons: ['sow'],
    });
    // Kesh's seeds are due and none is held (#545): his line under the note, with no press; SOW stays.
    const inv = (pack: InventoryResponse['pack'], store: InventoryResponse['store'] = []): InventoryResponse => ({
      purse: [],
      pack,
      store,
      baskets: {},
      slots: [null, null],
    });
    const due = { ...fields, kesh: { ...fields.kesh, seedsDue: true } };
    const seed = [{ itemId: 'grey-seeds', quantity: 1 }];
    const other = [{ itemId: 'pale-grain', quantity: 5 }];
    expect(PLOT_TEXT.SEEDS_WAITING).toBe('Kesh has seeds for you.');
    expect(stationLines('plot-2', due, now, inv([]))).toMatchObject({
      note: 'Not sown yet.',
      seeds: 'Kesh has seeds for you.',
      buttons: ['sow'],
    });
    // Something else in the pack and the store is not a seed.
    expect(stationLines('plot-2', due, now, inv(other, other))?.seeds).toBe('Kesh has seeds for you.');
    // Once they are given (no longer due) the line goes, held or not.
    expect(stationLines('plot-2', fields, now, inv([]))?.seeds).toBeNull();
    expect(stationLines('plot-2', fields, now, inv(seed))?.seeds).toBeNull();
    // A seed held, in the pack or in the store, while his are still due: no line.
    expect(stationLines('plot-2', due, now, inv(seed))?.seeds).toBeNull();
    expect(stationLines('plot-2', due, now, inv([], seed))?.seeds).toBeNull();
    // The inventory not read yet: nothing is said on a guess.
    expect(stationLines('plot-2', due, now, null)?.seeds).toBeNull();
    expect(stationLines('plot-2', due, now)?.seeds).toBeNull();
    // Only the unsown field says it: a sown field, a faded one and the trees never do.
    expect(stationLines('plot-1', due, now, inv([]))?.seeds).toBeNull();
    expect(stationLines('plot-3', due, now, inv([]))?.seeds).toBeNull();
    expect(stationLines('twisted-trees', due, now, inv([]))?.seeds).toBeNull();
    expect(holdsItem(null, 'grey-seeds')).toBeNull();
    expect(holdsItem(inv([{ itemId: 'grey-seeds', quantity: 0 }]), 'grey-seeds')).toBe(false);
    expect(holdsItem(inv([], seed), 'grey-seeds')).toBe(true);
    // Faded, with ישן: the sentence with its divider, the faded line, the basket kept, no buttons.
    expect(stationLines('plot-3', fields, now)).toEqual({
      title: 'OLD FIELD',
      letters: 'אדמה · ישן',
      level: 'Level 1',
      rate: null,
      cycle: null,
      bonus: null,
      basket: 'Basket: 2 pale grain',
      next: null,
      you: null,
      skill: null,
      note: "Faded into the haze with your Writ's first line. Feed your Writ and it will remember.",
      seeds: null,
      work: 'WORK HERE',
      take: 'TAKE ALL',
      working: false,
      buttons: [],
    });
    // Lit again with the bonus: the +3% line under the cycle's rate.
    const lit = {
      ...fields,
      plots: fields.plots.map((p) => (p.id === 'plot-3' ? { ...p, state: 'lit' as const } : p)),
    };
    expect(stationLines('plot-3', lit, now)).toMatchObject({
      bonus: '+3% for keeping its name',
      next: 'Next in 12 min',
      buttons: ['work', 'take', 'build', 'rename'],
    });
    // The chip at a field: the kind's initial and Farming.
    expect(
      chipState(
        { ...fields, activity: { stationId: 'plot-1', startedAt: iso(0), cycleMs: 20_000 } },
        T0 + 5000,
      ),
    ).toMatchObject({ icon: 'field', initials: 'F', skill: 'FARMING 2', ring: 0.25 });
    expect(stationInitials('plot-1', fields)).toBe('F');
    expect(stationIconCell('plot-1', fields)).toBe('field');
  });

  it('floats what a take-all moved as "+3" and keeps GAME DESIGN\'s full-store line as the one panel line; an empty basket says nothing', () => {
    const stuck = {
      stationId: 'twisted-trees',
      moved: [{ itemId: 'twisted-log', quantity: 4 }],
      left: [{ itemId: 'twisted-log', quantity: 6 }],
    };
    expect(takeResultLine(stuck)).toBe('Store: twisted logs full.');
    expect(takeFloat(stuck)).toBe('+4');
    expect(
      takeResultLine({
        stationId: 'twisted-trees',
        moved: [],
        left: [{ itemId: 'twisted-log', quantity: 6 }],
      }),
    ).toBe('Store: twisted logs full.');
    expect(
      takeFloat({
        stationId: 'twisted-trees',
        moved: [],
        left: [{ itemId: 'twisted-log', quantity: 6 }],
      }),
    ).toBeNull();
    const taken = {
      stationId: 'twisted-trees',
      moved: [{ itemId: 'twisted-log', quantity: 3 }],
      left: [],
    };
    expect(takeResultLine(taken)).toBeNull();
    expect(takeFloat(taken)).toBe('+3');
    // An empty basket: no line ("Basket: empty" is already on the panel) and no float.
    expect(takeResultLine({ stationId: 'stone-outcrop', moved: [], left: [] })).toBeNull();
    expect(takeFloat({ stationId: 'stone-outcrop', moved: [], left: [] })).toBeNull();
    expect(
      takeFloat({
        stationId: 'twisted-trees',
        moved: [
          { itemId: 'twisted-log', quantity: 2 },
          { itemId: 'black-stone', quantity: 5 },
        ],
        left: [],
      }),
    ).toBe('+7');
  });
});

describe('the prompt and the props', () => {
  const layout = holdingLayout();
  const trees = layout.stations.find((s) => s.id === 'twisted-trees');
  const post = layout.stations.find((s) => s.id === 'writ-post');
  const rack = layout.stations.find((s) => s.id === 'weapon-rack');
  if (!trees || !post || !rack) throw new Error('no stations');
  const [tree0, , , tree3] = trees.parts;
  if (!tree0 || !tree3) throw new Error('no tree parts');

  it('prompts for the nearest station part whose interact point is in reach, by the sim distance; any tree works the trees', () => {
    expect(interactPoint(tree0)).toEqual({ x: 104, y: 56 });
    expect(nearestStationPart(104, 56, 40, layout)).toEqual({
      id: 'twisted-trees',
      station: trees,
      plot: null,
      part: tree0,
    });
    expect(nearestStation(104 + 39, 56, 40, layout)?.id).toBe('twisted-trees');
    expect(nearestStation(104 + 41, 56, 40, layout)).toBeNull();
    // The fourth tree, by the start's row: the same station, another part.
    expect(interactPoint(tree3)).toEqual({ x: 104, y: 248 });
    expect(nearestStationPart(104, 248, 40, layout)).toEqual({
      id: 'twisted-trees',
      station: trees,
      plot: null,
      part: tree3,
    });
    // Between the post's interact point (14, 14) and the start: the post is nearest.
    expect(nearestStation(232, 236, 40, layout)?.id).toBe('writ-post');
    // The store's interact point (12, 14) and the outcrop's (22, 14).
    expect(nearestStation(200, 232, 40, layout)?.id).toBe('holding-store');
    expect(nearestStation(360, 232, 40, layout)?.id).toBe('stone-outcrop');
    // The rack (M2 Task 8) offers its Use: standing on its interact point (16, 13), between it and the post, it is nearest.
    expect(interactPoint(rack.parts[0] ?? tree0)).toEqual({ x: 264, y: 216 });
    expect(rack.reserved).toBeUndefined();
    expect(nearestStation(264, 216, 40, layout)?.id).toBe('weapon-rack');
    expect(nearestStation(264, 216, 10, layout)?.id).toBe('weapon-rack');
    // A step west, by the post's side: the post again.
    expect(nearestStation(240, 216, 40, layout)?.id).toBe('writ-post');
    // A reserved spot would offer none (no spot of the shipped layout is reserved today).
    const reserved = { ...layout, stations: layout.stations.map((s) => (s.id === 'weapon-rack' ? { ...s, reserved: true as const } : s)) };
    expect(nearestStation(264, 216, 10, reserved)).toBeNull();
    expect(nearestStation(0, 0, 40, layout)).toBeNull();
    // The plots (Task 5) prompt at their signposts' interact points, only once the island has a Name (`plots` true).
    const plot1 = layout.plots[0];
    if (!plot1) throw new Error('no plot');
    expect(interactPoint(plot1.station)).toEqual({ x: 9.5 * 16, y: 10.5 * 16 });
    expect(nearestStationPart(152, 168, 40, layout)).toBeNull();
    expect(nearestStationPart(152, 168, 40, layout, true)).toEqual({
      id: 'plot-1',
      station: null,
      plot: plot1,
      part: plot1.station,
    });
    expect(nearestStation(152, 168, 40, layout)).toBeNull();
  });

  it("stands a prop on the bottom centre of its part's rectangle, and finds the part nearest a point", () => {
    expect(propBase(tree0)).toEqual({ x: 80, y: 64 });
    expect(propBase(tree3)).toEqual({ x: 80, y: 256 });
    expect(propBase(post.parts[0] ?? tree0)).toEqual({ x: 232, y: 224 });
    expect(nearestPart(trees, 80, 250)).toBe(tree3);
    expect(nearestPart(trees, 100, 40)).toBe(tree0);
    expect(nearestPart(post, 0, 0)).toBe(post.parts[0]);
  });

  it('fills the pack button and reads the purse from the inventory', () => {
    expect(packFill(null)).toBe('0/20');
    expect(
      packFill({
        purse: [{ itemId: 'sealed-gin', quantity: 120 }],
        pack: [{ itemId: 'black-stone', quantity: 120 }],
        store: [],
        baskets: {},
        slots: [null, null],
      }),
    ).toBe('3/20');
    expect(
      purseGin({
        purse: [{ itemId: 'sealed-gin', quantity: 120 }],
        pack: [],
        store: [],
        baskets: {},
        slots: [null, null],
      }),
    ).toBe(120);
    expect(purseGin(null)).toBe(0);
  });
});

describe('props in the void', () => {
  it("draws a grounding shadow for every station's prop but not for Kesh's rock", () => {
    const layout = holdingLayout();
    const template = holdingTemplate(layout);
    for (const station of layout.stations)
      for (const part of station.parts)
        expect([station.id, standsOnGround(template, part.rect)]).toEqual([station.id, true]);
    expect(standsOnGround(template, layout.kesh.rock)).toBe(false);
  });
});

describe('prop idles', () => {
  it('plays an idle of more than one frame (the Writ post pulse) and holds a one-frame one', () => {
    const anim = (n: number) => ({
      anims: {
        idle: {
          frames: Array.from({ length: n }, (_, i) => `idle_${i}`),
          frameRate: 2,
          repeat: -1,
        },
      },
    });
    expect(propIdlePlays(anim(2))).toBe(true);
    expect(propIdlePlays(anim(1))).toBe(false);
    expect(propIdlePlays({ anims: {} })).toBe(false);
  });
});

describe('Kesh across the water (M2 Task 4b)', () => {
  const layout = holdingLayout();
  const spot = talkSpot(layout);

  it('the Talk spot is the centre of kesh.talk; the prompt reaches it like a station, and a nearer station keeps its prompt', () => {
    expect(spot).toEqual({ x: 23.5 * 16, y: 19.5 * 16 });
    expect(nearKesh(spot.x, spot.y, 40, layout)).toBe(true);
    expect(nearKesh(spot.x + 39, spot.y, 40, layout)).toBe(true);
    expect(nearKesh(spot.x + 41, spot.y, 40, layout)).toBe(false);
    // Standing by the outcrop's interact point (22, 14), with the Talk spot in a wide reach: the outcrop is nearer.
    const outcrop = { x: 22.5 * 16, y: 14.5 * 16 };
    expect(nearKesh(outcrop.x, outcrop.y + 8, 200, layout)).toBe(false);
    expect(nearKesh(spot.x, spot.y - 8, 200, layout)).toBe(true);
  });

  it('sizes the toast strip for the widest M2 toast, measured in the body font', () => {
    const w = toastTextWidth();
    expect(w).toBe(measureText(tiny5Font, TOAST_TEXT.WRIT_LOW));
    expect(w).toBeGreaterThanOrEqual(
      measureText(tiny5Font, TOAST_TEXT.storeFull('streaked-stone')),
    );
    expect(w).toBeGreaterThanOrEqual(
      measureText(tiny5Font, TOAST_TEXT.skillLevel('woodcutting', 200)),
    );
    // At the smallest window (a 480-wide UI grid) the strip stays clear of the action chip.
    const rects = hudRects(
      { x: 0, y: 0, w: 480, h: 270 },
      { gin: 20, pack: 60, name: null, letters: 0, chip: 70, toast: w },
    );
    expect(rects.toasts.x + rects.toasts.w).toBeLessThan(rects.chip.x);
  });

  it("lays the HUD's four panels out from the frame and the measured texts", () => {
    const frame = { x: 0, y: 0, w: 480, h: 270 };
    const rects = hudRects(frame, {
      gin: 20,
      pack: 60,
      name: null,
      letters: 0,
      chip: 70,
      toast: 100,
    });
    expect(rects.writ).toEqual({ x: 8, y: 8, w: 78, h: 16 });
    expect(rects.purse).toEqual({ x: 480 - 8 - 41, y: 8, w: 41, h: 18 });
    expect(rects.chip).toEqual({ x: 240 - 61, y: 270 - 8 - 26, w: 122, h: 26 });
    expect(rects.pack).toEqual({ x: 480 - 8 - 68, y: 270 - 8 - 16, w: 68, h: 16 });
    // The toast strip (Task 7; ART 2026-10-19): bottom left at the inset, two 12 px lines at a pitch of 14 (a 2 px gap) at the
    // widest text behind ART's 12 px glyph and a HUD gap, 4 px of padding on every side.
    expect(rects.toasts).toEqual({
      x: 8,
      y: 270 - 8 - 34,
      w: 4 + 12 + 4 + 100 + 4,
      h: 4 + 12 + 2 + 12 + 4,
    });
    expect(TOAST_PITCH).toBe(14);
    expect([toastStripHeight(0), toastStripHeight(1), toastStripHeight(2)]).toEqual([8, 20, 34]);
    // A frame too narrow for the strip beside the chip lifts it above the chip's band.
    const narrow = hudRects(
      { x: 0, y: 0, w: 320, h: 270 },
      { gin: 20, pack: 60, name: null, letters: 0, chip: 70, toast: 100 },
    );
    expect(narrow.toasts.y + narrow.toasts.h).toBe(270 - 8 - 26 - 2);
    expect(rectsOverlap(narrow.toasts, narrow.chip)).toBe(false);
    expect(toastStripBottom({ x: 0, y: 0, w: 480, h: 270 }, 127)).toBe(262);
    expect(toastStripBottom({ x: 0, y: 0, w: 320, h: 270 }, 127)).toBe(234);
    expect(TOAST_MAX * TOAST_ROW + 8).toBe(32);
    expect(TOAST_GLYPH + TOAST_GAP).toBe(16);
    // Named: the Name and its letters add their rows, and the widest of the three sets the width.
    expect(
      hudRects(frame, { gin: 20, pack: 60, name: 100, letters: 96, chip: 70, toast: 100 }).writ,
    ).toEqual({ x: 8, y: 8, w: 108, h: 37 });
    expect(rectsOverlap(rects.chip, rects.pack)).toBe(false);
    expect(rectsOverlap(rects.toasts, rects.chip)).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 })).toBe(true);
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
  });
});

describe('the HUD never hides the Kindled or Kesh (ART on #95)', () => {
  const rects = {
    writ: { x: 4, y: 4, w: 60, h: 30 },
    purse: { x: 440, y: 4, w: 36, h: 18 },
    chip: { x: 0, y: 0, w: 0, h: 0 },
    pack: { x: 420, y: 250, w: 56, h: 16 },
    toasts: { x: 0, y: 0, w: 0, h: 0 },
  };
  it('dithers the panels a body is behind, never an undrawn one; the toast strip counts like the others', () => {
    expect(panelsBehind(rects, [])).toEqual([]);
    expect(
      panelsBehind({ ...rects, toasts: { x: 8, y: 222, w: 100, h: 40 } }, [
        { x: 20, y: 230, w: 8, h: 8 },
      ]),
    ).toEqual(['toasts']);
    expect(panelsBehind(rects, [{ x: 430, y: 240, w: 12, h: 20 }])).toEqual(['pack']);
    expect(
      panelsBehind(rects, [
        { x: 10, y: 10, w: 4, h: 4 },
        { x: 450, y: 10, w: 4, h: 4 },
      ]),
    ).toEqual(['writ', 'purse']);
    expect(panelsBehind(rects, [{ x: 0, y: 0, w: 4, h: 4 }])).toEqual([]);
    // Touching an edge is not behind.
    expect(panelsBehind(rects, [{ x: 64, y: 4, w: 4, h: 4 }])).toEqual([]);
  });

  it("finds a frame's opaque bounds in a sheet's pixels", () => {
    const width = 8;
    const data = new Uint8Array(width * 4 * 4);
    const ink = (x: number, y: number): void => {
      data[(y * width + x) * 4 + 3] = 255;
    };
    ink(5, 1);
    ink(6, 3);
    expect(opaqueBoundsIn({ width, data }, { x: 4, y: 0, w: 4, h: 4 })).toEqual({
      x: 1,
      y: 1,
      w: 2,
      h: 3,
    });
    expect(opaqueBoundsIn({ width, data }, { x: 0, y: 0, w: 4, h: 4 })).toBeNull();
  });
});

describe("Kesh's stage directions read muted (ART on #95)", () => {
  const line = '(flicks the sliver across the water) "First one\'s free. Don\'t get used to it."';
  it('splits a line into what he does and what he says', () => {
    expect(lineParts(line)).toEqual([
      { text: '(flicks the sliver across the water)', direction: true },
      { text: ' "First one\'s free. Don\'t get used to it."', direction: false },
    ]);
    expect(lineParts('"Light. What\'s left of it."')).toEqual([
      { text: '"Light. What\'s left of it."', direction: false },
    ]);
    expect(lineParts('(snorts) a (shrugs) b')).toEqual([
      { text: '(snorts)', direction: true },
      { text: ' a ', direction: false },
      { text: '(shrugs)', direction: true },
      { text: ' b', direction: false },
    ]);
  });

  it("numbers the directions' glyphs as a wrapped BitmapText draws them: each wrap before a glyph shifts it down by one", () => {
    const text = 'ab (cd) ef (gh)';
    expect(directionGlyphs(text, text)).toEqual([3, 4, 5, 6, 11, 12, 13, 14]);
    // Wrapped after "(cd)": the space at 7 became a break that isn't drawn.
    expect(directionGlyphs(text, 'ab (cd)\nef (gh)')).toEqual([3, 4, 5, 6, 10, 11, 12, 13]);
  });
});

describe('station panel buttons', () => {
  it('wrap onto a new row instead of crossing the panel edge', () => {
    expect(flowButtons([50, 50, 50], 120, 6, 19)).toEqual({
      at: [
        { x: 0, y: 0 },
        { x: 56, y: 0 },
        { x: 0, y: 19 },
      ],
      rows: 2,
    });
    expect(flowButtons([], 120, 6, 19).rows).toBe(0);
    // Wider than the row: alone on its own.
    expect(flowButtons([200, 20], 120, 6, 19).at).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 19 },
    ]);
  });

  it("a named plot's four buttons stay inside the panel, working or not (David's phone playtest, 2026-10-21)", () => {
    // HoldingScene's panel: 176 wide, 8 padding; a button is its Silkscreen word plus 14.
    const inner = 176 - 2 * 8;
    for (const work of ['WORK HERE', 'STOP WORKING']) {
      const widths = [work, 'TAKE ALL', BUILD_TEXT.BUILD_HERE, PLOT_TEXT.RENAME].map((w) => measureText(silkscreenFont, w) + 14);
      const flow = flowButtons(widths, inner, 6, 19);
      expect(flow.rows).toBe(2);
      flow.at.forEach((a, i) => {
        expect(a.x + (widths[i] ?? 0), work).toBeLessThanOrEqual(inner);
      });
    }
  });
});

describe('Use on the holding (holdingUse, #520)', () => {
  const NOTHING: HoldingCover = {
    away: false,
    sitting: false,
    sealing: false,
    nameScreen: false,
    talkBox: false,
    writPanel: false,
    rackPanel: false,
    plotPanel: false,
    build: false,
    panel: false,
  };
  const over = (c: Partial<HoldingCover>) => holdingUse({ ...NOTHING, ...c });

  it('uses what is in reach only while nothing is over the holding', () => {
    expect(over({})).toBe('reach');
    for (const key of Object.keys(NOTHING) as (keyof HoldingCover)[]) expect(over({ [key]: true }), key).not.toBe('reach');
  });

  it("does nothing under the sleep's sit or a seal scene", () => {
    expect(over({ sitting: true })).toBeNull();
    expect(over({ sealing: true })).toBeNull();
    // Nor does it act on a panel, were one open under them: the sit and the seal are not Use's to cut into.
    for (const key of ['writPanel', 'rackPanel', 'plotPanel', 'panel', 'talkBox', 'nameScreen', 'build'] as const) {
      expect(over({ sitting: true, [key]: true }), `sitting, ${key}`).toBeNull();
      expect(over({ sealing: true, [key]: true }), `sealing, ${key}`).toBeNull();
    }
  });

  it('closes the away card first, whatever else is up', () => {
    expect(over({ away: true })).toBe('away');
    expect(over({ away: true, sitting: true, sealing: true, panel: true })).toBe('away');
  });

  it('keeps what Use did on every other surface', () => {
    expect(over({ nameScreen: true })).toBeNull();
    expect(over({ build: true })).toBeNull();
    expect(over({ talkBox: true })).toBe('talk');
    expect(over({ writPanel: true })).toBe('close-writ');
    expect(over({ rackPanel: true })).toBe('close-rack');
    expect(over({ plotPanel: true })).toBe('close-plot');
    expect(over({ panel: true })).toBe('close-panel');
    // The scene's old order where two are up: the Name screen over all, the talk box over the panels, build over the station panel.
    expect(over({ nameScreen: true, talkBox: true, panel: true })).toBeNull();
    expect(over({ talkBox: true, writPanel: true })).toBe('talk');
    expect(over({ build: true, panel: true })).toBeNull();
  });
});

describe('back and the inventory on the holding (holdingBack, holdingOpensInventory; #521, #522)', () => {
  const NOTHING: HoldingCover = {
    away: false,
    sitting: false,
    sealing: false,
    nameScreen: false,
    talkBox: false,
    writPanel: false,
    rackPanel: false,
    plotPanel: false,
    build: false,
    panel: false,
  };
  const back = (c: Partial<HoldingCover>) => holdingBack({ ...NOTHING, ...c });
  const opens = (c: Partial<HoldingCover>) => holdingOpensInventory({ ...NOTHING, ...c });
  const KEYS = Object.keys(NOTHING) as (keyof HoldingCover)[];

  it('leaves for the start screen only while nothing is over the holding', () => {
    expect(back({})).toBe('leave');
    for (const key of KEYS) expect(back({ [key]: true }), key).not.toBe('leave');
  });

  it("does nothing under the sleep's sit or a seal scene: it neither leaves nor closes anything", () => {
    expect(back({ sitting: true })).toBeNull();
    expect(back({ sealing: true })).toBeNull();
    // Whatever else is up under them (a feed's answer can open Kesh's talk box during the sit), the press is dropped.
    for (const key of KEYS) {
      expect(back({ sitting: true, [key]: true }), `sitting, ${key}`).toBeNull();
      expect(back({ sealing: true, [key]: true }), `sealing, ${key}`).toBeNull();
    }
  });

  it('keeps nothing of a press dropped there: the press after the scene does what it did before', () => {
    // The decision reads only what is over the holding now, so a press under the sit or the seal leaves nothing behind.
    const during = { ...NOTHING, sealing: true };
    expect(holdingBack(during)).toBeNull();
    expect(holdingBack(during)).toBeNull();
    expect(during).toEqual({ ...NOTHING, sealing: true });
    // The seal over: nothing open leaves; Kesh's talk after a first naming closes first, and the next press leaves.
    expect(back({})).toBe('leave');
    expect(back({ talkBox: true })).toBe('close-talk');
    expect(back({ panel: true })).toBe('close-panel');
  });

  it('leaves the away card to its own path (any press closes it, and that press does nothing else)', () => {
    expect(back({ away: true })).toBeNull();
    expect(back({ away: true, panel: true })).toBeNull();
  });

  it('closes what is open, one thing a press, in the old order', () => {
    expect(back({ nameScreen: true })).toBe('close-name');
    expect(back({ talkBox: true })).toBe('close-talk');
    expect(back({ writPanel: true })).toBe('close-writ');
    expect(back({ rackPanel: true })).toBe('close-rack');
    expect(back({ plotPanel: true })).toBe('close-plot');
    expect(back({ build: true })).toBe('build');
    expect(back({ panel: true })).toBe('close-panel');
    expect(back({ nameScreen: true, talkBox: true, writPanel: true, panel: true })).toBe('close-name');
    expect(back({ talkBox: true, writPanel: true, build: true })).toBe('close-talk');
    expect(back({ writPanel: true, rackPanel: true })).toBe('close-writ');
    expect(back({ rackPanel: true, plotPanel: true })).toBe('close-rack');
    expect(back({ plotPanel: true, build: true })).toBe('close-plot');
    expect(back({ build: true, panel: true })).toBe('build');
  });

  it("opens the inventory except under the sit, the seal, the Name screen and the away card", () => {
    expect(opens({})).toBe(true);
    for (const key of ['sitting', 'sealing', 'nameScreen', 'away'] as const) expect(opens({ [key]: true }), key).toBe(false);
    // A panel, build mode or the talk box never stopped it (the scene closes the panels and build mode as it opens).
    for (const key of ['talkBox', 'writPanel', 'rackPanel', 'plotPanel', 'build', 'panel'] as const) {
      expect(opens({ [key]: true }), key).toBe(true);
      expect(opens({ sitting: true, [key]: true }), `sitting, ${key}`).toBe(false);
      expect(opens({ sealing: true, [key]: true }), `sealing, ${key}`).toBe(false);
    }
  });
});

describe("the inventory's binding, the HUD, the away card and SLEEP under the sit and the seal (#525)", () => {
  const NOTHING: HoldingCover = {
    away: false,
    sitting: false,
    sealing: false,
    nameScreen: false,
    talkBox: false,
    writPanel: false,
    rackPanel: false,
    plotPanel: false,
    build: false,
    panel: false,
  };
  const KEYS = Object.keys(NOTHING) as (keyof HoldingCover)[];
  const binding = (c: Partial<HoldingCover>) => holdingInventoryBinding({ ...NOTHING, ...c });
  const acts = (c: Partial<HoldingCover>) => holdingHudActs({ ...NOTHING, ...c });
  const card = (c: Partial<HoldingCover>) => holdingOpensAway({ ...NOTHING, ...c });

  it("I or the Touchpad opens the inventory with nothing open, over a station panel, build mode or the talk box", () => {
    expect(binding({})).toBe(true);
    for (const key of ['panel', 'build', 'talkBox'] as const) expect(binding({ [key]: true }), key).toBe(true);
  });

  it('I or the Touchpad does nothing under the sit, the seal, the Name screen or the away card, nor over the Writ, rack or plot sentence panel', () => {
    for (const key of ['sitting', 'sealing', 'nameScreen', 'away', 'writPanel', 'rackPanel', 'plotPanel'] as const)
      expect(binding({ [key]: true }), key).toBe(false);
    // The binding never opens it where the inventory does not open at all.
    for (const a of KEYS)
      for (const b of KEYS) {
        const c = { ...NOTHING, [a]: true, [b]: true };
        if (!holdingOpensInventory(c)) expect(holdingInventoryBinding(c), `${a}, ${b}`).toBe(false);
      }
  });

  it("a chip click during the sit or the seal is dropped, so the active action keeps running; the HUD acts everywhere else", () => {
    // The scene's chip handler: `if (holdingHudActs(cover)) stop()`.
    let stops = 0;
    const chipClick = (c: Partial<HoldingCover>): void => {
      if (acts(c)) stops += 1;
    };
    chipClick({ sitting: true });
    chipClick({ sealing: true });
    for (const key of KEYS) {
      chipClick({ sitting: true, [key]: true });
      chipClick({ sealing: true, [key]: true });
    }
    expect(stops).toBe(0);
    // Dropped, not queued: the decision keeps nothing, and the click after the scene stops as before.
    chipClick({});
    expect(stops).toBe(1);
    for (const key of KEYS) expect(acts({ [key]: true }), key).toBe(key !== 'sitting' && key !== 'sealing');
  });

  it('a chip click under the away card only closes the card: it does not stop the action (#527)', () => {
    expect(holdingChipStops({ ...NOTHING, away: true })).toBe(false);
    for (const key of KEYS)
      expect(holdingChipStops({ ...NOTHING, [key]: true }), key).toBe(
        key !== 'sitting' && key !== 'sealing' && key !== 'away',
      );
  });

  it('a HUD control acts exactly where its own press does something, so the hand cursor cannot promise more (#527)', () => {
    const CONTROLS = ['gear', 'pack', 'chip'] as const;
    const ctl = (control: (typeof CONTROLS)[number], c: Partial<HoldingCover>) =>
      holdingHudControlActs(control, { ...NOTHING, ...c });
    // Nothing open: all three act.
    for (const control of CONTROLS) expect(ctl(control, {}), control).toBe(true);
    // The sit, the seal and the away card (it takes the click): none acts.
    for (const key of ['sitting', 'sealing', 'away'] as const)
      for (const control of CONTROLS) expect(ctl(control, { [key]: true }), `${control} under ${key}`).toBe(false);
    // The Name screen: the pack button's press is dropped; the gear closes the screen and the chip stops the action.
    expect(ctl('pack', { nameScreen: true })).toBe(false);
    expect(ctl('gear', { nameScreen: true })).toBe(true);
    expect(ctl('chip', { nameScreen: true })).toBe(true);
    // Over the talk box, a panel or build mode all three act (the pack button closes a panel and opens the inventory).
    for (const key of ['talkBox', 'writPanel', 'rackPanel', 'plotPanel', 'build', 'panel'] as const)
      for (const control of CONTROLS) expect(ctl(control, { [key]: true }), `${control} over ${key}`).toBe(true);
    // The same answer as the presses' decisions, for every pair of covers.
    for (const a of KEYS)
      for (const b of KEYS) {
        const c = { ...NOTHING, [a]: true, [b]: true };
        expect(holdingHudControlActs('gear', c), `gear ${a}, ${b}`).toBe(holdingBack(c) !== null);
        expect(holdingHudControlActs('pack', c), `pack ${a}, ${b}`).toBe(holdingHudActs(c) && holdingOpensInventory(c));
        expect(holdingHudControlActs('chip', c), `chip ${a}, ${b}`).toBe(holdingChipStops(c));
      }
  });

  it('the away card opens only with nothing over the holding: never under the sit or the seal', () => {
    expect(card({})).toBe(true);
    for (const key of KEYS) expect(card({ [key]: true }), key).toBe(false);
    // The seal over, the next answer opens it.
    expect(card({ sealing: false })).toBe(true);
  });

  it("SLEEP is not taken while a feed is with the server (its answer may open Kesh's first-feeding talk), nor twice", () => {
    expect(holdingSleeps({ sitting: false, feeding: false })).toBe(true);
    expect(holdingSleeps({ sitting: false, feeding: true })).toBe(false);
    expect(holdingSleeps({ sitting: true, feeding: false })).toBe(false);
    expect(holdingSleeps({ sitting: true, feeding: true })).toBe(false);
  });

  it('a feed holds SLEEP back until its answer, and never longer than the wait (#528)', () => {
    // No feed out: nothing holds it.
    expect(holdingFeedHoldsSleep(null, 9000, FEED_SLEEP_WAIT_MS)).toBe(false);
    // Sent at 1000: held from that frame to the last ms of the wait, then no more, however long the answer takes.
    expect(holdingFeedHoldsSleep(1000, 1000, FEED_SLEEP_WAIT_MS)).toBe(true);
    expect(holdingFeedHoldsSleep(1000, 1000 + FEED_SLEEP_WAIT_MS - 1, FEED_SLEEP_WAIT_MS)).toBe(true);
    expect(holdingFeedHoldsSleep(1000, 1000 + FEED_SLEEP_WAIT_MS, FEED_SLEEP_WAIT_MS)).toBe(false);
    expect(holdingFeedHoldsSleep(1000, 1000 + 60 * 60 * 1000, FEED_SLEEP_WAIT_MS)).toBe(false);
    // So SLEEP is dropped during the wait and taken after it, the feed still unanswered.
    const sleeps = (now: number) => holdingSleeps({ sitting: false, feeding: holdingFeedHoldsSleep(1000, now, FEED_SLEEP_WAIT_MS) });
    expect(sleeps(1500)).toBe(false);
    expect(sleeps(1000 + FEED_SLEEP_WAIT_MS)).toBe(true);
    // The shipped wait is longer than a slow answer and short enough to wait out at the panel.
    expect(FEED_SLEEP_WAIT_MS).toBeGreaterThanOrEqual(2000);
    expect(FEED_SLEEP_WAIT_MS).toBeLessThanOrEqual(10000);
  });

  it("the first feeding's answer opens Kesh's talk, but never under the sit (#528)", () => {
    const FED = '2026-12-21T02:07:00.000Z';
    expect(holdingTellsFirstFeeding({ fedBefore: null, fedAfter: FED, sitting: false })).toBe(true);
    // The answer landed after the wait ran out and SLEEP was taken: nothing opens under the sit.
    expect(holdingTellsFirstFeeding({ fedBefore: null, fedAfter: FED, sitting: true })).toBe(false);
    // A later feeding, or an answer that fed nothing, tells nothing.
    expect(holdingTellsFirstFeeding({ fedBefore: FED, fedAfter: FED, sitting: false })).toBe(false);
    expect(holdingTellsFirstFeeding({ fedBefore: null, fedAfter: null, sitting: false })).toBe(false);
  });

  it('no feed is sent while a request is out, nor while the read after an unanswered feed is out (#535)', () => {
    expect(holdingFeeds({ busy: false, rereading: false })).toBe(true);
    // The feed itself is out.
    expect(holdingFeeds({ busy: true, rereading: false })).toBe(false);
    // The client gave it up and is reading the holding again: the panel still shows the Writ unfed, so FEED pressed
    // now would feed a second time if the server applied the first.
    expect(holdingFeeds({ busy: false, rereading: true })).toBe(false);
    expect(holdingFeeds({ busy: true, rereading: true })).toBe(false);
  });

  it("a feed's \"can't reach the server\" line goes once the read shows the feed landed, and only that line (#534, #535)", () => {
    const BEFORE = '2026-12-23T02:07:00.000Z';
    const AFTER = '2026-12-25T02:07:00.000Z';
    const goes = (c: Partial<Parameters<typeof holdingFeedLineGoes>[0]>) => holdingFeedLineGoes({ emptyBefore: BEFORE, emptyAfter: AFTER, line: 1, showing: 1, ...c });
    // Applied: the Writ empties later than it did when the feed was sent.
    expect(goes({})).toBe(true);
    expect(goes({ emptyAfter: '2026-12-23T02:07:00.001Z' })).toBe(true);
    // A dark Writ relit by the feed: its old `emptyAt` was in the past, the new one is later all the same.
    expect(goes({ emptyBefore: '2026-12-01T00:00:00.000Z', emptyAfter: '2026-12-24T00:00:00.000Z' })).toBe(true);
    // Not applied: the read shows the Writ as it was. The line stays, and "Try again" is the truth.
    expect(goes({ emptyAfter: BEFORE })).toBe(false);
    // The same moment written with another offset is still no change (the instants are compared, not the text).
    expect(goes({ emptyAfter: '2026-12-23T03:07:00.000+01:00' })).toBe(false);
    expect(goes({ emptyAfter: '2026-12-22T02:07:00.000Z' })).toBe(false);
    // A later message on the panel is never taken away, nor anything on another opening of it.
    expect(goes({ showing: 2 })).toBe(false);
    expect(goes({ showing: null })).toBe(false);
    // The panel was closed when the feed failed (no line was shown), or the holding had not answered when it was sent.
    expect(goes({ line: null, showing: null })).toBe(false);
    expect(goes({ line: null })).toBe(false);
    expect(goes({ emptyBefore: null })).toBe(false);
  });

  it("the touch layer's claim: the gear by back, touch's USE where the HUD acts, the rest by what keeps its own touches (#528)", () => {
    const claims = (control: 'gear' | 'use' | null, c: Partial<HoldingCover>) => holdingTouchClaims(control, { ...NOTHING, ...c });
    for (const control of ['gear', 'use', null] as const) {
      expect(claims(control, {}), String(control)).toBe(true);
      expect(claims(control, { away: true }), `${String(control)} under the card`).toBe(false);
    }
    // Under the sit or a seal scene neither control is taken; a tap or the stick still is (the scene drops it).
    for (const key of ['sitting', 'sealing'] as const) {
      expect(claims('gear', { [key]: true })).toBe(false);
      expect(claims('use', { [key]: true })).toBe(false);
      expect(claims(null, { [key]: true })).toBe(true);
    }
    // The talk box, build mode and the Name screen keep their own touches; the controls still work over them.
    for (const key of ['talkBox', 'build', 'nameScreen'] as const) {
      expect(claims(null, { [key]: true }), key).toBe(false);
      expect(claims('gear', { [key]: true }), key).toBe(true);
      expect(claims('use', { [key]: true }), key).toBe(true);
    }
    // What the scene's claim answered before it was written out (the gear's decision for every control): the same
    // for every pair of covers, so the tidy-up changes no press.
    for (const a of KEYS)
      for (const b of KEYS) {
        const c = { ...NOTHING, [a]: true, [b]: true };
        const before = (onControl: boolean) =>
          !c.away && (onControl ? holdingHudControlActs('gear', c) : !c.talkBox && !c.build && !c.nameScreen);
        expect(holdingTouchClaims('gear', c), `gear ${a}, ${b}`).toBe(before(true));
        expect(holdingTouchClaims('use', c), `use ${a}, ${b}`).toBe(before(true));
        expect(holdingTouchClaims(null, c), `off the controls ${a}, ${b}`).toBe(before(false));
      }
  });
});

describe("the HUD covers the world's hover tips (readability.md §3, #531, #536; built in #533 and #538)", () => {
  const NOTHING: HoldingCover = {
    away: false,
    sitting: false,
    sealing: false,
    nameScreen: false,
    talkBox: false,
    writPanel: false,
    rackPanel: false,
    plotPanel: false,
    build: false,
    panel: false,
  };
  const KEYS = Object.keys(NOTHING) as (keyof HoldingCover)[];
  const frame = { x: 60, y: 34, w: 276, h: 202 };
  const r = hudRects(frame, { gin: 8, pack: 44, name: 50, letters: 40, chip: 48, toast: 120 });
  const gear = { x: r.purse.x - 22, y: r.purse.y, w: 20, h: 20 };
  /** As the scene builds the list: a panel that is not drawn is not in it. */
  const drawn = (o: { chip?: boolean; toasts?: boolean } = {}) => [
    r.writ,
    r.purse,
    ...(o.chip === false ? [] : [r.chip]),
    r.pack,
    ...(o.toasts === false ? [] : [r.toasts]),
    gear,
  ];
  const mid = (q: { x: number; y: number; w: number; h: number }) => ({ x: q.x + q.w / 2, y: q.y + q.h / 2 });
  /** The world view on the UI grid (#548): the frame the HUD's corners are of, inside a larger screen whose margin is the Hollow. */
  const VIEW = frame;
  const shows = (c: Partial<WorldTipContext>) =>
    holdingWorldTipShows({
      cover: NOTHING,
      named: true,
      device: 'keyboard',
      pointer: { x: 200, y: 120 },
      view: VIEW,
      hud: drawn(),
      ...c,
    });

  it('a point is inside a rectangle up to, not on, its right and bottom edges; an empty rectangle holds nothing', () => {
    const q = { x: 10, y: 20, w: 30, h: 8 };
    expect(pointInRects({ x: 10, y: 20 }, [q])).toBe(true);
    expect(pointInRects({ x: 39.9, y: 27.9 }, [q])).toBe(true);
    expect(pointInRects({ x: 40, y: 24 }, [q])).toBe(false);
    expect(pointInRects({ x: 20, y: 28 }, [q])).toBe(false);
    expect(pointInRects({ x: 9.9, y: 24 }, [q])).toBe(false);
    expect(pointInRects({ x: 20, y: 24 }, [])).toBe(false);
    expect(pointInRects({ x: 0, y: 0 }, [{ x: 0, y: 0, w: 0, h: 0 }])).toBe(false);
    expect(pointInRects({ x: 20, y: 24 }, [{ x: 0, y: 0, w: 5, h: 5 }, q])).toBe(true);
  });

  it('on the world, off every element, the tip may show', () => {
    expect(shows({})).toBe(true);
    expect(shows({ device: 'touch' })).toBe(true);
  });

  it('inside any drawn HUD element there is no tip: the pressable ones and the others alike', () => {
    for (const [name, q] of Object.entries({ writ: r.writ, purse: r.purse, chip: r.chip, pack: r.pack, toasts: r.toasts, gear }))
      expect(shows({ pointer: mid(q) }), name).toBe(false);
    // Just off the chip, on the plot it lies over: the tip is back.
    expect(shows({ pointer: { x: mid(r.chip).x, y: r.chip.y - 1 } })).toBe(true);
    expect(shows({ pointer: { x: r.writ.x + r.writ.w, y: mid(r.writ).y } })).toBe(true);
  });

  it('by the rectangle as drawn, under a still pointer: an element that is not up covers nothing', () => {
    const pointer = mid(r.chip);
    expect(shows({ pointer })).toBe(false);
    // The action stopped: the chip is gone, the mouse where it was.
    expect(shows({ pointer, hud: drawn({ chip: false }) })).toBe(true);
    // Started again: the chip is back under it.
    expect(shows({ pointer, hud: drawn() })).toBe(false);
    // The toast strip the same way.
    expect(shows({ pointer: mid(r.toasts), hud: drawn({ toasts: false }) })).toBe(true);
    // A panel kept in the list as an empty rectangle counts as not drawn.
    expect(shows({ pointer, hud: [...drawn({ chip: false }), { ...r.chip, w: 0, h: 0 }] })).toBe(true);
  });

  it("a finger's tip is the tapped ground's: it shows where that ground is on screen now, whatever the finger's old place", () => {
    const touch = { device: 'touch' } as const;
    // The tap's ground, where the camera has it this frame (the scene passes it; the finger's own place is not asked).
    expect(shows({ ...touch, pointer: { x: 200, y: 120 } })).toBe(true);
    // The walk scrolled the camera: the same ground, elsewhere on screen, the tip with it.
    expect(shows({ ...touch, pointer: { x: 150, y: 90 } })).toBe(true);
  });

  it('a touch that was no tap on the world leaves no tip: on an element, the stick, a drag, a tap that did something else', () => {
    const touch = { device: 'touch', pointer: null } as const;
    // The scene keeps no spot for any of them, so there is no point to ask at.
    expect(shows(touch)).toBe(false);
    // A tap on the chip stopped the action and the chip went: still nothing where the finger was.
    expect(shows({ ...touch, hud: drawn({ chip: false }) })).toBe(false);
    // The next tap, on the plot: the tip.
    expect(shows({ ...touch, pointer: mid(r.chip), hud: drawn({ chip: false }) })).toBe(true);
    // The mouse took over: it is asked where the mouse is, whatever the last touch was.
    expect(shows({ device: 'keyboard', pointer: mid(r.chip), hud: drawn({ chip: false }) })).toBe(true);
  });

  it('the view is the world view, for the mouse and a finger alike: in the margin around it there is no tip, and it comes back', () => {
    const R = VIEW.x + VIEW.w;
    const B = VIEW.y + VIEW.h;
    for (const [name, device] of [
      ['mouse', { device: 'keyboard' }],
      ['finger', { device: 'touch' }],
    ] as const) {
      // In the margin on each side of the world view, on the screen (the right and bottom edges are outside), and
      // off the screen altogether: the mouse where it is, a finger's tapped ground where the camera has scrolled it.
      for (const pointer of [
        { x: VIEW.x - 1, y: 120 },
        { x: 200, y: VIEW.y - 0.5 },
        { x: R, y: 120 },
        { x: 200, y: B },
        { x: 5, y: 5 },
        { x: R + 40, y: B + 20 },
        { x: -1, y: 120 },
        { x: 200, y: -30 },
      ])
        expect(shows({ ...device, pointer, hud: [] }), `${name} ${JSON.stringify(pointer)}`).toBe(false);
      // Just inside each corner: the tip, also where its box would reach across the edge (only the point is asked).
      expect(shows({ ...device, pointer: { x: VIEW.x, y: VIEW.y }, hud: [] }), name).toBe(true);
      expect(shows({ ...device, pointer: { x: R - 1, y: B - 1 }, hud: [] }), name).toBe(true);
      expect(shows({ ...device, pointer: { x: 200, y: VIEW.y + 3 } }), name).toBe(true);
      // Out into the margin and back in: gone, then back.
      expect(shows({ ...device, pointer: { x: 200, y: VIEW.y - 6 } }), name).toBe(false);
      expect(shows({ ...device, pointer: { x: 200, y: VIEW.y + 6 } }), name).toBe(true);
      // An empty view (no window yet) holds no point.
      expect(shows({ ...device, view: { ...VIEW, w: 0 } }), name).toBe(false);
    }
  });

  it("the view is the one drawn, as for a press: in the strip between the rounded frame and the view's edge the mouse has its tip and a finger's tip spot keeps it (#567)", () => {
    // 1600 x 1000 device px: the world at z 2 fills the canvas and the UI is at zU 3, so the view ends at 533 1/3 and
    // 333 1/3 UI px; rounded inwards (the HUD's frame) it ends at 533 and 333.
    const world = fitWorldView(1600, 1000, defaultTuning.view);
    const zU = fitUi(1600, 1000).zU;
    const rounded = viewInUi(world, zU);
    const drawnView = viewInUiExact(world, zU);
    expect([rounded.w, rounded.h, zU]).toEqual([533, 333, 3]);
    const ui = (dx: number, dy: number) => ({ x: dx / zU, y: dy / zU });
    // A centred view with a half-pixel offset (1366 x 650 at zU 2: the view starts at device px 203, 55).
    const centred = fitWorldView(1366, 650, defaultTuning.view);
    const exact = viewInUiExact(centred, 2);
    const frame = viewInUi(centred, 2);
    expect([centred.x, centred.y, frame.x, frame.y]).toEqual([203, 55, 102, 28]);
    const half = (dx: number, dy: number) => ({ x: dx / 2, y: dy / 2 });
    for (const [name, device] of [
      ['mouse', { device: 'keyboard' }],
      ['finger', { device: 'touch' }],
    ] as const) {
      const at = (pointer: { x: number; y: number }, view: WorldTipContext['view'], hud: WorldTipContext['hud'] = []) => shows({ ...device, pointer, view, hud });
      // The canvas's last device pixels, right and bottom: ground is drawn there. Against the rounded frame the tip
      // was hidden (what the scene passed before); against the view as drawn it shows.
      for (const p of [ui(1599, 500), ui(800, 999), ui(1599, 999)]) {
        expect(at(p, rounded), `${name} ${JSON.stringify(p)}`).toBe(false);
        expect(at(p, drawnView), `${name} ${JSON.stringify(p)}`).toBe(true);
      }
      // Inside the rounded frame both agree.
      for (const p of [ui(1598, 500), ui(0, 0), ui(800, 998)]) {
        expect(at(p, rounded), `${name} ${JSON.stringify(p)}`).toBe(true);
        expect(at(p, drawnView), `${name} ${JSON.stringify(p)}`).toBe(true);
      }
      // The centred view: the device pixels on its left and top edges are ground, the ones before them margin.
      expect(at(half(203, 300), frame), name).toBe(false);
      expect(at(half(203, 300), exact), name).toBe(true);
      expect(at(half(600, 55), frame), name).toBe(false);
      expect(at(half(600, 55), exact), name).toBe(true);
      expect(at(half(202, 300), exact), name).toBe(false);
      expect(at(half(600, 54), exact), name).toBe(false);
      // Its last device pixels (203 + 960 - 1, 55 + 540 - 1) are ground and the next ones margin.
      expect(at(half(1162, 594), exact), name).toBe(true);
      expect(at(half(1163, 300), exact), name).toBe(false);
      expect(at(half(600, 595), exact), name).toBe(false);
      // An element drawn over the strip still covers it.
      expect(at(ui(1599, 330), drawnView, [{ x: 520, y: 100, w: 14, h: 20 }]), name).toBe(false);
    }
  });

  it("a finger's tip hides while the tapped ground is under a drawn element, and comes back", () => {
    const touch = { device: 'touch' } as const;
    // The camera put the ground under the purse, then the chip came up over it: no tip; off them again, the tip.
    expect(shows({ ...touch, pointer: mid(r.purse) })).toBe(false);
    expect(shows({ ...touch, pointer: mid(r.chip) })).toBe(false);
    expect(shows({ ...touch, pointer: mid(r.chip), hud: drawn({ chip: false }) })).toBe(true);
  });

  it('nothing while anything is over the holding (the seal scene with the sit), before the island is named, or in pad mode', () => {
    for (const key of KEYS) expect(shows({ cover: { ...NOTHING, [key]: true } }), key).toBe(false);
    expect(shows({ named: false })).toBe(false);
    expect(shows({ device: 'gamepad' })).toBe(false);
  });
});

describe('a press on the HUD never reaches the ground (GAME DESIGN #537; built in #538)', () => {
  const frame = { x: 60, y: 34, w: 276, h: 202 };
  const r = hudRects(frame, { gin: 8, pack: 44, name: 50, letters: 40, chip: 48, toast: 120 });
  const gear = { x: r.purse.x - 22, y: r.purse.y, w: 20, h: 20 };
  const use = { x: 280, y: 150, w: 40, h: 41 };
  const drawn = (o: { chip?: boolean; toasts?: boolean } = {}) => [
    r.writ,
    r.purse,
    ...(o.chip === false ? [] : [r.chip]),
    r.pack,
    ...(o.toasts === false ? [] : [r.toasts]),
    gear,
    use,
  ];
  const mid = (q: { x: number; y: number; w: number; h: number }) => ({ x: q.x + q.w / 2, y: q.y + q.h / 2 });
  /** Build mode's side list and TURN beside the ghost, as the scene passes them. */
  const list = { x: 180, y: 38, w: 156, h: 150 };
  const turn = { x: 140, y: 100, w: 34, h: 16 };

  it('a press inside any drawn element is the HUD\'s: the ones with no zone of their own (the purse, the toast strip) with the rest', () => {
    for (const [name, q] of Object.entries({ writ: r.writ, purse: r.purse, chip: r.chip, pack: r.pack, toasts: r.toasts, gear, use }))
      expect(holdingPressOnHud(mid(q), drawn()), name).toBe(true);
    // The corners count: it is the rectangle, not the drawn chamfer.
    expect(holdingPressOnHud({ x: r.purse.x, y: r.purse.y }, drawn())).toBe(true);
  });

  it('a press on the world, off every element, reaches the ground', () => {
    expect(holdingPressOnHud({ x: 200, y: 120 }, drawn())).toBe(false);
    // One UI px off the purse and off the toast strip.
    expect(holdingPressOnHud({ x: r.purse.x - 1, y: mid(r.purse).y }, [r.purse])).toBe(false);
    expect(holdingPressOnHud({ x: mid(r.toasts).x, y: r.toasts.y - 1 }, drawn())).toBe(false);
    expect(holdingPressOnHud({ x: 200, y: 120 }, [])).toBe(false);
  });

  it('an element that is not on screen covers nothing: with the chip gone, a press where it was is on the world again', () => {
    const at = mid(r.chip);
    expect(holdingPressOnHud(at, drawn())).toBe(true);
    expect(holdingPressOnHud(at, drawn({ chip: false }))).toBe(false);
    expect(holdingPressOnHud(mid(r.toasts), drawn({ toasts: false }))).toBe(false);
    // Kept in the list as an empty rectangle, it still covers nothing.
    expect(holdingPressOnHud(at, [...drawn({ chip: false }), { ...r.chip, w: 0, h: 0 }])).toBe(false);
  });

  it("build mode's side list (header and padding too) and TURN are the HUD's while they are up, and only then", () => {
    // The list's header, a corner of its padding, the gap under its last row: all inside its rectangle.
    for (const at of [{ x: list.x + 20, y: list.y + 4 }, { x: list.x, y: list.y }, { x: list.x + 1, y: list.y + list.h - 1 }])
      expect(holdingPressOnHud(at, drawn(), [list]), JSON.stringify(at)).toBe(true);
    expect(holdingPressOnHud(mid(turn), drawn(), [list, turn])).toBe(true);
    // No ghost: TURN is not up, and the tile where it was is the ground's (a standing piece there can be selected).
    expect(holdingPressOnHud(mid(turn), drawn(), [list])).toBe(false);
    // Outside build mode the list is not there.
    expect(holdingPressOnHud({ x: list.x + 20, y: list.y + 60 }, drawn())).toBe(false);
    // Left of the list, on the plot.
    expect(holdingPressOnHud({ x: list.x - 1, y: list.y + 60 }, drawn(), [list, turn])).toBe(false);
  });

  it('the margin round the world view is the HUD too: a press where no ground is drawn never reaches the ground (#549; built in #554)', () => {
    // A 1280 x 720 window: the world view stands 60 UI px in from the left and 34 down, the dark band all round it.
    const view = frame;
    for (const at of [
      { x: 10, y: 120 }, // the left band
      { x: view.x - 1, y: 120 },
      { x: view.x + view.w, y: 120 }, // the right edge is outside, as a rectangle's is
      { x: 200, y: view.y - 1 }, // above
      { x: 200, y: view.y + view.h }, // below
      { x: 0, y: 0 }, // a corner
    ])
      expect(holdingPressOnHud(at, drawn(), [], view), JSON.stringify(at)).toBe(true);
    // With nothing drawn at all the margin is still not the ground.
    expect(holdingPressOnHud({ x: 10, y: 120 }, [], [], view)).toBe(true);
    // Inside the view, off every element: the ground, to its very first and last pixel.
    expect(holdingPressOnHud({ x: 200, y: 120 }, drawn(), [], view)).toBe(false);
    expect(holdingPressOnHud({ x: view.x, y: 130 }, [], [], view)).toBe(false);
    expect(holdingPressOnHud({ x: view.x + view.w - 1, y: view.y + view.h - 1 }, [], [], view)).toBe(false);
    // Inside the view an element still covers its own ground, and the side list with it.
    expect(holdingPressOnHud(mid(r.purse), drawn(), [], view)).toBe(true);
    expect(holdingPressOnHud(mid(list), drawn(), [list], view)).toBe(true);
    // A window no larger than the world view has no margin; nor has a caller that names no view.
    expect(holdingPressOnHud({ x: 10, y: 120 }, [], [], { x: 0, y: 0, w: 480, h: 270 })).toBe(false);
    expect(holdingPressOnHud({ x: 10, y: 120 }, [])).toBe(false);
  });

  it("the view's last strip is ground: where its edge is not on a whole UI px, a press between the rounded frame and the edge reaches the ground (#561)", () => {
    // 1600 x 1000 device px: the world at z 2 fills the canvas, the UI is at zU 3, so the canvas is 533 1/3 x 333 1/3 UI px.
    const world = fitWorldView(1600, 1000, defaultTuning.view);
    const zU = fitUi(1600, 1000).zU;
    expect([world.x, world.y, world.w * world.zW, world.h * world.zW, zU]).toEqual([0, 0, 1600, 1000, 3]);
    const rounded = viewInUi(world, zU);
    const drawnView = viewInUiExact(world, zU);
    /** A device pixel's place on the UI grid, as the UI camera gives it. */
    const ui = (dx: number, dy: number) => ({ x: dx / zU, y: dy / zU });
    // The last device pixel of the canvas, right and bottom (1600 and 1000 are one more than a multiple of 3): the
    // world is drawn there.
    for (const at of [ui(1599, 500), ui(800, 999), ui(1599, 999)]) {
      // Against the HUD's rounded frame these were margin: the strip the review found.
      expect(holdingPressOnHud(at, [], [], rounded), JSON.stringify(at)).toBe(true);
      expect(holdingPressOnHud(at, [], [], drawnView), JSON.stringify(at)).toBe(false);
    }
    // The pixels inside the rounded frame are ground by both, and its first pixel too.
    for (const at of [ui(1598, 500), ui(0, 0), ui(800, 998)]) {
      expect(holdingPressOnHud(at, [], [], rounded), JSON.stringify(at)).toBe(false);
      expect(holdingPressOnHud(at, [], [], drawnView), JSON.stringify(at)).toBe(false);
    }
    // A centred view with a half-pixel offset (1366 x 650 at zU 2: the view starts at device px 203, 55): the device
    // pixel on its left edge and the one on its top edge are ground, the ones before them margin.
    const centred = fitWorldView(1366, 650, defaultTuning.view);
    expect([centred.x, centred.y, fitUi(1366, 650).zU]).toEqual([203, 55, 2]);
    const exact = viewInUiExact(centred, 2);
    const half = (dx: number, dy: number) => ({ x: dx / 2, y: dy / 2 });
    expect(holdingPressOnHud(half(203, 300), [], [], viewInUi(centred, 2))).toBe(true);
    expect(holdingPressOnHud(half(203, 300), [], [], exact)).toBe(false);
    expect(holdingPressOnHud(half(600, 55), [], [], exact)).toBe(false);
    expect(holdingPressOnHud(half(202, 300), [], [], exact)).toBe(true);
    expect(holdingPressOnHud(half(600, 54), [], [], exact)).toBe(true);
    // Its last device pixels (203 + 960 - 1, 55 + 540 - 1) are ground and the next ones margin.
    expect(holdingPressOnHud(half(1162, 594), [], [], exact)).toBe(false);
    expect(holdingPressOnHud(half(1163, 300), [], [], exact)).toBe(true);
    expect(holdingPressOnHud(half(600, 595), [], [], exact)).toBe(true);
    // An element drawn over the strip still covers it.
    const edge = { x: 520, y: 100, w: 14, h: 20 };
    expect(holdingPressOnHud(ui(1599, 330), [edge], [], drawnView)).toBe(true);
  });

  it('an empty view makes nothing margin: a canvas with no size yet must not turn every press into the HUD\'s (#561)', () => {
    const at = { x: 200, y: 120 };
    for (const view of [
      { x: 0, y: 0, w: 0, h: 0 },
      { x: 60, y: 34, w: 0, h: 202 },
      { x: 60, y: 34, w: 276, h: 0 },
      viewInUi(fitWorldView(0, 0, defaultTuning.view), 1),
      viewInUiExact(fitWorldView(0, 0, defaultTuning.view), 1),
    ]) {
      expect(holdingPressOnHud(at, [], [], view), JSON.stringify(view)).toBe(false);
      // The elements still count, as with no view named.
      expect(holdingPressOnHud(mid(r.purse), drawn(), [], view), JSON.stringify(view)).toBe(true);
      expect(holdingPressOnHud(mid(list), drawn(), [list], view), JSON.stringify(view)).toBe(true);
    }
  });

  it('a tap in the margin walks nowhere and uses nothing, but still closes an open panel', () => {
    const view = frame;
    const onHud = holdingPressOnHud({ x: 10, y: 120 }, drawn(), [], view);
    const NOTHING: HoldingCover = {
      away: false,
      nameScreen: false,
      talkBox: false,
      writPanel: false,
      rackPanel: false,
      plotPanel: false,
      build: false,
      panel: false,
      sitting: false,
      sealing: false,
    };
    expect(holdingTouchTap({ cover: NOTHING, panel: null, onHud })).toBe('nothing');
    expect(holdingTouchTap({ cover: { ...NOTHING, panel: true }, panel: 'outside', onHud })).toBe('close');
    // A finger that lands there and anchors the stick leaves a walk under way alone, as one on the purse does
    // (the margin is the HUD: only the stick's push ends the walk, holding.md §6, #561).
    expect(holdingTouchEndsWalk('stick', onHud)).toBe(false);
    // A stick anchored on the ground inside the view ends it on landing, and a control does wherever it is.
    expect(holdingTouchEndsWalk('stick', holdingPressOnHud({ x: 100, y: 200 }, drawn(), [], view))).toBe(true);
    expect(holdingTouchEndsWalk('control', onHud)).toBe(true);
  });

  it('a finger landing ends the tap walk, except one that went down on a HUD element and only anchored the stick', () => {
    // The stick on the world, and a control (USE, the gear): as before.
    expect(holdingTouchEndsWalk('stick', false)).toBe(true);
    expect(holdingTouchEndsWalk('control', true)).toBe(true);
    expect(holdingTouchEndsWalk('control', false)).toBe(true);
    // A tap on the toast strip (the left half anchors the stick under it): the walk goes on.
    expect(holdingTouchEndsWalk('stick', true)).toBe(false);
  });

  describe('what a touch tap does, and the spot it leaves for the tip (#552)', () => {
    const NOTHING: HoldingCover = {
      away: false,
      sitting: false,
      sealing: false,
      nameScreen: false,
      talkBox: false,
      writPanel: false,
      rackPanel: false,
      plotPanel: false,
      build: false,
      panel: false,
    };
    const KEYS = Object.keys(NOTHING) as (keyof HoldingCover)[];
    const tap = (c: { cover?: Partial<HoldingCover>; panel?: 'inside' | 'outside' | null; onHud?: boolean }) =>
      holdingTouchTap({ cover: { ...NOTHING, ...c.cover }, panel: c.panel ?? null, onHud: c.onHud ?? false });
    const GROUND = { x: 640, y: 352 };
    const down = { kind: 'down', touch: true } as const;

    it('with nothing over the holding a tap reaches the ground, unless it went down on a drawn HUD element', () => {
      expect(tap({})).toBe('ground');
      expect(tap({ onHud: true })).toBe('nothing');
    });

    it('a tap outside an open panel closes it, on the HUD too; one inside is the panel\'s', () => {
      for (const key of ['panel', 'writPanel', 'rackPanel', 'plotPanel'] as const) {
        expect(tap({ cover: { [key]: true }, panel: 'outside' }), key).toBe('close');
        expect(tap({ cover: { [key]: true }, panel: 'outside', onHud: true }), key).toBe('close');
        expect(tap({ cover: { [key]: true }, panel: 'inside' }), key).toBe('nothing');
      }
    });

    it('never the ground while anything is over the holding; the away card, the talk box, build mode and the Name screen keep their touches', () => {
      for (const key of KEYS) expect(tap({ cover: { [key]: true } }), key).toBe('nothing');
      for (const key of ['away', 'talkBox', 'build', 'nameScreen'] as const)
        expect(tap({ cover: { [key]: true, panel: true }, panel: 'outside' }), key).toBe('nothing');
    });

    it('a tap on the world leaves its ground as the spot, until the next finger lands', () => {
      let spot = holdingTipSpot(null, down);
      expect(spot).toBeNull();
      spot = holdingTipSpot(spot, { kind: 'tap', does: tap({}), at: GROUND });
      expect(spot).toEqual(GROUND);
      // The mouse pressing meanwhile changes nothing of it.
      expect(holdingTipSpot(spot, { kind: 'down', touch: false })).toEqual(GROUND);
      // The next finger: gone as it lands, before anything is known of what the touch will be.
      expect(holdingTipSpot(spot, down)).toBeNull();
    });

    it('a touch on an element, the stick or a drag leaves no tip', () => {
      const tapped = holdingTipSpot(holdingTipSpot(null, down), { kind: 'tap', does: 'ground', at: GROUND });
      // On a drawn element with no zone (the purse, the toast strip): the touch layer reports a tap, and it is the HUD's.
      let spot = holdingTipSpot(tapped, down);
      spot = holdingTipSpot(spot, { kind: 'tap', does: tap({ onHud: true }), at: { x: 10, y: 10 } });
      expect(spot).toBeNull();
      // On a pressable element (the chip, the pack button, the gear), the stick's touch, a drag: a finger went down
      // and no tap follows.
      expect(holdingTipSpot(tapped, down)).toBeNull();
    });

    it('a tap that closed a panel or did nothing leaves none either', () => {
      const landed = holdingTipSpot({ ...GROUND }, down);
      for (const does of [tap({ cover: { panel: true }, panel: 'outside' }), tap({ cover: { panel: true }, panel: 'inside' }), tap({ cover: { away: true } }), tap({ cover: { talkBox: true } }), tap({ cover: { sealing: true } })])
        expect(holdingTipSpot(landed, { kind: 'tap', does, at: GROUND }), does).toBeNull();
    });
  });
});

describe("the scene's own pointerdown (holdingPointerDown, #561)", () => {
  const idle = { away: false, build: false, right: false, touchHit: false, talkBox: false, talkLine: false, overObject: false };

  it('the away card takes every press, whatever else is up', () => {
    for (const more of [{}, { build: true, right: true }, { touchHit: true }, { talkBox: true, talkLine: true }, { overObject: true }])
      expect(holdingPointerDown({ ...idle, ...more, away: true }), JSON.stringify(more)).toBe('dismiss-away');
  });

  it('in build mode the right button cancels wherever it lands: on a row or a button, on the gear, under the talk box', () => {
    for (const more of [{}, { overObject: true }, { touchHit: true }, { touchHit: true, overObject: true }, { talkBox: true, talkLine: true }])
      expect(holdingPointerDown({ ...idle, ...more, build: true, right: true }), JSON.stringify(more)).toBe('cancel');
    // It is the press no control of build mode takes, by the same rule the controls ask.
    for (const build of [false, true])
      for (const right of [false, true])
        expect(holdingPointerDown({ ...idle, build, right }) === 'cancel', `${build},${right}`).toBe(!buildZoneTakes({ build, right }));
    // Outside build mode the right button cancels nothing.
    expect(holdingPointerDown({ ...idle, right: true })).toBe('nothing');
  });

  it("a press the touch layer takes (the gear, USE) is the layer's alone", () => {
    expect(holdingPointerDown({ ...idle, touchHit: true })).toBe('nothing');
    expect(holdingPointerDown({ ...idle, touchHit: true, build: true })).toBe('nothing');
    expect(holdingPointerDown({ ...idle, touchHit: true, talkBox: true, talkLine: true })).toBe('nothing');
  });

  it('the talk box: a press on nothing advances a line; a menu row takes its own, and build mode under it gets nothing', () => {
    expect(holdingPointerDown({ ...idle, talkBox: true, talkLine: true })).toBe('talk-advance');
    expect(holdingPointerDown({ ...idle, talkBox: true, talkLine: true, overObject: true })).toBe('nothing');
    expect(holdingPointerDown({ ...idle, talkBox: true, talkLine: false })).toBe('nothing');
    expect(holdingPointerDown({ ...idle, talkBox: true, talkLine: true, build: true })).toBe('talk-advance');
    expect(holdingPointerDown({ ...idle, talkBox: true, talkLine: false, build: true })).toBe('nothing');
  });

  it("build mode: a left press on no game object is the ground press; one on a row or a button is the control's", () => {
    expect(holdingPointerDown({ ...idle, build: true })).toBe('build');
    expect(holdingPointerDown({ ...idle, build: true, overObject: true })).toBe('nothing');
  });

  it('with nothing open the handler does nothing: a tap on the world is the touch layer\'s', () => {
    expect(holdingPointerDown(idle)).toBe('nothing');
    expect(holdingPointerDown({ ...idle, overObject: true })).toBe('nothing');
  });
});

describe("where the plot's hover tip stands (ART, readability.md §3 \"Where the box stands\", #624; built in #627)", () => {
  // The line "Ground, unnamed…" is 195 UI px wide with its padding; a 960 × 540 window's view ends at UI 480.
  const W = 195;
  const RIGHT = 480;

  it("ART's cases: 6 right of the point and 16 above it, stopped 2 inside the view's right edge and the window's top", () => {
    expect(plotTipPlace({ x: 176, y: 4 }, W, RIGHT)).toEqual({ x: 182, y: 2 });
    expect(plotTipPlace({ x: 176, y: 0 }, W, RIGHT)).toEqual({ x: 182, y: 2 });
    expect(plotTipPlace({ x: 176, y: 18 }, W, RIGHT)).toEqual({ x: 182, y: 2 });
    expect(plotTipPlace({ x: 176, y: 19 }, W, RIGHT)).toEqual({ x: 182, y: 3 });
    expect(plotTipPlace({ x: 376, y: 262 }, W, RIGHT)).toEqual({ x: 283, y: 246 });
    expect(plotTipPlace({ x: 400, y: 4 }, W, RIGHT)).toEqual({ x: 283, y: 2 });
  });

  it('away from both edges the box is where it always was', () => {
    expect(plotTipPlace({ x: 100, y: 100 }, W, RIGHT)).toEqual({ x: 106, y: 84 });
    expect(plotTipPlace({ x: 100.4, y: 100.6 }, W, RIGHT)).toEqual({ x: 106, y: 85 });
  });

  it("the top stop is the window's row 0, not the view's: under a margin above the view the box still reaches into the margin", () => {
    // 1366 × 650 at UI zoom 2: the view starts 27.5 UI px down and ends at 581 (docs/screenshots/572/12-). A point on
    // its first rows: the box's top is in the margin, above the view, and is not stopped at the view's top.
    expect(plotTipPlace({ x: 300, y: 28 }, W, 581)).toEqual({ x: 306, y: 12 });
    expect(plotTipPlace({ x: 300, y: 40 }, W, 581)).toEqual({ x: 306, y: 24 });
    // A margin lower than the box's reach (10 UI px): the window's top stops it, 2 inside, 8 rows into the margin.
    expect(plotTipPlace({ x: 300, y: 10 }, W, 581)).toEqual({ x: 306, y: 2 });
  });

  it('never flips below the point and never moves left of 6 right of it but for the right stop', () => {
    for (let y = 0; y < 270; y++) {
      const at = plotTipPlace({ x: 176, y }, W, RIGHT);
      expect(at.y).toBeGreaterThanOrEqual(2);
      expect(at.y).toBeLessThanOrEqual(Math.max(2, y));
      expect(at.x).toBe(182);
    }
  });
});
