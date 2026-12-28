#!/usr/bin/env node
/**
 * #580 end to end (docs/screenshots/580): no text pulses or fades by alpha, and a written-out key stands 4 px clear
 * of its verb (docs/design/readability.md §4 "No alpha fades on text", §6), played in a browser.
 *
 * A. The start screen: for 90 frames (a pulse's whole swing and more) every object the scene draws, and everything
 *    inside its containers, has alpha 1, and the scene runs no tween. The HOLDING button is among them. The seed's
 *    caret is seen both shown and hidden in those frames, at alpha 1: it blinks in whole steps.
 * B. The controls screen with the keys: the same 90 frames; the footer reads LEFT RIGHT switch · Esc back. The gaps
 *    are measured on the shot's own pixels, in the footer's rows: 4 UI px of clear ground from LEFT to RIGHT and 4
 *    from RIGHT to "switch". The footer stays at y 254 and centred on the screen.
 * C. The controls screen with a pad (a fake DualSense, as in tools/screenshots-572.mjs): the same 90 frames; the
 *    footer is glyphs and words, 2 px between neighbours as before.
 * D. The results screen after a short run the sim's autopilot plays: the same 90 frames; the hint reads
 *    "or click to continue" after the Enter glyph, at alpha 1.
 *
 * Every state is read off the scenes' own objects or the shot's pixels, and the script fails on the first that is
 * not as described (`SOFT=1` goes on past a failed check). Shots are whole-page at 960 x 540 (2 device px per UI
 * px); the footer and the hint also as a crop drawn 4 x 4 per device px.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-580.mjs [outDir] [baseUrl]
 *   ACCOUNT=<username> node tools/screenshots-580.mjs   # on an account an earlier run of this script made (tools/lib/account.mjs)
 *
 * Without an `outDir` the shots go to `test-results/screenshots-580` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { accountFor, openAccount, KINDLED } from './lib/account.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const SOFT = process.env.SOFT === '1';
/** Device px per UI px in the shots (the viewport is 960 x 540). */
const DPX = 2;
/** The frames each screen is watched for: 1.5 s at 60 Hz, more than a whole swing of the old 600 and 700 ms pulses. */
const WATCH_FRAMES = 90;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
const page = await context.newPage();
/** A blank page (never the game's) that reads a shot's pixels and draws the enlarged crops. */
const bench = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.bringToFront();

const scenes = () => page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key) ?? []);

async function waitScene(key, tries = 300) {
  for (let i = 0; i < tries; i++) {
    if ((await scenes()).includes(key)) return;
    await sleep(100);
  }
  throw new Error(`scene ${key} never started (active: ${(await scenes()).join(', ')})`);
}

