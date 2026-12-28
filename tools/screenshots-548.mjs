#!/usr/bin/env node
/**
 * #548 end to end (docs/screenshots/548): a world hover tip shows only while its spot is inside the world view (ART's
 * re-ruling #547, docs/design/readability.md §3 "The view is the world view"), for the mouse and a finger alike,
 * played in a browser in a 1280 x 720 window, where the world view is 960 x 540 with a margin of the Hollow around it
 * (160 px left and right, 90 px above and below). A new account and Kindled (Ash) with the island named, Kesh's first
 * word and the north-west plot a sown field. Then:
 *
 * 1. The mouse. On a plot inside the world view: its tip. In the margin above the world view, where the world camera
 *    would put a plot's ground if it drew there: no tip. On a plot just inside the view's top edge: its tip, whose box
 *    reaches up into the margin.
 * 2. A finger. A tap in the margin on that undrawn plot ground: no tip. A tap on a plot inside the view: its tip; the
 *    Kindled walks on, the camera scrolls the tapped ground into the margin (still on the screen): no tip; walked
 *    back: the tip is on the same ground again.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`); it fails on the first that is not
 * as described (`SOFT=1` goes on past a failed check, to see every point on the code before the fix). Shots are
 * whole-page; Playwright's shots do not draw the mouse.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-548.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-548` (git-ignored; tools/lib/shots-dir.mjs).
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
const SOFT = process.env.SOFT === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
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

async function shot(name) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

const holding = () => page.evaluate(() => window.__iot.holding());
const frames = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(n);
      }),
    n,
  );

/** Waits until the holding scene's snapshot satisfies `pred`. */
async function until(pred, what, tries = 100, every = 100) {
  for (let i = 0; i < tries; i++) {
    const h = await holding();
    if (h && pred(h)) return h;
    await sleep(every);
  }
  const last = await holding();
  const seen = last ? { panel: last.panel, walking: last.walking, plotTip: last.plotTipAt, at: [last.state.x, last.state.y] } : { scenes: await scenes() };
  throw new Error(`never: ${what} (${JSON.stringify(seen)})`);
}

let failed = 0;
const expectEq = (what, got, want) => {
  if (got !== want) {
    const line = `${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`;
    if (!SOFT) throw new Error(line);
    failed += 1;
    console.log(`  NOT ok: ${line}`);
    return;
  }
  console.log(`  ok: ${what}`);
};

/** Steer the Kindled to a point (sim px) with the roam's own scripted input, then let the controls back in. */
async function walkTo(x, y) {
  await page.evaluate(
    ({ x, y }) => {
      const s = window.__iot.holdingScene().session;
      s.inputSource = (state) => {
        const dx = x - state.x / 256;
        const dy = y - state.y / 256;
        if (Math.hypot(dx, dy) < 3) return 0;
        const dir = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 256) & 255;
        return ((dir & 0xff) << 12) | (7 << 20);
      };
    },
    { x, y },
  );
  for (let i = 0; i < 300; i++) {
    const h = await holding();
    if (Math.hypot(h.state.x - x, h.state.y - y) < 4) break;
    await sleep(50);
  }
  await page.evaluate(() => {
    window.__iot.holdingScene().session.inputSource = null;
  });
  await sleep(200);
  await frames(20);
}

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const TILE_WORLD_PX = 32;

/** The id of the plot whose ground the world camera puts under a page point (drawn there or not), or null. */
const plotUnder = async (p) => {
  const t = await page.evaluate(
    ({ p, tile }) => {
      const s = window.__iot.holdingScene();
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      const w = s.cameras.main.getWorldPoint(((p.x - r.left) * c.width) / r.width, ((p.y - r.top) * c.height) / r.height);
      return { col: w.x / tile, row: w.y / tile };
    },
    { p, tile: TILE_WORLD_PX },
  );
  const q = layout.plots.find((q) => t.col >= q.rect.col && t.col < q.rect.col + q.rect.cols && t.row >= q.rect.row && t.row < q.rect.row + q.rect.rows);
  return q?.id ?? null;
};

/** A point of the world (world px) on the page, through the world camera (also where it draws nothing). */
const worldToPage = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const s = window.__iot.holdingScene();
      const cam = s.cameras.main;
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      return { x: r.left + ((cam.x + (x - cam.scrollX) * cam.zoom) * r.width) / c.width, y: r.top + ((cam.y + (y - cam.scrollY) * cam.zoom) * r.height) / c.height };
    },
    { x, y },
  );
const tileToPage = (col, row) => worldToPage((col + 0.5) * TILE_WORLD_PX, (row + 0.5) * TILE_WORLD_PX);

/** The world view on the page (the world camera's viewport) and the UI camera's zoom. */
const worldView = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const cam = s.cameras.main;
    const ui = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const k = r.width / c.width;
    return { x: r.left + cam.x * k, y: r.top + cam.y * k, w: cam.width * k, h: cam.height * k, zU: ui.zoom * k };
  });
const inView = (v, p) => p.x >= v.x && p.x < v.x + v.w && p.y >= v.y && p.y < v.y + v.h;
const onScreen = (p) => p.x >= 0 && p.x < 1280 && p.y >= 0 && p.y < 720;

const tap = async (p) => {
  await page.touchscreen.tap(p.x, p.y);
  await frames(3);
};
const moveMouse = async (p) => {
  await page.mouse.move(p.x - 1, p.y);
  await page.mouse.move(p.x, p.y);
  await frames(3);
};

