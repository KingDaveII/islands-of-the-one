#!/usr/bin/env node
/**
 * #266 (docs/screenshots/266): the Scratcher in a run, drawn by the engine's stand-in (there is no sheet yet;
 * apps/client/src/render/placeholderEnemy.ts). The script starts the `unwritten-test` encounter through the picker
 * (`__iot.startRun(…, encounter)`), lets the sim's autopilot fight the first wave (Peelings, whose glass is what
 * there is to steal), then stands the Kindled still from the Scratchers' wave on so a Snatch lands, and holds the
 * run on exact ticks for the shots:
 *
 * - `snatch-windup`: a Scratcher winding up (pink, one arm out) with the lunge's path decal;
 * - `fleeing`: the thief running for a spawn point, its pouch lit, the HUD's Sparkglass count down;
 * - `escaped`: the tick it left the room with what it took;
 * - `results`: the results screen with its SPARKGLASS STOLEN row, after the autopilot plays the run out. Its three
 *   Sparkglass rows must add up (#460; that shot is also kept as docs/screenshots/460/results.png, made by running
 *   this script into a scratch folder and copying the one file).
 *
 * It fails loudly when the steal, the escape or the STOLEN row does not happen, when the page throws, and when the
 * run's record does not replay to the run's hash. Nothing is forced into the state: the shots are of a real run.
 *
 * Needs the dev stack (`pnpm dev`: the encounter picker is on there; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-266.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-266` (git-ignored), never to
 * `docs/screenshots/266`: its seven shots there are #266's record (`results.png` shows the FOUND of that day), and a plain
 * rerun must not overwrite them (#483). To replace the record on purpose, name that folder.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { activeScenes } from './lib/iot-page.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv[2] ?? join(ROOT, 'test-results/screenshots-266'));
const BASE = process.argv[3] ?? 'http://localhost:5173';
const SEED = 266;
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

/** Wait until the run is held on the tick `window.__shot` names. */
const held = (name) => page.waitForFunction((n) => window.__held === n, name, { polling: 'raf', timeout: WAIT_MS });

/** Where the enemy `id` (or the Kindled, for -1) is on the page, CSS px. */
const where = (id) =>
  page.evaluate((id) => {
    const scene = window.__iot.scene();
    const canvas = window.__iot.game.canvas;
    const r = canvas.getBoundingClientRect();
    const css = r.width / canvas.width;
    const fit = scene.worldFit;
    const s = scene.session.state;
    const b = id < 0 ? s.player : (s.enemies.find((e) => e.id === id) ?? s.player);
    // Sim units to world px (256 units a sim px, 2 world px a sim px), then to the page as the scene projects it.
    const wx = (b.x / 256) * 2;
    const wy = (b.y / 256) * 2;
    return { x: r.left + (fit.x + (wx - scene.scroll.x) * fit.zW) * css, y: r.top + (fit.y + (wy - scene.scroll.y) * fit.zW) * css };
  }, id);

