#!/usr/bin/env node
/**
 * #594 (docs/screenshots/594): on touch, while the Haul guide is drawn and reaches at least as far as the aim
 * line's end, the aim line is not drawn (docs/design/readability.md §2, ART on #593; `aimLineShows`,
 * apps/client/src/render/aimGuide.ts). The two lines share a start, a colour and a dot step but end at different
 * points, so drawn together some of the aim line's dots land 1 px beside the guide's.
 *
 * Two shots of one run on an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3), played signed out
 * (nothing sent to the server) and held on a tick (`startRun`'s `playtest: { speed, hold }`; `window.__iot`,
 * CLAUDE.md → Playtesting). The touch driving is tools/screenshots-591.mjs's.
 *
 * 1. `touch-haul-ready-light-dragged`: the Haul ready, LIGHT held and dragged off its button along `TOUCH_AIM`: the
 *    guide to the Haul's range, and no aim line beside it.
 * 2. `touch-haul-cooling-light-dragged`: the Haul thrown (its guide hidden for the cooldown), LIGHT held and
 *    dragged the same way: the aim line alone, `touch.aimLinePx` long, as before #594.
 *
 * What it asserts (it prints each and exits 1 after the shots are saved if one fails). Both lines' dots are worked
 * out from the scene (the Kindled's place, the aim, the world camera) with the renderer's own line walk, and the
 * colour at the middle of each dot is read off the shot. Shot 1: at least three guide dots in four are
 * `hollow-below` (a few lie under the reticle or the swing); the aim line's dots that are not also the guide's
 * ("stray" dots: the ones #594 removes) exist at this aim, and none of them is `hollow-below`. Shot 2: at least
 * three of the aim line's dots in four are `hollow-below`. `-4x` is a crop round the line, each shot px drawn 4 x 4.
 *
 * `STAGE=before` names the shots `before-…` and expects the stray dots drawn in shot 1: only for the record of
 * the game as it was before #594 (run on that code). The default, `after`, expects none.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-594.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-594` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { aimFrame as frameNow, aimKey, atRest as frameAtRest, guideLength, lineDots, readDots as dotColours, simSub } from './lib/held-frame.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const STAGE = process.env.STAGE === 'before' ? 'before' : 'after';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/palette.json'), 'utf8')).tokens;
const CONTROLS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/controls.json'), 'utf8'));
const BELOW = TOKENS['hollow-below'].toLowerCase();
const tokenOf = (hex) => Object.entries(TOKENS).find(([, c]) => c.toLowerCase() === hex)?.[0] ?? 'no token';

/** The seed of every run here, and the tick the guide shots are held on (the Kindled has not moved far). */
const SEED = 591;
const HOLD_TICK = 30;
/**
 * The LIGHT drag: degrees, 0 east, clockwise on screen. 215 is west and up: from where the run starts the Haul's
 * whole range that way is open floor, so the guide is whole, and at that aim five of the aim line's twelve dots
 * would land beside the guide's (at 200 none would: the two lines round alike there).
 */
const TOUCH_AIM = Number(process.env.TOUCH_AIM ?? 215);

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

/**
 * The colours at the middle of each dot (tools/lib/held-frame.mjs `readDots`), most first, and the crop round the
 * dots saved as `name`.png.
 */
async function readDots(bench, png, now, world, name, zoom = 4) {
  const out = await dotColours(bench, png, now, world, zoom);
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(out.crop, 'base64'));
  console.log(`  ${name}.png`);
  return out;
}

/** The shot, the crop, and each dot list's colours read off it: `lists` is `{ name: world dots }`. */
async function shoot(page, bench, base, now, lists) {
  const png = await page.screenshot({ path: join(OUT, `${base}.png`) });
  console.log(`  ${base}.png`);
  const out = {};
  for (const [name, world] of Object.entries(lists)) {
    if (world.length === 0) {
      out[name] = { found: [], n: () => 0, list: 'none' };
      continue;
    }
    // Every list crops the same file name: the last one, the longest line, is the crop that stays.
    const got = await readDots(bench, png, now, world, `${base}-4x`);
    out[name] = {
      found: got.found,
      n: (hex) => got.found.find(([c]) => c === hex)?.[1] ?? 0,
      list: got.found.map(([c, n]) => `${c} (${tokenOf(c)}) x${n}`).join(', '),
    };
  }
  return out;
}
/** The dots of `a` that are not dots of `b`. */
const without = (a, b) => a.filter((p) => !b.some((q) => q.x === p.x && q.y === p.y));

/**
 * The held frame once nothing in it moves any more (tools/lib/held-frame.mjs `atRest`): the Kindled's place, the aim
 * and the camera the same over five reads 100 ms apart. The dots are worked out from it.
 */
const atRest = (page) => frameAtRest(page, frameNow, aimKey);