async function shot(name) {
  const png = await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
  return png;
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
 * Watch a scene for `n` frames: the lowest alpha any of its objects had (containers and what they hold included),
 * how many objects that was over, how many tweens the scene ran at most, and which states of visibility each
 * rectangle 1 px wide (the caret) was seen in.
 */
const watch = (key, n = WATCH_FRAMES) =>
  page.evaluate(
    ({ key, n }) =>
      new Promise((done) => {
        const scene = window.__iot.game.scene.getScene(key);
        const all = () => {
          const out = [];
          const walk = (o) => {
            out.push(o);
            if (Array.isArray(o.list)) o.list.forEach(walk);
          };
          scene.children.list.forEach(walk);
          return out;
        };
        const seen = { minAlpha: 1, objects: 0, texts: 0, tweens: 0, caret: new Set(), faded: new Set() };
        const step = (left) => {
          const objects = all();
          seen.objects = Math.max(seen.objects, objects.length);
          seen.texts = Math.max(seen.texts, objects.filter((o) => o.type === 'BitmapText').length);
          seen.tweens = Math.max(seen.tweens, scene.tweens.getTweens().length);
          for (const o of objects) {
            if (typeof o.alpha !== 'number') continue;
            if (o.alpha < seen.minAlpha) seen.minAlpha = o.alpha;
            if (o.alpha < 1) seen.faded.add(o.type === 'BitmapText' ? `text "${o.text}"` : o.type);
            if (o.type === 'Rectangle' && o.width === 1) seen.caret.add(o.visible ? 'shown' : 'hidden');
          }
          if (left <= 0) done({ ...seen, caret: [...seen.caret].sort(), faded: [...seen.faded] });
          else requestAnimationFrame(() => step(left - 1));
        };
        step(n);
      }),
    { key, n },
  );

/** A screen watched: nothing under alpha 1, no tween. Answers what was seen. */
async function solid(key, what) {
  const seen = await watch(key);
  expectEq(`${what}: over ${WATCH_FRAMES} frames nothing is drawn under alpha 1 (${seen.objects} objects, ${seen.texts} texts)`, [seen.minAlpha, seen.faded], [1, []]);
  expectEq(`${what}: the scene runs no tween`, seen.tweens, 0);
  return seen;
}

/** The hint rows of a scene (its containers that hold a glyph or a text), in UI px: place, alpha, and the items. */
const rows = (key) =>
  page.evaluate((key) => {
    const scene = window.__iot.game.scene.getScene(key);
    return scene.children.list
      .filter((o) => o.type === 'Container' && o.visible)
      .map((c) => ({
        x: c.x,
        y: c.y,
        alpha: c.alpha,
        items: c.list
          .filter((o) => o.type === 'Image' || o.type === 'BitmapText')
          .map((o) =>
            o.type === 'Image'
              ? { glyph: true, what: o.frame.name, x: o.x, w: Math.round(o.displayWidth) }
              : { glyph: false, what: o.text, x: o.x, w: Math.round(o.width), font: o.font },
          ),
      }));
  }, key);
const rowWith = async (key, word) => (await rows(key)).find((r) => r.items.some((i) => i.what === word));
/** A row's right end and its gaps between neighbours as laid out (item boxes, not ink). */
const boxGaps = (row) => row.items.slice(1).map((item, i) => item.x - (row.items[i].x + row.items[i].w));

/**
 * The inked columns of a band of a shot, in UI px: for the UI rows `y0` to `y1`, every UI column in which some
 * device pixel differs from the band's ground (its top left pixel), as runs `[first, last]`.
 */
async function inkRuns(png, y0, y1) {
  return bench.evaluate(
    async ({ b64, y0, y1, dpx }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, y0 * dpx, img.width, (y1 - y0 + 1) * dpx);
      const at = (x, y) => (d.data[(y * d.width + x) * 4] << 16) | (d.data[(y * d.width + x) * 4 + 1] << 8) | d.data[(y * d.width + x) * 4 + 2];
      const ground = at(0, 0);
      const runs = [];
      for (let ux = 0; ux < d.width / dpx; ux++) {
        let ink = false;
        for (let x = ux * dpx; x < (ux + 1) * dpx && !ink; x++) for (let y = 0; y < d.height && !ink; y++) ink = at(x, y) !== ground;
        if (!ink) continue;
        const last = runs.at(-1);
        if (last && last[1] === ux - 1) last[1] = ux;
        else runs.push([ux, ux]);
      }
      return runs;
    },
    { b64: png.toString('base64'), y0, y1, dpx: DPX },
  );
}

/** A crop of a shot (UI px) drawn `zoom` x `zoom` per device px, unsmoothed, saved as `name`. */
async function crop(png, name, { x, y, w, h }, zoom = 4) {
  const b64 = await bench.evaluate(
    async ({ b64, x, y, w, h, dpx, zoom }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(w * dpx * zoom, h * dpx * zoom);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(img, x * dpx, y * dpx, w * dpx, h * dpx, 0, 0, c.width, c.height);
      const blob = await c.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (const byte of bytes) s += String.fromCharCode(byte);
      return btoa(s);
    },
    { b64: png.toString('base64'), x, y, w, h, dpx: DPX, zoom },
  );
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(b64, 'base64'));
  console.log(`  ${name}.png`);
}

// A new account, or with `ACCOUNT=<username>` the one an earlier run made (tools/lib/account.mjs).
await page.goto(BASE);
await waitScene('account');
await openAccount(page, accountFor('fade'), [KINDLED]);
await page.reload();
await waitScene('start');
await sleep(800);
// The keys and the mouse are the device.
await page.mouse.move(400, 300);
await page.mouse.move(420, 310);
await frames(6);

// A. The start screen.
console.log('the start screen:');
{
  const seen = await solid('start', 'the start screen');
  expectEq("the seed's caret is seen shown and hidden, in whole steps", seen.caret, ['hidden', 'shown']);
  const holding = await rowWith('start', 'HOLDING');
  expectEq('the HOLDING button is drawn at alpha 1', holding?.alpha, 1);
  const png = await shot('01-start-holding-button-solid');
  if (holding) await crop(png, '02-start-buttons-4x', { x: 120, y: holding.y - 4, w: 240, h: 24 });
}

