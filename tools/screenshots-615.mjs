#!/usr/bin/env node
/**
 * #615 (docs/screenshots/615): #613's USE guard played once in a browser, on the holding, on an emulated phone
 * (Playwright `hasTouch`, 844 × 390 CSS at 3; the fingers of tools/lib/touch-fingers.mjs). A finger is held on USE
 * by the stone outcrop, a second finger taps the outcrop (its panel opens), the first finger lifts, and the panel
 * must stay open: before #613 that lift was a Use, which closes an open panel.
 *
 * First the control: USE pressed and lifted alone opens the panel, so the point the script holds is USE and its
 * lift does press Interact while the prompt shows.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   node tools/screenshots-615.mjs [outDir] [baseUrl]
 *   ACCOUNT=use12345 node tools/screenshots-615.mjs     # the account an earlier run made (tools/lib/account.mjs)
 *
 * Without an `outDir` the shots go to `test-results/screenshots-615` (git-ignored; tools/lib/shots-dir.mjs), never
 * to `docs/screenshots/615`: the shots there are the task's record. `02-…` is taken before the script checks the
 * panel, so a run on code without the guard still leaves its picture and then fails.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { accountFor, KINDLED, openAccount } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { activeScenes, labelAt } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';
import { controlAt, touchFingers } from './lib/touch-fingers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const STATION = 'stone-outcrop';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const expect = (what, ok, detail = '') => {
  if (!ok) throw new Error(`${what}${detail ? `: ${detail}` : ''}`);
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
const cdp = await context.newCDPSession(page);
const { down, up, tap } = touchFingers(page, cdp);

async function waitScene(key, tries = 150) {
  for (let i = 0; i < tries; i++) {
    if ((await activeScenes(page)).includes(key)) return;
    await sleep(100);
  }
  throw new Error(`scene ${key} never started (active: ${(await activeScenes(page)).join(', ')})`);
}
async function until(read, pred, what, tries = 200, every = 50) {
  let s;
  for (let i = 0; i < tries; i++) {
    s = await read();
    if (s !== undefined && s !== null && pred(s)) return s;
    await sleep(every);
  }
  throw new Error(`never: ${what} (${JSON.stringify(s)?.slice(0, 300)})`);
}
async function shot(name) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

/** The holding as the script reads it: the open panel, the prompt, whether USE shows, the fingers the layer holds. */
const holding = () =>
  page.evaluate(() => {
    const h = window.__iot.holding();
    const s = window.__iot.holdingScene();
    return h && { panel: h.panel, prompt: h.prompt, promptLabel: h.promptLabel, walking: h.walking, answered: h.response !== null, touch: h.touch.shown, use: s.touch.showing('use'), x: h.state.x, y: h.state.y };
  });
/** A point of the world (sim px) on the page, through the holding's projection. */
const simToPage = (sim) =>
  page.evaluate((sim) => {
    const s = window.__iot.holdingScene();
    const ui = s.toUi(sim.x, sim.y);
    const z = s.uiZoom();
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    return { x: r.left + (ui.x * z * r.width) / c.width, y: r.top + (ui.y * z * r.height) / c.height };
  }, sim);

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const TILE = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/rooms.json'), 'utf8')).tileSize;
const part = layout.stations.find((s) => s.id === STATION).parts[0];
const propAt = { x: (part.rect.col + part.rect.cols / 2) * TILE, y: (part.rect.row + part.rect.rows / 2) * TILE };
/** A point of the screen that is neither the panel, the HUD nor a control: a tap there closes an open panel. */
const OUTSIDE = { x: 420, y: 60 };

console.log('the holding:');
await page.goto(BASE);
await waitScene('account');
await openAccount(page, accountFor('use'), [KINDLED]);
await page.reload();
await waitScene('start');
await tap({ x: 20, y: 20 });
const toHolding = await labelAt(page, 'start', 'HOLDING');
expect('the start screen has HOLDING', toHolding);
await tap(toHolding);
await waitScene('holding');
await until(holding, (h) => h.answered && h.touch, 'the holding answered, the touch layer up');

// To the outcrop: a tap on it walks there and opens its panel (or opens it at once, in reach); a tap outside closes it.
await tap(await simToPage(propAt));
await until(holding, (h) => h.panel === STATION, "the outcrop's panel");
await tap(OUTSIDE);
let h = await until(holding, (x) => x.panel === null && !x.walking, 'the panel closed, standing by the outcrop');
expect('the prompt shows and USE with it', h.prompt && h.use, JSON.stringify(h));
const use = await controlAt(page, 'use', 'holding');

// The control: USE alone, pressed and lifted, opens the panel.
console.log('USE alone:');
await down(1, use);
await sleep(200);
expect('nothing opens on the press', (await holding()).panel === null);
await up(1);
await until(holding, (x) => x.panel === STATION, 'USE lifted with its prompt showing opens the panel');
console.log('  its lift opened the panel');
await tap(OUTSIDE);
await until(holding, (x) => x.panel === null && x.prompt && x.use, 'closed again, the prompt back');

// The case: a finger held on USE, a second finger's tap on the outcrop, the first finger's lift.
console.log('USE held, the outcrop tapped, USE lifted:');
await down(1, use);
await sleep(200);
expect('nothing opens on the press', (await holding()).panel === null);
await tap(await simToPage(propAt));
h = await until(holding, (x) => x.panel === STATION, "the second finger's tap opens the panel");
expect('USE no longer shows under the held finger', !h.use, JSON.stringify(h));
await sleep(300);
await shot('01-use-held-panel-open');
await up(1);
// Long enough for the lift to be played: a Use closes the panel on the next frame.
await sleep(600);
h = await holding();
await shot('02-use-lifted');
await browser.close();
expect('the panel stays open after the lift', h.panel === STATION, `panel ${JSON.stringify(h.panel)}`);
console.log('  the panel stayed open');
console.log('done');
