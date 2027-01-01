import { HOUR_MS, holdingLayout, pressedWrit, TIDE_MS, toWritView, type AwayCard, type HoldingResponse } from '@iot/shared';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { api } from '../api.js';
import type * as HoldingViewModule from '../game/holdingView.js';
import { DEPTH } from '../render/depth.js';
import { anything, depthRecording, wire, type Wired } from '../testing/sceneParts.js';
import type { HoldingScene } from './HoldingScene.js';

/**
 * The holding scene's hookups of the While you were away card's closing rule (#617, tested here in #620). The rule
 * itself is game/awayClose.ts (awayClose.test.ts) and `Controls.dropPresses` (controls.test.ts); what was untested
 * is that the scene asks them: removing any of the four calls kept `pnpm check` green. Here the real scene's
 * `create()` and `update()` run with Phaser stubbed (testing/phaserStub.ts, testing/sceneParts.ts), the card is
 * opened by the scene's own `syncAway()` from an answer that carries one, and the inputs come in the way the scene
 * reads them: a `keydown` on its keyboard, the pad from `navigator.getGamepads()`.
 *
 * Not a browser: the world's drawing (render/holdingWorld.ts) is a stand-in and nothing has a size. That Phaser
 * sends `keydown` with the browser's `repeat` on it, and what a real pad reports, are tools/screenshots-617.mjs's.
 */
vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());
vi.mock('../render/holdingWorld.js', async (original) => {
  const { remembering } = await import('../testing/sceneParts.js');
  // What `new HoldingWorld(…)` gives the scene: a part that keeps what the scene sets on it (`sitting`).
  const HoldingWorld = function (): object {
    return remembering() as object;
  };
  return { ...(await original<object>()), HoldingWorld };
});
/** The plot tip's hookup (#627): the scene's own gate is opened by the test, and the placing asked is recorded. */
const tip = vi.hoisted(() => ({ forced: false, asked: [] as { point: { x: number; y: number }; width: number; viewRight: number }[] }));
vi.mock('../game/holdingView.js', async (original) => {
  const real = await original<typeof HoldingViewModule>();
  return {
    ...real,
    holdingWorldTipShows: (c: Parameters<typeof real.holdingWorldTipShows>[0]) => tip.forced || real.holdingWorldTipShows(c),
    plotTipPlace: (point: { x: number; y: number }, width: number, viewRight: number) => {
      tip.asked.push({ point: { x: point.x, y: point.y }, width, viewRight });
      return real.plotTipPlace(point, width, viewRight);
    },
  };
});
vi.mock('../render/letters.js', async (original) => ({ ...(await original<object>()), loadLetterSheet: () => new Promise(() => undefined) }));

const UNREACHABLE = { ok: false, status: 0, error: 'unreachable', message: "Can't reach the server." } as const;
const T0 = Date.parse('2026-10-17T12:00:00Z');

/** The pad as the page reports it: the left stick at (x, y), no button down. */
let stick = { x: 0, y: 0 };
let padConnected = false;
function pads(): unknown[] {
  if (!padConnected) return [];
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  return [{ id: 'test pad', index: 0, connected: true, mapping: 'standard', buttons, axes: [stick.x, stick.y, 0, 0], timestamp: 0 }];
}

/** The real scene: its private parts are reached by name in brackets, so a rename fails the typecheck (sceneParts.ts). */
type Holding = HoldingScene;

/** An answer carrying a card that ends at `to` (minutes after T0). */
function answerWith(to: number): HoldingResponse {
  const stored = { ...pressedWrit(T0), emptyAt: T0 + 4 * TIDE_MS, name: 'Black Rock', letters: 'בלקרק' };
  const card: AwayCard = { from: new Date(T0 - 5 * HOUR_MS).toISOString(), to: new Date(T0 + to * 60_000).toISOString(), made: {}, levels: {} };
  // Only what the scene reads for the card and the plots: the rest of an answer is absent, as under a server that said less.
  const part: Partial<HoldingResponse> = { away: card, writ: toWritView(stored, T0), plots: holdingLayout().plots.map((p) => ({ id: p.id, ground: null, virtue: null, namedAt: null, virtueSetAt: null, sownAt: null, kind: null, pieces: [], level: 1, state: 'lit' as const })) };
  return part as HoldingResponse;
}

