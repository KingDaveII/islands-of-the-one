#!/usr/bin/env node
/**
 * #572 end to end (docs/screenshots/572): ART's rulings on #567 as built (docs/design/readability.md §6 "The
 * columns", §3 "The tip takes the world view as drawn"), played in a browser.
 *
 * A. The controls screen's columns, with the keys, a pad of each family and touch, on all three presets: the groups
 *    at x 8 and 246, KEYS at offset 78, PAD at 136, TOUCH at 194, the headers with them, the divider from x 8 to 472.
 *    Every row's name and note, key cell, pad cell and touch entry is read off the drawn screen: each ends at least
 *    6 px before the next column (the left group's touch entries before the right group, the right group's 8 px
 *    inside the screen). HAUL's two keys end at x 138 and its pad cell starts at 144.
 * B. A binding with no glyph cell: every word in a key or pad cell is Silkscreen 8 (1×), at the row's y + 8,
 *    left-aligned in its column unless glyphs stand before it; glyphs are 24 px. On an Xbox pad the INVENTORY row's
 *    word, if the binding still has no cell there, spans x 382 to 429 and PACK starts at 440.
 * C. The plot's hover tip on the view as drawn, in a 1366 x 650 window (the UI at 2 device px per UI px, the world
 *    view starting at device px 203, 55, so its top edge is at 27.5 UI px and the HUD's rounded frame starts at 28):
 *    the mouse on the view's first row of device px, over a plot, shows the plot's tip; one row higher, in the
 *    margin, none. (A finger's tip spot goes through the same call; holdingView.test.ts holds it.)
 *
 * Every state is read off the scene's own objects and the script fails on the first that is not as described
 * (`SOFT=1` goes on past a failed check). Shots are whole-page: the controls screen at 960 x 540 (2 device px per UI
 * px), the first also at 480 x 270. A headless browser has no pad: the script puts a fake standard-mapping one on
 * `navigator.getGamepads` in the page, which is the one place the client reads a pad from (`connectedPad()`).
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-572.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-572` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOFT = process.env.SOFT === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, hasTouch: true });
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

let failed = 0;
let checks = 0;
const expectEq = (what, got, want) => {
  checks += 1;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    const line = `${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`;
    if (!SOFT) throw new Error(line);
    failed += 1;
    console.log(`  NOT ok: ${line}`);
    return;
  }
  console.log(`  ok: ${what}`);
};

/**
 * The controls screen as drawn, in UI px: every text (its words, place, width and font size), every glyph row (a
 * container: its place, its glyph frames and words with their x, y and width in the row, its width), every touch
 * glyph, and the divider's line as the scene would draw it.
 */
const drawn = () =>
  page.evaluate(() => {
    const scene = window.__iot.game.scene.getScene('controls');
    const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
    const texts = objects
      .filter((o) => o.type === 'BitmapText' && o.visible)
      .map((o) => ({ text: o.text, x: o.x, y: o.y, w: Math.round(o.width), size: o.fontSize, tint: o.tintTopLeft }));
    const rows = objects
      .filter((o) => o.type === 'Container' && o.visible)
      .map((c) => {
        const items = c.list
          .filter((o) => o.type === 'Image' || o.type === 'BitmapText')
          .map((o) =>
            o.type === 'Image'
              ? { glyph: true, what: o.frame.name, x: o.x, y: o.y, w: Math.round(o.displayWidth), h: Math.round(o.displayHeight) }
              : { glyph: false, what: o.text, x: o.x, y: o.y, w: Math.round(o.width), size: o.fontSize, font: o.font, tint: o.tintTopLeft },
          );
        const w = items.reduce((m, i) => Math.max(m, i.x + i.w), 0);
        return { x: c.x, y: c.y, w, items };
      });
    const touchGlyphs = objects
      .filter((o) => o.type === 'Image' && o.visible)
      .map((o) => ({ frame: o.frame.name, x: o.x, y: o.y, w: Math.round(o.displayWidth) }));
    return { texts, rows, touchGlyphs };
  });

