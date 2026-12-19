#!/usr/bin/env node
/**
 * #493 (docs/screenshots/493): the Husks' spawn-in core diamond where no shot showed it
 * (docs/design/readability.md §2e rule 5): on bare floor, and on the Nutshell. The diamond is 13 world px, the 5 px
 * `husk-core` plus inside 8 px of `hollow-deep`, drawn at the body's centre through the second half of the spawn-in
 * (`drawSpawnIn`, apps/client/src/render/enemyMarks.ts). What lies under it is the sheet's `spawn` frame of that
 * moment: four frames over the spawn, so the third in the third quarter and the fourth in the last.
 *
 * One run of the `nutshells` encounter (its first wave is one Nutshell and two Peelings, spawning together), seed
 * 507, the sim's autopilot playing, held on three exact ticks. The room (Core Ring) is larger than the view and the
 * wave spawns far from the Kindled, so most seeds put it off the page: 507 is the first from 493 on that has the
 * Nutshell and a Peeling both in view and clear of the HUD.
 *
 * - `peeling-early`: the first tick a Peeling is past the half of its spawn (the third frame: the curl has not yet
 *   reached the centre, so the diamond lies on the floor);
 * - `nutshell-early`: the first tick the Nutshell is past the half of its spawn (the third frame: the shell has not
 *   closed over the centre yet);
 * - `nutshell-late`: the first tick the Nutshell is three quarters through (the fourth frame: the diamond lies on
 *   the Nutshell's body).
 *
 * Each gives `<name>.png` (the page, 1280 x 720 at 2 device px per CSS px), `<name>-crop.png` (200 x 140 CSS px round
 * the enemy, as docs/screenshots/476/peeling-spawn-crop.png) and `<name>-zoom.png` (the 40 x 28 CSS px round its
 * centre, each device px drawn 8 x 8, unsmoothed, so the 13 px can be counted). Nothing is forced into a state: the
 * shots are of a real run. It fails loudly when no enemy of the shot's kind is spawning on the sheet frame the shot
 * is named for with its crop wholly on the page, when the page throws, and when the run's record does not replay to
 * the run's hash.
 * The ticks it held on are printed, and recorded in docs/screenshots/493/README.md.
 *
 * Needs the dev stack (`pnpm dev`: the encounter picker is on there; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-493.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-493` (git-ignored), never to
 * `docs/screenshots/493`: the shots there are #493's record, and a plain rerun must not overwrite them (#483). To
 * replace the record on purpose, name that folder.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv[2] ?? join(ROOT, 'test-results/screenshots-493'));
const BASE = process.argv[3] ?? 'http://localhost:5173';
const SEED = 507;
const ENCOUNTER = 'nutshells';
const WAIT_MS = 120_000;
const ZOOM = 8;
/** The page and the crop round an enemy, CSS px. */
const PAGE = { w: 1280, h: 720 };
const CROP = { w: 200, h: 140 };

