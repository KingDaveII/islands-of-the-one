import { controllerGlyphsSheet as sheet } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { familyLabels, glyphsFor, padFamily, PRESETS } from '../game/gamepad.js';
import { KEYBOARD, keyboardKeys } from '../game/keyboard.js';
import { glyphCell, GLYPH_SIZE } from './glyphCells.js';

describe('controller glyph cells', () => {
  it('every keyboard binding has a key or mouse cell', () => {
    for (const action of Object.keys(KEYBOARD) as (keyof typeof KEYBOARD)[]) {
      for (const binding of keyboardKeys(action)) {
        const cell = glyphCell(binding, 'keyboard');
        expect(cell, `${action}: ${binding}`).not.toBeNull();
        expect(sheet.cells.some((c) => c.name === cell)).toBe(true);
      }
    }
    expect(glyphCell('LMB', 'keyboard')).toBe('mouse_left');
    expect(glyphCell('MMB', 'keyboard')).toBe('mouse_middle');
    expect(glyphCell('RMB', 'keyboard')).toBe('mouse_right');
    expect(glyphCell('Space', 'keyboard')).toBe('key_space');
    expect(glyphCell('F2', 'keyboard')).toBe('key_f2');
    expect(glyphCell('F3', 'keyboard')).toBe('key_f3');
    expect(glyphCell('C', 'keyboard')).toBe('key_c');
    expect(glyphCell('I', 'keyboard')).toBe('key_i');
    expect(GLYPH_SIZE).toBe(12);
  });

  it('every preset binding has a cell in both families, with one exception: of the Touchpad and Select each family has its own alone', () => {
    for (const preset of PRESETS) {
      for (const action of Object.keys(preset.bindings)) {
        for (const g of glyphsFor(preset, action as keyof typeof KEYBOARD)) {
          // The exception (#573's ruling, #575): the Touchpad is the DualSense's alone (an Xbox pad has none) and
          // Select has a cell on the Xbox family only (View). They are bound together and a hint draws its family's.
          if (g === 'Touchpad') {
            expect(glyphCell(g, 'ps')).toBe('ps_touchpad');
            expect(glyphCell(g, 'xb')).toBeNull();
            continue;
          }
          if (g === 'Select') {
            expect(glyphCell(g, 'xb')).toBe('xb_view');
            expect(glyphCell(g, 'ps')).toBeNull();
            continue;
          }
          expect(glyphCell(g, 'ps'), `${preset.id} ${action} ${g} (ps)`).toMatch(/^(ps_|stick_)/);
          expect(glyphCell(g, 'xb'), `${preset.id} ${action} ${g} (xb)`).toMatch(/^(xb_|ps_dpad_|stick_)/);
        }
        // What a hint draws for the action is a cell on both families, the exception included: no word is written.
        for (const family of ['ps', 'xb'] as const) {
          const drawn = familyLabels(glyphsFor(preset, action as keyof typeof KEYBOARD), family);
          for (const g of drawn) expect(glyphCell(g, family), `${preset.id} ${action} ${g} (${family}, drawn)`).not.toBeNull();
        }
      }
    }
    expect(glyphCell('Select', 'xb')).toBe('xb_view');
    expect(sheet.cells.some((c) => c.name === 'xb_view')).toBe(true);
    expect(glyphCell('R2', 'ps')).toBe('ps_r2');
    expect(glyphCell('R2', 'xb')).toBe('xb_rt');
    expect(glyphCell('Cross', 'xb')).toBe('xb_a');
    expect(glyphCell('Down', 'xb')).toBe('ps_dpad_down');
    expect(glyphCell('Touchpad', 'ps')).toBe('ps_touchpad');
  });

  it('falls back to null for bindings without a cell', () => {
    // No DualSense Create cell: its family draws the Touchpad (#575).
    expect(glyphCell('Select', 'ps')).toBeNull();
    expect(glyphCell('Touchpad', 'xb')).toBeNull();
    expect(glyphCell('Shift', 'keyboard')).toBeNull();
    expect(glyphCell('F4', 'keyboard')).toBeNull();
  });

  it('picks the Xbox family from the pad id', () => {
    expect(padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)')).toBe('xb');
    expect(padFamily('xinput')).toBe('xb');
    expect(padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps');
    expect(padFamily('')).toBe('ps');
  });
});
