import { controlsData, defaultTuning, ITEMS, PACK_SLOTS, slotsFor, type ControlAction, type InventoryResponse } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import {
  cellSlot,
  effectLine,
  cycleSlot,
  EMPTY_INVENTORY,
  filterTab,
  headerLine,
  headerTotals,
  initials,
  INVENTORY_TABS,
  keyAssign,
  litPane,
  maxScroll,
  moveFocus,
  PACK_COLS,
  PACK_ROWS,
  packCells,
  packUsed,
  REFUSAL_BLINK_MS,
  REFUSAL_HOLD_MS,
  REFUSAL_LIFE_MS,
  refusalPane,
  refusalRow,
  refusalVisible,
  readSort,
  scrollToShow,
  slotCandidates,
  slotViews,
  SORT_KEY,
  SORT_STORAGE_KEY,
  sortEntries,
  storeCells,
  TAB_LABELS,
  toggleAssign,
  tooltipLines,
  wordKindLine,
  wordLine,
  wordRows,
  wordTooltipLines,
  writeSort,
  type SortStorage,
} from './inventoryView.js';
import { buttonsFor, MENU_BUTTONS } from './gamepad.js';
import { KEYBOARD_ACTIONS, keyboardKeys } from './keyboard.js';

const inventory: InventoryResponse = {
  purse: [{ itemId: 'sealed-gin', quantity: 120 }],
  pack: [
    { itemId: 'wild-sliver', quantity: 120 },
    { itemId: 'black-stone', quantity: 50 },
    { itemId: 'pale-grain', quantity: 101 },
  ],
  store: [
    { itemId: 'glass-chip', quantity: 2 },
    { itemId: 'deep-glass', quantity: 1 },
    { itemId: 'twisted-log', quantity: 130 },
    { itemId: 'later-thing', quantity: 7 },
  ],
  baskets: { field: [{ itemId: 'pale-grain', quantity: 9 }] },
  slots: [null, null],
};

