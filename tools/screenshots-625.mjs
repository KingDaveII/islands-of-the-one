#!/usr/bin/env node
/**
 * #625, two pictures for ART (#624; docs/screenshots/625): the plot's hover tip where its box leaves the view or
 * lies over a HUD button, as the build draws it today (`updatePlotTip` in HoldingScene.ts: the box is 15 UI px high,
 * its top 16 above the point, its left 6 right of it, clamped only at the view's right edge).
 *
 * 1. The mouse on a plot's ground in the top 16 UI px of the world view, in a window with no margin above the view
 *    (960 x 540: the view is the whole window, the UI at 2 device px per UI px). The tip's top is then above the
 *    view's top edge, which here is the window's.
 * 2. The mouse on a plot's ground in the bottom 23 UI px of the view, right of the middle, off every HUD element,
 *    with the tip's box lying over the PACK button.
 *
 * Nothing is placed by hand: the Kindled is walked (a scripted roam input, as tools/screenshots-572.mjs) to a spot
 * from which the real camera puts a plot's ground across the view's edge, the script then looks, on the scene as it
 * stands, for a page point that is on a plot, in the band asked for and off every drawn HUD rectangle, and moves the
 * browser's real mouse there. What the scene then draws is read back (`plotTipAt`, the HUD's rectangles) and the
 * script fails if it is not the picture asked for. It never sets the tip, the camera or the pointer on the scene.
 *
 * A record of the build before #627: since #627 the box stops inside the window's top, so this script's check that
 * the box is above it fails on a later build, as it should. The pictures after the stop are tools/screenshots-627.mjs's.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-625.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-625` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { accountFor, openAccount, NAMED_ISLAND } from './lib/account.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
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

const frames = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(n);
      }),
    n,
  );

let checks = 0;
const expectEq = (what, got, want) => {
  checks += 1;
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  console.log(`  ok: ${what}`);
};

// A new account with its Kindled and the island named (a plot has a tip only on a named island).
await page.goto(BASE);
await waitScene('account');
await openAccount(page, accountFor('tips'), NAMED_ISLAND);
await page.reload();
await waitScene('start');
await sleep(800);
// The mouse is the device: moved, then Enter for HOLDING.
await page.mouse.move(480, 300);
await page.mouse.move(490, 310);
await page.keyboard.press('Enter');
await waitScene('holding');
const holding = () => page.evaluate(() => window.__iot.holding());
for (let i = 0; ; i++) {
  const h = await holding();
  if (h && h.response !== null && h.lettersLoaded) break;
  if (i > 100) throw new Error('the holding never answered');
  await sleep(100);
}
await frames(3);

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const TILE_WORLD_PX = 32;
/** Sim px of a tile's middle. */
const tileMid = (col, row) => ({ x: (col + 0.5) * 16, y: (row + 0.5) * 16 });

/** The view and the HUD as the scene has them now, in UI px, and the cameras the page maps through. */
const look = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const cam = s.cameras.main;
    const ui = s.cameras.cameras[s.cameras.cameras.length - 1];
    return {
      world: { x: cam.x, y: cam.y, w: cam.width, h: cam.height, zoom: cam.zoom },
      zU: ui.zoom,
      canvas: [s.game.canvas.width, s.game.canvas.height],
      pressView: s.pressView,
      frame: s.frame,
      hud: s.hudDrawnRects(),
      pack: s.hud.packRect,
      tip: s.plotTipAt,
      tipW: s.plotTip.visible ? Math.round(s.plotTip.width) + 8 : null,
    };
  });

/** Walk the Kindled to `to` (sim px) with a scripted roam input, then give the input back and let the camera settle. */
async function walkTo(to) {
  await page.evaluate(({ x, y }) => {
    const s = window.__iot.holdingScene().session;
    s.inputSource = (state) => {
      const dx = x - state.x / 256;
      const dy = y - state.y / 256;
      if (Math.hypot(dx, dy) < 3) return 0;
      const dir = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 256) & 255;
      return ((dir & 0xff) << 12) | (7 << 20);
    };
  }, to);
  let at = null;
  for (let i = 0; i < 300; i++) {
    at = (await holding()).state;
    if (Math.hypot(at.x - to.x, at.y - to.y) < 4) break;
    await sleep(50);
  }
  await page.evaluate(() => {
    window.__iot.holdingScene().session.inputSource = null;
  });
  if (Math.hypot(at.x - to.x, at.y - to.y) >= 4) throw new Error(`the Kindled did not reach ${to.x},${to.y} (stands at ${at.x},${at.y})`);
  await sleep(300);
  await frames(20);
}

