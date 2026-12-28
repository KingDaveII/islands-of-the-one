import { measureText, silkscreenFont, tiny5Font, type ControlAction } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { turnHintGlyphs } from '../game/buildView.js';
import { glyphsFor, hintFrom, PRESETS, type PadFamily } from '../game/gamepad.js';
import { KEYBOARD, keyboardBinding } from '../game/keyboard.js';
import { UI_H, UI_W } from '../game/view.js';
import {
  CONTROLS_COLUMN_GAP,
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
    expect(controlsRowAt(rowOf('rotate'))).toEqual({ x: 246, y: 116 });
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
      expect(x, action).toBe(i < 7 ? 8 : 246);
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
    expect(controlsRowAt(rowOf('rotate')).x + CONTROLS_LAYOUT.keysX).toBe(324);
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

  it('places the pad cell at x 382 and 410 and the word TURN 6 px right of it, inside the screen', () => {
    const x = controlsRowAt(rowOf('rotate')).x;
    const pad = x + CONTROLS_LAYOUT.padX;
    for (const family of FAMILIES) {
      const w = controlsCellWidth(controlsPadHint(PRESETS[0] as (typeof PRESETS)[number], family, 'rotate'));
      // Two 24 px glyphs and the row's 4 px gap: L1 at 382, R1 at 410, ending at 434.
      expect(w).toBe(52);
      expect(pad).toBe(382);
      expect(pad + w - GLYPH).toBe(410);
      expect(x + CONTROLS_LAYOUT.touchX - (pad + w)).toBe(6);
    }
    expect(TOUCH_COLUMN.rotate).toEqual({ text: 'TURN' });
    expect(x + CONTROLS_LAYOUT.touchX).toBe(440);
    expect(x + CONTROLS_LAYOUT.touchX + measureText(silkscreenFont, 'TURN')).toBe(464);
    // The key ends before the pad cell starts.
    expect(x + CONTROLS_LAYOUT.keysX + controlsCellWidth(hintFrom('keyboard', 'rotate'))).toBeLessThanOrEqual(pad);
  });

  it('gives a touch entry only to rows the screen draws', () => {
    for (const action of Object.keys(TOUCH_COLUMN)) expect(rowOf(action as ControlAction), action).toBeGreaterThanOrEqual(0);
  });
});

