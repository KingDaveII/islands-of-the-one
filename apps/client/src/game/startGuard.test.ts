import { afterEach, describe, expect, it, vi } from 'vitest';
import { controlsData } from '@iot/shared';
import { MENU_BUTTONS, padEdges, padEdgeState, startPadPress, type StartPadPress } from './gamepad.js';
import { GUARDED_START_PRESSES, guardStartPress, START_GUARD_MS, StartGuard } from './startGuard.js';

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

describe("the start screen's guard on LOG OUT by press (GAME DESIGN, 2026-12-12; #343)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A pad with one button to hold, read by the scene's own edge tracker. */
  const padWith = (button: number): ((down: boolean) => void) => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    vi.stubGlobal('navigator', {
      getGamepads: () => [{ id: 'pad', connected: true, buttons, axes: [] }],
    });
    return (down) => {
      const b = buttons[button];
      if (b) b.pressed = down;
    };
  };

  it('guards START RUN and LOG OUT, and nothing else', () => {
    expect([...GUARDED_START_PRESSES].sort()).toEqual(['logout', 'run']);
    const guard = new StartGuard(600);
    guard.arrive(0);
    const all: StartPadPress[] = ['holding', 'run', 'controls', 'inventory', 'logout', 'encounter-next', 'encounter-prev', null];
    for (const press of all) {
      const guarded = press === 'run' || press === 'logout';
      expect(guardStartPress(press, guard, 100)).toBe(guarded ? null : press);
      expect(guardStartPress(press, guard, 600)).toBe(press);
    }
  });

  it('Esc inside the guard does nothing, and the first Esc after it logs out', () => {
    // The scene's key handler: a keydown that is not a repeat is one `logout` press through the guard. A held Esc's
    // repeats never reach it, so a press dropped inside the guard is not taken when the guard ends.
    const guard = new StartGuard(600);
    guard.arrive(10_000);
    const esc = (now: number): StartPadPress => guardStartPress('logout', guard, now);
    expect(esc(10_000)).toBeNull();
    expect(esc(10_250)).toBeNull();
    expect(esc(10_599)).toBeNull();
    expect(esc(10_600)).toBe('logout');
  });

  it('Circle inside the guard does nothing, is not queued, and the first press after it logs out', () => {
    const hold = padWith(MENU_BUTTONS.back);
    const guard = new StartGuard(600);
    const pad = padEdgeState();
    guard.arrive(0);
    const frame = (now: number): StartPadPress => guardStartPress(startPadPress(padEdges(pad), [], false), guard, now);
    expect(frame(16)).toBeNull();
    hold(true); // the double-tap's second press, inside the guard
    expect(frame(250)).toBeNull();
    expect(frame(600)).toBeNull(); // still held when the guard ends: not queued
    expect(frame(900)).toBeNull();
    hold(false);
    expect(frame(950)).toBeNull();
    hold(true); // the first press after the guard
    expect(frame(1000)).toBe('logout');
    expect(frame(1016)).toBeNull(); // held: no repeat
  });

  it('a Circle held from the holding does not log out on its release inside the guard, nor held past it', () => {
    const hold = padWith(MENU_BUTTONS.back);
    hold(true); // the Circle that left the holding, still held on arrival
    const guard = new StartGuard(600);
    const pad = padEdgeState();
    guard.arrive(0);
    const frame = (now: number): StartPadPress => guardStartPress(startPadPress(padEdges(pad), [], false), guard, now);
    expect(frame(16)).toBeNull(); // held on arrival: no edge
    expect(frame(200)).toBeNull();
    hold(false); // let go inside the guard
    expect(frame(300)).toBeNull();
    expect(frame(700)).toBeNull(); // and nothing when the guard ends
    hold(true);
    expect(frame(800)).toBe('logout');

    // Held on arrival and all the way past the guard: still nothing until it is let go and pressed again.
    const guard2 = new StartGuard(600);
    const pad2 = padEdgeState();
    guard2.arrive(5_000);
    const frame2 = (now: number): StartPadPress => guardStartPress(startPadPress(padEdges(pad2), [], false), guard2, now);
    expect(frame2(5_016)).toBeNull();
    expect(frame2(5_700)).toBeNull();
    hold(false);
    expect(frame2(5_800)).toBeNull();
    hold(true);
    expect(frame2(5_900)).toBe('logout');
  });

  it('the unguarded presses pass inside the guard: HOLDING, Triangle, Square', () => {
    for (const [button, press] of [
      [MENU_BUTTONS.select, 'holding'],
      [MENU_BUTTONS.controls, 'controls'],
      [MENU_BUTTONS.inventory, 'inventory'],
    ] as const) {
      const hold = padWith(button);
      const guard = new StartGuard(600);
      const pad = padEdgeState();
      guard.arrive(0);
      hold(true);
      expect(guardStartPress(startPadPress(padEdges(pad), [], false), guard, 100)).toBe(press);
      vi.unstubAllGlobals();
    }
  });
});
