#!/usr/bin/env node
/**
 * #582 (docs/screenshots/582): the cooldown sweep of the HUD's ability slots and of the dodge slot is solid
 * `ui-panel` (docs/design/readability.md §3, "The sweep is solid"), seen in a run.
 *
 * One seeded run the sim's autopilot plays (seed 582, the hookblade, the default encounter), stopped on two exact
 * ticks by the run's hold (`window.__iot`, CLAUDE.md → Playtesting):
 *
 * A. the first tick an ability slot is between 40 % and 50 % of its cooldown: the whole page, and the bottom-left
 *    panel (the weapon's slots) enlarged;
 * B. after it, the first tick the dodge slot is between 40 % and 50 % of its cooldown: the whole page, and the
 *    top-left panel (the dodge slot) enlarged.
 *
 * The run is the same on every machine, so the two ticks are too: a shot taken on another tree (the sweep at 0.8,
 * before #582) is of the same two frames. The script prints the ticks and fails if a hold is never reached. Each
 * enlarged crop's colours are counted inside the slot that cools and printed. With a solid sweep every one is a colour
 * of the palette (packages/shared/data/palette.json); a blend is not. The script names each colour that is not in the
 * palette and, once both sets of shots are saved, exits 1 if there was one (#585): so on a tree from before #582 the
 * `PREFIX=before-` shots are still made, and the run fails as it should.
 *
 * Shots are whole-page at 960 x 540 (2 device px per UI px); the `-4x` ones are a crop, each device px drawn 4 x 4.
 *
 * Needs the dev stack running (`pnpm dev`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-582.mjs [outDir] [baseUrl]
 *   ACCOUNT=<username> node tools/screenshots-582.mjs   # on an account an earlier run of this script made (tools/lib/account.mjs)
 *
 * Without an `outDir` the shots go to `test-results/screenshots-582` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { accountFor, openAccount, KINDLED } from './lib/account.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const PREFIX = process.env.PREFIX ?? '';
const SEED = 582;
/** Device px per UI px in the shots (the viewport is 960 x 540). */
const DPX = 2;

/** The palette's colours, as `#rrggbb` in lower case. */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PALETTE = new Set(Object.values(JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/palette.json'), 'utf8')).tokens).map((c) => c.toLowerCase()));
/** The colours found inside a cooling slot that the palette does not have, by slot. */
const offPalette = [];
/** Prints a slot's colours and keeps the ones that are not the palette's. */
function judge(what, inside, colours) {
  console.log(`  inside ${what} (${inside.w} x ${inside.h} at ${inside.x}, ${inside.y}): ${colours.map(([c, n]) => `${c} x${n}`).join(', ')}`);
  const off = colours.filter(([c]) => !PALETTE.has(c));
  if (off.length === 0) console.log(`  ok: every colour inside ${what} is a palette colour`);
  else {
    console.log(`  NOT ok: inside ${what}, not in the palette: ${off.map(([c, n]) => `${c} x${n}`).join(', ')}`);
    offPalette.push(what);
  }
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

const frames = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(n);
      }),
    n,
  );

async function shot(name) {
  const png = await page.screenshot({ path: join(OUT, `${PREFIX}${name}.png`) });
  console.log(`  ${PREFIX}${name}.png`);
  return png;
}

/**
 * A crop of a shot (UI px) drawn `zoom` x `zoom` per device px, unsmoothed, saved as `name`. Answers the colours of
 * the UI rect `inside` (the cooling slot's inside), most common first, as `#rrggbb` and a count of device px.
 */
async function crop(png, name, { x, y, w, h }, inside, zoom = 4) {
  const out = await bench.evaluate(
    async ({ b64, x, y, w, h, inside, dpx, zoom }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const src = new OffscreenCanvas(img.width, img.height);
      const sg = src.getContext('2d');
      sg.drawImage(img, 0, 0);
      const d = sg.getImageData(inside.x * dpx, inside.y * dpx, inside.w * dpx, inside.h * dpx).data;
      const counts = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        counts.set(hex, (counts.get(hex) ?? 0) + 1);
      }
      const c = new OffscreenCanvas(w * dpx * zoom, h * dpx * zoom);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(img, x * dpx, y * dpx, w * dpx, h * dpx, 0, 0, c.width, c.height);
      const blob = await c.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (const byte of bytes) s += String.fromCharCode(byte);
      return { png: btoa(s), colours: [...counts.entries()].sort((a, b) => b[1] - a[1]) };
    },
    { b64: png.toString('base64'), x, y, w, h, inside, dpx: DPX, zoom },
  );
  writeFileSync(join(OUT, `${PREFIX}${name}.png`), Buffer.from(out.png, 'base64'));
  console.log(`  ${PREFIX}${name}.png`);
  return out.colours;
}

