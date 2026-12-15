import type Phaser from 'phaser';
import { pickupBareSheetName, pickupSheetName, type SpriteSheet } from '@iot/shared';
import { SUB } from '@iot/sim';
import type { PlacedLook, PlacedPickup } from '../game/pickupView.js';
import { DEPTH } from './depth.js';
import { bodyDepth } from './feet.js';
import { pickupFrameAt } from './pickupSprites.js';
import { propShadowSizes, type ShadowSize } from './propShadow.js';
import { snapToArt } from './scale.js';
import { optionalSheet, texturePixels } from './spriteSheets.js';

/**
 * The placed Pickups of a room (docs/design/readability.md §2f, sprites.md §4
 * "The Glowing Shell pickup"; ART on #359, #377): a thing that stands in its
 * cell until it is taken, then its bare cell. Not the Sparkglass that flies
 * out of a Husk (pickupSprites.ts).
 *
 * - **Standing:** the sheet `prop-<definition id>` (`pickupSheetName`), its
 *   origin on the centre of the placement's cell in whole world px, `idle`
 *   looping on the client clock, y-sorted with the bodies like a chest
 *   (`bodyDepth`), with the engine's grounding shadow by the prop rule
 *   (`draw` answers it; world.ts draws it). The look never changes with
 *   reach: no highlight, no bob, no mark.
 * - **Bare:** `prop-<definition id>-bare` on the same point, part of the
 *   floor: under the decals, the shadows and every body (`DEPTH.bareCell`),
 *   and **no shadow** (the prop rule would give it one; this skips it).
 *
 * The change from one to the other is one frame: the texture is swapped, with
 * no fade, shrink or puff. Both sheets are optional: one that is not on disk
 * draws nothing.
 */

/** The sheet a placed pickup draws from, by its look. */
export function placedSheetName(id: string, look: PlacedLook): string {
  return look === 'standing' ? pickupSheetName(id) : pickupBareSheetName(id);
}

/** The depth of a placed pickup at sim y `simY` (sim units): with the bodies by its base while it stands, in the floor once bare. */
export function placedDepth(look: PlacedLook, simY: number): number {
  return look === 'standing' ? bodyDepth({ kind: 'prop' }, simY / SUB) : DEPTH.bareCell;
}

/** Whether a look gets the engine's grounding shadow: the standing thing does, the bare cell never. */
export function placedHasShadow(look: PlacedLook): boolean {
  return look === 'standing';
}

/** A grounding shadow to draw: its centre in whole world px and its size. */
export interface PlacedShadow {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedFrame {
  id: string;
  look: PlacedLook;
  sheet: string;
  frame: string;
  /** The shadow drawn under it this frame, world px (0 × 0: none). */
  shadow: ShadowSize;
}

const key = (p: PlacedPickup): string => `${p.id}@${p.x},${p.y}`;

export class PlacedPickupSprites {
  private readonly images = new Map<string, { image: Phaser.GameObjects.Image; sheet: string }>();
  private readonly sheets = new Map<string, SpriteSheet | undefined>();
  private readonly shadows = new Map<string, Map<string, ShadowSize>>();
  private shown: PlacedFrame[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {}

  private sheet(name: string): SpriteSheet | undefined {
    if (!this.sheets.has(name)) this.sheets.set(name, optionalSheet(name));
    return this.sheets.get(name);
  }

  /** The shadow of a sheet's frame by the prop rule, read from its pixels once; 0 × 0 until they can be read. */
  private shadow(name: string, sheet: SpriteSheet, frame: string): ShadowSize {
    let sizes = this.shadows.get(name);
    if (!sizes) {
      const img = texturePixels(this.scene, name);
      if (img) {
        sizes = propShadowSizes(sheet, img);
        this.shadows.set(name, sizes);
      }
    }
    return sizes?.get(frame) ?? { w: 0, h: 0 };
  }

  /** Poses every placed pickup of the room; answers the grounding shadows to draw under the standing ones. */
  draw(things: readonly PlacedPickup[], timeMs: number): PlacedShadow[] {
    const out: PlacedShadow[] = [];
    const seen = new Set<string>();
    this.shown = [];
    for (const p of things) {
      const name = placedSheetName(p.id, p.look);
      const sheet = this.sheet(name);
      if (!sheet?.anims.idle) continue;
      const k = key(p);
      seen.add(k);
      const frame = pickupFrameAt(sheet, timeMs);
      let entry = this.images.get(k);
      if (!entry) {
        const image = this.scene.add.image(0, 0, name, frame);
        this.layer.add(image);
        entry = { image, sheet: name };
        this.images.set(k, entry);
      } else if (entry.sheet !== name) {
        // Taken: the bare sheet in the same place, in this frame.
        entry.image.setTexture(name, frame);
        entry.sheet = name;
      }
      if (entry.image.frame.name !== frame) entry.image.setFrame(frame);
      const x = snapToArt(p.x / SUB);
      const y = snapToArt(p.y / SUB);
      entry.image.setPosition(x, y).setDepth(placedDepth(p.look, p.y));
      const shadow = placedHasShadow(p.look) ? this.shadow(name, sheet, frame) : { w: 0, h: 0 };
      if (shadow.w > 0) out.push({ x, y, ...shadow });
      this.shown.push({ id: p.id, look: p.look, sheet: name, frame, shadow });
    }
    for (const [k, entry] of this.images) {
      if (seen.has(k)) continue;
      // Gone with the room, or out of this Kindled's world: drop the image.
      entry.image.destroy();
      this.images.delete(k);
    }
    return out;
  }

  /** What is drawn this render frame (playtests). */
  frames(): PlacedFrame[] {
    return this.shown;
  }
}
