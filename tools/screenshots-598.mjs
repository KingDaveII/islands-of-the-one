#!/usr/bin/env node
/**
 * #598 (docs/screenshots/598): the touch layer's square buttons (the gear, the two item slots) show the world
 * through every other pixel of their face (docs/design/readability.md §3, ART on #596). Before, an unpressed
 * square's drop shadow was filled under the whole button, so the face's open pixels were `dream-night`; now the
 * shadow is only the pixels that show outside the button (`squareShadow`, apps/client/src/game/touchLayout.ts).
 *
 * Three held frames on one account (a Ration in the first item slot, so one slot has content and one is empty):
 *
 * 1. `touch-run`: an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3), a run of seed `SEED` held on
 *    tick `HOLD_TICK`: the touch gear and the two item slots, a Husk behind the slots.
 * 2. `pointer-run`: a 1280 x 720 window with a mouse, the same run and tick: the pointer gear by the room counter.
 * 3. `pointer-holding`: the same window on the holding: the pointer gear by the purse.
 *
 * What it reads off the shots (it prints each and exits 1 after the shots are saved if a check fails). For every
 * square that shows, the same frame is shot four times: as played, with the layer's own drawing hidden (the
 * button's picture, the glyph or the item's icon, still up), with that picture filled in one colour no token has
 * (where the picture is), and with the picture hidden too (what is behind the button). The frame counts as at rest
 * when a last shot, as played again, has the same pixels on the button.
 * Then, per pixel of the face (the button less its outline and bevel, 2 px in), read at its middle:
 *
 * - the open half, `(x + y)` odd on the UI grid: after #598 each one is the pixel of the shot without the layer's
 *   drawing (what is behind, or the button's own picture over it); before, it is `dream-night`;
 * - the closed half: `hollow-deep` wherever the button's picture does not cover it;
 * - the shadow: the row under the button and the two bottom corner pixels are `dream-night`.
 *
 * The pixels under an item's count (its dark box is the layer's own drawing) are left out of the face.
 * `-4x` is a crop round the button, each shot px drawn 4 x 4.
 *
 * `STAGE=before` names the shots `before-…` and expects the open half closed: only for the record of the game as it
 * was before #598 (run on that code). The default, `after`, expects it open.
 *
 * Needs the dev stack running on a Postgres the `inv:grant` CLI reaches (`DATABASE_URL`; `pnpm dev`). `ACCOUNT=<name>`
 * plays on the account an earlier run made (tools/lib/account.mjs) and grants nothing.
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-598.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-598` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { accountFor, KINDLED, openAccount } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const STAGE = process.env.STAGE === 'before' ? 'before' : 'after';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/palette.json'), 'utf8')).tokens;
const NIGHT = TOKENS['dream-night'].toLowerCase();
const DEEP = TOKENS['hollow-deep'].toLowerCase();
const tokenOf = (hex) => Object.entries(TOKENS).find(([, c]) => c.toLowerCase() === hex)?.[0] ?? 'no token';

/** The run's seed and the tick it is held on: on the phone a Husk stands behind the item slots (docs/screenshots/591). */
const SEED = 591;
const HOLD_TICK = 60;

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
const frames = (page, n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(n);
      }),
    n,
  );
const waitScene = (page, key) => page.waitForFunction((key) => window.__iot?.game.scene.isActive(key), key, { timeout: 60000 });
const sceneOf = (key) => (key === 'holding' ? 'holding' : 'game');

/**
 * The square controls that show now, with what is needed to find them on a shot: the rectangle (UI px), the dark
 * box under a count if one is up, the UI camera's zoom and the canvas's place on the page.
 */
const squaresNow = (page, key) =>
  page.evaluate((key) => {
    const s = window.__iot.game.scene.getScene(key);
    const t = s.touch;
    const canvas = s.game.canvas;
    const r = canvas.getBoundingClientRect();
    const controls = t.input.layout.controls
      .filter((c) => c.shape === 'square' && t.showing(c.id))
      .map((c) => {
        const text = t.texts.get(c.id);
        const count = text && text.visible ? { x: text.x - 1, y: text.y - 1, w: Math.round(text.width) + 2, h: 9 } : null;
        return { id: c.id, rect: c.rect, count, picture: t.glyphs.get(c.id)?.visible === true, pressed: t.input.held(c.id) };
      });
    return {
      controls,
      device: window.__iot.device(),
      zU: s.uiFit.zU,
      cam: { x: s.uiCam.x, y: s.uiCam.y, scrollX: s.uiCam.scrollX, scrollY: s.uiCam.scrollY },
      canvas: { w: canvas.width, h: canvas.height, left: r.left, top: r.top, cssW: r.width, cssH: r.height },
    };
  }, key);

