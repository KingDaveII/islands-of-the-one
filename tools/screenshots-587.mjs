#!/usr/bin/env node
/**
 * #587 (docs/screenshots/587): the perfect dodge's slow-mo dim, seen in a run. The dim is one rectangle of
 * `hollow-deep` at 0.28 over the world view and under the HUD while the slow-mo runs (`SLOWMO_DIM_ALPHA` in
 * apps/client/src/scenes/GameScene.ts; docs/design/readability.md §2, "The client has two alphas"). Nothing of the
 * game is changed or staged: every run below is the sim's autopilot on a seed, and the seeds were picked because
 * the bot's perfect dodge there has something else on screen.
 *
 * Each run in `RUNS` is played signed out (no account, nothing sent to the server) with `startRun`'s
 * `playtest: { autopilot, speed, hold }` (`window.__iot`, CLAUDE.md → Playtesting):
 *
 * 1. at 8x speed to 120 ticks before the perfect dodge, where the hold stops it;
 * 2. there the page's clock is paused (Playwright's `page.clock`), the speed is set back to 1 and the hold is set to
 *    "the slow-mo is running". From here the script draws the game one frame at a time, 16 ms each, so the two
 *    seconds before the dodge play as they do for a player: the floaters, the hit flash and the telegraph's blink
 *    run on real time, and with a paused clock a frame stays as drawn while its shot is taken;
 * 3. the last frame before the dodge (the slow-mo not yet set) is the shot **without the dim**;
 * 4. the next frame takes the step of the perfect dodge, and the hold then keeps the run on that tick: the first
 *    frame of the slow-mo, the shot **with the dim**. A hit flash lasts two 60 Hz frames, so it is only ever on
 *    this frame;
 * 5. a run with `later` is drawn that many more frames, still held on the same tick (the real-time effects go on:
 *    the floaters rise, the telegraph blinks), for a second shot with the dim.
 *
 * What the script asserts, on every run (it prints each and exits 1 after the shots are saved if one fails):
 *
 * - the perfect dodge is on the tick named in `RUNS` (the run is the same on every machine; a change to the sim or
 *   its numbers moves it, and then the seeds are searched again);
 * - the dim's rectangle has alpha 0 on the shot without the dim and 0.28 with it;
 * - **the ground is the blend**: outside the HUD's panels the shot without the dim has plain `hollow-lavender`
 *   floor, and the shot with the dim has none of it and has `hollow-lavender` under `hollow-deep` at 0.28 instead
 *   (a colour the palette does not have);
 * - **the HUD is not dimmed**: every colour inside each HUD panel that is drawn solid is a palette colour, on both
 *   shots, and `hollow-light` (the HUD's ink) is among them. A panel drawn dithered (a body is behind it,
 *   readability.md §3) shows the world through and is left out, and said;
 * - what the run was picked for is there on the held tick (`expect`: a Husk in its wind-up, a floater by its text,
 *   a Husk in its hit flash), and its signal colour is read off the shots: the telegraph's two pinks, and hit white,
 *   are plain without the dim and only the blend with it.
 *
 * A blend is matched within 2 a channel of the colour worked out (the GPU's rounding), and what is printed for it is
 * the colour found on the shot with its px count, beside the one worked out (#589).
 *
 * It also prints the palette colours inside each floater's box (the floaters are drawn over the dim).
 *
 * Shots are whole-page at 960 x 540 (2 device px per UI px); the `-4x` ones are a crop, each device px drawn 4 x 4.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-587.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-587` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
/** Device px per UI px in the shots (the viewport is 960 x 540). */
const DPX = 2;
/** The dim's alpha: `SLOWMO_DIM_ALPHA` in GameScene.ts, the first of readability.md §2's two alphas. */
const DIM_ALPHA = 0.28;
/** Ticks before the dodge where the fast part ends: longer than any floater (900 ms) or banner (1400 ms) lives. */
const LEAD = 120;
/** One drawn frame of the paused clock, ms (Playwright's clock fires an animation frame every 16 ms). */
const FRAME_MS = 16;

