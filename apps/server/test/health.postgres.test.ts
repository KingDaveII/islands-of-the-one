import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { openTestPostgres, type TestPostgres } from './postgres.js';

/**
 * /health against a real Postgres (#362): what PGlite, one connection in the process, cannot show. A pool whose
 * connections are all busy leaves the health query waiting, which is what a database that stopped answering looks
 * like from here; and a database that drops the pool's idle connections (a restart) must not end the process.
 * Needs TEST_DATABASE_URL like inventory.postgres.test.ts (CI provides one).
 */
const url = process.env.TEST_DATABASE_URL;

if (process.env.CI && !url) throw new Error('CI must set TEST_DATABASE_URL (a Postgres service)');

describe.runIf(url)('GET /health on Postgres', () => {
  const TIMEOUT_MS = 300;
  /** pg's default pool size: this many slow queries leave no connection for the health query. */
  const POOL_SIZE = 10;
  let db: TestPostgres;
  let app: App;

  beforeAll(async () => {
    if (!url) return;
    db = await openTestPostgres(url);
    app = await createApp({ db: db.handle, healthTimeoutMs: TIMEOUT_MS });
  });
  afterAll(async () => {
    await app.close();
    await db.release();
  });

  const get = () => app.http.inject({ method: 'GET', url: '/health' });

  it('is ok while Postgres answers', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', db: 'postgres' });
  });

  it('answers 503 within the timeout while no query gets through, then ok again', async () => {
    const busy = Promise.all(Array.from({ length: POOL_SIZE }, () => db.handle.db.execute(sql`select pg_sleep(1.5)`)));
    const started = Date.now();
    const res = await get();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'error', db: 'postgres' });
    expect(Date.now() - started).toBeLessThan(1400);
    await busy;
    expect((await get()).statusCode).toBe(200);
  });

  it('survives Postgres dropping its idle connections, and is ok on the next one', async () => {
    if (!url) return;
    expect((await get()).statusCode).toBe(200);
    // Another session ends every other backend on this database that is idle: the pool's connections, not the
    // advisory lock's (it is named, and spared), as a restart of Postgres would.
    // The lost connections are noted where the handle is told to (the server's logger; here a list), with the
    // error's code and nothing else (#384).
    const noted: string[] = [];
    db.handle.logTo((message) => noted.push(message));
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    try {
      await admin.query(
        `select pg_terminate_backend(pid) from pg_stat_activity
         where datname = current_database() and pid <> pg_backend_pid() and state = 'idle'
           and query not like '%pg_advisory_lock%'`,
      );
    } finally {
      await admin.end();
    }
    // Let the dropped sockets reach the pool: without a listener for its 'error' event this would end the test run.
    await new Promise((r) => setTimeout(r, 200));
    expect(noted.length).toBeGreaterThan(0);
    for (const line of noted) expect(line).toMatch(/^db: an idle connection was lost \([A-Za-z0-9]+\)$/);
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', db: 'postgres' });
  });
});
