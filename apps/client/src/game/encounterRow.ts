import { measureText, silkscreenFont } from '@iot/shared';
import { encounterLabel } from './encounter.js';

/**
 * Where the start screen's ENCOUNTER row puts its parts (UI px; pure, so the
 * fit is tested in node): the name where the seed row has its field, NEXT
 * where the seed row has NEW SEED, and, while the pad is the device, the
 * D-pad's two glyphs flanking NEXT: left on its left, right on its right, so
 * the place says the direction (ART, #344; #350). At 1x the two cells look
 * alike side by side; apart, with the button between them, they do not need
 * to be told apart.
 */

/** The name's left edge and NEXT's, from the screen's centre (the seed row's field and NEW SEED). */
const NAME_DX = -79;
const NEXT_DX = 50;
/** Between NEXT and each glyph. */
export const ENCOUNTER_GLYPH_GAP = 6;
/** The least room between the widest name and the left glyph: the gap a hint row leaves between two of its items. */
export const ENCOUNTER_NAME_CLEARANCE = 2;

export interface EncounterRowLayout {
  /** The name's left edge. */
  nameX: number;
  /** NEXT's left edge. */
  nextX: number;
  /** The left glyph's left edge: its cell ends `ENCOUNTER_GLYPH_GAP` before NEXT. */
  leftGlyphX: number;
  /** The right glyph's left edge: `ENCOUNTER_GLYPH_GAP` after NEXT. */
  rightGlyphX: number;
}

/** The row's x positions round the centre `cx`, for a NEXT button `nextWidth` wide and glyph cells `glyph` wide. */
export function encounterRowLayout(cx: number, nextWidth: number, glyph: number): EncounterRowLayout {
  const nextX = cx + NEXT_DX;
  return {
    nameX: cx + NAME_DX,
    nextX,
    leftGlyphX: nextX - ENCOUNTER_GLYPH_GAP - glyph,
    rightGlyphX: nextX + nextWidth + ENCOUNTER_GLYPH_GAP,
  };
}

/**
 * The centre of the start screen's hint panel (UI px): `cx` (right of the Kindled on the shore), moved left just
 * enough that a panel `width` wide keeps `margin` px from the screen's right edge at `screenW` (#351: the key line
 * with the arrows' part is wider than twice the room right of `cx`).
 */
export function hintPanelCentre(cx: number, width: number, screenW: number, margin = 2): number {
  return Math.min(cx, screenW - margin - Math.ceil(width / 2));
}

/** The widest of the encounter `names` as the row writes them in the label font (UI px); nothing for none. */
export function widestEncounterName(names: readonly string[]): { name: string; width: number } {
  let widest = { name: '', width: 0 };
  for (const name of names) {
    const width = measureText(silkscreenFont, encounterLabel(name));
    if (width > widest.width) widest = { name, width };
  }
  return widest;
}