/**
 * The runs: the seed, the tick the state is on once the perfect dodge's step is taken (the slow-mo's first tick),
 * what must be there on that tick, and how many frames later a second shot with the dim is taken.
 */
const RUNS = [
  {
    name: 'slam',
    seed: 151,
    tick: 2650,
    what: 'a Nutshell winding up its slam, and a dark ink word of a shell hit 6 ticks before',
    expect: { windup: 'nutshell', floaters: ['PERFECT +'], darkWord: true },
    later: 6,
  },
  {
    name: 'flash',
    seed: 846,
    tick: 1515,
    what: 'a Husk hit one tick before the dodge, so in its hit flash on the slow-mo\'s first frame',
    expect: { floaters: ['PERFECT +'], darkWord: true, flash: true },
    later: 0,
  },
];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/palette.json'), 'utf8')).tokens;
/** The palette's colours, as `#rrggbb` in lower case. */
const PALETTE = new Set(Object.values(TOKENS).map((c) => c.toLowerCase()));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
/** A colour under the dim: `hollow-deep` at 0.28 over it. */
const dimmed = (hex) => hexOf(rgb(hex).map((v, i) => Math.round(v * (1 - DIM_ALPHA) + rgb(TOKENS['hollow-deep'])[i] * DIM_ALPHA)));
/** Whether two colours are the same to 2 in every channel (the GPU's rounding of a blend). */
const near = (a, b) => rgb(a).every((v, i) => Math.abs(v - rgb(b)[i]) <= 2);
const FLOOR = TOKENS['hollow-lavender'].toLowerCase();
const INK = TOKENS['hollow-light'].toLowerCase();

/** What failed, in order. */
const failed = [];
function check(ok, what) {
  console.log(`  ${ok ? 'ok' : 'NOT ok'}: ${what}`);
  if (!ok) failed.push(what);
}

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

/**
 * A shot's colours, read on the bench page: the count of each colour (`#rrggbb`, device px) outside the UI rects
 * `panels` (`world`), inside each of them less its four chamfered corner px, where the world shows (`panels`), and
 * inside each UI rect of `spots` (`spots`). With `cut`, a
 * crop of that UI rect is also saved as `cut.name`, each device px drawn `zoom` x `zoom`, unsmoothed.
 */
async function read(png, panels, spots = [], cut = null, zoom = 4) {
  const out = await bench.evaluate(
    async ({ b64, panels, spots, cut, dpx, zoom }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const src = new OffscreenCanvas(img.width, img.height);
      const sg = src.getContext('2d');
      sg.drawImage(img, 0, 0);
      const d = sg.getImageData(0, 0, img.width, img.height).data;
      const inRect = (x, y, r) => x >= r.x * dpx && x < (r.x + r.w) * dpx && y >= r.y * dpx && y < (r.y + r.h) * dpx;
      // A panel's corners are chamfered by 1 UI px (render/ui.ts `panel`): the world shows there.
      const corner = (x, y, r) => {
        const cx = Math.floor(x / dpx);
        const cy = Math.floor(y / dpx);
        return (cx === r.x || cx === r.x + r.w - 1) && (cy === r.y || cy === r.y + r.h - 1);
      };
      const world = new Map();
      const inPanels = panels.map(() => new Map());
      const inSpots = spots.map(() => new Map());
      const add = (m, hex) => m.set(hex, (m.get(hex) ?? 0) + 1);
      for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
          const i = (y * img.width + x) * 4;
          const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
          const p = panels.findIndex((r) => inRect(x, y, r) && !corner(x, y, r));
          add(p < 0 ? world : inPanels[p], hex);
          spots.forEach((r, k) => {
            if (inRect(x, y, r)) add(inSpots[k], hex);
          });
        }
      }
      const sorted = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
      let crop = null;
      if (cut) {
        const c = new OffscreenCanvas(cut.w * dpx * zoom, cut.h * dpx * zoom);
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.drawImage(img, cut.x * dpx, cut.y * dpx, cut.w * dpx, cut.h * dpx, 0, 0, c.width, c.height);
        const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let s = '';
        for (const byte of bytes) s += String.fromCharCode(byte);
        crop = btoa(s);
      }
      return { world: sorted(world), panels: inPanels.map(sorted), spots: inSpots.map(sorted), crop };
    },
    { b64: png.toString('base64'), panels, spots, cut, dpx: DPX, zoom },
  );
  if (cut && out.crop) {
    writeFileSync(join(OUT, `${cut.name}.png`), Buffer.from(out.crop, 'base64'));
    console.log(`  ${cut.name}.png`);
  }
  return out;
}