async function shots(name, at) {
  await frames();
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  if (at) {
    const clip = { x: Math.max(0, Math.min(1280 - 320, at.x - 160)), y: Math.max(0, Math.min(720 - 220, at.y - 120)), width: 320, height: 220 };
    await page.screenshot({ path: join(OUT, `${name}-crop.png`), clip });
  }
  console.log(`  ${name}.png${at ? `, ${name}-crop.png` : ''}`);
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean(window.__iot), null, { timeout: 30000 });
  // The picker is the server's to turn on; the dev server has it (`startRun` asks, and throws while it is off).
  await page.evaluate(
    ({ seed, encounter }) => {
      window.__held = '';
      window.__thief = -1;
      // Held on: the first Snatch wind-up once it has locked; then (the Kindled standing) a thief well into its
      // flight; then the tick a thief has left with its glass. Each hold is let go by the script after its shot.
      window.__phase = 'windup';
      const hold = (s) => {
        // The autopilot fights the first wave; from the Scratchers' wave on the Kindled stands still, so a Snatch
        // runs its whole wind-up and lands (the bot would break it off or dodge it).
        if (!window.__standing && s.room.wave >= 1) {
          window.__standing = true;
          window.__iot.setInputSource(() => 0);
        }
        const scratchers = s.enemies.filter((e) => e.kind === 'scratcher');
        if (window.__phase === 'windup') {
          const w = scratchers.find((e) => e.action === 'windup' && e.t >= 22);
          if (w) {
            window.__thief = w.id;
            window.__held = 'windup';
            return true;
          }
        } else if (window.__phase === 'flee') {
          const f = scratchers.find((e) => (e.carried ?? 0) > 0 && (e.leaveIn ?? 0) > 0 && e.leaveIn <= 190);
          if (f) {
            window.__thief = f.id;
            window.__held = 'flee';
            return true;
          }
        } else if (window.__phase === 'escape') {
          if ((s.stats.stolen ?? 0) > 0) {
            window.__held = 'escape';
            return true;
          }
        }
        return false;
      };
      return window.__iot.startRun(seed, 'hookblade', undefined, encounter, { autopilot: {}, speed: 3, hold });
    },
    { seed: SEED, encounter: ENCOUNTER },
  );
  await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, { timeout: 15000 });
  const rooms = await page.evaluate(() => window.__iot.scene().session.run.params.run.encounter);
  if (rooms !== ENCOUNTER) throw new Error(`the run plays "${rooms}", not "${ENCOUNTER}"`);

  await held('windup');
  await shots('snatch-windup', await where(await page.evaluate(() => window.__thief)));

  // The Kindled still stands, so the Snatch lands and the thief runs.
  await page.evaluate(() => {
    window.__phase = 'flee';
    window.__held = '';
  });
  await held('flee');
  const flee = await page.evaluate(() => {
    const s = window.__iot.scene().session.state;
    const e = s.enemies.find((x) => x.id === window.__thief);
    return { carried: e.carried, sparkglass: s.sparkglass };
  });
  if (!(flee.carried > 0)) throw new Error('no thief carries Sparkglass');
  console.log(`  a Scratcher flees with ${flee.carried}; the Kindled carries ${flee.sparkglass}`);
  await shots('fleeing', await where(await page.evaluate(() => window.__thief)));

  await page.evaluate(() => {
    window.__phase = 'escape';
    window.__held = '';
  });
  await held('escape');
  await page.evaluate(() => {
    // A few ticks on, so the frame shows the room without it and the floater over where it left.
    const at = window.__iot.scene().session.state.tick + 12;
    window.__phase = 'done';
    window.__held = '';
    window.__iot.setHold((s) => {
      if (s.tick < at) return false;
      window.__held = 'escaped';
      return true;
    });
  });
  await held('escaped');
  const stolen = await page.evaluate(() => window.__iot.scene().session.state.stats.stolen ?? 0);
  if (!(stolen > 0)) throw new Error('nothing was stolen for good');
  await shots('escaped', await where(-1));

  // The autopilot plays the run out, held on its last tick for the determinism check.
  await page.evaluate(() => {
    window.__held = '';
    window.__iot.setInputSource(null);
    window.__iot.setSpeed(5);
    window.__iot.setHold(null);
  });
  await page.waitForFunction(() => window.__iot.scene()?.session.state.status !== 'playing', null, { polling: 'raf', timeout: WAIT_MS * 2 });
  const end = await page.evaluate(() => {
    const s = window.__iot.scene().session.state;
    const hash = window.__iot.hash();
    return { status: s.status, tick: s.tick, stolen: s.stats.stolen ?? 0, hash, replay: window.__iot.replayHash(window.__iot.record()) };
  });
  if (end.hash !== end.replay) throw new Error(`the record replays to ${end.replay}, the run is at ${end.hash}`);
  console.log(`  the run ended ${end.status} at tick ${end.tick}, ${end.stolen} stolen; hash ${end.hash}, its replay the same`);

  await page.waitForFunction(() => window.__iot.game.scene.isActive('results'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  if (!(await activeScenes(page)).includes('results')) throw new Error('no results screen');
  const row = await page.evaluate(() => {
    const scene = window.__iot.game.scene.getScene('results');
    return scene.children.list.some((o) => o.text === 'SPARKGLASS STOLEN');
  });
  if (!row) throw new Error('the results screen has no SPARKGLASS STOLEN row');
  // #460: the three Sparkglass rows add up. FOUND counts the stolen glass; KEPT is FOUND minus STOLEN on a clear,
  // half of that (rounded down) on a death. Read off the drawn rows, not the run.
  const glass = await page.evaluate(() => {
    const scene = window.__iot.game.scene.getScene('results');
    const texts = scene.children.list.filter((o) => typeof o.text === 'string');
    const value = (prefix) => {
      const name = texts.find((o) => o.text.startsWith(prefix));
      // STOLEN is drawn with a minus (the sum, #491): the amount is what is read here.
      const drawn = name && texts.find((o) => o !== name && o.y === name.y && /^-?\d+$/.test(o.text));
      return drawn ? Math.abs(Number(drawn.text)) : null;
    };
    return { found: value('SPARKGLASS FOUND'), stolen: value('SPARKGLASS STOLEN'), kept: value('SPARKGLASS KEPT') };
  });
  if (glass.found === null || glass.stolen === null || glass.kept === null) throw new Error(`a Sparkglass row is missing: ${JSON.stringify(glass)}`);
  const carried = glass.found - glass.stolen;
  const kept = end.status === 'cleared' ? carried : Math.floor(carried / 2);
  if (glass.kept !== kept) throw new Error(`the rows do not add up: FOUND ${glass.found}, STOLEN ${glass.stolen}, KEPT ${glass.kept}`);
  console.log(`  the results read FOUND ${glass.found}, STOLEN ${glass.stolen}, KEPT ${glass.kept}`);
  await shots('results');
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
} finally {
  await browser.close();
}
