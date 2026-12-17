import type Phaser from 'phaser';
import type { AtlasRect, SpriteSheet } from '@iot/shared';
import type { EnemyFamily, EnemyState } from '@iot/sim';
import { Palette } from '../palette.js';
import { circlePixels, plusPixels, standDownMark, type Px } from './pixelShapes.js';
import { plot } from './pixels.js';
import type { Rgba } from './propShadow.js';

/**
 * The marks the engine draws over an enemy (world px, the overlay layer:
 * above the sprites, under the damage numbers): the poise bar of a hostile
 * one, the stand-down mark of a non-hostile one (docs/design/readability.md
 * §2d). Never both: `hostile` picks, every frame from the sim state, so the
 * mark comes and goes in one frame when it flips. And the spawn-in every
 * enemy has before its body shows (§2e rule 5).
 */
type G = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };

/** What the marks need of an enemy's kind: its full shell layers and core. */
export interface MarkParams {
  shell: readonly number[];
  core: number;
}

/** True for an enemy that is not hostile (EF-5: `hostile: false`; hostile is the field's absence). */
export function standsDown(h: Pick<EnemyState, 'hostile'>): boolean {
  return h.hostile === false;
}

/**
 * True for a family whose spawn-in shows the `husk-core` dot at the ring's centre: the Husks alone (it is their core
 * showing before the shell closes). A kind of another family gets the ring and nothing in its place
 * (docs/design/readability.md §2e rule 5); what its own spawn-in looks like is its sheet's `spawn` row.
 */
export function spawnShowsCore(family: EnemyFamily): boolean {
  return family === 'husk';
}

/** The spawn-in's core dot: a plus of 5 px, the centre and its four edge neighbours, what `disc(r=1)` draws (§2e rule 5). */
export const SPAWN_CORE: readonly Px[] = plusPixels(3);

/**
 * The ring round the spawn-in's core dot: the plus's 8 outside neighbours, the four tips two px out and the four
 * diagonals. With the plus, a diamond 5 px across, 13 px in all (§2e rule 5).
 */
export const SPAWN_CORE_RING: readonly Px[] = [
  [0, -2],
  [-1, -1],
  [1, -1],
  [-2, 0],
  [2, 0],
  [-1, 1],
  [1, 1],
  [0, 2],
];

/**
 * An enemy's spawn-in (world px): the `hollow-dusk` ring shrinking from `grow` px outside its radius onto it as
 * `f` goes 0 to 1, and in the second half, for a Husk, the core dot at the centre: the 5 px `husk-core` plus inside
 * a closed `hollow-deep` ring of 8 px, solid, a lit plus in a dark edge as a sheet's core is in its ring, so it reads
 * on the pale floor and on the sheet's pale `spawn` frame (docs/design/readability.md §1, Husk cores, and §2e rule 5).
 */
export function drawSpawnIn(g: G, family: EnemyFamily, f: number, pos: Point, radius: number, grow: number): void {
  plot(g, circlePixels(Math.max(1, Math.round(radius + (1 - f) * grow))), pos.x, pos.y, Palette.floorEdge);
  if (f > 0.5 && spawnShowsCore(family)) {
    plot(g, SPAWN_CORE_RING, pos.x, pos.y, Palette.coreRing);
    plot(g, SPAWN_CORE, pos.x, pos.y, Palette.core);
  }
}

/** The stand-down mark's bottom row is this many world px above the sprite's top opaque row (§2d). */
export const STAND_DOWN_GAP = 3;

/** The first row of a frame with an opaque pixel, counted from the frame's top; null for an empty frame. */
export function topOpaqueRow(img: Rgba, frame: AtlasRect): number | null {
  const x1 = Math.min(img.width, frame.x + frame.w);
  const y1 = Math.min(img.height, frame.y + frame.h);
  for (let y = frame.y; y < y1; y++) {
    for (let x = frame.x; x < x1; x++) {
      if ((img.data[(y * img.width + x) * 4 + 3] ?? 0) !== 0) return y - frame.y;
    }
  }
  return null;
}

/**
 * How far a sheet's body rises over its origin (the line under the soles),
 * by animation, in sheet px = world px: the origin's row less the highest
 * opaque row of the animation's frames. One number an animation, not one a
 * frame, so a mark placed by it holds still while the animation plays. An
 * animation with no opaque pixel is left out.
 */