const textOf = (d, text) => d.texts.filter((t) => t.text === text).map((t) => ({ x: t.x, y: t.y, w: t.w }));
const rowAt = (d, x, y) => d.rows.find((r) => r.x === x && r.y === y);
const cellOf = (d, x, y) => (rowAt(d, x, y)?.items ?? []).map((i) => `${i.what}@${i.x}`).join(' ');

// ART's columns (#567; readability.md §6).
const GROUP_X = [8, 246];
const KEYS_X = 78;
const PAD_X = 136;
const TOUCH_X = 194;
const ROW_Y = 64;
const PITCH = 26;
const GAP = 6;
const LEFT = ['LIGHT', 'HOOK-THRUST', 'DODGE', 'HAUL', 'THE CATCH', 'TURNING BLADE', 'ITEM 1'];
const RIGHT = ['ITEM 2', 'INTERACT', 'TURN PIECE', 'CHART PEEK', 'JOURNAL', 'INVENTORY', 'MENU'];

/** The row names of a group, top to bottom, read off the screen. */
const names = (d, gx) =>
  d.texts
    .filter((t) => t.x === gx && t.y >= ROW_Y && (t.y - ROW_Y - 2) % PITCH === 0)
    .sort((a, b) => a.y - b.y)
    .map((t) => t.text);

/** Every row as drawn: its name, where its name and note end, and its key cell, pad cell and touch entry (x and end). */
function table(d) {
  const out = [];
  for (const gx of GROUP_X) {
    for (let i = 0; i < 7; i++) {
      const y = ROW_Y + i * PITCH;
      const name = d.texts.find((t) => t.x === gx && t.y === y + 2);
      const note = d.texts.find((t) => t.x === gx && t.y === y + 13);
      const keys = rowAt(d, gx + KEYS_X, y);
      const pad = rowAt(d, gx + PAD_X, y);
      const touchW =
        d.texts.find((t) => t.x === gx + TOUCH_X && t.y === y + 8)?.w ?? d.touchGlyphs.find((t) => t.x === gx + TOUCH_X && t.y === y + 4)?.w ?? 0;
      out.push({
        gx,
        y,
        name: name?.text ?? `row ${i}`,
        nameEnd: gx + Math.max(name?.w ?? 0, note?.w ?? 0),
        keys,
        pad,
        keysEnd: keys ? keys.x + keys.w : null,
        padEnd: pad ? pad.x + pad.w : null,
        touchEnd: gx + TOUCH_X + touchW,
        touchW,
      });
    }
  }
  return out;
}

/** What breaks the columns' rule (A) on the screen as drawn: one line each. */
function overruns(d) {
  const out = [];
  for (const r of table(d)) {
    if (r.nameEnd > r.gx + KEYS_X - GAP) out.push(`${r.name}: the name or note ends at ${r.nameEnd}, KEYS starts at ${r.gx + KEYS_X}`);
    if (!r.keys) out.push(`${r.name}: no key cell at x ${r.gx + KEYS_X}`);
    else if (r.keysEnd > r.gx + PAD_X - GAP) out.push(`${r.name}: the keys end at ${r.keysEnd}, PAD starts at ${r.gx + PAD_X}`);
    if (!r.pad) out.push(`${r.name}: no pad cell at x ${r.gx + PAD_X}`);
    else if (r.padEnd > r.gx + TOUCH_X - GAP) out.push(`${r.name}: the pad cell ends at ${r.padEnd}, TOUCH starts at ${r.gx + TOUCH_X}`);
    const limit = r.gx === GROUP_X[0] ? GROUP_X[1] - GAP : 480 - 8;
    if (r.touchEnd > limit) out.push(`${r.name}: the touch entry ends at ${r.touchEnd}, past ${limit}`);
  }
  return out;
}

