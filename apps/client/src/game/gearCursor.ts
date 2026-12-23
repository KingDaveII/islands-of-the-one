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

/** What the holding's HUD knows this frame about the mouse and its two controls (the pack button, the activity chip). */
export interface HudHover {
  device: Device;
  /** The pointer is a finger: never the hand. */
  wasTouch: boolean;
  /** The control the pointer is on, with nothing drawn over it having the pointer instead; null on neither. */
  over: 'pack' | 'chip' | null;
  /** Whether a press on each control would act now (`holdingHudControlActs` in `holdingView.ts`, the presses' own decisions). */
  acts: { pack: boolean; chip: boolean };
}

/**
 * Whether the OS cursor is the hand over a HUD control of the holding this frame (readability.md §3, ART on #524 and
 * #527; GAME DESIGN, Controls): the hand says "press me", so it shows only where a press on that control would act.
 * Where the press is dropped the cursor is the default arrow: over both while the sleep's sit or a seal scene runs or
 * the away card is up (the card takes the click), and over the pack button on the Name screen, where the chip keeps
 * the hand (it still stops the action). The hand comes back when that ends, under a still mouse too (the gear's goes
 * the same way through `gearHand`'s `takes`).
 */
export function hudHand(h: HudHover): boolean {
  return h.device === 'keyboard' && !h.wasTouch && h.over !== null && h.acts[h.over];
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

/** The part of Phaser's input plugin that says when the pointer is hit-tested (`scene.input`). */
export interface PollTarget {
  setPollAlways(): unknown;
  setPollOnMove(): unknown;
}

/** How many frames `PollOnce` keeps the every-frame poll on: the frame it was asked in may already have polled. */
export const POLL_ONCE_FRAMES = 2;

/**
 * Asks Phaser what is under a mouse that has not moved (#528). Phaser hit-tests the pointer only when it moves or is
 * pressed, so a control that appears under a still mouse (the activity chip, back with the next action; the HUD after
 * the inventory closed) gets no `pointerover` until the mouse moves, and the hand stayed down over it
 * (readability.md §3: the hand is back under a still mouse too). `ask()` turns Phaser's own every-frame poll on,
 * `tick()` (every frame) turns it off again `POLL_ONCE_FRAMES` frames later, so the poll runs for those frames only
 * and Phaser's over and out events stay its own.
 */
export class PollOnce {
  private left = 0;

  constructor(private readonly target: PollTarget) {}

  ask(): void {
    if (this.left === 0) this.target.setPollAlways();
    this.left = POLL_ONCE_FRAMES;
  }

  tick(): void {
    if (this.left === 0) return;
    this.left -= 1;
    if (this.left === 0) this.target.setPollOnMove();
  }

  /** Back to polling on a move at once (the scene is going). */
  stop(): void {
    if (this.left === 0) return;
    this.left = 0;
    this.target.setPollOnMove();
  }
}