const count = (colours, test) => colours.filter(([c]) => test(c)).reduce((n, [, k]) => n + k, 0);
/**
 * The colours of a shot that pass `test`, as found: `#rrggbb xN`, most px first (`none` if none). A blend is matched
 * within 2 a channel (`near`), so what is printed is the colour the shot holds, never the one worked out (#589).
 */
const found = (colours, test) => colours.filter(([c]) => test(c)).map(([c, k]) => `${c} x${k}`).join(', ') || 'none';

/**
 * The frame as drawn now, from the scene's own objects: the tick, the slow-mo's ticks left, the dim's alpha, the
 * HUD's four panels (UI px) and which are dithered, the floaters (text, ink token, bounds in UI px), the Husks in a
 * wind-up or a hit flash, and where the Kindled stands on the page (UI px).
 */
const frameNow = () =>
  page.evaluate(() => {
    const g = window.__iot.scene();
    const st = g.session.state;
    const hud = g.hud;
    const box = (t) => {
      const b = t.getBounds();
      return { x: Math.floor(b.x) - 1, y: Math.floor(b.y) - 1, w: Math.ceil(b.width) + 2, h: Math.ceil(b.height) + 2 };
    };
    const at = g.toUi(st.player.x / 256, st.player.y / 256);
    return {
      tick: st.tick,
      slowmo: st.slowmo,
      dim: g.tint.fillAlpha,
      panels: Object.entries(hud.rects).map(([corner, r]) => ({ corner, ...r, dithered: hud.behindUntil[corner] > hud.now })),
      floaters: g.fx.floaters.map((f) => ({ text: f.text.text, visible: f.text.visible, left: Math.round(f.life), ...box(f.text) })),
      windups: st.enemies.filter((h) => h.core > 0 && h.action === 'windup' && h.hostile !== false).map((h) => ({ id: h.id, kind: h.kind })),
      flashing: st.enemies.filter((h) => g.fx.isFlashing(`h${h.id}`)).map((h) => ({ id: h.id, kind: h.kind })),
      player: { x: Math.round(at.x), y: Math.round(at.y) },
    };
  });

/** Draw `n` frames of the paused clock. */
async function frames(n) {
  for (let i = 0; i < n; i++) await page.clock.runFor(FRAME_MS);
}

/**
 * The checks of one shot: the dim's alpha, the ground, the HUD's panels, and the signal colours `want` names (the
 * telegraph's two pinks for a wind-up, hit white for a flash); prints each signal colour's count and each floater's ink.
 */
