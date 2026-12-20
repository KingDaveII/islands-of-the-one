import { ApiErrorCode, type MeResponse } from '@iot/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accountStore, createApi, onSessionEnded, takeAccountNotice, type Api, type ApiResult } from './api.js';

/**
 * A session that ended under an open page (GAME DESIGN, "A start the server refuses": one rule for every screen;
 * #488, #506): whatever request finds out, the API client forgets the account, leaves the server's line for the
 * account screen and goes there. Each screen's request is checked here through the client's API; in a browser,
 * with the real scenes and a real server, by `tools/screenshots-506.mjs`.
 */
const LINE = 'Not signed in.';
const ME: MeResponse = { account: { username: 'mira', createdAt: '2026-10-14T12:00:00.000Z' }, kindled: null };
const AGAIN: MeResponse = { account: { username: 'mira', createdAt: '2026-10-14T12:00:00.000Z' }, kindled: null };

const answer = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const notSignedIn = (): Response => answer(401, { error: 'not-signed-in', message: LINE });
/** An API whose server answers every request with `res()`. */
const serverSays = (res: () => Response): Api => createApi(() => Promise.resolve(res()));
/** An API whose answers wait until the test gives them, in the order asked. */
function held(): { api: Api; give: ((res: Response) => void)[] } {
  const give: ((res: Response) => void)[] = [];
  const api = createApi(() => new Promise<Response>((resolve) => give.push(resolve)));
  return { api, give };
}

/** How many times the client was sent to the account scene (main.ts stops the scenes and starts it). */
let toAccount = 0;

beforeEach(() => {
  accountStore.current = ME;
  accountStore.notice = null;
  toAccount = 0;
  onSessionEnded(() => {
    toAccount += 1;
  });
});
afterEach(() => {
  onSessionEnded(null);
  accountStore.current = null;
  accountStore.notice = null;
});

/** The session ended: nobody signed in, the client sent to the account scene once, the line there once. */
function expectSignInForm(line = LINE): void {
  expect(accountStore.current).toBeNull();
  expect(toAccount).toBe(1);
  expect(takeAccountNotice()).toBe(line);
  expect(takeAccountNotice()).toBeNull();
}
/** Nothing happened to the account: the screen that asked keeps its own handling of the answer. */
function expectStillSignedIn(who: MeResponse = ME): void {
  expect(accountStore.current).toBe(who);
  expect(toAccount).toBe(0);
  expect(accountStore.notice).toBeNull();
}

/** One request of every screen, by the surface the player is on. */
const SURFACES: Record<string, (api: Api) => Promise<ApiResult<unknown>>> = {
  "the holding's load": (api) => api.holding(),
  'a station action: work': (api) => api.holdingWork({ stationId: 'thicket' }),
  'a station action: stop': (api) => api.holdingStop(),
  'a station action: take all': (api) => api.holdingTake({ stationId: 'thicket' }),
  "the inventory's load": (api) => api.inventory(),
  'a move': (api) => api.move({ itemId: 'black-stone', from: 'store', to: 'pack', quantity: 1 }),
  'a slot': (api) => api.inventorySlot({ slot: 0, itemId: 'ration' }),
  'START RUN': (api) => api.runStart({ seed: 1, weapon: 'hookblade' }),
  "a run's end": (api) => api.runEnd({ runId: 'r', inputs: [] }),
  "a run's pickups": (api) => api.pickups(),
  'a Take in a run': (api) => api.pickupTake({ pickupId: 'p' }),
  'the away card seen': (api) => api.awaySeen({ to: '2026-10-14T12:00:00.000Z' }),
  "the island's Name": (api) => api.writName({ name: 'x' }),
  'feeding the Writ': (api) => api.writFeed({ fill: true }),
  "Kesh's sliver": (api) => api.keshSliver(),
  "Kesh's word": (api) => api.keshWord(),
  "Kesh's seeds": (api) => api.keshSeeds(),
  'a plot sentence': (api) => api.plotsName({ plotId: 'p', ground: 'g', virtue: 'v' }),
  'sowing a plot': (api) => api.plotsSow({ plotId: 'p' }),
  'building a piece': (api) => api.plotsBuild({ plotId: 'p', pieceId: 'x', col: 0, row: 0, rotation: 0 }),
  'moving a piece': (api) => api.plotsMove({ plotId: 'p', pieceId: 'x', col: 0, row: 0, rotation: 0 }),
  'taking a piece down': (api) => api.plotsTakeDown({ plotId: 'p', pieceId: 'x' }),
  'the rack': (api) => api.rackChoose({ weaponId: 'hookblade' }),
  "the creation screen's CONFIRM": (api) => api.createKindled({ name: 'Mira', remembrance: 'ash' }),
  'a later /api/me, with an account known': (api) => api.me(),
};