describe('the inventory screen layout', () => {
  it('has the tabs in order, the Words tab last (M2 Task 5)', () => {
    expect(INVENTORY_TABS).toEqual([
      'all',
      'material',
      'sparkglass',
      'consumable',
      'lore',
      'words',
    ]);
    expect(Object.values(TAB_LABELS)).toEqual([
      'ALL',
      'MATERIALS',
      'SPARKGLASS',
      'CONSUMABLES',
      'LORE',
      'WORDS',
    ]);
    expect(PACK_COLS * PACK_ROWS).toBe(PACK_SLOTS);
    expect([PACK_COLS, PACK_ROWS]).toEqual([5, 4]);
  });

  it('filters by kind; an unknown item counts as a material; empty kinds show empty', () => {
    expect(filterTab(inventory.store, 'all')).toEqual(inventory.store);
    expect(filterTab(inventory.store, 'sparkglass').map((e) => e.itemId)).toEqual([
      'glass-chip',
      'deep-glass',
    ]);
    expect(filterTab(inventory.store, 'material').map((e) => e.itemId)).toEqual([
      'twisted-log',
      'later-thing',
    ]);
    expect(filterTab(inventory.store, 'consumable')).toEqual([]);
    expect(filterTab(inventory.store, 'lore')).toEqual([]);
  });

  it('derives the pack slots from the answer: split stacks, then empties up to 20', () => {
    const cells = packCells(inventory, 'all');
    expect(cells).toHaveLength(PACK_SLOTS);
    expect(cells.slice(0, 7)).toEqual([
      { itemId: 'wild-sliver', quantity: 99 },
      { itemId: 'wild-sliver', quantity: 21 },
      { itemId: 'black-stone', quantity: 50 },
      { itemId: 'pale-grain', quantity: 50 },
      { itemId: 'pale-grain', quantity: 50 },
      { itemId: 'pale-grain', quantity: 1 },
      null,
    ]);
    expect(cells.filter((c) => c === null)).toHaveLength(14);
    expect(packUsed(inventory)).toBe(6);
    expect(packCells(inventory, 'sparkglass').filter((c) => c !== null)).toEqual([
      { itemId: 'wild-sliver', quantity: 99 },
      { itemId: 'wild-sliver', quantity: 21 },
    ]);
    expect(packCells(inventory, 'lore').every((c) => c === null)).toBe(true);
    expect(packCells(EMPTY_INVENTORY, 'all').every((c) => c === null)).toBe(true);
    expect(packUsed(EMPTY_INVENTORY)).toBe(0);
    // Exactly full: 19 slots of stone and one of grain.
    const full = {
      ...EMPTY_INVENTORY,
      pack: [
        { itemId: 'black-stone', quantity: 950 },
        { itemId: 'pale-grain', quantity: 1 },
      ],
    };
    expect(packCells(full, 'all').every((c) => c !== null)).toBe(true);
    expect(packUsed(full)).toBe(PACK_SLOTS);
  });

  it("splits the store into cells of a pack slot's worth, with no empties", () => {
    expect(storeCells(inventory, 'all')).toEqual([
      { itemId: 'glass-chip', quantity: 2 },
      { itemId: 'deep-glass', quantity: 1 },
      { itemId: 'twisted-log', quantity: 50 },
      { itemId: 'twisted-log', quantity: 50 },
      { itemId: 'twisted-log', quantity: 30 },
      { itemId: 'later-thing', quantity: 7 },
    ]);
    expect(storeCells(inventory, 'material')).toHaveLength(4);
    expect(storeCells(inventory, 'consumable')).toEqual([]);
  });

  it('totals the header from the purse, the pack and the store (not the baskets)', () => {
    const t = headerTotals(inventory);
    expect(t).toEqual({ gin: 120, wildSliver: 120, hummingGlass: 2, deepGlass: 1 });
    expect(headerLine(t)).toBe('GIN 120   SLIVER 120   HUMMING 2   DEEP 1');
    expect(headerTotals(EMPTY_INVENTORY)).toEqual({
      gin: 0,
      wildSliver: 0,
      hummingGlass: 0,
      deepGlass: 0,
    });
  });

  it('draws initials for icons until ART draws them', () => {
    expect(initials('black-stone')).toBe('BS');
    expect(initials('glass-chip')).toBe('HG');
    expect(initials('sealed-gin')).toBe('SG');
    expect(initials('later-thing')).toBe('LT');
  });

  it('writes the tooltip: name, the kind line with its skill, the card text, the count in the pane', () => {
    expect(tooltipLines('black-stone', 50, 'pack')).toEqual({
      name: 'Black stone',
      kind: 'Material · Mining',
      text: 'Heavy, dense and faintly warm. Good for walls, hearths and anything that has to stay put.',
      count: '50 in pack',
      effect: null,
      from: 'From: stone outcrop',
    });
    expect(tooltipLines('wild-sliver', 3, 'store')).toMatchObject({
      kind: 'Sparkglass',
      count: '3 in store',
    });
    expect(tooltipLines('glass-chip', 1, 'store').name).toBe('Humming glass');
    expect(tooltipLines('later-thing', 1, 'store')).toEqual({
      name: 'later-thing',
      kind: '',
      text: '',
      count: '1 in store',
      effect: null,
      from: null,
    });
  });

  it('moves the focus within a grid, across the panes at their edges, and never off them', () => {
    const cols = 11;
    const count = 6;
    expect(moveFocus({ pane: 'pack', index: 0 }, 'right', cols, count)).toEqual({
      pane: 'pack',
      index: 1,
    });
    expect(moveFocus({ pane: 'pack', index: 4 }, 'right', cols, count)).toEqual({
      pane: 'store',
      index: 0,
    });
    expect(moveFocus({ pane: 'pack', index: 9 }, 'right', cols, count)).toEqual({
      pane: 'store',
      index: 5,
    });
    expect(moveFocus({ pane: 'pack', index: 4 }, 'right', cols, 0)).toEqual({
      pane: 'pack',
      index: 4,
    });
    expect(moveFocus({ pane: 'pack', index: 0 }, 'left', cols, count)).toEqual({
      pane: 'pack',
      index: 0,
    });
    expect(moveFocus({ pane: 'pack', index: 0 }, 'up', cols, count)).toEqual({
      pane: 'pack',
      index: 0,
    });
    expect(moveFocus({ pane: 'pack', index: 0 }, 'down', cols, count)).toEqual({
      pane: 'pack',
      index: 5,
    });
    expect(moveFocus({ pane: 'pack', index: 17 }, 'down', cols, count)).toEqual({
      pane: 'pack',
      index: 17,
    });
    expect(moveFocus({ pane: 'store', index: 0 }, 'left', cols, count)).toEqual({
      pane: 'pack',
      index: 4,
    });
    expect(moveFocus({ pane: 'store', index: 3 }, 'left', cols, count)).toEqual({
      pane: 'store',
      index: 2,
    });
    expect(moveFocus({ pane: 'store', index: 5 }, 'right', cols, count)).toEqual({
      pane: 'store',
      index: 5,
    });
    expect(moveFocus({ pane: 'store', index: 0 }, 'down', cols, 15)).toEqual({
      pane: 'store',
      index: 11,
    });
    expect(moveFocus({ pane: 'store', index: 11 }, 'up', cols, 15)).toEqual({
      pane: 'store',
      index: 0,
    });
    expect(moveFocus({ pane: 'store', index: 11 }, 'left', cols, 15)).toEqual({
      pane: 'pack',
      index: 9,
    });
    expect(moveFocus({ pane: 'store', index: 44 }, 'left', cols, 50)).toEqual({
      pane: 'pack',
      index: 19,
    });
  });

  it('scrolls the store grid to show the focus and no further than its last page', () => {
    expect(scrollToShow(0, 5, 11, 4)).toBe(0);
    expect(scrollToShow(0, 44, 11, 4)).toBe(1);
    expect(scrollToShow(3, 0, 11, 4)).toBe(0);
    expect(scrollToShow(1, 20, 11, 4)).toBe(1);
    expect(maxScroll(6, 11, 4)).toBe(0);
    expect(maxScroll(45, 11, 4)).toBe(1);
    expect(maxScroll(200, 11, 4)).toBe(15);
  });

  it('lights the frame of the pane the keys or pad act on, and neither with the mouse alone', () => {
    expect(litPane({ pane: 'pack', index: 3 }, true)).toBe('pack');
    expect(litPane({ pane: 'store', index: 0 }, true)).toBe('store');
    expect(litPane({ pane: 'pack', index: 3 }, false)).toBeNull();
    expect(litPane({ pane: 'store', index: 0 }, false)).toBeNull();
  });

  it("shows a refused move's line for the pane it went to", () => {
    // Pack full: a move into the pack; the store's limit: a move into the store.
    expect(refusalPane('pack')).toBe('pack');
    expect(refusalPane('store')).toBe('store');
  });

  it("the store's line stands in its header, the pack's on the ITEMS row (ART, readability.md §4, #560)", () => {
    expect(refusalRow('store')).toBe('header');
    expect(refusalRow('pack')).toBe('items');
  });

  it('blinks the refusal line twice, holds it 2 s, then drops it in one frame', () => {
    expect(REFUSAL_HOLD_MS).toBe(2000);
    expect(REFUSAL_LIFE_MS).toBe(REFUSAL_BLINK_MS + REFUSAL_HOLD_MS);
    // Two blinks: off, on, off, on in four equal slots of the blink window.
    const slot = REFUSAL_BLINK_MS / 4;
    expect(refusalVisible(0)).toBe(false);
    expect(refusalVisible(slot * 0.5)).toBe(false);
    expect(refusalVisible(slot * 1.5)).toBe(true);
    expect(refusalVisible(slot * 2.5)).toBe(false);
    expect(refusalVisible(slot * 3.5)).toBe(true);
    // Then solid for the hold.
    expect(refusalVisible(REFUSAL_BLINK_MS)).toBe(true);
    expect(refusalVisible(REFUSAL_BLINK_MS + 1000)).toBe(true);
    expect(refusalVisible(REFUSAL_LIFE_MS - 1)).toBe(true);
    // Gone in one frame, never faded.
    expect(refusalVisible(REFUSAL_LIFE_MS)).toBe(false);
    expect(refusalVisible(REFUSAL_LIFE_MS + 5000)).toBe(false);
    expect(refusalVisible(-1)).toBe(false);
    // The visible steps are whole: the function answers only true or false.
    for (let t = 0; t < REFUSAL_LIFE_MS + 100; t += 7)
      expect(typeof refusalVisible(t)).toBe('boolean');
  });
});

