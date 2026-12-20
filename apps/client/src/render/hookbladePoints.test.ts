import { hookbladeFxSheet, spriteSheets, type HookbladeFxSheet, type SpriteSheet } from '@iot/shared';
import fixtureJson from '../../../../packages/shared/test/fixtures/kindled-fixture.json' with { type: 'json' };
import hookbladeFixtureJson from '../../../../packages/shared/test/fixtures/hookblade-fixture.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { PLAYER_SHEET } from './characters.js';
import { PLAYER_FEET } from './feet.js';
import {
  bodyCentre,
  CHAIN_MAX_PX,
  CHAIN_POOL_PX,
  LinkPool,
  chainLinks,
  HookbladeAnchors,
  hookbladeDraw,
  hookbladePoint,
  pointInWorld,
  type PlayerFrame,
} from './hookbladePoints.js';

const fixture: SpriteSheet = fixtureJson;
const cell = fixture.frames.idle_S_0;
if (!cell) throw new Error('the kindled fixture has no idle_S_0');

/**
 * The v2 fixture's cells as frames with points, the way the pipeline writes
 * them: S and E drawn, NW and W the mirrors of NE and E (x → 95 − x in a
 * 96 px cell).
 */
const withPoints: SpriteSheet = {
  ...fixture,
  frames: {
    ...fixture.frames,
    heavy_charge_S_2: { ...cell, points: { tip: [31, 42] } },
    heavy_charge_NE_2: { ...cell, points: { tip: [60, 33] } },
    heavy_charge_NW_2: { ...cell, points: { tip: [35, 33] } },
    haul_throw_E_1: { ...cell, points: { hand: [58, 44] } },
    haul_throw_W_1: { ...cell, points: { hand: [37, 44] } },
  },
};

/** The player drawn with its origin (the line under the soles) at world px (200, 300), in `action` (idle unless said). */
const at = (sheet: SpriteSheet, frame: string, action = 'idle', anchor = { x: 200, y: 300 }): PlayerFrame => ({
  sheet,
  frame,
  anchor,
  action,
});

describe("the Hookblade's points in the world", () => {
  it('maps a point like its frame: anchor + (point − origin), a sheet px a world px', () => {
    expect(pointInWorld(withPoints, 'heavy_charge_S_2', 'tip', { x: 200, y: 300 })).toEqual({ x: 183, y: 278 });
    expect(pointInWorld(withPoints, 'heavy_charge_S_2', 'hand', { x: 200, y: 300 })).toBeNull();
  });

  it('puts the charge spark on the tip in two facings, one of them mirrored', () => {
    expect(hookbladePoint(at(withPoints, 'heavy_charge_S_2'), 'tip')).toEqual({ x: 183, y: 278 });
    const ne = hookbladePoint(at(withPoints, 'heavy_charge_NE_2'), 'tip');
    const nw = hookbladePoint(at(withPoints, 'heavy_charge_NW_2'), 'tip');
    expect(ne).toEqual({ x: 212, y: 269 });
    expect(nw).toEqual({ x: 187, y: 269 });
    // Mirrored about the origin's column: 200 − 13 and 200 + 12 (a 96 px cell's mirror is 95 − x).
    expect(ne.x + nw.x).toBe(2 * 200 - 1);
  });

  it("starts the chain's first link next to the hand, in E and in the mirrored W", () => {
    const { spacing } = hookbladeDraw(hookbladeFxSheet);
    for (const [frame, hookX, hand] of [
      ['haul_throw_E_1', 400, { x: 210, y: 280 }],
      ['haul_throw_W_1', 0, { x: 189, y: 280 }],
    ] as const) {
      const from = hookbladePoint(at(withPoints, frame), 'hand');
      expect(from, frame).toEqual(hand);
      const links = chainLinks(hookbladeFxSheet, from.x, from.y, hookX, 280, 16);
      // Half a spacing out from the hand, along the chain, at a whole world px.
      expect(links[0], frame).toEqual({
        x: Math.round(hand.x + Math.sign(hookX - hand.x) * (spacing / 2)),
        y: 280,
        angle: hookX > hand.x ? 0 : Math.PI,
      });
    }
    const diagonal = chainLinks(hookbladeFxSheet, 210, 280, 310, 380, 16);
    const first = diagonal[0];
    // Half a spacing out, give or take the rounding: half a px on each axis moves a point at most √½ px (0.708), so
    // its distance from the hand is within that of spacing / 2. (0.5 held for M1's 14 px spacing by luck of the
    // numbers; it is not a bound.)
    expect(Math.abs((first ? Math.hypot(first.x - 210, first.y - 280) : NaN) - spacing / 2)).toBeLessThanOrEqual(Math.SQRT1_2 + 1e-9);
  });

  it("reads kindled-ash's points: its mirrored facings carry their twin's, mirrored", () => {
    const sheet = spriteSheets[PLAYER_SHEET];
    for (const [twin, mirrored] of [
      ['haul_throw_E_1', 'haul_throw_W_1'],
      ['haul_recover_SE_0', 'haul_recover_SW_0'],
      ['heavy_charge_NE_2', 'heavy_charge_NW_2'],
    ] as const) {
      const point = twin.startsWith('heavy') ? 'tip' : 'hand';
      const a = pointInWorld(sheet, twin, point, { x: 0, y: 0 });
      const b = pointInWorld(sheet, mirrored, point, { x: 0, y: 0 });
      expect(a, twin).not.toBeNull();
      expect(b && a && [b.x, b.y], mirrored).toEqual(a && [-1 - a.x, a.y]);
    }
  });
});

