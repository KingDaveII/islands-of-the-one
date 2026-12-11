/**
 * Starting a session: one POST to the nightly producer's scheduled task through its API
 * trigger, the trigger's token as the bearer. The scheduler (scheduler.ts) decides when; a
 * session is started at most once because its branch is claimed first. The token stays in this
 * closure: never logged, never in an error, never sent to the page.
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
 *
 * The body takes nothing but `text` ("Unknown fields in the body are ignored"), so a start
 * cannot choose the run's model: a scheduled task's model is set on the task, in Claude Code.
 * A session that asks for another producer model is therefore started through another task
 * (one per model, STEERING_FIRE_URL_<NAME> and STEERING_FIRE_TOKEN_<NAME>; scheduler.ts picks).
 */

const TIMEOUT_MS = 20_000;

/** The text handed to the run: which session the app started, nothing else. */
export const fireText = (id: string): string =>
  `Session ${id}, started by the steering app's calendar. Follow the producer prompt as for any run.`;

/** `status` is the trigger's answer (0: none). */
export type FireResult = { ok: true } | { ok: false; status: number };

export interface Fire {
  /** Starts the scheduled task once, with this text. */
  start(text: string): Promise<FireResult>;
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

export function createFire(options: { url: string; token: string; fetch?: typeof fetch }): Fire {
  const { url, token } = options;
  if (!isFireUrl(url)) throw new Error('a Fire URL must be an https URL');
  const doFetch = options.fetch ?? fetch;
  return {
    async start(text) {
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
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        status = res.status;
        await res.body?.cancel();
      } catch {
        // The cause may quote the request: only the status (0, no answer) is kept.
      }
      return status >= 200 && status < 300 ? { ok: true } : { ok: false, status };
    },
  };
}
