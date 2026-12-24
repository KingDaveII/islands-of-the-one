import apiJson from '../data/api.json' with { type: 'json' };
import { isObject } from './content-checks.js';
import { shippedFailed } from './shipped.js';

/**
 * The client's side of the JSON API (data/api.json, docs/design/accounts.md "A request that is never answered").
 * Two numbers: how long the client waits for a request's answer before it reads it as no answer at all (#530), and
 * how long before it says that it is still waiting (#544).
 */
export interface ApiData {
  /** The wait for one request's answer, its body included, in ms. */
  requestTimeoutMs: number;
  /** How long a request of the player's stays unanswered before "Still waiting for the server." shows, in ms; under `requestTimeoutMs`. */
  waitingLineMs: number;
}

/** Check api.json-shaped data; every problem is listed. */
export function validateApiData(data: unknown): { ok: true; data: ApiData } | { ok: false; problems: string[] } {
  if (!isObject(data)) return { ok: false, problems: ['expected an object'] };
  const problems: string[] = [];
  const extra = Object.keys(data).filter((k) => !['$comment', 'requestTimeoutMs', 'waitingLineMs'].includes(k));
  if (extra.length > 0) problems.push(`unknown field(s) ${extra.join(', ')}`);
  const ms = data.requestTimeoutMs;
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms <= 0) problems.push('requestTimeoutMs must be a positive integer');
  const positive = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;
  const wait = data.waitingLineMs;
  if (!positive(wait)) problems.push('waitingLineMs must be a positive integer');
  // At or over the timeout the request has been given up before the line could show.
  else if (positive(ms) && wait >= ms) problems.push('waitingLineMs must be under requestTimeoutMs');
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, data: { requestTimeoutMs: ms as number, waitingLineMs: wait as number } };
}

function loadApiData(): ApiData {
  const result = validateApiData(apiJson);
  // The stand-in is only for `pnpm content:check`, which loads no client; never game data.
  if (!result.ok) return shippedFailed('api.json', result.problems, { requestTimeoutMs: 2, waitingLineMs: 1 });
  return result.data;
}

export const apiData: ApiData = loadApiData();

/** How long the client waits for one API request's answer before it gives up on it (`requestTimeoutMs`). */
export const API_REQUEST_TIMEOUT_MS: number = apiData.requestTimeoutMs;

/** How long a request of the player's stays unanswered before the waiting line shows (`waitingLineMs`). */
export const API_WAITING_LINE_MS: number = apiData.waitingLineMs;
