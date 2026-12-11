import { describe, expect, it } from 'vitest';
import { controlsData } from '@iot/shared';
import { MENU_BUTTONS } from './gamepad.js';
import { START_GUARD_MS, StartGuard } from './startGuard.js';

describe("the start screen's guard on START RUN by press (GAME DESIGN, 2026-12-11; #310)", () => {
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
    // The scene's rule, frame by frame (edges as `padEdges` makes them): a pad edge on Options starts the run only when the guard allows it. The edge
    // is spent on the frame it happens, so a press dropped inside the guard starts nothing when the guard ends, even
    // while still held.
    const options = MENU_BUTTONS.options;
    const guard = new StartGuard(600);
    const pad = { prev: [] as boolean[] };
    let down = true; // the Options that left the holding, still held on arrival
    pad.prev[options] = true;
    guard.arrive(0);
    const frame = (now: number): boolean => {
      const buttons: boolean[] = [];
      buttons[options] = down;
      const edges = buttons.flatMap((d, i) => (d && !(pad.prev[i] ?? false) ? [i] : []));
      pad.prev = buttons;
      return edges.includes(options) && guard.allows(now);
    };
    expect(frame(16)).toBe(false); // held on arrival: no edge
    down = false;
    expect(frame(100)).toBe(false);
    down = true; // the double-tap's second press, inside the guard
    expect(frame(250)).toBe(false);
    expect(frame(600)).toBe(false); // still held when the guard ends: not queued
    expect(frame(900)).toBe(false);
    down = false;
    expect(frame(950)).toBe(false);
    down = true; // a press after the guard
    expect(frame(1000)).toBe(true);
  });
});
