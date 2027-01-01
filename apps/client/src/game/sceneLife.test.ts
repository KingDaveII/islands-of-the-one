import { ApiErrorCode, type MeResponse } from '@iot/shared';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { accountStore, createApi, onSessionEnded } from '../api.js';
import { answerLands, Landing, SceneLife } from './sceneLife.js';

const ME: MeResponse = {
  account: { username: 'mira', createdAt: '2026-10-14T12:00:00.000Z' },
  kindled: null,
};

/** A promise settled by hand, as a request answered when the test says so. */
function held<T>(): { asked: Promise<T>; answer: (value: T) => void; fail: (err: Error) => void } {
  let answer!: (value: T) => void;
  let fail!: (err: Error) => void;
  const asked = new Promise<T>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { asked, answer, fail };
}

/** Long enough for every promise callback already due to run. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("a scene's life (#517)", () => {
  it('hands an answer to the life that asked', async () => {
    const life = new SceneLife();
    life.begin();
    expect(life.alive).toBe(true);
    const req = held<string>();
    const mine = life.mine(req.asked);
    req.answer('basket');
    expect(await mine).toBe('basket');
    const refused = held<string>();
    const failing = life.mine(refused.asked);
    refused.fail(new Error('down'));
    await expect(failing).rejects.toThrow('down');
  });

  it('drops an answer that comes after the scene stopped', async () => {
    const life = new SceneLife();
    life.begin();
    const seen: string[] = [];
    const req = held<string>();
    void life.mine(req.asked).then((value) => seen.push(value));
    life.end();
    expect(life.alive).toBe(false);
    req.answer('late');
    await settled();
    expect(seen).toEqual([]);
  });

  it("drops an earlier life's answer in the scene's next life, a rejection too", async () => {
    const life = new SceneLife();
    life.begin();
    const seen: string[] = [];
    const first = held<string>();
    const broken = held<string>();
    void life.mine(first.asked).then((value) => seen.push(value));
    void life.mine(broken.asked).then(
      (value) => seen.push(value),
      () => seen.push('rejected'),
    );
    life.end();
    life.begin();
    const second = held<string>();
    void life.mine(second.asked).then((value) => seen.push(value));
    first.answer('first life');
    broken.fail(new Error('first life'));
    second.answer('second life');
    await settled();
    expect(seen).toEqual(['second life']);
  });

  it('drops a request made before any life began', async () => {
    const life = new SceneLife();
    const seen: string[] = [];
    void life.mine(Promise.resolve('early')).then((value) => seen.push(value));
    life.begin();
    await settled();
    expect(seen).toEqual([]);
  });

  it('binds every method of an API to the life that called it', async () => {
    const life = new SceneLife();
    const late = held<string>();
    const raw = {
      name: 'raw',
      calls: 0,
      holding(this: { calls: number }, tag: string): Promise<string> {
        this.calls += 1;
        return tag === 'late' ? late.asked : Promise.resolve(tag);
      },
      plain: (n: number): number => n + 1,
    };
    const bound = life.bind(raw);
    life.begin();
    expect(bound.name).toBe('raw');
    expect(bound.plain(1)).toBe(2);
    expect(await bound.holding('now')).toBe('now');
    const seen: string[] = [];
    void bound.holding('late').then((value) => seen.push(value));
    // The methods run on the API itself, not on the wrapper.
    expect(raw.calls).toBe(2);
    life.end();
    life.begin();
    late.answer('late');
    await settled();
    expect(seen).toEqual([]);
    expect(await bound.holding('again')).toBe('again');
  });

  it('keeps "Not signed in." of an ended session out of the holding the player reopened', async () => {
    // The holding's heartbeat is on its way when the session ends; the player signs in again and reopens the
    // holding (the same scene object, a new life) before that heartbeat is answered `401`.
    const answers: ((res: Response) => void)[] = [];
    const api = createApi(() => new Promise<Response>((resolve) => answers.push(resolve)));
    const refusal = (): Response =>
      new Response(JSON.stringify({ error: ApiErrorCode.NotSignedIn, message: 'Not signed in.' }), {
        status: 401,
      });
    let left = 0;
    onSessionEnded(() => {
      left += 1;
    });
    try {
      const life = new SceneLife();
      const holding = life.bind(api);
      const lines: string[] = [];
      const show = (res: Awaited<ReturnType<typeof api.holding>>): void => {
        if (!res.ok) lines.push(res.message);
      };
      accountStore.current = ME;
      life.begin();
      void holding.holding().then(show); // the heartbeat, answered last
      void holding.holding().then(show); // the request that finds the session gone
      answers[1]?.(refusal());
      await settled();
      // The session's end is acted on once; main.ts stops the holding, so its life ends.
      expect(left).toBe(1);
      expect(accountStore.current).toBeNull();
      life.end();
      accountStore.current = ME;
      life.begin();
      answers[0]?.(refusal());
      await settled();
      // The old heartbeat's answer signs nobody out (api.ts) and reaches no handler of the new holding.
      expect(left).toBe(1);
      expect(accountStore.current).toEqual(ME);
      expect(lines).toEqual(['Not signed in.']);
    } finally {
      onSessionEnded(null);
      accountStore.current = null;
      accountStore.notice = null;
    }
  });
});

/**
 * The account form (#535): its log-in and register handler took whatever answer came, in whatever opening of the
 * form it came, so a log-in sent from one opening signed the next opening's player in and left the form under them.
 * `AccountScene` now asks through `life.bind(api)`; this plays its handler against the real API client.
 */
