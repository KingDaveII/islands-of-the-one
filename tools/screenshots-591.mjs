#!/usr/bin/env node
/**
 * #591 (docs/screenshots/591): the Haul guide and the touch aim line are `hollow-below`
 * (docs/design/readability.md §2; `Palette.guide`), seen in a run and read off the shots. Before #591 both were
 * drawn in `Palette.uiInkMuted`, which is `hollow-dusk`.
 *
 * Three shots, each of a run played signed out (nothing sent to the server), held on a tick (`startRun`'s
 * `playtest: { speed, hold }`; `window.__iot`, CLAUDE.md → Playtesting):
 *
 * 1. `pad-guide`: a pad, the right stick held along `PAD_AIM`: the Haul guide from the Kindled to the Haul's range
 *    and the pad's reticle on it. A headless browser has no pad: the script puts a fake standard-mapping one on
 *    `navigator.getGamepads` in the page, the one place the client reads a pad from (`connectedPad()`).
 * 2. `touch-guide`: an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3), the left stick pushed along
 *    `TOUCH_AIM` for a few ticks and let go (on touch the stick aims, and the aim is kept): the Haul guide and the reticle, as on the pad (#592).
 * 3. `touch-aim-line`: the same phone and run; the Haul is thrown first (so its guide hides for the cooldown), then
 *    LIGHT is held and dragged off its button: the aim line alone, `touch.aimLinePx` long.
 *
 * What it asserts, per shot (it prints each and exits 1 after the shots are saved if one fails): the dotted line's
 * dots are worked out from the scene (the Kindled's place, the aim, the world camera) with the renderer's own line
 * walk, and the colour at the middle of each dot is read off the shot. At least three dots in four must be the
 * expected colour (a few lie under the reticle or the Kindled's swing) and none may be the other of the two. The
 * colours found are printed with their counts. `-4x` is a crop round the line, each device px drawn 4 x 4.
 *
 * `STAGE=before` names the shots `before-…` and expects `hollow-dusk`: only for the record of the game as it was
 * before #591 (run on that commit). The default, `after`, expects `hollow-below`.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-591.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-591` (git-ignored; tools/lib/shots-dir.mjs).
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
const CONTROLS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/controls.json'), 'utf8'));
const BELOW = TOKENS['hollow-below'].toLowerCase();
const DUSK = TOKENS['hollow-dusk'].toLowerCase();
const WANT = STAGE === 'before' ? { token: 'hollow-dusk', hex: DUSK, other: BELOW, otherToken: 'hollow-below' } : { token: 'hollow-below', hex: BELOW, other: DUSK, otherToken: 'hollow-dusk' };
const tokenOf = (hex) => Object.entries(TOKENS).find(([, c]) => c.toLowerCase() === hex)?.[0] ?? 'no token';

/** The seed of every run here, and the tick the guide shots are held on (the Kindled has not moved far). */
const SEED = 591;
const HOLD_TICK = 30;
/**
 * The pad's aim (the right stick), and the touch stick's push: degrees, 0 east, clockwise on screen. 200 is west and
 * a little up: from where the run starts, the Haul's whole range that way is open floor, so the guide is whole.
 */
const PAD_AIM = Number(process.env.PAD_AIM ?? 200);
const TOUCH_AIM = Number(process.env.TOUCH_AIM ?? 200);
/** world.ts: the guide starts `GUIDE_START` sim px from the Kindled, 3 sim px up; one sim px is 2 world px. */
const GUIDE_START = 10;
const WORLD_PER_SIM = 2;
const SUB = 256;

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

/** What the frame draws the line from: the run's state, the reticle, the Haul, and the world camera on the canvas. */
const frameNow = (page) =>
  page.evaluate(() => {
    const g = window.__iot.scene();
    if (!g) return null;
    const st = g.session.state;
    const cam = g.cameras.main;
    const canvas = g.game.canvas;
    const haul = g.session.run.params.weapon.abilities[0];
    return {
      tick: st.tick,
      action: st.player.action,
      // Where the frame draws the Kindled (sim px): between the last two ticks, as render/world.ts reads it.
      at: g.session.lerp('p', st.player.x, st.player.y),
      cooldown: st.player.cooldowns[0] ?? 0,
      range: haul?.haul?.range ?? 0,
      reticle: g.controls.reticle(),
      device: window.__iot.device(),
      cam: { x: cam.x, y: cam.y, zoom: cam.zoom, scrollX: cam.scrollX, scrollY: cam.scrollY },
      canvas: { w: canvas.width, h: canvas.height },
    };
  });

