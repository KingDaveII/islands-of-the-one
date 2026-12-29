import { isSolidTile, TILE_WORLD_PX, type TileTemplate } from '@iot/shared';
import type { Rect } from '../game/view.js';

/**
 * The line a banner stands on (docs/design/readability.md §4, "A banner stands over floor", ART on #593; built in
 * #595). A banner is dark ink with nothing under it, so it needs the pale floor: over a wall face it is about 2:1,
 * over a wall top or outside the room it is the ground's own colour. When a banner starts, if anything but floor
 * lies under its word or its sub line, it takes the nearest line to its usual one where floor lies under both; if
 * the view has none, it keeps the usual one. Chosen once per banner; no chip, rim or colour change.
 *
 * Pure: the scene gives the texts' boxes and the room; nothing here reads Phaser.
 */

/** The world camera as the UI grid sees it: the view's top left on the canvas (device px), its zoom, and the UI zoom. */
export interface BannerView {
  /** The world view's top left on the canvas, device px (`WorldFit.x`, `.y`). */
  x: number;
  y: number;
  /** Device px per world px, and per UI px. */
  zW: number;
  zU: number;
  /** The world camera's scroll, world px. */
  scrollX: number;
  scrollY: number;
}

/** A rectangle of the UI grid (UI px) as the world px under it. The inverse of the scene's `toUi`. */
export function uiRectToWorld(r: Rect, view: BannerView): Rect {
  const k = view.zU / view.zW;
  return {
    x: view.scrollX + (r.x * view.zU - view.x) / view.zW,
    y: view.scrollY + (r.y * view.zU - view.y) / view.zW,
    w: r.w * k,
    h: r.h * k,
  };
}

/**
 * Whether floor lies under the whole of a world px rectangle: every cell it touches is an open cell of the room
 * (`.`, `P`, `S`, `C`: what the tile rule draws as floor). A wall, a pillar, a door (open or shut: it draws its own
 * dark piece) and everything outside the room are not floor. A floor cell's wall shade, and a prop or a body
 * standing on it, do not make it something else. An empty rectangle has nothing under it and is over floor.
 */
export function floorUnder(room: TileTemplate, world: Rect): boolean {
  if (world.w <= 0 || world.h <= 0) return true;
  const c0 = Math.floor(world.x / TILE_WORLD_PX);
  const r0 = Math.floor(world.y / TILE_WORLD_PX);
  const c1 = Math.ceil((world.x + world.w) / TILE_WORLD_PX) - 1;
  const r1 = Math.ceil((world.y + world.h) / TILE_WORLD_PX) - 1;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (isSolidTile(room, c, r)) return false;
  return true;
}

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether a rectangle is whole inside the view's frame and under none of the blocked ones (HUD panels, touch controls). */
export function freeOnScreen(r: Rect, frame: Rect, blocked: readonly Rect[]): boolean {
  if (r.x < frame.x || r.y < frame.y || r.x + r.w > frame.x + frame.w || r.y + r.h > frame.y + frame.h) return false;
  return !blocked.some((b) => b.w > 0 && b.h > 0 && overlaps(b, r));
}

export interface BannerLineQuery {
  /** The usual line: UI px below the top of the view. */
  usual: number;
  /** The last line worth asking about (the view's height, UI px); lines run from 0. */
  last: number;
  /** The banner's boxes (its word, and its sub line when it has one) standing on a line, UI px. */
  boxes: (line: number) => readonly Rect[];
  /** Whether floor lies under the whole of a box. */
  floor: (box: Rect) => boolean;
  /** Whether a box is whole on the screen and under no HUD panel: asked only of a line the banner would move to. */
  free: (box: Rect) => boolean;
}

/**
 * The banner's line. The usual one while floor lies under every box there (nothing else is asked of it: it is where
 * the banner has always stood). Otherwise the nearest whole line, upwards or downwards, where floor lies under every
 * box and every box is `free`; of two equally near, the upper (the banner belongs to the top of the view, and the
 * lower one is nearer the fight). With no such line in the view, the usual one.
 */
export function bannerLine(q: BannerLineQuery): number {
  const usual = Math.round(q.usual);
  if (q.boxes(usual).every((b) => q.floor(b))) return usual;
  const fits = (line: number): boolean => q.boxes(line).every((b) => q.floor(b) && q.free(b));
  for (let d = 1; usual - d >= 0 || usual + d <= q.last; d++) {
    if (usual - d >= 0 && fits(usual - d)) return usual - d;
    if (usual + d <= q.last && fits(usual + d)) return usual + d;
  }
  return usual;
}