describe("the account form's answer (#535)", () => {
  it('a log-in answered after the form was left and opened again reaches nobody: no account set, no line, no leaving', async () => {
    const answers: ((res: Response) => void)[] = [];
    const api = createApi(() => new Promise<Response>((resolve) => answers.push(resolve)));
    const me = (): Response => new Response(JSON.stringify(ME), { status: 200 });
    const refusal = (): Response =>
      new Response(JSON.stringify({ error: ApiErrorCode.WrongCredentials, message: 'Wrong username or password.' }), { status: 401 });
    const life = new SceneLife();
    const form = life.bind(api);
    // The form's handler, as AccountScene.send has it.
    const seen = { busy: false, error: '', left: 0 };
    const send = (mode: 'login' | 'register'): void => {
      seen.busy = true;
      seen.error = '...';
      const body = { username: 'mira', password: 'correct horse' };
      void (mode === 'login' ? form.login(body) : form.register(body)).then((res) => {
        seen.busy = false;
        if (!res.ok) {
          seen.error = res.message;
          return;
        }
        accountStore.current = res.value;
        seen.left += 1;
      });
    };
    /** The scene's `create`: a new opening, its fields as new. */
    const open = (): void => {
      life.begin();
      seen.busy = false;
      seen.error = '';
    };
    try {
      accountStore.current = null;
      open();
      send('login');
      send('register');
      // The form is left (shutdown) and opened again before either is answered.
      life.end();
      open();
      answers[0]?.(me());
      answers[1]?.(refusal());
      await settled();
      expect(accountStore.current).toBeNull();
      expect(seen).toEqual({ busy: false, error: '', left: 0 });
      // The new opening's own log-in is answered as ever, a refusal and then the account.
      send('login');
      answers[2]?.(refusal());
      await settled();
      expect(seen).toEqual({ busy: false, error: 'Wrong username or password.', left: 0 });
      send('login');
      answers[3]?.(me());
      await settled();
      expect(accountStore.current).toEqual(ME);
      expect(seen.left).toBe(1);
    } finally {
      accountStore.current = null;
    }
  });
});

/**
 * The holding's RESUME listener (#530): `create` added it with `events.on` on every start of the scene and nothing
 * took it off, so the Nth opening of the holding sent N heartbeats on each resume. Phaser keeps a scene's emitter
 * for the scene object's whole life; Node's stands in for it here.
 */
describe("a scene's listeners (#530)", () => {
  it('the plain `on` in create piles up, one more with every start of the scene', () => {
    const events = new EventEmitter();
    let refreshed = 0;
    for (let start = 0; start < 3; start += 1)
      events.on('resume', () => {
        refreshed += 1;
      });
    events.emit('resume');
    expect(events.listenerCount('resume')).toBe(3);
    expect(refreshed).toBe(3);
  });

  it('`listen` is for one life: the end takes it off, so a restarted scene hears an event once', () => {
    const events = new EventEmitter();
    const life = new SceneLife();
    let refreshed = 0;
    for (let start = 0; start < 3; start += 1) {
      life.begin();
      life.listen(events, 'resume', () => {
        refreshed += 1;
      });
      expect(events.listenerCount('resume')).toBe(1);
      if (start < 2) {
        life.end();
        expect(events.listenerCount('resume')).toBe(0);
      }
    }
    events.emit('resume');
    expect(refreshed).toBe(1);
    life.end();
    events.emit('resume');
    expect(refreshed).toBe(1);
    expect(events.listenerCount('resume')).toBe(0);
  });

  it('takes off every listener of the life and nobody else\'s, and ending twice is harmless', () => {
    const events = new EventEmitter();
    const life = new SceneLife();
    const heard: string[] = [];
    events.on('resume', () => heard.push('other'));
    life.begin();
    life.listen(events, 'resume', () => heard.push('resume'));
    life.listen(events, 'pause', () => heard.push('pause'));
    life.end();
    life.end();
    events.emit('resume');
    events.emit('pause');
    expect(heard).toEqual(['other']);
  });
});

describe('where an answer lands (#615, #618)', () => {
  const scene = (active: boolean, paused: boolean) => ({ isActive: () => active, isPaused: () => paused });

  it('a running scene takes its answer', () => {
    expect(answerLands(scene(true, false))).toBe(true);
  });

  it('a scene paused under the portrait line takes it too: it resumes where it was, and would wait for good', () => {
    expect(answerLands(scene(false, true))).toBe(true);
  });

  it('a stopped scene drops it', () => {
    expect(answerLands(scene(false, false))).toBe(false);
  });
});

describe('an answer that starts something timed waits for a paused scene\'s next update (#618, #620)', () => {
  const scene = (paused: boolean) => ({ isPaused: () => paused });

  it('lands at once in a running scene', () => {
    const landing = new Landing();
    const seen: string[] = [];
    landing.land(scene(false), () => seen.push('a'));
    expect(seen).toEqual(['a']);
    expect(landing.waiting).toBe(0);
  });

  it('is held while the scene is paused, and lands at the next step, once, in the order the answers came', () => {
    const landing = new Landing();
    const seen: string[] = [];
    landing.land(scene(true), () => seen.push('a'));
    landing.land(scene(true), () => seen.push('b'));
    expect(seen).toEqual([]);
    expect(landing.waiting).toBe(2);
    landing.step();
    expect(seen).toEqual(['a', 'b']);
    landing.step();
    expect(seen).toEqual(['a', 'b']);
  });

  it('a new opening takes nothing held for the last one', () => {
    const landing = new Landing();
    const seen: string[] = [];
    landing.land(scene(true), () => seen.push('a'));
    landing.drop();
    landing.step();
    expect(seen).toEqual([]);
  });
});