async function judge(label, png, now, dim, cut, want = {}) {
  const solid = now.panels.filter((p) => !p.dithered && p.w > 0 && p.h > 0);
  const dithered = now.panels.filter((p) => p.dithered);
  const got = await read(png, now.panels, now.floaters, cut);
  check(now.dim === (dim ? DIM_ALPHA : 0), `${label}: the dim's rectangle has alpha ${dim ? DIM_ALPHA : 0} (it has ${now.dim})`);
  const plain = count(got.world, (c) => c === FLOOR);
  const isBlend = (c) => c !== FLOOR && near(c, dimmed(FLOOR));
  const blend = count(got.world, isBlend);
  const top = got.world.slice(0, 4).map(([c, n]) => `${c} x${n}`).join(', ');
  if (dim) {
    check(plain === 0 && blend > 10000, `${label}: outside the HUD the ground is the blend, found as ${found(got.world, isBlend)} (worked out: ${dimmed(FLOOR)}), and none of it is plain ${FLOOR} (${plain} px); most of the view: ${top}`);
    const offPalette = got.world.filter(([c]) => isBlend(c)).every(([c]) => !PALETTE.has(c));
    check(offPalette, `${label}: the blend as found (${found(got.world, isBlend)}) is not a palette colour`);
  } else {
    check(plain > 10000 && blend === 0, `${label}: outside the HUD the ground is plain ${FLOOR} (${plain} px), none of it the blend (${blend} px); most of the view: ${top}`);
  }
  check(solid.length > 0, `${label}: at least one HUD panel is drawn solid (${solid.map((p) => p.corner).join(', ') || 'none'}${dithered.length ? `; dithered and left out: ${dithered.map((p) => p.corner).join(', ')}` : ''})`);
  for (const p of solid) {
    const colours = got.panels[now.panels.indexOf(p)];
    const off = colours.filter(([c]) => !PALETTE.has(c));
    check(off.length === 0 && colours.some(([c]) => c === INK), `${label}: the HUD's ${p.corner} panel holds only palette colours, ${INK} among them (${off.length === 0 ? colours.map(([c]) => c).join(' ') : `not in the palette: ${off.map(([c, n]) => `${c} x${n}`).join(', ')}`})`);
  }
  // The signal colours of the world (readability.md §2): plain without the dim, the blend under it.
  for (const token of ['signal-telegraph', 'signal-telegraph-dark', 'signal-hit']) {
    const hex = TOKENS[token].toLowerCase();
    const asIs = count(got.world, (c) => c === hex);
    const isUnder = (c) => c !== hex && near(c, dimmed(hex));
    const under = count(got.world, isUnder);
    const as = found(got.world, isUnder);
    console.log(`  ${label}: ${token} ${hex}: ${asIs} px plain; under the dim (worked out ${dimmed(hex)}, matched within 2 a channel) found: ${as}`);
    const wanted = (token === 'signal-hit' ? want.flash : want.windup) ?? false;
    if (wanted && dim) check(asIs === 0 && under > 0, `${label}: ${token} shows only under the dim, found as ${as} (plain ${asIs} px)`);
    if (wanted && !dim) check(asIs > 0 && under === 0, `${label}: ${token} shows plain, ${hex} (${asIs} px; as under the dim: ${as})`);
  }
  now.floaters.forEach((f, k) => {
    const inks = got.spots[k].filter(([c]) => PALETTE.has(c) && c !== FLOOR).map(([c, n]) => `${c} x${n}`);
    console.log(`  ${label}: floater "${f.text}" (${f.visible ? 'shown' : 'blinked off'}, ${f.left} ms left) at ${f.x}, ${f.y}: palette colours in its box: ${inks.join(', ') || 'none'}`);
  });
  return got;
}

await page.goto(BASE);
await waitScene('account');
await sleep(800);
// The mouse off the HUD, where no hover tip shows.
await page.mouse.move(480, 400);

