import { describe, expect, it } from 'vitest';
import { roomTemplates, TILE_WORLD_PX } from '@iot/shared';
import type { Rect } from '../game/view.js';
import { bannerLine, floorUnder, freeOnScreen, uiRectToWorld, type BannerView } from './bannerLine.js';

/** A banner of one word `w` x `h` UI px, centred at `cx`, with a sub line `sub` wide 22 below when given. */
function boxesAt(cx: number, w: number, h: number, sub?: { w: number; h: number }) {
  return (line: number): Rect[] => [
    { x: Math.round(cx - w / 2), y: line, w, h },
    ...(sub ? [{ x: Math.round(cx - sub.w / 2), y: line + 22, w: sub.w, h: sub.h }] : []),
  ];
}
/** Floor everywhere but the bands of UI lines given (each `[from, to)`), whatever the box's x. */
const floorBut =
  (...bands: [number, number][]) =>
  (b: Rect): boolean =>
    !bands.some(([from, to]) => b.y < to && from < b.y + b.h);
const always = (): boolean => true;

describe('the banner line (readability.md §4, "A banner stands over floor"; #593, #595)', () => {
  it('is the usual line while floor lies under the word', () => {
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: always, free: always })).toBe(84);
  });

  it('keeps the usual line over floor without asking whether it is free', () => {
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: always, free: () => false })).toBe(84);
  });

  it('moves down to the first line under a wall that crosses the word', () => {
    // A wall over lines 70..99: the word (16 high) is clear of it from line 99 down, or at 54 and above.
    const line = bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: floorBut([70, 99]), free: always });
    expect(line).toBe(99);
  });

  it('moves up when the line above is nearer', () => {
    // A wall over lines 80..120: up to 64 is 20 away, down to 120 is 36.
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: floorBut([80, 120]), free: always })).toBe(64);
  });

  it('takes the upper of two equally near lines', () => {
    // A wall over lines 79..104: the word (16 high) clears it at 63 above and at 105 below, each 21 away.
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: floorBut([79, 105]), free: always })).toBe(63);
  });

  it('asks for floor under the sub line too', () => {
    // The word alone is over floor at 84; the sub line (22 below, 8 high: lines 106..114) is on a wall at 110..130.
    const q = { usual: 84, last: 270, floor: floorBut([110, 130]), free: always };
    expect(bannerLine({ ...q, boxes: boxesAt(240, 90, 16) })).toBe(84);
    // With the sub line: up until it ends at 110 (line 80), or down until the word starts at 130.
    expect(bannerLine({ ...q, boxes: boxesAt(240, 90, 16, { w: 120, h: 8 }) })).toBe(80);
  });

  it('never moves to a line that is not free (a HUD panel, off the screen), and takes the next nearest', () => {
    const free = (b: Rect): boolean => b.y >= 70; // something covers every line above 70
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: floorBut([80, 120]), free })).toBe(120);
  });

  it('keeps the usual line when the view has no line over floor', () => {
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: () => false, free: always })).toBe(84);
    expect(bannerLine({ usual: 84, last: 270, boxes: boxesAt(240, 90, 16), floor: floorBut([80, 120]), free: () => false })).toBe(84);
  });

  it('asks about no line outside 0..last', () => {
    const asked: number[] = [];
    const boxes = (line: number): Rect[] => {
      asked.push(line);
      return [{ x: 0, y: line, w: 10, h: 10 }];
    };
    bannerLine({ usual: 84, last: 100, boxes, floor: () => false, free: always });
    expect(Math.min(...asked)).toBe(0);
    expect(Math.max(...asked)).toBe(100);
    expect(new Set(asked).size).toBe(101);
  });
});

describe('floor under a rectangle of the world', () => {
  const room = {
    name: 'test',
    tiles: [
      '######', //
      '#....#',
      '#.o.C#',
      '#P..SD',
      '######',
    ],
  };
  const T = TILE_WORLD_PX;

  it('is true over open cells: floor, the start, a spawn point, a chest', () => {
    expect(floorUnder(room, { x: T, y: T, w: 4 * T, h: T })).toBe(true);
    expect(floorUnder(room, { x: T, y: 3 * T, w: 4 * T, h: T })).toBe(true);
    expect(floorUnder(room, { x: 4 * T, y: 2 * T, w: T, h: T })).toBe(true);
  });

  it('is false where it touches a wall, a pillar or a door by one px', () => {
    expect(floorUnder(room, { x: T - 1, y: T, w: 10, h: 10 })).toBe(false);
    expect(floorUnder(room, { x: T, y: T, w: 2 * T, h: T + 1 })).toBe(false);
    expect(floorUnder(room, { x: 4 * T, y: 3 * T, w: T + 1, h: T })).toBe(false);
  });

  it('ends exactly on a cell edge without touching the next cell', () => {
    expect(floorUnder(room, { x: T, y: T, w: T, h: T })).toBe(true);
    expect(floorUnder(room, { x: 3 * T, y: T, w: T, h: 3 * T })).toBe(true);
  });

  it('is false outside the room', () => {
    expect(floorUnder(room, { x: -40, y: -40, w: 10, h: 10 })).toBe(false);
    expect(floorUnder(room, { x: 7 * T, y: T, w: 10, h: 10 })).toBe(false);
    expect(floorUnder(room, { x: T, y: 6 * T, w: 10, h: 10 })).toBe(false);
  });

  it('is true of an empty rectangle (a sub line with no text)', () => {
    expect(floorUnder(room, { x: 0, y: 0, w: 0, h: 0 })).toBe(true);
  });
});

