#!/usr/bin/env node
/**
 * #488 (docs/screenshots/488): a start answered "Not signed in." leads to the sign-in form (GAME DESIGN, Controls →
 * Menu screens, "A start the server refuses"), checked end to end and shot for David. A new account and Kindled land
 * on the start screen of a server with the encounter picker on (`pnpm dev` has it), then:
 *
 * - **Another refusal keeps the start screen** (no shot; `docs/screenshots/457/start-refused.png` is this case): the
 *   start names an encounter the server's tuning has not, a real `400` "No such encounter.". The start screen stays
 *   with that line, still signed in, and no run plays.
 * - **Signed in on the start screen** (`start-signed-in.png`): the Kindled's name and LOG OUT, top right.
 * - **A session that ended under the open page** (`sign-in-not-signed-in.png`): the session is ended behind the
 *   client's back (a plain `POST /api/logout`, as a log-out in another tab) and START RUN gets a real `401` "Not
 *   signed in.". The client goes to the sign-in form with that line on it; no run plays, nobody is signed in on the
 *   client (no stale name, no LOG OUT), and the fields are empty.
 * - **LOG OUT itself** after signing in again opens the form with no line (the line is taken once).
 *
 * The script fails unless each holds. The page is 960 x 540 at 2 device px per CSS px, so one UI px is 4 device px.
 * The account is made for the shot and the form shows no name.
 *
 * Needs the dev stack (`pnpm dev`; PGlite will do), the picker on.
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-488.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-488` (git-ignored), never to
 * `docs/screenshots/488`: its shots there are #488's record, and a plain
 * rerun must not overwrite them (#483). To replace the record on purpose, name that folder.
 */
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

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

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
const waitFor = (fn, what, arg) =>
  page.waitForFunction(fn, arg, { timeout: 30000 }).catch(() => {
    throw new Error(`never: ${what}`);
  });

const controls = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/controls.json'), 'utf8'));
/** The start screen, open and past the guard on START RUN by press (`ui.startGuardMs`, #310). */
async function opened() {
  await waitFor(() => window.__iot?.game.scene.isActive('start'), 'the start screen');
  await waitFor(() => window.__iot.game.scene.getScene('start').encounter !== null, 'the ENCOUNTER row (is the picker on?)');
  await sleep(controls.ui.startGuardMs + 200);
  await page.keyboard.press('Shift');
  await frames();
}
/** What is on screen: which scenes run, whether a run plays, the form's line and fields, and the server's word on who asks. */
const state = () =>
  page.evaluate(async () => {
    const scenes = window.__iot.game.scene;
    const account = scenes.getScene('account');
    return {
      // The screens that count here (an overlay such as the portrait notice runs beside them).
      active: ['account', 'start', 'game', 'holding'].filter((key) => scenes.isActive(key)),
      run: window.__iot.scene() !== null,
      notice: account.notice,
      shown: account.error?.text ?? null,
      fields: [...document.querySelectorAll('form input')].map((i) => i.value),
      startRefusal: scenes.getScene('start').startRefusal,
      me: (await fetch('/api/me')).status,
    };
  });

try {
  await page.goto(BASE);
  await waitFor(() => window.__iot?.game.scene.isActive('account'), 'the account screen');
  const who = { username: `run${Date.now() % 100000}`, password: 'correct horse battery' };
  const setup = await page.evaluate(async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { username, password });
    const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
    return [reg.status, k.status];
  }, who);
  if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
  await page.reload();
  await opened();

  // Another refusal keeps the start screen: a real 400 for an encounter the server's tuning has not.
  console.log('a start refused for its encounter:');
  await page.evaluate(() => {
    const t = window.__iot.tuning.get();
    window.__iot.tuning.set({ ...t, run: { ...t.run, encounter: 'no-such-encounter' } });
  });
  await page.keyboard.press('Shift+Enter');
  await waitFor(() => window.__iot.game.scene.getScene('start').startRefusal !== null, "the refused start's line");
  await sleep(300);
  let s = await state();
  if (s.active.join() !== 'start' || s.run || s.startRefusal !== 'No such encounter.' || s.me !== 200)
    throw new Error(`another refusal left the start screen: ${JSON.stringify(s)}`);
  console.log(`  stayed on the start screen, signed in: "${s.startRefusal}"`);

  // A session that ended under the open page: a real 401.
  console.log('a start after the session ended:');
  await page.reload();
  await opened();
  await shot('start-signed-in');
  const ended = await page.evaluate(async () => (await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status);
  if (ended !== 204) throw new Error(`the log-out behind the page answered ${ended}`);
  await page.keyboard.press('Shift+Enter');
  await waitFor(() => window.__iot.game.scene.isActive('account'), 'the sign-in form');
  await sleep(500);
  s = await state();
  if (s.active.join() !== 'account' || s.run) throw new Error(`not the sign-in form alone: ${JSON.stringify(s)}`);
  if (s.notice !== LINE || s.shown !== LINE) throw new Error(`the form reads "${s.shown}" (its notice "${s.notice}"), not "${LINE}"`);
  if (s.fields.some((v) => v !== '')) throw new Error('the form opened with a field filled');
  if (s.me !== 401) throw new Error(`the server still knows a session: /api/me ${s.me}`);
  console.log(`  the sign-in form: "${s.shown}"; no run plays; the start screen (the name, LOG OUT) is gone`);
  await shot('sign-in-not-signed-in');

  // Signing in again from that form works, and LOG OUT itself opens the form with no line.
  console.log('signing in again, then LOG OUT:');
  await page.fill('form input[type="text"]', who.username);
  await page.fill('form input[type="password"]', who.password);
  await page.keyboard.press('Enter');
  await opened();
  await page.evaluate(() => window.__iot.game.scene.getScene('start').logOut());
  await waitFor(() => window.__iot.game.scene.isActive('account'), 'the account screen after LOG OUT');
  await sleep(300);
  s = await state();
  if (s.notice !== null || s.shown !== '') throw new Error(`LOG OUT opened the form with a line: "${s.shown}"`);
  console.log('  signed in from the form; LOG OUT opens it with no line');
} finally {
  await browser.close();
}
