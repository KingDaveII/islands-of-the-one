#!/usr/bin/env node
/**
 * #595 (docs/screenshots/595): a banner stands over floor (docs/design/readability.md §4, ART on #593;
 * `bannerLine`, apps/client/src/render/bannerLine.ts). A banner is dark ink with nothing under it; when it starts
 * and something other than floor lies under its word or its sub line on the usual line (84 UI px below the top of
 * the view), it takes the nearest line where floor lies under both.
 *
 * Two shots, each of a run on a 960 x 540 canvas played signed out (nothing sent to the server), with a pad aiming
 * as in tools/screenshots-591.mjs (whose `before-01-pad-guide` first showed the banner on a wall face), held on a
 * tick (`startRun`'s `playtest: { speed, hold }`; `window.__iot`, CLAUDE.md → Playtesting):
 *
 * 1. `core-ring-room-banner`: seed 591's first room, Core Ring. Its block of wall lies under line 84 from where the
 *    Kindled starts, so ROOM 1/3 moves to the nearest line over floor.
 * 2. `shell-gallery-room-banner`: the same seed with Shell Gallery as the only template (`startRun`'s `rooms`): open
 *    floor under line 84, so ROOM 1/3 stays there.
 *
 * A room banner lives 1.4 s of real time, less than the wait for the frame to come to rest, so once it is up the
 * script sets the scene's `bannerLife` high: the banner stays as it started, on the line it chose (its line is
 * chosen once, when it starts; the script changes nothing else).
 *
 * What it asserts (it prints each and exits 1 after the shots are saved if one fails): the banner's line read from
 * the scene (its top less the view's), and the colours of every shot px inside the word's box, read off the shot.
 * The cave's floor pieces are `hollow-lavender` with specks of `hollow-dusk` and `hollow-light`; its wall faces and
 * tops are `hollow-below` and `hollow-deep`; the ink is `hollow-deep`. Over floor: at least half the box is
 * `hollow-lavender` and under 1 % of it `hollow-below`, and nothing is a colour outside the floor's and the ink's.
 * Not over floor: more than a tenth of the box is `hollow-below`. `-4x` is a crop round the word, each shot px
 * drawn 4 x 4.
 *
 * `STAGE=before` names the shots `before-…` and expects shot 1 on line 84 and not over floor: only for the record
 * of the game as it was before #595 (run on that code). The default, `after`, expects it moved and over floor.
 * Shot 2 expects line 84 over floor in both.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-595.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-595` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const STAGE = process.env.STAGE === 'before' ? 'before' : 'after';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/palette.json'), 'utf8')).tokens;
const hexOf = (token) => TOKENS[token].toLowerCase();
const tokenOf = (hex) => Object.entries(TOKENS).find(([, c]) => c.toLowerCase() === hex)?.[0] ?? 'no token';
const LAVENDER = hexOf('hollow-lavender');
const BELOW = hexOf('hollow-below');
/** What a word over floor is made of: the ink, and the cave floor pieces' colours (a wall shade is `hollow-dusk` too). */
const FLOOR_AND_INK = ['hollow-deep', 'hollow-lavender', 'hollow-dusk', 'hollow-light', 'hollow-below'].map(hexOf);

/** The seed of both runs, the tick they are held on, the pad's aim (tools/screenshots-591.mjs's) and the usual line. */
const SEED = 591;
const HOLD_TICK = 30;
const PAD_AIM = 200;
const USUAL = 84;

const failed = [];
function check(ok, what) {
  console.log(`  ${ok ? 'ok' : 'NOT ok'}: ${what}`);
  if (!ok) failed.push(what);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(read, pred, what, tries = 200, every = 50) {
  let s;
  for (let i = 0; i < tries; i++) {
    s = await read();
    if (s !== undefined && s !== null && pred(s)) return s;
    await sleep(every);
  }
  throw new Error(`never: ${what} (${JSON.stringify(s)?.slice(0, 400)})`);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });

