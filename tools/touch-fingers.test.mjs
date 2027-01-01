import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { controlAt, TAP_FINGER, touchFingers } from './lib/touch-fingers.mjs';

/**
 * The screenshot scripts' fingers (#613), on a page that is only what the helper asks of one: `evaluate` runs the
 * function here, against a made-up `document` whose canvas records the TouchEvents sent to it, and `cdp` records
 * what it is sent. That no script keeps a copy of its own is checked in held-frame.test.mjs.
 */
function FakeTouch(init) {
  Object.assign(this, init);
}
function FakeTouchEvent(type, init) {
  this.type = type;
  Object.assign(this, init);
}

/** What the canvas heard, in order: the event's type, the ids that changed and the ids down, each with its place. */
const page = () => {
  const events = [];
  const canvas = { dispatchEvent: (e) => events.push({ type: e.type, changed: e.changedTouches.map((t) => [t.identifier, t.clientX, t.clientY]), down: e.touches.map((t) => t.identifier), target: e.changedTouches.every((t) => t.target === canvas) }) };
  const asked = [];
  vi.stubGlobal('document', {
    querySelector: (selector) => {
      asked.push(selector);
      return canvas;
    },
  });
  const sent = [];
  return { page: { evaluate: (fn, arg) => Promise.resolve(fn(arg)) }, cdp: { send: (method, params) => Promise.resolve(sent.push([method, params.type, params.touchPoints.map((p) => [p.id, p.x, p.y])])) }, events, sent, asked };
};
const FAST = { stepMs: 0, tapWait: 0 };

describe('touchFingers: fingers on the canvas, each lifting alone', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { scrollX: 0, scrollY: 0 });
    vi.stubGlobal('Touch', FakeTouch);
    vi.stubGlobal('TouchEvent', FakeTouchEvent);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('a finger down, moved in steps and lifted while another stays down: each event names what changed and who is down', async () => {
    const p = page();
    const f = touchFingers(p.page, p.cdp, FAST);
    await f.down(1, { x: 100, y: 200 });
    await f.down(2, { x: 700, y: 300 });
    await f.move(2, { x: 720, y: 280 }, 2);
    await f.up(1);
    expect(p.events).toEqual([
      { type: 'touchstart', changed: [[1, 100, 200]], down: [1], target: true },
      { type: 'touchstart', changed: [[2, 700, 300]], down: [1, 2], target: true },
      { type: 'touchmove', changed: [[2, 710, 290]], down: [1, 2], target: true },
      { type: 'touchmove', changed: [[2, 720, 280]], down: [1, 2], target: true },
      // The lifted finger is the one that changed and is no longer among those down; the other stays.
      { type: 'touchend', changed: [[1, 100, 200]], down: [2], target: true },
    ]);
    expect([...f.fingers.keys()]).toEqual([2]);
    expect(f.fingers.get(2)).toEqual({ id: 2, x: 720, y: 280 });
    expect(p.sent).toEqual([]);
    expect(new Set(p.asked)).toEqual(new Set(['#game canvas']));
  });

  it('a tap with no finger down goes through CDP, its start and end together; with one down, in the page on its own finger', async () => {
    const p = page();
    const f = touchFingers(p.page, p.cdp, FAST);
    await f.tap({ x: 20, y: 30 });
    expect(p.sent).toEqual([
      ['Input.dispatchTouchEvent', 'touchStart', [[TAP_FINGER, 20, 30]]],
      ['Input.dispatchTouchEvent', 'touchEnd', []],
    ]);
    expect(p.events).toEqual([]);
    await f.down(1, { x: 100, y: 200 });
    await f.tap({ x: 600, y: 90 });
    expect(p.sent).toHaveLength(2);
    expect(p.events.slice(1)).toEqual([
      { type: 'touchstart', changed: [[TAP_FINGER, 600, 90]], down: [1, TAP_FINGER], target: true },
      { type: 'touchend', changed: [[TAP_FINGER, 600, 90]], down: [1], target: true },
    ]);
    expect([...f.fingers.keys()]).toEqual([1]);
  });

  it('a move or a lift of a finger that is not down throws and sends nothing', async () => {
    const p = page();
    const f = touchFingers(p.page, p.cdp, FAST);
    await expect(f.up(3)).rejects.toThrow('a lift of finger 3, which is not down');
    await expect(f.move(3, { x: 1, y: 1 })).rejects.toThrow('a move of finger 3, which is not down');
    expect(p.events).toEqual([]);
  });

  it('another canvas can be named', async () => {
    const p = page();
    await touchFingers(p.page, p.cdp, { ...FAST, canvas: '#other' }).down(1, { x: 1, y: 2 });
    expect(p.asked).toEqual(['#other']);
  });
});

describe("controlAt: a touch control's centre on the page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  /** A canvas of 2532 x 1170 device px shown 844 x 390 CSS px at (10, 20), the UI camera at 4 device px per UI px. */
  const scene = (zoom) => ({
    touch: { layout: { controls: [{ id: 'light', cx: 500, cy: 200 }] } },
    game: { canvas: { width: 2532, height: 1170, getBoundingClientRect: () => ({ left: 10, top: 20, width: 844, height: 390 }) } },
    ...zoom,
  });
  const withScenes = (scenes) => {
    const asked = [];
    vi.stubGlobal('window', {
      __iot: {
        game: {
          scene: {
            getScene: (key) => {
              asked.push(key);
              return scenes[key];
            },
          },
        },
      },
    });
    return asked;
  };
  const evaluate = { evaluate: (fn, arg) => Promise.resolve(fn(arg)) };

  it("reads the run's scene by default, through its UI zoom, to CSS px", async () => {
    const asked = withScenes({ game: scene({ fits: () => ({ ui: { zU: 4 } }) }) });
    const at = await controlAt(evaluate, 'light');
    expect(asked).toEqual(['game']);
    expect(at.x).toBeCloseTo(10 + (500 * 4) / 3);
    expect(at.y).toBeCloseTo(20 + (200 * 4) / 3);
  });

  it("reads another scene by its key, and a scene that gives its zoom as uiZoom() (the holding's)", async () => {
    const asked = withScenes({ holding: scene({ uiZoom: () => 3 }) });
    const at = await controlAt(evaluate, 'light', 'holding');
    expect(asked).toEqual(['holding']);
    expect(at).toEqual({ x: 510, y: 220 });
  });

  it('throws for a control the layout does not have', async () => {
    withScenes({ game: scene({ fits: () => ({ ui: { zU: 4 } }) }) });
    await expect(controlAt(evaluate, 'use')).rejects.toThrow('no control "use" in the scene "game"');
  });
});
