import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import { migrate as migrateNodePg } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import * as schema from './schema.js';

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
/** A transaction of `Database` (what `db.transaction` hands its callback); inventory.apply can run inside one. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface DbHandle {
  db: Database;
  kind: 'postgres' | 'pglite';
  migrate(): Promise<void>;
  ping(): Promise<void>;
  /**
   * Where the database's own notes go: a pooled idle connection that was lost (never an address or the error's
   * text, only its code) and a connection closed at the query deadline (#468); Postgres only. `createApp` points it
   * at the server's logger, so the line has the log's shape and level; until then, and in the CLIs, it is
   * `console.error` (#362, #384).
   */
  logTo(log: (message: string) => void): void;
  close(): Promise<void>;
}

/** Works from both src/db (tsx, vitest) and dist/db (node). */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

/**
 * How long the pool waits for a connection before the query fails (#382): for a new connection to open, and for a
 * free one while all of them are busy. pg's default is to wait forever, so a database that accepts no connections
 * left every API request hanging. Five seconds: a connection on the compose network opens in milliseconds, so this
 * is only ever reached by a database that is away; and it is under the 6 s at which /health abandons a ping
 * (`HEALTH_DB_ABANDON_TIMEOUTS`), so a health ping that cannot connect fails by itself and holds nothing.
 */
export const DB_CONNECT_TIMEOUT_MS = 5000;

/**
 * Postgres's own `statement_timeout` for the pool's connections (#382): the database cancels a statement that runs
 * (or waits on a lock) this long, the query fails with SQLSTATE 57014 and its transaction rolls back as after any
 * other error. Fifteen seconds: no request's statement comes near it, and a stuck one frees its connection.
 *
 * This is the pool's query timeout, in place of pg's client-side `query_timeout`, which is not safe under Drizzle's
 * transactions: it rejects the query but leaves it running, the `rollback` that follows times out the same way and
 * is never sent, and the connection goes back to the pool inside the open transaction, so the next request's
 * `commit` would also commit the half that was reported as failed (measured on pg 8.23; the test in
 * `db-timeouts.postgres.test.ts` holds the statement timeout to the opposite).
 */
export const DB_STATEMENT_TIMEOUT_MS = 15_000;

/**
 * TCP keepalive on the pool's connections starts after this long without traffic (#382). The statement timeout
 * needs a database that still answers; a peer that is gone without closing (a half-open connection) is found by
 * the keepalive probes instead (Node sends up to 10, a second apart), and the stuck query then fails with the
 * socket's error: about 20 s, where the system's default is hours. It does not cover a query whose bytes were never
 * acknowledged at all (the system's TCP retransmission limit, minutes); `DB_QUERY_DEADLINE_MS` does.
 */
export const DB_KEEPALIVE_IDLE_MS = 10_000;

/**
 * The longest a query on a pooled connection may go without its answer (#468). When it passes, the connection is
 * closed, not returned: every query on it fails, the pool discards it, and it never serves another request. That is
 * the difference from pg's `query_timeout` (see `DB_STATEMENT_TIMEOUT_MS`), which fails the query and keeps the
 * connection, open transaction and all. It is the one timeout that needs nothing from the other side, so it also
 * ends what neither the statement timeout (a database that answers) nor keepalive (an idle socket) reaches: a query
 * whose bytes the network never acknowledged.
 *
 * Twenty seconds: over the statement timeout, so a database that still answers cancels the statement itself and the
 * connection lives on; `createDb` refuses a deadline that is not over the statement timeout.
 */
export const DB_QUERY_DEADLINE_MS = 20_000;

export interface DbOptions {
  /** Postgres URL. When omitted, PGlite is used. */
  url?: string | undefined;
  /** PGlite data directory. When omitted, PGlite runs in memory. */
  pgliteDir?: string | undefined;
  /** Postgres only: how long to wait for a connection (tests lower it; default `DB_CONNECT_TIMEOUT_MS`). */
  connectTimeoutMs?: number | undefined;
  /** Postgres only: the connections' `statement_timeout` (tests lower it; default `DB_STATEMENT_TIMEOUT_MS`). */
  statementTimeoutMs?: number | undefined;
  /** Postgres only: a query's deadline (tests lower it; default `DB_QUERY_DEADLINE_MS`); over the statement timeout. */
  queryDeadlineMs?: number | undefined;
}

/** The part of a pooled pg client the deadline uses: `query` in any of its forms, and `end`. */
interface DeadlineClient {
  query: (...args: unknown[]) => unknown;
  end: () => Promise<void>;
}

