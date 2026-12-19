#!/usr/bin/env node
/**
 * #457 (docs/screenshots/457): the start screen's ENCOUNTER row never repeats a refusal (GAME DESIGN, Controls →
 * Menu screens), checked end to end and shot for David. A new account and Kindled land on the start screen of a
 * server with the encounter picker on (`pnpm dev` has it), then:
 *
 * - **A refused start** (`start-refused.png`, the same case as docs/screenshots/351/start-refused.png): the start
 *   names an encounter the server's tuning has not, a real `400` "No such encounter.". The start screen stays and no
 *   run plays; the server's line reads once, in the muted note under the weapon's name, and the row is back on the
 *   default encounter (a choice the next START RUN can play), never the refused name.
 * - **A session that ended under the open page** was this script's second case (`start-not-signed-in.png`, as built
 *   for #457: the start screen stayed with "Not signed in."). #488 changed that: the client now goes to the sign-in
 *   form with the line, and `tools/screenshots-488.mjs` checks it. The old shot stays as the record of #457.
 *
 * The script fails unless it holds. The page is 960 x 540 at 2 device px per CSS px, so one UI px is 4 device px.
 *
 * Needs the dev stack (`pnpm dev`; PGlite will do), the picker on.
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-457.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-457` (git-ignored), never to
 * `docs/screenshots/457`: its shots there are #457's record (`start-not-signed-in.png` shows a state the game no
 * longer reaches), and a plain rerun must not overwrite them (#483). To replace the record on purpose, name that
 * folder.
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

/** The start screen as drawn: the row's choice and its text, the refusal and the note under the weapon's name. */
const start = () =>
  page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('start');
    return {
      active: window.__iot.game.scene.isActive('start'),
      run: window.__iot.scene() !== null,
      encounter: s.encounter,
      row: s.encounterName?.text ?? null,
      refusal: s.startRefusal,
      note: s.weaponNote?.text ?? null,
    };
  });
/** How the start screen writes an encounter's name (`encounterLabel`). */
const label = (name) => name.replace(/-/g, ' ').toUpperCase();
const controls = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/controls.json'), 'utf8'));
const names = Object.keys(JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/tuning.json'), 'utf8')).run.encounters);
/** The start screen, open and past the guard on START RUN by press (`ui.startGuardMs`, #310), the row drawn. */
async function opened() {
  await waitFor(() => window.__iot?.game.scene.isActive('start'), 'the start screen');
  await waitFor(() => window.__iot.game.scene.getScene('start').encounter !== null, 'the ENCOUNTER row (is the picker on?)');
  await sleep(controls.ui.startGuardMs + 200);
  await page.keyboard.press('Shift');
  await frames();
}
/** A refusal's words must be nowhere in the row: it reads the choice only. */
function rowIsAChoice(s, choice, refusal) {
  if (!s.active || s.run) throw new Error('a refused start left the start screen or played a run');
  if (s.refusal !== refusal || s.note !== refusal) throw new Error(`the line under the weapon is "${s.note}" (the scene's refusal "${s.refusal}"), not "${refusal}"`);
  if (s.encounter !== choice || s.row !== label(choice)) throw new Error(`the ENCOUNTER row reads "${s.row}" (${s.encounter}), not the choice ${label(choice)}`);
  if (s.row === label(refusal.replace(/\.$/, '').replace(/ /g, '-'))) throw new Error(`the ENCOUNTER row repeats the refusal: "${s.row}"`);
}

try {
  await page.goto(BASE);
  await waitFor(() => window.__iot?.game.scene.isActive('account'), 'the account screen');
  const setup = await page.evaluate(
    async ({ username, password }) => {
      const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const reg = await post('/api/register', { username, password });
      const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
      return [reg.status, k.status];
    },
    { username: `row${Date.now() % 100000}`, password: 'correct horse battery' },
  );
  if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
  await page.reload();
  await opened();

  // A refused start: a real 400 for an encounter the server's tuning has not.
  console.log('a start refused for its encounter:');
  await page.evaluate(() => {
    const t = window.__iot.tuning.get();
    window.__iot.tuning.set({ ...t, run: { ...t.run, encounter: 'no-such-encounter' } });
  });
  await page.keyboard.press('Shift+Enter');
  await waitFor(() => window.__iot.game.scene.getScene('start').startRefusal !== null, "the refused start's line");
  await frames();
  let s = await start();
  rowIsAChoice(s, names[0], 'No such encounter.');
  console.log(`  stayed on the start screen: "${s.note}" once, under the weapon; the row reads ${s.row}`);
  await shot('start-refused');
} finally {
  await browser.close();
}
