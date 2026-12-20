#!/usr/bin/env node
/**
 * #248 (docs/reports/media/2026-12-10-1545): the three screens of the M2 UI kit's gap G8, the inventory's cells, the
 * toast strip and the While you were away card. A new account and Kindled name the island; items
 * are granted into the pack and the store with `inv:grant`. The inventory: its cells at rest, then one focused with
 * its tooltip; the pack is then filled and a store cell clicked, so "Pack full." shows over the inventory. On the
 * holding, `writ:set --charge-hours 10` and "Pack full." stack two toasts. Then the trees are worked, `holding:away 7` and a reload: the
 * card. Shots at 1280 x 720, deviceScaleFactor 2; the names carry a prefix (argv 4: `before` or `after`) so one
 * folder holds both sides of a change.
 *
 * Needs the dev stack on Postgres (`pnpm dev` with DATABASE_URL set; the CLI writes to the same database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-248.mjs [outDir] [baseUrl] [prefix]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-248` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/reports/media/2026-12-10-1545`: the shots there are the task's record, and a plain rerun must not overwrite
 * them (#503). To replace the record on purpose, name that folder.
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
const PREFIX = process.argv[4] ?? 'after';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const scenes = () => page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key) ?? []);

async function waitScene(key, tries = 100) {
  for (let i = 0; i < tries; i++) {
    if ((await scenes()).includes(key)) return;
    await sleep(100);
  }
  throw new Error(`scene ${key} never started (active: ${(await scenes()).join(', ')})`);
}

async function shot(name, settle = 300) {
  await sleep(settle);
  await page.screenshot({ path: join(OUT, `248-${name}-${PREFIX}.png`) });
  console.log(`  248-${name}-${PREFIX}.png`);
}

const holding = () => page.evaluate(() => window.__iot.holding());
const toasts = () => page.evaluate(() => window.__iot.toasts());
const api = (route, body) =>
  page.evaluate(
    async ({ route, body }) => {
      const res = await fetch(route, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
      const text = await res.text();
      return { status: res.status, body: text === '' ? null : JSON.parse(text) };
    },
    { route, body },
  );

/** Waits until the holding scene's snapshot satisfies `pred`. */
async function until(pred, what, tries = 100, every = 100) {
  for (let i = 0; i < tries; i++) {
    const h = await holding();
    if (h && pred(h)) return h;
    await sleep(every);
  }
  throw new Error(`never: ${what} (active: ${(await scenes()).join(', ')})`);
}

/** Waits until a predicate over any page state holds. */
async function untilTrue(fn, what, tries = 100, every = 100) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(every);
  }
  throw new Error(`never: ${what}`);
}

/** A point of a menu scene's main camera on the page (the inventory). */
const toPage = (sceneKey, x, y) =>
  page.evaluate(
    ({ sceneKey, x, y }) => {
      const scene = window.__iot.game.scene.getScene(sceneKey);
      const cam = scene.cameras.main;
      const canvas = window.__iot.game.canvas;
      const r = canvas.getBoundingClientRect();
      const css = r.width / canvas.width;
      return { x: r.left + (cam.x + (x - cam.scrollX) * cam.zoom) * css, y: r.top + (cam.y + (y - cam.scrollY) * cam.zoom) * css };
    },
    { sceneKey, x, y },
  );

/** Open the inventory over the holding and wait for the server's answer (a move is ignored before it). */
async function openInventory() {
  await page.keyboard.press('KeyI');
  await waitScene('inventory');
  await untilTrue(() => page.evaluate(() => window.__iot.game.scene.getScene('inventory').loaded), 'the inventory loaded');
  await sleep(200);
}

