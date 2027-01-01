import { describe, expect, it } from 'vitest';
import { AWAY_STICK_PUSH, AWAY_STICK_REST, awayKeyCloses, awayStickOpened, awayStickStep, type AwayStick } from './awayClose.js';
import { MENU_STICK_PUSH, STICK_DEADZONE } from './stick.js';

/** The left stick read frame after frame under one open card: whether each reading closes it. */
function frames(readings: readonly [number, number][]): boolean[] {
  let stick: AwayStick = awayStickOpened();
  return readings.map(([x, y]) => {
    const step = awayStickStep(stick, x, y);
    stick = step.stick;
    return step.closes;
  });
}

describe('the away card and the left stick (GAME DESIGN on #616 and #623; #617, #625)', () => {
  it('pushed as the card opens and held there: the card stays', () => {
    expect(frames([[0.9, 0], [0.9, 0], [1, 0], [0.9, 0.1]])).toEqual([false, false, false, false]);
  });

  it('pushed as the card opens and swung to another direction without coming to rest: the card stays', () => {
    // Right, round through down-right to down, then up-left: never back inside the deadzone.
    expect(frames([[1, 0], [0.8, 0.6], [0.1, 1], [-0.8, -0.7], [0, -1]])).toEqual([false, false, false, false, false]);
  });

  it('pushed as the card opens, centred, then pushed: that push closes it', () => {
    expect(frames([[0.9, 0], [0.9, 0], [0.2, 0], [0, 0.9]])).toEqual([false, false, false, true]);
  });

  it('at rest as the card opens: the first push closes it, on either axis', () => {
    expect(frames([[0, 0], [0, 0], [0.7, 0]])).toEqual([false, false, true]);
    expect(frames([[0.05, -0.02], [0, -0.7]])).toEqual([false, true]);
  });

  it('one axis back is not rest: the tilt is read by its length', () => {
    // Up-right as the card opens; the x axis comes back but y stays out: not at rest, so pushing x again closes nothing.
    expect(frames([[0.9, -0.9], [0.1, -0.9], [0.9, -0.9]])).toEqual([false, false, false]);
    // 0.15 on each axis is 0.21 long: past the deadzone, so not rest, though each axis is inside it.
    expect(frames([[0.9, 0], [0.15, 0.15], [0.9, 0]])).toEqual([false, false, false]);
    expect(frames([[0.9, 0], [0.14, 0.14], [0.9, 0]])).toEqual([false, false, true]);
  });

  it('half travel on both axes is neither rest nor a push (it was rest before #623)', () => {
    // Open at (0.5, 0.5): the Kindled would walk on it, so it is not rest; then past half: the card stays.
    expect(frames([[0.5, 0.5], [0.51, 0]])).toEqual([false, false]);
    expect(frames([[0.5, 0.5], [0.3, -0.5], [0.5, 0], [0.9, 0]])).toEqual([false, false, false, false]);
  });

  it('walking on a light tilt as the card opens, then pushing harder: the card stays (GAME DESIGN #623)', () => {
    expect(frames([[0.35, 0], [0.8, 0]])).toEqual([false, false]);
  });

  it('a light tilt, back to rest, then a push: the push closes it', () => {
    expect(frames([[0.35, 0], [0, 0], [0.8, 0]])).toEqual([false, false, true]);
  });

  it('at rest since the card opened, on through a light tilt and past half: closes, the tilt between changes nothing', () => {
    expect(frames([[0, 0], [0.3, 0], [0.8, 0]])).toEqual([false, false, true]);
  });

  it("the walk's deadzone exactly is rest, and just past it is not", () => {
    expect(frames([[0.2, 0], [0.8, 0]])).toEqual([false, true]);
    expect(frames([[0.21, 0], [0.8, 0]])).toEqual([false, false]);
    expect(AWAY_STICK_REST).toBe(STICK_DEADZONE);
  });

  it("a push is the menus' threshold, under its one name: half travel exactly is not yet a push", () => {
    expect(AWAY_STICK_PUSH).toBe(MENU_STICK_PUSH);
    expect(frames([[0, 0], [MENU_STICK_PUSH, 0]])).toEqual([false, false]);
    expect(frames([[0, 0], [MENU_STICK_PUSH + 0.01, 0]])).toEqual([false, true]);
  });

  it('no pad (read as 0, 0) is a stick at rest', () => {
    expect(frames([[0, 0], [0, 0]])).toEqual([false, false]);
  });
});

describe("the away card and a held key's auto-repeat (GAME DESIGN on #616, #617)", () => {
  it('a keydown with repeat true leaves the card up', () => {
    expect(awayKeyCloses({ repeat: true })).toBe(false);
  });

  it('a keydown with repeat false closes it, and so does one that says nothing of repeat', () => {
    expect(awayKeyCloses({ repeat: false })).toBe(true);
    expect(awayKeyCloses({})).toBe(true);
  });
});
