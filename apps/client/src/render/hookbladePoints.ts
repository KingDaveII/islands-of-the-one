import { engineSheetMeta, framePoint, type HookbladeFxSheet, type KindledPoint, type SpriteSheet } from '@iot/shared';
import { PLAYER_FEET } from './feet.js';
import { worldPx } from './scale.js';

/**
 * Where the Hookblade's effects come off the player (sprites.md §5, §8): the
 * charge spark at the frame's `tip`, the Haul chain from its `hand`. A point
 * maps to the world like the frame itself, from the anchor the sprite is drawn
 * at, so the spark and the chain move with the sprite pixel for pixel. Every
 * frame of `heavy_charge` and the `haul_*` animations carries its point (the
 * sheet test guarantees it); the one frame shown over those actions without
 * one is the hit flinch after an armored hit, for which `HookbladeAnchors`
 * keeps the last point drawn in the same action (MAIN on #61), else the body
 * centre. Everything here is world px.
 */

type Point = { x: number; y: number };

/**
 * A frame's point in the world: `anchor + (point − cell origin)`, where
 * `anchor` is the world px the sprite's origin is drawn at (a sheet px is a
 * world px). Null when the frame has no such point.
 */
export function pointInWorld(sheet: SpriteSheet, frame: string, point: KindledPoint, anchor: Point): Point | null {
  const p = framePoint(sheet, frame, point);
  if (!p) return null;
  const { origin } = sheet.meta;
  return { x: anchor.x + (p.x - origin.x), y: anchor.y + (p.y - origin.y) };
}

/** Where the player is drawn this frame: the sheet, its frame and anchor (the origin, the line under the soles, in world px), and the sim's action. */
export interface PlayerFrame {
  sheet: SpriteSheet;
  frame: string;
  anchor: Point;
  /** The player's sim action (`charge`, `ability`, ...): a point is remembered within one action. */
  action: string;
}

/**
 * A Hookblade point in world px: the frame's own, else the body centre,
 * `PLAYER_FEET` above the anchor. The renderer asks through
 * `HookbladeAnchors`, which remembers the last point of the action first.
 */
export function hookbladePoint(player: PlayerFrame, point: KindledPoint): Point {
  return pointInWorld(player.sheet, player.frame, point, player.anchor) ?? bodyCentre(player.anchor);
}

/**
 * The Hookblade's points frame by frame, with a memory: a frame that has the
 * point sets it; a frame without one (the hit flinch, shown for 100 ms over a
 * charge or a Haul after an armored hit) keeps the last point drawn in the
 * same action, as an offset from the anchor, so the spark and the chain stay
 * put on the Kindled (and move with it); an action with no earlier point
 * gives the body centre. The memory clears when the action changes.
 */
export class HookbladeAnchors {
  private action = '';
  private readonly last = new Map<KindledPoint, Point>();

  /** The point for this frame (world px). */
  at(player: PlayerFrame, point: KindledPoint): Point {
    if (player.action !== this.action) {
      this.action = player.action;
      this.last.clear();
    }
    const own = pointInWorld(player.sheet, player.frame, point, player.anchor);
    if (own) {
      this.last.set(point, { x: own.x - player.anchor.x, y: own.y - player.anchor.y });
      return own;
    }
    const kept = this.last.get(point);
    return kept ? { x: player.anchor.x + kept.x, y: player.anchor.y + kept.y } : bodyCentre(player.anchor);
  }
}

/** The body centre in world px from the anchor the sprite stands on (feet.ts: the feet are `PLAYER_FEET` sim px below it). */
export function bodyCentre(anchor: Point): Point {
  return { x: anchor.x, y: anchor.y - worldPx(PLAYER_FEET) };
}

/**
 * The line the pool of links covers from the start, world px: twice the Haul's reach at today's tuning
 * (`haul.rangePx` 112 sim px is 224 world px; a hooked Husk's centre lies a body further), and what M1's 16 links
 * covered. Not a bound on the line: the renderer makes more links when a line needs them (`LinkPool`, #517), so a
 * longer reach set in the F2 panel is drawn to the hook.
 */
export const CHAIN_POOL_PX = 448;

/**
 * The longest line the renderer makes links for, world px: far past any room (a room is under 1000 world px
 * corner to corner). It only keeps a line of no real length (a NaN or an endless end point) from making images
 * without end; drawing only.
 */
export const CHAIN_MAX_PX = 4096;

/**
 * A pool that grows when asked for more than it holds (the Haul's links): `start` things made at once, another
 * made by `make` whenever a frame needs one more than there are, never more than `limit`; `reset()` starts a frame
 * (every thing is free again, none is thrown away). `made` hears of each thing made after the first `start`: the
 * renderer puts it on its layer.
 */
export class LinkPool<T> {
  readonly all: T[] = [];
  private used = 0;
  /** What to do with a thing made after the start (null: nothing). */
  made: ((thing: T) => void) | null = null;

  constructor(
    private readonly make: () => T,
    start: number,
    private readonly limit: number,
  ) {
    for (let i = 0; i < Math.min(start, limit); i++) this.all.push(make());
  }

  /** A new frame: every thing is free again. */
  reset(): void {
    this.used = 0;
  }

  /** How many more things this frame can still have. */
  get left(): number {
    return this.limit - this.used;
  }

