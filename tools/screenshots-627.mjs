#!/usr/bin/env node
/**
 * #627, three pictures for ART (docs/screenshots/627): the plot's hover tip stopped 2 UI px inside the window's top
 * (ART's ruling, readability.md §3 "Where the box stands", #624; `plotTipPlace` in game/holdingView.ts, called by
 * `updatePlotTip` in HoldingScene.ts). The first two are #625's cases 01 and 02 retaken on the build that has the
 * stop (tools/screenshots-625.mjs and docs/screenshots/625/ are the record of the build before it: that script
 * expects the box above the window's top and fails on this build, as it should). The third is the top-right case,
 * where the right stop holds too and the box lies under the pointer.
 *
 * 1. The mouse on a plot's ground in the top 16 UI px of the world view, in a window with no margin above the view
 *    (960 x 540: the view is the whole window, the UI at 2 device px per UI px).
 * 2. The same, the mouse on the window's first row.
 * 3. The mouse on a plot's ground in the top 18 UI px, so far right that the box is stopped at the view's right
 *    edge as well: the pointer is then inside the box, over the line.
 *
 * Nothing is placed by hand: the Kindled is walked (a scripted roam input, as tools/screenshots-572.mjs) to a spot
 * from which the real camera puts a plot's ground across the view's top edge, the script then looks, on the scene as
 * it stands, for a page point that is on a plot, in the band asked for and off every drawn HUD rectangle, and moves
 * the browser's real mouse there. What the scene then draws is read back (`plotTipAt`, the HUD's rectangles) and the
 * script fails if it is not the picture asked for. It never sets the tip, the camera or the pointer on the scene.
 * A headless browser's screenshot draws no mouse cursor, and none is drawn in: where it stood is printed.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-627.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-627` (git-ignored; tools/lib/shots-dir.mjs).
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
await openAccount(page, accountFor('tiptop'), NAMED_ISLAND);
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

/** The box as drawn (UI px). */
const boxOf = (g) => ({ x: g.tip.x, y: g.tip.y, w: g.tipW, h: 15 });
/** What the placing rule gives for a point (UI px): 6 right and 16 above, stopped 2 inside the view's right edge and the window's top. */
const ruled = (ui, g) => ({ x: Math.round(Math.min(g.frame.x + g.frame.w - g.tipW - 2, ui.x + 6)), y: Math.max(2, Math.round(ui.y - 16)) });

// 1 and 2. The top 16 UI px: #625's cases, the same walk and the same choice of point.
console.log('1. the pointer in the top 16 UI px of the view:');
const plot2 = layout.plots[1];
await walkTo(tileMid(plot2.rect.col + 5, plot2.rect.row + 12));
{
  const v = await look();
  const points = [];
  for (let y = 8; y < 16 * v.zU; y += 8) for (let x = 8; x < 960; x += 8) points.push({ x, y });
  const seen = await under(points);
  const ok = points
    .map((p, i) => ({ p, ...seen[i] }))
    .filter((c) => plotAt(c) && c.ui.y < 16 && !v.hud.some((r) => inRect(r, c.ui)));
  if (ok.length === 0) throw new Error("no page point in the view's top 16 UI px is on a plot and off the HUD from here");
  const row = ok.filter((c) => c.p.y === Math.min(...ok.map((o) => o.p.y)));
  const pick = row[Math.floor(row.length / 2)];
  await moveMouse(pick.p);
  const got = await look();
  console.log(`  the mouse at page ${pick.p.x},${pick.p.y} (UI ${pick.ui.x},${pick.ui.y}), on ${plotAt(pick).id}`);
  expectEq('the tip shows', (await holding()).plotTip, true);
  const box = boxOf(got);
  console.log(`  the tip: "${got.tip.text}", its box ${box.w} x 15 at UI ${box.x},${box.y}`);
  expectEq("the box's top is 2 UI px inside the window's top", box.y, 2);
  expectEq('the box is where the rule puts it, and the right stop does not hold here', [box.x, box.y, box.x], [ruled(pick.ui, got).x, ruled(pick.ui, got).y, Math.round(pick.ui.x + 6)]);
  expectEq('the whole box is inside the window', [box.x >= 0, box.y >= 0, box.x + box.w <= got.frame.x + got.frame.w, box.y + box.h <= 270], [true, true, true, true]);
  expectEq('the pointer is left of the box: it hides none of the line', pick.ui.x < box.x, true);
  await shot('01-tip-pointer-in-the-top-16px-no-margin');

  const top = { x: pick.p.x, y: 0 };
  const topSeen = (await under([top]))[0];
  if (!plotAt(topSeen) || got.hud.some((r) => inRect(r, topSeen.ui))) throw new Error("the view's first row at that x is not a plot off the HUD");
  console.log('2. the pointer on the first row:');
  await moveMouse(top);
  const g = await look();
  console.log(`  the mouse at page ${top.x},${top.y} (UI ${topSeen.ui.x},${topSeen.ui.y}), on ${plotAt(topSeen).id}`);
  expectEq("on the view's first row the tip shows", (await holding()).plotTip, true);
  console.log(`  the box ${g.tipW} x 15 at UI ${g.tip.x},${g.tip.y}`);
  expectEq("the box's top is 2 UI px inside the window's top", [g.tip.x, g.tip.y], [Math.round(topSeen.ui.x + 6), 2]);
  await shot('02-tip-pointer-on-the-first-row-no-margin');
}

