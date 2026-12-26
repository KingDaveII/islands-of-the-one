import {
  defaultTuning,
  fillSlots,
  isSlotItem,
  itemDef,
  ITEMS,
  packSlots,
  PACK_SLOTS,
  SKILL_NAMES,
  slotsFor,
  type InventoryEntry,
  type InventoryResponse,
  type ItemKind,
  type PackSlot,
  type RunSlot,
  type TuningData,
  type WordDef,
  wordDef,
} from '@iot/shared';
import { displayable } from './drawable.js';

/**
 * The inventory screen's layout logic (docs/design/inventory.md), pure so it
 * is tested in node: the pack's 20 slots and the store's cells derived from
 * an inventory answer, the tab filters, the header totals, the tooltip's
 * lines, the grid navigation, which pane holds the focus and the refusal
 * line's place and timing. The scene (scenes/InventoryScene.ts) draws these
 * and sends the moves; it decides nothing about items itself.
 */

/** The tabs, in order: everything, then one kind each, then the known word tiles (M2 Task 5; tiles are not items). */
export const INVENTORY_TABS = [
  'all',
  'material',
  'sparkglass',
  'consumable',
  'lore',
  'words',
] as const;
export type InventoryTab = (typeof INVENTORY_TABS)[number];

export const TAB_LABELS: Readonly<Record<InventoryTab, string>> = {
  all: 'ALL',
  material: 'MATERIALS',
  sparkglass: 'SPARKGLASS',
  consumable: 'CONSUMABLES',
  lore: 'LORE',
  words: 'WORDS',
};

/** The kind line's first word. */
export const KIND_NAMES: Readonly<Record<ItemKind, string>> = {
  currency: 'Currency',
  sparkglass: 'Sparkglass',
  material: 'Material',
  consumable: 'Consumable',
  lore: 'Lore object',
  // Never in a pane (a weapon hangs on the rack, M2 Task 8); here so every kind has its word.
  weapon: 'Weapon',
};

/** The pack grid: 5 across, 4 down. */
export const PACK_COLS = 5;
export const PACK_ROWS = PACK_SLOTS / PACK_COLS;

/** One drawn cell: an item and the count in that cell, or empty. */
export type Cell = PackSlot | null;

/**
 * How a grid cell draws as the kit's slot (`itemSlot` in render/ui.ts; #248, UI kit gap G8): lit while it holds a
 * stack and sunken when empty, its frame in focus while it is pointed at (the pointer over it, or the keys' or the
 * pad's focus on it), holding something or not.
 */
export function cellSlot(cell: Cell, pointed: boolean): { empty: boolean; ready: boolean } {
  return { empty: cell === null, ready: pointed };
}

/** The two consumable slots under the pack (Q / F, the `item1` and `item2` bindings). */
export const CONSUMABLE_SLOTS = ['item1', 'item2'] as const;

/**
 * What each consumable slot shows: its item and how many of the pack's it
 * would take into the next run (up to the slot's cap; two slots of one item
 * share the pack), the same rule the server fills a run's slots with.
 */
export function slotViews(inventory: InventoryResponse): RunSlot[] {
  return fillSlots(
    CONSUMABLE_SLOTS.map((_, i) => inventory.slots[i] ?? null),
    inventory.pack,
  );
}

/** The consumables a slot can be given: the ones held in the pack or the store, in items.json order. */
export function slotCandidates(inventory: InventoryResponse): string[] {
  const held = new Set([...inventory.pack, ...inventory.store].map((e) => e.itemId));
  return ITEMS.filter((item) => held.has(item.id) && isSlotItem(item.id)).map((item) => item.id);
}

/** A click or tap on a slot: the next consumable held after the one it has, then empty, then the first again. */
export function cycleSlot(inventory: InventoryResponse, slot: number): string | null {
  const options = slotCandidates(inventory);
  const current = inventory.slots[slot] ?? null;
  if (current === null) return options[0] ?? null;
  const i = options.indexOf(current);
  return i < 0 ? (options[0] ?? null) : (options[i + 1] ?? null);
}

