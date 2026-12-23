#!/usr/bin/env node
/**
 * #522 end to end (docs/screenshots/522): nothing leaves the holding during a plot's seal scene or the sleep's sit
 * (GAME DESIGN's ruling, #521). A new account and Kindled (Ash, whose sheet has `sit` and `lie_down`, so the sit is
 * the long one) with the island named and Kesh's first word, through the API. Then, in the browser:
 *
 * 1. The seal. Use on the first plot, אדמה picked, CONFIRM: the seal scene (slowed through the tuning, as the F2
 *    panel would). While it plays: Esc, the inventory's key, a click on the gear, a click on the pack button, the
 *    pad's Options and the pad's Circle. After each the holding is still up, the seal still playing, the inventory
 *    not open. The seal plays out; Kesh's `afterFirstPlot` talk opens; nothing left the holding in between. Then the
 *    presses behave as before: Esc closes the talk box, the inventory's key opens the inventory and Esc comes back,
 *    Esc leaves for the start screen.
 * 2. The sit. The holding again, the Writ panel, SLEEP. While the Kindled sits and lies down: the same six presses.
 *    The holding stays, then the sleep screen follows and the log-out (`GET /api/me` answers 401).
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`); it fails on the first that is not
 * as described. Shots are whole-page screenshots at 1280 × 720.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-522.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-522` (git-ignored; tools/lib/shots-dir.mjs).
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
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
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
const sleeping = () => page.evaluate(() => window.__iot.sleeping());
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
    ? { prompt: last.promptLabel, panel: last.panel, plotPanel: last.plotPanel !== null, writPanel: last.writPanel !== null, sealing: last.sealing, sitting: last.sitting, talk: last.talk?.text }
    : { scenes: await scenes() };
  throw new Error(`never: ${what} (${JSON.stringify(seen)})`);
}

const expectEq = (what, got, want) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  console.log(`  ok: ${what}`);
};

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

const visibleObjects = `
  const scene = window.__iot.holdingScene();
  const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
`;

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

/** The gear's centre and the pack button's, on the page: read before the scene under test, so a click costs no round trip. */
const gearAndPack = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const g = window.__iot.holding().touch.controls.find((c) => c.id === 'gear');
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ x: r.left + ((x * cam.zoom + cam.x) * r.width) / c.width, y: r.top + ((y * cam.zoom + cam.y) * r.height) / c.height });
    const p = s.hud.packRect;
    return { gear: at(g.cx, g.cy), pack: at(p.x + p.w / 2, p.y + p.h / 2) };
  });