const startRun = (page) =>
  page.evaluate(
    ({ seed, stop }) => {
      window.__stop594 = stop;
      return window.__iot.startRun(seed, 'hookblade', undefined, undefined, { speed: 1, hold: (st) => st.tick >= window.__stop594 });
    },
    { seed: SEED, stop: HOLD_TICK },
  );
const waitGame = (page) => page.waitForFunction(() => window.__iot?.game.scene.isActive('account') || window.__iot?.game.scene.isActive('start'), null, { timeout: 60000 });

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
      window.__stop594 = tick;
    }, tick);

  await tap({ x: 20, y: 20 });
  check((await page.evaluate(() => window.__iot.device())) === 'touch', 'the active device is touch');
  await startRun(page);
  await until(() => frameNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
  const a = (TOUCH_AIM * Math.PI) / 180;
  const LINE = CONTROLS.touch.aimLinePx;

  // 1. The Haul ready, LIGHT held and dragged: the guide, and no aim line beside it.
  const light = await controlAt('light');
  await setHold(1e9);
  await down(2, light);
  await move(2, { x: light.x + Math.cos(a) * 70, y: light.y + Math.sin(a) * 70 });
  let now = await until(() => frameNow(page), (s) => s.reticle?.line > 0, 'the aim asked for while LIGHT is dragged');
  let stop = now.tick + 4;
  await setHold(stop);
  now = await until(() => frameNow(page), (s) => s.tick >= stop && s.reticle?.line > 0, 'held with LIGHT dragged');
  check(now.device === 'touch' && now.reticle.line === LINE, `LIGHT is dragged: the scene asks for an aim line of touch.aimLinePx (${now.reticle.line} world px)`);
  check(now.cooldown === 0 && now.range > 0, `the Haul is ready (cooldown ${now.cooldown}), range ${now.range / simSub()} sim px`);
  now = await atRest(page);
  {
    const guide = lineDots(now, guideLength(now));
    const line = lineDots(now, LINE);
    const stray = without(line, guide);
    const got = await shoot(page, bench, `${STAGE}-01-touch-haul-ready-light-dragged`, now, { stray, guide });
    console.log(`  tick ${now.tick}, aim ${now.reticle.aim}/4096: the guide has ${guide.length} dots: ${got.guide.list}`);
    console.log(`  the aim line would have ${line.length} dots, ${stray.length} of them beside the guide's (stray): ${got.stray.list}`);
    check(got.guide.n(BELOW) * 4 >= guide.length * 3, `the guide is drawn whole in hollow-below ${BELOW}: ${got.guide.n(BELOW)} of its ${guide.length} dots`);
    check(stray.length > 0, `at this aim the aim line would put dots beside the guide's (${stray.length}); without any the shot shows nothing, pick another TOUCH_AIM`);
    if (STAGE === 'before') check(got.stray.n(BELOW) > 0, `before #594: stray aim line dots are drawn (${got.stray.n(BELOW)} of ${stray.length} are hollow-below)`);
    else check(got.stray.n(BELOW) === 0, `no aim line beside the guide: none of the ${stray.length} stray dots is hollow-below (${got.stray.n(BELOW)})`);
  }
  await up(2);

  // 2. The Haul thrown: its guide hides for the cooldown. LIGHT held and dragged again: the aim line alone.
  await setHold(1e9);
  await tap(await controlAt('ability1'));
  await until(() => frameNow(page), (s) => s.cooldown > 0 && s.action !== 'ability', 'the Haul thrown and over', 400, 30);
  await down(2, light);
  await move(2, { x: light.x + Math.cos(a) * 70, y: light.y + Math.sin(a) * 70 });
  now = await until(() => frameNow(page), (s) => s.reticle?.line > 0, 'the aim line while LIGHT is dragged');
  stop = now.tick + 4;
  await setHold(stop);
  now = await until(() => frameNow(page), (s) => s.tick >= stop && s.reticle?.line > 0, 'held with the aim line up');
  check(now.cooldown > 0, `the Haul is cooling down, so its guide is hidden (cooldown ${now.cooldown} ticks)`);
  now = await atRest(page);
  {
    const line = lineDots(now, LINE);
    const got = await shoot(page, bench, `${STAGE}-02-touch-haul-cooling-light-dragged`, now, { line });
    console.log(`  tick ${now.tick}, aim ${now.reticle.aim}/4096: the aim line has ${line.length} dots: ${got.line.list}`);
    check(got.line.n(BELOW) * 4 >= line.length * 3, `the aim line is drawn, ${LINE} world px in hollow-below ${BELOW}: ${got.line.n(BELOW)} of its ${line.length} dots`);
  }
  await up(2);
  await context.close();
}

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`all checks passing; shots in ${OUT}`);
