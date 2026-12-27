#!/usr/bin/env node
/**
 * #533 end to end (docs/screenshots/533): the HUD covers the world's hover tips (ART's ruling of #531,
 * docs/design/readability.md §3), played in a browser. A new account and Kindled (Ash) with the island named and
 * Kesh's first word; no plot is named until the last part. Then:
 *
 * 1. The chip over a plot. WORK HERE at the outcrop, where the activity chip lies over an unnamed plot. The mouse on
 *    the chip: no plot tip. Off the chip onto the same plot: the tip. Back on the chip and left still: the keyboard
 *    stops the action (the chip goes) and the tip shows; the keyboard starts it again (the chip is back) and the tip
 *    goes.
 * 2. The Writ block over the north-west plot (the Kindled walked so that the block lies over it). The mouse on the
 *    block: no plot tip, and the block's own tooltip (the exact time) shows. Off the block onto the plot: the tip.
 *    The same for the purse and for the menu gear over the north-east plot.
 * 3. The seal scene. The north-west plot is named with the seal slowed (through the tuning); the mouse is on the
 *    plot, off every HUD element: no tip while the seal plays, the tip back after it (Kesh's talk closed), the
 *    mouse not moved.
 * 4. Touch. Back at the outcrop, the action running: a tap on the plot beside the chip shows the tip (as before); a
 *    tap on the chip stops the action, the chip goes, and no tip is left where the finger was; the next tap on the
 *    plot shows it again.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`); it fails on the first that is not
 * as described (`SOFT=1` goes on past a failed check, to see every point before a fix). Shots are whole-page at
 * 1280 x 720.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-533.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-533` (git-ignored; tools/lib/shots-dir.mjs).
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
// `hasTouch` so the last part can tap; the mouse works as on a desktop until then.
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
  const seen = last
    ? { prompt: last.promptLabel, panel: last.panel, plotPanel: last.plotPanel !== null, sealing: last.sealing, talk: last.talk?.text, plotTip: last.plotTip }
    : { scenes: await scenes() };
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

const visibleObjects = `
  const scene = window.__iot.holdingScene();
  const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
`;

/** A point of the holding's UI camera (UI px) on the page. */
const uiToPage = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const s = window.__iot.holdingScene();
      const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      return { x: r.left + ((x * cam.zoom + cam.x) * r.width) / c.width, y: r.top + ((y * cam.zoom + cam.y) * r.height) / c.height };
    },
    { x, y },
  );

/** Click a button by its label on the holding's UI camera. */
async function clickButton(text) {
  const at = await page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const found = objects
        .filter((o) => o.type === 'Container' && o.visible)
        .flatMap((c) => c.list.map((child) => ({ c, child })))
        .find(({ child }) => child.text === text);
      if (!found) return null;
      const b = found.c.getBounds();
      return { x: b.centerX, y: b.centerY };`,
    ),
    text,
  );
  if (!at) throw new Error(`no ${text} button`);
  const p = await uiToPage(at.x, at.y);
  await page.mouse.click(p.x, p.y);
}

/** Click a line of text (a row of the plot sentence panel) on the holding's UI camera. */
async function clickText(text) {
  const at = await page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const t = objects.find((o) => o.type === 'BitmapText' && o.text === text && o.visible);
      return t ? { x: t.x + t.width / 2, y: t.y + 4 } : null;`,
    ),
    text,
  );
  if (!at) throw new Error(`no text ${text}`);
  const p = await uiToPage(at.x, at.y);
  await page.mouse.click(p.x, p.y);
}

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
}

async function useAt(at, what) {
  await walkTo(at.x, at.y);
  await until((x) => x.promptLabel === 'USE', `the USE prompt at ${what}`);
  await page.keyboard.press('KeyE');
}

const setTuning = (patch) =>
  page.evaluate((patch) => {
    const t = window.__iot.tuning.get();
    const next = { ...t };
    for (const [k, v] of Object.entries(patch)) next[k] = { ...t[k], ...v };
    window.__iot.tuning.set(next);
  }, patch);
const resetTuning = () =>
  page.evaluate(() => {
    window.__iot.tuning.reset();
  });

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const words = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/words.json'), 'utf8')).words;
const adamah = words.find((w) => w.id === 'adamah');
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const outcropUse = centre(layout.stations.find((s) => s.id === 'stone-outcrop').parts[0].interact);
const TILE_WORLD_PX = 32;

/** The world tile (fractional col and row) under a page point, through the world camera. */
const tileUnder = (p) =>
  page.evaluate(
    ({ p, tile }) => {
      const s = window.__iot.holdingScene();
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      const w = s.cameras.main.getWorldPoint(((p.x - r.left) * c.width) / r.width, ((p.y - r.top) * c.height) / r.height);
      return { col: w.x / tile, row: w.y / tile };
    },
    { p, tile: TILE_WORLD_PX },
  );
