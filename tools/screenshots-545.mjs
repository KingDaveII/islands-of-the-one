#!/usr/bin/env node
/**
 * #545 (docs/screenshots/545): an unsown field's panel says "Kesh has seeds for you." under "Not sown yet." while
 * Kesh's seeds are due and no grey seed is held. A new account and Kindled name the island, take Kesh's word and
 * name plot-1 a field through the API, so the seeds are due and his talk never opened (the page is reloaded: the
 * case of a talk that was missed). The field's panel is opened as a player opens it (walk up, Use): the line is
 * there without a press, checked through the scene's snapshot (`panelLines.waiting`) and in the drawn rows, and
 * shot. SOW is pressed: its refusal is the line it always was, and Kesh's line stays. Then the seeds are asked for
 * (`POST /api/kesh/seeds`), the scene reads again, and the line is gone with SOW still there. Shots at 1280 x 720,
 * deviceScaleFactor 2.
 *
 * Needs the dev stack (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-545.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-545` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/545`: the shots there are the task's record, and a plain rerun must not overwrite them (#503).
 * To replace the record on purpose, name that folder.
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
const WAITING = 'Kesh has seeds for you.';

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
    ? { prompt: last.promptLabel, panel: last.panel, lines: last.panelLines, result: last.result, at: [last.state.x, last.state.y] }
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

/** The visible lines the scene draws (BitmapText on its layers), top to bottom: what the player reads. */
const drawn = () =>
  page.evaluate(() => {
    const scene = window.__iot.holdingScene();
    const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
    return objects
      .filter((o) => o.type === 'BitmapText' && o.visible && o.text !== '')
      .map((o) => ({ text: o.text, y: Math.round(o.y) }))
      .sort((a, b) => a.y - b.y);
  });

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

const username = `seed${Date.now() % 100000}`;
const expectEq = (what, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want))
    throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  console.log(`  ok: ${what}`);
};

/** The layout's points (sim px), from the data. */
const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const field = layout.plots[0];
const fieldUse = centre(field.station.interact);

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
let h = await until((x) => x.response !== null && x.lettersLoaded && x.plots[0].drawn === 'named', 'the holding with the named field');
expectEq("Kesh's seeds are due", h.response.kesh.seedsDue, true);
const inv = await scene('return s.inventory && [...s.inventory.pack, ...s.inventory.store].filter((e) => e.itemId === "grey-seeds").length');
expectEq('no grey seed in the pack or the store', inv, 0);

// 1. The field's panel, opened by walking up and pressing Use: the line is there, with no press on SOW.
console.log("the unsown field's panel, the seeds due:");
await walkTo(fieldUse.x, fieldUse.y);
await until((x) => x.promptLabel === 'USE', 'the USE prompt at the field');
await page.keyboard.press('KeyE');
h = await until((x) => x.panel === field.id && x.panelLines?.waiting === WAITING, "Kesh's line in the field's panel");
expectEq('the note', h.panelLines.note, 'Not sown yet.');
expectEq('the buttons', h.panelLines.buttons, ['sow']);
expectEq('no refusal line', h.result, '');
let rows = await drawn();
const noteRow = rows.find((r) => r.text === 'Not sown yet.');
const waitRow = rows.find((r) => r.text === WAITING);
if (!noteRow || !waitRow) throw new Error(`the rows are not drawn: ${JSON.stringify(rows)}`);
expectEq('the line is drawn one row (11 px) under the note', waitRow.y - noteRow.y, 11);
const closed = h.panelBox.height;
await shot('01-seeds-due-none-held', 500);

// 2. SOW pressed without a seed: the refusal it always gave, and Kesh's line stays above it.
await clickButton('SOW');
await until((x) => x.panelBox?.footer === true, "SOW's refusal row");
await sleep(400);
h = await until((x) => x.result !== '', "SOW's refusal held", 20, 50);
expectEq("SOW's refusal is unchanged", h.result, "You don't have that many.");
expectEq("Kesh's line still shows", h.panelLines.waiting, WAITING);
expectEq('no talk opened', (await scenes()).includes('talk') || h.talk != null, false);
await shot('02-sow-refused-as-before', 0);
await until((x) => x.panelBox?.footer === false, 'the refusal gone');

// 3. The seeds given (asked of Kesh through the API, as Talk asks): the line goes, the note and SOW stay.
const given = await page.evaluate(async () => {
  const res = await fetch('/api/kesh/seeds', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  return res.status;
});
expectEq('the seeds given', given, 200);
await scene('s.refresh()');
h = await until((x) => x.response.kesh.seedsDue === false && x.panelLines?.waiting === null, 'the line gone once the seeds are given');
expectEq('the note stays', h.panelLines.note, 'Not sown yet.');
expectEq('the buttons stay', h.panelLines.buttons, ['sow']);
rows = await drawn();
expectEq("Kesh's line is not drawn", rows.some((r) => r.text === WAITING), false);
expectEq('the panel is one row shorter', closed - h.panelBox.height, 11);
await shot('03-seeds-given-line-gone', 500);

await browser.close();
console.log(`done: ${OUT}`);
