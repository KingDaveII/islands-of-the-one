#!/usr/bin/env node
/**
 * #301 (docs/reports/media/2026-12-11-0207): the holding panels' refusal rows. #295 gave the rack panel its footer
 * only for a refusal's life; this checks the same rule on the other holding panels that have a refusal line: the
 * Writ panel, the plot sentence panel, the station panel (a field's) and build mode's side list. A new account and
 * Kindled name the island, take Kesh's word and name plot-1 a field through the API. Each panel is opened as a
 * player opens it and shot without a refusal (no blank strip); then the scene's own request is sent so the server
 * refuses it (FEED with nothing to feed, a plot named with a word not known, WORK on a field not sown, the seed
 * jars placed without the grain): the row appears, the panel grows by exactly the row and its top stays put; once
 * the line has gone the row goes too and the height is back. Shots at 1280 x 720, deviceScaleFactor 2.
 *
 * Needs the dev stack on Postgres (`pnpm dev` with DATABASE_URL set).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-301.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-301` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/reports/media/2026-12-11-0207`: the shots there are the task's record, and a plain rerun must not overwrite
 * them (#503). To replace the record on purpose, name that folder.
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const scenes = () =>
  page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key) ?? []);

async function waitScene(key) {
  for (let i = 0; i < 100; i++) {
    if ((await scenes()).includes(key)) return;
    await sleep(100);
  }
  throw new Error(`scene ${key} never started (active: ${(await scenes()).join(', ')})`);
}

async function shot(name, settle = 300) {
  await sleep(settle);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

const holding = () => page.evaluate(() => window.__iot.holding());
/** Waits until the holding scene's snapshot satisfies `pred`. */
async function until(pred, what, tries = 100, every = 100) {
  for (let i = 0; i < tries; i++) {
    const h = await holding();
    if (h && pred(h)) return h;
    await sleep(every);
  }
  const last = await holding();
  const seen = last
    ? {
        prompt: last.promptLabel,
        panel: last.panel,
        lines: last.panelLines,
        panelBox: last.panelBox,
        writPanel: last.writPanel && { result: last.writPanel.result, footer: last.writPanel.footer, height: last.writPanel.height },
        plotPanel: last.plotPanel && { result: last.plotPanel.result, footer: last.plotPanel.footer, height: last.plotPanel.height },
        build: last.build && { result: last.build.result, footer: last.build.footer, height: last.build.height },
        ghost: last.ghost,
        at: [last.state.x, last.state.y],
      }
    : null;
  throw new Error(`never: ${what} (${JSON.stringify(seen)})`);
}

/** A point of the holding's UI camera (UI px) on the page. */
const uiToPage = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const scene = window.__iot.holdingScene();
      const cam = scene.cameras.cameras[1];
      const canvas = window.__iot.game.canvas;
      const r = canvas.getBoundingClientRect();
      const css = r.width / canvas.width;
      return { x: r.left + x * cam.zoom * css, y: r.top + y * cam.zoom * css };
    },
    { x, y },
  );

/** A point of the world (world px) on the page, through the world camera. */
const worldToPage = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const scene = window.__iot.holdingScene();
      const cam = scene.cameras.main;
      const canvas = window.__iot.game.canvas;
      const r = canvas.getBoundingClientRect();
      const css = r.width / canvas.width;
      return { x: r.left + (cam.x + (x - cam.scrollX) * cam.zoom) * css, y: r.top + (cam.y + (y - cam.scrollY) * cam.zoom) * css };
    },
    { x, y },
  );

/** The page point at the centre of a tile. */
const tileToPage = (col, row) => worldToPage((col + 0.5) * 32, (row + 0.5) * 32);

/** Click a button by its label on the holding's UI camera. */
async function clickButton(text) {
  const at = await page.evaluate((text) => {
    const scene = window.__iot.holdingScene();
    const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
    const found = objects
      .filter((o) => o.type === 'Container' && o.visible)
      .flatMap((c) => c.list.map((child) => ({ c, child })))
      .find(({ child }) => child.text === text);
    if (!found) return null;
    const b = found.c.getBounds();
    return { x: b.centerX, y: b.centerY };
  }, text);
  if (!at) throw new Error(`no ${text} button`);
  const p = await uiToPage(at.x, at.y);
  await page.mouse.click(p.x, p.y);
}

/** Click a line of text (a row of the side list) on the holding's UI camera. */
async function clickText(text) {
  const at = await page.evaluate((text) => {
    const scene = window.__iot.holdingScene();
    const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
    const t = objects.find((o) => o.type === 'BitmapText' && o.text === text && o.visible);
    return t ? { x: t.x + t.width / 2, y: t.y + 4 } : null;
  }, text);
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

const username = `rows${Date.now() % 100000}`;
const expectEq = (what, got, want) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};

/** The layout's points (sim px), from the data. */
const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const field = layout.plots[0];
const fieldUse = centre(field.station.interact);
const unnamedUse = centre(layout.plots[1].station.interact);
const postUse = centre(layout.stations.find((s) => s.id === 'writ-post').parts[0].interact);

/** Opens what stands at a point by walking to it and pressing Use. */
async function useAt(at, what) {
  await walkTo(at.x, at.y);
  await until((x) => x.promptLabel === 'USE', `the USE prompt at ${what}`);
  await page.keyboard.press('KeyE');
}

/** Moves the mouse over a tile (the ghost follows) and waits for the ghost to land there. */
async function hoverTile(col, row, what) {
  const p = await tileToPage(col, row);
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  return until((x) => x.pieces.ghost !== null, what, 50, 50);
}

