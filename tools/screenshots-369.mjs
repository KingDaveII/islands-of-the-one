#!/usr/bin/env node
/**
 * #369 (docs/screenshots/369): the stand-down mark after ART's #353 (docs/design/readability.md §2d): a `hollow-deep`
 * V in a `hollow-dusk` outline with the notch left open, over the floor and next to a wall top. As in
 * tools/screenshots-340.mjs no family turns non-hostile yet, so the script forces it: a run starts, the Kindled
 * stands, and once two Husks are awake every one is made non-hostile in the page (`hostile: false` on the sim state,
 * what `setHostile(e, false)` writes) and the sim is frozen. Shots: the page and a crop round the Husk nearest the
 * middle of the page (`floor`), then another Husk is put under a wall in view, so its mark is drawn over
 * the wall's face (`wall-face`), and beside a wall with no face on that side, so its mark is next to the wall's dark
 * top (`wall-top`). It fails loudly when a mark is missing or is not where §2d puts it against
 * the drawn sprite. The forced state and the moved Husk are not in the run's record: for shots only.
 *
 * Needs the dev stack (`pnpm dev`; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-369.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-369` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/369`: the shots there are the task's record, and a plain rerun must not overwrite them (#503). To
 * replace the record on purpose, name that folder.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
/** One tile in sim units (packages/sim/src/fixed.ts: 16 px of 256 sub-pixels). */
const TILE = 16 * 256;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

/** Two drawn frames: what the page shows is drawn from the state as it is now. */
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** The marks drawn this frame, and each Husk's sprite as drawn (its origin and top row, world px) and its page point. */
const read = () =>
  page.evaluate(() => {
    const scene = window.__iot.scene();
    const canvas = window.__iot.game.canvas;
    const r = canvas.getBoundingClientRect();
    const css = r.width / canvas.width;
    // World px to the page, as the scene projects it (GameScene.toUi: the world view's place and zoom, its scroll).
    const fit = scene.worldFit;
    const toPage = (x, y) => ({ x: r.left + (fit.x + (x - scene.scroll.x) * fit.zW) * css, y: r.top + (fit.y + (y - scene.scroll.y) * fit.zW) * css });
    return {
      marks: scene.world.standDownMarks,
      husks: scene.session.state.enemies.map((h) => {
        const sprite = scene.world.characters.husks.get(h.id).sprite;
        return {
          id: h.id,
          x: sprite.x,
          feetY: sprite.y,
          lift: scene.world.characters.huskLift(h),
          at: toPage(sprite.x, sprite.y - 24),
        };
      }),
    };
  });

/** Every Husk has its mark where §2d puts it: on the centre line, its bottom row 3 world px over the top opaque row. */
function checkMarks(state) {
  for (const h of state.husks) {
    const mark = state.marks.find((m) => m.id === h.id);
    if (!mark) throw new Error(`Husk ${h.id} is non-hostile and has no mark`);
    if (h.lift === null) throw new Error("the Husk sheet's pixels could not be read");
    if (mark.x !== h.x || mark.y !== h.feetY - h.lift - 3)
      throw new Error(`Husk ${h.id}: mark at (${mark.x}, ${mark.y}), sprite at x ${h.x}, top row ${h.feetY - h.lift}`);
  }
}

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
  await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, { timeout: 15000 });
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
  checkMarks(before);
  console.log(`  ${before.marks.length} marks over ${before.husks.length} non-hostile Husks, each 3 px over its sprite's top row`);
  // On the floor: the Husk nearest the middle of the page (one with room for the crop round it, if any is).
  const far = (h) => Math.hypot(h.at.x - 640, h.at.y - 360) + (h.at.x < 100 || h.at.x > 1180 || h.at.y < 110 || h.at.y > 640 ? 10000 : 0);
  const sorted = [...before.husks].sort((a, b) => far(a) - far(b));
  await shots('floor', sorted[0].at);

  // By a wall: another Husk is put where a wall is the backing or the neighbour of its mark, on a tile in view and
  // clear of the HUD. `face`: on the floor tile under a wall, close up to it, so the mark is over the wall's face.
  // `top`: on a floor tile beside a wall with no face on that side (wall above and below that one too), so the mark is
  // next to the wall's dark top.
  const moved = sorted[1];
  const place = (kind) =>
    page.evaluate(
      ({ id, tile, kind }) => {
        const scene = window.__iot.scene();
        const s = scene.session.state;
        const h = s.enemies.find((e) => e.id === id);
        const canvas = window.__iot.game.canvas;
        const r = canvas.getBoundingClientRect();
        const css = r.width / canvas.width;
        const fit = scene.worldFit;
        // Sim units to the page: 256 units a sim px, 2 world px a sim px, then as the scene projects world px.
        const toPage = (x, y) => ({
          x: r.left + (fit.x + (x / 128 - scene.scroll.x) * fit.zW) * css,
          y: r.top + (fit.y + (y / 128 - scene.scroll.y) * fit.zW) * css,
        });
        // Walls and pillars (`isSolid` in packages/sim/src/rooms.ts, the door aside).
        const solid = (col, row) => '#o'.includes(s.room.tiles[row]?.[col] ?? '#');
        const px = tile / 16;
        let best = null;
        for (let row = 0; row < s.room.rows; row++) {
          for (let col = 0; col < s.room.cols; col++) {
            if (solid(col, row)) continue;
            let spot = null;
            if (kind === 'face' && solid(col, row - 1)) spot = { x: col * tile + tile / 2, y: row * tile + 6 * px };
            for (const side of [1, -1]) {
              if (kind !== 'top' || spot) continue;
              if (![-1, 0, 1].every((d) => solid(col + side, row + d)) || solid(col, row - 1) || solid(col, row - 2)) continue;
              spot = { x: col * tile + tile / 2 + side * px, y: row * tile + tile / 2 };
            }
            if (!spot) continue;
            const at = toPage(spot.x, spot.y);
            if (at.x < 420 || at.x > 1150 || at.y < 150 || at.y > 660) continue;
            const d = Math.hypot(at.x - 640, at.y - 360);
            if (!best || d < best.d) best = { ...spot, col, row, d };
          }
        }
        if (!best) return null;
        h.x = best.x;
        h.y = best.y;
        return { col: best.col, row: best.row };
      },
      { id: moved.id, tile: TILE, kind },
    );
  for (const kind of ['face', 'top']) {
    const put = await place(kind);
    if (!put) throw new Error(`no floor tile in view for the wall-${kind} shot`);
    await frames();
    const after = await read();
    checkMarks(after);
    console.log(`  Husk ${moved.id} on tile (${put.col}, ${put.row}), by a wall's ${kind}: its mark still 3 px over its sprite's top row`);
    await shots(`wall-${kind}`, after.husks.find((h) => h.id === moved.id).at);
  }
} finally {
  await browser.close();
}