/** The renderer's dotted line (render/pixels.ts `pixelLine`, step 4): the world px it fills, first to last. */
function dots(x0, y0, x1, y1, step = 4) {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  const out = [];
  for (let i = 0; ; i++) {
    if (i % step === 0) out.push({ x, y });
    if (x === xe && y === ye) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return out;
}

/** The line's dots in world px, as world.ts draws it: from `GUIDE_START` sim px out to `lengthWorld` world px further. */
function lineDots(now, lengthWorld) {
  const a = (now.reticle.aim / 4096) * 2 * Math.PI;
  const px = Math.round(now.at.x * WORLD_PER_SIM);
  const py = Math.round(now.at.y * WORLD_PER_SIM) - 3 * WORLD_PER_SIM;
  const start = GUIDE_START * WORLD_PER_SIM;
  return dots(px + Math.cos(a) * start, py + Math.sin(a) * start, px + Math.cos(a) * (start + lengthWorld), py + Math.sin(a) * (start + lengthWorld));
}

/**
 * Read the shot at the middle of each dot (canvas px through the world camera, then the shot's px), and save a crop
 * round the dots, each shot px drawn `zoom` x `zoom`. Returns each colour found with its count, most first.
 */
async function readDots(bench, png, now, world, name, zoom = 4) {
  const out = await bench.evaluate(
    async ({ b64, now, world, zoom }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const src = new OffscreenCanvas(img.width, img.height);
      const sg = src.getContext('2d');
      sg.drawImage(img, 0, 0);
      const d = sg.getImageData(0, 0, img.width, img.height).data;
      const k = img.width / now.canvas.w;
      const at = world.map((p) => ({
        x: Math.floor((now.cam.x + (p.x + 0.5 - now.cam.scrollX) * now.cam.zoom) * k),
        y: Math.floor((now.cam.y + (p.y + 0.5 - now.cam.scrollY) * now.cam.zoom) * k),
      }));
      const found = new Map();
      for (const p of at) {
        const i = (p.y * img.width + p.x) * 4;
        const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        found.set(hex, (found.get(hex) ?? 0) + 1);
      }
      const pad = 24 * k;
      const x0 = Math.max(0, Math.floor(Math.min(...at.map((p) => p.x)) - pad * 2));
      const y0 = Math.max(0, Math.floor(Math.min(...at.map((p) => p.y)) - pad));
      const x1 = Math.min(img.width, Math.ceil(Math.max(...at.map((p) => p.x)) + pad));
      const y1 = Math.min(img.height, Math.ceil(Math.max(...at.map((p) => p.y)) + pad));
      const c = new OffscreenCanvas((x1 - x0) * zoom, (y1 - y0) * zoom);
      const cg = c.getContext('2d');
      cg.imageSmoothingEnabled = false;
      cg.drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (const byte of bytes) s += String.fromCharCode(byte);
      return { found: [...found.entries()].sort((a, b) => b[1] - a[1]), crop: btoa(s), devicePerWorld: now.cam.zoom * k };
    },
    { b64: png.toString('base64'), now, world, zoom },
  );
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(out.crop, 'base64'));
  console.log(`  ${name}.png`);
  return out;
}

/** One shot and its checks: `lengthWorld` is the line's length in world px from its start. */
async function judge(page, bench, base, label, lengthWorld) {
  const now = await frameNow(page);
  const png = await page.screenshot({ path: join(OUT, `${base}.png`) });
  console.log(`  ${base}.png`);
  const world = lineDots(now, lengthWorld);
  const got = await readDots(bench, png, now, world, `${base}-4x`);
  const list = got.found.map(([c, n]) => `${c} (${tokenOf(c)}) x${n}`).join(', ');
  const n = (hex) => got.found.find(([c]) => c === hex)?.[1] ?? 0;
  console.log(`  ${label}: tick ${now.tick}, aim ${now.reticle.aim}/4096, ${world.length} dots of 1 world px (${got.devicePerWorld} shot px each); colours at their middles: ${list}`);
  check(n(WANT.hex) * 4 >= world.length * 3, `${label}: the line is ${WANT.token} ${WANT.hex}, as found on ${n(WANT.hex)} of its ${world.length} dots`);
  check(n(WANT.other) === 0, `${label}: none of its dots is ${WANT.otherToken} ${WANT.other} (${n(WANT.other)})`);
  return now;
}