describe('a rectangle of the UI grid in world px', () => {
  it('goes through the UI zoom, the view on the canvas, the world zoom and the scroll', () => {
    // A 960 x 540 canvas: the world at 1 device px per world px, the UI at 2.
    const view: BannerView = { x: 0, y: 0, zW: 1, zU: 2, scrollX: 16, scrollY: -8 };
    expect(uiRectToWorld({ x: 195, y: 84, w: 90, h: 16 }, view)).toEqual({ x: 406, y: 160, w: 180, h: 32 });
    // A letterboxed view at other zooms.
    const boxed: BannerView = { x: 30, y: 60, zW: 2, zU: 3, scrollX: 0, scrollY: 100 };
    expect(uiRectToWorld({ x: 10, y: 20, w: 4, h: 2 }, boxed)).toEqual({ x: 0, y: 100, w: 6, h: 3 });
  });
});

describe('free on the screen', () => {
  const frame = { x: 0, y: 0, w: 480, h: 270 };
  const panels = [
    { x: 8, y: 8, w: 95, h: 52 },
    { x: 0, y: 0, w: 0, h: 0 },
  ];

  it('is inside the frame and under no panel', () => {
    expect(freeOnScreen({ x: 195, y: 99, w: 90, h: 16 }, frame, panels)).toBe(true);
    expect(freeOnScreen({ x: 195, y: 0, w: 90, h: 16 }, frame, panels)).toBe(true);
  });

  it('is not free off the frame or over a panel; a panel not laid out (0 x 0) covers nothing', () => {
    expect(freeOnScreen({ x: 195, y: -1, w: 90, h: 16 }, frame, panels)).toBe(false);
    expect(freeOnScreen({ x: 195, y: 255, w: 90, h: 16 }, frame, panels)).toBe(false);
    expect(freeOnScreen({ x: 100, y: 40, w: 90, h: 16 }, frame, panels)).toBe(false);
    expect(freeOnScreen({ x: 0, y: 0, w: 4, h: 4 }, frame, [{ x: 0, y: 0, w: 0, h: 0 }])).toBe(true);
  });
});

describe('the banner over the shipped rooms', () => {
  /** A 960 x 540 canvas (zW 1, zU 2), a word 90 x 16 UI px centred, the camera at `scroll`. */
  function lineIn(name: string, scroll: { x: number; y: number }): { line: number; over: (line: number) => boolean } {
    const room = roomTemplates.find((t) => t.name === name);
    if (!room) throw new Error(`no room ${name}`);
    const view: BannerView = { x: 0, y: 0, zW: 1, zU: 2, scrollX: scroll.x, scrollY: scroll.y };
    const boxes = boxesAt(240, 90, 16);
    const floor = (b: Rect): boolean => floorUnder(room, uiRectToWorld(b, view));
    const free = (b: Rect): boolean => freeOnScreen(b, { x: 0, y: 0, w: 480, h: 270 }, []);
    return { line: bannerLine({ usual: 84, last: 270, boxes, floor, free }), over: (line) => boxes(line).every(floor) };
  }

  it('Core Ring: the block in the middle is under line 84, and the banner takes the nearest line over floor', () => {
    // The camera low in the room (the Kindled at its start): the block's rows 5..9 are world px 160..320.
    const { line, over } = lineIn('Core Ring', { x: 32, y: 4 });
    expect(over(84)).toBe(false);
    expect(line).not.toBe(84);
    expect(over(line)).toBe(true);
    // Nearest: no line over floor is nearer to 84, and none as near lies above it.
    for (let other = 0; other <= 270; other++) {
      if (!over(other) || other < 0 || other + 16 > 270) continue;
      expect(Math.abs(other - 84)).toBeGreaterThanOrEqual(Math.abs(line - 84));
      if (Math.abs(other - 84) === Math.abs(line - 84)) expect(other).toBeGreaterThanOrEqual(line);
    }
  });

  it('Shell Gallery: open floor under line 84 at the start, and the banner stays', () => {
    // The Kindled starts at row 16; the camera at the room's foot. Rows 10 and 11 are open under the word.
    const { line, over } = lineIn('Shell Gallery', { x: 32, y: 160 });
    expect(over(84)).toBe(true);
    expect(line).toBe(84);
  });
});
