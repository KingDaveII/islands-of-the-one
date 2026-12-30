import { measureText, silkscreenFont, tiny5Font, type ControlAction } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { turnHintGlyphs } from '../game/buildView.js';
import { hintFrom, PRESETS, type PadFamily } from '../game/gamepad.js';
import { KEYBOARD, keyboardBinding } from '../game/keyboard.js';
import { UI_H, UI_W } from '../game/view.js';
import {
  CONTROLS_DIVIDER_Y,
  CONTROLS_LAYOUT,
  CONTROLS_ROWS,
  controlsCellWidth,
  controlsPadHint,
  controlsRowAt,
  TOUCH_COLUMN,
} from './controlsScreen.js';
import { hintItems } from './hintItems.js';

const FAMILIES: PadFamily[] = ['ps', 'xb'];
const GLYPH = 24;
/** The footer's top (ControlsScene places it at UI_H - 16). */
const FOOTER_Y = UI_H - 16;
const rowOf = (action: ControlAction): number => CONTROLS_ROWS.findIndex(([a]) => a === action);

describe('the controls screen: TURN PIECE, the row for rotate (#559; readability.md §6)', () => {
  it('has fourteen rows, each action once and each a binding of controls.json: TUNING made way, F2 stays bound', () => {
    expect(CONTROLS_ROWS.length).toBe(14);
    const actions = CONTROLS_ROWS.map(([a]) => a);
    expect(new Set(actions).size).toBe(14);
    for (const a of actions) expect(Object.keys(KEYBOARD), a).toContain(a);
    expect(actions).not.toContain('tuning');
    expect(keyboardBinding('tuning')).toBe('F2');
  });

  it('stands under INTERACT in the right group, at row y 116, with MENU last', () => {
    expect(CONTROLS_ROWS.slice(7).map(([, name]) => name)).toEqual(['ITEM 2', 'INTERACT', 'TURN PIECE', 'CHART PEEK', 'JOURNAL', 'INVENTORY', 'MENU']);
    expect(CONTROLS_ROWS.slice(0, 7).map(([a]) => a)).toEqual(['light', 'heavy', 'dodge', 'ability1', 'ability2', 'ability3', 'item1']);
    expect(CONTROLS_ROWS[rowOf('rotate')]).toEqual(['rotate', 'TURN PIECE', 'build mode']);
    expect(controlsRowAt(rowOf('rotate'))).toEqual({ x: 250, y: 116 });
    // ART's widths for the two new strings.
    expect(measureText(silkscreenFont, 'TURN PIECE')).toBe(53);
    expect(measureText(tiny5Font, 'build mode')).toBe(36);
  });

  it('keeps two groups of seven on the 26 px pitch, every row clear of the divider and the footer', () => {
    expect(CONTROLS_LAYOUT.rowsPerGroup * CONTROLS_LAYOUT.groupX.length).toBe(CONTROLS_ROWS.length);
    expect(CONTROLS_DIVIDER_Y).toBe(246);
    expect(FOOTER_Y).toBe(254);
    CONTROLS_ROWS.forEach(([action], i) => {
      const { x, y } = controlsRowAt(i);
      expect(x, action).toBe(i < 7 ? 20 : 250);
      expect(y, action).toBe(64 + (i % 7) * 26);
      // A row is its 24 px glyphs: 2 px above the divider at the lowest.
      expect(y + GLYPH, action).toBeLessThanOrEqual(CONTROLS_DIVIDER_Y - 2);
    });
    expect(controlsRowAt(rowOf('menu')).y + GLYPH).toBe(244);
  });

  it('shows the rotate binding under KEYS, from the data like every key', () => {
    const hint = hintFrom('keyboard', 'rotate');
    expect(hint.labels).toEqual([keyboardBinding('rotate')]);
    expect(hintItems(hint)).toEqual([{ cell: 'key_r' }]);
    expect(controlsRowAt(rowOf('rotate')).x + CONTROLS_LAYOUT.keysX).toBe(338);
  });

  it('draws L1 then R1 under PAD on every preset, in the pad family, though no preset binds rotate', () => {
    for (const preset of PRESETS) {
      // Not a binding: the preset has none, and the row does not read it.
      expect(hintFrom({ preset, family: 'ps' }, 'rotate').labels, preset.id).toEqual([]);
      expect(hintItems(controlsPadHint(preset, 'ps', 'rotate')), preset.id).toEqual([{ cell: 'ps_l1' }, { cell: 'ps_r1' }]);
      expect(hintItems(controlsPadHint(preset, 'xb', 'rotate')), preset.id).toEqual([{ cell: 'xb_lb' }, { cell: 'xb_rb' }]);
    }
    // The same two buttons, in the same order, as build mode's own turn hint.
    expect(controlsPadHint(PRESETS[0] as (typeof PRESETS)[number], 'ps', 'rotate').labels).toEqual(
      turnHintGlyphs({ ghost: true, device: 'gamepad' })?.labels,
    );
  });

  it('leaves every other row to the preset', () => {
    for (const preset of PRESETS)
      for (const family of FAMILIES)
        for (const [action] of CONTROLS_ROWS)
          if (action !== 'rotate')
            expect(controlsPadHint(preset, family, action), `${preset.id} ${family} ${action}`).toEqual(hintFrom({ preset, family }, action));
  });

  it('places the pad cell at x 374 and 402 and the word TURN 6 px right of it, inside the screen', () => {
    const x = controlsRowAt(rowOf('rotate')).x;
    const pad = x + CONTROLS_LAYOUT.padX;
    for (const family of FAMILIES) {
      const w = controlsCellWidth(controlsPadHint(PRESETS[0] as (typeof PRESETS)[number], family, 'rotate'));
      // Two 24 px glyphs and the row's 4 px gap: L1 at 374, R1 at 402, ending at 426.
      expect(w).toBe(52);
      expect(pad).toBe(374);
      expect(pad + w - GLYPH).toBe(402);
      expect(x + CONTROLS_LAYOUT.touchX - (pad + w)).toBe(6);
    }
    expect(TOUCH_COLUMN.rotate).toEqual({ text: 'TURN' });
    expect(x + CONTROLS_LAYOUT.touchX).toBe(432);
    expect(x + CONTROLS_LAYOUT.touchX + measureText(silkscreenFont, 'TURN')).toBe(456);
    // The key ends before the pad cell starts.
    expect(x + CONTROLS_LAYOUT.keysX + controlsCellWidth(hintFrom('keyboard', 'rotate'))).toBeLessThanOrEqual(pad);
  });

  it('keeps every two-glyph pad cell 6 px from the Touch column, and every touch word on the screen', () => {
    expect(CONTROLS_LAYOUT.touchX).toBe(182);
    for (const preset of PRESETS)
      for (const family of FAMILIES)
        for (const [action] of CONTROLS_ROWS) {
          const hint = controlsPadHint(preset, family, action);
          // Cells of glyphs only: a binding the sheet has no cell for (the Touchpad on an Xbox pad) is a word.
          if (hint.labels.length > 2 || hintItems(hint).some((item) => !('cell' in item))) continue;
          expect(CONTROLS_LAYOUT.padX + controlsCellWidth(hint), `${preset.id} ${family} ${action}`).toBeLessThanOrEqual(CONTROLS_LAYOUT.touchX - 6);
        }
    CONTROLS_ROWS.forEach(([action], i) => {
      const touch = TOUCH_COLUMN[action];
      if (!touch || !('text' in touch)) return;
      const end = controlsRowAt(i).x + CONTROLS_LAYOUT.touchX + measureText(silkscreenFont, touch.text);
      expect(end, action).toBeLessThanOrEqual(UI_W - 16);
    });
    // The widest, SLOT 2 on ITEM 2, ends at x 464.
    expect(controlsRowAt(rowOf('item2')).x + CONTROLS_LAYOUT.touchX + measureText(silkscreenFont, 'SLOT 2')).toBe(464);
  });

  it('gives a touch entry only to rows the screen draws', () => {
    for (const action of Object.keys(TOUCH_COLUMN)) expect(rowOf(action as ControlAction), action).toBeGreaterThanOrEqual(0);
  });
});