/** The held frame: the run, the world camera, and the banner as the scene placed it (UI px). */
const frameNow = (page) =>
  page.evaluate(() => {
    const g = window.__iot.scene();
    if (!g || !g.banner) return null;
    const st = g.session.state;
    const cam = g.cameras.main;
    const canvas = g.game.canvas;
    const view = g.viewFrame();
    return {
      tick: st.tick,
      room: g.session.run.templates[st.room.template]?.name,
      at: g.session.lerp('p', st.player.x, st.player.y),
      device: window.__iot.device(),
      cam: { scrollX: cam.scrollX, scrollY: cam.scrollY },
      canvas: { w: canvas.width, h: canvas.height },
      zU: g.fits().ui.zU,
      view: { x: view.x, y: view.y, w: view.w, h: view.h },
      banner: { text: g.banner.text, visible: g.banner.visible, life: g.bannerLife, x: g.banner.x, y: g.banner.y, w: g.banner.width, h: g.banner.height },
      panels: Object.values(g.hudRects()),
    };
  });

/** The frame once nothing in it moves any more (the camera eases after the tick is held), as tools/screenshots-594.mjs. */
async function atRest(page) {
  await page.evaluate(
    () =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(40);
      }),
  );
  const key = (n) => JSON.stringify([n.tick, n.at, n.cam, n.banner.x, n.banner.y]);
  let last = await frameNow(page);
  for (let same = 0, i = 0; same < 5; i++) {
    if (i > 100) throw new Error('the held frame never came to rest');
    await sleep(100);
    const next = await frameNow(page);
    same = key(next) === key(last) ? same + 1 : 0;
    last = next;
  }
  return last;
}