/**
 * Gives every query of one pooled connection the deadline (`DB_QUERY_DEADLINE_MS`). Both ways the pool's users
 * reach a connection end in its `query`: Drizzle's transactions call it on a checked-out client and await the
 * promise, `pool.query` passes a callback. When a query's answer has not come by the deadline the client is ended:
 * with a query in flight pg destroys the socket at once (nothing is sent, nothing waited for), every query on the
 * connection fails with "Connection terminated", a later one (Drizzle's `rollback`) is refused without being sent,
 * and the pool removes an ended client on release instead of keeping it.
 */
function withQueryDeadline(
  client: DeadlineClient,
  deadlineMs: number,
  onDeadline: () => void,
): void {
  const query = client.query.bind(client);
  client.query = (...args: unknown[]): unknown => {
    // The clock starts here, at the call, not when pg sends the query: a query queued behind another on this client
    // has been counting since it was asked. So the deadline bounds the wait of each caller, and queries queued on
    // one client must all be answered within one deadline of the first unanswered one's call, not one deadline each.
    const timer = setTimeout(() => {
      onDeadline();
      void client.end();
    }, deadlineMs);
    const answered = (): void => {
      clearTimeout(timer);
    };
    const last = args.length - 1;
    const callback: unknown = args[last];
    if (typeof callback === 'function') {
      args[last] = (...result: unknown[]): unknown => {
        answered();
        return (callback as (...result: unknown[]) => unknown)(...result);
      };
    }
    let result: unknown;
    try {
      result = query(...args);
    } catch (err) {
      answered();
      throw err;
    }
    if (result instanceof Promise) result.then(answered, answered);
    // A query object that reports through its own events (a cursor, a stream): nothing here sends one, and its end
    // cannot be seen from outside, so it gets no deadline rather than a wrong one. Whoever adds one gives it a
    // deadline of its own (docs/design/accounts.md, "What is left"; #483).
    else if (typeof callback !== 'function') answered();
    return result;
  };
}

export async function createDb(options: DbOptions = {}): Promise<DbHandle> {
  if (options.url) {
    const connectionString = options.url;
    const connectionTimeoutMillis = options.connectTimeoutMs ?? DB_CONNECT_TIMEOUT_MS;
    const statementTimeoutMs = options.statementTimeoutMs ?? DB_STATEMENT_TIMEOUT_MS;
    const queryDeadlineMs = options.queryDeadlineMs ?? DB_QUERY_DEADLINE_MS;
    // Under it, the deadline would close connections whose statement the database was about to cancel cleanly.
    if (queryDeadlineMs <= statementTimeoutMs)
      throw new Error('db: the query deadline must be over the statement timeout');
    const pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis,
      statement_timeout: statementTimeoutMs,
      keepAlive: true,
      keepAliveInitialDelayMillis: DB_KEEPALIVE_IDLE_MS,
    });
    // An idle pooled connection that the database drops (a Postgres restart) emits 'error' on the pool; with no
    // listener Node would end the process. The pool has already discarded that connection and opens a new one on the
    // next query, so the server stays up and /health says not-ok until the database is back (#362). Only the error's
    // code goes to the log.
    let log: (message: string) => void = (message) => {
      console.error(message);
    };
    pool.on('error', (err: Error & { code?: string }) => {
      log(`db: an idle connection was lost (${err.code ?? err.name})`);
    });
    // Once per new connection, before its first query.
    pool.on('connect', (client) => {
      withQueryDeadline(client, queryDeadlineMs, () => {
        log('db: a query got no answer in time; its connection was closed');
      });
    });
    const db = drizzleNodePg(pool, { schema });
    return {
      db,
      kind: 'postgres',
      // On a connection of their own, with the connect timeout but no statement timeout: a migration may rightly
      // run longer than any request's statement (an index over a grown table).
      migrate: async () => {
        const client = new pg.Client({ connectionString, connectionTimeoutMillis });
        // A connection lost mid-migration fails the running statement; without a listener it would also end the process.
        client.on('error', () => {});
        await client.connect();
        try {
          await migrateNodePg(drizzleNodePg(client, { schema }), {
            migrationsFolder: MIGRATIONS_DIR,
          });
        } finally {
          await client.end();
        }
      },
      ping: async () => {
        await db.execute(sql`select 1`);
      },
      logTo: (to) => {
        log = to;
      },
      close: () => pool.end(),
    };
  }

  const client = options.pgliteDir ? new PGlite(options.pgliteDir) : new PGlite();
  await client.waitReady;
  const db = drizzlePglite(client, { schema });
  return {
    db,
    kind: 'pglite',
    migrate: () => migratePglite(db, { migrationsFolder: MIGRATIONS_DIR }),
    ping: async () => {
      await db.execute(sql`select 1`);
    },
    // PGlite is in the process: it has no pool and nothing to note.
    logTo: () => {},
    close: () => client.close(),
  };
}