describe('a session that ended under an open page: every screen leads to the sign-in form (#506)', () => {
  for (const [surface, ask] of Object.entries(SURFACES))
    it(`${surface} answered not-signed-in empties the account store, sets the notice and goes to the account scene`, async () => {
      const res = await ask(serverSays(notSignedIn));
      // The screen that asked still gets the answer; by then it is stopped.
      expect(res).toEqual({ ok: false, status: 401, error: 'not-signed-in', message: LINE });
      expectSignInForm();
    });

  it('covers every request of the client but the account screen\'s own and /health', () => {
    const asked = new Set<string>();
    const spy = new Proxy(serverSays(notSignedIn), {
      get: (target, name): unknown => {
        asked.add(String(name));
        return Reflect.get(target, name);
      },
    });
    for (const ask of Object.values(SURFACES)) void ask(spy);
    const all = Object.keys(serverSays(notSignedIn)).sort();
    expect([...asked, 'health', 'login', 'logout', 'register'].sort()).toEqual(all);
  });

  it('the client is on its way to the account scene before the screen that asked sees the answer', async () => {
    const seen: { signedIn: boolean; toAccount: number }[] = [];
    await serverSays(notSignedIn)
      .holding()
      .then(() => seen.push({ signedIn: accountStore.current !== null, toAccount }));
    expect(seen).toEqual([{ signedIn: false, toAccount: 1 }]);
  });

  it('the line reads once: two requests of one screen answered not-signed-in open the form once', async () => {
    // The holding's heartbeat asks for the holding and the inventory together.
    const api = serverSays(notSignedIn);
    await Promise.all([api.holding(), api.inventory()]);
    expectSignInForm();
  });

  it('the code decides, not the words', async () => {
    await serverSays(() => answer(401, { error: 'not-signed-in', message: 'Whatever the server says.' })).holding();
    expectSignInForm('Whatever the server says.');
    accountStore.current = ME;
    toAccount = 0;
    for (const code of Object.values(ApiErrorCode)) {
      if (code === ApiErrorCode.NotSignedIn) continue;
      await serverSays(() => answer(401, { error: code, message: LINE })).holding();
      expectStillSignedIn();
    }
  });

  it("other failures keep each screen's handling: unreachable, pack-full and the rest change nothing here", async () => {
    const move = { itemId: 'black-stone', from: 'store', to: 'pack', quantity: 1 } as const;
    expect(await serverSays(() => answer(409, { error: 'pack-full', message: 'Pack full.' })).move(move)).toMatchObject({ error: 'pack-full', message: 'Pack full.' });
    expectStillSignedIn();
    expect(await serverSays(() => new Response('<html>', { status: 502 })).holding()).toMatchObject({ error: 'unreachable' });
    expectStillSignedIn();
    expect(await createApi(() => Promise.reject(new TypeError('Failed to fetch'))).inventory()).toMatchObject({ status: 0, error: 'unreachable' });
    expectStillSignedIn();
    // A 401 that is not the API's error body says nothing about the session.
    expect(await serverSays(() => new Response('Unauthorized', { status: 401 })).holding()).toMatchObject({ error: 'unreachable' });
    expectStillSignedIn();
  });

  it("the account screen's own requests keep their own lines, and LOG OUT opens the form with none", async () => {
    const api = serverSays(notSignedIn);
    const who = { username: 'mira', password: 'correct horse' };
    expect(await api.login(who)).toMatchObject({ error: 'not-signed-in' });
    expect(await api.register(who)).toMatchObject({ error: 'not-signed-in' });
    expectStillSignedIn();
    // A log-out answered not-signed-in (the session was gone already) is a log-out all the same: no line.
    expect(await api.logout()).toMatchObject({ error: 'not-signed-in' });
    expect(accountStore.current).toBeNull();
    expect(toAccount).toBe(0);
    expect(accountStore.notice).toBeNull();
    accountStore.current = ME;
    // LOG OUT, as the start screen does it: the form opens with no line.
    await serverSays(() => new Response(null, { status: 204 })).logout();
    expect(accountStore.current).toBeNull();
    expect(takeAccountNotice()).toBeNull();
    expect(toAccount).toBe(0);
  });

  it("a request sent with nobody signed in is no news: the page's first /api/me, a signed-out screen's load", async () => {
    accountStore.current = null;
    const api = serverSays(notSignedIn);
    expect(await api.me()).toMatchObject({ error: 'not-signed-in' });
    expect(await api.holding()).toMatchObject({ error: 'not-signed-in' });
    expect(accountStore.current).toBeNull();
    expect(toAccount).toBe(0);
    expect(takeAccountNotice()).toBeNull();
  });

  it('a late answer to an earlier request does not sign the new session out, or reopen the form', async () => {
    const { api, give } = held();
    // Two requests leave under the first sign-in; the session ends; the first answer says so.
    const slow = api.holdingWork({ stationId: 'thicket' });
    const first = api.holding();
    give[1]?.(notSignedIn());
    await first;
    expectSignInForm();
    // The player signs in again from the form (the account scene sets who is signed in).
    accountStore.current = AGAIN;
    toAccount = 0;
    // The other request's answer arrives only now: it is about the session that ended, not this one.
    give[0]?.(notSignedIn());
    expect(await slow).toMatchObject({ ok: false, error: 'not-signed-in' });
    expectStillSignedIn(AGAIN);
    // A request of the new sign-in answered not-signed-in still ends it.
    await serverSays(notSignedIn).inventory();
    expectSignInForm();
  });

  it('LOG OUT counts from when it is sent: a request on its way answered not-signed-in before the log-out is answered opens no form and leaves no line', async () => {
    const { api, give } = held();
    // The holding's heartbeat is on its way when the player presses LOG OUT.
    const heartbeat = api.holding();
    const stock = api.inventory();
    const out = api.logout();
    // Nobody is signed in from the moment the log-out leaves, before any answer.
    expect(accountStore.current).toBeNull();
    // The server ends the session, then answers the heartbeat first: not-signed-in. It is no news.
    give[0]?.(notSignedIn());
    expect(await heartbeat).toMatchObject({ ok: false, error: 'not-signed-in' });
    expect(toAccount).toBe(0);
    expect(accountStore.notice).toBeNull();
    // Then the log-out's own answer, and the other request's after it.
    give[2]?.(new Response(null, { status: 204 }));
    expect(await out).toEqual({ ok: true, value: undefined });
    give[1]?.(notSignedIn());
    await stock;
    expect(accountStore.current).toBeNull();
    expect(toAccount).toBe(0);
    expect(takeAccountNotice()).toBeNull();
  });

  it('a log-out the server never answers is a log-out all the same: a late not-signed-in leaves no line', async () => {
    const { api, give } = held();
    const slow = api.inventory();
    const out = api.logout();
    give[0]?.(notSignedIn());
    await slow;
    give[1]?.(new Response('<html>', { status: 502 }));
    expect(await out).toMatchObject({ ok: false, error: 'unreachable' });
    expect(accountStore.current).toBeNull();
    expect(toAccount).toBe(0);
    expect(takeAccountNotice()).toBeNull();
  });

  it('a late answer after LOG OUT leaves the form without a line, also with the same account signed in again', async () => {
    const { api, give } = held();
    const slow = api.inventory();
    // LOG OUT, sent and answered: the form opens with no line.
    void api.logout();
    give[1]?.(new Response(null, { status: 204 }));
    give[0]?.(notSignedIn());
    await slow;
    expect(toAccount).toBe(0);
    expect(takeAccountNotice()).toBeNull();
    // Signed in again as the same account before the answer: still a new sign-in.
    accountStore.current = ME;
    const older = api.inventory();
    accountStore.current = null;
    accountStore.current = ME;
    give[2]?.(notSignedIn());
    await older;
    expectStillSignedIn();
  });
});
