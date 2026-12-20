#!/usr/bin/env node
/**
 * #350 (docs/screenshots/350): the start screen's ENCOUNTER row with the pad as the device, for ART to confirm the
 * D-pad glyphs flanking NEXT (the left one on its left, the right one on its right, 6 px each side). A new account
 * and Kindled land on the start screen (the dev server's encounter picker is on). On the keyboard the row has no
 * glyph (`keyboard.png`, a crop of the row). Then a fake standard-mapping DualSense steps the row with the D-pad's
 * right through every encounter in the data and round to the first: for each name the script reads the row as drawn
 * (`encounterRow` on the start scene) and fails loudly unless it reads left glyph, NEXT, right glyph, each glyph 6 px
 * from NEXT and the left one clear of the name. Shots: the whole page with the pad as the device (`pad.png`), and a
 * crop of the row for each encounter name (`pad-<name>.png`). The page is 960 x 540 at 2 device px per CSS px, so one
 * UI px is 4 device px in every shot.
 *
 * Needs the dev stack (`pnpm dev`; PGlite will do).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-350.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-350` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/350`: the shots there are the task's record, and a plain rerun must not overwrite them (#503). To
 * replace the record on purpose, name that folder.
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
const UI_W = 480;
const GAP = 6;

const names = Object.keys(JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/tuning.json'), 'utf8')).run.encounters);

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const frames = (n = 2) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
const start = () => page.evaluate(() => {
  const s = window.__iot.game.scene.getScene('start');
  return { device: window.__iot.device(), encounter: s.encounter, row: s.encounterRow };
});

/** A crop of the ENCOUNTER row: the whole width of the screen, the row with 6 UI px above and below. */
async function cropRow(name, row) {
  const box = await page.evaluate(() => {
    const r = window.__iot.game.canvas.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
  const k = box.width / UI_W;
  if (!Number.isInteger(k)) throw new Error(`the canvas is ${box.width} CSS px wide: not a whole number of px per UI px`);
  await page.screenshot({ path: join(OUT, `${name}.png`), clip: { x: box.x + 100 * k, y: box.y + (row.y - 6) * k, width: 280 * k, height: 27 * k } });
  console.log(`  ${name}.png`);
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => window.__iot?.game.scene.isActive('account'), null, { timeout: 30000 });
  const setup = await page.evaluate(
    async ({ username, password }) => {
      const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const reg = await post('/api/register', { username, password });
      const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
      return [reg.status, k.status];
    },
    { username: `row${Date.now() % 100000}`, password: 'correct horse battery' },
  );
  if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
  await page.reload();
  await page.waitForFunction(() => window.__iot?.game.scene.getScene('start')?.encounterRow != null, null, { timeout: 30000 });
  // The keyboard is the device: no glyph on the row.
  await page.keyboard.press('Shift');
  await frames();
  const onKeys = await start();
  if (onKeys.device !== 'keyboard') throw new Error(`the device is ${onKeys.device}, expected the keyboard`);
  if (onKeys.row.left || onKeys.row.right) throw new Error('the ENCOUNTER row shows a D-pad glyph on the keyboard');
  console.log('  keyboard: no glyph on the row');
  await cropRow('keyboard', onKeys.row);

  // The pad: a D-pad right steps the row and makes the pad the device.
  await page.evaluate(() => {
    const pad = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__pad = pad;
    navigator.getGamepads = () => [pad];
  });
  await frames();
  const tapRight = async () => {
    for (const down of [true, false]) {
      await page.evaluate((down) => Object.assign(window.__pad.buttons[15], { pressed: down, touched: down, value: down ? 1 : 0 }), down);
      await frames();
    }
  };
  const seen = [];
  for (let i = 0; i < names.length; i++) {
    await tapRight();
    const s = await start();
    if (s.device !== 'gamepad') throw new Error(`the device is ${s.device}, expected the pad`);
    const { name, left, next, right } = s.row;
    if (!left || !right) throw new Error(`${s.encounter}: a D-pad glyph is missing with the pad as the device`);
    if (left.x + left.width !== next.x - GAP) throw new Error(`${s.encounter}: the left glyph ends at ${left.x + left.width}, NEXT starts at ${next.x}`);
    if (right.x !== next.x + next.width + GAP) throw new Error(`${s.encounter}: the right glyph starts at ${right.x}, NEXT ends at ${next.x + next.width}`);
    const clear = left.x - (name.x + name.width);
    if (clear < 2) throw new Error(`${s.encounter}: the name ends at ${name.x + name.width}, the left glyph starts at ${left.x}. For ART: the fallback is one row with the word BACK before the pair.`);
    console.log(`  ${s.encounter}: name ${name.x}..${name.x + name.width}, left glyph ${left.x}..${left.x + left.width}, NEXT ${next.x}..${next.x + next.width}, right glyph ${right.x}..${right.x + right.width} (${clear} px clear of the name)`);
    seen.push(s.encounter);
    await cropRow(`pad-${s.encounter}`, s.row);
    if (i === 0) {
      await page.screenshot({ path: join(OUT, 'pad.png') });
      console.log('  pad.png');
    }
  }
  if ([...seen].sort().join() !== [...names].sort().join()) throw new Error(`stepped through ${seen.join(', ')}, the data has ${names.join(', ')}`);
} finally {
  await browser.close();
}