/**
 * The slot key (Q or F) on a focused or hovered item: a consumable goes in
 * that slot, or comes out of it when it is already there. Anything else:
 * no change (null).
 */
export function keyAssign(inventory: InventoryResponse, slot: number, itemId: string): { slot: number; itemId: string | null } | null {
  if (!isSlotItem(itemId)) return null;
  return { slot, itemId: inventory.slots[slot] === itemId ? null : itemId };
}

/**
 * The pad's assign button on a focused consumable: out of the slot holding
 * it, else into the first empty slot, else into the first slot.
 */
export function toggleAssign(inventory: InventoryResponse, itemId: string): { slot: number; itemId: string | null } | null {
  if (!isSlotItem(itemId)) return null;
  const slots = CONSUMABLE_SLOTS.map((_, i) => inventory.slots[i] ?? null);
  const holding = slots.indexOf(itemId);
  if (holding >= 0) return { slot: holding, itemId: null };
  const empty = slots.indexOf(null);
  return { slot: empty >= 0 ? empty : 0, itemId };
}

/** An inventory with nothing in it. */
export const EMPTY_INVENTORY: InventoryResponse = { purse: [], pack: [], store: [], baskets: {}, slots: [null, null] };

/** The kind of an item id (an id this build doesn't know counts as a material, the plainest kind). */
const kindOf = (itemId: string): ItemKind => itemDef(itemId)?.kind ?? 'material';

/** The entries a tab shows: the Words tab shows no items (its tiles come from the holding's `words`). */
export function filterTab(entries: readonly InventoryEntry[], tab: InventoryTab): InventoryEntry[] {
  if (tab === 'words') return [];
  return tab === 'all' ? [...entries] : entries.filter((e) => kindOf(e.itemId) === tab);
}

/** One row of the Words tab: a known tile with its letters, how it is said, its meaning, its slot and element, and LORE's card. */
export interface WordRow {
  wordId: string;
  letters: string;
  say: string;
  meaning: string;
  slot: WordDef['slot'];
  element: WordDef['element'];
  card: string;
}

/** The slot's and the element's words on a row ("Ground · Earth"). */
export const WORD_SLOT_NAMES: Readonly<Record<WordDef['slot'], string>> = {
  ground: 'Ground',
  virtue: 'Virtue',
};
export const WORD_ELEMENT_NAMES: Readonly<Record<WordDef['element'], string>> = {
  earth: 'Earth',
  water: 'Water',
  fire: 'Fire',
  air: 'Air',
};

/** The Words tab's rows from the holding's known words, in the server's order (as learned); an id this build doesn't know is skipped. */
export function wordRows(words: readonly string[]): WordRow[] {
  return words.flatMap((id) => {
    const def = wordDef(id);
    return def
      ? [
          {
            wordId: def.id,
            letters: def.letters,
            say: def.say,
            meaning: def.meaning,
            slot: def.slot,
            element: def.element,
            card: def.card,
          },
        ]
      : [];
  });
}

/** A row's text lines: "adamah · tilled ground" and "Ground · Earth". */
export function wordLine(row: WordRow): string {
  return displayable(`${row.say} · ${row.meaning}`);
}
export function wordKindLine(row: WordRow): string {
  return `${WORD_SLOT_NAMES[row.slot]} · ${WORD_ELEMENT_NAMES[row.element]}`;
}

/** The Words tab while no word is known (LORE 2026-10-18). */
export const NO_WORDS_LINE = "No words yet. Out here, they're given or found.";

/** The last line of a word's tooltip (LORE 2026-10-18). */
export const WORD_TOOLTIP_LINE = "A word, not an item. Once learned, it's yours for good.";

/** The tooltip over a word row: the tile's say, its slot and element, LORE's card text, and LORE's word-not-item line. */
export function wordTooltipLines(row: WordRow): TooltipLines {
  return {
    name: displayable(row.say),
    kind: wordKindLine(row),
    text: displayable(row.card),
    count: WORD_TOOLTIP_LINE,
    effect: null,
    from: null,
  };
}