/** The plot whose ground the world camera puts under a page point (CSS px), and that point in UI px. */
const under = (points) =>
  page.evaluate(
    ({ points, tile }) => {
      const s = window.__iot.holdingScene();
      return points.map((p) => {
        const w = s.cameras.main.getWorldPoint(p.x, p.y);
        const u = s.cameras.cameras[s.cameras.cameras.length - 1].getWorldPoint(p.x, p.y);
        return { col: w.x / tile, row: w.y / tile, ui: { x: u.x, y: u.y } };
      });
    },
    { points, tile: TILE_WORLD_PX },
  );
const plotAt = (t) => layout.plots.find((q) => t.col >= q.rect.col && t.col < q.rect.col + q.rect.cols && t.row >= q.rect.row && t.row < q.rect.row + q.rect.rows) ?? null;
const inRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const moveMouse = async (p) => {
  await page.mouse.move(p.x - 1, p.y);
  await page.mouse.move(p.x, p.y);
  await frames(3);
};

const first = await look();
console.log(`the window: 960 x 540; the world view ${first.world.w} x ${first.world.h} at ${first.world.x},${first.world.y} device px, the UI at ${first.zU}`);
expectEq('the view is the whole window: no margin above it, the UI at 2', [first.world.x, first.world.y, first.world.w, first.world.h, first.zU, ...first.canvas], [0, 0, 960, 540, 2, 960, 540]);
expectEq('the view in UI px starts at 0, 0', [first.pressView.x, first.pressView.y], [0, 0]);

// 1. The top 16 UI px. South of the north-east plot (as tools/screenshots-572.mjs), so its ground crosses the top edge.
console.log('1. the pointer in the top 16 UI px of the view:');
const plot2 = layout.plots[1];
await walkTo(tileMid(plot2.rect.col + 5, plot2.rect.row + 12));
{
  const v = await look();
  // Every page point of the band on an 8 px grid (CSS px = device px here): UI y under 16 is page y under 32.
  const points = [];
  for (let y = 8; y < 16 * v.zU; y += 8) for (let x = 8; x < 960; x += 8) points.push({ x, y });
  const seen = await under(points);
  const ok = points
    .map((p, i) => ({ p, ...seen[i] }))
    .filter((c) => plotAt(c) && c.ui.y < 16 && !v.hud.some((r) => inRect(r, c.ui)));
  if (ok.length === 0) throw new Error("no page point in the view's top 16 UI px is on a plot and off the HUD from here");
  // The middle one of the lowest row found: well inside the plot, away from the HUD's corners.
  const row = ok.filter((c) => c.p.y === Math.min(...ok.map((o) => o.p.y)));
  const pick = row[Math.floor(row.length / 2)];
  await moveMouse(pick.p);
  const got = await look();
  const h = await holding();
  console.log(`  the mouse at page ${pick.p.x},${pick.p.y} (UI ${pick.ui.x},${pick.ui.y}), on ${plotAt(pick).id}`);
  expectEq('the tip shows', h.plotTip, true);
  console.log(`  the tip: "${got.tip.text}", its box ${got.tipW} x 15 at UI ${got.tip.x},${got.tip.y}`);
  expectEq("the box's top is above the view's top edge (UI y under 0)", got.tip.y < 0, true);
  console.log(`  ${-got.tip.y} of the box's 15 rows are above the window's top; ${Math.max(0, 15 + got.tip.y)} are inside`);
  await shot('01-tip-pointer-in-the-top-16px-no-margin');
  // The same window with the pointer on the very first row, for the worst case.
  const top = { x: pick.p.x, y: 0 };
  const topSeen = (await under([top]))[0];
  if (plotAt(topSeen) && !got.hud.some((r) => inRect(r, topSeen.ui))) {
    await moveMouse(top);
    const g = await look();
    expectEq("on the view's first row the tip still shows", (await holding()).plotTip, true);
    console.log(`  on the first row (page y 0): the box at UI ${g.tip.x},${g.tip.y}: ${Math.max(0, 15 + g.tip.y)} of its 15 rows inside the window`);
    await shot('02-tip-pointer-on-the-first-row-no-margin');
  } else console.log("  the view's first row at that x is not a plot off the HUD: no second picture");
}

