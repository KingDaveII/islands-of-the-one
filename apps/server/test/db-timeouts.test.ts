import { createServer, type Server, type Socket } from 'node:net';
import { API_REQUEST_TIMEOUT_MS, ApiErrorCode, ApiRoute, HEALTH_ROUTE } from '@iot/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import {
  createDb,
  DB_CONNECT_TIMEOUT_MS,
  DB_QUERY_DEADLINE_MS,
  DB_STATEMENT_TIMEOUT_MS,
  type DbHandle,
} from '../src/db/client.js';
import { HEALTH_DB_ABANDON_TIMEOUTS, HEALTH_DB_TIMEOUT_MS } from '../src/health.js';

/**
 * A database that accepts no connections (#382): a listener that takes the TCP connection and never says a word of
 * the Postgres protocol, which is what a hung or half-started database looks like from the pool. No Postgres is
 * needed for it, so this runs everywhere. Without the pool's connect timeout every request below would wait forever.
 */
describe('a database that accepts no connections', () => {
  const CONNECT_TIMEOUT_MS = 300;
  /** Far under the test's own timeout, and far over the connect timeout: a hang cannot pass for a slow answer. */
  const WITHIN_MS = 3000;
  const HOST = 'game.test';
  let silent: Server;
  const sockets = new Set<Socket>();
  let db: DbHandle;
  let app: App;

  beforeAll(async () => {
    silent = createServer((socket) => {
      sockets.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => sockets.delete(socket));
    });
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const address = silent.address();
    if (address === null || typeof address === 'string') throw new Error('no port');
    db = await createDb({
      url: `postgres://game:game@127.0.0.1:${address.port}/game_test`,
      connectTimeoutMs: CONNECT_TIMEOUT_MS,
    });
    app = await createApp({ db, healthTimeoutMs: 2000 });
  });
  afterAll(async () => {
    await app.close();
    await db.close();
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => silent.close(resolve));
  });

  it('fails an API request within the connect timeout, with the error the client knows', async () => {
    const started = Date.now();
    const res = await app.http.inject({
      method: 'POST',
      url: ApiRoute.Login,
      headers: { host: HOST, origin: `https://${HOST}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ username: 'mira', password: 'correct horse' }),
    });
    expect(Date.now() - started).toBeLessThan(WITHIN_MS);
    expect(res.statusCode).toBe(500);
    // The body says nothing of the database: no host, no port, no error text.
    expect(res.json()).toEqual({ error: ApiErrorCode.Internal, message: 'Something went wrong.' });
  });

  it('fails a signed-in read the same way', async () => {
    const started = Date.now();
    const res = await app.http.inject({
      method: 'GET',
      url: ApiRoute.Me,
      headers: { host: HOST, cookie: 'iot_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    });
    expect(Date.now() - started).toBeLessThan(WITHIN_MS);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: ApiErrorCode.Internal, message: 'Something went wrong.' });
  });

  it('answers /health 503 from the failed connection, before its own timeout', async () => {
    const started = Date.now();
    const res = await app.http.inject({ method: 'GET', url: HEALTH_ROUTE });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'error', db: 'postgres' });
  });

  it('fails the migration at start-up too, instead of waiting', async () => {
    const started = Date.now();
    await expect(db.migrate()).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(WITHIN_MS);
  });

  it('keeps the shipped timeout under the age at which /health abandons a ping', () => {
    expect(DB_CONNECT_TIMEOUT_MS).toBeLessThan(HEALTH_DB_TIMEOUT_MS * HEALTH_DB_ABANDON_TIMEOUTS);
  });

  it("keeps the client's request timeout over the query deadline (#530)", () => {
    // A server that is up but stuck on its database fails the request itself (the statement timeout, at the latest
    // the query deadline) and says so, rolled back; the client's own timeout (api.json) is for a connection that
    // says nothing at all, and must not come first.
    expect(API_REQUEST_TIMEOUT_MS).toBeGreaterThan(DB_QUERY_DEADLINE_MS);
  });

  it('ships a query deadline over the statement timeout, and refuses one that is not (#468)', async () => {
    expect(DB_QUERY_DEADLINE_MS).toBeGreaterThan(DB_STATEMENT_TIMEOUT_MS);
    await expect(
      createDb({
        url: 'postgres://game:game@127.0.0.1:1/game_test',
        queryDeadlineMs: DB_STATEMENT_TIMEOUT_MS,
      }),
    ).rejects.toThrow('the query deadline must be over the statement timeout');
  });
});
