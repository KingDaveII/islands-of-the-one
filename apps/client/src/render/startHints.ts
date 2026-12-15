import type { ControlAction, ControlPreset } from '@iot/shared';
import type { Device } from '../game/activeDevice.js';
import { hintPanelCentre } from '../game/encounterRow.js';
import { glyphOf, glyphsFor, MENU_BUTTONS, startKeyStepHint, startPadStepHint, type PadFamily } from '../game/gamepad.js';
import { keyboardBinding } from '../game/keyboard.js';
import { glyphs, hintRowWidth, word, type HintItem } from './hintItems.js';

/**
 * The start screen's hint panel and the Kindled standing beside it on the shore (UI px; no Phaser, so the fit is
 * tested in node): what the two hint lines say for a device, how wide the panel is for them, where its left edge
 * lands, and where the Kindled stands so that its blade keeps `START_BLADE_CLEARANCE` px of floor from the panel at
 * the panel's widest (docs/design/readability.md §5, #375: the Kindled moves, a hint is never cut).
 */

/** The panel's centre when it fits (right of the Kindled), and the padding round its lines. */
export const HINT_PANEL_CX = 282;
export const HINT_PANEL_PAD = 6;

/**
 * Where the Kindled on the shore stands (the body's centre), facing east. Its blade's outline ends
 * `KINDLED_BLADE_REACH_EAST` px further right; startHints.test.ts holds this against every hint line the screen can
 * show. A wider hint fails there, and the fix is a smaller number here.
 */
export const START_KINDLED_X = 51;
/**
 * From the centre of a Kindled facing east to the first column right of its blade's outline (`drawKindled`: the hand
 * 5 px out, the blade 7 px, its tip's outline 1 px; startHints.test.ts draws it and checks).
 */
export const KINDLED_BLADE_REACH_EAST = 14;
/** ART's rule: at least this much floor between the blade and the panel's edge. */
export const START_BLADE_CLEARANCE = 4;

/** The start screen's two hint lines for the device in use: its bindings, then the menu keys. */
export function startHintLines(device: Device, picker: boolean, pad: ControlPreset, family: PadFamily): [HintItem[], HintItem[]] {
  // On touch the key and pad lines hide: every action here is a button (M2 Task 10).
  if (device === 'touch') return [[], []];
  // What Left/Right do here follows the ENCOUNTER row, as the presses do (`startPadPress`, `startKeyPress`).
  if (device === 'gamepad') {
    const padKey = (action: ControlAction): HintItem[] => glyphs(glyphsFor(pad, action), family);
    const menu = (index: number): HintItem[] => glyphs([glyphOf(index)], family);
    const step = startPadStepHint(pad, picker);
    return [
      [
        word(`${pad.name}:`),
        ...padKey('light'),
        word('light  ·  hold'),
        ...padKey('heavy'),
        word('Hook-thrust  ·'),
        ...padKey('dodge'),
        word('dodge  ·'),
        ...padKey('ability1'),
        word('Haul  ·'),
        // Left/Right: the ENCOUNTER row while it is drawn, else the run's items (#351).
        ...glyphs(step.glyphs, family),
        word(`${step.word}  ·`),
        word(pad.aim === 'left-stick' ? 'aim follows movement' : 'right stick aims'),
      ],
      [
        ...menu(MENU_BUTTONS.confirm[0]),
        word('holding  ·'),
        ...MENU_BUTTONS.confirm.slice(1).flatMap((b) => menu(b)),
        word('run  ·'),
        ...menu(MENU_BUTTONS.controls),
        word('controls  ·'),
        ...menu(MENU_BUTTONS.inventory),
        ...padKey('inventory'),
        word('inventory  ·'),
        ...menu(MENU_BUTTONS.back),
        word('log out'),
      ],
    ];
  }
  const key = (action: ControlAction): HintItem[] => glyphs([keyboardBinding(action)], 'keyboard');
  const arrows = startKeyStepHint(picker);
  return [
    [
      ...glyphs(['W', 'A', 'S', 'D'], 'keyboard'),
      word('move  ·'),
      ...glyphs(['Mouse'], 'keyboard'),
      word('aim  ·'),
      ...key('light'),
      word('light  ·  hold'),
      ...key('heavy'),
      word('Hook-thrust  ·'),
      ...key('dodge'),
      word('dodge  ·'),
      ...key('ability1'),
      word('Haul  ·'),
      ...key('item1'),
      ...key('item2'),
      word('items'),
    ],
    [
      ...glyphs(['Enter'], 'keyboard'),
      word(`holding  ·  Shift+Enter run  ·${arrows === null ? '' : `  ${arrows}  ·`}`),
      ...key('controls'),
      word('controls  ·'),
      ...key('inventory'),
      word('inventory  ·'),
      ...key('tuning'),
      word('tuning  ·'),
      ...key('debug'),
      word('debug  ·'),
      ...glyphs(['Esc'], 'keyboard'),
      word('log out'),
    ],
  ];
}

/** The panel's width for hint lines whose widest is `lineWidth`: the line and the padding each side. */
export function hintPanelWidth(lineWidth: number): number {
  return lineWidth + 2 * HINT_PANEL_PAD;
}

/** The panel's left edge for a panel `width` wide on a screen `screenW` wide, as the scene draws it. */
export function hintPanelLeft(width: number, screenW: number): number {
  return Math.round(hintPanelCentre(HINT_PANEL_CX, width, screenW) - width / 2);
}

/** The floor between the east-facing blade of a Kindled at `kindledX` and a panel whose left edge is `panelLeft`. */
export function bladeClearance(kindledX: number, panelLeft: number): number {
  return panelLeft - (kindledX + KINDLED_BLADE_REACH_EAST);
}

/** How wide `lines` make the panel; null when there are none (touch: no panel is drawn). */
export function startHintPanelWidth(lines: readonly (readonly HintItem[])[]): number | null {
  const widest = Math.max(0, ...lines.map((l) => hintRowWidth(l)));
  return widest === 0 ? null : hintPanelWidth(widest);
}