/**
 * SORT (#245; GAME DESIGN, M2 screens → Inventory, UI kit gap G3): the panes
 * by kind, then name. Kinds go in the tabs' order (materials, Sparkglass,
 * consumables, lore objects), so ALL reads like the tabs left to right; a
 * kind no tab names comes after them. Names compare as the player reads them
 * (case-insensitive), ties by id, so the order never depends on the answer's.
 * Off, the panes keep the server's order (items.json's). Only the drawing
 * order: what is held and where is the server's, and a move names an item,
 * never a cell, so the order changes nothing a move does.
 */
export function sortEntries(entries: readonly InventoryEntry[]): InventoryEntry[] {
  const kindRank = (itemId: string): number => {
    const i = (INVENTORY_TABS as readonly string[]).indexOf(kindOf(itemId));
    return i < 0 ? INVENTORY_TABS.length : i;
  };
  const nameOf = (itemId: string): string => (itemDef(itemId)?.name ?? itemId).toLowerCase();
  return [...entries].sort((a, b) => {
    const byKind = kindRank(a.itemId) - kindRank(b.itemId);
    if (byKind !== 0) return byKind;
    const an = nameOf(a.itemId);
    const bn = nameOf(b.itemId);
    if (an !== bn) return an < bn ? -1 : 1;
    return a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0;
  });
}

/** A tab's entries in the order the panes draw them: sorted while SORT is on, else the server's. */
const shownEntries = (entries: readonly InventoryEntry[], tab: InventoryTab, sorted: boolean): InventoryEntry[] => {
  const shown = filterTab(entries, tab);
  return sorted ? sortEntries(shown) : shown;
};

/** The keyboard key for SORT on the inventory screen (a menu key like Enter and Tab; the pad's is `MENU_BUTTONS.sort`). */
export const SORT_KEY = 'R';

/** Where SORT's choice is remembered on this device: a view choice, like the pad preset, not a thing of value. */
export const SORT_STORAGE_KEY = 'iot.inventory.sort';