/** The holding, created, with a card open from an answer (the scene's own `syncAway`). */
async function holdingWithCard(): Promise<{ s: Holding; w: Wired; drops: Mock; seen: Mock }> {
  const { HoldingScene } = await import('./HoldingScene.js');
  const s = new HoldingScene();
  const w = wire(s);
  s.create();
  const drops = vi.spyOn(s.controls, 'dropPresses') as Mock;
  const seen = vi.spyOn(api, 'awaySeen') as Mock;
  s.response = answerWith(0);
  s['syncAway']();
  expect(s['away']).not.toBeNull();
  return { s, w, drops, seen };
}

/** One frame. */
function frame(s: Holding): void {
  s.update(0, 16);
}

beforeEach(() => {
  tip.forced = false;
  tip.asked = [];
  stick = { x: 0, y: 0 };
  padConnected = false;
  vi.stubGlobal('window', anything());
  vi.stubGlobal('document', anything());
  vi.stubGlobal('navigator', { getGamepads: pads });
  for (const key of Object.keys(api) as (keyof typeof api)[]) vi.spyOn(api, key).mockResolvedValue(UNREACHABLE);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the holding: what closes the While you were away card (#617, #620)', () => {
  it('a key that goes down closes the card on the next frame, tells the server, and drops the presses it latched', async () => {
    const { s, w, drops, seen } = await holdingWithCard();
    frame(s);
    expect(s['away']).not.toBeNull();
    expect(drops).not.toHaveBeenCalled();
    w.keyboard.emit('keydown', { repeat: false });
    expect(s['away']).not.toBeNull();
    frame(s);
    expect(s['away']).toBeNull();
    expect(drops).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("a held key's auto-repeat closes nothing", async () => {
    const { s, w, drops, seen } = await holdingWithCard();
    for (let i = 0; i < 5; i++) {
      w.keyboard.emit('keydown', { repeat: true });
      frame(s);
    }
    expect(s['away']).not.toBeNull();
    expect(drops).not.toHaveBeenCalled();
    expect(seen).not.toHaveBeenCalled();
  });

  it('the left stick pushed out from rest closes the card', async () => {
    padConnected = true;
    const { s, seen } = await holdingWithCard();
    frame(s);
    expect(s['away']).not.toBeNull();
    stick = { x: 0.9, y: 0 };
    frame(s);
    frame(s);
    expect(s['away']).toBeNull();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('a stick already pushed as the card opens closes nothing until it has come back to rest', async () => {
    padConnected = true;
    stick = { x: 0, y: -0.9 };
    const { s } = await holdingWithCard();
    for (let i = 0; i < 5; i++) frame(s);
    expect(s['away']).not.toBeNull();
    stick = { x: 0, y: 0 };
    frame(s);
    expect(s['away']).not.toBeNull();
    stick = { x: 0, y: -0.9 };
    frame(s);
    frame(s);
    expect(s['away']).toBeNull();
  });

  it('each card starts over: a stick that rested under the last card and is pushed as the next one opens closes nothing', async () => {
    padConnected = true;
    const { s, w } = await holdingWithCard();
    // The first card: the stick is seen at rest under it, and a key closes it.
    frame(s);
    w.keyboard.emit('keydown', { repeat: false });
    frame(s);
    expect(s['away']).toBeNull();
    // The player walks; a later answer carries a new card, which opens under the pushed stick.
    stick = { x: 0.9, y: 0 };
    frame(s);
    s.response = answerWith(30);
    s['syncAway']();
    expect(s['away']).not.toBeNull();
    for (let i = 0; i < 5; i++) frame(s);
    expect(s['away']).not.toBeNull();
  });
});

describe("the holding: where the plot's hover tip stands (#627)", () => {
  /**
   * The scene with a 960 × 540 window's fit (the world at 1, the UI at 2: the view is UI 0, 0, 480 × 270), a finger's
   * tip spot on the first plot's ground (under the stand-in every pointer reads as a touch) and the camera scrolled
   * so that ground is at UI (`x`, `y`) of the window. Whether a tip may show is `holdingWorldTipShows`, tested in
   * holdingView.test.ts and opened here: what is held is only that the box is placed by `plotTipPlace`.
   */
  async function tipAt(x: number, y: number, margin = 0): Promise<Holding> {
    const { HoldingScene } = await import('./HoldingScene.js');
    const s = new HoldingScene();
    wire(s);
    s.create();
    s.response = { ...answerWith(0), away: null };
    // `margin` UI px of window left and right of the view (a window wider than 16:9): the view starts that far in.
    s['worldFit'] = { zW: 1, w: 960, h: 540, x: margin * 2, y: 0 };
    s['uiFit'] = { zU: 2, w: 480 + 2 * margin, h: 270 };
    s['frame'] = { x: margin, y: 0, w: 480, h: 270 };
    const first = holdingLayout().plots[0];
    if (!first) throw new Error('the layout has no plot');
    const r = first.rect;
    // A point 2 tiles inside the plot, in world px (a tile is 32).
    const spot = { x: (r.col + 2) * 32, y: (r.row + 2) * 32 };
    s['tipSpot'] = spot;
    s['scroll'] = { x: spot.x - (x - margin) * 2, y: spot.y - y * 2 };
    tip.forced = true;
    s['updatePlotTip']();
    return s;
  }

  it("asks plotTipPlace with the point on the UI grid, the box's width and the view's right edge, and draws the box where it says", async () => {
    const s = await tipAt(176, 100);
    // Nothing has a size under the stand-in: the line's width reads 0, the box is its 8 px of padding.
    expect(tip.asked).toEqual([{ point: { x: 176, y: 100 }, width: 8, viewRight: 480 }]);
    expect(s['plotTipAt']).toMatchObject({ x: 182, y: 84 });
  });

  it("a point in the window's top 16 UI px: the box stops 2 inside the window's top", async () => {
    const s = await tipAt(176, 4);
    expect(s['plotTipAt']).toMatchObject({ x: 182, y: 2 });
  });

  it("a point at the view's right edge: the right stop still holds, with the top one", async () => {
    const s = await tipAt(478, 4);
    expect(s['plotTipAt']).toMatchObject({ x: 470, y: 2 });
  });

  it("a view with 40 UI px of window on each side: the right stop is the view's right edge (its left plus its width), not its width", async () => {
    // The view is UI 40 to 520. A point 2 inside its right edge: the box (8 wide here) ends 2 inside 520, at 510.
    // Stopped at the view's width alone (480) it would stand at 470, 48 px left of the point.
    const s = await tipAt(518, 100, 40);
    expect(tip.asked).toEqual([{ point: { x: 518, y: 100 }, width: 8, viewRight: 520 }]);
    expect(s['plotTipAt']).toMatchObject({ x: 510, y: 84 });
  });
});

describe("the holding: the plot's hover tip draws above the touch layer (readability.md §3, #629, #631)", () => {
  it('its box and its line are given a depth above the touch layer and the E USE prompt, below the mouse reticle', async () => {
    const { HoldingScene } = await import('./HoldingScene.js');
    const s = new HoldingScene();
    wire(s);
    // The scene's own `create()` on an `add` whose objects keep the depth asked of them (sceneParts.ts).
    const d = depthRecording();
    Object.assign(s, { add: d.add });
    s.create();
    const box = d.depthOf(s['plotTipG']);
    const line = d.depthOf(s['plotTip']);
    expect(box).toBeDefined();
    expect(line).toBe(box);
    // The gear and every other control of the touch layer are at DEPTH.touch, in the same layer: the tip wins by depth.
    expect(box).toBeGreaterThan(DEPTH.touch);
    expect(box).toBeGreaterThan(DEPTH.prompt);
    expect(box).toBeLessThan(DEPTH.cursor);
    // As the build-mode and the plot-panel tips.
    expect(box).toBe(DEPTH.cursor - 1);
  });
});
