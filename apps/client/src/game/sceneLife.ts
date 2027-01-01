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
 * that never fills). Every scene's answer handler asks this, never `scene.isActive()` alone, with one exception
 * kept on purpose: the run's Take (`GameScene.take`) asks `scene.isActive()`. The Take itself is recorded before
 * that question (`PickupWorld.answer`: the thing is gone from the room either way), and all the question guards is
 * the float `+1 <ITEM>` or the full-pack line, drawn on the effects' clock, which stands still under the pause.
 * Dropped under the portrait line, the player loses that one line and nothing waits on it (#618).
 *
 * This asks only whether there is a scene, not whether it is the opening that asked: Phaser reuses the scene's
 * object, so a screen left and opened again is "up" for an answer to its earlier opening too (#620: a START RUN
 * that waited started its run in the reopened start screen). The request itself is bound to its opening with
 * `SceneLife` (`bind` for the API, `mine` for anything else), in every scene that asks the server but two, which
 * are safe by other means (#625):
 *
 * - the run (`GameScene`): each run makes its own `PickupWorld`, and the answers go to that object, not to the
 *   scene. The pickups read (`GoneAsk`) writes only into the world it was made for; the Take records into its
 *   world and then draws only if that world is still the scene's (`world !== this.pickupWorld`: a later run has
 *   another), the exception above. The run's end goes through `serverRuns`, which keys every answer by run id;
 * - the results screen (`ResultsScene`): it sends nothing of its own. It reads the end `serverRuns` already holds
 *   for the run it was opened with, on its own `update`, so there is no handler for a late answer to run in.
 *
 * And one answer is left unbound on purpose: the start screen's LOG OUT (`StartScene.logOut`, accounts.md).
 *
 * A paused scene is not stepped: its clock (`time.now`) stands still and its `update` does not run. A handler that
 * starts something timed from the answer holds it for its next `update` instead (`Landing`).
 */
export function answerLands(scene: SceneUp): boolean {
  return scene.isActive() || scene.isPaused();
}

/**
 * What an answer does to its screen, done at once in a running scene and at the scene's next `update` in a paused
 * one (#618, #620). A paused scene's clock stands still (Phaser sets `time.now` only on a frame the scene is
 * stepped) and jumps over the whole pause on the first frame back, so anything timed from `time.now` under the
 * portrait line is over, unread, when the screen returns: the creation screen's closing line, a refusal's two
 * seconds in the inventory. Held, it is stamped by the first frame the player sees.
 *
 * The scene calls `land()` in the answer's handler, `step()` first thing in `update` and `drop()` in `create`.
 */
export class Landing {
  private held: (() => void)[] = [];

  /** `fn` now, or, while `scene` is paused, at the next `step()`; held answers keep the order they came in. */
  land(scene: Pick<SceneUp, 'isPaused'>, fn: () => void): void {
    if (scene.isPaused()) this.held.push(fn);
    else fn();
  }

  /** The scene's `update`: what was held is done now. */
  step(): void {
    for (const fn of this.held.splice(0)) fn();
  }

  /** A new opening takes nothing held for the last one. */
  drop(): void {
    this.held = [];
  }

  /** How many answers wait for the next `step()` (tests). */
  get waiting(): number {
    return this.held.length;
  }
}