const startRun = (page) =>
  page.evaluate(
    ({ seed, stop }) => {
      window.__stop591 = stop;
      return window.__iot.startRun(seed, 'hookblade', undefined, undefined, { speed: 1, hold: (st) => st.tick >= window.__stop591 });
    },
    { seed: SEED, stop: HOLD_TICK },
  );
const waitGame = (page) => page.waitForFunction(() => window.__iot?.game.scene.isActive('account') || window.__iot?.game.scene.isActive('start'), null, { timeout: 60000 });
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(40);
      }),
  );

/**
 * The held frame once nothing in it moves any more (the camera eases after the tick is held), as
 * tools/screenshots-594.mjs waits: read until the Kindled's place, the aim and the camera are the same over five
 * reads 100 ms apart. A shot is taken, and its dots worked out, only from a frame at rest (#601).
 */
async function atRest(page) {
  await settle(page);
  const key = (n) => JSON.stringify([n.tick, n.at, n.reticle, n.cam]);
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

// --- 1. The pad ------------------------------------------------------------------------------------------------
console.log(`the pad (${STAGE}):`);
{
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage();
  const bench = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.bringToFront();
  await page.goto(BASE);
  await waitGame(page);
  await sleep(600);
  const realPads = await page.evaluate(() => navigator.getGamepads().filter((g) => g !== null).length);
  check(realPads === 0, `the browser has no pad of its own (${realPads})`);
  // A fake DualSense, the right stick held along PAD_AIM; Cross held for a moment makes the pad the device.
  await page.evaluate((deg) => {
    const a = (deg * Math.PI) / 180;
    window.__pad591 = {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, Math.cos(a), Math.sin(a)],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    navigator.getGamepads = () => [window.__pad591];
  }, PAD_AIM);
  await startRun(page);
  const now = await until(() => frameNow(page), (s) => s.tick >= HOLD_TICK && s.reticle?.kind === 'pad', 'the run held with the pad aiming');
  check(now.device === 'gamepad', `the active device is the pad (${now.device})`);
  check(now.cooldown === 0 && now.range > 0, `the Haul is ready (cooldown ${now.cooldown}), range ${now.range / SUB} sim px`);
  await atRest(page);
  await judge(page, bench, `${STAGE}-01-pad-guide`, 'the pad, the Haul guide', (now.range / SUB - GUIDE_START) * WORLD_PER_SIM);
  await context.close();
}

// --- 2 and 3. Touch --------------------------------------------------------------------------------------------
console.log(`touch (${STAGE}):`);
{
  const PHONE = { width: 844, height: 390 };
  const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const bench = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.bringToFront();
  const cdp = await context.newCDPSession(page);
  await page.goto(BASE);
  await waitGame(page);
  await sleep(600);

  // Fingers, as tools/screenshots-m2-10.mjs: TouchEvents built in the page on the canvas, so one can lift alone.
  const fingers = new Map();
  const fire = (type, changed) =>
    page.evaluate(
      ({ type, changed, all }) => {
        const canvas = document.querySelector('#game canvas');
        const touch = (f) => new Touch({ identifier: f.id, target: canvas, clientX: f.x, clientY: f.y, pageX: f.x + window.scrollX, pageY: f.y + window.scrollY, screenX: f.x, screenY: f.y, radiusX: 4, radiusY: 4, force: 1 });
        const touches = all.map(touch);
        canvas.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: changed.map(touch), touches, targetTouches: touches }));
      },
      { type, changed, all: [...fingers.values()] },
    );
  const down = async (id, at) => {
    const f = { id, x: at.x, y: at.y };
    fingers.set(id, f);
    await fire('touchstart', [f]);
  };
  const move = async (id, at, steps = 6) => {
    const f = fingers.get(id);
    for (let i = 1; i <= steps; i++) {
      const g = { id, x: f.x + ((at.x - f.x) * i) / steps, y: f.y + ((at.y - f.y) * i) / steps };
      fingers.set(id, g);
      await fire('touchmove', [g]);
      await sleep(16);
    }
  };
  const up = async (id) => {
    const f = fingers.get(id);
    fingers.delete(id);
    await fire('touchend', [f]);
  };
  /** A tap with no finger down goes through CDP, so the browser makes its pointer events (the device becomes touch). */
  const tap = async (at) => {
    if (fingers.size > 0) {
      await down(9, at);
      await up(9);
    } else {
      const point = { id: 9, x: at.x, y: at.y, radiusX: 4, radiusY: 4, force: 1 };
      await Promise.all([cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }), cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })]);
    }
    await sleep(150);
  };
  /** A touch control's centre on the page (CSS px). */
  const controlAt = (id) =>
    page.evaluate((id) => {
      const s = window.__iot.game.scene.getScene('game');
      const k = s.touch.layout.controls.find((x) => x.id === id);
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      const z = s.fits().ui.zU;
      return { x: r.left + (k.cx * z * r.width) / c.width, y: r.top + (k.cy * z * r.height) / c.height };
    }, id);
  const setHold = (tick) =>
    page.evaluate((tick) => {
      window.__stop591 = tick;
    }, tick);

  await tap({ x: 20, y: 20 });
  check((await page.evaluate(() => window.__iot.device())) === 'touch', 'the active device is touch');
  await startRun(page);
  // The left stick pushed along TOUCH_AIM, held: on touch the stick aims. A few ticks on, the run is held again.
  await until(() => frameNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
  const thumb = { x: 130, y: 260 };
  const a = (TOUCH_AIM * Math.PI) / 180;
  await down(1, thumb);
  await move(1, { x: thumb.x + Math.cos(a) * 40, y: thumb.y + Math.sin(a) * 40 });
  await setHold(HOLD_TICK + 6);
  await until(() => frameNow(page), (s) => s.tick >= HOLD_TICK + 6 && s.reticle?.kind === 'pad', 'held with the stick aiming');
  // The stick let go: the Kindled stops and the aim is kept. Held again once it stands.
  await up(1);
  await setHold(HOLD_TICK + 30);
  let now = await until(() => frameNow(page), (s) => s.tick >= HOLD_TICK + 30, 'held, standing');
  check(now.device === 'touch' && now.reticle.line === 0, `touch aims, no button dragged (device ${now.device}, aim line ${now.reticle.line})`);
  check(now.cooldown === 0, `the Haul is ready (cooldown ${now.cooldown})`);
  await atRest(page);
  await judge(page, bench, `${STAGE}-02-touch-guide`, 'touch, the Haul guide', (now.range / SUB - GUIDE_START) * WORLD_PER_SIM);

  // The Haul thrown: its guide hides for the cooldown. Then LIGHT held and dragged: the aim line alone.
  await setHold(1e9);
  await tap(await controlAt('ability1'));
  await until(() => frameNow(page), (s) => s.cooldown > 0 && s.action !== 'ability', 'the Haul thrown and over', 400, 30);
  const light = await controlAt('light');
  await down(2, light);
  await move(2, { x: light.x + Math.cos(a) * 70, y: light.y + Math.sin(a) * 70 });
  now = await until(() => frameNow(page), (s) => s.reticle?.line > 0, 'the aim line while LIGHT is dragged');
  const stop = now.tick + 4;
  await setHold(stop);
  now = await until(() => frameNow(page), (s) => s.tick >= stop && s.reticle?.line > 0, 'held with the aim line up');
  check(now.cooldown > 0, `the Haul is cooling down, so its guide is hidden (cooldown ${now.cooldown} ticks)`);
  check(now.reticle.line === CONTROLS.touch.aimLinePx, `the aim line is touch.aimLinePx long (${now.reticle.line} world px)`);
  await atRest(page);
  await judge(page, bench, `${STAGE}-03-touch-aim-line`, 'touch, the aim line', now.reticle.line);
  await up(2);
  await context.close();
}

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`all checks passing; shots in ${OUT}`);
