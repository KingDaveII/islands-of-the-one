import type Phaser from 'phaser';
import { ITEM_ICON_TEXTURE } from './sheets.js';

/** ART's item icons are 16 × 16 UI px (`item-icons.json` `cell`), drawn at 1 UI px per px, untinted. */
export const ITEM_ICON = 16;

/** Whether ART's item-icon sheet has a cell for this item id (the sheet loaded and its frames registered). */
export function hasItemIcon(scene: Phaser.Scene, itemId: string): boolean {
  return scene.textures.exists(ITEM_ICON_TEXTURE) && scene.textures.get(ITEM_ICON_TEXTURE).has(itemId);
}

/**
 * Points an image at an item's 16 px cell with its top left at (x, y) (whole UI px), or hides it when the
 * item is null or the sheet has no cell for it. Returns whether the icon shows. Made for images a view keeps
 * from frame to frame (the HUD's consumable slots); `itemIconImage` makes a fresh one.
 */
export function showItemIcon(img: Phaser.GameObjects.Image, itemId: string | null, x: number, y: number): boolean {
  if (itemId === null || !hasItemIcon(img.scene, itemId)) {
    img.setVisible(false);
    return false;
  }
  if (img.texture.key !== ITEM_ICON_TEXTURE || img.frame.name !== itemId) img.setTexture(ITEM_ICON_TEXTURE, itemId);
  img.setOrigin(0, 0).setPosition(Math.round(x), Math.round(y)).setVisible(true);
  return true;
}

/** A new image of an item's 16 px cell, top left at (x, y), or null when the sheet has no cell for the item. */
export function itemIconImage(scene: Phaser.Scene, x: number, y: number, itemId: string): Phaser.GameObjects.Image | null {
  if (!hasItemIcon(scene, itemId)) return null;
  return scene.add.image(Math.round(x), Math.round(y), ITEM_ICON_TEXTURE, itemId).setOrigin(0, 0);
}