/** The id of the plot under a page point, or null. */
async function plotUnder(p) {
  const t = await tileUnder(p);
  const q = layout.plots.find((q) => t.col >= q.rect.col && t.col < q.rect.col + q.rect.cols && t.row >= q.rect.row && t.row < q.rect.row + q.rect.rows);
  return q?.id ?? null;
}

/** The HUD's rectangles as drawn (UI px), by name, and the page point at the centre of each. */
const hud = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const page = (x, y) => ({ x: r.left + ((x * cam.zoom + cam.x) * r.width) / c.width, y: r.top + ((y * cam.zoom + cam.y) * r.height) / c.height });
    const of = (q) => ({ rect: { x: q.x, y: q.y, w: q.w, h: q.h }, centre: page(q.x + q.w / 2, q.y + q.h / 2), above: page(q.x + q.w / 2, q.y - 6), below: page(q.x + q.w / 2, q.y + q.h + 8) });
    return { chip: of(s.hud.chipRect), writ: of(s.hud.writRect), purse: of(s.hud.purseRect), pack: of(s.hud.packRect) };
  });

/**
 * Walks the Kindled until the page point `p` lies over the middle of a plot (the camera follows the Kindled, so the
 * world slides under the HUD); fails if the camera's clamp keeps it from getting there.
 */
async function putPlotUnder(p, plotId) {
  const q = layout.plots.find((x) => x.id === plotId);
  const want = { col: q.rect.col + q.rect.cols / 2 + 1, row: q.rect.row + q.rect.rows / 2 + 1 };
  for (let i = 0; i < 3; i++) {
    const now = await tileUnder(p);
    const h = await holding();
    await walkTo(h.state.x + (want.col - now.col) * 16, h.state.y + (want.row - now.row) * 16);
    await frames(20);
    if ((await plotUnder(p)) === plotId) return;
  }
  throw new Error(`could not bring ${plotId} under the point (${JSON.stringify(await tileUnder(p))})`);
}

const tip = async () => {
  await frames(3);
  return (await holding()).plotTip;
};

const username = `tips${Date.now() % 100000}`;
const password = 'correct horse battery';

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { username, password });
    const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
    const name = await post('/api/writ/name', { name: 'Black Rock' });
    const word = await post('/api/kesh/word', {});
    return [reg.status, k.status, name.status, word.status];
  },
  { username, password },
);
if (setup.join() !== '201,201,200,200') throw new Error(`setup failed: ${setup.join()}`);
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded, 'the holding answered and the letter sheet loaded');
await frames(3);

/** The station panel's focused button, pressed from the keyboard; the panel closed again. The mouse is not touched. */
const panelPress = async (what, done) => {
  await page.keyboard.press('KeyE');
  await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel, from the keyboard");
  await page.keyboard.press('Enter');
  await until(done, what);
  await page.keyboard.press('Escape');
  await until((x) => x.panel === null, 'the panel closed');
  await frames(4);
};
const working = (x) => x.response?.activity?.stationId === 'stone-outcrop';
const idle = (x) => x.response?.activity === null;

// 1. The chip over a plot.
console.log('the chip over a plot:');
await page.mouse.move(640, 300);
await useAt(outcropUse, 'the outcrop');
await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
await page.keyboard.press('Enter');
await until(working, 'working the outcrop');
await page.keyboard.press('Escape');
await until((x) => x.panel === null && x.chip !== null, 'the panel closed, the chip up');
await frames(3);
let at = await hud();
const chipPlot = await plotUnder(at.chip.centre);
if (chipPlot === null) throw new Error('at the outcrop the chip is not over a plot: the layout changed, pick another spot');
expectEq('the same plot lies above the chip', await plotUnder(at.chip.above), chipPlot);
await page.mouse.move(at.chip.above.x, at.chip.above.y);
expectEq(`the tip over ${chipPlot}, the mouse above the chip`, await tip(), true);
await shot('01-on-the-plot-tip');
await page.mouse.move(at.chip.centre.x, at.chip.centre.y);
expectEq('no tip with the mouse on the chip', await tip(), false);
await shot('02-on-the-chip-no-tip');
await page.mouse.move(at.chip.above.x, at.chip.above.y);
expectEq('the tip is back off the chip', await tip(), true);
await page.mouse.move(at.chip.centre.x, at.chip.centre.y);
expectEq('no tip on the chip again', await tip(), false);
// From here the mouse is not moved.
await panelPress('the keyboard stopped the action', idle);
expectEq('the chip is gone', (await holding()).chip, null);
expectEq('the tip shows where the chip was, the mouse not moved', await tip(), true);
await shot('03-chip-gone-tip');
await panelPress('the keyboard started the action again', working);
expectEq('the chip is back', (await holding()).chip !== null, true);
expectEq('no tip under the chip that came back, the mouse not moved', await tip(), false);
await shot('04-chip-back-no-tip');

