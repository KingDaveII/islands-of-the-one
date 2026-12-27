import type Phaser from 'phaser';
import type { Hint } from '../game/gamepad.js';
import { Palette } from '../palette.js';
import { GLYPH_SIZE } from './glyphCells.js';
import { hintItemGap, hintItems, type HintItem } from './hintItems.js';
import { GLYPH_TEXTURE } from './sheets.js';
import { body, label, type FontSize, type Text } from './text.js';
import { panel } from './ui.js';

export { glyphs, hintItems, word, type HintItem } from './hintItems.js';

/**
 * A row of key hints: controller glyph cells (tinted with the UI ink) and,
 * for a binding the sheet has no cell for, its text label; plain words can
 * sit between them. 1× beside body text (HUD, prompts), 2× on the controls
 * screen. Nothing here reads input: callers pass the hint (gamepad.ts). The
 * items themselves, and a row's width without a canvas, are hintItems.ts.
 */
export interface HintRowOptions {
  /** Whole-pixel scale of the glyphs (1 or 2). */
  scale?: 1 | 2;
  /** Tint of the glyphs and color of fallback labels. Default the UI ink. */
  tint?: number;
  /** Color of plain words. Default the muted UI ink. */
  wordColor?: number;
  /** A plain panel behind the row (for prompts drawn over the world). */
  backdrop?: boolean;
  /**
   * Write a binding the sheet has no cell for at 1× (Silkscreen 8) whatever the glyphs' scale, this far under the
   * row's top. The controls screen's rule (ART, #567; readability.md §6): its glyphs are 2×, a word never is.
   * Without it a fallback label takes the glyphs' scale, 2 px (times the scale) under the top.
   */
  labelY?: number;
}

const BACKDROP_PAD = 3;

export class HintRow {
  readonly container: Phaser.GameObjects.Container;
  private readonly scale: 1 | 2;
  private readonly tint: number;
  private readonly wordColor: number;
  private readonly backdrop: Phaser.GameObjects.Graphics | null;
  private readonly labelY: number | null;
  private key = '';
  private w = 0;
  private h: number;

  constructor(
    private readonly scene: Phaser.Scene,
    opts: HintRowOptions = {},
  ) {
    this.scale = opts.scale ?? 1;
    this.tint = opts.tint ?? Palette.uiInk;
    this.wordColor = opts.wordColor ?? Palette.uiInkMuted;
    this.labelY = opts.labelY ?? null;
    this.h = GLYPH_SIZE * this.scale;
    this.container = scene.add.container(0, 0);
    this.backdrop = opts.backdrop ? scene.add.graphics() : null;
    if (this.backdrop) this.container.add(this.backdrop);
  }

  /** Width and height of the row in game px (including the backdrop's padding). */
  get width(): number {
    return this.w;
  }
  get height(): number {
    return this.h;
  }

  /** The row for one action's hint. */
  setHint(hint: Hint): this {
    return this.setItems(hintItems(hint));
  }

  /** The row for a mixed list of glyphs and words; rebuilt only when it changes. */
  setItems(items: HintItem[]): this {
    const key = JSON.stringify(items);
    if (key === this.key) return this;
    this.key = key;
    for (const child of this.container.list.slice()) if (child !== this.backdrop) child.destroy();
    const s = this.scale;
    const pad = this.backdrop ? BACKDROP_PAD : 0;
    const glyph = GLYPH_SIZE * s;
    let x = pad;
    let prev: HintItem | null = null;
    for (const item of items) {
      // 2 px between neighbours; a written-out key stands 4 px of ink clear of its verb (hintItems.ts).
      if (prev) x += hintItemGap(prev, item) * s;
      prev = item;
      let obj: Phaser.GameObjects.Image | Text;
      if ('cell' in item) {
        obj = this.scene.add.image(x, pad, GLYPH_TEXTURE, item.cell).setOrigin(0, 0).setScale(s).setTint(this.tint);
        x += glyph;
      } else if (item.font === 'body') {
        obj = body(this.scene, x, pad + 2 * s, item.text, item.color ?? this.wordColor);
        x += Math.round(obj.displayWidth);
      } else {
        const size: FontSize = this.labelY === null && s === 2 ? 16 : 8;
        obj = label(this.scene, x, pad + (this.labelY ?? 2 * s), item.text, item.color ?? this.tint, size);
        x += Math.round(obj.displayWidth);
      }
      this.container.add(obj);
    }
    this.w = (items.length ? x : 0) + pad;
    this.h = glyph + pad * 2;
    if (this.backdrop) {
      this.backdrop.clear();
      if (items.length) panel(this.backdrop, 0, 0, this.w, this.h, { plain: true });
    }
    return this;
  }

  /** Place the row so its anchor (ox/oy: 0 left/top, 0.5 center, 1 right/bottom) lands on whole pixels. */
  place(x: number, y: number, ox = 0, oy = 0): this {
    this.container.setPosition(Math.round(x - this.w * ox), Math.round(y - this.h * oy));
    return this;
  }

  setVisible(visible: boolean): this {
    this.container.setVisible(visible);
    return this;
  }

  destroy(): void {
    this.container.destroy(true);
  }
}
