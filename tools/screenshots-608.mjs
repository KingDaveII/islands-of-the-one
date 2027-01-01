#!/usr/bin/env node
/**
 * #608 (docs/screenshots/608): in a run's health panel (top left) a consumable slot's frame is lit while its Ration
 * heals: the slot that was eaten from, its last Ration included, and no other slot (GAME DESIGN, The Ration → "What
 * the player reads", #607; `apps/client/src/game/healSlots.ts`). Before, the frame lit on every slot that still held
 * Rations while any heal ran, so the last Ration lit none and Rations in both slots lit both.
 *
 * One new account, keyboard, a 960 x 540 window at 2 device px per CSS px, runs of seed `SEED` held on tick
 * `HOLD_TICK`; the Rations are eaten with the keyboard's own keys (Q, slot 1; F, slot 2), and each frame is held
 * `INTO_HEAL` ticks into the heal:
 *
 * 1. `01-last-ration`: one Ration in slot 1, eaten: slot 1 is used up and its heal runs.
 * 2. `02-heal-over`: the same run let go until that heal has ended.
 * 3. `03-one-of-two`: five Rations in each slot, one eaten from slot 2: both slots still hold Rations.
 * 4. `04-both-eaten`: the same run, one more eaten from slot 1 while slot 2's still heals.
 *
 * Each frame is saved whole and as a crop of the health panel (`-health`; shot px as they are, 4 to a UI px).
 *
 * What it checks (it prints each and exits 1 after the shots are saved if a check fails):
 *
 * - the sim's slots hold what the frame is meant to show, the heal runs (or is over) and the run is still playing;
 * - per slot, read off the shot: the slot's corner is the outline's colour (so the slot is where the script thinks),
 *   and the 34 UI px of its frame's top row and left column are one palette token: `spark-amber` (the focus colour)
 *   where the frame should be lit, else `hollow-dusk` on a slot that holds some and `hollow-below` on an empty one.
 *
 * `STAGE=before` names the shots `before-…` and expects the old rule (a frame lit on every slot that holds Rations
 * while a heal runs): only for the record of the game as it was before #608 (run on that code).
 *
 * Needs the dev stack running on a Postgres the `inv:grant` CLI reaches (`DATABASE_URL`; `pnpm dev`): it reads the
 * HUD's layout numbers from the dev server's own module. It registers one new account each time (a dev server takes
 * ten an hour).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-608.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-608` (git-ignored; tools/lib/shots-dir.mjs).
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
const tokenOf = (hex) => Object.entries(TOKENS).find(([, c]) => c.toLowerCase() === hex)?.[0] ?? `no token (${hex})`;

/** The run's seed and the tick it is held on (docs/screenshots/598's: a quiet first room). */
const SEED = 591;
const HOLD_TICK = 60;
/** A frame is held this many ticks into the heal it shows, and this many after one has ended. */
const INTO_HEAL = 30;
const WINDOW = { width: 960, height: 540 };
const DEVICE_SCALE = 2;
const KEYS = ['q', 'f'];

