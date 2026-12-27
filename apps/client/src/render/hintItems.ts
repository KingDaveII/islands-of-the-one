import { glyphOf, measureText, silkscreenFont, tiny5Font, type BitmapFont } from '@iot/shared';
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
 * A written-out key (a binding the sheet has no cell for, in Silkscreen) stands this many px of clear ground from
 * the word after it, ink to ink, at 1x: the same 4 px two written keys keep between them (readability.md §6, #580).
 */
export const WRITTEN_KEY_CLEAR = 4;

const fontOf = (item: { font?: 'label' | 'body' }): BitmapFont => (item.font === 'body' ? tiny5Font : silkscreenFont);

/** The empty columns of `text`'s advance before its first ink (`end` false) or after its last (`end` true). */
function bearing(font: BitmapFont, text: string, end: boolean): number {
  const chars = Array.from(text);
  if (end) chars.reverse();
  let w = 0;
  for (const ch of chars) {
    const g = glyphOf(font, ch);
    if (!g) continue;
    if (g.w > 0) return w + (end ? g.adv - g.xo - g.w : g.xo);
    w += g.adv;
  }
  return w;
}

/**
 * The room between two neighbours of a row, at 1x: `HINT_ITEM_GAP`, and more after a written-out key whose next
 * item is a plain word, so that their inks stand `WRITTEN_KEY_CLEAR` apart (Silkscreen's letters carry 1 px each
 * side and Tiny5's none before, so 2 px left "RIGHT" 3 px from "switch", closer than it stood to "LEFT").
 */
export function hintItemGap(prev: HintItem, next: HintItem): number {
  if ('cell' in prev || 'cell' in next || prev.font === 'body' || next.font !== 'body') return HINT_ITEM_GAP;
  const clear = bearing(fontOf(prev), prev.text, true) + bearing(fontOf(next), next.text, false);
  return Math.max(HINT_ITEM_GAP, WRITTEN_KEY_CLEAR - clear);
}

/**
 * How wide a 1x `HintRow` without a backdrop draws `items` (UI px): a glyph cell each, a word at its advance in its
 * font, `hintItemGap` between two items; nothing for none. `HintRow` measures the drawn text itself;
 * startHints.test.ts holds this to the spans `tools/screenshots-351.mjs` reads off the drawn start screen.
 */
export function hintRowWidth(items: readonly HintItem[]): number {
  let w = 0;
  items.forEach((item, i) => {
    const prev = items[i - 1];
    if (prev) w += hintItemGap(prev, item);
    w += 'cell' in item ? GLYPH_SIZE : measureText(fontOf(item), item.text);
  });
  return w;
}