describe("the controls screen's columns (ART on #567, built in #572; readability.md §6)", () => {
  const { groupX, keysX, padX, touchX } = CONTROLS_LAYOUT;
  const touchWidth = (action: ControlAction): number => {
    const touch = TOUCH_COLUMN[action];
    if (!touch) return 0;
    // A touch glyph is the 20 px cell of the touch-glyph sheet.
    return 'text' in touch ? measureText(silkscreenFont, touch.text) : 20;
  };

  it('stands where ART put it: the groups at x 8 and 246, KEYS 78, PAD 136 and TOUCH 194 from a group, the divider from 8 to 472', () => {
    expect([...groupX]).toEqual([8, 246]);
    expect([keysX, padX, touchX]).toEqual([78, 136, 194]);
    expect(CONTROLS_COLUMN_GAP).toBe(6);
    // ControlsScene draws the divider from the left group's x, as wide as the screen less that on both sides.
    expect([groupX[0], groupX[0] + (UI_W - 2 * groupX[0])]).toEqual([8, 472]);
    // The header words stand with their columns and clear each other.
    expect(keysX + measureText(silkscreenFont, 'KEYS')).toBeLessThanOrEqual(padX - CONTROLS_COLUMN_GAP);
    expect(padX + measureText(silkscreenFont, 'PAD')).toBeLessThanOrEqual(touchX - CONTROLS_COLUMN_GAP);
    expect(measureText(silkscreenFont, 'ACTION')).toBeLessThanOrEqual(keysX - CONTROLS_COLUMN_GAP);
    expect(groupX[0] + touchX + measureText(silkscreenFont, 'TOUCH')).toBeLessThanOrEqual(groupX[1] - CONTROLS_COLUMN_GAP);
  });

  it("clears HAUL's two keys of its pad cell: they end at x 138 and the cell starts at 144", () => {
    const hint = hintFrom('keyboard', 'ability1');
    expect(hintItems(hint).length).toBe(2);
    expect(controlsCellWidth(hint)).toBe(52);
    const x = controlsRowAt(rowOf('ability1')).x;
    expect(x + keysX + controlsCellWidth(hint)).toBe(138);
    expect(x + padX).toBe(144);
  });

  it('keeps every name and note 6 px before the keys', () => {
    let widest = 0;
    for (const [action, name, note] of CONTROLS_ROWS) {
      const w = Math.max(measureText(silkscreenFont, name), measureText(tiny5Font, note));
      widest = Math.max(widest, w);
      expect(w, action).toBeLessThanOrEqual(keysX - CONTROLS_COLUMN_GAP);
    }
    // ART's widest entry: TURNING BLADE, and "rolls where you move".
    expect(widest).toBe(72);
  });

  it('on every preset, in both pad families, ends each key and pad cell at least 6 px before the next column', () => {
    for (const [action] of CONTROLS_ROWS) {
      const keys = controlsCellWidth(hintFrom('keyboard', action));
      expect(keysX + keys, `${action} keys`).toBeLessThanOrEqual(padX - CONTROLS_COLUMN_GAP);
      for (const preset of PRESETS)
        for (const family of FAMILIES) {
          const pad = controlsCellWidth(controlsPadHint(preset, family, action));
          expect(padX + pad, `${preset.id} ${family} ${action} pad`).toBeLessThanOrEqual(touchX - CONTROLS_COLUMN_GAP);
        }
    }
  });

  it('keeps every touch entry of the left group 6 px before the right group, and of the right group 8 px inside the screen', () => {
    CONTROLS_ROWS.forEach(([action], i) => {
      const x = controlsRowAt(i).x;
      const end = x + touchX + touchWidth(action);
      if (x === groupX[0]) expect(end, action).toBeLessThanOrEqual(groupX[1] - CONTROLS_COLUMN_GAP);
      else expect(end, action).toBeLessThanOrEqual(UI_W - 8);
    });
    // The widest, SLOT 2 on ITEM 2, ends at x 472; SLOT 1 ends 13 px before the right group's names.
    expect(controlsRowAt(rowOf('item2')).x + touchX + measureText(silkscreenFont, 'SLOT 2')).toBe(472);
    expect(groupX[1] - (controlsRowAt(rowOf('item1')).x + touchX + measureText(silkscreenFont, 'SLOT 1'))).toBe(13);
  });
});

