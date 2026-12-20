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
 * real run. It fails loudly when the run ends before all four moments came, when the page throws, and when the
 * run's record does not replay to the run's hash. The ticks it held on and the hash are printed, and recorded in
 * docs/screenshots/514/README.md.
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

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({
  viewport: { width: PAGE.w, height: PAGE.h },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const zooms = [];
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
    };
  });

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
  await page.screenshot({ path: join(OUT, `${PREFIX}${name}.png`) });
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
} finally {
  await browser.close();
}