describe('the grid cells as the kit slot (#248)', () => {
  it('is lit while it holds a stack, sunken when empty, its frame in focus only while pointed at', () => {
    const cell = { itemId: 'twisted-log', quantity: 3 };
    expect(cellSlot(cell, false)).toEqual({ empty: false, ready: false });
    expect(cellSlot(cell, true)).toEqual({ empty: false, ready: true });
    expect(cellSlot(null, false)).toEqual({ empty: true, ready: false });
    // An empty cell under the focus still shows where the focus is.
    expect(cellSlot(null, true)).toEqual({ empty: true, ready: true });
  });
});

describe('the Words tab (M2 Task 5)', () => {
  it('shows no items, and one row per known tile with its letters, say, meaning, slot and element, in the order learned', () => {
    expect(filterTab(inventory.store, 'words')).toEqual([]);
    expect(packCells(inventory, 'words').every((c) => c === null)).toBe(true);
    expect(storeCells(inventory, 'words')).toEqual([]);
    expect(wordRows([])).toEqual([]);
    expect(wordRows(['yashan', 'adamah', 'not-a-word'])).toEqual([
      {
        wordId: 'yashan',
        letters: 'ישן',
        say: 'yashan',
        meaning: 'old',
        slot: 'virtue',
        element: 'earth',
        card: '"Old." A Virtue. Things that keep their name a long time grow richer. Earth.',
      },
      {
        wordId: 'adamah',
        letters: 'אדמה',
        say: 'adamah',
        meaning: 'tilled ground',
        slot: 'ground',
        element: 'earth',
        card: '"Tilled ground." Ground that\'s ready to be worked. Earth.',
      },
    ]);
    const [adamah] = wordRows(['adamah']);
    if (!adamah) throw new Error('adamah');
    expect(wordLine(adamah)).toBe('adamah · tilled ground');
    expect(wordKindLine(adamah)).toBe('Ground · Earth');
    // The tooltip carries LORE's card, word for word.
    expect(wordTooltipLines(adamah)).toEqual({
      name: 'adamah',
      kind: 'Ground · Earth',
      text: '"Tilled ground." Ground that\'s ready to be worked. Earth.',
      count: "A word, not an item. Once learned, it's yours for good.",
      effect: null,
      from: null,
    });
  });
});