describe('the controls screen: a binding with no glyph cell is a word at 1× (ART on #567, built in #572)', () => {
  const { keysX, padX, touchX, wordY } = CONTROLS_LAYOUT;

  it('measures a word at 1× (Silkscreen 8), glyphs at 2×, and the gap between two items at 2×', () => {
    // No family has a cell for these labels: each is written out.
    for (const family of ['keyboard', ...FAMILIES] as const)
      for (const text of ['NOSUCHKEY', 'F13', 'TOUCHPAD?']) {
        expect(hintItems({ labels: [text], family }), `${family} ${text}`).toEqual([{ text }]);
        expect(controlsCellWidth({ labels: [text], family }), `${family} ${text}`).toBe(measureText(silkscreenFont, text));
      }
    // A glyph then a word, and two words: 24 px a glyph, the word at its 1× advance, 4 px between.
    expect(hintItems({ labels: ['R', 'NOSUCHKEY'], family: 'keyboard' })).toEqual([{ cell: 'key_r' }, { text: 'NOSUCHKEY' }]);
    expect(controlsCellWidth({ labels: ['R', 'NOSUCHKEY'], family: 'keyboard' })).toBe(24 + 4 + measureText(silkscreenFont, 'NOSUCHKEY'));
    expect(controlsCellWidth({ labels: ['F13', 'F14'], family: 'ps' })).toBe(measureText(silkscreenFont, 'F13') + 4 + measureText(silkscreenFont, 'F14'));
    expect(controlsCellWidth({ labels: [], family: 'ps' })).toBe(0);
    // Glyphs alone are as before: 24 each and 4 between.
    expect(controlsCellWidth({ labels: ['R'], family: 'keyboard' })).toBe(24);
  });

  it("writes it on the Touch words' line, 8 px under the row's top", () => {
    expect(wordY).toBe(8);
  });

  it("draws the inventory row's pad cell as one glyph per family on every preset: the Touchpad on a DualSense, View on an Xbox pad, never the word TOUCHPAD (#573's ruling, #575)", () => {
    const x = controlsRowAt(rowOf('inventory')).x;
    for (const preset of PRESETS) {
      // The binding is both buttons; the cell draws the family's.
      expect(glyphsFor(preset, 'inventory'), preset.id).toEqual(['Touchpad', 'Select']);
      const cells = { ps: 'ps_touchpad', xb: 'xb_view' } as const;
      for (const family of FAMILIES) {
        const hint = controlsPadHint(preset, family, 'inventory');
        expect(hintItems(hint), `${preset.id} ${family}`).toEqual([{ cell: cells[family] }]);
        // One 2× glyph, measured as drawn: x 382 to 406, well short of PACK at 440.
        expect(controlsCellWidth(hint), `${preset.id} ${family}`).toBe(GLYPH);
        expect([x + padX, x + padX + controlsCellWidth(hint)]).toEqual([382, 406]);
      }
      // No pad cell of an Xbox pad is a word any more, on any row.
      for (const [action] of CONTROLS_ROWS)
        for (const item of hintItems(controlsPadHint(preset, 'xb', action)))
          expect('cell' in item, `${preset.id} xb ${action}: ${JSON.stringify(item)}`).toBe(true);
    }
    // The same from labels that reach `hintItems` unfiltered (the inventory screen's footer: back, then the binding).
    expect(hintItems({ labels: ['Circle', 'Touchpad', 'Select'], family: 'xb' })).toEqual([{ cell: 'xb_b' }, { cell: 'xb_view' }]);
    expect(hintItems({ labels: ['Circle', 'Touchpad', 'Select'], family: 'ps' })).toEqual([{ cell: 'ps_circle' }, { cell: 'ps_touchpad' }]);
    expect(controlsCellWidth({ labels: ['Touchpad', 'Select'], family: 'xb' })).toBe(GLYPH);
    // The Touchpad bound alone (a rebinding) on an Xbox pad is still its word at 1×, the rule below.
    expect(hintItems({ labels: ['Touchpad'], family: 'xb' })).toEqual([{ text: 'Touchpad' }]);
  });

  it("holds ART's example of such a word: TOUCHPAD in the right group's pad column would span x 382 to 429, 11 px short of PACK at 440 (no binding draws it since #575)", () => {
    const x = controlsRowAt(rowOf('inventory')).x;
    const w = controlsCellWidth({ labels: ['TOUCHPAD'], family: 'keyboard' });
    expect(w).toBe(47);
    expect([x + padX, x + padX + w]).toEqual([382, 429]);
    expect(TOUCH_COLUMN.inventory).toEqual({ text: 'PACK' });
    expect(x + touchX).toBe(440);
    expect(x + touchX - (x + padX + w)).toBe(11);
    // At the glyphs' 2× it would be 94 wide and lie over PACK (docs/screenshots/559/08- to 10-).
    expect(x + padX + 2 * w).toBeGreaterThan(x + touchX);
  });

  it('keeps every such word on the screen inside its column, on every preset in both families (today the screen has none)', () => {
    const words: string[] = [];
    CONTROLS_ROWS.forEach(([action], i) => {
      const x = controlsRowAt(i).x;
      const cells: [string, number, number, ReturnType<typeof hintFrom>][] = [['keys', x + keysX, x + padX, hintFrom('keyboard', action)]];
      for (const preset of PRESETS)
        for (const family of FAMILIES) cells.push([`${preset.id} ${family}`, x + padX, x + touchX, controlsPadHint(preset, family, action)]);
      for (const [what, at, next, hint] of cells) {
        const items = hintItems(hint);
        if (items.every((item) => 'cell' in item)) continue;
        words.push(`${what} ${action}: ${items.map((item) => ('cell' in item ? item.cell : item.text)).join(' ')}, x ${at} to ${at + controlsCellWidth(hint)}`);
        expect(at + controlsCellWidth(hint), `${what} ${action}`).toBeLessThanOrEqual(next - CONTROLS_COLUMN_GAP);
      }
    });
    // The words the rule above was asked of. Today there are none: since #575 every binding on the screen draws as
    // glyph cells, so the loop holds nothing until a binding or the glyph sheet brings a word back. Then this list
    // changes, and the new word is written here with its span (it has passed the column rule above to get this far).
    expect(words).toEqual([]);
  });
});
