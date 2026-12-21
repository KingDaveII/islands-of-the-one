import { describe, expect, it } from 'vitest';
import { CursorSwap, gearHand, HAND_CURSOR, hudHand, POLL_ONCE_FRAMES, PollOnce, type GearHover, type HudHover } from './gearCursor.js';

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

describe("the hand cursor over the holding's HUD controls (ART on #524 and #527; #525)", () => {
  const BOTH = { pack: true, chip: true };
  const mouseOnPack: HudHover = { device: 'keyboard', wasTouch: false, over: 'pack', acts: BOTH };
  const mouseOnChip: HudHover = { ...mouseOnPack, over: 'chip' };

  it('is the hand for the mouse on the pack button or the chip while a press there acts', () => {
    expect(hudHand(mouseOnPack)).toBe(true);
    expect(hudHand(mouseOnChip)).toBe(true);
    expect(hudHand({ ...mouseOnPack, over: null })).toBe(false);
    expect(hudHand({ ...mouseOnPack, wasTouch: true })).toBe(false);
    expect(hudHand({ ...mouseOnPack, device: 'gamepad' })).toBe(false);
    expect(hudHand({ ...mouseOnPack, device: 'touch' })).toBe(false);
  });

  it('is the arrow over the one control whose press would be dropped, and the hand over the other (#527)', () => {
    // The Name screen: the pack button's press is dropped, the chip's still stops the action.
    const nameScreen = { pack: false, chip: true };
    expect(hudHand({ ...mouseOnPack, acts: nameScreen })).toBe(false);
    expect(hudHand({ ...mouseOnChip, acts: nameScreen })).toBe(true);
    // The away card (and the sit, the seal): neither acts.
    const neither = { pack: false, chip: false };
    expect(hudHand({ ...mouseOnPack, acts: neither })).toBe(false);
    expect(hudHand({ ...mouseOnChip, acts: neither })).toBe(false);
  });

  it("is the default arrow while the sit or the seal runs, and the hand again when it ends, under a still mouse", () => {
    const canvas = { style: { cursor: 'default' } };
    const swap = new CursorSwap(canvas, () => 'default');
    const frame = (acts: boolean): void => {
      swap.set(hudHand({ ...mouseOnPack, acts: { pack: acts, chip: acts } }));
    };
    frame(true);
    expect(canvas.style.cursor).toBe(HAND_CURSOR);
    // SLEEP pressed, or the seal began: the mouse has not moved.
    frame(false);
    frame(false);
    expect(canvas.style.cursor).toBe('default');
    // The seal over: the hand reverts.
    frame(true);
    expect(canvas.style.cursor).toBe(HAND_CURSOR);
  });

  it('the gear follows through `takes`: no hand while the scene does not take its click, the hand again after', () => {
    const mouseOnGear: GearHover = { device: 'keyboard', wasTouch: false, onGear: true, takes: true, allowed: true };
    const canvas = { style: { cursor: 'default' } };
    const swap = new CursorSwap(canvas, () => 'default');
    swap.set(gearHand(mouseOnGear));
    swap.set(gearHand({ ...mouseOnGear, takes: false }));
    expect(canvas.style.cursor).toBe('default');
    swap.set(gearHand(mouseOnGear));
    expect(canvas.style.cursor).toBe(HAND_CURSOR);
  });
});

describe('PollOnce (#528)', () => {
  const target = () => {
    const calls: string[] = [];
    return { calls, setPollAlways: () => calls.push('always'), setPollOnMove: () => calls.push('move') };
  };

  it('polls every frame for a few frames after it is asked, then on a move again', () => {
    const t = target();
    const poll = new PollOnce(t);
    // Never asked: it never touches the poll rate.
    poll.tick();
    poll.stop();
    expect(t.calls).toEqual([]);
    poll.ask();
    expect(t.calls).toEqual(['always']);
    for (let i = 0; i < POLL_ONCE_FRAMES - 1; i++) poll.tick();
    expect(t.calls).toEqual(['always']);
    poll.tick();
    expect(t.calls).toEqual(['always', 'move']);
    // Done: later frames change nothing.
    poll.tick();
    expect(t.calls).toEqual(['always', 'move']);
  });

  it('asked again while on, it only runs longer; stopped, it is off at once', () => {
    const t = target();
    const poll = new PollOnce(t);
    poll.ask();
    poll.tick();
    poll.ask();
    for (let i = 0; i < POLL_ONCE_FRAMES - 1; i++) poll.tick();
    expect(t.calls).toEqual(['always']);
    poll.stop();
    expect(t.calls).toEqual(['always', 'move']);
    poll.tick();
    expect(t.calls).toEqual(['always', 'move']);
  });
});
