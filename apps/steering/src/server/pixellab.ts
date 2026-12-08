/**
 * PixelLab's balance, read by the server (never the browser: the page's CSP stays as it is),
 * cached five minutes. The token stays in this closure: it never reaches a log line, an error
 * or the page, like the GitHub token.
 *
 *   GET https://api.pixellab.ai/v2/balance   Authorization: Bearer <token>
 *   200 {"credits":{"type":"usd","usd":0.0},
 *        "subscription":{"type":"generations","generations":2000.0,"total":2000.0, …}}
 * (the same endpoint and fields as .claude/hooks/pixellab-budget.mjs, checked there 2026-12-07).
 */

export const BALANCE_URL = 'https://api.pixellab.ai/v2/balance';
export const BALANCE_TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 10_000;

export interface Balance {
  /** Generations left this period. */
  generations: number;
  /** The period's allowance. */
  total: number;
  usd: number | null;
}

export interface PixelLab {
  /** The balance, or null when it cannot be read (a failure is cached as long as an answer). */
  balance(): Promise<Balance | null>;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The balance from PixelLab's answer, or null if it is not the documented shape. */
export function parseBalance(data: unknown): Balance | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as {
    subscription?: { generations?: unknown; total?: unknown };
    credits?: { usd?: unknown };
  };
  const generations = num(d.subscription?.generations);
  const total = num(d.subscription?.total);
  if (generations === null || total === null) return null;
  return {
    generations: Math.max(0, Math.floor(generations)),
    total: Math.max(0, Math.floor(total)),
    usd: num(d.credits?.usd),
  };
}

export function createPixelLab(options: {
  token: string;
  url?: string;
  fetch?: typeof fetch;
  now?: () => number;
}): PixelLab {
  const { token } = options;
  const url = options.url ?? BALANCE_URL;
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => Date.now());
  let cached: { at: number; value: Promise<Balance | null> } | null = null;

  async function read(): Promise<Balance | null> {
    try {
      const res = await doFetch(url, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        await res.body?.cancel();
        return null;
      }
      return parseBalance(await res.json());
    } catch {
      // Whatever failed may quote the request: say nothing but "unknown".
      return null;
    }
  }

  return {
    balance() {
      if (cached === null || now() - cached.at >= BALANCE_TTL_MS) {
        cached = { at: now(), value: read() };
      }
      return cached.value;
    },
  };
}
