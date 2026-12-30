import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceStore } from '../game/activeDevice.js';
import type { TouchControl, TouchControlId } from '../game/touchLayout.js';
import type { Rect } from '../game/view.js';
import { Palette } from '../palette.js';
import type { TouchButtonState, TouchControls } from './touchControls.js';

/**
 * The square buttons as the touch layer draws them (#598, #601): the real `TouchControls` on a scene that is only
 * what the layer asks of one, its Graphics recording every fill. What `squareShadow` promises (game/touchLayout.ts,
 * tested there) is read here off the drawn pixels, so the call in `drawControl` is under test and not only the
 * function.
 *
 * The same scene shows when an item slot's square is there at all (#604): only while the slot holds something.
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

/** A count as the layer draws it: a text that only keeps what it is told (5 px a character, 8 high). */
interface FakeText {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}
function fakeText(value: string): FakeText & Record<string, unknown> {
  const t: FakeText & Record<string, unknown> = { text: value, x: 0, y: 0, width: 5 * value.length, height: 8, visible: true };
  const self = (): unknown => t;
  Object.assign(t, {
    setLineSpacing: self,
    setScale: self,
    setTint: self,
    setDepth: self,
    destroy: () => undefined,
    setText: (v: string) => {
      t.text = v;
      t.width = 5 * v.length;
      return t;
    },
    setVisible: (v: boolean) => {
      t.visible = v;
      return t;
    },
    setPosition: (x: number, y: number) => {
      t.x = x;
      t.y = y;
      return t;
    },
  });
  return t;
}

/** What the two item slots hold, as the run's scene tells the layer: `null` for a slot is "the scene says nothing". */
type Slots = Partial<Record<'item1' | 'item2', { id: string; count: number } | null>>;
/** Both slots held: three Rations and one. */
const THREE = { id: 'ration', count: 3 };
const HELD: Slots = { item1: THREE, item2: { id: 'ration', count: 1 } };
/** A slot the sim never filled (packages/sim: `{ id: '', count: 0 }`). */
const NEVER = { id: '', count: 0 };

interface Layer {
  touch: TouchControls;
  controls: readonly TouchControl[];
  first: ReturnType<typeof canvas>;
  /** The counts drawn so far, by the order they were made. */
  texts: FakeText[];
  handlers: Map<string, Handler>;
  /** What the scene's hooks heard: `touch:<zone>`, `tap`, `control:<id>`. */
  heard: string[];
  /** What the slots hold from now on. */
  hold: (slots: Slots) => void;
  /** Whether a prompt is up from now on (USE shows only then, as in both scenes); it starts up. */
  prompt: (up: boolean) => void;
  draw: () => void;
  /** A finger down (and held) or lifted at a point of the UI grid. */
  finger: (event: 'pointerdown' | 'pointerup', id: number, ux: number, uy: number) => void;
}

