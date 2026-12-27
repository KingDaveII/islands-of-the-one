#!/usr/bin/env node
/**
 * #575 end to end (docs/screenshots/575): the pad's inventory is the Touchpad or Select (button 8: View on an Xbox
 * pad, Create on a DualSense) on every preset, and a hint draws its family's button (GAME DESIGN's ruling on #573;
 * docs/design/controls.md §2), played in a browser.
 *
 * A. The controls screen with a pad of each family, on all three presets: INVENTORY's pad cell is one 24 px glyph at
 *    x 382, the Touchpad's on a DualSense and View's on an Xbox pad, and no text on the screen says TOUCHPAD.
 * B. An Xbox pad (17 buttons: it has no Touchpad) on the start screen: the second hint line draws X and View before
 *    "inventory"; button 8 opens the inventory; its footer draws B and View before "back"; button 8 closes it, and
 *    that press does not open it again.
 * C. The same pad on the holding: button 8 opens the inventory over it (the holding paused), button 8 closes it, and
 *    that press does not open it again.
 * D. A DualSense (18 buttons) on the holding: the Touchpad (17) opens it and the footer draws Circle and the Touchpad;
 *    Create (8) closes it, and opens it again on the next press. Nothing is drawn for Create.
 *
 * Every state is read off the scenes' own objects and the script fails on the first that is not as described. Shots
 * are whole-page at 960 x 540 (2 device px per UI px). A headless browser has no pad: the script puts a fake
 * standard-mapping one on `navigator.getGamepads` in the page, which is the one place the client reads a pad from
 * (`connectedPad()`). So this shows what the client does with button 8 and button 17; what a real pad reports as
 * button 8 is the browser's standard mapping and is not checked here.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-575.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-575` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';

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

/**
 * A scene as drawn: every visible text, and every visible glyph row (a container) as its place and its items in
 * order, a glyph by its frame name and a word by its text, each with its x in the row and its drawn width.
 */
const drawn = (key) =>
  page.evaluate((key) => {
    const scene = window.__iot.game.scene.getScene(key);
    const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
    const texts = objects.filter((o) => o.type === 'BitmapText' && o.visible).map((o) => o.text);
    const rows = objects
      .filter((o) => o.type === 'Container' && o.visible)
      .map((c) => ({
        x: c.x,
        y: c.y,
        items: c.list
          .filter((o) => (o.type === 'Image' || o.type === 'BitmapText') && o.visible)
          .map((o) => (o.type === 'Image' ? { what: o.frame.name, glyph: true, x: o.x, w: Math.round(o.displayWidth) } : { what: o.text, glyph: false, x: o.x, w: Math.round(o.width) })),
      }));
    return { texts, rows };
  }, key);

/** Every word a scene shows, in texts and in rows, in capitals. */
const words = (d) => [...d.texts, ...d.rows.flatMap((r) => r.items.filter((i) => !i.glyph).map((i) => i.what))].map((t) => String(t).toUpperCase());
const saysTouchpad = (d) => words(d).some((t) => t.includes('TOUCHPAD'));
/** The glyphs that stand directly before the word `word` in the row that holds it, left to right. */
const glyphsBefore = (d, word) => {
  const row = d.rows.find((r) => r.items.some((i) => !i.glyph && i.what === word));
  if (!row) return null;
  const at = row.items.findIndex((i) => !i.glyph && i.what === word);
  const out = [];
  for (let i = at - 1; i >= 0 && row.items[i].glyph; i--) out.unshift(row.items[i].what);
  return out;
};

/** Which scenes are up. */
const where = () =>
  page.evaluate(() => {
    const scene = window.__iot.game.scene;
    return `${scene.isActive('start') ? 'start ' : ''}${scene.isActive('holding') ? 'holding ' : ''}${scene.isPaused('holding') ? 'holding(paused) ' : ''}${scene.isActive('inventory') ? 'inventory' : ''}`.trim();
  });

const username = `view${Date.now() % 100000}`;
await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(async (username) => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const reg = await post('/api/register', { username, password: 'correct horse battery' });
  const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
  const name = await post('/api/writ/name', { name: 'Black Rock' });
  const word = await post('/api/kesh/word', {});
  return [reg.status, k.status, name.status, word.status];
}, username);
if (setup.join() !== '201,201,200,200') throw new Error(`setup failed: ${setup.join()}`);
await page.reload();
await waitScene('start');
await sleep(800);

