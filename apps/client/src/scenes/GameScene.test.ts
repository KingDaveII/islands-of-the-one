import { measureText, roomTemplates, silkscreenFont } from '@iot/shared';
import { describe, expect, it, vi } from 'vitest';
import { Session } from '../game/session.js';
import type { Rect } from '../game/view.js';
import { floorUnder, uiRectToWorld, type BannerView } from '../render/bannerLine.js';

/**
 * The hookup of the banner's line (#595, #601): the real `GameScene`'s `showBanner` and `stepBanner` (the banner's
 * part of `update`), on a real run, the cameras fitted by the scene's own `fitCameras` to a 960 x 540 canvas. What
 * `bannerLine` promises (render/bannerLine.ts, tested there) is read here off where the scene puts its two texts.
 *
 * No browser, so not the whole scene: Phaser is replaced by testing/phaserStub.ts (every name an empty class), `create()`
 * and `update()` are not run, and the scene's other parts are what these methods ask of them: texts that only know
 * their words, size and place (measured from the real atlas), a HUD with no panels, a touch layer with no controls.
 * With no panels the camera has no margins to keep, so it rests a few px from where the game's does: the rooms here
 * are picked for this view, and each case first checks what lies under the usual line.
 * That `update()` calls `stepBanner` is left to a browser: the e2e smoke reads the room banner's life going down on
 * its last run (tools/e2e-smoke.mjs, #605), and tools/screenshots-595.mjs shoots the line it took.
 * `init()` does run here (it only sets the run's state), so the banner's reset between runs is tested (#601, #605);
 * that Phaser calls `init` on every start of a scene, before `create`, is Phaser's own.
 */
vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());

/** The usual line and the sub line's drop, UI px (GameScene.ts `BANNER_Y`, `BANNER_SUB_DROP`). */
const USUAL = 84;
const SUB_DROP = 22;

/** A text as the banner's methods use one: Silkscreen at `scale`, 8 px tall a line. */
function text(scale: number) {
  const t = {
    text: '',
    visible: false,
    x: 0,
    y: 0,
    get width() {
      return measureText(silkscreenFont, t.text) * scale;
    },
    height: 8 * scale,
    setText(value: string) {
      t.text = value;
      return t;
    },
    setVisible(v: boolean) {
      t.visible = v;
      return t;
    },
    setPosition(x: number, y: number) {
      t.x = x;
      t.y = y;
      return t;
    },
  };
  return t;
}

/** The scene's private parts this test sets and calls. */
interface Parts {
  session: Session;
  scale: { width: number; height: number };
  cameras: { main: unknown };
  uiCam: unknown;
  hud: unknown;
  touch: unknown;
  tint: unknown;
  banner: ReturnType<typeof text>;
  bannerSub: ReturnType<typeof text>;
  bannerLife: number;
  bannerPending: boolean;
  fitKey: string;
  frame: Rect;
  worldFit: { zW: number; x: number; y: number };
  uiFit: { zU: number };
  init(data: { seed: number; weapon: string }): void;
  fitCameras(): boolean;
  showBanner(text: string, sub?: string, ms?: number): void;
  stepBanner(delta: number): void;
  cameraTarget(): { x: number; y: number };
}

const controls = { sample: (): number => 0, softLockDeg: (): number => 0 };

/** A run's scene on its first frame: seed 591 with the given room templates (all of them by default), a 960 x 540 canvas. */
async function scene(rooms?: readonly string[]): Promise<{ s: Parts; dispose: () => void }> {
  const { GameScene } = await import('./GameScene.js');
  const s = new GameScene() as unknown as Parts;
  const chain: unknown = new Proxy({}, { get: () => () => chain });
  s.session = new Session(591, 'hookblade', controls, rooms ? roomTemplates.filter((t) => rooms.includes(t.name)) : roomTemplates);
  s.scale = { width: 960, height: 540 };
  s.cameras = { main: chain };
  s.uiCam = chain;
  s.tint = chain;
  const none = { x: 0, y: 0, w: 0, h: 0 };
  s.hud = { setFrame: () => undefined, panelRects: () => ({ tl: none, tr: none, bl: none, br: none }), safeMargins: () => ({ left: 0, right: 0, top: 0, bottom: 0 }) };
  s.touch = { drawnRects: () => [] };
  s.banner = text(2);
  s.bannerSub = text(1);
  expect(s.fitCameras()).toBe(true);
  return {
    s,
    dispose: () => {
      s.session.dispose();
    },
  };
}

