#!/usr/bin/env node
/**
 * #620 (docs/screenshots/620): two answers that came to the wrong moment, played in a browser on an emulated phone
 * (Playwright `hasTouch`, 844 × 390 CSS at 2).
 *
 *   1. START RUN answered into a later opening of the start screen. The start (`POST /api/run/start`) is held on its
 *      way; the inventory is opened from the start screen and closed again, so the start screen is a new opening,
 *      and a new seed is typed there; the request is let go. No run may start: the answer was for the opening that
 *      pressed. Then this opening's own START RUN must start its run, with its seed.
 *   2. An inventory refusal answered under the portrait line. A slot is asked for an item that is no consumable
 *      (`POST /api/inventory/slot`, held on its way); the phone is turned upright (the viewport 390 × 844: the
 *      portrait line, the inventory paused), the request is let go and refused there, and the phone stays upright
 *      for longer than a refusal's line lives; turned back, the line must be there to read.
 *
 * What is not a finger: START RUN, the inventory, its closing and the slot are started by the scenes' own methods
 * from the page (`startRun()`, `scene.start`, `assign()`), not tapped, and the seed is set on the scene. The turn
 * is the viewport's size, not a device's sensor.
 *
 * Needs the dev stack running (`pnpm dev`; PGlite is enough). Registers one new account on every run.
 *
 *   node tools/screenshots-620.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-620` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { ACCOUNT_PASSWORD, accountFor, KINDLED } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { activeScenes } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const PHONE = { width: 844, height: 390 };
const UPRIGHT = { width: PHONE.height, height: PHONE.width };
/** How long the phone stays upright after the refusal: longer than the line's life (inventoryView.ts `REFUSAL_LIFE_MS`, under 3 s). */
const UPRIGHT_MS = 3500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const expect = (what, ok, detail = '') => {
  if (!ok) throw new Error(`${what}${detail ? `: ${detail}` : ''}`);
  console.log(`  ok: ${what}`);
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

async function until(read, pred, what, tries = 300, every = 50) {
  let s;
  for (let i = 0; i < tries; i++) {
    s = await read();
    if (s !== undefined && s !== null && pred(s)) return s;
    await sleep(every);
  }
  throw new Error(`never: ${what} (${JSON.stringify(s)?.slice(0, 300)})`);
}
const waitScene = (key) => until(() => activeScenes(page), (a) => a.includes(key), `scene ${key} running`);
const shot = async (name) => {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
};
const blocked = () => page.evaluate(() => window.__iot.game.scene.getScene('portrait').blocked);
const post = (url, body) =>
  page.evaluate(
    async ({ url, body }) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status,
    { url, body },
  );

/** Hold the next request to `path` on its way: resolves `seen` when it is asked, and `letGo()` sends it on and waits for its answer. */
async function hold(path) {
  let go = async () => {};
  let seenIt = () => {};
  const seen = new Promise((resolve) => {
    seenIt = resolve;
  });
  await page.route(`**${path}`, (route) => {
    go = () => route.continue();
    seenIt();
  });
  return {
    seen,
    letGo: async () => {
      const answered = page.waitForResponse((r) => new URL(r.url()).pathname === path);
      await go();
      const res = await answered;
      await page.unroute(`**${path}`);
      return res.status();
    },
  };
}

const account = accountFor('late');
await page.goto(BASE);
await waitScene('account');
expect('registered', (await post('/api/register', { username: account.username, password: ACCOUNT_PASSWORD })) === 201);
expect('the Kindled made', (await post(KINDLED.url, KINDLED.body)) === KINDLED.status);
await page.reload();
await waitScene('start');

console.log('1. START RUN, answered after the start screen was left and opened again:');
const start = (fn, arg) => page.evaluate(fn, arg);
const runStart = await hold('/api/run/start');
await start(() => {
  const s = window.__iot.game.scene.getScene('start');
  s.seedText = '111';
  s.startRun();
});
await runStart.seen;
await start(() => window.__iot.game.scene.getScene('start').scene.start('inventory'));
await waitScene('inventory');
await start(() => window.__iot.game.scene.getScene('inventory').scene.start('start'));
await waitScene('start');
await start(() => {
  window.__iot.game.scene.getScene('start').seedText = '222';
});
await sleep(300);
await shot('01-start-reopened-run-start-held');
expect('the start was answered', (await runStart.letGo()) === 200);
await sleep(1000);
const after = await start(() => ({ up: window.__iot.scenesUp().filter((k) => k !== 'portrait'), seed: window.__iot.scene()?.session.seed ?? null }));
expect('no run started: the start screen is still up alone', after.up.join() === 'start', `scenes up ${after.up.join()}${after.seed === null ? '' : `, a run with seed ${after.seed} (the earlier press's)`}`);
await shot('02-start-after-the-late-answer');
await start(() => window.__iot.game.scene.getScene('start').startRun());
await waitScene('game');
const mine = await until(() => start(() => window.__iot.scene()?.session.seed ?? null), (seed) => seed !== null, "this opening's run");
expect("this opening's START RUN starts its own run, with its seed", mine === 222, String(mine));
await sleep(600);
await shot('03-this-openings-run');
await page.reload();
await waitScene('start');

console.log('2. the inventory, a slot refused while the phone is upright:');
await start(() => window.__iot.game.scene.getScene('start').scene.start('inventory'));
await waitScene('inventory');
await until(() => start(() => window.__iot.game.scene.getScene('inventory').loaded), (l) => l === true, 'the inventory read');
const refusalNow = () =>
  start(() => {
    const s = window.__iot.game.scene.getScene('inventory');
    return { refusal: s.refusal ? { text: s.refusal.text, waiting: s.refusal.waiting === true } : null, busy: s.busy, drawn: s.refusalText.visible ? s.refusalText.text : null };
  });
const slot = await hold('/api/inventory/slot');
await start(() => window.__iot.game.scene.getScene('inventory').assign(0, 'twisted-log'));
await slot.seen;
await page.setViewportSize(UPRIGHT);
await until(blocked, (b) => b === true, 'the portrait line');
await until(() => start(() => window.__iot.game.scene.isPaused('inventory')), (p) => p === true, 'the inventory paused under the line');
const status = await slot.letGo();
expect('the slot was refused', status >= 400 && status < 500, String(status));
await sleep(UPRIGHT_MS);
await shot('04-inventory-refused-upright');
await page.setViewportSize(PHONE);
await until(blocked, (b) => b === false, 'turned back');
// Past the line's two blinks, inside its hold.
await sleep(900);
const back = await refusalNow();
expect('the refusal is there to read after the turn', back.refusal !== null && !back.refusal.waiting && back.drawn === back.refusal.text && !back.busy, JSON.stringify(back));
console.log(`  the line: "${back.refusal.text}"`);
await shot('05-inventory-refusal-after-the-turn');
await until(refusalNow, (r) => r.refusal === null, 'the line gone when its own time is up', 100);
expect('and it goes when its own time is up', true);

await browser.close();
console.log(`done: ${OUT}`);
