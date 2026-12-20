#!/usr/bin/env node
/**
 * #514 (docs/screenshots/514): the Haul's line in play, the cord from the Kindled's hand to the hook head
 * (`hookblade-fx`'s cells `chain_link` and `chain_link_taut`, laid along the line by `chainLinks`,
 * apps/client/src/render/hookbladePoints.ts).
 *
 * One run of the default encounter with the Hookblade, seed 514, the sim's autopilot playing (it throws the Haul
 * at a Husk out of reach), held on the first tick of each of four moments:
 *
 * - `fly-straight`: the hook in flight, the line within 6 degrees of a screen axis, at least 60 sim px long;
 * - `fly-diagonal`: in flight, the line 25 to 65 degrees off the axes;
 * - `taut-straight`, `taut-diagonal`: the hook set in a Husk (every cell the taut one), at least 40 sim px long.
 *
 * Each gives `<prefix><name>.png` (the page, 1280 x 720 at 2 device px per CSS px), `<prefix><name>-crop.png` (the
 * box round the hand and the hook, 40 CSS px of margin) and `<prefix><name>-zoom.png` (the 64 x 44 CSS px round the
 * middle of the line, each device px drawn 6 x 6, unsmoothed). Nothing is forced into a state: the shots are of a
 * real run. It fails loudly when the run ends before all four moments came, when the page throws, when the
 * run's record does not replay to the run's hash, and when the cord is broken in a shot (below). The ticks it held
 * on and the hash are printed, and recorded in docs/screenshots/514/README.md.
 *
 * The cord on the page's pixels: in each shot's page picture, the pixels in the colours of the cell the line is
 * drawn with (read from the sheet's texture) that lie within 3 world px of the line through the first and the last
 * link must join up, side to side or up and down (never only corner to corner), from `INSET.hand` world px past the
 * first link's centre to `INSET.set` (the hook in a Husk) or `INSET.fly` world px before the last one's: the
 * stretches at the ends are under the Kindled, the Husk and the hook head, which draw over the line. A strip of
 * floor across the cord, however thin, fails the shot. The stretch checked and its thinnest place are printed.
 *
 * Two runs on one tree give the same ticks, the same hash and the same numbers above, and the two `fly-*` page
 * pictures byte for byte. The two `taut-*` ones differ (#517), only inside one box of about 26 x 28 world px at the
 * hook's end, the hooked Husk: what is drawn there on the tick of the hit moves with the frames since it, not with
 * the run's ticks, and the script waits on frames (the camera's rest) before it shoots. The line outside that box,
 * which is all the check above looks at (`INSET.set` leaves the Husk out), is the same pixel for pixel. So a
 * rerun's `taut-*` files show as changed in git without the cord having changed: compare the printed numbers.
 *
 * The shots are of the tree as it is. The "before" set in docs/screenshots/514 was made with five files as they
 * were before the redraw (docs/screenshots/514/README.md says which, and how), then put back.
 *
 * Needs the dev stack (`pnpm dev`; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-514.mjs [outDir] [baseUrl] [prefix]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-514` (git-ignored), never to
 * `docs/screenshots/514`: the shots there are #514's record, and a plain rerun must not overwrite them (#483). To
 * replace the record on purpose, name that folder.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { cameraRest } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] || 'http://localhost:5173';
const PREFIX = process.argv[4] ?? '';
const SEED = Number(process.env.SEED ?? 514);
const WAIT_MS = 120_000;
const ZOOM = 6;
const PAGE = { w: 1280, h: 720 };
const MARGIN = 40;
const NAMES = ['fly-straight', 'fly-diagonal', 'taut-straight', 'taut-diagonal'];
/** World px left unchecked at the line's ends, where the Kindled, a hooked Husk or the hook head draw over it. */
const INSET = { hand: 32, set: 28, fly: 6 };
/** Half the width of the band round the line the cord's pixels are looked for in, world px. */
const BAND = 3;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({
  viewport: { width: PAGE.w, height: PAGE.h },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const zooms = [];
const cords = [];
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
/** Two drawn frames: what the page shows is drawn from the state as it is now. */
const frames = () =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** The Kindled and the hook head on the page (CSS px), the tick, and how many cells of the line are drawn. */
const line = () =>
  page.evaluate(() => {
    const scene = window.__iot.scene();
    const canvas = window.__iot.game.canvas;
    const r = canvas.getBoundingClientRect();
    const css = r.width / canvas.width;
    const fit = scene.worldFit;
    const s = scene.session.state;
    // Sim units to world px (256 units a sim px, 2 world px a sim px), then to the page as the scene projects it.
    const at = (ux, uy) => ({
      x: r.left + (fit.x + ((ux / 256) * 2 - scene.scroll.x) * fit.zW) * css,
      y: r.top + (fit.y + ((uy / 256) * 2 - scene.scroll.y) * fit.zW) * css,
    });
    const hk = s.player.hook;
    const hit = hk.hitId >= 0 ? s.enemies.find((e) => e.id === hk.hitId) : null;
    const end = hit ?? hk;
    return {
      tick: s.tick,
      player: at(s.player.x, s.player.y),
      hook: at(end.x, end.y),
      simPx: Math.round(Math.hypot(end.x - s.player.x, end.y - s.player.y) / 256),
      deg: Math.round((Math.atan2(end.y - s.player.y, end.x - s.player.x) * 180) / Math.PI),
      devicePxPerWorldPx: fit.zW * css * 2,
      set: Boolean(hit),
      // The links drawn this frame, in order from the hand: their centres on the page (CSS px).
      links: scene.world.hookblade.links.all
        .filter((l) => l.ink.visible)
        .map((l) => ({
          x: r.left + (fit.x + (l.ink.x - scene.scroll.x) * fit.zW) * css,
          y: r.top + (fit.y + (l.ink.y - scene.scroll.y) * fit.zW) * css,
        })),
      // The colours of the cell they are drawn with, from the sheet's texture: "r,g,b" of each opaque pixel.
      colours: (() => {
        const ink = scene.world.hookblade.links.all.find((l) => l.ink.visible)?.ink;
        if (!ink) return [];
        const f = ink.frame;
        const c = document.createElement('canvas');
        c.width = f.cutWidth;
        c.height = f.cutHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        const out = new Set();
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) out.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
        return [...out];
      })(),
    };
  });

/**
 * Whether the cord's pixels join up along the line in a page picture (the header says how). Run on `bench`.
 * `a` and `b` are the first and last link's centres in the picture's px, `px` the picture's px per world px.
 */
function cordOnPixels(bench, png, a, b, colours, px, insetA, insetB) {
  return bench.evaluate(
    async ({ b64, a, b, colours, px, insetA, insetB, band }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      const want = new Set(colours);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const from = insetA * px;
      const to = len - insetB * px;
      if (to - from < 8 * px) return { ok: false, why: 'the stretch to check is under 8 world px', worldPx: (to - from) / px };
      // Each of the picture's px in the band: how far along the line, and whether it has one of the cord's colours.
      const key = (x, y) => y * c.width + x;
      const cord = new Map();
      const across = new Map();
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - band * px));
      const x1 = Math.min(c.width - 1, Math.ceil(Math.max(a.x, b.x) + band * px));
      const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - band * px));
      const y1 = Math.min(c.height - 1, Math.ceil(Math.max(a.y, b.y) + band * px));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - a.x;
          const dy = y + 0.5 - a.y;
          const d = dx * ux + dy * uy;
          if (d < from || d > to || Math.abs(dx * uy - dy * ux) > band * px) continue;
          const i = key(x, y) * 4;
          if (!want.has(`${data[i]},${data[i + 1]},${data[i + 2]}`)) continue;
          cord.set(key(x, y), d);
          across.set(Math.floor(d), (across.get(Math.floor(d)) ?? 0) + 1);
        }
      }
      // From the cord's px in the first world px of the stretch, through neighbours that share a side.
      const seen = new Set();
      const queue = [];
      for (const [k, d] of cord) {
        if (d >= from + px) continue;
        seen.add(k);
        queue.push(k);
      }
      let reach = from;
      while (queue.length > 0) {
        const k = queue.pop();
        reach = Math.max(reach, cord.get(k));
        for (const n of [k - 1, k + 1, k - c.width, k + c.width]) {
          if (!cord.has(n) || seen.has(n)) continue;
          seen.add(n);
          queue.push(n);
        }
      }
      // The thinnest place: the fewest cord px in any one-px slice across the line.
      let thinnest = Infinity;
      for (let d = Math.ceil(from); d < Math.floor(to); d++) thinnest = Math.min(thinnest, across.get(d) ?? 0);
      return {
        ok: reach >= to - px,
        why: reach >= to - px ? '' : `the cord's pixels stop ${((reach - from) / px).toFixed(1)} world px into the stretch`,
        worldPx: (to - from) / px,
        thinnest,
      };
    },
    { b64: png.toString('base64'), a, b, colours, px, insetA, insetB, band: BAND },
  );
}