/** What breaks the rule for a binding with no glyph cell (B), and the words found: `{ bad, words }`. */
function fallbacks(d) {
  const bad = [];
  const words = [];
  const ink = d.texts.find((t) => t.text === 'LIGHT')?.tint;
  for (const r of table(d)) {
    for (const [col, row] of [['keys', r.keys], ['pad', r.pad]]) {
      for (const [n, item] of (row?.items ?? []).entries()) {
        if (item.glyph) {
          if (item.w !== 24 || item.h !== 24 || item.y !== 0) bad.push(`${r.name} ${col}: the glyph ${item.what} is ${item.w} x ${item.h} at y ${item.y}, expected 24 x 24 at 0`);
          continue;
        }
        words.push(`${r.name} ${col}: ${item.what}, x ${row.x + item.x} to ${row.x + item.x + item.w}`);
        if (item.size !== 8) bad.push(`${r.name} ${col}: the word ${item.what} is drawn at size ${item.size}, expected 8`);
        if (item.y !== 8) bad.push(`${r.name} ${col}: the word ${item.what} is at the row's y + ${item.y}, expected + 8`);
        if (n === 0 && item.x !== 0) bad.push(`${r.name} ${col}: the word ${item.what} starts ${item.x} px into its column`);
        if (item.tint !== ink) bad.push(`${r.name} ${col}: the word ${item.what} is not in the UI ink`);
      }
    }
  }
  return { bad, words };
}

/** The table as ART rules it (A and B), on the screen as drawn. Returns the words found in key and pad cells. */
function checkTable(d, what) {
  expectEq(`${what}: the left group's names at x 8`, names(d, 8), LEFT);
  expectEq(`${what}: the right group's names at x 246`, names(d, 246), RIGHT);
  for (const [header, off] of [['ACTION', 0], ['KEYS', KEYS_X], ['PAD', PAD_X], ['TOUCH', TOUCH_X]])
    expectEq(`${what}: the ${header} headers at x ${GROUP_X[0] + off} and ${GROUP_X[1] + off}`, textOf(d, header).map((t) => `${t.x},${t.y}`), GROUP_X.map((gx) => `${gx + off},52`));
  const haul = table(d).find((r) => r.name === 'HAUL');
  expectEq(`${what}: HAUL's two keys end at x 138 and its pad cell starts at 144`, [haul?.keys?.items.length, haul?.keysEnd, haul?.pad?.x], [2, 138, 144]);
  expectEq(`${what}: every name, key cell and pad cell ends 6 px before the next column, every touch entry inside its bound`, overruns(d), []);
  const { bad, words } = fallbacks(d);
  expectEq(`${what}: glyphs at 2x; every word in a key or pad cell at 1x, on the row's y + 8, in the UI ink`, bad, []);
  return words;
}

const preset = async () => (await drawn()).texts.find((t) => t.x === 240 - 61 && t.y === 30)?.text;
const lit = async () => {
  const d = await drawn();
  const tint = (text) => d.texts.find((t) => t.text === text)?.tint;
  const muted = d.texts.find((t) => t.text === 'ACTION')?.tint;
  return ['KEYS', 'PAD', 'TOUCH'].filter((h) => tint(h) !== muted).join();
};

const username = `cols${Date.now() % 100000}`;
await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(async (username) => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const reg = await post('/api/register', { username, password: 'correct horse battery' });
  const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
  return [reg.status, k.status];
}, username);
if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
await page.reload();
await waitScene('start');
await sleep(800);

const notes = new Set();
const PRESET_NAMES = ['TRIGGERS', 'FACES', 'LEFT-STICK AIM'];

