import type { ControlAction, ControlPreset } from '@iot/shared';
import { glyphOf, hintFrom, MENU_BUTTONS, type Hint, type PadFamily } from '../game/gamepad.js';
import { hintItems, hintRowWidth } from './hintItems.js';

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
 * Two column groups of rows, 2× glyphs (24 px) on a 26 px pitch. The column offsets are from a group's x. The Touch
 * column stands 6 px right of a two-glyph pad cell (which ends at offset 176), so a word there never reads as part
 * of the cell (#559; it was 178).
 */
export const CONTROLS_LAYOUT = {
  groupX: [20, 250],
  rowsPerGroup: 7,
  headerY: 52,
  rowY: 64,
  rowPitch: 26,
  keysX: 88,
  padX: 124,
  touchX: 182,
  /** Whole-pixel scale of the key and pad glyphs. */
  glyphScale: 2,
} as const;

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

/** How wide the screen draws a key or pad cell (UI px): its glyphs and labels at the screen's 2×, with the row's gap. */
export function controlsCellWidth(hint: Hint): number {
  return hintRowWidth(hintItems(hint)) * CONTROLS_LAYOUT.glyphScale;
}
