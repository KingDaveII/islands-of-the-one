import { afterEach, describe, expect, it, vi } from 'vitest';
import { controlsData } from '@iot/shared';
import { MENU_BUTTONS, padEdges, padEdgeState } from './gamepad.js';
import { START_GUARD_MS, StartGuard } from './startGuard.js';

describe("the start screen's guard on START RUN by press (GAME DESIGN, 2026-12-11; #310)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads its length from controls.json', () => {
    expect(START_GUARD_MS).toBe(controlsData.ui.startGuardMs);
    expect(Number.isInteger(START_GUARD_MS)).toBe(true);
    expect(START_GUARD_MS).toBeGreaterThan(0);
    expect(new StartGuard().guardMs).toBe(START_GUARD_MS);
  });

  it('drops a press inside the guard and takes one after it', () => {
    const guard = new StartGuard(600);
    guard.arrive(10_000);
    expect(guard.allows(10_000)).toBe(false);
    expect(guard.allows(10_300)).toBe(false);
    expect(guard.allows(10_599)).toBe(false);
    expect(guard.allows(10_600)).toBe(true);
    expect(guard.allows(60_000)).toBe(true);
  });

  it('runs again from every arrival', () => {
    const guard = new StartGuard(600);
    guard.arrive(0);
    expect(guard.allows(700)).toBe(true);
    guard.arrive(5_000);
    expect(guard.allows(5_100)).toBe(false);
    expect(guard.allows(5_600)).toBe(true);
  });

  it('guards nothing before any arrival', () => {
    expect(new StartGuard(600).allows(0)).toBe(true);
  });

  it('a press inside the guard is not queued: only a new press after it starts the run', () => {
    // The scene's rule, frame by frame, with the scene's own functions: `padEdgeState` on arrival, then a `padEdges`
    // edge on Options starts the run only when the guard allows it. The edge is spent on the frame it happens, so a
    // press dropped inside the guard starts nothing when the guard ends, even while still held.
    const options = MENU_BUTTONS.options;
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const hold = (down: boolean): void => {
      const b = buttons[options];
      if (b) b.pressed = down;
    };
    vi.stubGlobal('navigator', {
      getGamepads: () => [{ id: 'pad', connected: true, buttons, axes: [] }],
    });
    hold(true); // the Options that left the holding, still held on arrival
    const guard = new StartGuard(600);
    const pad = padEdgeState();
    guard.arrive(0);
    const frame = (now: number): boolean => padEdges(pad).includes(options) && guard.allows(now);
    expect(frame(16)).toBe(false); // held on arrival: no edge
    hold(false);
    expect(frame(100)).toBe(false);
    hold(true); // the double-tap's second press, inside the guard
    expect(frame(250)).toBe(false);
    expect(frame(600)).toBe(false); // still held when the guard ends: not queued
    expect(frame(900)).toBe(false);
    hold(false);
    expect(frame(950)).toBe(false);
    hold(true); // a press after the guard
    expect(frame(1000)).toBe(true);
  });
});