describe('the consumable slots', () => {
  const withRations = (pack: number, store: number, slots: (string | null)[]): InventoryResponse => ({
    ...EMPTY_INVENTORY,
    pack: pack > 0 ? [{ itemId: 'ration', quantity: pack }] : [],
    store: store > 0 ? [{ itemId: 'ration', quantity: store }] : [],
    slots,
  });

  it('show the count the next run takes from the pack: up to 5 a slot, two slots of one item sharing it', () => {
    expect(slotViews(withRations(1, 0, ['ration', null]))).toEqual([
      { itemId: 'ration', count: 1 },
      { itemId: null, count: 0 },
    ]);
    expect(slotViews(withRations(7, 30, ['ration', 'ration']))).toEqual([
      { itemId: 'ration', count: 5 },
      { itemId: 'ration', count: 2 },
    ]);
    expect(slotViews(withRations(0, 30, [null, 'ration']))).toEqual([
      { itemId: null, count: 0 },
      { itemId: 'ration', count: 0 },
    ]);
  });

  it('a click cycles a slot through the consumables held, then empty', () => {
    expect(slotCandidates(inventory)).toEqual([]);
    expect(cycleSlot(EMPTY_INVENTORY, 0)).toBeNull();
    expect(slotCandidates(withRations(0, 3, [null, null]))).toEqual(['ration']);
    expect(cycleSlot(withRations(2, 0, [null, null]), 0)).toBe('ration');
    expect(cycleSlot(withRations(2, 0, ['ration', null]), 0)).toBeNull();
  });

  it('Q or F puts a consumable in that slot or takes it out; the pad button toggles it; other items do nothing', () => {
    const inv = withRations(2, 0, [null, null]);
    expect(keyAssign(inv, 1, 'ration')).toEqual({ slot: 1, itemId: 'ration' });
    expect(keyAssign(withRations(2, 0, [null, 'ration']), 1, 'ration')).toEqual({ slot: 1, itemId: null });
    expect(keyAssign(inv, 0, 'black-stone')).toBeNull();
    expect(toggleAssign(inv, 'ration')).toEqual({ slot: 0, itemId: 'ration' });
    expect(toggleAssign(withRations(2, 0, [null, 'ration']), 'ration')).toEqual({ slot: 1, itemId: null });
    expect(toggleAssign(inv, 'wild-sliver')).toBeNull();
  });

  it("the Ration's tooltip names Cooking on its kind line", () => {
    expect(tooltipLines('ration', 2, 'pack')).toMatchObject({ name: 'Ration', kind: 'Consumable · Cooking', count: '2 in pack' });
  });

  it("the Ration's tooltip has its heal line from the tuning and its From line from items.json (#271)", () => {
    const { healFraction, durationMs } = defaultTuning.consumables.ration;
    const percent = Math.round(healFraction * 100);
    expect(tooltipLines('ration', 2, 'pack')).toMatchObject({
      effect: `Heals ${percent}% of your health over ${durationMs / 1000} s`,
      from: 'From: cooked from pale grain; chests',
    });
    // GAME DESIGN's shipped values read as their spec says.
    expect(effectLine('ration')).toBe('Heals 30% of your health over 5 s');
    // The numbers follow the tuning (an F2 edit), never a number in the code.
    const edited = structuredClone(defaultTuning);
    edited.consumables.ration = { ...edited.consumables.ration, healFraction: 0.45, durationMs: 2500 };
    expect(tooltipLines('ration', 1, 'store', edited).effect).toBe('Heals 45% of your health over 2.5 s');
    // Not a consumable, or no heal in the tuning: no number line.
    expect(effectLine('black-stone')).toBeNull();
    expect(effectLine('later-thing')).toBeNull();
    // Every item has its From line (#290); one the data does not know has none.
    for (const item of ITEMS) expect(tooltipLines(item.id, 1, 'pack').from, item.id).toBe(`From: ${item.from}`);
    expect(tooltipLines('later-thing', 1, 'pack').from).toBeNull();
  });
});

