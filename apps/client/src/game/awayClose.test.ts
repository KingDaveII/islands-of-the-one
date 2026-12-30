import { describe, expect, it } from 'vitest';
import { awayKeyCloses, awayStickOpened, awayStickStep, type AwayStick } from './awayClose.js';

/** The left stick read frame after frame under one open card: whether each reading closes it. */
function frames(readings: readonly [number, number][]): boolean[] {
  let stick: AwayStick = awayStickOpened();
  return readings.map(([x, y]) => {
    const step = awayStickStep(stick, x, y);
    stick = step.stick;
    return step.closes;
  });
}

describe('the away card and the left stick (GAME DESIGN on #616, #617)', () => {
  it('pushed as the card opens and held there: the card stays', () => {
    expect(frames([[0.9, 0], [0.9, 0], [1, 0], [0.9, 0.1]])).toEqual([false, false, false, false]);
  });

  it('pushed as the card opens and swung to another direction without coming to rest: the card stays', () => {
    // Right, round through down-right to down, then up-left: never within half travel on both axes.
    expect(frames([[1, 0], [0.8, 0.6], [0.1, 1], [-0.8, -0.7], [0, -1]])).toEqual([false, false, false, false, false]);
  });

  it('pushed as the card opens, centred, then pushed: that push closes it', () => {
    expect(frames([[0.9, 0], [0.9, 0], [0.2, 0], [0, 0.9]])).toEqual([false, false, false, true]);
  });

  it('at rest as the card opens: the first push closes it, on either axis', () => {
    expect(frames([[0, 0], [0, 0], [0.7, 0]])).toEqual([false, false, true]);
    expect(frames([[0.05, -0.02], [0, -0.7]])).toEqual([false, true]);
  });

  it('rest is within half travel on both axes: one axis back is not rest, and exactly half is', () => {
    // Up-right as the card opens; the x axis comes back but y stays out: not at rest, so pushing x again closes nothing.
    expect(frames([[0.9, -0.9], [0.1, -0.9], [0.9, -0.9]])).toEqual([false, false, false]);
    // Half travel is still rest (the menus' threshold is past 0.5), and a drift inside it never closes the card.
    expect(frames([[0.5, 0.5], [0.3, -0.5], [0.5, 0]])).toEqual([false, false, false]);
    expect(frames([[0.5, 0.5], [0.51, 0]])).toEqual([false, true]);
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
