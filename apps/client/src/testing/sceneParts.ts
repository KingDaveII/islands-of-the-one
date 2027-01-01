/**
 * A scene's Phaser parts for a test with no browser (#620), beside testing/phaserStub.ts. With Phaser stubbed a
 * scene object has none of what Phaser gives it at boot (`this.add`, `this.scene`, `this.events`, `this.time`,
 * `this.input`…). `wire()` hands it parts that are enough to run its real `create()` and `update()`:
 *
 * - everything drawn is `anything()`: an object that answers every property and every call with itself, reads as 0
 *   in arithmetic and as nothing to iterate, so the scene's drawing code runs and draws nothing;
 * - what a test steers or reads is real and small: the scene's status (`scene.isActive()`, `isPaused()`, the
 *   `start`s it asked for), its own events (so the test can shut it down as Phaser does), its clock (`time.now`,
 *   the delayed calls), and the keyboard's emitter (so the test can send a `keydown`).
 *
 * It is no Phaser: nothing is laid out, no object has a size, and what a scene reads back from a drawn object is 0.
 * A test built on it holds a hookup (this handler calls that rule, this answer is dropped), never a look.
 *
 * How a test reaches the scene (#628). By the scene's own class, never by an interface the test writes for it:
 *
 *     import type { StartScene } from './StartScene.js';        // the type only: the class itself is imported
 *     const { StartScene } = await import('./StartScene.js');   // after the mocks, as before
 *     const s = new StartScene();
 *     const w = wire(s);
 *     s.create();
 *     s['loggingOut'];          // a private field, by name in brackets
 *     s['syncAway']();          // a private method, the same way
 *
 * TypeScript checks a name in brackets against the class and lets it past `private`, so a field or a method that is
 * renamed or retyped fails `pnpm typecheck` in the test, where a cast (`new StartScene() as unknown as { … }`) only
 * failed when the test ran, or passed on a field that was no longer read. Public members are used plainly. A value
 * the test makes smaller than the real type (an answer with three of its fields) is cast where it is made, with a
 * word on what is missing; the scene is never cast. scenes/openings.test.ts, scenes/HoldingScene.test.ts and
 * (since #631) scenes/GameScene.test.ts are written so; the last runs no `create()` and hands the scene its stand-ins
 * itself, each cast where it is made to the type of the part it stands for.
 */

/** Answers every property and call with itself; 0 in arithmetic, '' as text, empty when iterated, not a promise. */
export function anything(): unknown {
  const target = function (): void {
    // Called for nothing: the proxy answers.
  };
  const it: unknown = new Proxy(target, {
    get: (_t, key): unknown => {
      // Not a thenable (an `await` of it must not wait for good), and nothing JSON or a matcher could walk into.
      if (key === 'then' || key === 'toJSON' || key === 'asymmetricMatch') return undefined;
      if (key === Symbol.toPrimitive) return (hint: string): number | string => (hint === 'string' ? '' : 0);
      if (key === Symbol.iterator) return function* (): Generator<never> {};
      if (key === 'length') return 0;
      return it;
    },
    apply: (): unknown => it,
    construct: (): object => it as object,
    has: (): boolean => true,
    set: (): boolean => true,
  });
  return it;
}

/**
 * A scene's `add` whose objects remember the depth they were given (#631): every `add.graphics()`, `add.bitmapText()`…
 * makes its own object, which answers as `anything()` does (itself for every property and call, 0 in arithmetic)
 * and keeps the last `setDepth(n)`. `depthOf(object)` reads it back; undefined for one never given a depth.
 *
 *     const w = wire(s);
 *     const d = depthRecording();
 *     Object.assign(s, { add: d.add });    // before `create()`
 *     s.create();
 *     d.depthOf(s['plotTipG']);
 *
 * Still no Phaser: what is held is the number the scene asked for, not what a display list then draws first.
 */
export function depthRecording(): { add: unknown; depthOf(made: unknown): number | undefined } {
  const depths = new WeakMap<object, number>();
  const make = (): object => {
    const target = function (): void {
      // Called for nothing: the proxy answers.
    };
    const it: object = new Proxy(target, {
      get: (_t, key): unknown => {
        if (key === 'then' || key === 'toJSON' || key === 'asymmetricMatch') return undefined;
        if (key === Symbol.toPrimitive) return (hint: string): number | string => (hint === 'string' ? '' : 0);
        if (key === Symbol.iterator) return function* (): Generator<never> {};
        if (key === 'length') return 0;
        if (key === 'setDepth')
          return (depth: number): object => {
            depths.set(it, depth);
            return it;
          };
        return it;
      },
      apply: (): unknown => it,
      construct: (): object => it,
      has: (): boolean => true,
      set: (): boolean => true,
    });
    return it;
  };
  const add = new Proxy({}, { get: (): unknown => make });
  return { add, depthOf: (made) => (typeof made === 'object' || typeof made === 'function') && made !== null ? depths.get(made) : undefined };
}

/**
 * A part that remembers what is set on it and answers everything else as `anything()` does: for a stand-in the code
 * under test both writes to and asks (`world.sitting = null`, then `world.sitting !== null`).
 */
