import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceStore } from '../game/activeDevice.js';
import type { TouchControl } from '../game/touchLayout.js';
import { Palette } from '../palette.js';

/**
 * The square buttons as the touch layer draws them (#598, #601): the real `TouchControls` on a scene that is only
 * what the layer asks of one, its Graphics recording every fill. What `squareShadow` promises (game/touchLayout.ts,
 * tested there) is read here off the drawn pixels, so the call in `drawControl` is under test and not only the
 * function.
 *
 * No browser: Phaser itself needs one to load, and the layer only reaches it through render/text.ts (a class that
 * extends a Phaser one), so the module is replaced by one whose every name is an empty class (testing/phaserStub.ts).
 */
vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());

type Handler = (...args: never[]) => void;

/** A Graphics that paints into a map of UI px: the last colour filled at each. */
function canvas(): { g: Record<string, unknown>; at: (x: number, y: number) => number | undefined; painted: () => [number, number, number][] } {
  const px = new Map<string, number>();
  let color = -1;
  const g: Record<string, unknown> = {
    setDepth: () => g,
    destroy: () => undefined,
    clear: () => {
      px.clear();
      return g;
    },
    fillStyle: (c: number) => {
      color = c;
      return g;
    },
    fillRect: (x: number, y: number, w: number, h: number) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.set(`${i},${j}`, color);
      return g;
    },
  };
  return {
    g,
    at: (x, y) => px.get(`${x},${y}`),
    painted: () => [...px.entries()].map(([k, c]) => [...k.split(',').map(Number), c] as [number, number, number]),
  };
}

/** A phone held sideways, 844 x 390 CSS px at 3: the canvas is 2532 x 1170 device px, the UI grid 4 device px a px. */
const SCREEN = { width: 2532, height: 1170, dpr: 3, zoom: 4 };

/** The layer on a fake scene, drawn once; `handlers` are what it listens to on the scene's input. */
async function layer(): Promise<{ controls: readonly TouchControl[]; first: ReturnType<typeof canvas>; handlers: Map<string, Handler>; draw: () => void }> {
  const { TouchControls } = await import('./touchControls.js');
  const made: ReturnType<typeof canvas>[] = [];
  const handlers = new Map<string, Handler>();
  const scene = {
    add: {
      graphics: () => {
        const c = canvas();
        made.push(c);
        return c.g;
      },
    },
    scale: { width: SCREEN.width, height: SCREEN.height },
    textures: { exists: () => false },
    events: { on: () => undefined, off: () => undefined },
    input: {
      manager: { canvas: { style: { cursor: '' } }, defaultCursor: 'none' },
      activePointer: { x: -100, y: -100, wasTouch: true },
      on: (event: string, fn: Handler) => {
        handlers.set(event, fn);
      },
      off: () => undefined,
    },
  };
  const touch = new TouchControls(scene as unknown as Phaser.Scene, {
    mode: 'run',
    layer: { add: () => undefined } as unknown as Phaser.GameObjects.Layer,
    uiZoom: () => SCREEN.zoom,
    avoid: () => [],
    handCursor: false,
  });
  touch.update(16);
  const first = made[0];
  if (!first) throw new Error('the layer made no Graphics');
  return {
    controls: touch.layout.controls,
    first,
    handlers,
    draw: () => {
      touch.update(16);
    },
  };
}

describe("the touch layer's square buttons as drawn (readability.md §3, #598, #601)", () => {
  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: SCREEN.dpr });
    deviceStore.touch();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    deviceStore.key();
  });

  it('the gear and both item slots: nothing is drawn under the open half of the face, and the shadow is the row below', async () => {
    const { controls, first } = await layer();
    const squares = controls.filter((c) => c.shape === 'square');
    expect(new Set(squares.map((c) => c.id))).toEqual(new Set(['gear', 'item1', 'item2']));
    for (const c of squares) {
      const { x, y, w, h } = c.rect;
      // The face, inset 2 px: the 50 % dither in the panel's colour, and nothing at all on the other half.
      let open = 0;
      let dithered = 0;
      for (let j = y + 2; j < y + h - 2; j++)
        for (let i = x + 2; i < x + w - 2; i++) {
          const color = first.at(i, j);
          if (color === undefined) open++;
          else if (color === Palette.uiPanel) dithered++;
          else expect.fail(`${c.id}: ${color.toString(16)} is drawn at ${i},${j}, inside the face (no glyph or count is drawn here)`);
        }
      expect(open, c.id).toBeGreaterThan(0);
      expect(Math.abs(open - dithered), c.id).toBeLessThanOrEqual(1);
      // The hard drop shadow: the row under the button, less its two end pixels, and the two bottom corners the chamfer leaves bare.
      for (let i = x; i < x + w; i++) expect(first.at(i, y + h), `${c.id}: the row under the button at ${i}`).toBe(i === x || i === x + w - 1 ? undefined : Palette.uiOutline);
      expect(first.at(x, y + h - 1), c.id).toBe(Palette.uiOutline);
      expect(first.at(x + w - 1, y + h - 1), c.id).toBe(Palette.uiOutline);
      // The top corners stay chamfered: nothing there.
      expect(first.at(x, y), c.id).toBeUndefined();
      expect(first.at(x + w - 1, y), c.id).toBeUndefined();
    }
  });

  it('a pressed square has no shadow: the button 1 px down and right, nothing left on its old top row', async () => {
    const { controls, first, handlers, draw } = await layer();
    const gear = controls.find((c) => c.id === 'gear');
    if (!gear) throw new Error('no gear');
    const { x, y, w, h } = gear.rect;
    const down = handlers.get('pointerdown') as ((p: unknown, over: unknown[]) => void) | undefined;
    expect(down).toBeDefined();
    // A finger on the gear's middle (device px on the canvas), held.
    down?.({ wasTouch: true, id: 1, x: gear.cx * SCREEN.zoom, y: gear.cy * SCREEN.zoom, downTime: 0, isDown: true }, []);
    draw();
    for (let i = x; i < x + w; i++) expect(first.at(i, y), `the old top row at ${i}`).toBeUndefined();
    // The outline's bottom row is where the shadow was, its corners chamfered; nothing below it.
    for (let i = x + 2; i < x + w - 1; i++) expect(first.at(i, y + h)).toBe(Palette.uiOutline);
    for (let i = x; i <= x + w; i++) expect(first.at(i, y + h + 1)).toBeUndefined();
    // And the face is still half open.
    let open = 0;
    for (let j = y + 3; j < y + h - 1; j++) for (let i = x + 3; i < x + w - 1; i++) if (first.at(i, j) === undefined) open++;
    expect(open).toBeGreaterThan(0);
  });
});
