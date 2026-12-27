import { measureText, silkscreenFont, tiny5Font } from '@iot/shared';
import { familyLabels, type GlyphFamily, type Hint } from '../game/gamepad.js';
import { glyphCell, GLYPH_SIZE } from './glyphCells.js';

/**
 * What a row of key hints is made of (`HintRow` in hint.ts draws it): controller glyph cells and, for a binding the
 * sheet has no cell for, its text label; plain words can sit between them. Nothing here needs Phaser, so a row's
 * width is known, and tested, without a canvas (`hintRowWidth`).
 */
export type HintItem =
  | { cell: string }
  | { text: string; font?: 'label' | 'body'; color?: number };

/**
 * Items for a hint: the glyph cell of every binding, or its label when the sheet has none. Of the Touchpad and
 * Select bound together a pad's family draws one (`familyLabels`, #575), here, so every row and every width follows.
 */
export function hintItems(hint: Hint): HintItem[] {
  return familyLabels(hint.labels, hint.family).filter((l) => l !== '').map((l) => {
    const cell = glyphCell(l, hint.family);
    return cell ? { cell } : { text: l };
  });
}

/** Glyph items for binding labels in a family (a helper for rows mixing glyphs and words). */
export function glyphs(labels: string[], family: GlyphFamily): HintItem[] {
  return hintItems({ labels, family });
}

/** A plain word (Tiny5) for a mixed row. */
export const word = (text: string, color?: number): HintItem =>
  color === undefined ? { text, font: 'body' } : { text, font: 'body', color };

/** The room a `HintRow` leaves between two of its items, at 1x. */
export const HINT_ITEM_GAP = 2;

/**
 * How wide a 1x `HintRow` without a backdrop draws `items` (UI px): a glyph cell each, a word at its advance in its
 * font, `HINT_ITEM_GAP` between two items; nothing for none. `HintRow` measures the drawn text itself;
 * startHints.test.ts holds this to the spans `tools/screenshots-351.mjs` reads off the drawn start screen.
 */
export function hintRowWidth(items: readonly HintItem[]): number {
  let w = 0;
  items.forEach((item, i) => {
    if (i > 0) w += HINT_ITEM_GAP;
    w += 'cell' in item ? GLYPH_SIZE : measureText(item.font === 'body' ? tiny5Font : silkscreenFont, item.text);
  });
  return w;
}
