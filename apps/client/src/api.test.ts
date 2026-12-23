import { API_REQUEST_TIMEOUT_MS, ApiRoute, HEALTH_ROUTE, PROTOCOL_HEADER, PROTOCOL_VERSION, type MeResponse } from '@iot/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApi, unanswered, UNREACHABLE, type ApiResult } from './api.js';

const ME: MeResponse = {
  account: { username: 'mira', createdAt: '2026-10-14T12:00:00.000Z' },
  kindled: null,
};

/** A fetch that answers with `status` and `body`, recording the calls. */
function fake(status: number, body?: unknown) {
  const calls: { input: string; init: RequestInit }[] = [];
  const fetchFn = (input: string, init: RequestInit): Promise<Response> => {
    calls.push({ input, init });
    const text = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body);
    return Promise.resolve(new Response(text, { status }));
  };
  return { calls, api: createApi(fetchFn) };
}

describe('the API client', () => {
  it("GETs /health for the server's build; a page that answers with HTML is unreachable", async () => {
    const { calls, api } = fake(200, {
      status: 'ok',
      db: 'postgres',
      version: 'abc1234',
      protocolVersion: 1,
    });
    expect(await api.health()).toEqual({
      ok: true,
      value: { status: 'ok', db: 'postgres', version: 'abc1234', protocolVersion: 1 },
    });
    expect(calls[0]?.input).toBe(HEALTH_ROUTE);
    expect(calls[0]?.init).toMatchObject({ method: 'GET' });
    expect(await fake(200, '<!doctype html><title>dev</title>').api.health()).toMatchObject({
      ok: false,
      error: 'unreachable',
    });
    expect(await fake(503, { status: 'error', db: 'postgres' }).api.health()).toMatchObject({
      ok: false,
      error: 'unreachable',
    });
  });

  it('GETs /api/me with cookies and checks the response shape', async () => {
    const { calls, api } = fake(200, ME);
    expect(await api.me()).toEqual({ ok: true, value: ME });
    expect(calls[0]?.input).toBe(ApiRoute.Me);
    expect(calls[0]?.init).toMatchObject({ method: 'GET', credentials: 'include' });
  });

  it('GETs the inventory by place and checks its shape', async () => {
    const inventory = {
      purse: [{ itemId: 'sealed-gin', quantity: 12 }],
      pack: [],
      store: [{ itemId: 'black-stone', quantity: 3 }],
      baskets: {},
      slots: [null, null],
    };
    const { calls, api } = fake(200, inventory);
    expect(await api.inventory()).toEqual({ ok: true, value: inventory });
    expect(calls[0]?.input).toBe(ApiRoute.Inventory);
    expect(calls[0]?.init).toMatchObject({ method: 'GET', credentials: 'include' });
    expect(
      await fake(200, {
        ...inventory,
        purse: [{ itemId: 'sealed-gin', quantity: -1 }],
      }).api.inventory(),
    ).toMatchObject({
      ok: false,
      error: 'unreachable',
    });
    // Task 2's shape no longer passes.
    expect(await fake(200, { items: [] }).api.inventory()).toMatchObject({
      ok: false,
      error: 'unreachable',
    });
  });

  it('POSTs a move and answers the new inventory, or the refusal', async () => {
    const inventory = {
      purse: [],
      pack: [{ itemId: 'black-stone', quantity: 3 }],
      store: [],
      baskets: {},
      slots: [null, null],
    };
    const { calls, api } = fake(200, inventory);
    const body = { itemId: 'black-stone', from: 'store', to: 'pack', quantity: 3 } as const;
    expect(await api.move(body)).toEqual({ ok: true, value: inventory });
    const slot = await fake(200, { ...inventory, slots: ['ration', null] }).api.inventorySlot({ slot: 0, itemId: 'ration' });
    expect(slot).toMatchObject({ ok: true, value: { slots: ['ration', null] } });
    expect(calls[0]?.input).toBe(ApiRoute.InventoryMove);
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify(body),
    });
    expect(await fake(409, { error: 'pack-full', message: 'Pack full.' }).api.move(body)).toEqual({
      ok: false,
      status: 409,
      error: 'pack-full',
      message: 'Pack full.',
    });
  });

  it('POSTs JSON', async () => {
    const { calls, api } = fake(201, ME);
    await api.register({ username: 'mira', password: 'correct horse' });
    expect(calls[0]?.input).toBe(ApiRoute.Register);
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', [PROTOCOL_HEADER]: String(PROTOCOL_VERSION) },
      body: JSON.stringify({ username: 'mira', password: 'correct horse' }),
    });
  });

  it('passes the server error through', async () => {
    const { api } = fake(401, {
      error: 'wrong-credentials',
      message: 'Wrong username or password.',
    });
    expect(await api.login({ username: 'mira', password: 'nope nope' })).toEqual({
      ok: false,
      status: 401,
      error: 'wrong-credentials',
      message: 'Wrong username or password.',
    });
  });

  it('treats a malformed or missing answer as unreachable', async () => {
    for (const { api } of [fake(200, { account: 'mira' }), fake(502, '<html>'), fake(500)]) {
      expect(await api.me()).toMatchObject({
        ok: false,
        error: 'unreachable',
        message: UNREACHABLE,
      });
    }
    const down = createApi(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await down.me()).toMatchObject({ ok: false, status: 0, error: 'unreachable' });
  });

  it('logs out with an empty JSON body (204)', async () => {
    const { calls, api } = fake(204);
    expect(await api.logout()).toEqual({ ok: true, value: undefined });
    expect(calls[0]?.init.body).toBe('{}');
  });

  it('unwraps the created Kindled', async () => {
    const kindled = {
      name: 'Mira',
      remembrance: 'ash',
      clayTone: 'clay-red',
      createdAt: '2026-10-14T12:00:00.000Z',
    };
    const { api } = fake(201, { kindled });
    expect(await api.createKindled({ name: 'Mira', remembrance: 'ash' })).toEqual({
      ok: true,
      value: kindled,
    });
  });
});

