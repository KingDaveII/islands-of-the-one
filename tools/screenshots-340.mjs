#!/usr/bin/env node
/**
 * #340 (docs/screenshots/340): the stand-down mark on a non-hostile enemy (docs/design/readability.md §2d). No
 * family turns non-hostile yet, so the script forces it: a run starts, the Kindled stands, and once two Husks are
 * awake every one is made non-hostile in the page (`hostile: false` on the sim state, what `setHostile(e, false)`
 * writes) and the outer shell of the one nearest the middle of the page is halved, so a poise bar would show. Shots: the page and a crop round the
 * hurt Husk with the mark (`stand-down`), then the same frozen frame after it is made hostile again (`hostile-again`:
 * the mark gone, the poise bar back). It fails loudly when a mark is missing, is not where §2d puts it against the
 * drawn sprite, or outlives the flip by a drawn frame. The forced state is not in the run's record: for shots only.
 *
 * Needs the dev stack (`pnpm dev`; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-340.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-340` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/340`: the shots there are the task's record, and a plain rerun must not overwrite them (#503). To
 * replace the record on purpose, name that folder.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

/** Two drawn frames: what the page shows is drawn from the state as it is now. */
const frames = () =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** The marks drawn this frame, and each Husk's sprite as drawn (its origin and top row, world px) and its page box. */
const read = () =>
  page.evaluate(() => {
    const scene = window.__iot.scene();
    const canvas = window.__iot.game.canvas;
    const r = canvas.getBoundingClientRect();
    const css = r.width / canvas.width;
    // World px to the page, as the scene projects it (GameScene.toUi: the world view's place and zoom, its scroll).
    const fit = scene.worldFit;
    const toPage = (x, y) => ({
      x: r.left + (fit.x + (x - scene.scroll.x) * fit.zW) * css,
      y: r.top + (fit.y + (y - scene.scroll.y) * fit.zW) * css,
    });
    return {
      marks: scene.world.standDownMarks,
      poses: window.__iot.huskPoses(),
      husks: scene.session.state.enemies.map((h) => {
        const sprite = scene.world.characters.husks.get(h.id).sprite;
        return {
          id: h.id,
          hostile: h.hostile !== false,
          action: h.action,
          x: sprite.x,
          feetY: sprite.y,
          lift: scene.world.characters.huskLift(h),
          at: toPage(sprite.x, sprite.y - 24),
        };
      }),
    };
  });

async function shots(name, at) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  const clip = { x: Math.max(0, at.x - 90), y: Math.max(0, at.y - 70), width: 180, height: 140 };
  await page.screenshot({ path: join(OUT, `${name}-crop.png`), clip });
  console.log(`  ${name}.png, ${name}-crop.png`);
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean(window.__iot), null, { timeout: 30000 });
  await page.evaluate(() => window.__iot.startRun(7));
  await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, {
    timeout: 15000,
  });
  await page.evaluate(() => window.__iot.setInputSource(() => 0));
  // Two Husks awake: every enemy stands down from that tick on.
  await page.waitForFunction(
    () => {
      const s = window.__iot.scene()?.session.state;
      if (!s || s.enemies.filter((h) => h.action !== 'spawn').length < 2) return false;
      for (const h of s.enemies) h.hostile = false;
      return true;
    },
    null,
    { polling: 'raf', timeout: 60000 },
  );
  // They settle (a wind-up is dropped on the next tick, a spawn-in ends), then the sim is frozen for the shots.
  await page.waitForFunction(
    () => {
      const s = window.__iot.scene().session.state;
      for (const h of s.enemies) h.hostile = false;
      const done = s.enemies.every((h) => h.action === 'chase' && h.vx === 0 && h.vy === 0);
      if (done) window.__iot.setSpeed(0);
      return done;
    },
    null,
    { polling: 'raf', timeout: 60000 },
  );
  await frames();

  const before = await read();
  if (before.husks.length < 2) throw new Error(`expected two Husks, got ${before.husks.length}`);
  for (const h of before.husks) {
    const mark = before.marks.find((m) => m.id === h.id);
    if (!mark) throw new Error(`Husk ${h.id} is non-hostile and has no mark`);
    if (h.lift === null) throw new Error("the Husk sheet's pixels could not be read");
    // §2d: on the sprite's centre line, the mark's bottom row 3 world px above the top opaque row.
    if (mark.x !== h.x || mark.y !== h.feetY - h.lift - 3)
      throw new Error(
        `Husk ${h.id}: mark at (${mark.x}, ${mark.y}), sprite at x ${h.x}, top row ${h.feetY - h.lift}`,
      );
  }
  if (before.poses.some((p) => p.anim === 'telegraph'))
    throw new Error('a non-hostile Husk shows the telegraph');
  console.log(
    `  ${before.marks.length} marks over ${before.husks.length} non-hostile Husks, each 3 px over its sprite's top row`,
  );
  // The Husk nearest the middle of the page is hurt, so a hostile one would show its poise bar.
  // (one with room for the crop round it, if any is).
  const far = (h) =>
    Math.hypot(h.at.x - 640, h.at.y - 360) +
    (h.at.x < 100 || h.at.x > 1180 || h.at.y < 110 || h.at.y > 640 ? 10000 : 0);
  const hurt = [...before.husks].sort((a, b) => far(a) - far(b))[0];
  await page.evaluate((id) => {
    const h = window.__iot.scene().session.state.enemies.find((e) => e.id === id);
    h.shell[0] = Math.max(1, Math.floor(h.shell[0] / 2));
  }, hurt.id);
  await frames();
  await shots('stand-down', hurt.at);

  // Hostile again (the field gone, as setHostile(e, true) leaves it): the mark is gone on the next drawn frame.
  await page.evaluate((id) => {
    delete window.__iot.scene().session.state.enemies.find((h) => h.id === id).hostile;
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, hurt.id);
  const after = await read();
  if (after.marks.some((m) => m.id === hurt.id))
    throw new Error('the mark outlived the flip to hostile');
  if (after.marks.length !== before.marks.length - 1)
    throw new Error('another mark changed with the flip');
  console.log('  hostile again: its mark gone in the next drawn frame, the others unchanged');
  await shots('hostile-again', hurt.at);
} finally {
  await browser.close();
}
