/**
 * How long GET /health waits for the database before it answers not-ok (#362). Shorter than every
 * caller's own patience: the server image's HEALTHCHECK gives the request 3 s, the deploy job 5 s
 * and the home server's uptime check 10 s, so each of them reads a 503 rather than its own timeout.
 */
export const HEALTH_DB_TIMEOUT_MS = 2000;

/**
 * How many timeouts a health ping may stay unsettled before the probe stops waiting on it and lets the next request
 * start a fresh one (#362). Three: each request waits one timeout, so a ping this old has already answered "timeout"
 * to everyone who asked, and at 6 s it is past the patience of every caller but the slowest (10 s); a database that
 * is merely slow (a ping of 2 to 6 s) still gets one ping, not one per timeout.
 */
export const HEALTH_DB_ABANDON_TIMEOUTS = 3;

/**
 * How many health pings may be unsettled at once: the one being waited on and the abandoned ones before it. Each can
 * hold one pooled connection, so this is the most the health route takes of the pool (pg's default is 10) from a
 * database that hangs. At the cap nothing is abandoned: requests wait on the newest ping until one of them settles.
 */
export const HEALTH_DB_MAX_PINGS = 3;

/** What one probe found. `error` is for the server's log only, never for a response body. */
export type DbProbeResult = { ok: true } | { ok: false; reason: 'failed'; error: unknown } | { ok: false; reason: 'timeout' };

export interface DbProbeOptions {
  /** A ping unsettled for this long is abandoned (default `HEALTH_DB_ABANDON_TIMEOUTS` timeouts). */
  abandonAfterMs?: number;
  /** The most pings unsettled at once (default `HEALTH_DB_MAX_PINGS`). */
  maxPings?: number;
  /** The clock, in ms (tests pass their own). */
  now?: () => number;
}

/**
 * Asks the database one cheap query and gives up after `timeoutMs`.
 *
 * One ping at a time: while one has not settled, later probes wait on that same ping (each for
 * its own `timeoutMs`) instead of starting another, so asking often costs nothing more.
 *
 * A ping that never settles in time (a query stuck on a half-open connection, which the pool's own
 * timeouts in `db/client.ts` end only once TCP keepalive finds out, #382) is abandoned once it is
 * `abandonAfterMs` old: the next probe starts a fresh ping,
 * which a database that is back answers at once. The abandoned ping cannot be cancelled and keeps
 * its connection until it settles, so at most `maxPings` are ever unsettled: a database that hangs
 * holds that many pooled connections for the health route, one more per `abandonAfterMs` at the
 * fastest, and never the pool.
 */
export function createDbProbe(
  ping: () => Promise<void>,
  timeoutMs: number = HEALTH_DB_TIMEOUT_MS,
  options: DbProbeOptions = {},
): () => Promise<DbProbeResult> {
  const abandonAfterMs = options.abandonAfterMs ?? timeoutMs * HEALTH_DB_ABANDON_TIMEOUTS;
  const maxPings = options.maxPings ?? HEALTH_DB_MAX_PINGS;
  const now = options.now ?? Date.now;
  let inFlight: { result: Promise<DbProbeResult>; startedAt: number } | null = null;
  /** Pings not settled yet: the one in flight and the abandoned ones. */
  let unsettled = 0;

  return async () => {
    if (inFlight && unsettled < maxPings && now() - inFlight.startedAt >= abandonAfterMs) inFlight = null;
    if (!inFlight) {
      unsettled += 1;
      const result: Promise<DbProbeResult> = Promise.resolve()
        .then(ping)
        .then(
          (): DbProbeResult => ({ ok: true }),
          (error: unknown): DbProbeResult => ({ ok: false, reason: 'failed', error }),
        )
        .finally(() => {
          unsettled -= 1;
          if (inFlight?.result === result) inFlight = null;
        });
      inFlight = { result, startedAt: now() };
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<DbProbeResult>((resolve) => {
      timer = setTimeout(() => {
        resolve({ ok: false, reason: 'timeout' });
      }, timeoutMs);
    });
    try {
      return await Promise.race([inFlight.result, timeout]);
    } finally {
      clearTimeout(timer);
    }
  };
}
