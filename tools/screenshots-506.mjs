#!/usr/bin/env node
/**
 * #506 (docs/screenshots/506): a session that ended under an open page leads to the sign-in form from every screen
 * (GAME DESIGN, "A start the server refuses": one rule for every screen), checked end to end against a real server
 * and shot for David. Each case signs in, opens a screen, ends the session behind the client's back (a plain
 * `POST /api/logout`, as a log-out in another tab), makes that screen's request and checks: the first `401` is the
 * request named, only the account scene is up afterwards (nothing starting, loading, creating, running, paused or
 * asleep beside it but the portrait notice: `window.__iot.scenesUp()`, the same test the client stops scenes by),
 * the form reads "Not signed in." once with empty fields, and the server knows no session.
 *
 * - **The holding, untouched** (the shots): nothing is pressed; the holding's own heartbeat (`heartbeatMs`, 30 s)
 *   is the next request. `holding-signed-in.png` before the session ends, `holding-session-ended.png` after it
 *   ended and before the heartbeat (the screen cannot know yet), `holding-sign-in-not-signed-in.png` after it.
 *   Signing in from that form lands on the start screen; LOG OUT then opens the form with no line.
 * - **Another refusal keeps the holding**: Work on a station the server does not know, a real `400`; the holding
 *   stays, still signed in.
 * - **A station action** (Work), **the inventory's load** (from the start screen), **a move** (the inventory over
 *   the paused holding: both are stopped, and the toast strip) and **a slot**.
 * - **A run**: started signed in (seed 506, the autopilot playing at 5x), the session ended while it plays; the
 *   run's next request is its end (`POST /api/run/end`, sent when the run is over), and the form opens alone: no
 *   results screen beside it.
 * - **Typed text is dropped**: an account without a Kindled, a Name typed on the creation screen, CONFIRM after the
 *   session ended; the form opens with its own two empty fields and the creation screen's input is gone.
 *
 * The script fails unless each holds. The page is 960 x 540 at 2 device px per CSS px, so one UI px is 4 device px.
 * The accounts are made for the run; the move's item is granted with `inv:grant`.
 *
 * Needs the dev stack on Postgres (`pnpm dev` with DATABASE_URL set: `inv:grant` cannot reach a PGlite the server
 * holds in memory).
 *
 * It leaves what it made: every run registers new accounts (and their Kindled, items and ledger rows) in that local
 * database and removes none of them, since the API has no route that deletes an account. They are harmless test
 * rows; point DATABASE_URL at a database you can throw away, or drop and recreate the local one, to be rid of them.
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-506.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-506` (git-ignored), never to
 * `docs/screenshots/506`: the shots there are #506's record, and a plain rerun must not overwrite them (#483). To
 * replace the record on purpose, name that folder.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const LINE = 'Not signed in.';
const PASSWORD = 'correct horse battery';
const holdingData = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8'));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => {
  console.error('page error:', e.message);
  process.exitCode = 1;
});
/** Every `401` the server answered to the game, in order: the path asked (this script's own `?probe` asks apart). */
let refused = [];
page.on('response', (res) => {
  const url = new URL(res.url());
  if (res.status() === 401 && url.search === '') refused.push(url.pathname);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
async function shot(name) {
  await frames(4);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}
const waitFor = (fn, what, arg, timeout = 30000) =>
  page.waitForFunction(fn, arg, { timeout }).catch(() => {
    throw new Error(`never: ${what}`);
  });
const post = (url, body) =>
  page.evaluate(async ({ url, body }) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status, { url, body });

/** What is on screen: every scene that is up (loading and creating too); the form's line and fields; the server's word on who asks. */
const state = () =>
  page.evaluate(async () => {
    const scenes = window.__iot.game.scene;
    const account = scenes.getScene('account');
    return {
      running: window.__iot.scenesUp().filter((key) => key !== 'portrait'),
      notice: account.notice,
      shown: account.error?.text ?? null,
      inputs: [...document.querySelectorAll('form input')].map((i) => i.value),
      me: (await fetch('/api/me?probe')).status,
    };
  });

/** A new account (and its Kindled unless `kindled` is false), signed in on a fresh page. */
async function account(prefix, kindled = true) {
  const username = `${prefix}${Date.now() % 1000000}`;
  await context.clearCookies();
  await page.goto(BASE);
  await waitFor(() => window.__iot?.game.scene.isActive('account'), 'the account screen');
  const made = [await post('/api/register', { username, password: PASSWORD })];
  if (kindled) made.push(await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' }));
  if (made.some((status) => status !== 201)) throw new Error(`setup failed: ${made.join()}`);
  await page.reload();
  await waitFor((key) => window.__iot?.game.scene.isActive(key), 'the first screen', kindled ? 'start' : 'creation');
  return username;
}
async function openHolding() {
  await page.evaluate(() => window.__iot.game.scene.getScene('start').startHolding());
  await waitFor(() => window.__iot.holding()?.response != null, "the holding's first answer");
  await sleep(600);
}
async function openInventory() {
  await waitFor(() => window.__iot.game.scene.getScene('inventory').loaded && window.__iot.game.scene.isActive('inventory'), 'the inventory, loaded');
  await frames(4);
}
/** End the session behind the client's back, as a log-out in another tab would. */
async function endSession() {
  refused = [];
  const status = await post('/api/logout', {});
  if (status !== 204) throw new Error(`the log-out behind the page answered ${status}`);
}
/** The sign-in form alone, with the line once and nothing typed; `first` are the paths one of which must be the first 401. */
async function expectSignInForm(what, first, timeout) {
  await waitFor(() => window.__iot.game.scene.isActive('account'), `the sign-in form after ${what}`, undefined, timeout);
  await sleep(400);
  const s = await state();
  const firstRefused = refused[0];
  if (!first.includes(firstRefused)) throw new Error(`${what}: the first 401 was to ${firstRefused}, not ${first.join(' or ')}`);
  if (s.running.join() !== 'account') throw new Error(`${what}: not the sign-in form alone: ${s.running.join()}`);
  if (s.notice !== LINE || s.shown !== LINE) throw new Error(`${what}: the form reads "${s.shown}" (its notice "${s.notice}"), not "${LINE}"`);
  if (s.inputs.length !== 2 || s.inputs.some((v) => v !== '')) throw new Error(`${what}: the form inputs on the page are ${JSON.stringify(s.inputs)}`);
  if (s.me !== 401) throw new Error(`${what}: the server still knows a session: /api/me ${s.me}`);
  console.log(`  ${what}: 401 to ${firstRefused}; the sign-in form alone, "${s.shown}", fields empty`);
}
/** Sign in from the form: the start screen, as after any sign-in. */
async function signIn(username) {
  await page.fill('form input[type="text"]', username);
  await page.fill('form input[type="password"]', PASSWORD);
  await page.keyboard.press('Enter');
  await waitFor(() => window.__iot.game.scene.isActive('start'), 'the start screen after signing in');
  await sleep(300);
  const s = await state();
  if (s.running.join() !== 'start' || s.me !== 200) throw new Error(`after signing in: ${JSON.stringify(s)}`);
}

try {
  // The holding, untouched: its heartbeat is the next request.
  console.log('the holding, untouched:');
  const who = await account('held');
  await openHolding();
  await shot('holding-signed-in');
  await endSession();
  await sleep(500);
  let s = await state();
  if (!s.running.includes('holding') || s.running.includes('account')) throw new Error(`before its next request the holding left: ${s.running.join()}`);
  await shot('holding-session-ended');
  console.log(`  waiting for the holding's heartbeat (${holdingData.heartbeatMs} ms)`);
  await expectSignInForm("the holding's load", ['/api/holding', '/api/inventory'], holdingData.heartbeatMs + 15000);
  await shot('holding-sign-in-not-signed-in');

  // Signing in again lands on the start screen; LOG OUT opens the form with no line.
  console.log('signing in again, then LOG OUT:');
  await signIn(who);
  await page.evaluate(() => window.__iot.game.scene.getScene('start').logOut());
  await waitFor(() => window.__iot.game.scene.isActive('account'), 'the account screen after LOG OUT');
  await sleep(300);
  s = await state();
  if (s.notice !== null || s.shown !== '' || s.running.join() !== 'account') throw new Error(`LOG OUT opened the form with a line: ${JSON.stringify(s)}`);
  console.log('  the start screen after signing in; LOG OUT opens the form with no line');
  await signIn(who);

  // Another refusal keeps the holding and its own handling.
  console.log('another refusal on the holding:');
  await openHolding();
  refused = [];
  await page.evaluate(() => window.__iot.holdingScene().work('no-such-station'));
  await sleep(1000);
  s = await state();
  if (s.running.join() !== 'holding,toasts' || s.me !== 200 || refused.length !== 0) throw new Error(`another refusal left the holding: ${JSON.stringify(s)} ${refused.join()}`);
  console.log('  the holding stays, signed in');

  console.log('each request:');
  // A station action.
  await endSession();
  await page.evaluate(() => window.__iot.holdingScene().work('twisted-trees'));
  await expectSignInForm('a station action (Work)', ['/api/holding/work']);
  await signIn(who);

  // The inventory's load, from the start screen.
  await endSession();
  await page.evaluate(() => window.__iot.game.scene.getScene('start').scene.start('inventory'));
  await expectSignInForm("the inventory's load", ['/api/inventory', '/api/holding']);
  await signIn(who);

  // A move, in the inventory over the paused holding.
  const grant = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', '--', who, 'black-stone', '3'], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${grant.trim().replaceAll('\n', '\n  ')}`);
  await openHolding();
  await page.evaluate(() => window.__iot.holdingScene().openInventory());
  await openInventory();
  s = await state();
  if (s.running.join() !== 'holding,inventory,toasts') throw new Error(`the inventory over the holding: ${s.running.join()}`);
  await endSession();
  await page.evaluate(() => window.__iot.game.scene.getScene('inventory').move('store', 0, true));
  await expectSignInForm('a move (the inventory over the holding)', ['/api/inventory/move']);
  await signIn(who);

  // A slot.
  await page.evaluate(() => window.__iot.game.scene.getScene('start').scene.start('inventory'));
  await openInventory();
  await endSession();
  await page.evaluate(() => window.__iot.game.scene.getScene('inventory').assign(0, 'ration'));
  await expectSignInForm('a slot', ['/api/inventory/slot']);
  await signIn(who);

  // A run: the session ends while it plays; its end is its next request.
  await page.evaluate(() => window.__iot.startRun(506, 'hookblade', undefined, undefined, { autopilot: {}, speed: 5 }));
  await waitFor(() => window.__iot.scene()?.session?.state.status === 'playing', 'the run in play');
  s = await state();
  if (s.running.join() !== 'game') throw new Error(`the run in play: ${s.running.join()}`);
  await endSession();
  const inPlay = await page.evaluate(() => window.__iot.scene()?.session?.state.status ?? null);
  if (inPlay !== 'playing') throw new Error(`the run was over before its session ended: ${inPlay}`);
  await expectSignInForm('a run (its end)', ['/api/run/end'], 180000);

  // Typed text not yet sent is dropped: a Name on the creation screen.
  console.log('a Name typed and not sent:');
  await account('made', false);
  await page.evaluate(() => {
    const input = document.querySelector('form input');
    input.value = 'Iltani';
  });
  await endSession();
  await page.evaluate(() => window.__iot.game.scene.getScene('creation').confirm());
  await expectSignInForm("the creation screen's CONFIRM", ['/api/kindled']);
} finally {
  await browser.close();
}