/** The layer on a fake scene, drawn once; `handlers` are what it listens to on the scene's input. */
async function layer(slots: Slots = HELD): Promise<Layer> {
  const { TouchControls } = await import('./touchControls.js');
  const made: ReturnType<typeof canvas>[] = [];
  const texts: FakeText[] = [];
  const handlers = new Map<string, Handler>();
  const heard: string[] = [];
  let held = slots;
  let prompt = true;
  const scene = {
    add: {
      graphics: () => {
        const c = canvas();
        made.push(c);
        return c.g;
      },
      bitmapText: (_x: number, _y: number, _font: string, value: string) => {
        const t = fakeText(value);
        texts.push(t);
        return t;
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
    showing: (id) => id !== 'use' || prompt,
    state: (id: TouchControlId): TouchButtonState => (id === 'item1' || id === 'item2' ? { item: held[id] ?? null } : {}),
    onTouch: (zone) => heard.push(`touch:${zone}`),
    onTap: () => heard.push('tap'),
    onControl: (id) => heard.push(`control:${id}`),
  });
  touch.update(16);
  const first = made[0];
  if (!first) throw new Error('the layer made no Graphics');
  return {
    touch,
    controls: touch.layout.controls,
    first,
    texts,
    handlers,
    heard,
    hold: (next) => {
      held = next;
    },
    prompt: (up) => {
      prompt = up;
    },
    draw: () => {
      touch.update(16);
    },
    finger: (event, id, ux, uy) => {
      const fn = handlers.get(event) as ((p: unknown, over: unknown[]) => void) | undefined;
      if (!fn) throw new Error(`the layer does not listen to ${event}`);
      // Device px on the canvas; the browser's times make a down and an up 50 ms apart a tap.
      fn({ wasTouch: true, id, x: ux * SCREEN.zoom, y: uy * SCREEN.zoom, downTime: 0, upTime: 50, isDown: event === 'pointerdown' }, []);
    },
  };
}

/** The dark box under a slot's count, as `drawControl` fills it (UI px). */
const countBox = (t: FakeText): Rect => ({ x: t.x - 1, y: t.y - 1, w: Math.round(t.width) + 2, h: 9 });
const inside = (r: Rect, x: number, y: number): boolean => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
/** How many px the layer painted on a control: its rectangle, the shadow's row and the pressed button's 1 px down and right. */
const paintedOn = (l: Layer, c: TouchControl): number => l.first.painted().filter(([x, y]) => inside({ x: c.rect.x, y: c.rect.y, w: c.rect.w + 1, h: c.rect.h + 2 }, x, y)).length;
const control = (l: Layer, id: TouchControlId): TouchControl => {
  const c = l.controls.find((k) => k.id === id);
  if (!c) throw new Error(`no ${id}`);
  return c;
};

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
    // Both slots hold something, so both squares are there (#604); each draws its count on a dark box in its corner.
    const { controls, first, texts } = await layer(HELD);
    const squares = controls.filter((c) => c.shape === 'square');
    expect(new Set(squares.map((c) => c.id))).toEqual(new Set(['gear', 'item1', 'item2']));
    expect(texts.map((t) => t.text).sort()).toEqual(['1', '3']);
    for (const c of squares) {
      const { x, y, w, h } = c.rect;
      // The count's box, if this square has one: the one count that sits inside it.
      const boxes = texts.map(countBox).filter((b) => inside(c.rect, b.x, b.y));
      expect(boxes.length, c.id).toBe(c.id === 'gear' ? 0 : 1);
      const box = boxes[0];
      // The face, inset 2 px: the 50 % dither in the panel's colour, and nothing at all on the other half; the
      // count's box alone is solid dream-night (no icon is drawn here: the scene has no textures).
      let open = 0;
      let dithered = 0;
      let boxed = 0;
      for (let j = y + 2; j < y + h - 2; j++)
        for (let i = x + 2; i < x + w - 2; i++) {
          const color = first.at(i, j);
          if (box && inside(box, i, j)) {
            expect(color, `${c.id}: the count's box at ${i},${j}`).toBe(Palette.uiOutline);
            boxed++;
          } else if (color === undefined) open++;
          else if (color === Palette.uiPanel) dithered++;
          else expect.fail(`${c.id}: ${color.toString(16)} is drawn at ${i},${j}, inside the face and outside the count's box`);
        }
      expect(open, c.id).toBeGreaterThan(0);
      // Half and half, less what the count's box takes of either half (at most a pixel's difference per row of it).
      expect(Math.abs(open - dithered), c.id).toBeLessThanOrEqual(1 + (box ? box.h : 0));
      expect(boxed, c.id).toBeLessThan((w - 4) * (h - 4) * 0.2);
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
    const l = await layer();
    const { first, draw } = l;
    const gear = control(l, 'gear');
    const { x, y, w, h } = gear.rect;
    // A finger on the gear's middle, held.
    l.finger('pointerdown', 1, gear.cx, gear.cy);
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

describe('USE lifted after its prompt left presses no Interact (GAME DESIGN on #612, #613)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: SCREEN.dpr });
    deviceStore.touch();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    deviceStore.key();
  });

  it('with the prompt up, USE let go on itself presses Interact once and is told to the scene', async () => {
    const l = await layer();
    const use = control(l, 'use');
    l.finger('pointerdown', 1, use.cx, use.cy);
    expect(l.touch.input.held('use')).toBe(true);
    // USE acts on the release: nothing while it is held.
    expect([...l.touch.input.take().presses]).toEqual([]);
    l.finger('pointerup', 1, use.cx, use.cy);
    expect(l.heard).toEqual(['touch:control', 'control:use']);
    expect([...l.touch.input.take().presses]).toEqual(['interact']);
    expect([...l.touch.input.take().presses]).toEqual([]);
  });

  it('the prompt leaves under the held finger: the lift presses nothing and reaches no handler, and the finger is let go', async () => {
    const l = await layer();
    const use = control(l, 'use');
    l.finger('pointerdown', 1, use.cx, use.cy);
    // A panel opened under the finger, or the Kindled left the thing's reach: the scene hides the prompt, so USE.
    l.prompt(false);
    l.draw();
    expect(l.touch.drawnRect('use')).toBeNull();
    l.heard.length = 0;
    l.finger('pointerup', 1, use.cx, use.cy);
    expect(l.heard).toEqual([]);
    expect(l.touch.input.held('use')).toBe(false);
    expect([...l.touch.input.take().presses]).toEqual([]);
    // The prompt back while a finger is still down on USE: the lift is USE's again.
    l.prompt(true);
    l.draw();
    l.finger('pointerdown', 2, use.cx, use.cy);
    l.prompt(false);
    l.draw();
    l.prompt(true);
    l.draw();
    l.finger('pointerup', 2, use.cx, use.cy);
    expect(l.heard).toEqual(['touch:control', 'control:use']);
    expect([...l.touch.input.take().presses]).toEqual(['interact']);
  });
});

