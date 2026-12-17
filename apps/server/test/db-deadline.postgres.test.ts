import { connect, createServer, type Server, type Socket } from 'node:net';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type DbHandle } from '../src/db/client.js';
import { pgError } from '../src/db/errors.js';
import { openTestPostgres, type TestPostgres } from './postgres.js';

/**
 * The query deadline against a real Postgres (#468). The pool reaches the database through a relay in this process
 * that can go silent: it keeps every connection open and passes nothing on, in either direction. From the pool that
 * is a query that gets no answer and no socket error, which is all it can see of a connection the network dropped
 * under it, and it needs no privilege to make. (The relay's own system still acknowledges the bytes, so the
 * system's retransmission limit is not what is under test; the deadline is, and it does not look at the socket.)
 * Needs TEST_DATABASE_URL like the other Postgres tests (CI provides one).
 */
const url = process.env.TEST_DATABASE_URL;

if (process.env.CI && !url) throw new Error('CI must set TEST_DATABASE_URL (a Postgres service)');

describe.runIf(url)('the query deadline on Postgres', () => {
  /**
   * The database cancels a statement first, as shipped (15 s under 20 s); a query with no answer has only the deadline.
   * Two seconds apart, so a stall of this process's event loop cannot fire the deadline's timer before the database's
   * cancel has been read.
   */
  const STATEMENT_TIMEOUT_MS = 1000;
  const DEADLINE_MS = 3000;
  /** Over the deadline, far under the test's own timeout: a hang cannot pass for the deadline. */
  const WITHIN_MS = DEADLINE_MS + 2500;
  /** pg's default pool size. */
  const POOL_SIZE = 10;
  let shared: TestPostgres | undefined;
  let relay: Server | undefined;
  const sockets = new Set<Socket>();
  let silent = false;
  /** The pool under test, through the relay. */
  let db: DbHandle;
  /** Whether `beforeAll` got as far as the pool: `afterAll` closes only what was opened. */
  let opened = false;
  const notes: string[] = [];

  /** node-postgres's result; `Database` is typed for both drivers, so `execute` does not say which. */
  const rows = async <T>(
    query: ReturnType<typeof sql>,
    on: { execute: DbHandle['db']['execute'] } = db.db,
  ) => {
    const result: unknown = await on.execute(query);
    return (result as { rows: T[] }).rows;
  };
  const pid = async (on?: { execute: DbHandle['db']['execute'] }) => {
    const [row] = await rows<{ pid: number }>(sql`select pg_backend_pid() as pid`, on);
    if (!row) throw new Error('no row');
    return row.pid;
  };
  /** The direct connection to the database, not through the relay. */
  const direct = (): TestPostgres => {
    if (!shared) throw new Error('beforeAll did not open the database');
    return shared;
  };
  const failure = (work: Promise<unknown>) =>
    work.then(
      () => undefined,
      (e: unknown) => e,
    );

  beforeAll(async () => {
    if (!url) return;
    const own = await openTestPostgres(url);
    shared = own;
    await own.handle.db.execute(sql`create table deadline_probe (n integer not null)`);
    const target = new URL(url);
    const server = createServer((near) => {
      const far = connect(Number(target.port || 5432), target.hostname);
      for (const [from, to] of [
        [near, far],
        [far, near],
      ] as const) {
        sockets.add(from);
        from.on('data', (chunk) => {
          if (!silent) to.write(chunk);
        });
        from.on('error', () => {});
        // When the pool closes its side the database's side closes too, so Postgres ends that session.
        from.on('close', () => {
          sockets.delete(from);
          to.destroy();
        });
      }
    });
    relay = server;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('no port');
    const through = new URL(url);
    through.hostname = '127.0.0.1';
    through.port = String(address.port);
    db = await createDb({
      url: through.href,
      statementTimeoutMs: STATEMENT_TIMEOUT_MS,
      queryDeadlineMs: DEADLINE_MS,
    });
    opened = true;
    db.logTo((message) => notes.push(message));
  });
  afterAll(async () => {
    // Only what `beforeAll` opened: when it failed part-way, its error is the one to show, not one from here.
    silent = false;
    if (opened) await db.close();
    for (const socket of sockets) socket.destroy();
    const server = relay;
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await shared?.release();
  });

  it('keeps a connection whose queries are answered, past the deadline', async () => {
    const first = await pid();
    await new Promise((resolve) => setTimeout(resolve, DEADLINE_MS + 300));
    expect(await pid()).toBe(first);
    expect(notes).toEqual([]);
  });

  it('leaves a slow statement to the database, and keeps its connection', async () => {
    let inside = 0;
    const err = await failure(
      db.db.transaction(async (tx) => {
        inside = await pid(tx);
        await tx.execute(sql`select pg_sleep(30)`);
      }),
    );
    expect(pgError(err)?.code).toBe('57014');
    // Still one of the pool's connections: cancelled and rolled back by the database, it was returned.
    const after = await Promise.all(
      Array.from({ length: POOL_SIZE }, () =>
        rows<{ pid: number }>(sql`select pg_backend_pid() as pid from pg_sleep(0.05)`),
      ),
    );
    expect(after.flat().map((r) => r.pid)).toContain(inside);
    expect(notes).toEqual([]);
  });

  it('fails a query that gets no answer, and closes its connection', async () => {
    const first = await pid();
    silent = true;
    const started = Date.now();
    const err = await failure(db.db.execute(sql`select 1`));
    silent = false;
    expect(err).toBeInstanceOf(Error);
    expect(Date.now() - started).toBeGreaterThanOrEqual(DEADLINE_MS - 50);
    expect(Date.now() - started).toBeLessThan(WITHIN_MS);
    expect(notes).toEqual(['db: a query got no answer in time; its connection was closed']);
    // The next request is served by another connection (an idle one of the pool, or a new one), never that one.
    expect(await pid()).not.toBe(first);
  });

  it('never lets the connection of a timed-out transaction serve another request', async () => {
    let inside = 0;
    const started = { at: 0 };
    const err = await failure(
      db.db.transaction(async (tx) => {
        await tx.execute(sql`insert into deadline_probe values (1)`);
        inside = await pid(tx);
        silent = true;
        started.at = Date.now();
        // The write that would have been committed next; its answer never comes.
        await tx.execute(sql`insert into deadline_probe values (2)`);
      }),
    );
    silent = false;
    expect(err).toBeInstanceOf(Error);
    expect(Date.now() - started.at).toBeLessThan(WITHIN_MS);
    expect(inside).toBeGreaterThan(0);
    // Every connection of the pool, at once: none is the transaction's, none is inside a transaction.
    const after = (
      await Promise.all(
        Array.from({ length: POOL_SIZE }, () =>
          rows<{ pid: number; in_tx: boolean }>(
            sql`select pg_backend_pid() as pid, pg_current_xact_id_if_assigned() is not null as in_tx
                from pg_sleep(0.05)`,
          ),
        ),
      )
    ).flat();
    expect(new Set(after.map((r) => r.pid)).size).toBe(POOL_SIZE);
    expect(after.map((r) => r.pid)).not.toContain(inside);
    expect(after.every((r) => !r.in_tx)).toBe(true);
    // A request that commits after it commits only its own work: the transaction's row is in no one's commit.
    await db.db.transaction(async (tx) => {
      await tx.execute(sql`insert into deadline_probe values (3)`);
    });
    // Asked on a direct connection, once Postgres has ended the transaction's session.
    await expect
      .poll(
        async () =>
          (
            await rows<{ live: number }>(
              sql`select count(*)::int as live from pg_stat_activity where pid = ${inside}`,
              direct().handle.db,
            )
          )[0]?.live,
      )
      .toBe(0);
    const kept = await rows<{ n: number }>(
      sql`select n from deadline_probe order by n`,
      direct().handle.db,
    );
    expect(kept).toEqual([{ n: 3 }]);
  });
});