// 1. The keys.
console.log('the keys:');
await page.mouse.move(400, 300);
await page.mouse.move(420, 310);
await page.keyboard.press('KeyC');
await waitScene('controls');
await frames(10);
expectEq('the preset on arrival', await preset(), PRESET_NAMES[0]);
expectEq('the lit header', await lit(), 'KEYS');
{
  const d = await drawn();
  for (const l of checkTable(d, 'keys, Triggers')) notes.add(`keys: ${l}`);
  // The last row's glyphs end at y 244; the divider is at 246 and the footer row at 254.
  const menuKeys = rowAt(d, 246 + KEYS_X, ROW_Y + 6 * PITCH);
  expectEq('MENU, the last row, is at y 220 (its 24 px glyph ends at 244, the divider is at 246)', menuKeys?.y, 220);
  const footer = d.rows.find((r) => r.items.some((i) => i.what === 'back'));
  expectEq('the footer row at y 254', footer?.y, 254);
}
await shot('01-keys-triggers-columns');
await page.setViewportSize({ width: 480, height: 270 });
await sleep(400);
await frames(10);
checkTable(await drawn(), 'keys, Triggers, 480 x 270');
await shot('02-keys-triggers-480x270');
await page.setViewportSize({ width: 960, height: 540 });
await sleep(400);
await frames(10);
for (const [i, name] of [[1, 'faces'], [2, 'left-stick-aim']]) {
  await page.keyboard.press('ArrowRight');
  await frames(6);
  expectEq('the preset after Right', await preset(), PRESET_NAMES[i]);
  for (const l of checkTable(await drawn(), `keys, ${PRESET_NAMES[i]}`)) notes.add(`keys: ${l}`);
  await shot(`0${i + 2}-keys-${name}`);
}
await page.keyboard.press('ArrowRight');
await frames(6);
expectEq('Right again wraps to the first preset', await preset(), PRESET_NAMES[0]);

