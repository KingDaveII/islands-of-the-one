import { framePoint, KESH_SHEET, KESH_TOSS_RELEASE_FRAME, plotLooksSheet, sheetCellNamed, spriteSheets } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { CLAY_TILE_SCALE, CLAY_TILE_SPIN, clayTileFrameAt, tossPoint, tossReleaseFrame, tossReleasePoint, tossReleased } from './keshToss.js';

/** The toss (docs/design/holding.md "Kesh"): the release frame, the arc's start at the `hand` point, whole-pixel flight. */
describe("Kesh's toss", () => {
  const sheet = spriteSheets[KESH_SHEET];

  it('releases on toss_2, from that frame\'s hand point mapped from the anchor like the Hookblade\'s points', () => {
    expect(KESH_TOSS_RELEASE_FRAME).toBe(2);
    expect(tossReleaseFrame()).toBe('toss_2');
    expect(tossReleased(1)).toBe(false);
    expect(tossReleased(2)).toBe(true);
    expect(tossReleased(3)).toBe(true);
    const hand = framePoint(sheet, 'toss_2', 'hand');
    expect(hand).not.toBeNull();
    if (!hand) return;
    // Kesh is drawn at the rock's world point (the cell origin, (48, 118)); the hand is origin + (point − origin).
    const anchor = { x: 1000, y: 700 };
    expect(tossReleasePoint(sheet, anchor)).toEqual({ x: anchor.x + hand.x - 48, y: anchor.y + hand.y - 118 });
    expect(tossReleasePoint(sheet, anchor)).toEqual({ x: 1000 + 16 - 48, y: 700 + 72 - 118 });
    // Every toss frame carries the hand (the sheet contract), so the release always has a start.
    for (const frame of sheet.anims.toss?.frames ?? []) expect(framePoint(sheet, frame, 'hand'), frame).not.toBeNull();
    const toss2 = sheet.frames.toss_2;
    if (!toss2) throw new Error('no toss_2');
    expect(tossReleasePoint({ ...sheet, frames: { ...sheet.frames, toss_2: { ...toss2, points: {} } } }, anchor)).toBeNull();
  });

  it('flies a whole-pixel arc from the hand to the feet, arcPx high at its middle', () => {
    const from = { x: 968, y: 661 };
    const to = { x: 900, y: 690 };
    expect(tossPoint(from, to, 0, 20)).toEqual(from);
    expect(tossPoint(from, to, 1, 20)).toEqual(to);
    expect(tossPoint(from, to, 0.5, 20)).toEqual({ x: 934, y: Math.round((661 + 690) / 2 - 20) });
    expect(tossPoint(from, to, -1, 20)).toEqual(from);
    expect(tossPoint(from, to, 2, 20)).toEqual(to);
    for (const t of [0.1, 0.25, 0.33, 0.6, 0.9]) {
      const p = tossPoint(from, to, t, 20);
      expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
      expect(p.y).toBeLessThan(from.y + (to.y - from.y) * t);
    }
    // No arc: the straight line.
    expect(tossPoint(from, to, 0.5, 0)).toEqual({ x: 934, y: Math.round(675.5) });
  });
});

describe("the clay tile's turn (ART's plot looks, #156)", () => {
  it('turns flat, tilted, on edge, tilted back, one frame every frameMs, and starts again', () => {
    const at = (ms: number): string => {
      const f = clayTileFrameAt(ms, 75);
      return `${f.frame}${f.flipX ? '~' : ''}`;
    };
    expect([0, 74, 75, 150, 225, 300, 600].map(at)).toEqual([
      'clay-tile',
      'clay-tile',
      'clay-tile-tilt',
      'clay-tile-edge',
      'clay-tile-tilt~',
      'clay-tile',
      'clay-tile',
    ]);
    expect(at(-10)).toBe('clay-tile');
    expect(clayTileFrameAt(500, 0).frame).toBe('clay-tile');
  });

  it('only names frames the plot-looks sheet has', () => {
    for (const f of CLAY_TILE_SPIN) expect(sheetCellNamed(plotLooksSheet, f.frame)?.name).toBe(f.frame);
  });

  it('flies at 2x (ART, fe7095f): 24 x 18 world px, centred on the hand with every edge on a whole pixel', () => {
    expect(CLAY_TILE_SCALE).toBe(2);
    const flat = sheetCellNamed(plotLooksSheet, 'clay-tile');
    expect([(flat?.w ?? 0) * CLAY_TILE_SCALE, (flat?.h ?? 0) * CLAY_TILE_SCALE]).toEqual([24, 18]);
    // Drawn from its centre (origin 0.5) at a whole-pixel point: the half sizes are whole, so no edge lands mid-pixel.
    for (const f of CLAY_TILE_SPIN) {
      const c = sheetCellNamed(plotLooksSheet, f.frame);
      expect(Number.isInteger(((c?.w ?? 1) * CLAY_TILE_SCALE) / 2), f.frame).toBe(true);
      expect(Number.isInteger(((c?.h ?? 1) * CLAY_TILE_SCALE) / 2), f.frame).toBe(true);
    }
  });
});