describe('SORT (#245): by kind, then name', () => {
  // Every pane-able M2 item, in an order that is neither items.json's nor the sorted one.
  const mixed: InventoryResponse = {
    ...EMPTY_INVENTORY,
    pack: [
      { itemId: 'ration', quantity: 3 },
      { itemId: 'wild-sliver', quantity: 4 },
      { itemId: 'twisted-log', quantity: 150 },
      { itemId: 'glass-chip', quantity: 2 },
      { itemId: 'black-stone', quantity: 5 },
      { itemId: 'pale-grain', quantity: 6 },
      { itemId: 'deep-glass', quantity: 1 },
      { itemId: 'streaked-stone', quantity: 7 },
      { itemId: 'grey-seeds', quantity: 8 },
    ],
    store: [
      { itemId: 'wild-sliver', quantity: 40 },
      { itemId: 'ration', quantity: 2 },
      { itemId: 'twisted-log', quantity: 9 },
      { itemId: 'black-stone', quantity: 3 },
    ],
  };
  const SORTED = [
    'black-stone', // materials first (the tabs' order), by name: Black stone, Grey seeds, Pale grain, Streaked stone, Twisted log
    'grey-seeds',
    'pale-grain',
    'streaked-stone',
    ...Array.from({ length: slotsFor('twisted-log', 150) }, () => 'twisted-log'), // 150 logs take more than one pack slot, side by side
    'deep-glass', // then Sparkglass: Deep glass, Humming glass (glass-chip), Wild sliver
    'glass-chip',
    'wild-sliver',
    'ration', // then consumables
  ];

  it('orders the pack by kind in the tabs\' order, then by name (not by id), splitting stacks in place', () => {
    const cells = packCells(mixed, 'all', true);
    expect(cells.slice(0, SORTED.length).map((c) => c?.itemId)).toEqual(SORTED);
    const logs = cells.filter((c) => c?.itemId === 'twisted-log');
    expect(logs.length).toBeGreaterThan(1);
    expect(logs.reduce((n, c) => n + (c?.quantity ?? 0), 0)).toBe(150);
    expect(cells.slice(SORTED.length).every((c) => c === null)).toBe(true);
    expect(cells).toHaveLength(PACK_SLOTS);
  });

  it('orders the store the same way', () => {
    expect(storeCells(mixed, 'all', true).map((c) => c.itemId)).toEqual([
      'black-stone',
      'twisted-log',
      'wild-sliver',
      'ration',
    ]);
  });

  it('off, the panes keep the server\'s order; on, the order never depends on the answer\'s', () => {
    expect(packCells(mixed, 'all').map((c) => c?.itemId).slice(0, 3)).toEqual(['ration', 'wild-sliver', 'twisted-log']);
    const reversed = { ...mixed, pack: [...mixed.pack].reverse(), store: [...mixed.store].reverse() };
    expect(packCells(reversed, 'all', true)).toEqual(packCells(mixed, 'all', true));
    expect(storeCells(reversed, 'all', true)).toEqual(storeCells(mixed, 'all', true));
  });

  it('keeps a tab\'s filter: only that kind, by name', () => {
    expect(packCells(mixed, 'sparkglass', true).filter((c) => c !== null).map((c) => c.itemId)).toEqual([
      'deep-glass',
      'glass-chip',
      'wild-sliver',
    ]);
    expect(storeCells(mixed, 'words', true)).toEqual([]);
  });

  it('puts an item this build does not know with the materials (its kind fallback), by its id, and never changes quantities', () => {
    const entries = [
      { itemId: 'wild-sliver', quantity: 1 },
      { itemId: 'later-thing', quantity: 7 },
      { itemId: 'twisted-log', quantity: 2 },
      { itemId: 'black-stone', quantity: 3 },
    ];
    expect(sortEntries(entries)).toEqual([
      { itemId: 'black-stone', quantity: 3 },
      { itemId: 'later-thing', quantity: 7 },
      { itemId: 'twisted-log', quantity: 2 },
      { itemId: 'wild-sliver', quantity: 1 },
    ]);
    expect(entries[0]?.itemId).toBe('wild-sliver');
  });

  it('is remembered on the device, off without storage or a record, and survives a broken store', () => {
    const map = new Map<string, string>();
    const storage: SortStorage = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
    };
    expect(readSort(null)).toBe(false);
    expect(readSort(storage)).toBe(false);
    writeSort(storage, true);
    expect(map.get(SORT_STORAGE_KEY)).toBe('kind-name');
    expect(readSort(storage)).toBe(true);
    writeSort(storage, false);
    expect(readSort(storage)).toBe(false);
    const broken: SortStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readSort(broken)).toBe(false);
    expect(() => {
      writeSort(broken, true);
    }).not.toThrow();
  });

  it('is R on the keyboard and R3 on the pad, clear of every other key and button the inventory screen reads', () => {
    expect(SORT_KEY).toBe('R');
    // Every keyboard binding in controls.json, sorted by whether it can fire while the inventory is open. A new
    // binding must be placed in one of these, so the check can't miss it.
    // The screen's own: Esc / I close it, Q / F put the pointed item in a slot (scenes/InventoryScene.ts).
    const own: ControlAction[] = ['menu', 'inventory', 'item1', 'item2'];
    // Window-level in main.ts (the tuning panel, the debug overlay): they fire over any scene.
    const global: ControlAction[] = ['tuning', 'debug'];
    // Bound by the scene under the inventory, which never reads them while it is open: the holding pauses under it
    // (HoldingScene.openInventory closes the build ghost, then scene.pause()) and the start screen is stopped (it
    // scene.start()s the inventory). The run never opens the inventory. So R may also be the build's `rotate`.
    const under: ControlAction[] = [
      'light',
      'heavy',
      'dodge',
      'ability1',
      'ability2',
      'ability3',
      'interact',
      'rotate',
      'chartPeek',
      'journal',
      'controls',
    ];
    expect([...own, ...global, ...under].sort()).toEqual([...KEYBOARD_ACTIONS].sort());
    // The screen's keys not in controls.json: the arrows and WASD move the focus, Enter moves the stack, Tab the tab.
    const fixed = ['Up', 'Down', 'Left', 'Right', 'W', 'A', 'S', 'D', 'Enter', 'Tab'];
    const live = [...fixed, ...[...own, ...global].flatMap((a) => keyboardKeys(a))];
    expect(live).not.toContain(SORT_KEY);
    // Any binding SORT shares is one the scene under the inventory holds, paused or stopped.
    const sharing = KEYBOARD_ACTIONS.filter((a) => keyboardKeys(a).includes(SORT_KEY));
    expect(sharing.filter((a) => !under.includes(a))).toEqual([]);
    expect(MENU_BUTTONS.sort).toBe(11);
    // Triangle (MENU_BUTTONS.controls) toggles a consumable's slot here (#204), so SORT is not Triangle.
    const others = [
      ...MENU_BUTTONS.confirm,
      MENU_BUTTONS.back,
      MENU_BUTTONS.controls,
      MENU_BUTTONS.one,
      MENU_BUTTONS.tabPrev,
      MENU_BUTTONS.tabNext,
      MENU_BUTTONS.up,
      MENU_BUTTONS.down,
      MENU_BUTTONS.left,
      MENU_BUTTONS.right,
      // Every preset's inventory binding (the Touchpad and Select, button 8: an Xbox pad's View, #575) closes the screen.
      ...controlsData.presets.flatMap((p) => buttonsFor(p, 'inventory', 'calm')),
    ];
    expect(others).not.toContain(MENU_BUTTONS.sort);
    // The binding's two buttons close the screen and are none of the buttons the screen reads for something else.
    const reads = [...Object.values(MENU_BUTTONS).flat()];
    for (const p of controlsData.presets) {
      const closes = buttonsFor(p, 'inventory', 'calm');
      expect(closes, p.id).toEqual([17, 8]);
      for (const b of closes) expect(reads, `${p.id} ${b}`).not.toContain(b);
    }
  });
});