/** Whether floor lies under a text where it stands (or would stand, at `y`), in the room the camera is going to. */
function overFloor(s: Parts, t: ReturnType<typeof text>, y = t.y): boolean {
  const target = s.cameraTarget();
  const view: BannerView = { x: s.worldFit.x, y: s.worldFit.y, zW: s.worldFit.zW, zU: s.uiFit.zU, scrollX: Math.round(target.x), scrollY: Math.round(target.y) };
  const st = s.session.state;
  const room = { name: s.session.run.templates[st.room.template]?.name ?? '', tiles: st.room.tiles };
  return floorUnder(room, uiRectToWorld({ x: t.x, y, w: t.width, h: t.height }, view));
}

describe("a run's banner takes a line over floor (readability.md §4, #595, #601)", () => {
  it('Core Ring from the start: wall lies under the usual line, so ROOM 1/3 stands on another line, over floor', async () => {
    const { s, dispose } = await scene();
    try {
      expect(s.session.run.templates[s.session.state.room.template]?.name).toBe('Core Ring');
      s.showBanner('ROOM 1/3');
      // Until the frame's end the banner is where it has always stood, and there it is not over floor.
      expect(s.banner.y).toBe(s.frame.y + USUAL);
      expect(overFloor(s, s.banner)).toBe(false);
      s.stepBanner(16);
      expect(s.banner.visible).toBe(true);
      expect(s.banner.y).not.toBe(s.frame.y + USUAL);
      expect(overFloor(s, s.banner)).toBe(true);
      // Centred on the view, whole inside it.
      expect(s.banner.x).toBe(Math.round(s.frame.x + s.frame.w / 2 - s.banner.width / 2));
      expect(s.banner.y).toBeGreaterThanOrEqual(s.frame.y);
      expect(s.banner.y + s.banner.height).toBeLessThanOrEqual(s.frame.y + s.frame.h);
    } finally {
      dispose();
    }
  });

  it('a banner with a sub line: floor under both, the sub line its drop below the word', async () => {
    const { s, dispose } = await scene();
    try {
      s.showBanner('CLEARED', 'THE DOOR IS OPEN');
      s.stepBanner(16);
      expect(s.bannerSub.visible).toBe(true);
      expect(s.bannerSub.y - s.banner.y).toBe(SUB_DROP);
      expect(overFloor(s, s.banner)).toBe(true);
      expect(overFloor(s, s.bannerSub)).toBe(true);
    } finally {
      dispose();
    }
  });

  it('Crossing: open floor under the usual line, so the banner stays there', async () => {
    const { s, dispose } = await scene(['Crossing']);
    try {
      expect(s.session.run.templates[s.session.state.room.template]?.name).toBe('Crossing');
      s.showBanner('ROOM 1/3');
      expect(overFloor(s, s.banner)).toBe(true);
      s.stepBanner(16);
      expect(s.banner.y).toBe(s.frame.y + USUAL);
    } finally {
      dispose();
    }
  });

  it('the line is chosen once, and the banner blinks out when its time is up', async () => {
    const { s, dispose } = await scene();
    try {
      s.showBanner('ROOM 1/3', '', 1400);
      s.stepBanner(16);
      const line = s.banner.y;
      for (let i = 0; i < 60; i++) s.stepBanner(16);
      expect(s.banner.y).toBe(line);
      expect(s.banner.visible).toBe(true);
      s.stepBanner(1400);
      expect(s.banner.visible).toBe(false);
    } finally {
      dispose();
    }
  });

  it("a run left mid-banner hands nothing to the next: the scene's start puts the banner's life and its pending line out (#601)", async () => {
    const { s, dispose } = await scene();
    try {
      // A run's end banner, some frames in; the canvas changes under it, so its line is to be chosen again.
      s.showBanner('YOU FELL', '', 1100);
      s.stepBanner(16);
      s.fitKey = '';
      expect(s.fitCameras()).toBe(true);
      expect(s.bannerLife).toBeGreaterThan(0);
      expect(s.bannerPending).toBe(true);
      // The gear, then a new run: Phaser starts the scene again, `init` first.
      s.init({ seed: 592, weapon: 'hookblade' });
      expect(s.bannerLife).toBe(0);
      expect(s.bannerPending).toBe(false);
      // So the new run's first fit of the cameras (in `create`) asks for no line: there is no banner yet.
      s.fitKey = '';
      expect(s.fitCameras()).toBe(true);
      expect(s.bannerPending).toBe(false);
    } finally {
      dispose();
    }
  });
});