// 2. The bottom 23 UI px, right of the middle, the tip over PACK. North-west of the south-east plot, so its ground
// crosses the bottom edge on the right half. A few standing spots are tried; the first that gives the picture is kept.
console.log('2. the pointer in the bottom 23 UI px, right of the middle, the tip over PACK:');
const plot4 = layout.plots[3];
const spots = [];
for (const dRow of [-6, -5, -7, -4]) for (const dCol of [-3, -2, -4, -1, -5, 0]) spots.push(tileMid(plot4.rect.col + dCol, plot4.rect.row + dRow));
let done = false;
const why = [];
for (const spot of spots) {
  try {
    await walkTo(spot);
  } catch (e) {
    why.push(String(e.message));
    continue;
  }
  await moveMouse({ x: 480, y: 200 });
  const v = await look();
  if (v.pack.w === 0) throw new Error('the PACK button is not drawn on the holding');
  const bottom = v.pressView.y + v.pressView.h;
  const points = [];
  for (let y = Math.ceil((bottom - 23) * v.zU); y < 540; y += 2) for (let x = 482; x < 960; x += 2) points.push({ x, y });
  const seen = await under(points);
  const ok = points
    .map((p, i) => ({ p, ...seen[i] }))
    .filter((c) => plotAt(c) && c.ui.y >= bottom - 23 && c.ui.x > 240 && !v.hud.some((r) => inRect(r, c.ui)) && !inRect(v.pack, c.ui));
  if (ok.length === 0) {
    why.push(`from ${spot.x},${spot.y}: no point of the band is on a plot and off the HUD`);
    continue;
  }
  // The tip's width is the line's, known only once it is drawn: try the points nearest PACK first and read the box.
  ok.sort((a, b) => Math.hypot(a.ui.x - v.pack.x, a.ui.y - (v.pack.y + v.pack.h)) - Math.hypot(b.ui.x - v.pack.x, b.ui.y - (v.pack.y + v.pack.h)));
  for (const c of ok.slice(0, 40)) {
    await moveMouse(c.p);
    const g = await look();
    if (!g.tip) continue;
    const box = { x: g.tip.x, y: g.tip.y, w: g.tipW, h: 15 };
    if (!overlap(box, g.pack)) continue;
    const h = await holding();
    console.log(`  the Kindled at ${spot.x},${spot.y} sim px; the mouse at page ${c.p.x},${c.p.y} (UI ${c.ui.x},${c.ui.y}), on ${plotAt(c).id}`);
    expectEq('the tip shows', h.plotTip, true);
    expectEq('the pointer is in the bottom 23 UI px of the view, right of the middle, and not on PACK', [c.ui.y >= bottom - 23, c.ui.x > 240, inRect(g.pack, c.ui)], [true, true, false]);
    console.log(`  the tip: "${g.tip.text}", its box ${box.w} x 15 at UI ${box.x},${box.y}; PACK is ${g.pack.w} x ${g.pack.h} at UI ${g.pack.x},${g.pack.y}`);
    const ox = Math.min(box.x + box.w, g.pack.x + g.pack.w) - Math.max(box.x, g.pack.x);
    const oy = Math.min(box.y + box.h, g.pack.y + g.pack.h) - Math.max(box.y, g.pack.y);
    console.log(`  the box covers ${ox} x ${oy} UI px of the button`);
    await shot('03-tip-over-the-pack-button');
    done = true;
    break;
  }
  if (done) break;
  why.push(`from ${spot.x},${spot.y}: ${ok.length} points on a plot in the band, none whose tip reaches PACK`);
}
if (!done) throw new Error(`no picture of the tip over PACK:\n  ${why.join('\n  ')}`);

await browser.close();
console.log(`${checks} checks`);
