import type Phaser from 'phaser';
import { Button } from '@iot/sim';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceStore } from './activeDevice.js';
import { Controls } from './controls.js';
import { keyCodeFor } from './keyboard.js';
import { RoamSession } from './roamSession.js';

/**
 * The real `Controls` and `RoamSession` on a scene that is only what the sampler asks of one (#617): keys that
 * can be pressed from the test, no pad, no pointer. What is under test is which presses reach a tick of the roam
 * (`RoamSession.pressed`, the holding's Use).
 */
interface FakeKey {
  keyCode: number;
  isDown: boolean;
  on: (event: string, fn: () => void) => FakeKey;
  /** The key goes down as Phaser tells it: `down` to its listeners, once. */
  press: () => void;
}

function fakeScene(): { scene: Phaser.Scene; key: (binding: string) => FakeKey } {
  const keys = new Map<number, FakeKey>();
  const keyFor = (code: number): FakeKey => {
    let k = keys.get(code);
    if (!k) {
      const downs: (() => void)[] = [];
      const made: FakeKey = {
        keyCode: code,
        isDown: false,
        on: (event, fn) => {
          if (event === 'down') downs.push(fn);
          return made;
        },
        press: () => {
          made.isDown = true;
          for (const fn of downs) fn();
        },
      };
      k = made;
      keys.set(code, k);
    }
    return k;
  };
  const named: Record<string, number> = { UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39 };
  const scene = {
    input: {
      keyboard: {
        addKeys: (list: string) =>
          Object.fromEntries(list.split(',').map((n) => [n, keyFor(named[n] ?? n.charCodeAt(0))])),
        addKey: (code: number) => keyFor(code),
        removeCapture: () => undefined,
      },
      mouse: { disableContextMenu: () => undefined },
      on: () => undefined,
      activePointer: { x: 0, y: 0 },
    },
    game: { canvas: { addEventListener: () => undefined, removeEventListener: () => undefined } },
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    key: (binding) => {
      const code = keyCodeFor(binding);
      if (code === undefined) throw new Error(`no key code for ${binding}`);
      return keyFor(code);
    },
  };
}

/** One frame of the roam, long enough for a tick. */
const FRAME_MS = 17;

describe('Controls.dropPresses: a press that was another surface\'s never reaches the roam (#617)', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    deviceStore.key();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function roam(): { controls: Controls; session: RoamSession; e: FakeKey; key: (binding: string) => FakeKey } {
    const { scene, key } = fakeScene();
    const controls = new Controls(scene, () => ({ x: 0, y: 0 }));
    return { controls, session: new RoamSession(controls), e: key('E'), key };
  }

  it('the control: E pressed is Interact on the next tick, once', () => {
    const { session, e } = roam();
    e.press();
    session.update(FRAME_MS);
    expect(session.pressed & Button.Interact).toBe(Button.Interact);
    session.update(FRAME_MS);
    expect(session.pressed & Button.Interact).toBe(0);
  });

  it('E pressed and then dropped is no Interact, on that frame or a later one; the next E is', () => {
    const { controls, session, e } = roam();
    e.press();
    controls.dropPresses();
    session.update(FRAME_MS);
    expect(session.pressed & Button.Interact).toBe(0);
    session.update(FRAME_MS);
    expect(session.pressed & Button.Interact).toBe(0);
    e.isDown = false;
    e.press();
    session.update(FRAME_MS);
    expect(session.pressed & Button.Interact).toBe(Button.Interact);
  });

  it('a frame that runs no tick keeps the press for the next: so the drop is the latch\'s, not one frame\'s', () => {
    const { controls, session, e } = roam();
    e.press();
    expect(session.update(1)).toBe(0);
    expect(session.update(FRAME_MS)).toBeGreaterThan(0);
    expect(session.pressed & Button.Interact).toBe(Button.Interact);
    e.isDown = false;
    e.press();
    expect(session.update(0)).toBe(0);
    controls.dropPresses();
    session.update(FRAME_MS);
    expect(session.pressed & Button.Interact).toBe(0);
  });

  it('a move key held through the drop still walks', () => {
    const { controls, session, key } = roam();
    const x0 = session.state.x;
    // The move keys are read as down, not latched: D held, the presses dropped, the Kindled walks right.
    key('D').isDown = true;
    controls.dropPresses();
    for (let i = 0; i < 20; i++) session.update(FRAME_MS);
    expect(session.state.x).toBeGreaterThan(x0);
  });
});
