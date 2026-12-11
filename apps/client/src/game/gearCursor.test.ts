import { describe, expect, it } from 'vitest';
import { CursorSwap, gearHand, HAND_CURSOR, type GearHover } from './gearCursor.js';

const mouseOnGear: GearHover = { device: 'keyboard', wasTouch: false, onGear: true, takes: true, allowed: true };

describe('the hand cursor over the pointer gear (#283)', () => {
  it('is the hand for the mouse on the gear when the scene takes the click', () => {
    expect(gearHand(mouseOnGear)).toBe(true);
  });

  it('is not the hand off the gear, for a finger or a pad, when the scene keeps the click, or in a run', () => {
    expect(gearHand({ ...mouseOnGear, onGear: false })).toBe(false);
    expect(gearHand({ ...mouseOnGear, wasTouch: true })).toBe(false);
    expect(gearHand({ ...mouseOnGear, device: 'touch' })).toBe(false);
    expect(gearHand({ ...mouseOnGear, device: 'gamepad' })).toBe(false);
    // The holding's away card keeps its clicks: the gear does nothing there, so no hand.
    expect(gearHand({ ...mouseOnGear, takes: false })).toBe(false);
    // A run hides the OS cursor (the reticle is the cursor).
    expect(gearHand({ ...mouseOnGear, allowed: false })).toBe(false);
  });
});

describe('CursorSwap', () => {
  it('sets the hand on, and the default back once on leaving', () => {
    const canvas = { style: { cursor: 'default' } };
    let rest = 'default';
    const swap = new CursorSwap(canvas, () => rest);
    swap.set(true);
    expect(canvas.style.cursor).toBe(HAND_CURSOR);
    expect(swap.hand).toBe(true);
    swap.set(false);
    expect(canvas.style.cursor).toBe('default');
    expect(swap.hand).toBe(false);
    // The default follows the scene's (a pad hides it).
    rest = 'none';
    swap.set(true);
    swap.set(false);
    expect(canvas.style.cursor).toBe('none');
  });

  it('never writes while off, so another hand object (the pack button) keeps its cursor', () => {
    const canvas = { style: { cursor: HAND_CURSOR } };
    const swap = new CursorSwap(canvas, () => 'default');
    swap.set(false);
    swap.set(false);
    expect(canvas.style.cursor).toBe(HAND_CURSOR);
  });

  it('puts the hand back while on if something else reset the cursor', () => {
    const canvas = { style: { cursor: 'default' } };
    const swap = new CursorSwap(canvas, () => 'default');
    swap.set(true);
    canvas.style.cursor = 'default';
    swap.set(true);
    expect(canvas.style.cursor).toBe(HAND_CURSOR);
  });
});
