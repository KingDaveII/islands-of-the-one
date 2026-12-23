import { afterEach, describe, expect, it } from 'vitest';
import { accountStore, createApi, onSessionEnded } from '../api.js';
import { isUp, leaveForAccount, scenesToStop, scenesUp, type SceneBook, type SceneNow, type UpBounds } from './sessionEndScenes.js';

/** Phaser 3's scene statuses, in its order (`phaser/src/scene/const.js`); main.ts hands the two bounds in from Phaser itself. */
const S = { PENDING: 0, INIT: 1, START: 2, LOADING: 3, CREATING: 4, RUNNING: 5, PAUSED: 6, SLEEPING: 7, SHUTDOWN: 8, DESTROYED: 9 } as const;
const BOUNDS: UpBounds = { START: S.START, SLEEPING: S.SLEEPING };

/** A scene manager as main.ts gives it, recording what was stopped and started, in order. */
function book(scenes: SceneNow[]): SceneBook & { did: string[]; queued: SceneNow[]; step(): void } {
  const did: string[] = [];
  const queued: SceneNow[] = [];
  let after: (() => void)[] = [];
  return {
    did,
    /** Scene starts Phaser holds for the next frame: each with the status it has once that frame played it. */
    queued,
    /** The next frame's step: the queued starts are played, then what waits for the step's end runs, once. */
    step: () => {
      for (const next of queued.splice(0)) {
        did.push(`queued start ${next.key}`);
        const scene = scenes.find((s) => s.key === next.key);
        if (scene) scene.status = next.status;
        else scenes.push({ ...next });
      }
      const run = after;
      after = [];
      for (const fn of run) fn();
    },
    afterStep: (fn) => {
      after.push(fn);
    },
    scenes: () => scenes,
    stop: (key) => {
      did.push(`stop ${key}`);
      const scene = scenes.find((s) => s.key === key);
      if (scene) scene.status = S.SHUTDOWN;
    },
    start: (key) => {
      did.push(`start ${key}`);
      // The form started by the session's end is up from here on (the scenes a test lists it among).
      const scene = scenes.find((s) => s.key === key);
      if (scene) scene.status = S.RUNNING;
    },
  };
}