// 2. A pad of each family. A headless browser has none: a fake standard-mapping pad on navigator.getGamepads.
const PAD_IDS = {
  ps: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
  xb: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)',
};
const PAD = { right: 15 };
const realPads = await page.evaluate(() => navigator.getGamepads().filter((g) => g !== null).length);
expectEq('the browser has no pad of its own', realPads, 0);
await page.evaluate((id) => {
  window.__pad572 = {
    id,
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
  };
  window.__getGamepads572 = navigator.getGamepads;
  navigator.getGamepads = () => [window.__pad572];
}, PAD_IDS.ps);
/** One press of a pad button: down for two frames, up for two. */
const padPress = async (button) => {
  await page.evaluate((b) => {
    window.__pad572.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad572.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};
const FAMILY_CELLS = { ps: ['ps_l1', 'ps_r1'], xb: ['xb_lb', 'xb_rb'] };
let n = 5;
let sawPadWord = false;
for (const family of ['ps', 'xb']) {
  const label = family === 'ps' ? 'a DualSense' : 'an Xbox pad';
  console.log(`${label}:`);
  await page.evaluate((id) => {
    window.__pad572.id = id;
  }, PAD_IDS[family]);
  // Three presses of Right: every preset once, back on the first; the first press also makes the pad the device.
  for (const i of [1, 2, 0]) {
    await padPress(PAD.right);
    await frames(4);
    expectEq(`${label}: the preset after the D-pad's Right`, await preset(), PRESET_NAMES[i]);
    expectEq(`${label}: the lit header`, await lit(), 'PAD');
    const d = await drawn();
    const words = checkTable(d, `${label}, ${PRESET_NAMES[i]}`);
    for (const l of words) notes.add(`${label}: ${l}`);
    expectEq(`${label}: TURN PIECE's pad cell`, cellOf(d, 246 + PAD_X, 116), `${FAMILY_CELLS[family][0]}@0 ${FAMILY_CELLS[family][1]}@28`);
    // ART's example, while an Xbox pad's inventory is still a binding with no cell: TOUCHPAD, 47 wide, 11 px short of PACK.
    const inv = words.find((l) => l.startsWith('INVENTORY pad: '));
    if (inv) {
      expectEq(`${label}: INVENTORY's pad cell is one word, from x 382 to 429`, inv.toUpperCase(), 'INVENTORY PAD: TOUCHPAD, X 382 TO 429');
      expectEq(`${label}: PACK starts at (440, 202)`, textOf(d, 'PACK'), [{ x: 440, y: 202, w: 24 }]);
      sawPadWord = true;
    }
    const slug = PRESET_NAMES[i].toLowerCase().replace(/ /g, '-');
    await shot(`${String(n).padStart(2, '0')}-${family === 'ps' ? 'dualsense' : 'xbox'}-${slug}`);
    n += 1;
  }
}
await page.evaluate(() => {
  navigator.getGamepads = window.__getGamepads572;
});
await frames(4);

// 3. Touch. The screen is reached with a finger: BACK, then the start screen's CONTROLS button.
console.log('touch:');
/** The page point at the centre of a visible button, by its label, in a scene. */
const buttonAt = (key, text) =>
  page.evaluate(
    ({ key, text }) => {
      const scene = window.__iot.game.scene.getScene(key);
      const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
      const c = objects.filter((o) => o.type === 'Container' && o.visible).find((c) => c.list.some((child) => child.text === text));
      if (!c) return null;
      const b = c.getBounds();
      const cam = scene.cameras.cameras[scene.cameras.cameras.length - 1];
      const canvas = scene.game.canvas;
      const r = canvas.getBoundingClientRect();
      return { x: r.left + ((b.centerX * cam.zoom + cam.x) * r.width) / canvas.width, y: r.top + ((b.centerY * cam.zoom + cam.y) * r.height) / canvas.height };
    },
    { key, text },
  );
// A tap on nothing (the title's row) makes touch the device, which shows BACK.
await page.touchscreen.tap(700, 24);
await frames(6);
expectEq('touch: the lit header', await lit(), 'TOUCH');
const back = await buttonAt('controls', 'BACK');
expectEq('touch: BACK is up', back !== null, true);
await page.touchscreen.tap(back.x, back.y);
await waitScene('start');
await sleep(800);
const controlsButton = await buttonAt('start', 'CONTROLS');
expectEq("touch: the start screen's CONTROLS button", controlsButton !== null, true);
await page.touchscreen.tap(controlsButton.x, controlsButton.y);
await waitScene('controls');
await frames(10);
expectEq('touch: the lit header after coming back', await lit(), 'TOUCH');
for (const l of checkTable(await drawn(), 'touch, Triggers')) notes.add(`touch: ${l}`);
expectEq('touch: the footer', (await drawn()).rows.some((r) => r.items.some((i) => i.what === 'tap  <  >  to switch')), true);
await shot(`${String(n).padStart(2, '0')}-touch`);
n += 1;

console.log(sawPadWord ? 'a pad binding with no glyph cell was on the screen: checked at 1x' : 'no pad binding without a glyph cell is on the screen today: the 1x rule is held by controlsScreen.test.ts alone');
if (notes.size) {
  console.log('words in key and pad cells (bindings with no glyph cell):');
  for (const l of notes) console.log(`  ${l}`);
}

// C. The plot's hover tip on the view as drawn.
console.log("the plot's hover tip, 1366 x 650:");
await page.evaluate(() => {
  navigator.getGamepads = () => [];
});
await page.setViewportSize({ width: 1366, height: 650 });
const named = await page.evaluate(async () => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const name = await post('/api/writ/name', { name: 'Black Rock' });
  const word = await post('/api/kesh/word', {});
  return [name.status, word.status];
});
if (named.join() !== '200,200') throw new Error(`naming the island failed: ${named.join()}`);
await page.reload();
await waitScene('start');
await sleep(800);
await page.mouse.move(640, 400);
await page.mouse.move(650, 410);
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
const view = await page.evaluate(() => {
  const s = window.__iot.holdingScene();
  const cam = s.cameras.main;
  const ui = s.cameras.cameras[s.cameras.cameras.length - 1];
  return { x: cam.x, y: cam.y, w: cam.width, h: cam.height, zU: ui.zoom, canvas: [s.game.canvas.width, s.game.canvas.height] };
});
console.log(`  the world view: ${view.w} x ${view.h} at ${view.x},${view.y} device px, the UI at ${view.zU}`);
expectEq('the world view starts at device px 203, 55 with the UI at 2: its top edge is at 27.5 UI px', [view.x, view.y, view.zU, ...view.canvas], [203, 55, 2, 1366, 650]);
// South of the north-east plot (as tools/screenshots-548.mjs), so its ground crosses the view's top edge.
const plot2 = layout.plots[1];
const south = { x: (plot2.rect.col + 5 + 0.5) * 16, y: (plot2.rect.row + 12 + 0.5) * 16 };
await page.evaluate(({ x, y }) => {
  const s = window.__iot.holdingScene().session;
  s.inputSource = (state) => {
    const dx = x - state.x / 256;
    const dy = y - state.y / 256;
    if (Math.hypot(dx, dy) < 3) return 0;
    const dir = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 256) & 255;
    return ((dir & 0xff) << 12) | (7 << 20);
  };
}, south);
for (let i = 0; i < 300; i++) {
  const h = await holding();
  if (Math.hypot(h.state.x - south.x, h.state.y - south.y) < 4) break;
  await sleep(50);
}
await page.evaluate(() => {
  window.__iot.holdingScene().session.inputSource = null;
});
await sleep(300);
await frames(20);
/** The id of the plot whose ground the world camera puts under a page point, or null. */
const plotUnder = async (p) => {
  const t = await page.evaluate(
    ({ p, tile }) => {
      const w = window.__iot.holdingScene().cameras.main.getWorldPoint(p.x, p.y);
      return { col: w.x / tile, row: w.y / tile };
    },
    { p, tile: TILE_WORLD_PX },
  );
  const q = layout.plots.find((q) => t.col >= q.rect.col && t.col < q.rect.col + q.rect.cols && t.row >= q.rect.row && t.row < q.rect.row + q.rect.rows);
  return q?.id ?? null;
};
const moveMouse = async (p) => {
  await page.mouse.move(p.x - 1, p.y);
  await page.mouse.move(p.x, p.y);
  await frames(3);
};
// The middle of the plot's fourth column, on the page.
const px = await page.evaluate(
  ({ x }) => {
    const cam = window.__iot.holdingScene().cameras.main;
    return Math.round(cam.x + (x - cam.scrollX) * cam.zoom);
  },
  { x: (plot2.rect.col + 3.5) * TILE_WORLD_PX },
);
const edge = { x: px, y: view.y };
const above = { x: px, y: view.y - 1 };
const inside = { x: px, y: view.y + 40 };
expectEq("the world camera puts the plot's ground under all three points", [await plotUnder(inside), await plotUnder(edge), await plotUnder(above)], [plot2.id, plot2.id, plot2.id]);
await moveMouse(inside);
let h = await holding();
expectEq('the mouse on the plot, well inside the view: its tip', h.plotTip, true);
const line = h.plotTipAt?.text;
await moveMouse(above);
h = await holding();
expectEq("the mouse one device px above the view (UI y 27): the margin, no tip", h.plotTip, false);
await moveMouse(edge);
h = await holding();
expectEq("the mouse on the view's first row of device px (UI y 27.5, above the rounded frame's 28): the plot's tip", h.plotTip, true);
expectEq('the same line', h.plotTipAt?.text, line);
await shot(`${String(n).padStart(2, '0')}-tip-mouse-on-the-views-first-row`);

await browser.close();
console.log(`${checks} checks, ${failed} failed`);
if (failed) process.exit(1);