// B. The controls screen, the keys.
console.log('the controls screen, the keys:');
await page.keyboard.press('KeyC');
await waitScene('controls');
await frames(10);
{
  await solid('controls', 'the controls screen, the keys');
  const footer = await rowWith('controls', 'back');
  expectEq('the footer reads LEFT RIGHT switch · Esc back', footer?.items.map((i) => i.what), ['Left', 'Right', 'switch  ·', 'key_esc', 'back']);
  expectEq('the footer row at y 254, at alpha 1', [footer?.y, footer?.alpha], [254, 1]);
  const last = footer?.items.at(-1);
  const width = last ? last.x + last.w : 0;
  expectEq('the footer is centred on the screen', footer?.x, Math.round(240 - width / 2));
  expectEq('the footer as laid out: 2 px between neighbours, 3 after the written RIGHT', footer ? boxGaps(footer) : null, [2, 3, 2, 2]);
  const png = await shot('03-controls-keys-footer-solid');
  // The footer's ink on the shot: LEFT, RIGHT and "switch" are its first three runs of ink more than 3 px apart.
  const runs = await inkRuns(png, 254, 265);
  const words = [];
  for (const run of runs) {
    const prev = words.at(-1);
    // Letters of one word stand 1 px apart (2 in Tiny5 at most); a new word starts after 3 or more clear px.
    if (prev && run[0] - prev[1] - 1 < 3) prev[1] = run[1];
    else words.push([...run]);
  }
  const clear = words.slice(1).map((w, i) => w[0] - words[i][1] - 1);
  console.log(`  the footer's words on the shot (UI px, first to last inked column): ${words.map((w) => w.join('-')).join(', ')}`);
  expectEq('on the shot: 4 clear px from LEFT to RIGHT, and 4 from RIGHT to "switch"', clear.slice(0, 2), [4, 4]);
  if (footer) await crop(png, '04-controls-keys-footer-4x', { x: footer.x - 8, y: 250, w: width + 16, h: 18 });
}

// C. The controls screen, a pad. A headless browser has none: a fake standard-mapping pad on navigator.getGamepads.
console.log('the controls screen, a DualSense:');
await page.evaluate(() => {
  window.__pad580 = {
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
  };
  navigator.getGamepads = () => [window.__pad580];
});
const padPress = async (button) => {
  await page.evaluate((b) => {
    window.__pad580.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad580.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};
// The D-pad's Right makes the pad the device (and steps the preset once; Left steps it back).
await padPress(15);
await padPress(14);
await frames(6);
{
  await solid('controls', 'the controls screen, a DualSense');
  const footer = await rowWith('controls', 'back');
  expectEq("the pad's footer: two glyphs, switch ·, a glyph, back", footer?.items.map((i) => (i.glyph ? 'glyph' : i.what)), ['glyph', 'glyph', 'switch  ·', 'glyph', 'back']);
  expectEq("the pad's footer at y 254, at alpha 1, 2 px between neighbours as before", [footer?.y, footer?.alpha, footer ? boxGaps(footer) : null], [254, 1, [2, 2, 2, 2]]);
  const png = await shot('05-controls-dualsense-footer-solid');
  const last = footer?.items.at(-1);
  if (footer && last) await crop(png, '06-controls-dualsense-footer-4x', { x: footer.x - 8, y: 250, w: last.x + last.w + 16, h: 18 });
}
await page.evaluate(() => {
  navigator.getGamepads = () => [];
});

// D. The results screen, after a short run the autopilot plays (the keys and the mouse are the device again).
console.log('the results screen:');
await page.keyboard.press('Escape');
await waitScene('start');
await page.mouse.move(430, 320);
await page.mouse.move(400, 300);
await page.evaluate(() => window.__iot.startRun(580, 'hookblade', undefined, undefined, { autopilot: {}, speed: 5 }));
await page.waitForFunction(() => window.__iot.game.scene.isActive('results'), null, { timeout: 240000 });
await sleep(600);
await page.mouse.move(420, 310);
await frames(6);
{
  await solid('results', 'the results screen');
  const hint = await rowWith('results', 'or click to continue');
  expectEq('the hint reads Enter, "or click to continue"', hint?.items.map((i) => i.what), ['key_enter', 'or click to continue']);
  expectEq('the hint row at y 234, at alpha 1', [hint?.y, hint?.alpha], [234, 1]);
  const png = await shot('07-results-hint-solid');
  const last = hint?.items.at(-1);
  if (hint && last) await crop(png, '08-results-hint-4x', { x: hint.x - 8, y: 230, w: last.x + last.w + 16, h: 20 });
}

await browser.close();
console.log(`${checks} checks, ${failed} failed; shots in ${OUT}`);
if (failed) process.exit(1);
