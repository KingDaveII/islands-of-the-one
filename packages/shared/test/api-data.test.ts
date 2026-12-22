import { describe, expect, it } from 'vitest';
import apiJson from '../data/api.json' with { type: 'json' };
import { API_REQUEST_TIMEOUT_MS, apiData, FEED_SLEEP_WAIT_MS, HOLDING_HEARTBEAT_MS, validateApiData } from '../src/index.js';

/** The client's request timeout (docs/design/accounts.md "A request that is never answered", #530). */
describe('api.json', () => {
  it("holds MAIN's request timeout, 25 s, and validates", () => {
    expect(validateApiData(apiJson)).toEqual({ ok: true, data: apiData });
    expect(apiData).toEqual({ requestTimeoutMs: 25_000 });
    expect(API_REQUEST_TIMEOUT_MS).toBe(25_000);
  });

  it('refuses a timeout that is not a positive integer, and unknown fields', () => {
    for (const requestTimeoutMs of [0, -1, 2.5, '20000', null, Infinity])
      expect(validateApiData({ requestTimeoutMs })).toEqual({ ok: false, problems: ['requestTimeoutMs must be a positive integer'] });
    expect(validateApiData({})).toEqual({ ok: false, problems: ['requestTimeoutMs must be a positive integer'] });
    expect(validateApiData({ requestTimeoutMs: 20_000, retries: 2 })).toEqual({ ok: false, problems: ['unknown field(s) retries'] });
    expect(validateApiData(20_000)).toEqual({ ok: false, problems: ['expected an object'] });
  });

  it('is over the feed\'s hold on SLEEP and under the heartbeat', () => {
    // feedSleepWaitMs frees SLEEP while a feed is still out; at or over the request's own timeout it would never
    // be what frees it (holding.md §13).
    expect(FEED_SLEEP_WAIT_MS).toBeLessThan(API_REQUEST_TIMEOUT_MS);
    // A heartbeat that is never answered has given up before the next one is sent: they never pile up.
    expect(API_REQUEST_TIMEOUT_MS).toBeLessThan(HOLDING_HEARTBEAT_MS);
  });
});