describe('every frame that needs a point has one (the sheet test guarantees it)', () => {
  it("finds tip on every heavy_charge frame and hand on every haul frame of kindled-ash", () => {
    const sheet = spriteSheets[PLAYER_SHEET];
    for (const [key, anim] of Object.entries(sheet.anims)) {
      const point = key.startsWith('heavy_charge_') ? 'tip' : key.startsWith('haul_') ? 'hand' : null;
      if (!point) continue;
      for (const frame of anim.frames) expect(pointInWorld(sheet, frame, point, { x: 0, y: 0 }), frame).not.toBeNull();
    }
  });

  it('gives the body centre for a frame without the point, with no memory (hookbladePoint)', () => {
    // The anchor is the line under the soles; the body centre is PLAYER_FEET sim px (×2) above it.
    expect(bodyCentre({ x: 200, y: 300 })).toEqual({ x: 200, y: 300 - 2 * PLAYER_FEET });
    expect(hookbladePoint(at(withPoints, 'idle_S_0'), 'tip')).toEqual({ x: 200, y: 290 });
    expect(hookbladePoint(at(withPoints, 'idle_S_0'), 'hand')).toEqual({ x: 200, y: 290 });
    expect(hookbladePoint(at(withPoints, 'heavy_charge_S_2'), 'hand')).toEqual({ x: 200, y: 290 });
  });
});

