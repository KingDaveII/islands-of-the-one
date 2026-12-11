import type Phaser from 'phaser';
import { ITEMS, itemIconsSheet } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { RUN_HUD_HINT_H, RUN_HUD_INSET, RUN_HUD_ITEM, RUN_HUD_PAD, runHudRects } from '../game/runHud.js';
import { Palette } from '../palette.js';
import { ITEM_ICON, showItemIcon } from './itemIcon.js';
import { ITEM_SLOT, itemSlot } from './ui.js';
import { ITEM_ICON_TEXTURE } from './sheets.js';

/** A Graphics that records its fills, one rectangle per fillRect, with the fill colour in effect. */
function recorder(): { g: Phaser.GameObjects.Graphics; fills: { x: number; y: number; w: number; h: number; color: number }[] } {
  const fills: { x: number; y: number; w: number; h: number; color: number }[] = [];
  let color = -1;
  const g = {
    fillStyle(c: number) {
      color = c;
      return g;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ x, y, w, h, color });
      return g;
    },
  };
  return { g: g as unknown as Phaser.GameObjects.Graphics, fills };
}

/** What is drawn at one pixel: the last fill covering it. */
const at = (fills: ReturnType<typeof recorder>['fills'], px: number, py: number): number | undefined =>
  fills.filter((f) => px >= f.x && px < f.x + f.w && py >= f.y && py < f.y + f.h).at(-1)?.color;

describe('the consumable slot (#270)', () => {
  it('holds ART\'s 16 px item icon exactly inside its outline and frame', () => {
    expect(ITEM_SLOT).toBe(RUN_HUD_ITEM);
    for (const c of itemIconsSheet.cells) expect([c.w, c.h], c.name).toEqual([ITEM_ICON, ITEM_ICON]);
    expect(ITEM_SLOT - 4).toBe(ITEM_ICON);
  });

  it('is lit (hollow-below inside) while it holds some and sunken (hollow-deep) when empty, as on the review board', () => {
    const lit = recorder();
    itemSlot(lit.g, 10, 20, { empty: false, ready: false });
    const sunk = recorder();
    itemSlot(sunk.g, 10, 20, { empty: true, ready: false });
    expect(at(lit.fills, 10, 20)).toBe(Palette.uiOutline);
    expect(at(lit.fills, 12, 22)).toBe(Palette.uiBevel);
    expect(at(lit.fills, 12 + ITEM_ICON - 1, 22 + ITEM_ICON - 1)).toBe(Palette.uiBevel);
    expect(at(lit.fills, 11, 21)).toBe(Palette.uiBevelLight);
    expect(at(sunk.fills, 12, 22)).toBe(Palette.uiPanel);
    expect(at(sunk.fills, 11, 21)).toBe(Palette.uiBevel);
  });

  it('lights its frame in focus while a Ration heals', () => {
    const r = recorder();
    itemSlot(r.g, 0, 0, { empty: false, ready: true });
    expect(at(r.fills, 1, 1)).toBe(Palette.uiFocus);
    expect(at(r.fills, 2, 2)).toBe(Palette.uiBevel);
  });

  it('draws the same two states at 24 px for the rack panel, its outline and frame around the bigger inside (#285)', () => {
    const lit = recorder();
    itemSlot(lit.g, 0, 0, { empty: false, ready: false }, 24);
    const sunk = recorder();
    itemSlot(sunk.g, 0, 0, { empty: true, ready: false }, 24);
    expect(at(lit.fills, 23, 23)).toBe(Palette.uiOutline);
    expect(at(lit.fills, 22, 22)).toBe(Palette.uiBevelLight);
    expect(at(lit.fills, 21, 21)).toBe(Palette.uiBevel);
    expect(at(lit.fills, 24, 24)).toBeUndefined();
    expect(at(sunk.fills, 21, 21)).toBe(Palette.uiPanel);
    expect(at(sunk.fills, 22, 22)).toBe(Palette.uiBevel);
  });

  it('has a sheet icon for every consumable', () => {
    const cells = new Set(itemIconsSheet.cells.map((c) => c.name));
    const consumables = ITEMS.filter((i) => i.kind === 'consumable');
    expect(consumables.map((i) => i.id)).toContain('ration');
    for (const item of consumables) expect(cells, item.id).toContain(item.id);
  });

  it('fits in the HUD\'s top-left panel with the key hint row under it', () => {
    const { tl } = runHudRects({ x: 0, y: 0, w: 480, h: 270 }, { hp: 12, room: 40, spark: 8, abilities: 3 });
    const rowY = RUN_HUD_INSET + RUN_HUD_PAD + 11;
    expect(rowY + RUN_HUD_ITEM + 1 + RUN_HUD_HINT_H + RUN_HUD_PAD).toBeLessThanOrEqual(tl.y + tl.h);
  });
});

describe('showItemIcon', () => {
  /** An image over a scene whose item-icon texture has the given frames. */
  function fakeImage(frames: string[]) {
    const state = { key: '', frame: '', x: NaN, y: NaN, visible: true };
    const texture = { has: (f: string) => frames.includes(f) };
    const img = {
      scene: { textures: { exists: (k: string) => k === ITEM_ICON_TEXTURE, get: () => texture } },
      get texture() {
        return { key: state.key };
      },
      get frame() {
        return { name: state.frame };
      },
      setTexture(k: string, f: string) {
        state.key = k;
        state.frame = f;
        return img;
      },
      setOrigin() {
        return img;
      },
      setPosition(x: number, y: number) {
        state.x = x;
        state.y = y;
        return img;
      },
      setVisible(v: boolean) {
        state.visible = v;
        return img;
      },
    };
    return { img: img as unknown as Phaser.GameObjects.Image, state };
  }

  it('shows the item\'s sheet cell on whole pixels', () => {
    const { img, state } = fakeImage(['ration']);
    expect(showItemIcon(img, 'ration', 12.4, 7.6)).toBe(true);
    expect(state).toEqual({ key: ITEM_ICON_TEXTURE, frame: 'ration', x: 12, y: 8, visible: true });
  });

  it('hides for no item or an item the sheet has no cell for', () => {
    const { img, state } = fakeImage(['ration']);
    expect(showItemIcon(img, null, 0, 0)).toBe(false);
    expect(state.visible).toBe(false);
    expect(showItemIcon(img, 'no-such-item', 0, 0)).toBe(false);
    expect(state.visible).toBe(false);
  });
});