/** What SORT's memory needs of `localStorage`. */
export interface SortStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The browser's localStorage, or null where there is none (node, a blocked store). */
export function defaultSortStorage(): SortStorage | null {
  try {
    const g = globalThis as { localStorage?: SortStorage };
    return g.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Whether SORT is on, as last remembered; off without storage or a record. */
export function readSort(storage: SortStorage | null): boolean {
  try {
    return storage?.getItem(SORT_STORAGE_KEY) === 'kind-name';
  } catch {
    return false;
  }
}

/** Remember SORT's choice; without storage it lasts until the page reloads. */
export function writeSort(storage: SortStorage | null, sorted: boolean): void {
  try {
    storage?.setItem(SORT_STORAGE_KEY, sorted ? 'kind-name' : 'server');
  } catch {
    // Private mode or storage disabled: the choice just doesn't persist.
  }
}

/** The line beside the SORT button while it is on. */
export const SORTED_LINE = 'KIND, NAME';

/**
 * The pack's cells, always PACK_SLOTS of them: the pack's stacks split into
 * slots (full ones first, then the remainder, in the server's order, or by
 * kind then name while SORT is on), the tab's items only, then empty cells.
 * A tab hides the other kinds' slots but they still take their room: the
 * grid keeps the pack's true count free.
 */
export function packCells(inventory: InventoryResponse, tab: InventoryTab, sorted = false): Cell[] {
  const shown = packSlots(shownEntries(inventory.pack, tab, sorted));
  const cells: Cell[] = shown.slice(0, PACK_SLOTS);
  while (cells.length < PACK_SLOTS) cells.push(null);
  return cells;
}

/** How many of the pack's slots are taken, whatever the tab. */
export function packUsed(inventory: InventoryResponse): number {
  return inventory.pack.reduce((n, e) => n + slotsFor(e.itemId, e.quantity), 0);
}

/**
 * The store's cells: its stacks split the way the pack would hold them (a
 * cell is at most a pack slot's worth), so clicking a cell moves what fits
 * in one slot. No empty cells: the grid is as long as the store is.
 */
export function storeCells(inventory: InventoryResponse, tab: InventoryTab, sorted = false): PackSlot[] {
  return packSlots(shownEntries(inventory.store, tab, sorted));
}

/** The header: the purse's gin and the Sparkglass totals across the pack and the store. */
export interface HeaderTotals {
  gin: number;
  wildSliver: number;
  hummingGlass: number;
  deepGlass: number;
}

const total = (inventory: InventoryResponse, itemId: string): number =>
  [...inventory.pack, ...inventory.store]
    .filter((e) => e.itemId === itemId)
    .reduce((n, e) => n + e.quantity, 0);

export function headerTotals(inventory: InventoryResponse): HeaderTotals {
  return {
    gin: inventory.purse.find((e) => e.itemId === 'sealed-gin')?.quantity ?? 0,
    wildSliver: total(inventory, 'wild-sliver'),
    hummingGlass: total(inventory, 'glass-chip'),
    deepGlass: total(inventory, 'deep-glass'),
  };
}

/** The header's text. */
export function headerLine(t: HeaderTotals): string {
  return `GIN ${t.gin}   SLIVER ${t.wildSliver}   HUMMING ${t.hummingGlass}   DEEP ${t.deepGlass}`;
}

/** The icon placeholder until ART draws icons: the item's initials ("Black stone" → "BS"). */
export function initials(itemId: string): string {
  const name = itemDef(itemId)?.name ?? itemId.replaceAll('-', ' ');
  return displayable(
    name
      .split(/[\s-]+/)
      .filter((w) => w !== '')
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2),
  );
}

/** The tooltip's lines for a cell: name, the kind line, the card text, the count in this pane. */
/**
 * A tooltip's lines (GAME DESIGN, Item tooltip): the name, the kind line, the
 * card text, the count, then what it does (a consumable's number line, null
 * for the rest) and where it comes from ("From: ...", null until the item's
 * data says).
 */
export interface TooltipLines {
  name: string;
  kind: string;
  text: string;
  count: string;
  effect: string | null;
  from: string | null;
}

/** Whole seconds as they are, else one decimal ("5", "2.5"). */
const seconds = (ms: number): string => {
  const tenths = Math.round(ms / 100);
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
};

/**
 * A consumable's number line from its tuning (`consumables.<id>`), never a
 * number written here: the Ration's "Heals 30% of your health over 5 s"
 * (GAME DESIGN, The Ration). The percent rounds as the sim's permille does.
 * Null for an item that is not a consumable or has no heal in the tuning.
 */
export function effectLine(itemId: string, tuning: TuningData = defaultTuning): string | null {
  if (itemDef(itemId)?.kind !== 'consumable') return null;
  const entry: unknown = (tuning.consumables as Record<string, unknown>)[itemId];
  if (typeof entry !== 'object' || entry === null) return null;
  const { healFraction, durationMs } = entry as { healFraction?: unknown; durationMs?: unknown };
  if (typeof healFraction !== 'number' || !Number.isFinite(healFraction) || healFraction <= 0) return null;
  const percent = Math.round(healFraction * 100);
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0)
    return `Heals ${percent}% of your health`;
  return `Heals ${percent}% of your health over ${seconds(durationMs)} s`;
}

export function tooltipLines(
  itemId: string,
  inPane: number,
  pane: 'pack' | 'store',
  tuning: TuningData = defaultTuning,
): TooltipLines {
  const def = itemDef(itemId);
  const kind = def ? KIND_NAMES[def.kind] : '';
  const skill = def?.skill ? SKILL_NAMES[def.skill] : null;
  return {
    name: displayable(def?.name ?? itemId),
    kind: skill ? `${kind} · ${skill}` : kind,
    text: displayable(def?.description ?? ''),
    count: `${inPane} in ${pane}`,
    effect: effectLine(itemId, tuning),
    from: def?.from ? displayable(`From: ${def.from}`) : null,
  };
}

