#!/usr/bin/env node
/**
 * #604 (docs/screenshots/604): on touch, in a run, an item slot's square at the top right is there only while the
 * slot holds at least one item (GAME DESIGN, Controls → "An empty item slot on touch", ruled on #602;
 * docs/design/controls.md §6). Before, a slot never filled drew an empty square and a used-up one kept its square.
 *
 * One new account on an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3), a run of seed `SEED` held on
 * tick `HOLD_TICK`, three frames:
 *
 * 1. `01-both-empty`: the account holds no Ration, so both slots were never filled.
 * 2. `02-one-held`: one Ration granted and given to the first slot, the same run again: slot 1 holds one.
 * 3. `03-last-used`: a finger taps slot 1's square in that run, which is let run until the Ration is used and held
 *    again: slot 1 is used up.
 *
 * Each frame is saved whole, with a crop of the top right (the gear and the two slots' places) and one of the health
 * panel, top left (`-topright`, `-health`; shot px as they are, 4 to a UI px).
 *
 * What it checks (it prints each and exits 1 after the shots are saved if a check fails). Each frame is shot as
 * played, with the touch layer hidden, and as played again (the frame is at rest when the first and the last agree
 * on the three squares' places):
 *
 * - the sim's slots hold what the frame is meant to show;
 * - per slot, the pixels of its place (its rectangle and the shadow's row): where the square should be, they differ
 *   from the shot without the layer; where it should not, none does, and the layer's `drawnRect` is null;
 * - the gear is drawn, and the gear and both slots' places are the same in all three frames;
 * - a finger put down on each slot's place: a square that is there holds it, a place with no square does not (the
 *   finger is on no control), and the sim's slots are as they were after it;
 * - the health panel differs from frame to frame (the Ration carried, then gone); it also prints, as a reading and
 *   not a check, whether the panel after the last one is used differs from the panel with both slots never filled.
 *
 * `STAGE=before` names the shots `before-…` and expects both squares in every frame: only for the record of the
 * game as it was before #604 (run on that code). The default, `after`, expects the ruling.
 *
 * Needs the dev stack running on a Postgres the `inv:grant` CLI reaches (`DATABASE_URL`; `pnpm dev`). It registers
 * one new account each time (a dev server takes ten an hour).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-604.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-604` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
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

/** The run's seed and the tick it is held on (docs/screenshots/598's: a quiet first room). */
const SEED = 591;
const HOLD_TICK = 60;
const PHONE = { width: 844, height: 390 };
const SLOTS = ['item1', 'item2'];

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

/** The run now: the tick, the sim's two slots, and what the touch layer and the health panel say of them. */
const runNow = (page) =>
  page.evaluate(() => {
    const s = window.__iot.scene();
    if (!s) return null;
    const st = s.session.state;
    const t = s.touch;
    const canvas = s.game.canvas;
    const r = canvas.getBoundingClientRect();
    const place = (id) => t.input.layout.controls.find((c) => c.id === id)?.rect ?? null;
    return {
      tick: st.tick,
      items: st.player.items.map((i) => ({ id: i.id, count: i.count })),
      device: window.__iot.device(),
      places: { gear: place('gear'), item1: place('item1'), item2: place('item2') },
      drawn: { gear: t.drawnRect('gear'), item1: t.drawnRect('item1'), item2: t.drawnRect('item2') },
      held: { item1: t.input.held('item1'), item2: t.input.held('item2') },
      health: s.hud.panelRects().tl,
      zU: s.uiFit.zU,
      cam: { x: s.uiCam.x, y: s.uiCam.y, scrollX: s.uiCam.scrollX, scrollY: s.uiCam.scrollY },
      canvas: { w: canvas.width, h: canvas.height, left: r.left, top: r.top, cssW: r.width, cssH: r.height },
    };
  });