const username = `view${Date.now() % 100000}`;
await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(async (username) => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const reg = await post('/api/register', { username, password: 'correct horse battery' });
  const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
  const name = await post('/api/writ/name', { name: 'Black Rock' });
  const word = await post('/api/kesh/word', {});
  const plot = await post('/api/plots/name', { plotId: 'plot-1', ground: 'adamah', virtue: null });
  const seeds = await post('/api/kesh/seeds', {});
  const sown = await post('/api/plots/sow', { plotId: 'plot-1' });
  return [reg.status, k.status, name.status, word.status, plot.status, seeds.status, sown.status];
}, username);
if (setup.join() !== '201,201,200,200,200,200,200') throw new Error(`setup failed: ${setup.join()}`);
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded && x.plots[0].drawn === 'named', 'the holding answered with the field');
await frames(3);

const view = await worldView();
console.log(`the world view on the page: ${view.w} x ${view.h} at ${view.x},${view.y}; the window 1280 x 720`);
expectEq('the world view is smaller than the window: a margin on every side', view.x > 0 && view.y > 0 && view.w < 1280 && view.h < 720, true);

// South of the north-east plot (not named: its unnamed line is the tip), so the plot's north rows lie above the
// world view's top edge, where the camera draws nothing.
const plot2 = layout.plots[1];
const south = centre({ col: plot2.rect.col + 5, row: plot2.rect.row + 12 });
const nearer = centre({ col: plot2.rect.col + 5, row: plot2.rect.row + 9 });
await page.mouse.move(640, 400);
await walkTo(south.x, south.y);

/** The plot's tiles of one column as page points, with their rows. */
const column = async (col) => {
  const out = [];
  for (let row = plot2.rect.row; row < plot2.rect.row + plot2.rect.rows; row++) out.push({ row, p: await tileToPage(col, row) });
  return out;
};
const col = plot2.rect.col + 3;
let tiles = await column(col);
const marginTile = tiles.find((t) => t.p.y > 8 && t.p.y < view.y - 8);
const edgeTile = tiles.find((t) => t.p.y > view.y + 2 && t.p.y < view.y + 16 * view.zU - 2);
const innerTile = tiles.filter((t) => t.p.y > view.y + 16 * view.zU + 8).pop();
if (!marginTile || !edgeTile || !innerTile) throw new Error(`the plot's column does not straddle the view's top edge: ${JSON.stringify(tiles)}`);

// 1. The mouse.
console.log('the mouse:');
await moveMouse(innerTile.p);
let h = await holding();
expectEq('the mouse on a plot inside the world view: its tip', h.plotTip, true);
const line = h.plotTipAt?.text;
await shot('01-mouse-on-a-plot-inside-the-view-tip');

await moveMouse(marginTile.p);
h = await holding();
expectEq('the point is in the margin, on the screen and outside the world view', onScreen(marginTile.p) && !inView(view, marginTile.p), true);
expectEq("the world camera puts the plot's ground under it (not drawn there)", await plotUnder(marginTile.p), plot2.id);
expectEq('the mouse in the margin: no tip', h.plotTip, false);
await shot('02-mouse-in-the-margin-no-tip');

await moveMouse(edgeTile.p);
h = await holding();
expectEq("the mouse on a plot just inside the view's top edge: its tip", h.plotTip, true);
expectEq('the same line', h.plotTipAt?.text, line);
expectEq("the tip's box reaches up into the margin", h.plotTipAt !== null && h.plotTipAt.y * view.zU < view.y, true);
await shot('03-mouse-just-inside-the-edge-tip-box-in-the-margin');

// 2. A finger.
console.log('a finger:');
const still = (await holding()).state;
await tap(marginTile.p);
h = await holding();
expectEq('a tap in the margin on that ground: no tip', h.plotTip, false);
await shot('04-tap-in-the-margin-no-tip');
await sleep(400);
h = await holding();
console.log(`  (the tap in the margin: walking ${h.walking}, moved ${Math.hypot(h.state.x - still.x, h.state.y - still.y).toFixed(1)} sim px, panel ${h.panel}, plot panel ${h.plotPanel !== null})`);
await page.keyboard.press('KeyW');
await sleep(300);

// A tap on a plot inside the view; then the camera scrolls that ground into the margin and back.
await page.mouse.move(640, 400);
await walkTo(nearer.x, nearer.y);
tiles = await column(col);
const tapped = tiles.find((t) => t.row === marginTile.row);
expectEq('from nearer, that tile is inside the world view', inView(view, tapped.p), true);
await tap(tapped.p);
h = await holding();
expectEq('a tap on a plot inside the view: its tip', h.plotTip, true);
const spot = h.plotTipAt?.world;
await shot('05-tap-on-a-plot-inside-the-view-tip');
// Away to the south by the roam's scripted input (it ends the tap walk): the tapped ground crosses the view's top edge.
await walkTo(south.x, south.y);
h = await holding();
if (spot) {
  const p = await worldToPage(spot.x, spot.y);
  expectEq('the tapped ground is in the margin: on the screen, outside the world view', onScreen(p) && !inView(view, p), true);
}
expectEq('no tip while the tapped ground is in the margin', h.plotTip, false);
await shot('06-tapped-ground-scrolled-into-the-margin-no-tip');
await walkTo(nearer.x, nearer.y);
h = await holding();
expectEq('the tip is back with the ground', h.plotTip, true);
if (spot && h.plotTipAt) expectEq('on the same ground', `${Math.round(h.plotTipAt.world.x)},${Math.round(h.plotTipAt.world.y)}`, `${Math.round(spot.x)},${Math.round(spot.y)}`);
await shot('07-back-inside-the-view-tip-again');

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) not as described`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