/** Every colour inside a box of the shot (UI px through `zU` and the shot's scale) with its count, and a 4x crop round it. */
async function readBox(bench, png, now, box, name, zoom = 4) {
  const out = await bench.evaluate(
    async ({ b64, now, box, zoom }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const src = new OffscreenCanvas(img.width, img.height);
      const sg = src.getContext('2d');
      sg.drawImage(img, 0, 0);
      const k = (img.width / now.canvas.w) * now.zU;
      const x0 = Math.round(box.x * k);
      const y0 = Math.round(box.y * k);
      const w = Math.round(box.w * k);
      const h = Math.round(box.h * k);
      const d = sg.getImageData(x0, y0, w, h).data;
      const found = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        found.set(hex, (found.get(hex) ?? 0) + 1);
      }
      const pad = 24 * k;
      const cx0 = Math.max(0, Math.floor(x0 - pad));
      const cy0 = Math.max(0, Math.floor(y0 - pad * 2));
      const cx1 = Math.min(img.width, Math.ceil(x0 + w + pad));
      const cy1 = Math.min(img.height, Math.ceil(y0 + h + pad * 2));
      const c = new OffscreenCanvas((cx1 - cx0) * zoom, (cy1 - cy0) * zoom);
      const cg = c.getContext('2d');
      cg.imageSmoothingEnabled = false;
      cg.drawImage(img, cx0, cy0, cx1 - cx0, cy1 - cy0, 0, 0, c.width, c.height);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (const byte of bytes) s += String.fromCharCode(byte);
      return { found: [...found.entries()].sort((a, b) => b[1] - a[1]), total: w * h, crop: btoa(s) };
    },
    { b64: png.toString('base64'), now, box, zoom },
  );
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(out.crop, 'base64'));
  console.log(`  ${name}.png`);
  return out;
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * One run and its shot: `rooms` as `startRun` takes them (undefined: the seed's own), `expect` what the banner
 * should have done: `{ moved, floor }`.
 */
async function shot(base, label, rooms, text, expect) {
  console.log(`${label} (${STAGE}):`);
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage();
  const bench = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.bringToFront();
  await page.goto(BASE);
  await page.waitForFunction(() => window.__iot?.game.scene.isActive('account') || window.__iot?.game.scene.isActive('start'), null, { timeout: 60000 });
  await sleep(600);
  // A fake DualSense, the right stick held along PAD_AIM (a headless browser has no pad; tools/screenshots-591.mjs).
  await page.evaluate((deg) => {
    const a = (deg * Math.PI) / 180;
    const pad = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, Math.cos(a), Math.sin(a)],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    navigator.getGamepads = () => [pad];
  }, PAD_AIM);
  await page.evaluate(
    ({ seed, stop, rooms }) => window.__iot.startRun(seed, 'hookblade', rooms, undefined, { speed: 1, hold: (st) => st.tick >= stop }),
    { seed: SEED, stop: HOLD_TICK, rooms },
  );
  // The banner is up: keep it up past its 1.4 s, on the line it started on.
  await until(() => frameNow(page), (s) => s.banner.text === text && s.banner.life > 0, `the banner ${text} up`, 400, 10);
  await page.evaluate(() => {
    window.__iot.scene().bannerLife = 1e9;
  });
  await until(() => frameNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
  const now = await atRest(page);
  check(now.banner.visible && now.banner.text === text, `the banner ${text} is up in ${now.room}, tick ${now.tick}`);
  const box = { x: now.banner.x, y: now.banner.y, w: now.banner.w, h: now.banner.h };
  const line = box.y - now.view.y;
  const png = await page.screenshot({ path: join(OUT, `${base}.png`) });
  console.log(`  ${base}.png`);
  const got = await readBox(bench, png, now, box, `${base}-4x`);
  const n = (hex) => got.found.find(([c]) => c === hex)?.[1] ?? 0;
  const share = (hex) => n(hex) / got.total;
  const pct = (v) => `${(v * 100).toFixed(1)} %`;
  console.log(`  the word's box: UI px x ${box.x}, y ${box.y}, ${box.w} x ${box.h}; line ${line} (the usual one is ${USUAL}); camera scroll ${now.cam.scrollX}, ${now.cam.scrollY}`);
  console.log(`  colours in the box (${got.total} shot px): ${got.found.map(([c, k]) => `${c} (${tokenOf(c)}) ${pct(k / got.total)}`).join(', ')}`);
  if (expect.moved) check(line !== USUAL, `the banner moved off line ${USUAL}: it stands on line ${line}`);
  else check(line === USUAL, `the banner stands on the usual line ${USUAL} (${line})`);
  if (expect.floor) {
    check(share(LAVENDER) >= 0.5, `floor under the word: ${pct(share(LAVENDER))} of its box is hollow-lavender`);
    check(share(BELOW) < 0.01, `no wall under the word: ${pct(share(BELOW))} of its box is hollow-below`);
    const other = got.found.filter(([c]) => !FLOOR_AND_INK.includes(c));
    check(other.length === 0, `nothing in the box but the floor's colours and the ink (${other.map(([c, k]) => `${c} x${k}`).join(', ') || 'none other'})`);
  } else {
    check(share(BELOW) > 0.1, `not floor under the word: ${pct(share(BELOW))} of its box is hollow-below (a wall face)`);
  }
  const inView = box.x >= now.view.x && box.y >= now.view.y && box.x + box.w <= now.view.x + now.view.w && box.y + box.h <= now.view.y + now.view.h;
  check(inView && !now.panels.some((p) => p.w > 0 && overlaps(p, box)), 'the word is whole on the screen and under no HUD panel');
  await context.close();
}

const before = STAGE === 'before';
await shot(`${STAGE}-01-core-ring-room-banner`, 'Core Ring, a wall under line 84', undefined, 'ROOM 1/3', { moved: !before, floor: !before });
await shot(`${STAGE}-02-shell-gallery-room-banner`, 'Shell Gallery, floor under line 84', ['Shell Gallery'], 'ROOM 1/3', { moved: false, floor: true });

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`all checks passing; shots in ${OUT}`);