const failed = [];
function check(ok, what) {
  console.log(`  ${ok ? 'ok' : 'NOT ok'}: ${what}`);
  if (!ok) failed.push(what);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(read, pred, what, tries = 400, every = 50) {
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

/** The run now: the tick, the sim's slots and heal, and where the health panel and its two item slots are (UI px). */
const runNow = (page) =>
  page.evaluate(async () => {
    const s = window.__iot.scene();
    if (!s?.session || !s.hud) return null;
    // The dev server's own module: the numbers `hud.ts` lays the panel out by.
    const H = await import('/src/game/runHud.ts');
    const st = s.session.state;
    const p = st.player;
    const canvas = s.game.canvas;
    const r = canvas.getBoundingClientRect();
    const tl = s.hud.panelRects().tl;
    // As hud.ts `draw`: the dodge slot, half its key hint, then the item slots on the row under the health bar.
    const x0 = tl.x + H.RUN_HUD_PAD + H.RUN_HUD_SMALL + 3 + Math.round(s.hud.dodgeKey.width / 2) + 6;
    const y0 = tl.y + H.RUN_HUD_PAD + 11;
    return {
      tick: st.tick,
      status: st.status,
      hp: p.hp,
      healLeft: p.healLeft,
      healTicks: s.session.run.params.consumables.kinds.find((k) => k.id === 'ration')?.duration ?? -1,
      items: p.items.map((i) => ({ id: i.id, count: i.count })),
      device: window.__iot.device(),
      health: tl,
      slots: p.items.map((_, i) => ({ x: x0 + i * (H.RUN_HUD_ITEM + H.RUN_HUD_SLOT_GAP + 2), y: y0, w: H.RUN_HUD_ITEM, h: H.RUN_HUD_ITEM })),
      zU: s.uiFit.zU,
      cam: { x: s.uiCam.x, y: s.uiCam.y, scrollX: s.uiCam.scrollX, scrollY: s.uiCam.scrollY },
      canvas: { w: canvas.width, h: canvas.height, left: r.left, top: r.top, cssW: r.width, cssH: r.height },
    };
  });

/** A UI point's place on the shot (shot px), as the UI camera draws it. */
function shotPoint(now, x, y) {
  const k = (now.canvas.cssW / now.canvas.w) * DEVICE_SCALE;
  return {
    x: Math.floor((now.canvas.left * DEVICE_SCALE) + (now.cam.x + (x - now.cam.scrollX) * now.zU) * k),
    y: Math.floor((now.canvas.top * DEVICE_SCALE) + (now.cam.y + (y - now.cam.scrollY) * now.zU) * k),
  };
}

/** Reads a shot in a page of the browser (it decodes the PNG): the colour at each point, and the crop as a PNG. */
async function readShot(bench, shot, points, crop) {
  return bench.evaluate(
    async ({ shot, points, crop }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data;
      const hex = (p) => {
        const i = (p.y * img.width + p.x) * 4;
        return `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      };
      const w = crop.x1 - crop.x0;
      const h = crop.y1 - crop.y0;
      const out = new OffscreenCanvas(w, h);
      out.getContext('2d').drawImage(img, crop.x0, crop.y0, w, h, 0, 0, w, h);
      const bytes = new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (const byte of bytes) s += String.fromCharCode(byte);
      return { colours: points.map(hex), crop: btoa(s) };
    },
    { shot: shot.toString('base64'), points, crop },
  );
}

/**
 * One held frame: shot, cropped and checked. `want` is the sim's two counts and `lit` the slots whose frame should
 * be in the focus colour.
 */
async function shoot(page, bench, base, want, lit, healing) {
  await sleep(1200);
  await frames(page, 4);
  const now = await runNow(page);
  const shot = await page.screenshot();
  // Per slot: its corner (the outline), then the middle of each UI px of the frame's top row and left column
  // (the count's backing covers the frame's bottom right, so those two sides are left out).
  const points = [];
  for (const r of now.slots) {
    points.push(shotPoint(now, r.x + 0.5, r.y + 0.5));
    for (let k = 1; k < r.w - 1; k++) points.push(shotPoint(now, r.x + k + 0.5, r.y + 1.5));
    for (let k = 2; k < r.h - 2; k++) points.push(shotPoint(now, r.x + 1.5, r.y + k + 0.5));
  }
  const per = points.length / now.slots.length;
  const a = shotPoint(now, now.health.x - 2, now.health.y - 2);
  const b = shotPoint(now, now.health.x + now.health.w + 2, now.health.y + now.health.h + 2);
  const got = await readShot(bench, shot, points, { x0: a.x, y0: a.y, x1: b.x, y1: b.y });
  writeFileSync(join(OUT, `${base}.png`), shot);
  writeFileSync(join(OUT, `${base}-health.png`), Buffer.from(got.crop, 'base64'));
  console.log(`  ${base}.png, -health  (${now.device}; tick ${now.tick}; heal left ${now.healLeft} of ${now.healTicks} ticks; hp ${now.hp}; one UI px is ${now.zU} canvas px)`);
  check(now.status === 'playing', `the run is still playing (${now.status})`);
  check(now.items.map((i) => i.count).join(',') === want.join(','), `the sim's slots hold ${want.join(' and ')}: ${JSON.stringify(now.items)}`);
  check(healing ? now.healLeft > 0 : now.healLeft === 0, healing ? `a heal runs (${now.healLeft} ticks left)` : 'no heal runs');
  now.slots.forEach((_, i) => {
    const mine = got.colours.slice(i * per, (i + 1) * per).map(tokenOf);
    const frame = [...new Set(mine.slice(1))];
    const wantFrame = lit.includes(i) ? 'spark-amber' : want[i] > 0 ? 'hollow-dusk' : 'hollow-below';
    check(mine[0] === 'dream-night', `slot ${i + 1}: its corner is the outline (${mine[0]})`);
    check(frame.length === 1 && frame[0] === wantFrame, `slot ${i + 1} (holds ${want[i]}): its frame is ${wantFrame}${lit.includes(i) ? ', lit' : ', not lit'} (read: ${frame.join(', ')}; ${per - 1} UI px)`);
  });
  return now;
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
// Always a new account: the first frame needs a pack with exactly one Ration.
const account = accountFor('heal', { env: {} });
const context = await browser.newContext({ viewport: WINDOW, deviceScaleFactor: DEVICE_SCALE });
const page = await context.newPage();
const bench = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.bringToFront();

function grant(n) {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', '--', account.username, 'ration', String(n), 'pack'], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${out.trim().split('\n')[0]}`);
}
async function giveSlot(slot) {
  const status = await page.evaluate(async (slot) => (await fetch('/api/inventory/slot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot, itemId: 'ration' }) })).status, slot);
  if (status !== 200) throw new Error(`slot ${slot + 1} was not given the Ration: ${status}`);
}
async function heldRun() {
  await page.reload();
  await waitScene(page, 'start');
  await sleep(600);
  await page.evaluate(({ seed, stop }) => window.__iot.startRun(seed, 'hookblade', undefined, undefined, { speed: 1, hold: (st) => st.tick >= stop }), { seed: SEED, stop: HOLD_TICK });
  return until(() => runNow(page), (s) => s.tick >= HOLD_TICK, 'the run held');
}
/** Press a slot's key, let the run go until that slot holds `count` and the heal is `INTO_HEAL` ticks in, hold it there. */
async function eat(slot, count) {
  await page.keyboard.down(KEYS[slot]);
  await frames(page, 2);
  await page.evaluate(
    ({ slot, count, into }) => {
      const s = window.__iot.scene();
      const all = s.session.run.params.consumables.kinds.find((k) => k.id === 'ration').duration;
      window.__iot.setHold((st) => st.player.items[slot].count === count && st.player.healLeft <= all - into);
    },
    { slot, count, into: INTO_HEAL },
  );
  await until(() => runNow(page), (s) => s.items[slot].count === count && s.healLeft <= s.healTicks - INTO_HEAL, `slot ${slot + 1} eaten from`);
  await page.keyboard.up(KEYS[slot]);
}

console.log(`keyboard, ${WINDOW.width} x ${WINDOW.height} CSS px at ${DEVICE_SCALE} (${STAGE}):`);
await page.goto(BASE);
await waitScene(page, 'account');
await openAccount(page, account, [KINDLED]);
const before = STAGE === 'before';

console.log('the last Ration of slot 1, eaten:');
grant(1);
await giveSlot(0);
{
  const start = await heldRun();
  check(start.items.map((i) => i.count).join(',') === '1,0', `the run starts with 1 and 0: ${JSON.stringify(start.items)}`);
}
await eat(0, 0);
// Before #608 a used-up slot lit nothing: its id is cleared, and the old rule read the id.
await shoot(page, bench, `${STAGE}-01-last-ration`, [0, 0], before ? [] : [0], true);

console.log('that heal over:');
await page.evaluate((after) => {
  let ended = -1;
  window.__iot.setHold((st) => {
    if (st.player.healLeft === 0 && ended < 0) ended = st.tick;
    return ended >= 0 && st.tick >= ended + after;
  });
}, INTO_HEAL);
await until(() => runNow(page), (s) => s.healLeft === 0 || s.status !== 'playing', 'the heal over', 600);
await sleep(INTO_HEAL * 17 + 300);
await shoot(page, bench, `${STAGE}-02-heal-over`, [0, 0], [], false);

console.log('five Rations in each slot, one eaten from slot 2:');
grant(12);
await giveSlot(1);
{
  const start = await heldRun();
  check(start.items.map((i) => i.count).join(',') === '5,5', `the run starts with 5 and 5: ${JSON.stringify(start.items)}`);
}
await eat(1, 4);
// Before #608 every slot that held Rations lit while a heal ran.
await shoot(page, bench, `${STAGE}-03-one-of-two`, [5, 4], before ? [0, 1] : [1], true);

console.log('one more eaten from slot 1 while that heal runs:');
await eat(0, 4);
await shoot(page, bench, `${STAGE}-04-both-eaten`, [4, 4], [0, 1], true);

await context.close();
await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`all checks passing; shots in ${OUT}`);
