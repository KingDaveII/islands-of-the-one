import type { Device } from './activeDevice.js';

/**
 * The hand cursor over the pointer gear (#283, docs/design/controls.md §6):
 * the gear is drawn by the touch layer, not a Phaser interactive object, so it
 * gets no `useHandCursor`; the layer asks this every frame instead. Pure, so
 * it is tested without Phaser.
 */

/** What the layer knows this frame about the mouse and the gear. */
export interface GearHover {
  /** The active device: the hand only for the keyboard and mouse (a pad hides the cursor, a finger has none). */
  device: Device;
  /** The pointer is a finger (Phaser's `wasTouch`): never the hand. */
  wasTouch: boolean;
  /** The pointer is on the gear, and the gear shows. */
  onGear: boolean;
  /** The scene would take a click there now (`claim`; the holding's away card keeps its clicks). */
  takes: boolean;
  /** The scene shows the OS cursor at all (false in a run: the reticle is the cursor, controls.md §2). */
  allowed: boolean;
}

/** Whether the OS cursor is the hand over the gear this frame. */
export function gearHand(h: GearHover): boolean {
  return h.allowed && h.device === 'keyboard' && !h.wasTouch && h.onGear && h.takes;
}

/** The canvas whose CSS cursor is set (an `HTMLCanvasElement` in the game). */
export interface CursorTarget {
  style: { cursor: string };
}

/** The CSS cursor the hand is. */
export const HAND_CURSOR = 'pointer';

/**
 * Sets the canvas's cursor to the hand while `set(true)`, and back to the
 * scene's default (`rest()`, Phaser's `defaultCursor`) once, on the frame it
 * leaves. While off it never writes, so Phaser's own hand objects (the pack
 * button) and `setDefaultCursor` keep the cursor; while on it writes again if
 * something else changed it (a device switch calls `setDefaultCursor`).
 */
export class CursorSwap {
  private on = false;

  constructor(
    private readonly target: CursorTarget,
    private readonly rest: () => string,
  ) {}

  set(hand: boolean): void {
    if (hand) {
      this.on = true;
      if (this.target.style.cursor !== HAND_CURSOR) this.target.style.cursor = HAND_CURSOR;
      return;
    }
    if (!this.on) return;
    this.on = false;
    this.target.style.cursor = this.rest();
  }

  /** Whether the hand is up (playtests read it). */
  get hand(): boolean {
    return this.on;
  }
}
