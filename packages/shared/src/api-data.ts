import apiJson from '../data/api.json' with { type: 'json' };
import { isObject } from './content-checks.js';
import { shippedFailed } from './shipped.js';

/**
 * The client's side of the JSON API (data/api.json, docs/design/accounts.md "A request that is never answered").
 * One number: how long the client waits for a request's answer before it reads it as no answer at all (#530).
 */
export interface ApiData {
  /** The wait for one request's answer, its body included, in ms. */
  requestTimeoutMs: number;
}

/** Check api.json-shaped data; every problem is listed. */
export function validateApiData(data: unknown): { ok: true; data: ApiData } | { ok: false; problems: string[] } {
  if (!isObject(data)) return { ok: false, problems: ['expected an object'] };
  const problems: string[] = [];
  const extra = Object.keys(data).filter((k) => !['$comment', 'requestTimeoutMs'].includes(k));
  if (extra.length > 0) problems.push(`unknown field(s) ${extra.join(', ')}`);
  const ms = data.requestTimeoutMs;
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms <= 0) problems.push('requestTimeoutMs must be a positive integer');
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, data: { requestTimeoutMs: ms as number } };
}

function loadApiData(): ApiData {
  const result = validateApiData(apiJson);
  // The stand-in is only for `pnpm content:check`, which loads no client; never game data.
  if (!result.ok) return shippedFailed('api.json', result.problems, { requestTimeoutMs: 1 });
  return result.data;
}

export const apiData: ApiData = loadApiData();

/** How long the client waits for one API request's answer before it gives up on it (`requestTimeoutMs`). */
export const API_REQUEST_TIMEOUT_MS: number = apiData.requestTimeoutMs;
