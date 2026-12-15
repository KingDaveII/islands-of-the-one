import { ApiErrorCode, ApiRoute } from '@iot/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { createDb, type DbHandle } from '../src/db/client.js';
import { pgError } from '../src/db/errors.js';
import { openTestPostgres, type TestPostgres } from './postgres.js';

/**
 * The pool's timeouts against a real Postgres (#382): what the silent listener of db-timeouts.test.ts cannot show.
 * A pool whose connections are all busy must fail a request instead of queueing it forever, and a statement the
 * database cancels must leave its connection clean (the reason the pool has `statement_timeout` and not pg's
 * `query_timeout`). Needs TEST_DATABASE_URL like health.postgres.test.ts (CI provides one).
 */
const url = process.env.TEST_DATABASE_URL;

if (process.env.CI && !url) throw new Error('CI must set TEST_DATABASE_URL (a Postgres service)');

describe.runIf(url)('the pool timeouts on Postgres', () => {
  /**
   * Short, but not tight: the connect timeout also bounds every honest connection below (the pool's ten opened at
   * once, the one `migrate()` opens), on a runner whose other test workers load the CPU. The first test needs the
   * connect timeout well under the statement timeout, since it tells the two apart by time.
   */
  const CONNECT_TIMEOUT_MS = 1000;
  const STATEMENT_TIMEOUT_MS = 3000;
  /** pg's default pool size. */
  const POOL_SIZE = 10;
  const HOST = 'game.test';
  let shared: TestPostgres;
  /** A second pool on the same database with short timeouts (the shared one keeps the shipped ones). */
  let db: DbHandle;
  let app: App;

  beforeAll(async () => {
    if (!url) return;
    shared = await openTestPostgres(url);
    db = await createDb({
      url,
      connectTimeoutMs: CONNECT_TIMEOUT_MS,
      statementTimeoutMs: STATEMENT_TIMEOUT_MS,
    });
    app = await createApp({ db });
  });
  afterAll(async () => {
    await app.close();
    await db.close();
    await shared.release();
  });

  const login = () =>
    app.http.inject({
      method: 'POST',
      url: ApiRoute.Login,
      headers: { host: HOST, origin: `https://${HOST}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ username: 'mira', password: 'correct horse' }),
    });

  it('fails a request while every connection is busy, then serves the next', async () => {
    expect((await login()).statusCode).toBe(401);
    // Ten statements that the database itself ends after STATEMENT_TIMEOUT_MS hold the whole pool until then.
    const busy = Promise.allSettled(
      Array.from({ length: POOL_SIZE }, () => db.db.execute(sql`select pg_sleep(30)`)),
    );
    const started = Date.now();
    const res = await login();
    expect(Date.now() - started).toBeLessThan(STATEMENT_TIMEOUT_MS - 300);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: ApiErrorCode.Internal, message: 'Something went wrong.' });
    const ended = await busy;
    expect(ended.map((r) => r.status)).toEqual(Array.from({ length: POOL_SIZE }, () => 'rejected'));
    expect((await login()).statusCode).toBe(401);
  });

  it('cancels a statement that runs too long, with the SQLSTATE of a cancelled query', async () => {
    const started = Date.now();
    const err: unknown = await db.db.execute(sql`select pg_sleep(30)`).then(
      () => undefined,
      (e: unknown) => e,
    );
    // Cancelled by the database, far short of the 30 s the statement asked for.
    expect(Date.now() - started).toBeLessThan(STATEMENT_TIMEOUT_MS + 3500);
    expect(pgError(err)?.code).toBe('57014');
  });

  it('rolls a timed-out transaction back and returns its connection clean', async () => {
    await shared.handle.db.execute(sql`create table timeout_probe (n integer not null)`);
    await expect(
      db.db.transaction(async (tx) => {
        await tx.execute(sql`insert into timeout_probe values (1)`);
        await tx.execute(sql`select pg_sleep(30)`);
      }),
    ).rejects.toThrow();
    // Every connection of the pool, at once: none is still inside the transaction, and none sees its row.
    // node-postgres's result; `Database` is typed for both drivers, so `execute` does not say which.
    const results = (await Promise.all(
      Array.from({ length: POOL_SIZE }, () =>
        db.db.execute(
          sql`select (select count(*)::int from timeout_probe) as n,
                     pg_current_xact_id_if_assigned() is not null as in_tx
              from pg_sleep(0.05)`,
        ),
      ),
    )) as { rows: { n: number; in_tx: boolean }[] }[];
    for (const r of results) expect(r.rows[0]).toEqual({ n: 0, in_tx: false });
  });

  it('migrates on a connection without the statement timeout', async () => {
    // Already applied by the shared handle: this only has to connect, read the journal and end cleanly.
    await expect(db.migrate()).resolves.toBeUndefined();
  });
});