/** A colour no palette token has: the pictures are filled with it for the shot that says where they are. */
const MASK = '#ff00ff';
/**
 * Hide or show the layer's own drawing (`drawing`) and the buttons' pictures and numbers (`pictures`: `true`,
 * `false`, or `'mask'`: the glyphs and icons filled with `MASK`).
 */
const setLayer = (page, key, drawing, pictures) =>
  page.evaluate(
    ({ key, drawing, pictures }) => {
      const t = window.__iot.game.scene.getScene(key).touch;
      t.g.setVisible(drawing);
      // The layer shows its pictures again every frame, so they are hidden by alpha (it never sets one).
      for (const i of [...t.glyphs.values(), ...t.texts.values()]) i.setAlpha(pictures === false ? 0 : 1);
      // The glyphs and icons carry no tint of their own, so clearing it afterwards leaves them as they were.
      for (const i of t.glyphs.values()) {
        if (pictures === 'mask') i.setTintFill(0xff00ff);
        else i.clearTint();
      }
    },
    { key, drawing, pictures },
  );

/** Reads the face, the shadow and the crops off the shots, in a page of the browser (it decodes the PNGs). */
async function readShots(bench, shots, now, viewportW, zoom = 4) {
  return bench.evaluate(
    async ({ shots, now, viewportW, zoom, deep, mask }) => {
      const load = async (b64) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { img, w: img.width, d: g.getImageData(0, 0, img.width, img.height).data };
      };
      const [played, noDrawing, masked, behind, again] = await Promise.all(shots.map(load));
      const k = played.w / viewportW;
      // The middle of a UI px on the shot: UI px to canvas px (the UI camera), to the page, to the shot.
      const at = (ux, uy) => {
        const cx = now.cam.x + (ux + 0.5 - now.cam.scrollX) * now.zU;
        const cy = now.cam.y + (uy + 0.5 - now.cam.scrollY) * now.zU;
        return { x: Math.floor((now.canvas.left + (cx * now.canvas.cssW) / now.canvas.w) * k), y: Math.floor((now.canvas.top + (cy * now.canvas.cssH) / now.canvas.h) * k) };
      };
      const hex = (s, p) => {
        const i = (p.y * s.w + p.x) * 4;
        return `#${[s.d[i], s.d[i + 1], s.d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      };
      const tally = (m, key) => m.set(key, (m.get(key) ?? 0) + 1);
      const list = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
      const out = [];
      for (const c of now.controls) {
        const { x, y, w, h } = c.rect;
        const inCount = (ux, uy) => c.count !== null && ux >= c.count.x && ux < c.count.x + c.count.w && uy >= c.count.y && uy < c.count.y + c.count.h;
        const r = { id: c.id, open: 0, openShows: 0, openBare: 0, openNight: 0, closed: 0, closedBare: 0, closedDeep: 0, closedPicture: 0, moved: 0, bareBehind: new Map(), openColours: new Map(), shadow: new Map() };
        for (let uy = y; uy < y + h + 1; uy++)
          for (let ux = x; ux < x + w; ux++) if (hex(played, at(ux, uy)) !== hex(again, at(ux, uy))) r.moved++;
        for (let uy = y + 2; uy < y + h - 2; uy++) {
          for (let ux = x + 2; ux < x + w - 2; ux++) {
            if (inCount(ux, uy)) continue;
            const p = at(ux, uy);
            const a = hex(played, p);
            const bare = hex(masked, p) !== mask;
            if ((ux + uy) & 1) {
              r.open++;
              if (a === hex(noDrawing, p)) r.openShows++;
              if (bare) {
                r.openBare++;
                tally(r.bareBehind, hex(behind, p));
                tally(r.openColours, a);
              }
            } else {
              r.closed++;
              if (bare) {
                r.closedBare++;
                if (a === deep) r.closedDeep++;
              } else if (a === hex(noDrawing, p)) r.closedPicture++;
            }
          }
        }
        // The shadow: the row under the button and the two bottom corner pixels.
        for (let ux = x + 1; ux < x + w - 1; ux++) tally(r.shadow, hex(played, at(ux, y + h)));
        tally(r.shadow, hex(played, at(x, y + h - 1)));
        tally(r.shadow, hex(played, at(x + w - 1, y + h - 1)));
        // The crop: the button and 10 UI px round it, each shot px `zoom` x `zoom`.
        const a0 = at(x - 10, y - 10);
        const a1 = at(x + w + 10, y + h + 11);
        const x0 = Math.max(0, a0.x);
        const y0 = Math.max(0, a0.y);
        const cw = Math.min(played.w, a1.x) - x0;
        const ch = Math.min(played.img.height, a1.y) - y0;
        const crop = new OffscreenCanvas(cw * zoom, ch * zoom);
        const cg = crop.getContext('2d');
        cg.imageSmoothingEnabled = false;
        cg.drawImage(played.img, x0, y0, cw, ch, 0, 0, crop.width, crop.height);
        const bytes = new Uint8Array(await (await crop.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let s = '';
        for (const byte of bytes) s += String.fromCharCode(byte);
        out.push({ ...r, bareBehind: list(r.bareBehind), openColours: list(r.openColours), shadow: list(r.shadow), crop: btoa(s) });
      }
      return out;
    },
    { shots: shots.map((s) => s.toString('base64')), now, viewportW, zoom, deep: DEEP, mask: MASK },
  );
}

/**
 * One held frame: the four shots, the crops, the counts printed and checked. `key` is the scene's key. Tries again
 * while something on a button moved between the first shot and the last (an idle frame, a drifting mote).
 */
async function shoot(page, bench, key, base, viewportW) {
  const names = (m) => m.map(([c, n]) => `${c} (${tokenOf(c)}) x${n}`).join(', ') || 'none';
  for (let attempt = 1; ; attempt++) {
    await frames(page, 4);
    const now = await squaresNow(page, key);
    const played = await page.screenshot();
    await setLayer(page, key, false, true);
    await frames(page, 3);
    const noDrawing = await page.screenshot();
    await setLayer(page, key, false, 'mask');
    await frames(page, 3);
    const masked = await page.screenshot();
    await setLayer(page, key, false, false);
    await frames(page, 3);
    const behind = await page.screenshot();
    await setLayer(page, key, true, true);
    await frames(page, 3);
    const again = await page.screenshot();
    const got = await readShots(bench, [played, noDrawing, masked, behind, again], now, viewportW);
    const moved = got.reduce((n, r) => n + r.moved, 0);
    if (moved > 0 && attempt < 8) {
      console.log(`  (${moved} px on the buttons moved while the frame was shot; again)`);
      continue;
    }
    writeFileSync(join(OUT, `${base}.png`), played);
    console.log(`  ${base}.png  (${now.device}; one UI px is ${now.zU} canvas px)`);
    check(moved === 0, `the frame is at rest: no pixel on a button differs between the first and the last shot (${moved})`);
    check(now.controls.length > 0 && now.controls.every((c) => !c.pressed), `squares showing, none pressed: ${now.controls.map((c) => `${c.id} ${c.rect.w}x${c.rect.h}${c.picture ? ' with its picture' : ' empty'}${c.count ? ' and a count' : ''}`).join(', ')}`);
    for (const r of got) {
      writeFileSync(join(OUT, `${base}-${r.id}-4x.png`), Buffer.from(r.crop, 'base64'));
      console.log(`  ${base}-${r.id}-4x.png`);
      console.log(`    ${r.id}: behind the open half where no picture covers it: ${names(r.bareBehind)}`);
      console.log(`    ${r.id}: the open half as played there: ${names(r.openColours)}`);
      if (STAGE === 'before') {
        const night = r.openColours.find(([c]) => c === NIGHT)?.[1] ?? 0;
        check(night === r.openBare, `before #598, ${r.id}: every open face pixel no picture covers is dream-night ${NIGHT} (${night} of ${r.openBare}); ${r.openShows} of all ${r.open} show what is behind`);
      } else {
        check(r.openShows === r.open, `${r.id}: every open face pixel is what is behind the button (${r.openShows} of ${r.open}; ${r.openBare} of them bare world, the rest under the button's picture)`);
      }
      check(r.closedDeep === r.closedBare && r.closedPicture === r.closed - r.closedBare && r.closed === r.open, `${r.id}: the other half is hollow-deep ${DEEP} wherever no picture covers it (${r.closedDeep} of ${r.closedBare}) and the picture where one does (${r.closedPicture} of ${r.closed - r.closedBare}); ${r.closed} closed, ${r.open} open`);
      check(r.shadow.length === 1 && r.shadow[0][0] === NIGHT, `${r.id}: the shadow under the button is dream-night: ${names(r.shadow)}`);
    }
    return { now, got };
  }
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const account = accountFor('glass');
const startRun = (page) =>
  page.evaluate(
    ({ seed, stop }) => window.__iot.startRun(seed, 'hookblade', undefined, undefined, { speed: 1, hold: (st) => st.tick >= stop }),
    { seed: SEED, stop: HOLD_TICK },
  );
