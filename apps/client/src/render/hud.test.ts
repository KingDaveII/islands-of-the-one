import { Button, encodeInput, stepRun, type ItemSlot, type SimEvent } from '@iot/sim';
import { describe, expect, it, vi } from 'vitest';
import { Session } from '../game/session.js';
import { Palette } from '../palette.js';

/**
 * The run HUD's consumable slots while a Ration heals (#608), end to end without a browser: a real run (the sim
 * steps, a Ration is eaten with the slot's button), the real `GameScene.onEvents` handing the sim's `itemUsed` to
 * the real `Hud`, and the real `Hud.draw`; what is read is the colour the health panel's Graphics is given for each
 * slot's frame. The rule itself is game/healSlots.ts (tested there).
 *
 * Phaser is testing/phaserStub.ts. The HUD's scene makes Graphics that only remember their filled rectangles, and
 * everything else it makes (texts, images, containers) is an object that takes any call and measures 0 wide, so the
 * slots' places are not the game's: a slot's frame is known by its size, the one 18 x 18 fill (render/ui.ts
 * `itemSlot`: the frame is the slot less its 1 px outline), in slot order. `create()` and `update()` are not run:
 * that `update()` hands every step's events to `onEvents` is left to the screenshot script (tools/screenshots-608.mjs).
 */
vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());

/** Takes any call, any depth; as a number it is 0 and as a list it is empty. */
const anything: unknown = new Proxy(function (): void {}, {
  get: (_t, key): unknown => {
    if (key === Symbol.toPrimitive) return () => 0;
    if (key === Symbol.iterator) return () => [][Symbol.iterator]();
    return anything;
  },
  apply: (): unknown => anything,
});

interface Fill {
  color: number;
  w: number;
  h: number;
}

/** A Graphics that remembers what it filled since its last `clear`. */
function graphics(): { fills: Fill[]; g: unknown } {
  const fills: Fill[] = [];
  let color = -1;
  const g: unknown = new Proxy(
    {
      clear: () => {
        fills.length = 0;
        return g;
      },
      fillStyle: (c: number) => {
        color = c;
        return g;
      },
      fillRect: (_x: number, _y: number, w: number, h: number) => {
        fills.push({ color, w, h });
        return g;
      },
    },
    { get: (target, key): unknown => (key in target ? Reflect.get(target, key) : () => g) },
  );
  return { fills, g };
}

/** The scene's private parts this test sets and calls. */
interface Parts {
  session: Session;
  hud: { draw(run: unknown, dtMs: number): void };
  fx: unknown;
  onEvents(events: SimEvent[]): void;
}

const controls = { sample: (): number => 0, softLockDeg: (): number => 0 };
const hudControls = { touchMode: true, context: 'combat', hintSource: () => 'keyboard', hint: () => anything };
const press = (button: number): number => encodeInput({ aim: 0, moveDir: 0, moveMag: 0, buttons: button });

/** A run of seed 591 with these consumable slots, its scene's event handler and its HUD. */
async function run(items: ItemSlot[]) {
  const { GameScene } = await import('../scenes/GameScene.js');
  const { Hud } = await import('./hud.js');
  const made: ReturnType<typeof graphics>[] = [];
  const scene = {
    add: new Proxy(
      {
        graphics: () => {
          const one = graphics();
          made.push(one);
          return one.g;
        },
      },
      { get: (target, key): unknown => (key in target ? Reflect.get(target, key) : anything) },
    ),
  };
  const s = new GameScene() as unknown as Parts;
  s.session = new Session(591, 'hookblade', controls, undefined, items);
  s.fx = anything;
  const hud = new Hud(scene as never, anything as never, s.session.run, 'Hookblade', hudControls as never);
  s.hud = hud;
  // The health panel's Graphics is the first the HUD makes (its corners in order, top left first).
  const health = made[0];
  if (!health) throw new Error('the HUD made no Graphics');
  const player = s.session.state.player;
  /** One tick with this input; the scene hears what the sim says of it. Answers the events. */
  const step = (input = 0): SimEvent[] => {
    const events = stepRun(s.session.run, input);
    // Only the Ration's: the rest of a run's events need the whole scene.
    s.onEvents(events.filter((e) => e.type === 'itemUsed'));
    return events;
  };
  /** Draws a frame; answers each slot's frame colour, in slot order. */
  const frames = (): number[] => {
    hud.draw(s.session.run, 16);
    return health.fills.filter((f) => f.w === 18 && f.h === 18).map((f) => f.color);
  };
  return {
    s,
    player,
    step,
    frames,
    dispose: () => {
      s.session.dispose();
    },
  };
}

const LIT = Palette.uiFocus;
const HOLDING = Palette.uiBevelLight;
const EMPTY = Palette.uiBevel;

describe("the health panel lights the frame of the slot whose Ration heals (#608)", () => {
  it('the three frame colours are three colours', () => {
    expect(new Set([LIT, HOLDING, EMPTY]).size).toBe(3);
  });

  it('the last Ration of slot 1: the slot is used up and its frame is lit for the whole heal, then not', async () => {
    const r = await run([{ id: 'ration', count: 1 }, { id: '', count: 0 }]);
    try {
      expect(r.frames()).toEqual([HOLDING, EMPTY]);
      const events = r.step(press(Button.Item1));
      expect(events).toContainEqual({ type: 'itemUsed', slot: 0, id: 'ration' });
      // The sim clears a used-up slot: nothing in it says a Ration was there.
      expect(r.player.items).toEqual([{ id: '', count: 0 }, { id: '', count: 0 }]);
      expect(r.player.healLeft).toBeGreaterThan(0);
      expect(r.frames()).toEqual([LIT, EMPTY]);
      while (r.player.healLeft > 1) r.step();
      expect(r.s.session.state.status).toBe('playing');
      expect(r.frames()).toEqual([LIT, EMPTY]);
      r.step();
      expect(r.player.healLeft).toBe(0);
      expect(r.frames()).toEqual([EMPTY, EMPTY]);
    } finally {
      r.dispose();
    }
  });

  it('Rations in both slots: only the slot eaten from is lit; eaten from the other too, both are, until the heal ends', async () => {
    const r = await run([{ id: 'ration', count: 5 }, { id: 'ration', count: 5 }]);
    try {
      r.step(press(Button.Item2));
      expect(r.player.items.map((i) => i.count)).toEqual([5, 4]);
      expect(r.frames()).toEqual([HOLDING, LIT]);
      for (let i = 0; i < 30; i++) r.step();
      expect(r.frames()).toEqual([HOLDING, LIT]);
      r.step(press(Button.Item1));
      expect(r.player.items.map((i) => i.count)).toEqual([4, 4]);
      expect(r.frames()).toEqual([LIT, LIT]);
      while (r.player.healLeft > 0) r.step();
      expect(r.s.session.state.status).toBe('playing');
      expect(r.frames()).toEqual([HOLDING, HOLDING]);
      // The next heal lights its own slot only.
      r.step(press(Button.Item1));
      expect(r.frames()).toEqual([LIT, HOLDING]);
    } finally {
      r.dispose();
    }
  });

  it('a heal the HUD heard no use of lights no frame', async () => {
    const r = await run([{ id: 'ration', count: 5 }, { id: 'ration', count: 5 }]);
    try {
      // The sim steps and the scene is not told.
      stepRun(r.s.session.run, press(Button.Item1));
      expect(r.player.healLeft).toBeGreaterThan(0);
      expect(r.frames()).toEqual([HOLDING, HOLDING]);
    } finally {
      r.dispose();
    }
  });
});