let n = 0;
let clock = false;
for (const run of RUNS) {
  console.log(`seed ${run.seed}, the perfect dodge on tick ${run.tick}: ${run.what}`);
  if (clock) await page.clock.resume();
  // 1. Fast to LEAD ticks before the dodge.
  await page.evaluate(
    ({ seed, stop }) => {
      window.__stop587 = stop;
      return window.__iot.startRun(seed, 'hookblade', undefined, undefined, { autopilot: {}, speed: 8, hold: (st) => st.tick >= window.__stop587 });
    },
    { seed: run.seed, stop: run.tick - LEAD },
  );
  for (let i = 0; ; i++) {
    const at = await page.evaluate(() => window.__iot.scene()?.session.state.tick ?? -1);
    if (at >= run.tick - LEAD) break;
    if (i > 1200 || (await scenes()).includes('results')) throw new Error(`seed ${run.seed}: the run ended or two minutes passed before tick ${run.tick - LEAD}`);
    await sleep(100);
  }
  // 2. The clock paused; from here one frame at a time at the game's own speed, held once the slow-mo runs.
  if (!clock) await page.clock.install();
  clock = true;
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
  await page.evaluate(() => {
    window.__iot.setSpeed(1);
    window.__iot.setHold((st) => st.slowmo > 0);
  });
  // 3. The last frame before the dodge's step.
  let now = await frameNow();
  for (let i = 0; now.tick < run.tick - 1 && now.slowmo === 0; i++) {
    if (i > LEAD * 3) throw new Error(`seed ${run.seed}: tick ${run.tick - 1} never came (at ${now.tick})`);
    await frames(1);
    now = await frameNow();
  }
  check(now.tick === run.tick - 1 && now.slowmo === 0, `the frame before the dodge is tick ${run.tick - 1} with no slow-mo (tick ${now.tick}, slow-mo ${now.slowmo})`);
  const base = `${String(++n).padStart(2, '0')}-${run.name}`;
  const crop = (name) => ({ name, x: Math.max(0, Math.min(480 - 150, now.player.x - 75)), y: Math.max(0, Math.min(270 - 84, now.player.y - 50)), w: 150, h: 84 });
  // The frame before: the wind-up has run for a while and the hit was one tick ago, so both are on it too, undimmed.
  await judge('without the dim', await shot(`${base}-before-no-dim`), now, false, crop(`${base}-before-no-dim-4x`), run.expect);
  // 4. The dodge's step: the slow-mo's first frame, and the hold keeps the tick.
  for (let i = 0; now.slowmo === 0; i++) {
    if (i > 4) throw new Error(`seed ${run.seed}: no perfect dodge on tick ${run.tick} (at ${now.tick})`);
    await frames(1);
    now = await frameNow();
  }
  check(now.tick === run.tick, `the perfect dodge is on tick ${run.tick} (the slow-mo began on ${now.tick}, ${now.slowmo} ticks of it left)`);
  const want = run.expect;
  if (want.windup) check(now.windups.some((h) => h.kind === want.windup), `a ${want.windup} is in its wind-up (${now.windups.map((h) => `${h.kind} #${h.id}`).join(', ') || 'none'})`);
  for (const text of want.floaters ?? []) check(now.floaters.some((f) => f.visible && f.text.startsWith(text)), `a floater "${text}…" is shown (${now.floaters.map((f) => f.text).join(', ') || 'none'})`);
  if (want.darkWord) check(now.floaters.some((f) => f.visible && /^(CRACK|BREAK)$/.test(f.text)), `a dark ink word (CRACK or BREAK) is shown (${now.floaters.map((f) => f.text).join(', ') || 'none'})`);
  if (want.flash) check(now.flashing.length > 0, `a Husk is in its hit flash (${now.flashing.map((h) => `${h.kind} #${h.id}`).join(', ') || 'none'})`);
  n++;
  const dimBase = `${String(n).padStart(2, '0')}-${run.name}-dim-first-frame`;
  await judge('with the dim', await shot(dimBase), now, true, crop(`${dimBase}-4x`), want);
  // 5. The same tick some frames on.
  if (run.later > 0) {
    await frames(run.later);
    const then = await frameNow();
    check(then.tick === run.tick && then.slowmo === now.slowmo, `${run.later} frames on, the hold still has tick ${run.tick} (${then.tick})`);
    n++;
    const laterBase = `${String(n).padStart(2, '0')}-${run.name}-dim-${run.later}-frames-on`;
    now = then;
    // The hit flash is over by now (two 60 Hz frames); the wind-up still runs.
    await judge(`with the dim, ${run.later} frames on`, await shot(laterBase), then, true, crop(`${laterBase}-4x`), { windup: want.windup });
  }
}

await browser.close();
console.log(`shots in ${OUT}`);
if (failed.length > 0) {
  console.log(`${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
