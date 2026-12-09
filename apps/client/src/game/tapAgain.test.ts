import { describe, expect, it } from 'vitest';
import { leaveRunView, LEAVE_RUN_AGAIN, TapAgain } from './tapAgain.js';
import { TOUCH } from './touchLayout.js';

describe("the gear in a run: tap again to leave (GAME DESIGN, 2026-10-21)", () => {
  it('leaves only on a second tap within the window, then resets', () => {
    expect(TOUCH.leaveConfirmMs).toBe(2000);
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
