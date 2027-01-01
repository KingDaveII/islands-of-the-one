import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_PASSWORD, accountFor, KINDLED, NAMED_ISLAND, openAccount, SOWN_FIELD } from './lib/account.mjs';

/**
 * The screenshot scripts' account (#569): `ACCOUNT=<username>` plays on an account an earlier run made, so a
 * long-lived dev server's ten new accounts an hour are not used up by reruns.
 */
const TOOLS = dirname(fileURLToPath(import.meta.url));

/** A page whose `evaluate` runs the function here, against a made-up server: `answer(method, url, body)` gives `[status, json]`. */
function fakePage(answer) {
  const calls = [];
  vi.stubGlobal('fetch', (url, init = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body === undefined ? undefined : JSON.parse(init.body);
    calls.push({ method, url, body });
    const [status, json] = answer(method, url, body);
    return Promise.resolve({ status, json: () => Promise.resolve(json) });
  });
  return { page: { evaluate: (fn, arg) => fn(arg) }, calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('accountFor', () => {
  it('names a new account from the prefix and the clock, five digits', () => {
    expect(accountFor('keys', { env: {}, now: 1_798_337_312_345 })).toEqual({ username: 'keys12345', reuse: false });
    expect(accountFor('turn', { env: {}, now: 1_798_337_300_007 })).toEqual({ username: 'turn00007', reuse: false });
    expect(accountFor('turn', { env: { ACCOUNT: '' }, now: 7 })).toEqual({ username: 'turn00007', reuse: false });
    expect(accountFor('turn', { env: { ACCOUNT: '  ' }, now: 7 })).toEqual({ username: 'turn00007', reuse: false });
  });

  it('takes ACCOUNT as the account to play on again', () => {
    expect(accountFor('keys', { env: { ACCOUNT: 'keys12345' }, now: 1 })).toEqual({ username: 'keys12345', reuse: true });
    expect(accountFor('keys', { env: { ACCOUNT: ' list00042 ' }, now: 1 })).toEqual({ username: 'list00042', reuse: true });
  });
});

describe('the setups', () => {
  it('each starts with the Kindled, and the sown field is the named island and three steps more', () => {
    expect(NAMED_ISLAND[0]).toBe(KINDLED);
    expect(SOWN_FIELD.slice(0, NAMED_ISLAND.length)).toEqual(NAMED_ISLAND);
    expect(SOWN_FIELD.map((s) => `${s.url} ${s.status}`)).toEqual([
      '/api/kindled 201',
      '/api/writ/name 200',
      '/api/kesh/word 200',
      '/api/plots/name 200',
      '/api/kesh/seeds 200',
      '/api/plots/sow 200',
    ]);
  });
});

describe('openAccount', () => {
  const ok = (_method, url) => [url === '/api/register' || url === '/api/kindled' ? 201 : 200, {}];
  const quiet = { log: () => {} };

  it('a new account: registered, then the steps in order; it answers true and says how to play on it again', async () => {
    const { page, calls } = fakePage(ok);
    const said = [];
    expect(await openAccount(page, { username: 'keys12345', reuse: false }, SOWN_FIELD, { log: (l) => said.push(l) })).toBe(true);
    expect(calls.map((c) => c.url)).toEqual(['/api/register', ...SOWN_FIELD.map((s) => s.url)]);
    expect(calls[0]).toEqual({ method: 'POST', url: '/api/register', body: { username: 'keys12345', password: ACCOUNT_PASSWORD } });
    expect(calls[1].body).toEqual(KINDLED.body);
    expect(said.join()).toContain('ACCOUNT=keys12345');
  });

  it('a new account with no steps is only registered', async () => {
    const { page, calls } = fakePage(ok);
    expect(await openAccount(page, { username: 'a', reuse: false }, [], quiet)).toBe(true);
    expect(calls.map((c) => c.url)).toEqual(['/api/register']);
  });

  it('the hourly limit: it fails at the register, names ACCOUNT, and sends nothing more', async () => {
    const { page, calls } = fakePage((_m, url) => [url === '/api/register' ? 429 : 200, {}]);
    await expect(openAccount(page, { username: 'a', reuse: false }, SOWN_FIELD, quiet)).rejects.toThrow(/\/api\/register: 429, not 201 \(429: .*ACCOUNT=<username>/);
    expect(calls.map((c) => c.url)).toEqual(['/api/register']);
  });

  it('a step refused: it fails naming the step and stops there', async () => {
    const { page, calls } = fakePage((m, url) => (url === '/api/kesh/word' ? [409, {}] : ok(m, url)));
    await expect(openAccount(page, { username: 'a', reuse: false }, SOWN_FIELD, quiet)).rejects.toThrow('setup failed at /api/kesh/word: 201,201,200,409, not 201,201,200,200');
    expect(calls.at(-1).url).toBe('/api/kesh/word');
  });

  it('an account again: it logs in, takes down every standing piece on every plot, runs no step and answers false', async () => {
    const holding = {
      plots: [
        { id: 'plot-1', pieces: [{ pieceId: 'clay-channel' }, { pieceId: 'seed-jars' }] },
        { id: 'plot-2', pieces: [] },
        { id: 'plot-3' },
        { id: 'plot-4', pieces: [{ pieceId: 'threshing-floor' }] },
      ],
    };
    const { page, calls } = fakePage((_m, url) => [200, url === '/api/holding' ? holding : {}]);
    expect(await openAccount(page, { username: 'keys12345', reuse: true }, SOWN_FIELD, quiet)).toBe(false);
    expect(calls).toEqual([
      { method: 'POST', url: '/api/login', body: { username: 'keys12345', password: ACCOUNT_PASSWORD } },
      { method: 'GET', url: '/api/holding', body: undefined },
      { method: 'POST', url: '/api/plots/take-down', body: { plotId: 'plot-1', pieceId: 'clay-channel' } },
      { method: 'POST', url: '/api/plots/take-down', body: { plotId: 'plot-1', pieceId: 'seed-jars' } },
      { method: 'POST', url: '/api/plots/take-down', body: { plotId: 'plot-4', pieceId: 'threshing-floor' } },
    ]);
  });

  it('an account again with no holding yet (only a Kindled): the login is enough', async () => {
    const { page, calls } = fakePage((_m, url) => (url === '/api/holding' ? [404, {}] : [200, {}]));
    expect(await openAccount(page, { username: 'cols00001', reuse: true }, [KINDLED], quiet)).toBe(false);
    expect(calls.map((c) => c.url)).toEqual(['/api/login', '/api/holding']);
  });

  it('an account the server does not know, or a take-down refused: it fails and says which', async () => {
    const unknown = fakePage(() => [401, {}]);
    await expect(openAccount(unknown.page, { username: 'nobody', reuse: true }, [], quiet)).rejects.toThrow('ACCOUNT=nobody: the login answered 401');
    expect(unknown.calls.map((c) => c.url)).toEqual(['/api/login']);
    vi.unstubAllGlobals();
    const stuck = fakePage((_m, url) => (url === '/api/plots/take-down' ? [409, {}] : [200, { plots: [{ id: 'plot-1', pieces: [{ pieceId: 'seed-jars' }] }] }]));
    await expect(openAccount(stuck.page, { username: 'keys1', reuse: true }, [], quiet)).rejects.toThrow('a take-down failed: 409');
  });
});

describe('the scripts', () => {
  // The scripts on the shared account: each takes ACCOUNT through this one helper and registers nothing by itself.
  const SHARED = ['554', '555', '559', '564', '566', '571', '572', '575'].map((n) => `screenshots-${n}.mjs`);

  it('the build-mode and controls scripts since #554 take their account from tools/lib/account.mjs', () => {
    for (const name of SHARED) {
      const source = readFileSync(join(TOOLS, name), 'utf8');
      expect(source, name).toContain("from './lib/account.mjs'");
      expect(source, name).toContain('openAccount(');
      expect(source, name).not.toContain('/api/register');
      expect(source, name).not.toContain('process.env.ACCOUNT');
    }
  });

  it('no script reads ACCOUNT by itself', () => {
    for (const name of readdirSync(TOOLS).filter((f) => /^screenshots.*\.mjs$/.test(f)))
      expect(readFileSync(join(TOOLS, name), 'utf8'), name).not.toContain('process.env.ACCOUNT');
  });
});