/** Hide or show everything the touch layer draws (its pictures by alpha: it shows them again every frame and never sets one). */
const setLayer = (page, on) =>
  page.evaluate((on) => {
    const t = window.__iot.scene().touch;
    t.g.setVisible(on);
    t.noteG.setVisible(on);
    for (const i of [...t.glyphs.values(), ...t.texts.values()]) i.setAlpha(on ? 1 : 0);
  }, on);

/** A UI rectangle's place on the page (CSS px), as the UI camera draws it. */
function cssRect(now, r) {
  const k = now.canvas.cssW / now.canvas.w;
  const x = now.canvas.left + (now.cam.x + (r.x - now.cam.scrollX) * now.zU) * k;
  const y = now.canvas.top + (now.cam.y + (r.y - now.cam.scrollY) * now.zU) * k;
  return { x, y, w: r.w * now.zU * k, h: r.h * now.zU * k };
}

/**
 * Reads the shots in a page of the browser (it decodes the PNGs). Per named rectangle (CSS px): how many shot px
 * differ between the frame as played and without the layer (`differ`), and between the first and the last shot as
 * played (`moved`). Per crop: the as-played shot's pixels there, as a PNG.
 */
async function readShots(bench, shots, rects, crops) {
  return bench.evaluate(
    async ({ shots, rects, crops, viewportW }) => {
      const load = async (b64) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { img, w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
      };
      const [played, hidden, again] = await Promise.all(shots.map(load));
      const k = played.w / viewportW;
      const box = (r) => {
        const x0 = Math.max(0, Math.round(r.x * k));
        const y0 = Math.max(0, Math.round(r.y * k));
        return { x0, y0, x1: Math.min(played.w, Math.round((r.x + r.w) * k)), y1: Math.min(played.h, Math.round((r.y + r.h) * k)) };
      };
      const same = (a, b, i) => a.d[i] === b.d[i] && a.d[i + 1] === b.d[i + 1] && a.d[i + 2] === b.d[i + 2];
      const out = { rects: {}, crops: {} };
      for (const [name, r] of Object.entries(rects)) {
        const { x0, y0, x1, y1 } = box(r);
        let differ = 0;
        let moved = 0;
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const i = (y * played.w + x) * 4;
            if (!same(played, hidden, i)) differ++;
            if (!same(played, again, i)) moved++;
          }
        out.rects[name] = { differ, moved, px: (x1 - x0) * (y1 - y0) };
      }
      for (const [name, r] of Object.entries(crops)) {
        const { x0, y0, x1, y1 } = box(r);
        const crop = new OffscreenCanvas(x1 - x0, y1 - y0);
        crop.getContext('2d').drawImage(played.img, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
        const bytes = new Uint8Array(await (await crop.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let s = '';
        for (const byte of bytes) s += String.fromCharCode(byte);
        out.crops[name] = btoa(s);
      }
      return out;
    },
    { shots: shots.map((s) => s.toString('base64')), rects, crops, viewportW: PHONE.width },
  );
}

/** How many shot px differ between two PNGs of the same size (the health panel, frame to frame). */
async function pngDiff(bench, a, b) {
  return bench.evaluate(
    async ([a, b]) => {
      const load = async (b64) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
      };
      const [p, q] = await Promise.all([load(a), load(b)]);
      if (p.w !== q.w || p.h !== q.h) return -1;
      let n = 0;
      for (let i = 0; i < p.d.length; i += 4) if (p.d[i] !== q.d[i] || p.d[i + 1] !== q.d[i + 1] || p.d[i + 2] !== q.d[i + 2]) n++;
      return n;
    },
    [a, b],
  );
}

/** A slot's place with its shadow's row and the pressed button's 1 px down and right. */
const withShadow = (r) => ({ x: r.x, y: r.y, w: r.w + 1, h: r.h + 2 });
const sameRect = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One held frame: shot, cropped and checked. `want` is the sim's two counts the frame is meant to show. Tries again
 * while something on the squares' places moved between the first shot and the last. Answers the frame's state and
 * its health crop.
 */
async function shoot(page, bench, base, want) {
  for (let attempt = 1; ; attempt++) {
    await frames(page, 4);
    const now = await runNow(page);
    const played = await page.screenshot();
    await setLayer(page, false);
    await frames(page, 3);
    const hidden = await page.screenshot();
    await setLayer(page, true);
    await frames(page, 3);
    const again = await page.screenshot();
    const rects = Object.fromEntries(['gear', ...SLOTS].map((id) => [id, cssRect(now, withShadow(now.places[id]))]));
    const all = ['gear', ...SLOTS].map((id) => now.places[id]);
    const x0 = Math.min(...all.map((r) => r.x)) - 6;
    const y1 = Math.max(...all.map((r) => r.y + r.h)) + 8;
    const x1 = Math.max(...all.map((r) => r.x + r.w)) + 6;
    const crops = { topright: cssRect(now, { x: x0, y: 0, w: x1 - x0, h: y1 }), health: cssRect(now, { x: now.health.x - 2, y: now.health.y - 2, w: now.health.w + 4, h: now.health.h + 4 }) };
    const got = await readShots(bench, [played, hidden, again], rects, crops);
    const moved = Object.values(got.rects).reduce((n, r) => n + r.moved, 0);
    if (moved > 0 && attempt < 8) {
      console.log(`  (${moved} px on the squares' places moved while the frame was shot; again)`);
      continue;
    }
    writeFileSync(join(OUT, `${base}.png`), played);
    for (const [name, b64] of Object.entries(got.crops)) writeFileSync(join(OUT, `${base}-${name}.png`), Buffer.from(b64, 'base64'));
    console.log(`  ${base}.png, -topright, -health  (${now.device}; tick ${now.tick}; one UI px is ${now.zU} canvas px)`);
    check(moved === 0, `the frame is at rest: no pixel on the squares' places differs between the first and the last shot (${moved})`);
    check(now.items.map((i) => i.count).join(',') === want.join(','), `the sim's slots hold ${want.join(' and ')}: ${JSON.stringify(now.items)}`);
    check(got.rects.gear.differ > 0 && now.drawn.gear !== null, `the gear is drawn (${got.rects.gear.differ} of ${got.rects.gear.px} shot px are the layer's)`);
    SLOTS.forEach((id, i) => {
      const r = got.rects[id];
      const square = STAGE === 'before' || want[i] > 0;
      if (square) check(r.differ > 0 && now.drawn[id] !== null, `${id} (holds ${want[i]}): its square is drawn (${r.differ} of ${r.px} shot px on its place are the layer's)`);
      else check(r.differ === 0 && now.drawn[id] === null, `${id} (holds 0): no square; its place is the frame without the layer (${r.differ} of ${r.px} shot px differ) and in no drawn rectangle (${JSON.stringify(now.drawn[id])})`);
    });
    return { now, health: got.crops.health };
  }
}

/**
 * A finger down on a slot's place, held, read, lifted (through CDP, so the browser makes its pointer events). The
 * run is held, so nothing is sampled meanwhile; the press a shown square latches is dropped afterwards (`cancelAll`),
 * so the probe never uses an item.
 */
async function probe(page, cdp, now, id, wantHeld) {
  const r = cssRect(now, now.places[id]);
  const point = { id: 5, x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2), radiusX: 4, radiusY: 4, force: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await frames(page, 2);
  const down = await runNow(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 2);
  await page.evaluate(() => window.__iot.scene().touch.input.cancelAll());
  const up = await runNow(page);
  check(down.held[id] === wantHeld, wantHeld ? `a finger on ${id}'s square holds it` : `a finger where ${id}'s square would be is on no control`);
  check(JSON.stringify(up.items) === JSON.stringify(now.items) && up.tick === now.tick, `the sim's slots and tick are as they were after it`);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
// Always a new account: the first frame needs a pack with no Ration.
const account = accountFor('slot', { env: {} });
const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const page = await context.newPage();
const bench = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.bringToFront();
const cdp = await context.newCDPSession(page);

/** The start screen as a touch player: a tap through CDP makes touch the device. */
async function toStart() {
  await page.reload();
  await waitScene(page, 'start');
  await sleep(600);
  const point = { id: 9, x: 20, y: 20, radiusX: 4, radiusY: 4, force: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
  check((await page.evaluate(() => window.__iot.device())) === 'touch', 'the active device is touch');
}
async function heldRun() {
  await page.evaluate(({ seed, stop }) => window.__iot.startRun(seed, 'hookblade', undefined, undefined, { speed: 1, hold: (st) => st.tick >= stop }), { seed: SEED, stop: HOLD_TICK });
  await until(() => runNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
  await sleep(1500);
}

console.log(`touch, an emulated phone, ${PHONE.width} x ${PHONE.height} CSS px at 3 (${STAGE}):`);
await page.goto(BASE);
await waitScene(page, 'account');
await openAccount(page, account, [KINDLED]);

console.log('both slots never filled:');
await toStart();
await heldRun();
const empty = await shoot(page, bench, `${STAGE}-01-both-empty`, [0, 0]);
for (const id of SLOTS) await probe(page, cdp, empty.now, id, STAGE === 'before');

console.log('one Ration, given to the first slot:');
{
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', '--', account.username, 'ration', '1', 'pack'], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${out.trim().split('\n')[0]}`);
  const status = await page.evaluate(async () => (await fetch('/api/inventory/slot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot: 0, itemId: 'ration' }) })).status);
  if (status !== 200) throw new Error(`the slot was not given the Ration: ${status}`);
}
await toStart();
await heldRun();
const one = await shoot(page, bench, `${STAGE}-02-one-held`, [1, 0]);
await probe(page, cdp, one.now, 'item1', true);
await probe(page, cdp, one.now, 'item2', STAGE === 'before');

console.log('the last one used (a tap on its square, the run let go until the Ration is used, then held):');
{
  const r = cssRect(one.now, one.now.places.item1);
  const point = { id: 6, x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2), radiusX: 4, radiusY: 4, force: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await frames(page, 2);
  await page.evaluate(() => window.__iot.setHold((st) => st.player.items[0].count === 0));
  const used = await until(() => runNow(page), (s) => s.items[0].count === 0, 'the Ration used');
  // The finger was still down as the last one went: where the ruling is silent, the square goes under it (controls.md §6).
  await frames(page, 2);
  const under = await runNow(page);
  if (STAGE === 'after') check(under.drawn.item1 === null && under.held.item1 === true, `with the finger still down the square is gone (tick ${used.tick}); the finger stays that control's until it lifts`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(1500);
}
const last = await shoot(page, bench, `${STAGE}-03-last-used`, [0, 0]);
await probe(page, cdp, last.now, 'item1', STAGE === 'before');

console.log('across the three frames:');
check(
  [one, last].every((f) => ['gear', ...SLOTS].every((id) => sameRect(f.now.places[id], empty.now.places[id]))),
  `the gear and both slots keep their places: ${['gear', ...SLOTS].map((id) => `${id} ${JSON.stringify(empty.now.places[id])}`).join(', ')}`,
);
const d12 = await pngDiff(bench, empty.health, one.health);
const d23 = await pngDiff(bench, one.health, last.health);
check(d12 > 0, `the health panel shows the Ration carried: ${d12} shot px differ between both-empty and one-held`);
check(d23 > 0, `the health panel's slot changes when the last one is used: ${d23} shot px differ between one-held and last-used`);
// Not a check, a reading: the sim clears a used-up slot's id, so the panel may draw it as it draws a slot never filled.
const d13 = await pngDiff(bench, empty.health, last.health);
console.log(`  read: the health panel, both-empty against last-used: ${d13} shot px differ${d13 === 0 ? ' (a used-up slot is drawn as one never filled)' : ''}`);

await context.close();
await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`all checks passing; shots in ${OUT}`);
