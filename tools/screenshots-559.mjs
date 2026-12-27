#!/usr/bin/env node
/**
 * #559 end to end (docs/screenshots/559): the controls screen's TURN PIECE row, played in a browser with the keys, a
 * pad of each family and touch (GAME DESIGN's ruling in game-design.md, Controls → "Turning a piece on the controls
 * screen"; ART's layout in docs/design/readability.md §6). A new account and Kindled, then from the start screen:
 *
 * 1. The keys: C opens the screen. TURN PIECE stands under INTERACT in the right group with the note "build mode",
 *    the R key under KEYS, L1 then R1 under PAD and the word TURN under TOUCH, each where ART put it; no TUNING row;
 *    fourteen rows, the last 2 px above the divider. Right steps through the three presets: the row's pad cell is
 *    the same on each.
 * 2. A pad (a DualSense's id, then an Xbox pad's): the PAD header lights, the D-pad steps the presets, and the cell
 *    is L1 R1, then LB RB, on all three.
 * 3. Touch: BACK leaves, a tap on the start screen's CONTROLS button comes back; the TOUCH header lights; the row
 *    is as it was.
 *
 * Every state is read off the scene's own objects (texts, glyph frames and their places in UI px) and the script
 * fails on the first that is not as described (`SOFT=1` goes on past a failed check). It also lists, for every row
 * and preset, a key, pad or touch cell that runs into the next column: for TURN PIECE that is a failure, for the
 * other rows a note (they are not this task's). Shots are whole-page at 960 x 540 (2 device px per UI px), the
 * first also at 480 x 270. A headless browser has no pad: the script puts a fake standard-mapping one on
 * `navigator.getGamepads` in the page, which is the one place the client reads a pad from (`connectedPad()`).
 *
 * The x numbers are the columns as #572 moved them (ART on #567: groups at 8 and 246, KEYS 78, PAD 136, TOUCH 194),
 * so the script still passes on the screen as it is; the pictures in docs/screenshots/559 are #559's record, with the
 * columns as that task built them, and are not remade. The columns' own check is tools/screenshots-572.mjs.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-559.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-559` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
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
 * The controls screen as drawn, in UI px: every text (its words, place and width), every glyph row (a container:
 * its place, its glyph frames and labels with their x in the row, its width) and every touch glyph.
 */