describe('the frame without a point over a charge or a Haul: the hit flinch after an armored hit (MAIN on #61)', () => {
  it('keeps the spark where the charge last drew it, moving with the Kindled, until the charge frame comes back', () => {
    const anchors = new HookbladeAnchors();
    // Charging: the spark on the frame's tip.
    expect(anchors.at(at(withPoints, 'heavy_charge_S_2', 'charge'), 'tip')).toEqual({ x: 183, y: 278 });
    // An armored hit: the hit frame, still charging. The spark stays put.
    expect(anchors.at(at(withPoints, 'idle_S_0', 'charge'), 'tip')).toEqual({ x: 183, y: 278 });
    // The Kindled steps 3 px east during the flinch: the spark rides along.
    expect(anchors.at(at(withPoints, 'idle_S_0', 'charge', { x: 203, y: 300 }), 'tip')).toEqual({ x: 186, y: 278 });
    // The charge frame is back: its own point again.
    expect(anchors.at(at(withPoints, 'heavy_charge_NE_2', 'charge'), 'tip')).toEqual({ x: 212, y: 269 });
  });

  it('starts over with the action: a new charge, or another action, with no point yet falls to the body centre', () => {
    const anchors = new HookbladeAnchors();
    expect(anchors.at(at(withPoints, 'heavy_charge_S_2', 'charge'), 'tip')).toEqual({ x: 183, y: 278 });
    // The thrust, then idle: another action, nothing remembered.
    expect(anchors.at(at(withPoints, 'idle_S_0', 'heavy'), 'tip')).toEqual({ x: 200, y: 290 });
    expect(anchors.at(at(withPoints, 'idle_S_0', 'idle'), 'tip')).toEqual({ x: 200, y: 290 });
    // A new charge hit on its first frame: no earlier point in this action.
    expect(anchors.at(at(withPoints, 'idle_S_0', 'charge'), 'tip')).toEqual({ x: 200, y: 290 });
    // The Haul's hand is remembered apart from the tip.
    expect(anchors.at(at(withPoints, 'haul_throw_E_1', 'ability'), 'hand')).toEqual({ x: 210, y: 280 });
    expect(anchors.at(at(withPoints, 'idle_S_0', 'ability'), 'hand')).toEqual({ x: 210, y: 280 });
    expect(anchors.at(at(withPoints, 'idle_S_0', 'ability'), 'tip')).toEqual({ x: 200, y: 290 });
  });
});

describe('hookblade-fx draws at its own scale and tint (meta)', () => {
  const fixtureFx: HookbladeFxSheet = hookbladeFixtureJson;

  it("draws the shipped sheet (ART's B redraw) at 1, untinted, a link every 7 world px: the link's own length", () => {
    expect(hookbladeDraw(hookbladeFxSheet)).toEqual({ scale: 1, tinted: false, spacing: 7, clear: 2, link: 7, cord: true, pool: 82, limit: 735 });
    const links = chainLinks(hookbladeFxSheet, 0, 0, 100, 0, 82);
    // Fourteen end to end from the hand (the last ends at 98), and one more with its far end on the hook.
    expect(links.map((l) => l.x)).toEqual([4, 11, 18, 25, 32, 39, 46, 53, 60, 67, 74, 81, 88, 95, 97]);
  });

  it('draws an untinted B sheet at 1, in its own colours, with its spacing in sheet px', () => {
    expect(hookbladeDraw(fixtureFx)).toEqual({ scale: 1, tinted: false, spacing: 32, clear: 2, link: 6, cord: false, pool: 15, limit: 129 });
    // Links shorter than the spacing are a chain with gaps: no link is added at the hook.
    expect(chainLinks(fixtureFx, 0, 0, 97, 0, 16).map((l) => l.x)).toEqual([16, 48, 80]);
    // A sheet without meta is drawn as M1's was: at 2, tinted.
    const bare: HookbladeFxSheet = { ...hookbladeFxSheet };
    delete bare.meta;
    expect(hookbladeDraw(bare)).toEqual({ scale: 2, tinted: true, spacing: 14, clear: 4, link: 14, cord: true, pool: 37, limit: 327 });
  });
});