export function sheetLifts(sheet: SpriteSheet, img: Rgba): Map<string, number> {
  const out = new Map<string, number>();
  for (const [name, anim] of Object.entries(sheet.anims)) {
    let top: number | null = null;
    for (const f of anim.frames) {
      const rect = sheet.frames[f]?.frame;
      const row = rect ? topOpaqueRow(img, rect) : null;
      if (row !== null && (top === null || row < top)) top = row;
    }
    if (top !== null) out.set(name, sheet.meta.origin.y - top);
  }
  return out;
}

/**
 * Where the stand-down mark goes (the point `standDownMark` is built round:
 * its centre column, its bottom row): on the sprite's centre line, its
 * bottom row `STAND_DOWN_GAP` px above the sprite's top opaque row. `x` and
 * `feetY` are where the sprite stands (whole world px, without the flinch's
 * shake: the mark never moves), `lift` its body's height over that line.
 */
export function standDownMarkAt(x: number, feetY: number, lift: number): Point {
  return { x, y: feetY - lift - STAND_DOWN_GAP };
}

/** The stand-down mark at `at`: the chevron over its outline, solid, in the two non-signal tokens. */
export function drawStandDownMark(g: G, at: Point): void {
  const mark = standDownMark();
  plot(g, mark.outline, at.x, at.y, Palette.standDownOutline);
  plot(g, mark.fill, at.x, at.y, Palette.standDown);
}

/**
 * Poise bar (16×2 inside a 1 px outline), shown only once the enemy has taken
 * damage. Crack notch under 30%; broken (staggered or no shell left) gets a
 * lit outline: it marks the player's opening. World px over the body, `pos`
 * its centre and `radius` its radius in world px.
 */
export function drawPoiseBar(g: G, hp: MarkParams, h: EnemyState, pos: Point, radius: number, timeMs: number): void {
  const damaged = h.shell.some((v, i) => v < (hp.shell[i] ?? 0)) || h.core < hp.core;
  if (!damaged) return;
  const layer = h.shell.findIndex((v) => v > 0);
  const broken = layer < 0 || h.action === 'stagger' || h.action === 'held';
  const x = pos.x - 9;
  const top = pos.y - radius - 8 - (h.shell.length - 1) * 5;
  if (broken) {
    const on = Math.floor(timeMs / 150) % 2 === 0;
    const y = top + (h.shell.length - 1) * 5;
    g.fillStyle(Palette.uiPanel, 1).fillRect(x - 1, y - 1, 20, 6);
    g.fillStyle(on ? Palette.uiFocus : Palette.sparkDeep, 1).fillRect(x, y, 18, 4);
    g.fillStyle(Palette.uiPanel, 1).fillRect(x + 1, y + 1, 16, 2);
    return;
  }
  // One bar per shell layer, outermost on top; a broken layer is an empty track.
  h.shell.forEach((v, i) => {
    const y = top + i * 5;
    const frac = v / Math.max(1, hp.shell[i] ?? 1);
    g.fillStyle(Palette.uiOutline, 1).fillRect(x, y, 18, 4);
    g.fillStyle(Palette.poiseTrack, 1).fillRect(x + 1, y + 1, 16, 2);
    if (v <= 0) return;
    const w = Math.max(1, Math.round(16 * frac));
    g.fillStyle(Palette.poiseFill, 1).fillRect(x + 1, y + 1, w, 2);
    if (frac < 0.3 && w > 2) g.fillStyle(Palette.poiseTrack, 1).fillRect(x + 1 + w - 2, y + 1, 1, 1);
  });
}

/**
 * The mark over one enemy this frame: nothing while it spawns in; the
 * stand-down mark at `markAt` when it is not hostile (and no poise bar,
 * damaged or not); else its poise bar. Returns which was asked for
 * (`'poise'` also when the bar has nothing to show yet).
 */
export function drawEnemyMark(
  g: G,
  hp: MarkParams,
  h: EnemyState,
  pos: Point,
  radius: number,
  markAt: Point,
  timeMs: number,
): 'none' | 'standDown' | 'poise' {
  if (h.action === 'spawn') return 'none';
  if (standsDown(h)) {
    drawStandDownMark(g, markAt);
    return 'standDown';
  }
  drawPoiseBar(g, hp, h, pos, radius, timeMs);
  return 'poise';
}