/** Where the slots stand (UI px), from the HUD's own objects: each ability slot's seconds, and the dodge slot. */
const hudPlaces = () =>
  page.evaluate(() => {
    const hud = window.__iot.scene().hud;
    const box = (t) => ({ x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.width), text: t.text });
    const key = hud.dodgeKey;
    // The dodge slot (14 x 14): its key hint is centred under it, 1 px below (render/hud.ts, render/hint.ts `place`).
    const dodge = { x: key.container.x + Math.floor(key.w / 2) - 7, y: key.container.y - 1 - 14 };
    return { secs: hud.secs.map(box), dodge };
  });

// A new account, or with `ACCOUNT=<username>` the one an earlier run made (tools/lib/account.mjs).
await page.goto(BASE);
await waitScene('account');
await openAccount(page, accountFor('sweep'), [KINDLED]);
await page.reload();
await waitScene('start');
await sleep(800);
await page.mouse.move(400, 300);
await page.mouse.move(420, 310);
await frames(6);

/** Wait until the run is held (its tick stands still over 12 frames) and `window.__held582` names why. */
async function held(what) {
  for (let i = 0; i < 1200; i++) {
    const got = await page.evaluate(() => window.__held582);
    if (got) {
      await frames(4);
      return got;
    }
    if ((await scenes()).includes('results')) break;
    await sleep(100);
  }
  throw new Error(`the run ended or two minutes passed before ${what}`);
}

// A. An ability slot mid-cooldown. A cooldown starts at its full length and counts down, so the longest value seen
// in a slot is its length.
console.log('an ability slot mid-cooldown:');
await page.evaluate((seed) => {
  window.__held582 = null;
  const longest = [];
  return window.__iot.startRun(seed, 'hookblade', undefined, undefined, {
    autopilot: {},
    speed: 4,
    hold: (st) => {
      if (window.__held582) return true;
      const cds = st.player.cooldowns;
      for (let i = 0; i < cds.length; i++) {
        longest[i] = Math.max(longest[i] ?? 0, cds[i]);
        if (cds[i] > 0 && cds[i] >= longest[i] * 0.4 && cds[i] <= longest[i] * 0.5) {
          window.__held582 = { slot: i, left: cds[i], of: longest[i], tick: st.tick };
          return true;
        }
      }
      return false;
    },
  });
}, SEED);
{
  const at = await held('an ability slot was mid-cooldown');
  const hud = await hudPlaces();
  console.log(`  tick ${at.tick}: ability slot ${at.slot + 1} has ${at.left} of ${at.of} ticks left`);
  const png = await shot('01-ability-slot-mid-cooldown');
  // The seconds stand centred in their slot, 3 px above its middle (render/hud.ts): the 16 px inside is round them.
  const secs = hud.secs[at.slot];
  const mid = { x: Math.round(secs.x + secs.w / 2), y: secs.y + 3 };
  const inside = { x: mid.x - 8, y: mid.y - 8, w: 16, h: 16 };
  const colours = await crop(png, '02-ability-slots-4x', { x: mid.x - 60, y: mid.y - 22, w: 120, h: 52 }, inside);
  judge('the cooling slot', inside, colours);
}

// B. The dodge slot mid-cooldown, later in the same run.
console.log('the dodge slot mid-cooldown:');
await page.evaluate(() => {
  let longest = 0;
  window.__iot.setHold((st) => {
    if (window.__held582) return true;
    const p = st.player;
    longest = Math.max(longest, p.dodgeCooldown);
    if (p.action !== 'dodge' && p.dodgeCooldown > 0 && p.dodgeCooldown >= longest * 0.4 && p.dodgeCooldown <= longest * 0.5) {
      window.__held582 = { left: p.dodgeCooldown, of: longest, tick: st.tick };
      return true;
    }
    return false;
  });
  window.__held582 = null;
});
{
  const at = await held('the dodge slot was mid-cooldown');
  console.log(`  tick ${at.tick}: the dodge slot has ${at.left} of ${at.of} ticks left`);
  const { dodge } = await hudPlaces();
  const png = await shot('03-dodge-slot-mid-cooldown');
  // Round the dodge slot: the HP bar over it, the two consumable slots beside it. Its inside is 10 x 10.
  const inside = { x: dodge.x + 2, y: dodge.y + 2, w: 10, h: 10 };
  const colours = await crop(png, '04-dodge-slot-4x', { x: Math.max(0, dodge.x - 16), y: Math.max(0, dodge.y - 22), w: 120, h: 52 }, inside);
  judge('the dodge slot', inside, colours);
}

await browser.close();
console.log(`shots in ${OUT}`);
if (offPalette.length > 0) {
  console.log(`a blend: ${offPalette.join(' and ')} hold${offPalette.length === 1 ? 's' : ''} a colour the palette does not have`);
  process.exit(1);
}