export function remembering(own: Record<string | symbol, unknown> = {}): unknown {
  const any = anything();
  return new Proxy(own, {
    get: (target, key): unknown => (key in target ? target[key] : key === 'then' ? undefined : any),
    set: (target, key, value): boolean => {
      target[key] = value;
      return true;
    },
  });
}

/** An emitter as a scene uses Phaser's: `on`, `once`, `off`, `emit`. */
export class Emitter {
  private readonly handlers = new Map<string, { fn: (...args: unknown[]) => void; once: boolean }[]>();

  on(event: string, fn: (...args: never[]) => void): this {
    this.add(event, fn, false);
    return this;
  }

  once(event: string, fn: (...args: never[]) => void): this {
    this.add(event, fn, true);
    return this;
  }

  off(event: string, fn?: (...args: never[]) => void): this {
    if (!fn) this.handlers.delete(event);
    else this.handlers.set(event, (this.handlers.get(event) ?? []).filter((h) => h.fn !== fn));
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const list = this.handlers.get(event) ?? [];
    this.handlers.set(event, list.filter((h) => !h.once));
    for (const h of list) h.fn(...args);
    return list.length > 0;
  }

  /** How many handlers `event` has now. */
  count(event: string): number {
    return this.handlers.get(event)?.length ?? 0;
  }

  private add(event: string, fn: (...args: never[]) => void, once: boolean): void {
    const list = this.handlers.get(event) ?? [];
    list.push({ fn: fn as (...args: unknown[]) => void, once });
    this.handlers.set(event, list);
  }
}

/** What `wire()` gives a test to steer and read. */
export interface Wired {
  /** `running`, `paused` (under the portrait line) or `stopped`: what `scene.isActive()` and `isPaused()` answer. */
  status: 'running' | 'paused' | 'stopped';
  /** Every `scene.start(key, data)` and `scene.launch(key)` the scene asked for, in order. */
  started: { key: string; data?: unknown }[];
  /** The scene's own events: `shutdown()` emits the one Phaser emits when the scene stops. */
  events: Emitter;
  /** The keyboard plugin's emitter (`this.input.keyboard`): `keyboard.emit('keydown', e)`. */
  keyboard: Emitter;
  /** The scene's clock; `time.now` is what the scene reads. */
  time: { now: number };
  /** The delayed calls the scene asked for (`time.delayedCall`), not run until the test runs them. */
  delayed: { ms: number; fn: () => void }[];
  /** Stop the scene as Phaser does: its status, then its `shutdown` event. */
  shutdown(): void;
}

/** The name of the stubbed `Phaser.Scenes.Events.SHUTDOWN` (and of every other stubbed name): what `String()` makes of the stub. */
function eventName(event: unknown): string {
  return typeof event === 'string' ? event : 'stub';
}

/**
 * Give `scene` (an instance of a real scene class, Phaser stubbed) its Phaser parts. Under the stub every event
 * name (`Phaser.Scenes.Events.SHUTDOWN`, `RESUME`…) is the same empty constructor, so the scene's own emitter here
 * takes them all as one event: `shutdown()` runs every handler the scene put on its events, which is what a
 * shutdown is for a test that only ever stops the scene.
 */
export function wire(scene: object): Wired {
  const events = new Emitter();
  const keyboard = new Emitter();
  const any = anything();
  const wired: Wired = {
    status: 'running',
    started: [],
    events,
    keyboard,
    time: { now: 0 },
    delayed: [],
    shutdown: () => {
      wired.status = 'stopped';
      events.emit('stub');
    },
  };
  const sceneEvents = {
    on: (event: unknown, fn: () => void) => events.on(eventName(event), fn),
    once: (event: unknown, fn: () => void) => events.once(eventName(event), fn),
    off: (event: unknown, fn: () => void) => events.off(eventName(event), fn),
  };
  // `addKey(...)` gives a key object that is never pressed; `on('keydown', …)` and the like are kept for the test.
  const kb = new Proxy(keyboard, {
    get: (target, key, receiver): unknown => (key in target ? Reflect.get(target, key, receiver) : any),
  });
  const time = new Proxy(wired.time, {
    get: (target, key): unknown => {
      if (key === 'now') return target.now;
      if (key === 'delayedCall')
        return (ms: number, fn: () => void): unknown => {
          wired.delayed.push({ ms, fn });
          return any;
        };
      return any;
    },
  });
  const plugin = {
    isActive: (): boolean => wired.status === 'running',
    isPaused: (): boolean => wired.status === 'paused',
    start: (key: string, data?: unknown): void => {
      wired.started.push({ key, data });
    },
    launch: (key: string, data?: unknown): void => {
      wired.started.push({ key, data });
    },
  };
  const input = new Proxy({ keyboard: kb }, { get: (target, key): unknown => (key === 'keyboard' ? target.keyboard : any) });
  Object.assign(scene, {
    scene: new Proxy(plugin, { get: (target, key, receiver): unknown => (key in target ? Reflect.get(target, key, receiver) : any) }),
    events: sceneEvents,
    time,
    input,
    add: any,
    make: any,
    cameras: any,
    scale: any,
    game: any,
    anims: any,
    textures: any,
    tweens: any,
    load: any,
    sys: any,
    children: any,
    cache: any,
    registry: any,
    sound: any,
    data: any,
    renderer: any,
  });
  return wired;
}