/** A PNG with every pixel drawn `ZOOM` x `ZOOM`, unsmoothed, on `bench` (a blank page, never the game's). */
async function enlarged(bench, png) {
  const data = await bench.evaluate(
    async ({ b64, zoom }) => {
      const img = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${b64}`)).blob(),
      );
      const c = document.createElement('canvas');
      c.width = img.width * zoom;
      c.height = img.height * zoom;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/png').split(',')[1];
    },
    { b64: png.toString('base64'), zoom: ZOOM },
  );
  return Buffer.from(data, 'base64');
}

async function shots(name) {
  // The camera rests first: it eases on under a held run (tools/lib/iot-page.mjs).
  await cameraRest(page, WAIT_MS);
  await frames();
  const at = await line();
  console.log(
    `  ${name}: tick ${at.tick}, the line ${at.simPx} sim px at ${at.deg} degrees, ${at.devicePxPerWorldPx} device px a world px`,
  );
  const whole = await page.screenshot({ path: join(OUT, `${PREFIX}${name}.png`) });
  cords.push({ name, png: whole, at });
  const x0 = Math.max(0, Math.floor(Math.min(at.player.x, at.hook.x)) - MARGIN);
  const y0 = Math.max(0, Math.floor(Math.min(at.player.y, at.hook.y)) - MARGIN);
  const x1 = Math.min(PAGE.w, Math.ceil(Math.max(at.player.x, at.hook.x)) + MARGIN);
  const y1 = Math.min(PAGE.h, Math.ceil(Math.max(at.player.y, at.hook.y)) + MARGIN);
  await page.screenshot({
    path: join(OUT, `${PREFIX}${name}-crop.png`),
    clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
  });
  const mx = Math.round((at.player.x + at.hook.x) / 2);
  const my = Math.round((at.player.y + at.hook.y) / 2);
  zooms.push({
    path: join(OUT, `${PREFIX}${name}-zoom.png`),
    png: await page.screenshot({
      clip: {
        x: Math.min(PAGE.w - 64, Math.max(0, mx - 32)),
        y: Math.min(PAGE.h - 44, Math.max(0, my - 22)),
        width: 64,
        height: 44,
      },
    }),
  });
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean(window.__iot), null, { timeout: 30000 });
  await page.evaluate(
    ({ seed, names }) => {
      window.__held = '';
      window.__want = [...names];
      // Held on the first tick the line is one of the moments still wanted. Each hold is let go by the script
      // after its shot (the moment leaves `__want`).
      const hold = (s) => {
        if (window.__held) return true;
        const hk = s.player.hook;
        if (!hk || s.status !== 'playing') return false;
        const hit = hk.hitId >= 0 ? s.enemies.find((e) => e.id === hk.hitId) : null;
        const end = hit ?? hk;
        const dx = end.x - s.player.x;
        const dy = end.y - s.player.y;
        const px = Math.hypot(dx, dy) / 256;
        if (px < (hit ? 40 : 60)) return false;
        // Degrees off the nearest screen axis: 0 along one, 45 between two.
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        const off = Math.abs(((((deg % 90) + 90) % 90) + 45) % 90 - 45);
        const lie = off <= 6 ? 'straight' : off >= 25 ? 'diagonal' : '';
        const name = `${hit ? 'taut' : 'fly'}-${lie}`;
        if (!lie || !window.__want.includes(name)) return false;
        window.__held = name;
        return true;
      };
      return window.__iot.startRun(seed, 'hookblade', undefined, undefined, {
        autopilot: {},
        speed: 1,
        hold,
      });
    },
    { seed: SEED, names: NAMES },
  );
  await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, {
    timeout: 15000,
  });

  const taken = [];
  while (taken.length < NAMES.length) {
    const got = await (
      await page.waitForFunction(
        () => {
          const s = window.__iot.scene()?.session?.state;
          if (window.__held) return window.__held;
          return !s || s.status !== 'playing' ? 'over' : null;
        },
        null,
        { polling: 'raf', timeout: WAIT_MS * 3 },
      )
    ).jsonValue();
    if (got === 'over') break;
    await shots(got);
    taken.push(got);
    await page.evaluate((name) => {
      window.__want = window.__want.filter((n) => n !== name);
      window.__held = '';
    }, got);
  }
  const missing = NAMES.filter((n) => !taken.includes(n));
  if (missing.length > 0)
    throw new Error(`seed ${SEED}: the run ended before ${missing.join(', ')} (got ${taken.join(', ') || 'none'})`);

  // The autopilot plays the run out, for the determinism check.
  await page.evaluate(() => {
    window.__iot.setSpeed(5);
    window.__iot.setHold(null);
  });
  // Read in the frame that sees the end: the run's scene goes once the results screen takes over.
  const end = await (
    await page.waitForFunction(
      () => {
        const s = window.__iot.scene()?.session?.state;
        if (!s || s.status === 'playing') return null;
        const hash = window.__iot.hash();
        return {
          status: s.status,
          tick: s.tick,
          hash,
          replay: window.__iot.replayHash(window.__iot.record()),
        };
      },
      null,
      { polling: 'raf', timeout: WAIT_MS * 3 },
    )
  ).jsonValue();
  if (end.hash !== end.replay)
    throw new Error(`the record replays to ${end.replay}, the run is at ${end.hash}`);
  console.log(
    `  seed ${SEED}: the run ended ${end.status} at tick ${end.tick}; hash ${end.hash}, its replay the same`,
  );
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join(' | ')}`);

  const bench = await context.newPage();
  for (const z of zooms) writeFileSync(z.path, await enlarged(bench, z.png));

  // The cord on the pixels of each page picture (the header). The picture is 2 px per CSS px.
  const broken = [];
  for (const { name, png, at } of cords) {
    const first = at.links[0];
    const last = at.links.at(-1);
    if (!first || !last || first === last) {
      broken.push(`${name}: ${at.links.length} links drawn`);
      continue;
    }
    const got = await cordOnPixels(
      bench,
      png,
      { x: first.x * 2, y: first.y * 2 },
      { x: last.x * 2, y: last.y * 2 },
      at.colours,
      at.devicePxPerWorldPx,
      INSET.hand,
      at.set ? INSET.set : INSET.fly,
    );
    console.log(
      `  ${name}: ${at.links.length} links; the cord's pixels over ${got.worldPx.toFixed(1)} world px ${got.ok ? 'join up' : 'do NOT join up'}` +
        (got.thinnest === undefined ? '' : `, at the thinnest ${got.thinnest} px across (${at.devicePxPerWorldPx} px a world px)`),
    );
    if (!got.ok) broken.push(`${name}: ${got.why}`);
  }
  if (broken.length > 0) throw new Error(`the cord is broken on the page's pixels: ${broken.join(' | ')}`);
} finally {
  await browser.close();
}
