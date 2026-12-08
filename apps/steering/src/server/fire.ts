/**
 * "Run once more now": starts the nightly producer's scheduled task through its API trigger.
 * One POST from the server, the trigger's token as the bearer; at most one start per 30 minutes
 * (kept in memory: a restart allows one more). The token stays in this closure: never logged,
 * never in an error, never sent to the page.
 *
 * The request, from Claude Code's documentation of scheduled tasks ("Automate work with
 * scheduled tasks", code.claude.com/docs/en/routines, and the API reference "Trigger a routine
 * through the API", platform.claude.com/docs/en/api/claude-code/routines-fire), read 2026-12-08:
 *
 *   POST https://api.anthropic.com/v1/claude_code/routines/<trig_…>/fire   (the Fire URL)
 *   Authorization: Bearer <the trigger's token, sk-ant-oat01-…>
 *   anthropic-version: 2023-06-01
 *   anthropic-beta: experimental-cc-routine-2026-04-01
 *   Content-Type: application/json
 *   {"text": "…"}            (optional, free text handed to the run as untrusted data)
 *   200 {"type":"routine_fire","claude_code_session_id":"…","claude_code_session_url":"…"}
 *   429 when the task's hourly limit is reached.
 */

export const FIRE_INTERVAL_MS = 30 * 60_000;
const TIMEOUT_MS = 20_000;
export const FIRE_TEXT =
  'Run once more, started by David from the steering app. Follow the producer prompt as for any run.';

export type FireResult =
  | { ok: true; startedAt: string }
  | { ok: false; code: 'rate_limited'; nextAt: string }
  | { ok: false; code: 'failed'; status: number };

export interface Fire {
  /** The last start in the last 30 minutes, or null. */
  last(): Date | null;
  fire(): Promise<FireResult>;
}

/** Whether a Fire URL is one the server may call: https (http only to loopback, for tests). */
export function isFireUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.username !== '' || u.password !== '') return false;
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

export function createFire(options: {
  url: string;
  token: string;
  fetch?: typeof fetch;
  now?: () => Date;
}): Fire {
  const { url, token } = options;
  if (!isFireUrl(url)) throw new Error('STEERING_FIRE_URL must be an https URL');
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  let lastAt: Date | null = null;
  let running = false;

  const recent = (): Date | null =>
    lastAt !== null && now().getTime() - lastAt.getTime() < FIRE_INTERVAL_MS ? lastAt : null;

  return {
    last: recent,
    async fire() {
      const prev = recent();
      if (prev !== null || running) {
        const from = prev ?? now();
        return {
          ok: false,
          code: 'rate_limited',
          nextAt: new Date(from.getTime() + FIRE_INTERVAL_MS).toISOString(),
        };
      }
      running = true;
      try {
        let status = 0;
        try {
          const res = await doFetch(url, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${token}`,
              'anthropic-version': '2023-06-01',
              'anthropic-beta': 'experimental-cc-routine-2026-04-01',
              'content-type': 'application/json',
            },
            body: JSON.stringify({ text: FIRE_TEXT }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          status = res.status;
          await res.body?.cancel();
        } catch {
          // The cause may quote the request: only the status (0, no answer) is kept.
        }
        if (status < 200 || status >= 300) return { ok: false, code: 'failed', status };
        lastAt = now();
        return { ok: true, startedAt: lastAt.toISOString() };
      } finally {
        running = false;
      }
    },
  };
}
