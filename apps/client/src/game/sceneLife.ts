/**
 * One life of a scene, from its `create` to its shutdown (#506, #517). Phaser reuses a scene's object: a request sent
 * in one life can be answered in the next (the session ended, the player signed in again and reopened the screen
 * before the old answer came), and a plain "is the scene up?" flag is true again by then. So an answer is handed
 * only to the life that asked: `mine()` wraps the request, and what comes back after that life ended never settles,
 * in whatever life the scene is by then. Its handlers simply never run, which is what a stopped scene wants.
 *
 * No Phaser here: the scene calls `begin()` in `create` and `end()` on shutdown.
 */
export class SceneLife {
  private life = 0;
  private up = false;

  /** A new life starts (the scene's `create`): nothing asked before it is answered from here on. */
  begin(): void {
    this.life += 1;
    this.up = true;
  }

  /** This life is over (the scene's shutdown). */
  end(): void {
    this.up = false;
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