describe('the scenes a session that ended stops (#506)', () => {
  it('counts a scene as up from its start to its sleep: loading and creating too, never one not started or shut down', () => {
    const up = Object.entries(S)
      .filter(([, status]) => isUp({ key: 'x', status }, BOUNDS))
      .map(([name]) => name);
    expect(up).toEqual(['START', 'LOADING', 'CREATING', 'RUNNING', 'PAUSED', 'SLEEPING']);
  });

  it('stops a scene still in its preload or create: the first opening of the run, the holding or the inventory', () => {
    const scenes: SceneNow[] = [
      { key: 'gate', status: S.SHUTDOWN },
      { key: 'start', status: S.RUNNING },
      { key: 'holding', status: S.LOADING },
      { key: 'game', status: S.START },
      { key: 'inventory', status: S.CREATING },
      { key: 'results', status: S.INIT },
    ];
    expect(scenesToStop(scenes, BOUNDS)).toEqual(['start', 'holding', 'game', 'inventory']);
  });

  it('a run in play is no exception: the run, the toast strip over it, then the account scene; the portrait notice stays', () => {
    const b = book([
      { key: 'gate', status: S.SHUTDOWN },
      { key: 'account', status: S.SHUTDOWN },
      { key: 'start', status: S.SHUTDOWN },
      { key: 'game', status: S.RUNNING },
      { key: 'toasts', status: S.RUNNING },
      { key: 'portrait', status: S.RUNNING },
    ]);
    leaveForAccount(b, BOUNDS);
    expect(b.did).toEqual(['stop game', 'stop toasts', 'start account']);
    expect(scenesUp(b.scenes(), BOUNDS)).toEqual(['account', 'portrait']);
    // The next frame has nothing queued: nothing more is stopped, and the form stays.
    b.step();
    expect(b.did).toEqual(['stop game', 'stop toasts', 'start account']);
    expect(scenesUp(b.scenes(), BOUNDS)).toEqual(['account', 'portrait']);
  });

  it('stops a scene whose start Phaser had queued for the next frame, running or still loading; the form stays (#517)', () => {
    // The holding's Esc asked for the start screen (`this.scene.start`: played next frame); the session's end lands first.
    const b = book([
      { key: 'account', status: S.SHUTDOWN },
      { key: 'start', status: S.SHUTDOWN },
      { key: 'holding', status: S.RUNNING },
      { key: 'toasts', status: S.RUNNING },
      { key: 'portrait', status: S.RUNNING },
    ]);
    b.queued.push({ key: 'start', status: S.RUNNING }, { key: 'inventory', status: S.LOADING });
    leaveForAccount(b, BOUNDS);
    expect(b.did).toEqual(['stop holding', 'stop toasts', 'start account']);
    b.step();
    expect(b.did.slice(3)).toEqual(['queued start start', 'queued start inventory', 'stop start', 'stop inventory']);
    expect(scenesUp(b.scenes(), BOUNDS)).toEqual(['account', 'portrait']);
    // Once: a screen opened in a later frame (after signing in) is left alone.
    b.queued.push({ key: 'start', status: S.RUNNING });
    b.step();
    expect(scenesUp(b.scenes(), BOUNDS)).toEqual(['account', 'start', 'portrait']);
  });

  it('stops the holding paused under its inventory, and a scene asleep', () => {
    const b = book([
      { key: 'holding', status: S.PAUSED },
      { key: 'inventory', status: S.RUNNING },
      { key: 'sleep', status: S.SLEEPING },
      { key: 'portrait', status: S.RUNNING },
    ]);
    leaveForAccount(b, BOUNDS);
    expect(b.did).toEqual(['stop holding', 'stop inventory', 'stop sleep', 'start account']);
  });

  it('restarts the account scene when it is the one up (a form already open shows the line)', () => {
    const b = book([{ key: 'account', status: S.RUNNING }]);
    leaveForAccount(b, BOUNDS);
    expect(b.did).toEqual(['stop account', 'start account']);
  });
});

describe("a run's request answered not-signed-in stops the run and opens the form (#506, wired as main.ts wires it)", () => {
  afterEach(() => {
    onSessionEnded(null);
    accountStore.current = null;
    accountStore.notice = null;
  });

  for (const [what, ask] of [
    ["a run's end", (api: ReturnType<typeof createApi>) => api.runEnd({ runId: 'r', inputs: [] })],
    ['a Take in a run', (api: ReturnType<typeof createApi>) => api.pickupTake({ pickupId: 'p' })],
    ["a run's pickups", (api: ReturnType<typeof createApi>) => api.pickups()],
  ] as const)
    it(`${what}: the run's scene is stopped before the run sees the answer`, async () => {
      accountStore.current = { account: { username: 'mira', createdAt: '2026-10-14T12:00:00.000Z' }, kindled: null };
      const b = book([
        { key: 'game', status: S.RUNNING },
        { key: 'toasts', status: S.RUNNING },
        { key: 'portrait', status: S.RUNNING },
      ]);
      onSessionEnded(() => {
        leaveForAccount(b, BOUNDS);
      });
      const api = createApi(() =>
        Promise.resolve(new Response(JSON.stringify({ error: 'not-signed-in', message: 'Not signed in.' }), { status: 401, headers: { 'content-type': 'application/json' } })),
      );
      const seenByTheRun = await ask(api).then(() => [...b.did]);
      expect(seenByTheRun).toEqual(['stop game', 'stop toasts', 'start account']);
      expect(accountStore.current).toBeNull();
      expect(accountStore.notice).toBe('Not signed in.');
    });
});