describe("the Haul's line is one cord from the hand to the hook (#514)", () => {
  const { spacing, link, pool } = hookbladeDraw(hookbladeFxSheet);
  /** Along the line from the hand: where each link's centre lies (world px), and how far off the line it is. */
  const along = (hx: number, hy: number, ex: number, ey: number): { d: number[]; off: number[]; len: number } => {
    const len = Math.hypot(ex - hx, ey - hy);
    const ux = (ex - hx) / len;
    const uy = (ey - hy) / len;
    const links = chainLinks(hookbladeFxSheet, hx, hy, ex, ey, pool);
    // Plain checks, not `expect`: the sweep below asks this of some four million links.
    if (links.some((l) => Math.abs(l.angle - Math.atan2(uy, ux)) > 1e-10)) throw new Error('a link off the line\'s angle');
    return {
      d: links.map((l) => (l.x - hx) * ux + (l.y - hy) * uy),
      off: links.map((l) => Math.abs((l.x - hx) * uy - (l.y - hy) * ux)),
      len,
    };
  };

  it("has links as long as their spacing, so the sheet draws a cord", () => {
    expect(link).toBe(spacing);
  });

  it('puts no centre further than a link from the one before, along the line, after rounding: every degree, every half px of length', () => {
    let smallest = Infinity;
    for (let deg = 0; deg < 360; deg += 1) {
      for (let length = link; length <= 300; length += 0.5) {
        const rad = (deg * Math.PI) / 180;
        const { d, off, len } = along(200, 300, 200 + Math.cos(rad) * length, 300 + Math.sin(rad) * length);
        const where = `${deg} degrees, ${length} px`;
        if (d.length === 0) throw new Error(`no links at ${where}`);
        // Every centre is on a whole world px, under 0.75 px off the line.
        if (off.some((o) => o >= 0.75)) throw new Error(`a link ${Math.max(...off)} px off the line at ${where}`);
        // The first link starts at the hand, give or take the rounding (√½ px).
        if (Math.abs((d[0] ?? NaN) - link / 2) > Math.SQRT1_2 + 1e-9) throw new Error(`the first link at ${d[0]} at ${where}`);
        for (let i = 1; i < d.length; i++) {
          const step = (d[i] ?? NaN) - (d[i - 1] ?? NaN);
          // The rule: neighbours meet or overlap along the line, so no strip of floor crosses the cord. (Plain
          // rounding gave steps of up to link + √2 here: the gap in #514's first taut-diagonal picture.)
          if (!(step <= link + 1e-9)) throw new Error(`links ${i - 1} and ${i} are ${step} px apart at ${where}`);
          // And never by more than √2 px, the closing link aside (it lies over the one before by design).
          if (i < d.length - 1) smallest = Math.min(smallest, step);
        }
        // The last link ends on the hook, give or take the rounding, and never reaches more than
        // `clear` and the rounding past it, where it would show beyond the head.
        if (len - ((d.at(-1) ?? NaN) + link / 2) > Math.SQRT1_2 + 1e-9) throw new Error(`the cord ends short of the hook at ${where}`);
        if ((d.at(-1) ?? NaN) + link / 2 - len >= 2.25) throw new Error(`the cord passes the hook at ${where}`);
      }
    }
    expect(smallest).toBeGreaterThanOrEqual(link - Math.SQRT2);
  });

  it('moves a link only where plain rounding would leave a gap: the diagonal of #514, link by link', () => {
    // 45 degrees from a whole px: plain rounding of 3.5, 10.5, 17.5 px along gives (2,2), (7,7), (12,12), each 7.07 px
    // from the last, a 0.07 px strip. The second and third land a px nearer instead, 5.66 px apart.
    expect(chainLinks(hookbladeFxSheet, 0, 0, 20, 20, pool).map((l) => [l.x, l.y])).toEqual([
      [2, 2],
      [6, 6],
      [10, 10],
      [14, 14],
      [18, 18],
    ]);
    // On a screen axis from a whole px nothing moves: 7 px apart, as the sheet's spacing says.
    expect(chainLinks(hookbladeFxSheet, 0, 0, 0, -30, pool).map((l) => l.y)).toEqual([-3, -10, -17, -24, -26]);
  });

  it('adds no closing link where the links already end on the hook', () => {
    // 3.5 + 7 k < 98 gives fourteen links, the last ending at 98: the hook.
    expect(chainLinks(hookbladeFxSheet, 0, 0, 98, 0, pool)).toHaveLength(14);
    expect(chainLinks(hookbladeFxSheet, 0, 0, 99, 0, pool)).toHaveLength(15);
  });

  it("keeps a pool that covers CHAIN_POOL_PX, far past the Haul's reach, and never hands out more than asked", () => {
    expect(CHAIN_POOL_PX).toBe(448);
    expect(chainLinks(hookbladeFxSheet, 0, 0, CHAIN_POOL_PX, 0, pool).length).toBeLessThanOrEqual(pool);
    const reach = chainLinks(hookbladeFxSheet, 0, 0, CHAIN_POOL_PX, 0, pool);
    expect((reach.at(-1)?.x ?? 0) + link / 2).toBeGreaterThanOrEqual(CHAIN_POOL_PX);
    // At every angle: a cord's links step by less off the axes, and the pool is sized for the shortest step.
    for (let deg = 0; deg < 360; deg += 1) {
      const rad = (deg * Math.PI) / 180;
      const [ex, ey] = [Math.cos(rad) * CHAIN_POOL_PX, Math.sin(rad) * CHAIN_POOL_PX];
      const far = chainLinks(hookbladeFxSheet, 0, 0, ex, ey, pool).at(-1);
      expect(Math.hypot(ex - (far?.x ?? 0), ey - (far?.y ?? 0)), `${deg} degrees`).toBeLessThan(link / 2 + 1);
    }
    expect(chainLinks(hookbladeFxSheet, 0, 0, 1000, 0, pool)).toHaveLength(pool);
    expect(chainLinks(hookbladeFxSheet, 0, 0, 100, 0, 3)).toHaveLength(3);
    // Too short for a link to fit before the hook: nothing, the hook head is at the hand.
    expect(chainLinks(hookbladeFxSheet, 0, 0, 0.5, 0, pool)).toEqual([]);
  });

  it('draws a line longer than the starting pool to the hook: the pool grows (#517)', () => {
    const { limit } = hookbladeDraw(hookbladeFxSheet);
    expect(limit).toBeGreaterThan(pool);
    // A reach of 300 sim px set in the F2 panel: 600 world px, past the 448 the pool starts with.
    const made: number[] = [];
    let n = 0;
    const links = new LinkPool(() => n++, pool, limit);
    links.made = (link) => made.push(link);
    expect(links.all).toHaveLength(pool);
    const line = chainLinks(hookbladeFxSheet, 0, 0, 600, 0, links.left);
    expect(line.length).toBeGreaterThan(pool);
    expect((line.at(-1)?.x ?? 0) + link / 2).toBeGreaterThanOrEqual(600);
    const posed = line.map(() => links.next());
    expect(posed).not.toContain(null);
    expect(new Set(posed).size).toBe(line.length);
    // Only the links past the starting pool were made now, each handed to `made` once (the renderer's layer).
    expect(links.all).toHaveLength(line.length);
    expect(made).toEqual(posed.slice(pool));
    // The next frame reuses them all and makes none.
    links.reset();
    expect(line.map(() => links.next())).toEqual(posed);
    expect(links.all).toHaveLength(line.length);
    expect(made).toHaveLength(line.length - pool);
  });

  it('stops at the limit: two lines in one frame share it, and an endless line makes no more', () => {
    let n = 0;
    const links = new LinkPool(() => n++, 2, 5);
    expect(links.all).toEqual([0, 1]);
    expect(links.left).toBe(5);
    expect([links.next(), links.next(), links.next()]).toEqual([0, 1, 2]);
    expect(links.left).toBe(2);
    expect([links.next(), links.next(), links.next(), links.next()]).toEqual([3, 4, null, null]);
    expect(links.left).toBe(0);
    expect(links.all).toHaveLength(5);
    // A pool asked to start with more than its limit starts with the limit.
    expect(new LinkPool(() => 0, 9, 4).all).toHaveLength(4);
    // A line with no real end is cut at the limit, which covers CHAIN_MAX_PX at every angle's step.
    const { limit } = hookbladeDraw(hookbladeFxSheet);
    expect(chainLinks(hookbladeFxSheet, 0, 0, Infinity, 0, limit).length).toBeLessThanOrEqual(limit);
    expect(chainLinks(hookbladeFxSheet, 0, 0, 1e9, 0, limit)).toHaveLength(limit);
    const far = chainLinks(hookbladeFxSheet, 0, 0, CHAIN_MAX_PX, 0, limit);
    expect((far.at(-1)?.x ?? 0) + link / 2).toBeGreaterThanOrEqual(CHAIN_MAX_PX);
  });
});