const username = `kit${Date.now() % 100000}`;
const password = 'correct horse battery';
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${script} ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};
const expectEq = (what, got, want) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
const inventoryData = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/inventory.json'), 'utf8'));
const itemKinds = new Map(JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/items.json'), 'utf8')).items.map((i) => [i.id, i.kind]));

/** Land on the holding (a reload, the start screen's main action). */
async function land() {
  await page.reload();
  await waitScene('start');
  await page.keyboard.press('Enter');
  await waitScene('holding');
  return until((x) => x.response !== null, 'the holding answered');
}

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { username, password });
    const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
    const name = await post('/api/writ/name', { name: 'Black Rock' });
    return [reg.status, k.status, name.status];
  },
  { username, password },
);
if (setup.join() !== '201,201,200') throw new Error(`setup failed: ${setup.join()}`);

console.log('grants:');
cli('inv:grant', 'twisted-log', '50', 'pack');
cli('inv:grant', 'twisted-log', '1', 'pack');
cli('inv:grant', 'black-stone', '12', 'pack');
cli('inv:grant', 'pale-grain', '7', 'pack');
cli('inv:grant', 'wild-sliver', '3', 'pack');
cli('inv:grant', 'ration', '2', 'pack');
cli('inv:grant', 'twisted-log', '140', 'store');
cli('inv:grant', 'streaked-stone', '4', 'store');
cli('inv:grant', 'glass-chip', '1', 'store');
await land();

// 1. The inventory: its cells at rest (the pointer away), then a pack cell focused by the keys, with its tooltip.
console.log('the inventory:');
await page.mouse.move(2, 2);
await openInventory();
await shot('inventory-cells');
await page.keyboard.press('ArrowRight');
await shot('inventory-focused-cell');

// 2. "Pack full." over the inventory: the pack filled with black stone, a store cell clicked.
const slot = inventoryData.slotSize.material;
let r = await api('/api/inventory');
const usedSlots = r.body.pack.reduce((n, e) => n + Math.ceil(e.quantity / (inventoryData.slotSize[itemKinds.get(e.itemId)] ?? slot)), 0);
const stoneRoom = (slot - ((r.body.pack.find((e) => e.itemId === 'black-stone')?.quantity ?? 0) % slot)) % slot;
cli('inv:grant', 'black-stone', String(stoneRoom + slot * (inventoryData.packSlots - usedSlots)), 'pack');
await page.keyboard.press('Escape');
await waitScene('holding');
await openInventory();
const cell = await page.evaluate(() => window.__iot.game.scene.getScene('inventory').cellAt('store', 0));
const at = await toPage('inventory', cell.x + 12, cell.y + 12);
await page.mouse.click(at.x, at.y);
await untilTrue(async () => (await toasts()).lines.includes('Pack full.'), 'the Pack full. toast', 50, 100);
await shot('toast-over-inventory', 100);
await page.keyboard.press('Escape');
await waitScene('holding');
await untilTrue(async () => (await toasts()).lines.length === 0, 'the toast gone', 300, 100);

// 3. Two toasts stacked on the holding: the Writ low, then "Pack full." under it (posted the way the inventory posts it).
console.log('the toasts:');
cli('writ:set', '--charge-hours', '10');
await page.evaluate(() => {
  window.__iot.holdingScene().refresh();
});
await until((x) => x.toasts.lines.includes('Your Writ has about a day left.'), 'the Writ-low toast');
await openInventory();
await page.mouse.click(at.x, at.y);
await untilTrue(async () => (await toasts()).lines.length === 2, 'two toasts', 50, 50);
await page.keyboard.press('Escape');
await waitScene('holding');
const two = await toasts();
expectEq('the two lines', two.lines.join('|'), 'Your Writ has about a day left.|Pack full.');
await shot('toasts-two-stacked', 0);
await untilTrue(async () => (await toasts()).lines.length === 0, 'the toasts gone', 300, 100);

// 4. Seven hours away at the trees, landed again: the card.
console.log('the away card:');
expectEq('working the trees', (await api('/api/holding/work', { stationId: 'twisted-trees' })).status, 200);
cli('holding:away', '7');
await land();
const h = await until((x) => x.away !== null, 'the card');
expectEq('the title', h.away.title, 'While you were away');
console.log(`  ${h.away.lines.join(' | ')}`);
await shot('away-card');

await browser.close();
