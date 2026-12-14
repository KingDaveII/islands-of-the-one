import { isHealthResponse } from '@iot/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { createDb, type DbHandle } from '../src/db/client.js';
import { createDbProbe, HEALTH_DB_TIMEOUT_MS } from '../src/health.js';

describe('GET /health', () => {
  let db: DbHandle;
  let app: App;

  beforeAll(async () => {
    db = await createDb();
    await db.migrate();
    app = await createApp({ db, version: 'abc123' });
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it('reports ok with the database kind', async () => {
    const res = await app.http.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    // The encounter picker is off unless the app is told otherwise (#330); the client reads it from here.
    expect(res.json()).toMatchObject({ status: 'ok', db: 'pglite', version: 'abc123', encounterPicker: false });
    expect(isHealthResponse(res.json())).toBe(true);
  });
});

/**
 * #362: /health is ok only while the database answers. The uptime check on the home server reads "HTTP 200 and
 * `"status":"ok"`", the deploy job `curl -f` and `.status == "ok"`, the image's HEALTHCHECK `r.ok`.
 */
describe('GET /health when the database does not answer', () => {
  /** The text of a failure that must never reach a body: a host, a port and a connection string. */
  const SECRET = 'connect ECONNREFUSED db.internal.example:5432 postgres://game:hunter2@db.internal.example/game';
  const TIMEOUT_MS = 100;

  let db: DbHandle;
  let app: App;
  /** What the next pings do; the real PGlite ping unless a test says otherwise. */
  let ping: () => Promise<void>;
  let pings = 0;

  beforeAll(async () => {
    db = await createDb();
    await db.migrate();
    ping = () => db.ping();
    const watched: DbHandle = {
      ...db,
      ping: () => {
        pings += 1;
        return ping();
      },
    };
    app = await createApp({ db: watched, version: 'abc123', healthTimeoutMs: TIMEOUT_MS });
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  const get = () => app.http.inject({ method: 'GET', url: '/health' });

  it('asks the database on every request', async () => {
    const before = pings;
    expect((await get()).statusCode).toBe(200);
    expect((await get()).statusCode).toBe(200);
    expect(pings).toBe(before + 2);
  });

  it('answers 503 and not-ok when the query fails, and nothing of the error', async () => {
    ping = () => Promise.reject(new Error(SECRET));
    const res = await get();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'error', db: 'pglite' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(isHealthResponse(res.json())).toBe(false);
    // What the uptime check greps for, and every part of the failure's text.
    expect(res.body).not.toMatch(/"status" *: *"ok"/);
    for (const part of ['ECONNREFUSED', 'db.internal.example', '5432', 'hunter2', 'postgres://']) expect(res.body).not.toContain(part);
  });

  it('answers 503 when the query throws before it returns a promise', async () => {
    ping = () => {
      throw new Error(SECRET);
    };
    const res = await get();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'error', db: 'pglite' });
  });

  it('answers 503 after the timeout when the query hangs, on one ping however often it is asked', async () => {
    let release = (): void => {};
    ping = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    const before = pings;
    const started = Date.now();
    const first = await get();
    const waited = Date.now() - started;
    expect(first.statusCode).toBe(503);
    expect(first.json()).toEqual({ status: 'error', db: 'pglite' });
    expect(waited).toBeGreaterThanOrEqual(TIMEOUT_MS - 20);
    expect(waited).toBeLessThan(TIMEOUT_MS + 2000);
    // The hung ping is still out: later requests wait on it, they do not take another connection.
    const more = await Promise.all([get(), get(), get()]);
    expect(more.map((r) => r.statusCode)).toEqual([503, 503, 503]);
    expect(pings).toBe(before + 1);

    // The database answers again: the hung ping settles and the next request asks anew.
    ping = () => db.ping();
    release();
    await new Promise((r) => setImmediate(r));
    const back = await get();
    expect(back.statusCode).toBe(200);
    expect(back.json()).toMatchObject({ status: 'ok', version: 'abc123' });
    expect(pings).toBe(before + 2);
  });

  it('is ok again as soon as the database answers', async () => {
    ping = () => Promise.reject(new Error(SECRET));
    expect((await get()).statusCode).toBe(503);
    ping = () => db.ping();
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(isHealthResponse(res.json())).toBe(true);
  });

  it('waits less than each caller does', () => {
    // The image's HEALTHCHECK gives 3 s, the deploy job's curl 5 s, the uptime check 10 s (all protected or
    // OPERATIONS' files): a hung database must read as a 503 to each of them, not as their own timeout.
    expect(HEALTH_DB_TIMEOUT_MS).toBeLessThan(3000);
    expect(HEALTH_DB_TIMEOUT_MS).toBeGreaterThanOrEqual(1000);
  });
});

// Its own app, made and closed in turn: the matchmaker is one per process.
describe('GET /health on a database that is gone', () => {
  it('answers 503 for a closed PGlite', async () => {
    const gone = await createDb();
    await gone.migrate();
    const app = await createApp({ db: gone, healthTimeoutMs: 100 });
    try {
      expect((await app.http.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
      await gone.close();
      const res = await app.http.inject({ method: 'GET', url: '/health' });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ status: 'error', db: 'pglite' });
    } finally {
      await app.close();
    }
  });
});

describe('createDbProbe', () => {
  it('reports ok, a failure with its error, and a timeout', async () => {
    expect(await createDbProbe(() => Promise.resolve(), 50)()).toEqual({ ok: true });
    const error = new Error('no');
    expect(await createDbProbe(() => Promise.reject(error), 50)()).toEqual({ ok: false, reason: 'failed', error });
    expect(await createDbProbe(() => new Promise<void>(() => {}), 20)()).toEqual({ ok: false, reason: 'timeout' });
  });

  it('a ping that fails after its probe timed out is not an unhandled rejection, and frees the next ping', async () => {
    let fail: (e: Error) => void = () => {};
    let calls = 0;
    const probe = createDbProbe(() => {
      calls += 1;
      return new Promise<void>((_resolve, reject) => {
        fail = reject;
      });
    }, 20);
    expect(await probe()).toEqual({ ok: false, reason: 'timeout' });
    fail(new Error('late'));
    await new Promise((r) => setImmediate(r));
    expect(await probe()).toEqual({ ok: false, reason: 'timeout' });
    expect(calls).toBe(2);
  });
});

describe('matchmaking CORS', () => {
  let db: DbHandle;
  let app: App;
  let baseUrl: string;

  beforeAll(async () => {
    db = await createDb();
    await db.migrate();
    app = await createApp({ db });
    baseUrl = await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it('is off by default (deployed builds are same-origin)', async () => {
    // A real request: inject() would bypass the raw HTTP handler under test.
    const res = await fetch(`${baseUrl}/matchmake/joinOrCreate/test`, {
      method: 'POST',
      headers: { origin: 'https://other.example', 'content-type': 'application/json' },
      body: JSON.stringify({ protocolVersion: 1 }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
