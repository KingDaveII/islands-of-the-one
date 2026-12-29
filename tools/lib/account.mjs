/**
 * The account a screenshot script plays on (#569). A script used to register a new account on every run, and a
 * long-lived dev server takes ten new accounts an hour (429 after that). One rule for the scripts that use this:
 *
 * - without `ACCOUNT`: a new account, named `<prefix><five digits>`, registered and then set up by the script's
 *   `steps` (its Kindled, the island's name, a sown field, …);
 * - with `ACCOUNT=<username>`: the account an earlier run made **with the same steps** (the same script, or one
 *   whose setup is the same). It logs in, takes down every piece that stands on a plot (the materials come back to
 *   the store) and runs no step; the script then grants nothing either, so the store is as the first run left it.
 *
 * `openAccount` answers whether the account is new, so the script knows whether to grant its materials. Every
 * account has the one password below: these are throwaway accounts on a developer's own stack.
 *
 *   node tools/screenshots-566.mjs                      # a new account; its name is printed
 *   ACCOUNT=keys12345 node tools/screenshots-566.mjs    # that account again
 */

export const ACCOUNT_PASSWORD = 'correct horse battery';

/** A setup step: a POST to `url` with `body`, answered with `status`. */
const step = (url, body, status = 200) => ({ url, body, status });

/** The Kindled every script plays (Ash). */
export const KINDLED = step('/api/kindled', { name: 'Iltani', remembrance: 'ash' }, 201);
/** The island named and Kesh's first word, after `KINDLED`. */
export const NAMED_ISLAND = [KINDLED, step('/api/writ/name', { name: 'Black Rock' }), step('/api/kesh/word', {})];
/** The north-west plot a sown field, after the island's name: build mode's scripts start here. */
export const SOWN_FIELD = [
  ...NAMED_ISLAND,
  step('/api/plots/name', { plotId: 'plot-1', ground: 'adamah', virtue: null }),
  step('/api/kesh/seeds', {}),
  step('/api/plots/sow', { plotId: 'plot-1' }),
];

/**
 * Which account this run plays on: `ACCOUNT` from the environment (`reuse` true), else a new name from `prefix` and
 * the clock. `env` and `now` are parameters only for the test.
 */
export function accountFor(prefix, { env = process.env, now = Date.now() } = {}) {
  const named = (env.ACCOUNT ?? '').trim();
  if (named !== '') return { username: named, reuse: true };
  return { username: `${prefix}${String(now % 100000).padStart(5, '0')}`, reuse: false };
}

/**
 * Sign the page's browser in as `account` (the page is on the game's origin, at the account screen): a new account
 * is registered and `steps` are run in order; a reused one logs in and has its standing pieces taken down. Throws,
 * naming the statuses, on the first answer that is not the expected one. Answers true for a new account. The
 * caller reloads the page afterwards.
 */
export async function openAccount(page, account, steps = [], { log = console.log } = {}) {
  const { username, reuse } = account;
  if (reuse) {
    const again = await page.evaluate(
      async ({ username, password }) => {
        const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const login = await post('/api/login', { username, password });
        if (login.status !== 200) return { login: login.status, down: [] };
        const res = await fetch('/api/holding');
        const holding = res.status === 200 ? await res.json() : {};
        const down = [];
        for (const plot of holding.plots ?? [])
          for (const p of plot.pieces ?? []) down.push((await post('/api/plots/take-down', { plotId: plot.id, pieceId: p.pieceId })).status);
        return { login: login.status, down };
      },
      { username, password: ACCOUNT_PASSWORD },
    );
    if (again.login !== 200) throw new Error(`ACCOUNT=${username}: the login answered ${again.login} (is it an account an earlier run of this script made, on this server?)`);
    if (again.down.some((x) => x !== 200)) throw new Error(`ACCOUNT=${username}: a take-down failed: ${again.down.join()}`);
    log(`  the account ${username} again, ${again.down.length} piece(s) taken down`);
    return false;
  }
  const got = await page.evaluate(
    async ({ username, password, steps }) => {
      const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const statuses = [(await post('/api/register', { username, password })).status];
      if (statuses[0] !== 201) return statuses;
      for (const s of steps) {
        statuses.push((await post(s.url, s.body)).status);
        if (statuses.at(-1) !== s.status) break;
      }
      return statuses;
    },
    { username, password: ACCOUNT_PASSWORD, steps },
  );
  const want = [201, ...steps.map((s) => s.status)];
  if (got.join() !== want.join()) {
    const full = got[0] === 429 ? " (429: the dev server's ten new accounts an hour are used; ACCOUNT=<username> plays on one an earlier run made)" : '';
    const at = got.length - 1;
    throw new Error(`setup failed at ${at === 0 ? '/api/register' : steps[at - 1].url}: ${got.join()}, not ${want.slice(0, got.length).join()}${full}`);
  }
  log(`  a new account, ${username} (ACCOUNT=${username} plays on it again)`);
  return true;
}