/** A fake standard-mapping pad with nothing pressed (as the smoke's). */
const addPad = () =>
  page.evaluate(() => {
    const pad = {
      id: '522 pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__pad522 = pad;
    navigator.getGamepads = () => [pad];
  });
/** One press of a pad button: down for two frames, up for two. */
async function padPress(button) {
  await page.evaluate((b) => {
    window.__pad522.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad522.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
}

/** Where the game is: which scenes are up, and the holding's two surfaces. */
const where = () =>
  page.evaluate(() => {
    const scene = window.__iot.game.scene;
    const h = window.__iot.holding();
    return {
      holding: scene.isActive('holding'),
      paused: scene.isPaused('holding'),
      inventory: scene.isActive('inventory'),
      start: scene.isActive('start'),
      sealing: h?.sealing ?? null,
      sitting: h?.sitting ?? false,
    };
  });

/**
 * The six presses the ruling covers, during `surface` ('sealing' or 'sitting'): after each, the holding is up and not
 * paused, the surface still playing, and neither the inventory nor the start screen is up. Returns how many landed
 * while the surface was still playing (all six, or the run fails).
 */
async function pressesDuring(surface, at) {
  const presses = [
    ['Esc', () => page.keyboard.press('Escape')],
    ["the inventory's key", () => page.keyboard.press('KeyI')],
    ['a click on the gear', () => page.mouse.click(at.gear.x, at.gear.y)],
    ['a click on the pack button', () => page.mouse.click(at.pack.x, at.pack.y)],
    ["the pad's Options", () => padPress(9)],
    ["the pad's Circle", () => padPress(1)],
  ];
  for (const [name, press] of presses) {
    await press();
    await frames(2);
    const w = await where();
    const playing = surface === 'sealing' ? w.sealing !== null : w.sitting;
    if (!w.holding || w.paused || w.inventory || w.start) throw new Error(`${name} during the ${surface}: ${JSON.stringify(w)}`);
    if (!playing) throw new Error(`${name}: the ${surface} was over before the press could be checked (${JSON.stringify(w)}); the script's timing, not the game's`);
    console.log(`  ok: ${name} did nothing`);
  }
}

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const kesh = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/kesh.json'), 'utf8'));
const words = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/words.json'), 'utf8')).words;
const adamah = words.find((w) => w.id === 'adamah');
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const postUse = centre(layout.stations.find((s) => s.id === 'writ-post').parts[0].interact);
const plot = layout.plots[0];
const plotUse = centre(plot.station.interact);

const username = `seal${Date.now() % 100000}`;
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
await addPad();
await frames(3);

// 1. The seal.
console.log('the seal:');
await useAt(plotUse, 'the plot');
await until((x) => x.plotPanel !== null, 'the plot sentence panel');
await clickText(`${adamah.say} · ${adamah.meaning}`);
await until((x) => x.plotPanel?.picked.ground === 'adamah', 'the Ground picked');
const at = await gearAndPack();
await setTuning({ plots: { sealRingMs: 2500, sealLetterMs: 600, sealSigilMs: 2500, sealGroundMs: 1500 } });
await clickButton('CONFIRM');
let h = await until((x) => x.sealing === plot.id, 'the seal scene', 100, 30);
expectEq('a first naming, the seeds due', h.response.kesh.seedsDue, true);
await pressesDuring('sealing', at);
await shot('01-seal-playing-after-the-presses');
await resetTuning();
// The seal plays out, and Kesh's talk follows it: nothing was kept from the presses (no leave, no inventory).
h = await until((x) => x.sealing === null && x.talk?.kind === 'line', "Kesh's talk after the seal", 200);
expectEq("Kesh's afterFirstPlot line", h.talk.text, kesh.afterFirstPlot[0].text);
let w = await where();
expectEq('still on the holding, nothing else up', `${w.holding},${w.paused},${w.inventory},${w.start}`, 'true,false,false,false');
await shot('02-kesh-after-the-seal');
// The presses after the scene, as before: Esc closes the talk box and stays.
await page.keyboard.press('Escape');
await until((x) => x.talk === null, 'Esc closed the talk box');
await frames(3);
w = await where();
expectEq('Esc that closed the talk box did not leave', w.holding && !w.start, true);
// The inventory's key opens the inventory; Esc comes back.
await page.keyboard.press('KeyI');
await waitScene('inventory');
expectEq('the inventory opens after the seal', (await where()).inventory, true);
await page.keyboard.press('Escape');
await until((x) => x.response !== null, 'back on the holding');
await sleep(300);
expectEq('back from the inventory', (await where()).holding, true);
// Esc with nothing open leaves.
await page.keyboard.press('Escape');
await waitScene('start');
expectEq('Esc with nothing open leaves for the start screen', (await where()).start, true);

// 2. The sit.
console.log('the sit:');
await sleep(800); // the start screen's guard (ui.startGuardMs)
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null, 'the holding answered again');
await useAt(postUse, 'the post');
await until((x) => x.writPanel !== null && x.writPanel.state !== '', 'the Writ panel');
const at2 = await gearAndPack();
await clickButton('SLEEP');
await until((x) => x.sitting && x.writPanel === null, 'the Kindled at the post', 50, 10);
await pressesDuring('sitting', at2);
h = await holding();
if (h?.sitting) {
  await shot('03-sitting-after-the-presses');
  console.log(`  (pose ${h.pose})`);
}
// The sleep screen follows, then the log-out.
let asleep = null;
for (let i = 0; i < 100 && !asleep; i++) {
  asleep = await sleeping();
  if (!asleep) await sleep(30);
}
if (!asleep) throw new Error(`the sleep screen never came (${(await scenes()).join()})`);
expectEq('the sleep screen follows the sit', asleep.line, 'You lie down by the Writ. Its hum is the last thing you hear.');
expectEq('the holding is gone', (await scenes()).includes('holding'), false);
await shot('04-sleep-screen');
await waitScene('account');
const me = await page.evaluate(async () => (await fetch('/api/me')).status);
expectEq('logged out', me, 401);
await shot('05-logged-out');

await browser.close();
console.log(`done: ${OUT}`);
