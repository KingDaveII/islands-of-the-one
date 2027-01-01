#!/usr/bin/env node
/**
 * #618 (docs/screenshots/618): an answer that comes while the phone is held upright. Each play, on an emulated
 * phone (Playwright `hasTouch`, 844 × 390 CSS at 2): the request is held on its way (a route), the phone is turned
 * upright (the viewport 390 × 844: the portrait line, every scene paused), the request is let go and answered under
 * the line, the phone is turned back, and the screen must have gone on:
 *
 *   1. the creation screen's CONFIRM  → the closing line, then the start screen
 *   2. the inventory's first read     → the pack filled
 *   3. the start screen's START RUN   → the run, up under the line and playing once turned
 *   4. the start screen's LOG OUT     → the account screen
 *   5. the sleep screen's log-out     → the account screen
 *
 * What is not a finger: the creation's steps are walked with Enter and the Name typed; START RUN, LOG OUT, the
 * inventory and the sleep screen are started by the scene's own method from the page (`startRun()`, `logOut()`,
 * `scene.start`), not tapped. The turn is the viewport's size, not a device's sensor.
 *
 * Needs the dev stack running (`pnpm dev`). Registers one new account on every run.
 *
 *   node tools/screenshots-618.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-618` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { ACCOUNT_PASSWORD, accountFor } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { activeScenes } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const PHONE = { width: 844, height: 390 };
const UPRIGHT = { width: PHONE.height, height: PHONE.width };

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
const paused = (key) => page.evaluate((key) => window.__iot.game.scene.isPaused(key), key);
const post = (url, body) =>
  page.evaluate(
    async ({ url, body }) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status,
    { url, body },
  );

/**
 * One play: `act` sends the request to `path` (held on its way), the phone is turned upright with `key` paused under
 * the line, the request goes on and is answered there (`underLine` looks, still upright), the phone is turned back.
 */
async function answeredUpright(name, path, key, act, underLine = async () => {}) {
  let letGo = async () => {};
  let seen = () => {};
  const held = new Promise((resolve) => {
    seen = resolve;
  });
  await page.route(`**${path}`, (route) => {
    letGo = () => route.continue();
    seen();
  });
  await act();
  await held;
  await page.setViewportSize(UPRIGHT);
  await until(blocked, (b) => b === true, 'the portrait line');
  await until(() => paused(key), (p) => p === true, `${key} paused under the line`);
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === path);
  await letGo();
  await answered;
  await page.unroute(`**${path}`);
  await sleep(500);
  await underLine();
  await shot(`${name}-upright`);
  await page.setViewportSize(PHONE);
  await until(blocked, (b) => b === false, 'turned back');
}

const account = accountFor('turn');
await page.goto(BASE);
await waitScene('account');
expect('registered', (await post('/api/register', { username: account.username, password: ACCOUNT_PASSWORD })) === 201);
await page.reload();
await waitScene('creation');

console.log('1. the creation screen, CONFIRM answered upright:');
const phase = () => page.evaluate(() => window.__iot.game.scene.getScene('creation').s.phase);
for (let i = 0; i < 12 && (await phase()) !== 'name'; i++) {
  await page.keyboard.press('Enter');
  await sleep(700);
}
expect('the Name step', (await phase()) === 'name', await phase());
await page.keyboard.type('Iltani');
expect('the Name typed', (await page.evaluate(() => document.querySelector('.game-input')?.value)) === 'Iltani');
await answeredUpright('01-creation', '/api/kindled', 'creation', () => page.keyboard.press('Enter'), async () => {
  expect('still the Name step under the line, the answer held', (await phase()) === 'name', await phase());
});
await until(phase, (p) => p === 'closing', 'the closing line after the turn', 40);
expect('the closing line shows after the turn', true);
await shot('01-creation-turned');
await waitScene('start');
expect('then the start screen', true);

console.log('2. the inventory, its first read answered upright:');
const startScene = (fn) => page.evaluate(fn);
await answeredUpright('02-inventory', '/api/inventory', 'inventory', () => startScene(() => window.__iot.game.scene.getScene('start').scene.start('inventory')), async () => {
  expect('read under the line', (await page.evaluate(() => window.__iot.game.scene.getScene('inventory').loaded)) === true);
});
expect('the inventory runs, its pack read', (await activeScenes(page)).includes('inventory') && (await page.evaluate(() => window.__iot.game.scene.getScene('inventory').loaded)) === true);
await shot('02-inventory-turned');
await page.evaluate(() => window.__iot.game.scene.getScene('inventory').scene.start('start'));
await waitScene('start');

console.log('3. the start screen, START RUN answered upright:');
await answeredUpright('03-run', '/api/run/start', 'start', () => startScene(() => window.__iot.game.scene.getScene('start').startRun()), async () => {
  const up = await page.evaluate(() => window.__iot.scenesUp());
  expect('the run is up under the line, the start screen gone', up.includes('game') && !up.includes('start'), up.join());
  expect('and waits, paused', (await paused('game')) === true);
});
await waitScene('game');
await sleep(600);
expect('the run plays after the turn', (await page.evaluate(() => window.__iot.scene() !== null)) === true);
await shot('03-run-turned');
await page.reload();
await waitScene('start');

console.log('4. the start screen, LOG OUT answered upright:');
await answeredUpright('04-logout', '/api/logout', 'start', () => startScene(() => window.__iot.game.scene.getScene('start').logOut()));
await waitScene('account');
expect('the account screen after the turn', !(await page.evaluate(() => window.__iot.scenesUp())).includes('start'));
await shot('04-logout-turned');

console.log('5. the sleep screen, its log-out answered upright:');
expect('logged in again', (await post('/api/login', { username: account.username, password: ACCOUNT_PASSWORD })) === 200);
await page.reload();
await waitScene('start');
await answeredUpright('05-sleep', '/api/logout', 'sleep', () => startScene(() => window.__iot.game.scene.getScene('start').scene.start('sleep')));
await waitScene('account');
expect('the account screen after the turn', !(await page.evaluate(() => window.__iot.scenesUp())).includes('sleep'));
await shot('05-sleep-turned');

await browser.close();
console.log(`done: ${OUT}`);
