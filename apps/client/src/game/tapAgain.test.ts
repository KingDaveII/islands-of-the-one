import { describe, expect, it } from 'vitest';
import { controlsData, DRAWABLE_CHARS } from '@iot/shared';
import { glyphsFor, MENU_BUTTONS, PRESETS } from './gamepad.js';
import { KEYBOARD_ACTIONS, keyboardKeys } from './keyboard.js';
import { leaveRunView, LEAVE_CONFIRM_MS, LEAVE_RUN_AGAIN, LEAVE_RUN_LINES, TapAgain, type LeaveInput } from './tapAgain.js';

describe("the gear in a run: tap again to leave (GAME DESIGN, 2026-10-21)", () => {
  it('leaves only on a second tap within the window, then resets', () => {
    // The window is the `ui` block's (#333): Esc and Options use it too, so it is not a touch number.
    expect(LEAVE_CONFIRM_MS).toBe(controlsData.ui.leaveConfirmMs);
    expect(LEAVE_CONFIRM_MS).toBe(2000);
    expect('leaveConfirmMs' in controlsData.touch).toBe(false);
    expect(LEAVE_RUN_AGAIN).toBe('Tap again to leave the run.');
    const gear = new TapAgain(2000);
    expect(gear.armed(0)).toBe(false);
    expect(gear.tap(1000)).toBe(false);
    expect(gear.armed(2999)).toBe(true);
    expect(gear.tap(3000)).toBe(true);
    // Confirmed: the next tap arms again.
    expect(gear.armed(3001)).toBe(false);
    expect(gear.tap(3100)).toBe(false);
    // Too late: the second tap only arms it again.
    expect(gear.armed(5101)).toBe(false);
    expect(gear.tap(5200)).toBe(false);
    expect(gear.tap(5300)).toBe(true);
  });
});

describe('the room counter hides exactly while the tap-again line shows (ART on #136, David 2026-12-07)', () => {
  const shown = { note: null, roomHidden: false };
  const leaving = { note: LEAVE_RUN_AGAIN, roomHidden: true };

  it('shows the line and hides the counter from a first tap to the end of the window, then shows the counter', () => {
    const gear = new TapAgain(2000);
    expect(leaveRunView(gear, 0, true)).toEqual(shown);
    gear.tap(1000);
    expect(leaveRunView(gear, 1000, true)).toEqual(leaving);
    expect(leaveRunView(gear, 3000, true)).toEqual(leaving);
    expect(leaveRunView(gear, 3001, true)).toEqual(shown);
  });

  it('shows the counter again after a confirming second tap', () => {
    const gear = new TapAgain(2000);
    gear.tap(1000);
    expect(gear.tap(1500)).toBe(true);
    expect(leaveRunView(gear, 1500, true)).toEqual(shown);
  });

  it('keeps the line but shows the counter with a mouse or a pad (the gear beside the counter, #244)', () => {
    const gear = new TapAgain(2000);
    expect(leaveRunView(gear, 0, false)).toEqual(shown);
    gear.tap(1000);
    expect(leaveRunView(gear, 1200, false)).toEqual({ note: LEAVE_RUN_AGAIN, roomHidden: false });
    expect(leaveRunView(gear, 1300, true)).toEqual(leaving);
    expect(leaveRunView(gear, 3001, false)).toEqual(shown);
  });

  it('never lets the line and the counter disagree on touch, and shows the line on every device', () => {
    const gear = new TapAgain(2000);
    for (let now = 0; now <= 8000; now += 50) {
      if (now === 1000 || now === 2500 || now === 5000) gear.tap(now);
      for (const touch of [true, false]) {
        const v = leaveRunView(gear, now, touch);
        expect(v.note !== null, `${now} ${touch}`).toBe(gear.armed(now));
        expect(v.roomHidden, `${now} ${touch}`).toBe(touch && v.note !== null);
      }
    }
  });
});

describe('Esc and Options leave a run by the same rule as the gear (GAME DESIGN, 2026-12-10, #281 and #284)', () => {
  it('words the line for the input that armed it, every character drawable', () => {
    expect(LEAVE_RUN_LINES).toEqual({
      touch: 'Tap again to leave the run.',
      mouse: 'Click again to leave the run.',
      press: 'Press again to leave the run.',
    });
    for (const line of Object.values(LEAVE_RUN_LINES)) for (const ch of line) expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
  });

  it.each<LeaveInput>(['touch', 'mouse', 'press'])('a %s press arms, its second within the window leaves, else it lapses', (input) => {
    const rule = new TapAgain(LEAVE_CONFIRM_MS);
    expect(rule.tap(1000, input)).toBe(false);
    expect(leaveRunView(rule, 1000, false).note).toBe(LEAVE_RUN_LINES[input]);
    expect(leaveRunView(rule, 3000, false).note).toBe(LEAVE_RUN_LINES[input]);
    expect(rule.tap(3000, input)).toBe(true);
    expect(leaveRunView(rule, 3000, false).note).toBeNull();
    // Lapsed: nothing cancels it but the window; a late second press only arms again.
    expect(rule.tap(4000, input)).toBe(false);
    expect(leaveRunView(rule, 6001, false).note).toBeNull();
    expect(rule.tap(6001, input)).toBe(false);
    expect(rule.tap(6500, input)).toBe(true);
  });

  it('a press of another kind re-arms with its own line instead of confirming', () => {
    const rule = new TapAgain(2000);
    expect(rule.tap(0, 'mouse')).toBe(false);
    expect(rule.tap(500, 'press')).toBe(false);
    expect(leaveRunView(rule, 500, false).note).toBe('Press again to leave the run.');
    // The window restarts from the re-arm.
    expect(rule.armed(2500)).toBe(true);
    expect(rule.tap(900, 'touch')).toBe(false);
    expect(leaveRunView(rule, 900, true)).toEqual({ note: LEAVE_RUN_AGAIN, roomHidden: true });
    expect(rule.tap(1200, 'mouse')).toBe(false);
    expect(rule.tap(1300, 'mouse')).toBe(true);
  });

  it('the room counter hides only while the touch layer draws, whatever armed the line', () => {
    const rule = new TapAgain(2000);
    rule.tap(0, 'press');
    expect(leaveRunView(rule, 10, false)).toEqual({ note: LEAVE_RUN_LINES.press, roomHidden: false });
    expect(leaveRunView(rule, 10, true)).toEqual({ note: LEAVE_RUN_LINES.press, roomHidden: true });
  });

  it('Esc and Options are bound to nothing else, so the leave press never reaches the sim', () => {
    const esc = keyboardKeys('menu');
    expect(esc).toContain('Esc');
    for (const action of KEYBOARD_ACTIONS)
      if (action !== 'menu') for (const k of esc) expect(keyboardKeys(action), action).not.toContain(k);
    expect(MENU_BUTTONS.options).toBe(9);
    for (const preset of PRESETS)
      for (const action of Object.keys(preset.bindings) as (keyof typeof preset.bindings)[])
        expect(glyphsFor(preset, action), `${preset.id} ${action}`).not.toContain('Start');
  });
});
