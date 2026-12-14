/**
 * How long GET /health waits for the database before it answers not-ok (#362). Shorter than every
 * caller's own patience: the server image's HEALTHCHECK gives the request 3 s, the deploy job 5 s
 * and the home server's uptime check 10 s, so each of them reads a 503 rather than its own timeout.
 */
export const HEALTH_DB_TIMEOUT_MS = 2000;

/** What one probe found. `error` is for the server's log only, never for a response body. */
export type DbProbeResult = { ok: true } | { ok: false; reason: 'failed'; error: unknown } | { ok: false; reason: 'timeout' };

/**
 * Asks the database one cheap query and gives up after `timeoutMs`.
 *
 * One ping at a time: while one has not settled, later probes wait on that same ping (each for
 * its own `timeoutMs`) instead of starting another. A database that hangs therefore holds one
 * pooled connection for the health route, however often the route is asked, and never the pool.
 */
export function createDbProbe(ping: () => Promise<void>, timeoutMs: number = HEALTH_DB_TIMEOUT_MS): () => Promise<DbProbeResult> {
  let inFlight: Promise<DbProbeResult> | null = null;

  return async () => {
    if (!inFlight) {
      const started: Promise<DbProbeResult> = Promise.resolve()
        .then(ping)
        .then(
          (): DbProbeResult => ({ ok: true }),
          (error: unknown): DbProbeResult => ({ ok: false, reason: 'failed', error }),
        )
        .finally(() => {
          if (inFlight === started) inFlight = null;
        });
      inFlight = started;
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<DbProbeResult>((resolve) => {
      timer = setTimeout(() => {
        resolve({ ok: false, reason: 'timeout' });
      }, timeoutMs);
    });
    try {
      return await Promise.race([inFlight, timeout]);
    } finally {
      clearTimeout(timer);
    }
  };
}
