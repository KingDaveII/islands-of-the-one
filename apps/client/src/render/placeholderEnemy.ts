import type { EnemyKind } from '@iot/sim';
import { Palette } from '../palette.js';

/**
 * The engine's stand-in for an enemy that has no sprite sheet yet
 * (docs/tasks/enemy-families-plan.md §2 rule 8): a small figure in palette
 * tokens and whole world pixels, drawn until ART's sheet lands and takes its
 * place with no other change (characters.ts picks the sheet when the kind has
 * one). It is not art: it only has to read as "a light raider with a pouch",
 * show the telegraph in the reserved pink and the hit in the reserved white
 * like every enemy, and show at a glance whether the pouch holds stolen
 * Sparkglass.
 */

/** One filled rectangle of a placeholder, world px relative to the point between its feet (y up is negative). */
export interface PlaceholderRect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
}

export interface PlaceholderLook {
  /** Facing west: the figure is mirrored about its feet. */
  flip: boolean;
  /** Winding up: the body in the telegraph pink, one arm out. */
  telegraph: boolean;
  /** The 1-2 frame hit flash: everything signal-hit white. */
  flash: boolean;
  /** It carries stolen Sparkglass: the pouch is lit. */
  carrying: boolean;
}

interface Ink {
  outline: number;
  body: number;
  shade: number;
  face: number;
  eye: number;
  belt: number;
}

const NORMAL: Ink = {
  outline: Palette.raiderOutline,
  body: Palette.raiderBody,
  shade: Palette.raiderShade,
  face: Palette.raiderFace,
  eye: Palette.raiderEye,
  belt: Palette.raiderBelt,
};
const TELEGRAPH: Ink = {
  outline: Palette.telegraphDark,
  body: Palette.telegraph,
  shade: Palette.telegraphDark,
  face: Palette.telegraphDark,
  eye: Palette.telegraph,
  belt: Palette.telegraphDark,
};
const FLASH: Ink = {
  outline: Palette.hit,
  body: Palette.hit,
  shade: Palette.hit,
  face: Palette.hit,
  eye: Palette.hit,
  belt: Palette.hit,
};

/** The Scratcher's stand-in, facing east: 16 × 27 world px, a hooded figure with a pouch at the hip. */
function scratcher(look: PlaceholderLook): PlaceholderRect[] {
  const ink = look.flash ? FLASH : look.telegraph ? TELEGRAPH : NORMAL;
  const pouch = look.flash ? Palette.hit : look.carrying ? Palette.spark : ink.shade;
  const pouchCore = look.flash ? Palette.hit : look.carrying ? Palette.sparkDeep : ink.shade;
  const rects: PlaceholderRect[] = [
    // Legs, then the body and the hood, each over its 1 px outline.
    { x: -5, y: -4, w: 4, h: 4, color: ink.outline },
    { x: 1, y: -4, w: 4, h: 4, color: ink.outline },
    { x: -7, y: -17, w: 14, h: 14, color: ink.outline },
    { x: -6, y: -16, w: 12, h: 12, color: ink.body },
    { x: 1, y: -16, w: 5, h: 12, color: ink.shade },
    { x: -6, y: -9, w: 12, h: 2, color: ink.belt },
    { x: -6, y: -27, w: 12, h: 11, color: ink.outline },
    { x: -5, y: -26, w: 10, h: 9, color: ink.body },
    // The face in the hood's shadow, looking the way it faces.
    { x: -1, y: -23, w: 6, h: 4, color: ink.face },
    { x: 0, y: -22, w: 1, h: 1, color: ink.eye },
    { x: 3, y: -22, w: 1, h: 1, color: ink.eye },
    // The pouch at the hip, behind it: lit while it holds what it took.
    { x: -10, y: -10, w: 6, h: 6, color: ink.outline },
    { x: -9, y: -9, w: 4, h: 4, color: pouch },
    { x: -8, y: -8, w: 2, h: 2, color: pouchCore },
  ];
  if (look.telegraph && !look.flash) {
    // The Snatch's wind-up: one arm out ahead.
    rects.push({ x: 6, y: -15, w: 7, h: 4, color: ink.outline }, { x: 6, y: -14, w: 6, h: 2, color: ink.body });
  }
  return rects;
}

const DRAWERS: Partial<Record<EnemyKind, (look: PlaceholderLook) => PlaceholderRect[]>> = { scratcher };

/** True for a kind the engine draws a stand-in for. */
export function hasPlaceholder(kind: EnemyKind): boolean {
  return DRAWERS[kind] !== undefined;
}

/** A kind's stand-in as rectangles in draw order, mirrored when it faces west; empty for a kind with none. */
export function placeholderRects(kind: EnemyKind, look: PlaceholderLook): PlaceholderRect[] {
  const rects = DRAWERS[kind]?.(look) ?? [];
  return look.flip ? rects.map((r) => ({ ...r, x: -r.x - r.w })) : rects;
}

/** How far a stand-in rises over the line it stands on, world px (for the marks that float over it). */
export function placeholderLift(kind: EnemyKind): number {
  const rects = placeholderRects(kind, { flip: false, telegraph: false, flash: false, carrying: false });
  return rects.length === 0 ? 0 : -Math.min(...rects.map((r) => r.y));
}