/**
 * A request the server never answers (#530). Before the timeout, `request()` waited on `fetch` for ever, so a
 * screen's "a request is out" flag stayed set for the visit (the holding's FEED, Work and Take; the Name screen's
 * SLEEP on the pad; the gate's "..."; the sleep screen's log-out).
 */
describe('a request that is never answered', () => {
  const NO_ANSWER = { ok: false, status: 0, error: 'unreachable', message: UNREACHABLE };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** What `asked` settled as so far: `null` while it is still out; every settle is counted. */
  function watch<T>(asked: Promise<ApiResult<T>>): { answers: ApiResult<T>[] } {
    const seen = { answers: [] as ApiResult<T>[] };
    void asked.then((res) => seen.answers.push(res));
    return seen;
  }

  /** A fetch that never settles, keeping each call's abort signal. */
  function silent() {
    const signals: AbortSignal[] = [];
    const fetchFn = (_input: string, init: RequestInit): Promise<Response> => {
      if (init.signal) signals.push(init.signal);
      return new Promise<Response>(() => undefined);
    };
    return { signals, fetchFn };
  }

  it('answers as a network error once the timeout of api.json has run out, and not before', async () => {
    const { signals, fetchFn } = silent();
    const api = createApi(fetchFn);
    const seen = watch(api.writFeed({ fill: true }));
    await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS - 1);
    expect(seen.answers).toEqual([]);
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.answers).toEqual([NO_ANSWER]);
    // The request itself is given up: the browser drops the connection instead of keeping it for an answer nobody reads.
    expect(signals[0]?.aborted).toBe(true);
  });

  it('holds for every kind of request: a read, a mutating one, the account\'s own, the log-out and /health', async () => {
    const api = createApi(silent().fetchFn, 40);
    const all = [
      watch(api.me()),
      watch(api.holding()),
      watch(api.holdingWork({ stationId: 'twisted-trees' })),
      watch(api.writName({ name: 'Mira' })),
      watch(api.login({ username: 'mira', password: 'correct horse' })),
      watch(api.logout()),
      watch(api.health()),
      watch(api.createKindled({ name: 'Mira', remembrance: 'ash' })),
      watch(api.runEnd({ runId: 'run-1', inputs: [] })),
    ];
    await vi.advanceTimersByTimeAsync(39);
    expect(all.map((seen) => seen.answers.length)).toEqual(all.map(() => 0));
    await vi.advanceTimersByTimeAsync(1);
    for (const seen of all) expect(seen.answers).toEqual([NO_ANSWER]);
  });

  it('gives up on a body that never arrives, too', async () => {
    // The status line came; the JSON never does (a connection that stalls mid-answer).
    const stalled = { ok: true, status: 200, json: () => new Promise<unknown>(() => undefined) } as unknown as Response;
    const api = createApi(() => Promise.resolve(stalled), 40);
    const seen = watch(api.holding());
    await vi.advanceTimersByTimeAsync(40);
    expect(seen.answers).toEqual([NO_ANSWER]);
  });

  it('never hands over a real answer that comes after the timeout (#506, #517: one answer, to the one who asked)', async () => {
    // A fetch that ignores the abort and answers late, as a server that was only slow would.
    let answer: (res: Response) => void = () => undefined;
    const api = createApi(() => new Promise<Response>((resolve) => (answer = resolve)), 40);
    const seen = watch(api.me());
    await vi.advanceTimersByTimeAsync(40);
    expect(seen.answers).toEqual([NO_ANSWER]);
    answer(new Response(JSON.stringify(ME), { status: 200 }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen.answers).toEqual([NO_ANSWER]);
  });

  it('an answer in time is the answer, and leaves no timer behind', async () => {
    let answer: (res: Response) => void = () => undefined;
    const signals: AbortSignal[] = [];
    const api = createApi((_input, init) => {
      if (init.signal) signals.push(init.signal);
      return new Promise<Response>((resolve) => (answer = resolve));
    }, 40);
    const seen = watch(api.me());
    await vi.advanceTimersByTimeAsync(39);
    answer(new Response(JSON.stringify(ME), { status: 200 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.answers).toEqual([{ ok: true, value: ME }]);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen.answers).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);
    // A network error clears its timer as well.
    const down = createApi(() => Promise.reject(new TypeError('Failed to fetch')), 40);
    expect(await down.me()).toMatchObject({ ok: false, status: 0, error: 'unreachable' });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('unanswered', () => {
  it('is every failure the server did not word: it may have applied the request all the same', () => {
    expect(unanswered({ ok: false, status: 0, error: 'unreachable', message: UNREACHABLE })).toBe(true);
    // A proxy's 502 page: the request may have reached the server before the proxy gave up on it.
    expect(unanswered({ ok: false, status: 502, error: 'unreachable', message: UNREACHABLE })).toBe(true);
    expect(unanswered({ ok: false, status: 409, error: 'pack-full', message: 'Pack full.' })).toBe(false);
    expect(unanswered({ ok: true, value: ME })).toBe(false);
  });
});