  /** The next free thing, made now if every one is in use; null at the limit. */
  next(): T | null {
    if (this.used >= this.limit) return null;
    let thing = this.all[this.used];
    if (thing === undefined) {
      thing = this.make();
      this.all.push(thing);
      this.made?.(thing);
    }
    this.used += 1;
    return thing;
  }
}

/** How hookblade-fx draws (sprites.md "Engine sheets"): world px per sheet px, tinted or in its own colours. */
export function hookbladeDraw(sheet: HookbladeFxSheet): {
  scale: number;
  tinted: boolean;
  spacing: number;
  clear: number;
  link: number;
  cord: boolean;
  pool: number;
  limit: number;
} {
  const { pixelScale, tinted } = engineSheetMeta(sheet);
  const spacing = sheet.chain.spacing * pixelScale;
  const cell = sheet.cells.find((c) => c.name === sheet.chain.link);
  const link = (cell?.w ?? 0) * pixelScale;
  const cord = link >= spacing;
  /** A cord's links step by as little as `spacing − √2` on a line off the axes (`chainLinks`): more links per px. */
  const step = cord ? spacing - Math.SQRT2 : spacing;
  return {
    scale: pixelScale,
    tinted,
    /** World px between links. */
    spacing,
    /** A regular link's centre stays this far (world px) short of the hook: 2 sheet px. */
    clear: 2 * pixelScale,
    /** A link's length along the line, world px (the `chain.link` cell's width). */
    link,
    /** The links are at least as long as their spacing: `chainLinks` lays them as a cord, no centre further than a link's length from the one before. */
    cord,
    /**
     * How many links the renderer starts with: enough for `CHAIN_POOL_PX`, and the one that ends on the hook. A
     * cord's links step by as little as `spacing − √2` on a line off the axes (`chainLinks`), so it keeps more.
     */
    pool: Math.ceil(CHAIN_POOL_PX / step) + 1,
    /** How many links the renderer ever makes: enough for `CHAIN_MAX_PX`, counted the same way. */
    limit: Math.ceil(CHAIN_MAX_PX / step) + 1,
  };
}

/** Float noise in a projection onto the line, world px. */
const EPS = 1e-9;

/**
 * The line's links from the hand (hx, hy) to the hook (ex, ey), world px:
 * one every `spacing`, the first half a spacing out from the hand, none
 * centred in the last `clear` px; each at a whole world px, all at the
 * line's angle.
 *
 * A sheet whose links are at least as long as its spacing draws a cord (#514).
 * Measured along the line, no link's centre is further than a link's length
 * from the one before it, after the rounding to whole px: where plain
 * rounding would put it further (up to √2 px on a diagonal, a strip of floor
 * across the cord), the link goes on the furthest whole px that is not, of
 * those within half a px of the line, and the next link is counted from where
 * this one landed. So two neighbours meet or overlap along the line, by up to
 * √2 px (0 on a screen axis from a whole px hand), and a centre is under
 * 0.75 px off the line, which is the sideways step between neighbours. Where
 * the last link stops short of the hook one more is laid with its far end on
 * the hook, over the one before it. A sheet with shorter links (M1's chain)
 * has gaps by design: plain rounding, no such link.
 */
export function chainLinks(
  sheet: HookbladeFxSheet,
  hx: number,
  hy: number,
  ex: number,
  ey: number,
  max: number,
): { x: number; y: number; angle: number }[] {
  const len = Math.hypot(ex - hx, ey - hy);
  if (len < 1) return [];
  const ux = (ex - hx) / len;
  const uy = (ey - hy) / len;
  const angle = Math.atan2(uy, ux);
  const { spacing, clear, link, cord } = hookbladeDraw(sheet);
  const out: { x: number; y: number; angle: number }[] = [];
  /** How far along the line a whole px lies, and how far off it. */
  const along = (x: number, y: number): number => (x - hx) * ux + (y - hy) * uy;
  const off = (x: number, y: number): number => Math.abs((x - hx) * uy - (y - hy) * ux);
  /** A link centred `d` along the line, no further along than `bound`; returns where it landed along the line. */
  const at = (d: number, bound: number): number => {
    const px = hx + ux * d;
    const py = hy + uy * d;
    let x = Math.round(px);
    let y = Math.round(py);
    if (along(x, y) > bound + EPS) {
      // Of the eight whole px around it: within half a px of the line if any is, then the furthest along.
      let best: { x: number; y: number; cost: number } | null = null;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const a = along(x + dx, y + dy);
          if (a > bound + EPS) continue;
          const cost = (off(x + dx, y + dy) > 0.5 + EPS ? 100 : 0) + (bound - a);
          if (!best || cost < best.cost) best = { x: x + dx, y: y + dy, cost };
        }
      }
      if (best) ({ x, y } = best);
    }
    out.push({ x, y, angle });
    return along(x, y);
  };
  if (!cord) {
    for (let d = spacing / 2; d < len - clear && out.length < max; d += spacing) at(d, Infinity);
    return out;
  }
  let last = -Infinity;
  for (let d = spacing / 2; d < len - clear && out.length < max; d = last + spacing) {
    last = at(d, out.length > 0 ? last + link : Infinity);
  }
  if (len >= link && last + link / 2 < len && out.length < max) at(len - link / 2, out.length > 0 ? last + link : Infinity);
  return out;
}