const drawn = () =>
  page.evaluate(() => {
    const scene = window.__iot.game.scene.getScene('controls');
    const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
    const texts = objects
      .filter((o) => o.type === 'BitmapText' && o.visible)
      .map((o) => ({ text: o.text, x: o.x, y: o.y, w: Math.round(o.width), tint: o.tintTopLeft }));
    const rows = objects
      .filter((o) => o.type === 'Container' && o.visible)
      .map((c) => {
        const items = c.list
          .filter((o) => o.type === 'Image' || o.type === 'BitmapText')
          .map((o) => ({ what: o.type === 'Image' ? o.frame.name : o.text, x: o.x, w: Math.round(o.type === 'Image' ? o.displayWidth : o.width) }));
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

// The columns as #572 moved them (ART on #567); as #559 built them: groups 20 and 250, offsets 88, 124 and 182.
const GROUP_X = [8, 246];
const KEYS_X = 78;
const PAD_X = 136;
const TOUCH_X = 194;
const ROW_Y = 64;
const PITCH = 26;
const TURN = { x: 246, y: 116 };

/** The row names of a group, top to bottom, read off the screen. */
const names = (d, gx) =>
  d.texts
    .filter((t) => t.x === gx && t.y >= ROW_Y && (t.y - ROW_Y - 2) % PITCH === 0)
    .sort((a, b) => a.y - b.y)
    .map((t) => t.text);

/**
 * Cells that run into the next column, for every row as drawn: the keys past the pad cell's start, the pad cell
 * past the touch entry's start (only where the row has a touch entry), a touch entry past the screen's 480.
 */
function overruns(d) {
  const out = [];
  for (const gx of GROUP_X) {
    for (let i = 0; i < 7; i++) {
      const y = ROW_Y + i * PITCH;
      const name = d.texts.find((t) => t.x === gx && t.y === y + 2)?.text ?? `row ${i}`;
      const keys = rowAt(d, gx + KEYS_X, y);
      const pad = rowAt(d, gx + PAD_X, y);
      const touchW =
        d.texts.find((t) => t.x === gx + TOUCH_X && t.y === y + 8)?.w ?? d.touchGlyphs.find((t) => t.x === gx + TOUCH_X && t.y === y + 4)?.w ?? 0;
      if (keys && pad && pad.w > 0 && keys.x + keys.w > pad.x) out.push(`${name}: keys end at ${keys.x + keys.w}, the pad cell starts at ${pad.x}`);
      if (pad && touchW > 0 && pad.x + pad.w > gx + TOUCH_X) out.push(`${name}: the pad cell ends at ${pad.x + pad.w}, touch starts at ${gx + TOUCH_X}`);
      if (gx + TOUCH_X + touchW > 480) out.push(`${name}: touch ends at ${gx + TOUCH_X + touchW}, off the screen`);
    }
  }
  return out;
}

/** The TURN PIECE row and the table round it, as ART rules them. `pad` is the two frames the family draws. */
function checkRow(d, what, pad) {
  expectEq(`${what}: TURN PIECE at (246, 118), 53 wide`, textOf(d, 'TURN PIECE'), [{ x: 246, y: 118, w: 53 }]);
  expectEq(`${what}: "build mode" at (246, 129), 36 wide`, textOf(d, 'build mode'), [{ x: 246, y: 129, w: 36 }]);
  expectEq(`${what}: the R key at (324, 116)`, cellOf(d, TURN.x + KEYS_X, TURN.y), 'key_r@0');
  expectEq(`${what}: ${pad.join(' then ')} at (382, 116) and x 410`, cellOf(d, TURN.x + PAD_X, TURN.y), `${pad[0]}@0 ${pad[1]}@28`);
  expectEq(`${what}: the word TURN at (440, 124), 24 wide`, textOf(d, 'TURN'), [{ x: 440, y: 124, w: 24 }]);
  expectEq(`${what}: the TOUCH headers at x 202 and 440`, textOf(d, 'TOUCH').map((t) => `${t.x},${t.y}`), ['202,52', '440,52']);
  expectEq(`${what}: no TUNING row`, textOf(d, 'TUNING').length, 0);
  expectEq(`${what}: the right group`, names(d, 246), ['ITEM 2', 'INTERACT', 'TURN PIECE', 'CHART PEEK', 'JOURNAL', 'INVENTORY', 'MENU']);
  expectEq(`${what}: the left group`, names(d, 8), ['LIGHT', 'HOOK-THRUST', 'DODGE', 'HAUL', 'THE CATCH', 'TURNING BLADE', 'ITEM 1']);
  const all = overruns(d);
  expectEq(`${what}: nothing of TURN PIECE's runs into the next column`, all.filter((l) => l.startsWith('TURN PIECE')), []);
  for (const line of all) console.log(`  note, not this task's: ${what}: ${line}`);
  return all;
}

const preset = async () => (await drawn()).texts.find((t) => t.x === 240 - 61 && t.y === 30)?.text;
const lit = async () => {
  const d = await drawn();
  const tint = (text) => d.texts.find((t) => t.text === text)?.tint;
  const muted = d.texts.find((t) => t.text === 'ACTION')?.tint;
  return ['KEYS', 'PAD', 'TOUCH'].filter((h) => tint(h) !== muted).join();
};

const username = `turn${Date.now() % 100000}`;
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
  for (const l of checkRow(d, 'keys, Triggers', ['ps_l1', 'ps_r1'])) notes.add(l);
  // The last row's glyphs end at y 244; the divider is at 246 and the footer row at 254.
  const menuKeys = rowAt(d, 246 + KEYS_X, ROW_Y + 6 * PITCH);
  expectEq('MENU, the last row, is at y 220 (its 24 px glyph ends at 244, the divider is at 246)', menuKeys?.y, 220);
  const footer = d.rows.find((r) => r.items.some((i) => i.what === 'back'));
  expectEq('the footer row at y 254', footer?.y, 254);
}
await shot('01-keys-triggers-turn-piece-under-interact');
await page.setViewportSize({ width: 480, height: 270 });
await sleep(400);
await frames(10);
checkRow(await drawn(), 'keys, Triggers, 480 x 270', ['ps_l1', 'ps_r1']);
await shot('02-keys-triggers-480x270');
await page.setViewportSize({ width: 960, height: 540 });
await sleep(400);
await frames(10);
for (const [i, name] of [[1, 'faces'], [2, 'left-stick-aim']]) {
  await page.keyboard.press('ArrowRight');
  await frames(6);
  expectEq('the preset after Right', await preset(), PRESET_NAMES[i]);
  for (const l of checkRow(await drawn(), `keys, ${PRESET_NAMES[i]}`, ['ps_l1', 'ps_r1'])) notes.add(l);
  await shot(`0${i + 2}-keys-${name}-same-pad-cell`);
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
  window.__pad559 = {
    id,
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
  };
  window.__getGamepads559 = navigator.getGamepads;
  navigator.getGamepads = () => [window.__pad559];
}, PAD_IDS.ps);
/** One press of a pad button: down for two frames, up for two. */
const padPress = async (button) => {
  await page.evaluate((b) => {
    window.__pad559.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad559.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};
const FAMILY_CELLS = { ps: ['ps_l1', 'ps_r1'], xb: ['xb_lb', 'xb_rb'] };
let n = 5;
for (const family of ['ps', 'xb']) {
  const label = family === 'ps' ? 'a DualSense' : 'an Xbox pad';
  console.log(`${label}:`);
  await page.evaluate((id) => {
    window.__pad559.id = id;
  }, PAD_IDS[family]);
  // Three presses of Right: every preset once, back on the first; the first press also makes the pad the device.
  for (const i of [1, 2, 0]) {
    await padPress(PAD.right);
    await frames(4);
    expectEq(`${label}: the preset after the D-pad's Right`, await preset(), PRESET_NAMES[i]);
    expectEq(`${label}: the lit header`, await lit(), 'PAD');
    for (const l of checkRow(await drawn(), `${label}, ${PRESET_NAMES[i]}`, FAMILY_CELLS[family])) notes.add(l);
    const slug = PRESET_NAMES[i].toLowerCase().replace(/ /g, '-');
    await shot(`${String(n).padStart(2, '0')}-${family === 'ps' ? 'dualsense' : 'xbox'}-${slug}-${family === 'ps' ? 'l1-r1' : 'lb-rb'}`);
    n += 1;
  }
}
await page.evaluate(() => {
  navigator.getGamepads = window.__getGamepads559;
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
for (const l of checkRow(await drawn(), 'touch, Triggers', ['ps_l1', 'ps_r1'])) notes.add(l);
expectEq('touch: the footer', (await drawn()).rows.some((r) => r.items.some((i) => i.what === 'tap  <  >  to switch')), true);
await shot(`${String(n).padStart(2, '0')}-touch-turn-under-touch`);

await browser.close();
console.log(`${checks} checks, ${failed} failed`);
if (notes.size) {
  console.log("cells of other rows that run into the next column (not this task's):");
  for (const l of notes) console.log(`  ${l}`);
}
if (failed) process.exit(1);