/** Which pane a focus is in and which cell. */
export interface Focus {
  pane: 'pack' | 'store';
  index: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * Where the pad's or the arrows' focus goes: within a grid by its columns,
 * across to the other pane past the pack's right edge or the store's left
 * one (onto the same row where there is one), never past a grid's edges
 * otherwise. The store's cell count may be 0: then focus stays in the pack.
 */
export function moveFocus(
  focus: Focus,
  dir: Direction,
  storeCols: number,
  storeCount: number,
): Focus {
  const cols = focus.pane === 'pack' ? PACK_COLS : storeCols;
  const count = focus.pane === 'pack' ? PACK_SLOTS : storeCount;
  const row = Math.floor(focus.index / cols);
  const col = focus.index % cols;
  const clamp = (pane: Focus['pane'], index: number, n: number): Focus => ({
    pane,
    index: Math.max(0, Math.min(n - 1, index)),
  });
  switch (dir) {
    case 'up':
      return row > 0 ? { ...focus, index: focus.index - cols } : focus;
    case 'down':
      return focus.index + cols < count ? { ...focus, index: focus.index + cols } : focus;
    case 'left':
      if (col > 0) return { ...focus, index: focus.index - 1 };
      if (focus.pane === 'store') return clamp('pack', row * PACK_COLS + PACK_COLS - 1, PACK_SLOTS);
      return focus;
    case 'right':
      if (col < cols - 1 && focus.index + 1 < count) return { ...focus, index: focus.index + 1 };
      if (focus.pane === 'pack' && storeCount > 0)
        return clamp('store', row * storeCols, storeCount);
      return focus;
  }
}

/** The first row the store grid shows so that `index` is visible, given the rows on screen. */
export function scrollToShow(
  scrollRow: number,
  index: number,
  cols: number,
  visibleRows: number,
): number {
  const row = Math.floor(index / cols);
  if (row < scrollRow) return row;
  if (row >= scrollRow + visibleRows) return row - visibleRows + 1;
  return scrollRow;
}

/** The most the store grid can scroll: its last page's first row, never below 0. */
export function maxScroll(count: number, cols: number, visibleRows: number): number {
  return Math.max(0, Math.ceil(count / cols) - visibleRows);
}

/**
 * Which pane's frame is lit (ART, 2026-10-17): only the pane the keys or
 * the pad act on takes ui-focus on its frame, the other keeps the plain
 * panel frame; with the mouse alone (no focus shown) neither is lit. The
 * focused cell inside the pane keeps its own frame regardless.
 */
export function litPane(focus: Focus, showFocus: boolean): Focus['pane'] | null {
  return showFocus ? focus.pane : null;
}

/**
 * A refused move's line (ART, 2026-10-17): it sits right-aligned in the
 * header row of the pane the move went to ("PACK 20/20 … Pack full."),
 * blinks twice, holds for REFUSAL_HOLD_MS, then disappears in one frame.
 * No fade: the blinks are whole steps on blinkOut()'s pattern (off, on,
 * off, on over the blink window), then solid.
 */
export const REFUSAL_BLINK_MS = 300;
export const REFUSAL_HOLD_MS = 2000;
export const REFUSAL_BLINKS = 2;
/** How long the line lives from the refusal. */
export const REFUSAL_LIFE_MS = REFUSAL_BLINK_MS + REFUSAL_HOLD_MS;

/** The pane whose header shows a refused move's line: the one the move went to. */
export function refusalPane(to: Focus['pane']): Focus['pane'] {
  return to;
}

/**
 * The row a pane's line stands on (the waiting line, a refusal, "Can't reach the server"; ART, readability.md §4
 * "The pack pane's lines stand on the ITEMS row", #560): the store's in its header, right-aligned, where the page
 * counter gives way to it; the pack's on the ITEMS row under the panes, left-aligned right of the second item slot,
 * since the pack's header has no room beside "PACK n/20" for any of them. One place each, no width test.
 */
export function refusalRow(pane: Focus['pane']): 'header' | 'items' {
  return pane === 'pack' ? 'items' : 'header';
}

/** Whether the refusal line is drawn `elapsedMs` after the refusal. */
export function refusalVisible(elapsedMs: number): boolean {
  if (elapsedMs < 0 || elapsedMs >= REFUSAL_LIFE_MS) return false;
  if (elapsedMs >= REFUSAL_BLINK_MS) return true;
  const slot = Math.floor((elapsedMs * 2 * REFUSAL_BLINKS) / REFUSAL_BLINK_MS);
  return slot % 2 === 1;
}