describe("an item slot's square on touch shows only while the slot holds something (GAME DESIGN on #602, #604)", () => {
  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: SCREEN.dpr });
    deviceStore.touch();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    deviceStore.key();
  });

  const SLOTS = ['item1', 'item2'] as const;
  const shadowed = (c: TouchControl): Rect => ({ ...c.rect, h: c.rect.h + 1 });

  it.each([
    ['never filled', { item1: NEVER, item2: NEVER }],
    ['used up, the item still named', { item1: { id: 'ration', count: 0 }, item2: { id: 'ration', count: 0 } }],
    ['the scene says nothing of them', {}],
  ] as [string, Slots][])('both slots %s: no square, no count, in no drawn rectangle; the gear is there', async (_what, slots) => {
    const l = await layer(slots);
    for (const id of SLOTS) {
      expect(paintedOn(l, control(l, id)), id).toBe(0);
      expect(l.touch.drawnRect(id), id).toBeNull();
      expect(l.touch.drawnRects(), id).not.toContainEqual(shadowed(control(l, id)));
    }
    expect(l.texts.filter((t) => t.visible)).toEqual([]);
    expect(paintedOn(l, control(l, 'gear'))).toBeGreaterThan(0);
    expect(l.touch.drawnRects()).toContainEqual(shadowed(control(l, 'gear')));
  });

  it('each slot keeps its place: the layout is the same whatever the slots hold', async () => {
    const empty = await layer({ item1: NEVER, item2: NEVER });
    const one = await layer({ item1: THREE, item2: NEVER });
    const both = await layer(HELD);
    expect(one.controls).toEqual(empty.controls);
    expect(both.controls).toEqual(empty.controls);
    // And the slots are in it, each on its own square beside the gear.
    for (const id of SLOTS) expect(control(empty, id).shape).toBe('square');
  });

  it('one slot held: its square alone, the other slot and the gear where they were', async () => {
    const l = await layer({ item1: THREE, item2: NEVER });
    expect(paintedOn(l, control(l, 'item1'))).toBeGreaterThan(0);
    expect(l.touch.drawnRect('item1')).toEqual(shadowed(control(l, 'item1')));
    expect(l.texts.filter((t) => t.visible).map((t) => t.text)).toEqual(['3']);
    expect(paintedOn(l, control(l, 'item2'))).toBe(0);
    expect(l.touch.drawnRect('item2')).toBeNull();
  });

  it('the last one used: the square, its count and its rectangle go; a find brings them back in the same place', async () => {
    const l = await layer({ item1: { id: 'ration', count: 1 }, item2: NEVER });
    const slot = control(l, 'item1');
    const gearPx = paintedOn(l, control(l, 'gear'));
    const slotPx = paintedOn(l, slot);
    expect(slotPx).toBeGreaterThan(0);
    l.hold({ item1: { id: 'ration', count: 0 }, item2: NEVER });
    l.draw();
    expect(paintedOn(l, slot)).toBe(0);
    expect(l.texts.filter((t) => t.visible)).toEqual([]);
    expect(l.touch.drawnRect('item1')).toBeNull();
    expect(l.touch.drawnRects()).not.toContainEqual(shadowed(slot));
    expect(paintedOn(l, control(l, 'gear'))).toBe(gearPx);
    // A chest's find goes into the slot.
    l.hold({ item1: { id: 'ration', count: 1 }, item2: NEVER });
    l.draw();
    expect(paintedOn(l, slot)).toBe(slotPx);
    expect(l.touch.drawnRect('item1')).toEqual(shadowed(slot));
    expect(control(l, 'item1')).toEqual(slot);
  });

  it('a held slot takes the touch and presses its item; an empty one takes none, and the touch is a tap like any on bare screen', async () => {
    const l = await layer({ item1: THREE, item2: NEVER });
    const held = control(l, 'item1');
    const empty = control(l, 'item2');
    l.finger('pointerdown', 1, held.cx, held.cy);
    expect(l.touch.input.held('item1')).toBe(true);
    expect(l.heard).toEqual(['touch:control']);
    expect([...l.touch.input.take().presses]).toEqual(['item1']);
    l.finger('pointerup', 1, held.cx, held.cy);
    expect(l.heard).toEqual(['touch:control', 'control:item1']);

    // Where the empty slot's square would be: no control is under the finger, no item is pressed, and the short
    // still touch is handed to the scene as a tap (in a run: Interact on a prompted thing, else nothing).
    l.heard.length = 0;
    l.finger('pointerdown', 2, empty.cx, empty.cy);
    expect(l.touch.input.held('item2')).toBe(false);
    expect(l.touch.hits({ x: empty.cx * SCREEN.zoom, y: empty.cy * SCREEN.zoom } as Phaser.Input.Pointer)).toBe(false);
    expect([...l.touch.input.take().presses]).toEqual([]);
    l.finger('pointerup', 2, empty.cx, empty.cy);
    expect(l.heard).toEqual(['tap']);
  });

  it('a finger on the square as its last item goes: the square goes at once, the finger fires nothing more and is no tap', async () => {
    const l = await layer({ item1: { id: 'ration', count: 1 }, item2: NEVER });
    const slot = control(l, 'item1');
    l.finger('pointerdown', 1, slot.cx, slot.cy);
    expect([...l.touch.input.take().presses]).toEqual(['item1']);
    // The sim used it: the slot is empty while the finger is still down.
    l.hold({ item1: { id: 'ration', count: 0 }, item2: NEVER });
    l.draw();
    expect(paintedOn(l, slot)).toBe(0);
    expect(l.touch.drawnRect('item1')).toBeNull();
    expect([...l.touch.input.take().presses]).toEqual([]);
    // A find fills the slot under the finger: the square is back, and that finger does not use the new item.
    l.hold({ item1: { id: 'ration', count: 1 }, item2: NEVER });
    l.draw();
    expect(l.touch.drawnRect('item1')).not.toBeNull();
    expect([...l.touch.input.take().presses]).toEqual([]);
    l.heard.length = 0;
    l.finger('pointerup', 1, slot.cx, slot.cy);
    // The square shows again, so the lift is told as any control's; it is no tap and uses nothing.
    expect(l.heard).toEqual(['control:item1']);
    expect([...l.touch.input.take().presses]).toEqual([]);
  });

  it('the finger lifts while the square is gone: the lift reaches no handler; over a square that shows it does (#605)', async () => {
    const l = await layer({ item1: { id: 'ration', count: 1 }, item2: NEVER });
    const slot = control(l, 'item1');
    l.finger('pointerdown', 1, slot.cx, slot.cy);
    expect(l.heard).toEqual(['touch:control']);
    expect([...l.touch.input.take().presses]).toEqual(['item1']);
    // The sim used it: the slot is empty, and the finger lifts on the bare place.
    l.hold({ item1: NEVER, item2: NEVER });
    l.draw();
    l.heard.length = 0;
    l.finger('pointerup', 1, slot.cx, slot.cy);
    expect(l.heard).toEqual([]);
    expect(l.touch.input.held('item1')).toBe(false);
    expect([...l.touch.input.take().presses]).toEqual([]);
    // The same lift over a square that shows is told to the scene (the slot filled again under the finger).
    l.hold({ item1: { id: 'ration', count: 1 }, item2: NEVER });
    l.draw();
    l.finger('pointerdown', 2, slot.cx, slot.cy);
    l.touch.input.take();
    l.heard.length = 0;
    l.finger('pointerup', 2, slot.cx, slot.cy);
    expect(l.heard).toEqual(['control:item1']);
  });

  it('the device is not touch: no item square whatever the slots hold (keyboard and pad are unchanged)', async () => {
    deviceStore.key();
    const l = await layer(HELD);
    expect(l.controls.map((c) => c.id)).toEqual(['gear']);
    expect(l.touch.drawnRect('item1')).toBeNull();
  });
});