const runNow = (page) =>
  page.evaluate(() => {
    const g = window.__iot.scene();
    if (!g) return null;
    const st = g.session.state;
    return { tick: st.tick, items: st.player.items, enemies: st.enemies?.length ?? null };
  });

console.log(`a mouse, 1280 x 720 (${STAGE}):`);
{
  const VIEW = { width: 1280, height: 720 };
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const bench = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.bringToFront();
  await page.goto(BASE);
  await waitScene(page, 'account');
  if (await openAccount(page, account, [KINDLED])) {
    // Three Rations in the pack and the first slot (Q, the touch layer's item 1) given them: a slot with content.
    const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', '--', account.username, 'ration', '3', 'pack'], { cwd: ROOT, encoding: 'utf8' });
    console.log(`  ${out.trim().split('\n')[0]}`);
    const status = await page.evaluate(async () => (await fetch('/api/inventory/slot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: 0, itemId: 'ration' }) })).status);
    if (status !== 200) throw new Error(`the slot was not given the Ration: ${status}`);
  }
  await page.reload();
  await waitScene(page, 'start');
  await page.mouse.move(400, 400);
  await page.mouse.move(420, 420);

  await startRun(page);
  await until(() => runNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
  await page.mouse.move(430, 430);
  await sleep(1500);
  await shoot(page, bench, sceneOf('game'), `${STAGE}-02-pointer-run`, VIEW.width);

  // The holding: leave the run's scene for the start screen, then in.
  await page.reload();
  await waitScene(page, 'start');
  await page.keyboard.press('Enter');
  await waitScene(page, 'holding');
  await until(() => page.evaluate(() => window.__iot.holding()), (h) => h.response !== null, 'the holding answered');
  await page.mouse.move(400, 500);
  await page.mouse.move(420, 520);
  await sleep(1500);
  await shoot(page, bench, sceneOf('holding'), `${STAGE}-03-pointer-holding`, VIEW.width);
  await context.close();
}

console.log(`touch, an emulated phone (${STAGE}):`);
{
  const PHONE = { width: 844, height: 390 };
  const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const bench = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.bringToFront();
  const cdp = await context.newCDPSession(page);
  await page.goto(BASE);
  await waitScene(page, 'account');
  await openAccount(page, { username: account.username, reuse: true });
  await page.reload();
  await waitScene(page, 'start');
  await sleep(600);
  // A tap through CDP, so the browser makes its pointer events and the device becomes touch.
  const point = { id: 9, x: 20, y: 20, radiusX: 4, radiusY: 4, force: 1 };
  await Promise.all([cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }), cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })]);
  await sleep(150);
  check((await page.evaluate(() => window.__iot.device())) === 'touch', 'the active device is touch');
  await startRun(page);
  const run = await until(() => runNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
  console.log(`  the run is held on tick ${run.tick}`);
  await sleep(1500);
  await shoot(page, bench, sceneOf('game'), `${STAGE}-01-touch-run`, PHONE.width);
  await context.close();
}

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`all checks passing; shots in ${OUT}`);