// 3. The top 18 UI px, right of the middle: both stops hold and the pointer is inside the box. A few standing spots
// south of the north-east plot are tried; the first from which a point of the band is on the plot and off the HUD
// (the purse and the gear are in that corner) is kept.
console.log('3. the pointer in the top 18 UI px, where the right stop holds too:');
const spots = [];
for (const dRow of [12, 11, 13]) for (const dCol of [5, 3, 1, 0, -2, -4]) spots.push(tileMid(plot2.rect.col + dCol, plot2.rect.row + dRow));
let done = false;
const why = [];
for (const spot of spots) {
  try {
    await walkTo(spot);
  } catch (e) {
    why.push(String(e.message));
    continue;
  }
  const v = await look();
  const right = v.frame.x + v.frame.w;
  const points = [];
  for (let y = 0; y < 18 * v.zU; y += 2) for (let x = 482; x < 960; x += 2) points.push({ x, y });
  const seen = await under(points);
  const ok = points.map((p, i) => ({ p, ...seen[i] })).filter((c) => plotAt(c) && c.ui.y < 18 && !v.hud.some((r) => inRect(r, c.ui)));
  if (ok.length === 0) {
    why.push(`from ${spot.x},${spot.y}: no point of the band right of the middle is on a plot and off the HUD`);
    continue;
  }
  // ART's example is the point UI 400, 4: the nearest to it first. The box's width is known once it is drawn.
  ok.sort((a, b) => Math.hypot(a.ui.x - 400, a.ui.y - 4) - Math.hypot(b.ui.x - 400, b.ui.y - 4));
  for (const c of ok.slice(0, 40)) {
    await moveMouse(c.p);
    const g = await look();
    if (!g.tip) continue;
    const box = boxOf(g);
    // The right stop must hold, and by enough that the box is under the pointer (ART's case: the arrow over the letters).
    if (c.ui.x + 6 <= right - box.w - 2 || !inRect(box, c.ui)) continue;
    console.log(`  the Kindled at ${spot.x},${spot.y} sim px; the mouse at page ${c.p.x},${c.p.y} (UI ${c.ui.x},${c.ui.y}), on ${plotAt(c).id}`);
    expectEq('the tip shows', (await holding()).plotTip, true);
    console.log(`  the tip: "${g.tip.text}", its box ${box.w} x 15 at UI ${box.x},${box.y}; the view's right edge at UI ${right}`);
    expectEq("both stops hold: the box 2 inside the view's right edge and 2 inside the window's top", [box.x + box.w, box.y], [right - 2, 2]);
    expectEq('the pointer is inside the box', inRect(box, c.ui), true);
    console.log(`  the pointer is ${c.ui.x - box.x} UI px right of the box's left edge and ${c.ui.y - box.y} below its top; the line starts 4 right and 2 below`);
    const hit = g.hud.filter((r) => overlap(box, r));
    console.log(`  the box lies over ${hit.length} drawn HUD rectangle(s)${hit.map((r) => ` [${r.x},${r.y} ${r.w} x ${r.h}]`).join('')}`);
    await shot('03-tip-top-right-both-stops-pointer-over-the-line');
    done = true;
    break;
  }
  if (done) break;
  why.push(`from ${spot.x},${spot.y}: ${ok.length} points on a plot in the band, none far enough right for the box to be under the pointer`);
}
if (!done) throw new Error(`no picture of the tip under both stops:\n  ${why.join('\n  ')}`);

await browser.close();
console.log(`${checks} checks`);