/** The panel's layout from the snapshot: whether the refusal's row is there, its height and the line. */
const panels = {
  writ: (h) => h.writPanel && { footer: h.writPanel.footer, height: h.writPanel.height, result: h.writPanel.result },
  plot: (h) => h.plotPanel && { footer: h.plotPanel.footer, height: h.plotPanel.height, result: h.plotPanel.result },
  station: (h) => h.panelBox && { footer: h.panelBox.footer, height: h.panelBox.height, result: h.result },
  build: (h) => h.build && { footer: h.build.footer, height: h.build.height, result: h.build.result },
};

/**
 * One panel open without a refusal: no row, shot. `refuse` sends the scene's request the server refuses; the row
 * comes with the line (the panel `row` px taller), held past the blinks, shot; then it goes with the line.
 */
async function check(kind, name, row, refuse, line) {
  const get = panels[kind];
  let h = await until((x) => get(x) !== null && get(x).footer === false, `the ${kind} panel without a row`);
  const rest = get(h).height;
  await shot(`${name}-no-refusal`, 500);
  await refuse();
  await until((x) => get(x)?.footer === true, `the ${kind} panel's refusal row`);
  // Past the two blinks (300 ms), into the 2 s hold.
  await sleep(400);
  h = await until((x) => get(x)?.result !== '', `the ${kind} refusal held`, 20, 50);
  expectEq(`the ${kind} line`, get(h).result, line);
  expectEq(`the ${kind} row adds ${row} px`, get(h).height - rest, row);
  console.log(`  ${kind}: ${rest} px, ${rest + row} px with "${line}"`);
  await shot(`${name}-refusal`, 0);
  h = await until((x) => get(x)?.footer === false, `the ${kind} row gone with its line`);
  expectEq(`the ${kind} height back`, get(h).height, rest);
  expectEq(`no ${kind} line`, get(h).result, '');
}
const scene = (fn, arg) => page.evaluate(({ fn, arg }) => new Function('s', 'arg', fn)(window.__iot.holdingScene(), arg), { fn, arg });

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(async (username) => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const reg = await post('/api/register', { username, password: 'correct horse battery' });
  const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
  const name = await post('/api/writ/name', { name: 'Black Rock' });
  const word = await post('/api/kesh/word', {});
  const plot = await post('/api/plots/name', { plotId: 'plot-1', ground: 'adamah', virtue: null });
  return [reg.status, k.status, name.status, word.status, plot.status];
}, username);
if (setup.join() !== '201,201,200,200,200') throw new Error(`setup failed: ${setup.join()}`);
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded && x.plots[0].drawn === 'named', 'the holding with the named field');

// 1. The Writ panel: FEED with nothing to feed.
console.log('the Writ panel:');
await useAt(postUse, 'the post');
await check(
  'writ',
  '01-writ-panel',
  // One text row (#321): with 15 px the panel with a refusal was 273 px on the 270 px grid.
  11,
  async () => {
    await scene("s.feedWrit({ itemId: 'wild-sliver', count: 1 })");
    // With the row there, the panel and its drop shadow stay inside the frame (#321).
    await until((x) => x.writPanel?.footer === true, "the Writ panel's refusal row");
    const fit = await scene('const r = s.writPanel.rect(); return { top: r.y, bottom: r.y + r.h, frameTop: s.frame.y, frameBottom: s.frame.y + s.frame.h };');
    if (fit.top < fit.frameTop || fit.bottom > fit.frameBottom) throw new Error(`the Writ panel leaves the frame with a refusal: ${JSON.stringify(fit)}`);
    console.log(`  writ: ${fit.top} to ${fit.bottom} in the frame's ${fit.frameTop} to ${fit.frameBottom}`);
  },
  "You don't have that many.",
);
await page.keyboard.press('Escape');
await until((x) => x.writPanel === null, 'the Writ panel closed');

// 2. The plot sentence panel: a word not known.
console.log('the plot sentence panel:');
await useAt(unnamedUse, 'the second plot');
await check(
  'plot',
  '02-plot-panel',
  15,
  () => scene("s.namePlot(arg, { ground: 'yashan', virtue: null })", layout.plots[1].id),
  "You don't know that word yet.",
);
await page.keyboard.press('Escape');
await until((x) => x.plotPanel === null, 'the plot panel closed');

// 3. The field's station panel: WORK on a field not sown.
console.log("the field's panel:");
await useAt(fieldUse, 'the field');
await until((x) => x.panel === field.id, "the field's panel");
await check('station', '03-station-panel', 15, () => scene('s.work(arg)', field.id), 'Not sown yet.');
await page.keyboard.press('Escape');
await until((x) => x.panel === null, 'the panel closed');

// 4. Build mode's side list: the seed jars placed without the grain.
console.log('build mode:');
const sown = await page.evaluate(async (plotId) => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return [(await post('/api/kesh/seeds', {})).status, (await post('/api/plots/sow', { plotId })).status];
}, field.id);
if (sown.join() !== '200,200') throw new Error(`sowing failed: ${sown.join()}`);
await scene('s.refresh()');
await useAt(fieldUse, 'the field');
await until((x) => x.panel === field.id && x.panelLines?.buttons.includes('build'), 'BUILD HERE');
await clickButton('BUILD HERE');
await until((x) => x.build !== null, 'build mode');
await check(
  'build',
  '04-build-list',
  // The last row's gap, the divider with its gaps, the line.
  6 + 4 + 1 + 4 + 11,
  async () => {
    await clickText('Seed jars');
    await until((x) => x.ghost?.pieceId === 'seed-jars', 'the jars ghost');
    await hoverTile(field.rect.col + 4, field.rect.row + 5, 'the jars in the south-east corner');
    await until((x) => x.pieces.ghost?.fits === true, 'a green ghost');
    const at = await tileToPage(field.rect.col + 4, field.rect.row + 5);
    await page.mouse.click(at.x, at.y);
  },
  'Not enough in the store.',
);

await browser.close();
