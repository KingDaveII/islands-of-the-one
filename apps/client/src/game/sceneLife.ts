/**
 * One life of a scene, from its `create` to its shutdown (#506, #517). Phaser reuses a scene's object: a request sent
 * in one life can be answered in the next (the session ended, the player signed in again and reopened the screen
 * before the old answer came), and a plain "is the scene up?" flag is true again by then. So an answer is handed
 * only to the life that asked: `mine()` wraps the request, and what comes back after that life ended never settles,
 * in whatever life the scene is by then. Its handlers simply never run, which is what a stopped scene wants.
 *
 * A listener on something that outlives the life (the scene's own events: Phaser keeps the emitter with the scene
 * object) is the same matter the other way round: `listen()` adds it for this life and `end()` takes it off, so a
 * scene started N times does not answer one event N times (#530).
 *
 * No Phaser here: the scene calls `begin()` in `create` and `end()` on shutdown.
 */

/** What `listen()` needs of an emitter (Phaser's, EventEmitter3's, Node's). */
export interface Listened {
  on(event: string, fn: () => void): unknown;
  off(event: string, fn: () => void): unknown;
}

export class SceneLife {
  private life = 0;
  private up = false;
  /** What takes each of this life's listeners off again. */
  private offs: (() => void)[] = [];

  /** A new life starts (the scene's `create`): nothing asked before it is answered from here on. */
  begin(): void {
    this.life += 1;
    this.up = true;
  }

  /** This life is over (the scene's shutdown): its listeners come off. */
  end(): void {
    this.up = false;
    for (const off of this.offs.splice(0)) off();
  }

  /**
   * `fn` on `event` of `events`, for this life only: `end()` removes it. For an emitter that lives longer than one
   * life (`scene.events`), where a plain `on` in `create` adds one more listener with every start of the scene.
   */
  listen(events: Listened, event: string, fn: () => void): void {
    events.on(event, fn);
    this.offs.push(() => {
      events.off(event, fn);
    });
  }

  /** Between `begin()` and `end()`. */
  get alive(): boolean {
    return this.up;
  }

  /** `asked`, for the life that asks now: it settles as `asked` does while that life lasts, and never after it. */
  mine<T>(asked: Promise<T>): Promise<T> {
    const life = this.life;
    const still = (): boolean => this.up && this.life === life;
    return new Promise<T>((resolve, reject) => {
      asked.then(
        (value) => {
          if (still()) resolve(value);
        },
        (err: unknown) => {
          if (still()) reject(err instanceof Error ? err : new Error(String(err)));
        },
      );
    });
  }

  /**
   * `api` with every answer bound to the life that asked (`mine`): the scene calls this instead of the API itself,
   * so no request of its can be answered into a later life. Things that are not functions, and results that are not
   * promises, pass through.
   */
  bind<A extends object>(api: A): A {
    return new Proxy(api, {
      get: (target, key, receiver): unknown => {
        const member: unknown = Reflect.get(target, key, receiver);
        if (typeof member !== 'function') return member;
        return (...args: unknown[]): unknown => {
          const out: unknown = Reflect.apply(member, target, args);
          return out instanceof Promise ? this.mine(out) : out;
        };
      },
    });
  }
}

/** What `answerLands()` asks of a scene: Phaser's `this.scene` (its ScenePlugin) is one. */
export interface SceneUp {
  isActive(): boolean;
  isPaused(): boolean;
}

/**
 * Whether an answer that comes now still has a scene to land in (#506, #615, #618): a running scene takes it, and so
 * does a paused one; a stopped one drops it. Paused is not stopped: a phone turned upright has every scene paused
 * under the portrait line (ui/portrait.ts) and resumes them where they were, so an answer dropped there leaves the
 * screen waiting for good once the phone is turned back ("..." on the gate, a START RUN that never starts, a pack
 * that never fills). Every scene's answer handler asks this, never `scene.isActive()` alone.
 *
 * A paused scene is not stepped: its clock (`time.now`) stands still and its `update` does not run. A handler that
 * starts something timed from the answer holds it for its next `update` instead (CreationScene's closing line).
 */
export function answerLands(scene: SceneUp): boolean {
  return scene.isActive() || scene.isPaused();
}