// A headless browser has no pad: a fake standard-mapping one on navigator.getGamepads.
const PADS = {
  ps: { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', buttons: 18 },
  // An Xbox pad reports the standard mapping's 17 buttons: there is no button 17.
  xb: { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)', buttons: 17 },
};
const BUTTON = { cross: 0, circle: 1, view: 8, right: 15, touchpad: 17 };
const realPads = await page.evaluate(() => navigator.getGamepads().filter((g) => g !== null).length);
expectEq('the browser has no pad of its own', realPads, 0);
const setPad = (family) =>
  page.evaluate(({ id, buttons }) => {
    window.__pad575 = {
      id,
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: buttons }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    navigator.getGamepads = () => [window.__pad575];
  }, PADS[family]);
/** One press of a pad button: down for two frames, up for two. */
const padPress = async (button) => {
  const has = await page.evaluate((b) => {
    if (b >= window.__pad575.buttons.length) return false;
    window.__pad575.buttons[b] = { pressed: true, touched: true, value: 1 };
    return true;
  }, button);
  if (!has) throw new Error(`the pad has no button ${button}`);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad575.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};

// A. The controls screen, a pad of each family.
const PRESET_NAMES = ['TRIGGERS', 'FACES', 'LEFT-STICK AIM'];
const INVENTORY_PAD = { x: 246 + 136, y: 64 + 5 * 26 };
const CELL = { ps: 'ps_touchpad', xb: 'xb_view' };
await page.mouse.move(400, 300);
await page.mouse.move(420, 310);
await page.keyboard.press('KeyC');
await waitScene('controls');
await frames(10);
let n = 1;
for (const family of ['ps', 'xb']) {
  const label = family === 'ps' ? 'a DualSense' : 'an Xbox pad';
  console.log(`the controls screen, ${label}:`);
  await setPad(family);
  await frames(2);
  // Three presses of Right: every preset once, back on the first; the first press also makes the pad the device.
  for (const i of [1, 2, 0]) {
    await padPress(BUTTON.right);
    await frames(4);
    const d = await drawn('controls');
    expectEq(`${label}: the preset after the D-pad's Right`, d.texts.includes(PRESET_NAMES[i]), true);
    const cell = d.rows.find((r) => r.x === INVENTORY_PAD.x && r.y === INVENTORY_PAD.y);
    expectEq(`${label}, ${PRESET_NAMES[i]}: INVENTORY's pad cell is one 24 px glyph at x 382`, cell?.items, [{ what: CELL[family], glyph: true, x: 0, w: 24 }]);
    expectEq(`${label}, ${PRESET_NAMES[i]}: nothing on the screen says TOUCHPAD`, saysTouchpad(d), false);
    expectEq(`${label}, ${PRESET_NAMES[i]}: PACK is on the screen`, d.texts.includes('PACK'), true);
  }
  await shot(`0${n}-controls-${family === 'ps' ? 'dualsense-touchpad' : 'xbox-view'}`);
  n += 1;
}

// B. The Xbox pad on the start screen.
console.log('the start screen, an Xbox pad:');
await padPress(BUTTON.circle);
await waitScene('start');
await sleep(800);
await frames(6);
let d = await drawn('start');
expectEq('the hint line: X and View before "inventory"', glyphsBefore(d, 'inventory  ·'), ['xb_x', 'xb_view']);
expectEq('nothing on the start screen says TOUCHPAD', saysTouchpad(d), false);
await shot('03-start-xbox-hint-x-and-view');
await padPress(BUTTON.view);
await waitScene('inventory');
await sleep(500);
await frames(6);
expectEq('View (button 8) opened the inventory from the start screen', await where(), 'inventory');
d = await drawn('inventory');
expectEq("the inventory's footer: B and View before \"back\"", glyphsBefore(d, 'back'), ['xb_b', 'xb_view']);
expectEq('nothing on the inventory screen says TOUCHPAD', saysTouchpad(d), false);
await shot('04-start-xbox-view-opened-the-inventory');
await padPress(BUTTON.view);
await waitScene('start');
await sleep(600);
await frames(6);
expectEq('View closed it, and that press did not open it again', await where(), 'start');
await shot('05-start-xbox-view-closed-it');

// C. The Xbox pad on the holding.
console.log('the holding, an Xbox pad:');
await padPress(BUTTON.cross);
await waitScene('holding');
const holding = () => page.evaluate(() => window.__iot.holding());
const answered = async () => {
  for (let i = 0; ; i++) {
    const h = await holding();
    if (h && h.response !== null && h.lettersLoaded) return;
    if (i > 100) throw new Error('the holding never answered');
    await sleep(100);
  }
};
await answered();
await frames(6);
expectEq('on the holding, nothing open', await where(), 'holding');
await shot('06-holding-xbox-before');
await padPress(BUTTON.view);
await waitScene('inventory');
await sleep(500);
await frames(6);
expectEq('View (button 8) opened the inventory over the holding', await where(), 'holding(paused) inventory');
d = await drawn('inventory');
expectEq("the inventory's footer: B and View before \"back\"", glyphsBefore(d, 'back'), ['xb_b', 'xb_view']);
expectEq('nothing on the inventory screen says TOUCHPAD', saysTouchpad(d), false);
await shot('07-holding-xbox-view-opened-the-inventory');
await padPress(BUTTON.view);
await sleep(600);
await frames(6);
expectEq('View closed it, and that press did not open it again', await where(), 'holding');
await shot('08-holding-xbox-view-closed-it');

// D. A DualSense on the holding: the Touchpad and Create both work; the Touchpad is the one drawn.
console.log('the holding, a DualSense:');
await setPad('ps');
await frames(4);
await padPress(BUTTON.touchpad);
await waitScene('inventory');
await sleep(500);
await frames(6);
expectEq('the Touchpad (button 17) opened the inventory over the holding', await where(), 'holding(paused) inventory');
d = await drawn('inventory');
expectEq("the inventory's footer: Circle and the Touchpad before \"back\", nothing for Create", glyphsBefore(d, 'back'), ['ps_circle', 'ps_touchpad']);
await shot('09-holding-dualsense-footer-touchpad');
await padPress(BUTTON.view);
await sleep(600);
await frames(6);
expectEq('button 8 (Create on a DualSense) closed it', await where(), 'holding');
await padPress(BUTTON.view);
await waitScene('inventory');
await sleep(400);
expectEq('button 8 opened it again on the next press', await where(), 'holding(paused) inventory');
await padPress(BUTTON.touchpad);
await sleep(600);
await frames(6);
expectEq('the Touchpad closed it', await where(), 'holding');

await browser.close();
console.log(`${checks} checks, all passing`);