// 2. The Writ block over the north-west plot, the purse over the north-east one.
console.log('the Writ block and the purse:');
await page.mouse.move(640, 300);
at = await hud();
await putPlotUnder(at.writ.centre, 'plot-1');
at = await hud();
await page.mouse.move(at.writ.centre.x, at.writ.centre.y);
expectEq('no plot tip with the mouse on the Writ block', await tip(), false);
expectEq("the Writ block's own tooltip shows", (await holding()).writTip, true);
await shot('05-on-the-writ-block-its-own-tooltip');
expectEq('the plot reaches below the Writ block', await plotUnder(at.writ.below), 'plot-1');
await page.mouse.move(at.writ.below.x, at.writ.below.y);
expectEq('the tip off the Writ block, on the plot', await tip(), true);
expectEq("the Writ block's tooltip is gone", (await holding()).writTip, false);
await shot('06-below-the-writ-block-tip');
await putPlotUnder(at.purse.centre, 'plot-2');
at = await hud();
await page.mouse.move(at.purse.centre.x, at.purse.centre.y);
expectEq('no plot tip with the mouse on the purse', await tip(), false);
expectEq('the plot reaches below the purse', await plotUnder(at.purse.below), 'plot-2');
await page.mouse.move(at.purse.below.x, at.purse.below.y);
expectEq('the tip off the purse, on the plot', await tip(), true);
// The gear (the touch layer draws it on every device), beside the purse.
const gearAt = async () => {
  const g = (await holding()).touch.controls.find((c) => c.id === 'gear');
  return { centre: await uiToPage(g.cx, g.cy), below: await uiToPage(g.cx, g.cy + g.size / 2 + 8) };
};
await putPlotUnder((await gearAt()).centre, 'plot-2');
const gear = await gearAt();
await page.mouse.move(gear.centre.x, gear.centre.y);
expectEq('no plot tip with the mouse on the gear', await tip(), false);
expectEq('the plot reaches below the gear', await plotUnder(gear.below), 'plot-2');
await page.mouse.move(gear.below.x, gear.below.y);
expectEq('the tip off the gear, on the plot', await tip(), true);

// 3. The seal scene.
console.log('the seal:');
const plot = layout.plots[0];
await page.mouse.move(640, 300);
await useAt(centre(plot.station.interact), 'the plot');
await until((x) => x.plotPanel !== null, 'the plot sentence panel');
await clickText(`${adamah.say} · ${adamah.meaning}`);
await until((x) => x.plotPanel?.picked.ground === 'adamah', 'the Ground picked');
await setTuning({ plots: { sealRingMs: 3000, sealLetterMs: 800, sealSigilMs: 3000, sealGroundMs: 2000 } });
await clickButton('CONFIRM');
// The Kindled stands in the plot, mid-screen: a point beside it is on the plot and off every HUD element.
const onPlot = { x: 700, y: 330 };
await page.mouse.move(onPlot.x, onPlot.y);
await until((x) => x.sealing === plot.id, 'the seal scene', 100, 30);
expectEq('the mouse is on the plot being sealed', await plotUnder(onPlot), plot.id);
expectEq('no tip while the seal plays', await tip(), false);
expectEq('the seal was still playing when it was checked', (await holding()).sealing, plot.id);
await shot('07-seal-playing-no-tip');
await resetTuning();
await until((x) => x.sealing === null && x.talk?.kind === 'line', "Kesh's talk after the seal", 300);
for (let i = 0; i < 20 && (await holding()).talk !== null; i++) {
  await page.keyboard.press('KeyE');
  await sleep(250);
}
await until((x) => x.talk === null, 'the talk box closed');
expectEq('the tip is back after the seal, the mouse not moved', await tip(), true);

// 4. Touch.
console.log('touch:');
await page.mouse.move(640, 300);
await walkTo(outcropUse.x, outcropUse.y);
await frames(20);
at = await hud();
expectEq('the chip is over the plot again', await plotUnder(at.chip.centre), chipPlot);
await page.touchscreen.tap(at.chip.above.x, at.chip.above.y);
await until((x) => x.touch.shown, 'touch is the device');
expectEq('a tap on the plot shows its tip', await tip(), true);
// The tap walks the Kindled; bring it back so the chip lies over the plot as before.
await sleep(600);
await walkTo(outcropUse.x, outcropUse.y);
await frames(20);
at = await hud();
expectEq('the chip is over the plot for the tap', await plotUnder(at.chip.centre), chipPlot);
await page.touchscreen.tap(at.chip.centre.x, at.chip.centre.y);
expectEq('no tip right after a tap on the chip', await tip(), false);
await until(idle, 'the tap on the chip stopped the action');
await frames(6);
expectEq('the chip is gone', (await holding()).chip, null);
expectEq('no tip left where the finger was', await tip(), false);
await shot('08-tap-on-the-chip-no-tip');
await page.touchscreen.tap(at.chip.above.x, at.chip.above.y);
expectEq('the next tap on the plot shows its tip', await tip(), true);

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) not as described`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
