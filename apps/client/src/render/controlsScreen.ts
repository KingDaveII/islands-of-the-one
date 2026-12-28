import type { ControlAction, ControlPreset } from '@iot/shared';
import { glyphOf, hintFrom, MENU_BUTTONS, type Hint, type PadFamily } from '../game/gamepad.js';
import { GLYPH_SIZE } from './glyphCells.js';
import { HINT_ITEM_GAP, hintItems, hintRowWidth } from './hintItems.js';

/**
 * What the controls screen shows and where (ControlsScene draws it): the rows, the Touch column, each row's pad cell
 * and the table's layout. Nothing here needs Phaser, so it is tested in node (controlsScreen.test.ts). The layout is
 * ART's (docs/design/readability.md §6), in UI px on the 480×270 grid.
 */

/** Rows of the controls table, in the order drawn: action, player-facing name, note. */
export const CONTROLS_ROWS: readonly (readonly [ControlAction, string, string])[] = [
  ['light', 'LIGHT', 'three quick cuts'],
  ['heavy', 'HOOK-THRUST', 'hold to charge'],
  ['dodge', 'DODGE', 'rolls where you move'],
  ['ability1', 'HAUL', 'the hook'],
  ['ability2', 'THE CATCH', 'locked · combat only'],
  ['ability3', 'TURNING BLADE', 'locked · combat only'],
  ['item1', 'ITEM 1', 'Ration'],
  ['item2', 'ITEM 2', 'Ration'],
  ['interact', 'INTERACT', 'calm only · soon'],
  // Under INTERACT, with the other thing done on the holding (#559). The dev tuning panel's row made way for it:
  // F2 still opens the panel and its binding stays in controls.json.
  ['rotate', 'TURN PIECE', 'build mode'],
  ['chartPeek', 'CHART PEEK', 'hold · soon'],
  ['journal', 'JOURNAL', 'soon'],
  ['inventory', 'INVENTORY', 'pack and store'],
  ['menu', 'MENU', ''],
];

/**
 * Two column groups of rows, 2× glyphs (24 px) on a 26 px pitch. The column offsets are from a group's x. ART's
 * columns (#567, built in #572; readability.md §6 "The columns"): every column holds its widest entry and no cell,
 * glyph or word runs into the next. The names and notes are 72 px at the widest, a two-glyph cell 52 (HAUL's two keys,
 * a pad cell of two), `SLOT 2` 32, and a full column ends `CONTROLS_COLUMN_GAP` (6 px) before the next: more than the
 * 4 px inside a two-glyph cell, so a key never reads as part of the pad cell. The left group starts and `SLOT 2` ends
 * 8 px in from the screen's edges. (As built by #559 the groups stood at 20 and 250 with the columns at 88, 124 and
 * 182: HAUL's second key lay under its first pad glyph.)
 */
export const CONTROLS_LAYOUT = {
  groupX: [8, 246],
  rowsPerGroup: 7,
  headerY: 52,
  rowY: 64,
  rowPitch: 26,
  keysX: 78,
  padX: 136,
  touchX: 194,
  /** Whole-pixel scale of the key and pad glyphs. */
  glyphScale: 2,
  /** A key or pad binding the sheet has no cell for is written at 1× (Silkscreen 8), this far under the row's top: the Touch words' line. */
  wordY: 8,
} as const;

/** The least room between the end of a key or pad cell and the next column (UI px). */
export const CONTROLS_COLUMN_GAP = 6;

/** The divider under the rows (UI px): the y of the first row a group has no room for. */
export const CONTROLS_DIVIDER_Y: number = CONTROLS_LAYOUT.rowY + CONTROLS_LAYOUT.rowsPerGroup * CONTROLS_LAYOUT.rowPitch;

/** Where row `i` of `CONTROLS_ROWS` stands: its group's x and its top y (the glyph cells' top; the name is 2 px lower). */
export function controlsRowAt(i: number): { x: number; y: number } {
  const { groupX, rowsPerGroup, rowY, rowPitch } = CONTROLS_LAYOUT;
  return { x: groupX[Math.floor(i / rowsPerGroup)] ?? 0, y: rowY + (i % rowsPerGroup) * rowPitch };
}

/**
 * The Touch column (M2 Task 10), from GAME DESIGN's touch table: the button's
 * own glyph (the touch-glyph sheet) where it has one, else a word; nothing
 * for what touch has no control for yet. Moving is the floating left stick;
 * the buttons aim (a tap at the soft lock, a drag in its direction). TURN is
 * build mode's button beside the ghost: the sheet has no glyph for it (#559).
 */
export const TOUCH_COLUMN: Readonly<Partial<Record<ControlAction, { glyph: string } | { text: string }>>> = {
  light: { glyph: 'light' },
  heavy: { glyph: 'heavy' },
  dodge: { glyph: 'dodge' },
  ability1: { glyph: 'haul' },
  ability2: { text: 'ARC' },
  ability3: { text: 'ARC' },
  item1: { text: 'SLOT 1' },
  item2: { text: 'SLOT 2' },
  interact: { glyph: 'use' },
  rotate: { text: 'TURN' },
  inventory: { text: 'PACK' },
  menu: { glyph: 'gear' },
};

/**
 * A row's pad cell: the preset's binding in the connected pad's family, as everywhere. One row is not a binding
 * (GAME DESIGN, "Turning a piece on the controls screen", #557; #559): no preset binds `rotate`, since on the pad
 * build mode has its own fixed buttons like a menu, so its cell is `MENU_BUTTONS.tabPrev` then `tabNext` (L1 back,
 * R1 clockwise, as they sit on the pad), the same on every preset and never rebound.
 */
export function controlsPadHint(preset: ControlPreset, family: PadFamily, action: ControlAction): Hint {
  if (action === 'rotate') return { labels: [glyphOf(MENU_BUTTONS.tabPrev), glyphOf(MENU_BUTTONS.tabNext)], family };
  return hintFrom({ preset, family }, action);
}

/**
 * How wide the screen draws a key or pad cell (UI px): its glyphs at the screen's 2× with the row's gap at 2×, and a
 * binding with no glyph cell as its word at 1× (ART, #567: never at the glyphs' 2×; `HintRow`'s `labelY`).
 */
export function controlsCellWidth(hint: Hint): number {
  const s = CONTROLS_LAYOUT.glyphScale;
  let w = 0;
  hintItems(hint).forEach((item, i) => {
    if (i > 0) w += HINT_ITEM_GAP * s;
    w += 'cell' in item ? GLYPH_SIZE * s : hintRowWidth([item]);
  });
  return w;
}