/** The shots in the order their ticks come: the kind, how far through its spawn (in quarters) and the sheet frame then. */
const SHOTS = [
  { name: 'peeling-early', kind: 'peeling', quarters: 2, frame: 2 },
  { name: 'nutshell-early', kind: 'nutshell', quarters: 2, frame: 2 },
  { name: 'nutshell-late', kind: 'nutshell', quarters: 3, frame: 3 },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({
  viewport: { width: PAGE.w, height: PAGE.h },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
/** The zooms' clips, enlarged once the run is over (a second page open during it would slow the game's frames). */
const zooms = [];
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

/** Two drawn frames: what the page shows is drawn from the state as it is now. */
const frames = () =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** Wait until the run is held for the shot `window.__held` names. */
const held = (name) =>
  page.waitForFunction((n) => window.__held === n, name, { polling: 'raf', timeout: WAIT_MS });

/**
 * The enemies of `kind` the hold stopped for (spawning, past the half and at least `quarters` quarters through), each
 * with where it is on the page (CSS px), and the run's tick.
 */
const spawning = (kind, quarters) =>
  page.evaluate(
    ({ kind, quarters }) => {
      const scene = window.__iot.scene();
      const canvas = window.__iot.game.canvas;
      const r = canvas.getBoundingClientRect();
      const css = r.width / canvas.width;
      const fit = scene.worldFit;
      const spawn = scene.session.run.params.enemies[kind].spawn;
      return scene.session.state.enemies
        .filter(
          (e) =>
            e.kind === kind &&
            e.action === 'spawn' &&
            e.t * 2 > spawn &&
            e.t * 4 >= spawn * quarters,
        )
        .map((e) => {
          // Sim units to world px (256 units a sim px, 2 world px a sim px), then to the page as the scene projects it.
          const wx = (e.x / 256) * 2;
          const wy = (e.y / 256) * 2;
          return {
            id: e.id,
            t: e.t,
            spawn,
            tick: scene.session.state.tick,
            x: r.left + (fit.x + (wx - scene.scroll.x) * fit.zW) * css,
            y: r.top + (fit.y + (wy - scene.scroll.y) * fit.zW) * css,
            cssPerWorldPx: fit.zW * css,
          };
        });
    },
    { kind, quarters },
  );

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

/**
 * Wait until the camera rests: it goes on easing toward the Kindled while the run is held, and a place read while it
 * moves is not where the next frame draws it.
 */
const settled = () =>
  page.waitForFunction(
    () => {
      const now = window.__iot.scene().scroll;
      const was = window.__scroll ?? { x: NaN, y: NaN, n: 0 };
      window.__scroll = {
        x: now.x,
        y: now.y,
        n: now.x === was.x && now.y === was.y ? was.n + 1 : 0,
      };
      return window.__scroll.n >= 30;
    },
    null,
    { polling: 'raf', timeout: WAIT_MS },
  );

async function shots(shot) {
  await settled();
  const all = await spawning(shot.kind, shot.quarters);
  // The sheet frame under the diamond, as `huskPose` picks it: four frames over the spawn.
  const frameOf = (e) => Math.min(3, Math.floor((Math.max(0, e.t) * 4) / Math.max(1, e.spawn)));
  // The first whose crop lies wholly on the page (the wave spawns all round the room, most of it out of view).
  const at = all.find(
    (e) =>
      frameOf(e) === shot.frame &&
      e.x >= CROP.w / 2 &&
      e.x <= PAGE.w - CROP.w / 2 &&
      e.y >= CROP.h / 2 &&
      e.y <= PAGE.h - CROP.h / 2,
  );
  if (!at)
    throw new Error(
      `${shot.name}: no ${shot.kind} on sheet frame ${shot.frame} in view, held on ${JSON.stringify(all)}`,
    );
  console.log(
    `  ${shot.name}: tick ${at.tick}, ${shot.kind} ${at.id} at ${at.t} of ${at.spawn} ticks of its spawn ` +
      `(${Math.round((at.t / at.spawn) * 100)}%), sheet frame spawn_${shot.frame}, ${at.cssPerWorldPx * 2} device px a world px`,
  );
  await frames();
  await page.screenshot({ path: join(OUT, `${shot.name}.png`) });
  const clip = (w, h) => ({
    x: Math.round(at.x) - w / 2,
    y: Math.round(at.y) - h / 2,
    width: w,
    height: h,
  });
  await page.screenshot({ path: join(OUT, `${shot.name}-crop.png`), clip: clip(CROP.w, CROP.h) });
  zooms.push({
    path: join(OUT, `${shot.name}-zoom.png`),
    png: await page.screenshot({ clip: clip(40, 28) }),
  });
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean(window.__iot), null, { timeout: 30000 });
  // The picker is the server's to turn on; the dev server has it (`startRun` asks, and throws while it is off).
  await page.evaluate(
    ({ seed, encounter, list }) => {
      window.__held = '';
      window.__shot = 0;
      // Held on the first tick an enemy of the shot's kind is spawning and at least `quarters` quarters through
      // (past the half for 2: the diamond shows only after it). Each hold is let go by the script after its shot.
      const hold = (s) => {
        const shot = list[window.__shot];
        if (!shot) return false;
        const spawn = window.__iot.scene()?.session?.run.params.enemies[shot.kind]?.spawn;
        if (!spawn) return false;
        const e = s.enemies.find(
          (x) =>
            x.kind === shot.kind &&
            x.action === 'spawn' &&
            x.t * 2 > spawn &&
            x.t * 4 >= spawn * shot.quarters,
        );
        if (!e) return false;
        window.__held = shot.name;
        return true;
      };
      return window.__iot.startRun(seed, 'hookblade', undefined, encounter, {
        autopilot: {},
        speed: 1,
        hold,
      });
    },
    { seed: SEED, encounter: ENCOUNTER, list: SHOTS },
  );
  await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, {
    timeout: 15000,
  });
  const rooms = await page.evaluate(() => window.__iot.scene().session.run.params.run.encounter);
  if (rooms !== ENCOUNTER) throw new Error(`the run plays "${rooms}", not "${ENCOUNTER}"`);

  for (const [i, shot] of SHOTS.entries()) {
    await held(shot.name);
    await shots(shot);
    await page.evaluate((next) => {
      window.__shot = next;
      window.__held = '';
    }, i + 1);
  }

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
      { polling: 'raf', timeout: WAIT_MS * 2 },
    )
  ).jsonValue();
  if (end.hash !== end.replay)
    throw new Error(`the record replays to ${end.replay}, the run is at ${end.hash}`);
  console.log(
    `  the run ended ${end.status} at tick ${end.tick}; hash ${end.hash}, its replay the same`,
  );
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join(' | ')}`);

  const bench = await context.newPage();
  for (const z of zooms) writeFileSync(z.path, await enlarged(bench, z.png));
} finally {
  await browser.close();
}
