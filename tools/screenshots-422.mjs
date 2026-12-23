#!/usr/bin/env node
/**
 * #422 (docs/screenshots/422): the spawn-in of a Scratcher beside a Husk's (docs/design/readability.md §2e rule 5).
 * Every enemy spawns in with the engine's shrinking ring; the `husk-core` dot at the ring's centre in the second
 * half is the Husks' alone. The script starts the `unwritten-test` encounter through the picker
 * (`__iot.startRun(…, encounter)`) and holds the run on exact ticks:
 *
 * - `peeling-spawn`: the first wave (Peelings) three quarters through its spawn: each ring with its core dot;
 * - `scratcher-spawn`: the second wave (Scratchers) at the same point of its spawn: the rings alone, no body yet.
 *
 * Each also as a crop round one spawning enemy (`*-crop.png`). It fails loudly when the held enemy is not spawning
 * past the half, when the page throws, and when the run's record does not replay to the run's hash. Nothing is
 * forced into the state: the shots are of a real run.
 *
 * Needs the dev stack (`pnpm dev`: the encounter picker is on there; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-422.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-422` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/422`: the shots there are the task's record, and a plain rerun must not overwrite them (#503). To
 * replace the record on purpose, name that folder.
 *
 * #476 (docs/screenshots/476): the same run, seed and ticks after the core dot got its `hollow-deep` ring (the 13 px
 * diamond: the 5 px `husk-core` plus inside 8 px of `hollow-deep`), taken with
 * `node tools/screenshots-422.mjs docs/screenshots/476`; only the two `peeling-spawn` shots are kept there (the
 * Scratcher's came out pixel for pixel as in 422). The pictures in 422 stay as the record of the dot before.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { cameraRest } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const SEED = 422;
const ENCOUNTER = 'unwritten-test';
const WAIT_MS = 120_000;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

/** Two drawn frames: what the page shows is drawn from the state as it is now. */
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** Wait until the run is held on the tick `window.__held` names. */
const held = (name) => page.waitForFunction((n) => window.__held === n, name, { polling: 'raf', timeout: WAIT_MS });

/** Where the enemy `id` is on the page, CSS px. */
const where = (id) =>
  page.evaluate((id) => {
    const scene = window.__iot.scene();
    const canvas = window.__iot.game.canvas;
    const r = canvas.getBoundingClientRect();
    const css = r.width / canvas.width;
    const fit = scene.worldFit;
    const b = scene.session.state.enemies.find((e) => e.id === id);
    // Sim units to world px (256 units a sim px, 2 world px a sim px), then to the page as the scene projects it.
    const wx = (b.x / 256) * 2;
    const wy = (b.y / 256) * 2;
    return { x: r.left + (fit.x + (wx - scene.scroll.x) * fit.zW) * css, y: r.top + (fit.y + (wy - scene.scroll.y) * fit.zW) * css };
  }, id);

/** The enemy the hold picked: its kind, action and how far through its spawn it is. */
const picked = () =>
  page.evaluate(() => {
    const scene = window.__iot.scene();
    const e = scene.session.state.enemies.find((x) => x.id === window.__picked);
    const spawn = scene.session.run.params.enemies[e.kind].spawn;
    const spawning = scene.session.state.enemies.filter((x) => x.kind === e.kind && x.action === 'spawn').length;
    return { id: e.id, kind: e.kind, action: e.action, f: e.t / Math.max(1, spawn), spawning, tick: scene.session.state.tick };
  });

async function shots(name, kind) {
  const e = await picked();
  if (e.kind !== kind || e.action !== 'spawn' || !(e.f > 0.5)) throw new Error(`${name}: held on ${JSON.stringify(e)}`);
  console.log(`  tick ${e.tick}: ${e.spawning} ${kind}(s) spawning, ${Math.round(e.f * 100)}% through`);
  // The camera rests first: it eases on under a held run, and a place read while it moves is not where the next frame
  // draws it (tools/lib/iot-page.mjs; #511). It moves in this room too: the shots in docs/screenshots/422 and 476 were
  // taken before this wait, so their crops have the enemy up to 15 CSS px off the middle and the floor a little along.
  await cameraRest(page, WAIT_MS);
  const at = await where(e.id);
  await frames();
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  const clip = { x: Math.max(0, Math.min(1280 - 200, at.x - 100)), y: Math.max(0, Math.min(720 - 140, at.y - 70)), width: 200, height: 140 };
  await page.screenshot({ path: join(OUT, `${name}-crop.png`), clip });
  console.log(`  ${name}.png, ${name}-crop.png`);
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean(window.__iot), null, { timeout: 30000 });
  // The picker is the server's to turn on; the dev server has it (`startRun` asks, and throws while it is off).
  await page.evaluate(
    ({ seed, encounter }) => {
      window.__held = '';
      window.__picked = -1;
      window.__phase = 'peeling';
      // Held on the first tick an enemy of the phase's kind is three quarters through its spawn-in (the core dot,
      // where there is one, shows from the half on). Each hold is let go by the script after its shot.
      const hold = (s) => {
        const kind = window.__phase;
        if (kind !== 'peeling' && kind !== 'scratcher') return false;
        const spawn = window.__iot.scene()?.session?.run.params.enemies[kind]?.spawn;
        if (!spawn) return false;
        const e = s.enemies.find((x) => x.kind === kind && x.action === 'spawn' && x.t * 4 >= spawn * 3);
        if (!e) return false;
        window.__picked = e.id;
        window.__held = kind;
        return true;
      };
      return window.__iot.startRun(seed, 'hookblade', undefined, encounter, { autopilot: {}, speed: 1, hold });
    },
    { seed: SEED, encounter: ENCOUNTER },
  );
  await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, { timeout: 15000 });
  const rooms = await page.evaluate(() => window.__iot.scene().session.run.params.run.encounter);
  if (rooms !== ENCOUNTER) throw new Error(`the run plays "${rooms}", not "${ENCOUNTER}"`);

  await held('peeling');
  await shots('peeling-spawn', 'peeling');

  // The autopilot fights the Peelings; the Scratchers are the next wave.
  await page.evaluate(() => {
    window.__phase = 'scratcher';
    window.__held = '';
    window.__iot.setSpeed(3);
  });
  await held('scratcher');
  await shots('scratcher-spawn', 'scratcher');

  // The autopilot plays the run out, held on its last tick for the determinism check.
  await page.evaluate(() => {
    window.__phase = 'done';
    window.__held = '';
    window.__iot.setSpeed(5);
    window.__iot.setHold(null);
  });
  await page.waitForFunction(() => window.__iot.scene()?.session.state.status !== 'playing', null, { polling: 'raf', timeout: WAIT_MS * 2 });
  const end = await page.evaluate(() => {
    const s = window.__iot.scene().session.state;
    const hash = window.__iot.hash();
    return { status: s.status, tick: s.tick, hash, replay: window.__iot.replayHash(window.__iot.record()) };
  });
  if (end.hash !== end.replay) throw new Error(`the record replays to ${end.replay}, the run is at ${end.hash}`);
  console.log(`  the run ended ${end.status} at tick ${end.tick}; hash ${end.hash}, its replay the same`);
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
} finally {
  await browser.close();
}
