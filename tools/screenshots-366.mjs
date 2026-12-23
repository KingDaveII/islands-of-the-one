#!/usr/bin/env node
/**
 * #366 (docs/screenshots/366): the results screen's Rations line with a LOST part, for ART (the line is the one
 * `rationLine` in apps/client/src/game/serverRun.ts writes from the server's settle). A new account and Kindled play
 * one real run on a fixed seed: the sim's autopilot fights until the first chest is open and its Rations are in the
 * slots, the script eats one (the Item 1 press, one tick), and from then on the Kindled stands still whenever a Husk
 * is in the room (the autopilot only walks it on between fights), so it dies. A death credits none of its finds
 * (docs/design/inventory.md → Runs), so the settled line reads USED and LOST and no FOUND. Nothing is faked: the
 * line is what the server answered, and the script prints the settle beside it.
 *
 * Shots: the whole results screen (`results-lost.png`) and a crop round the Rations line, 280 x 40 UI px with the
 * panel's foot above it (`results-lost-line.png`). The switch from the autopilot is made on a frame, so the tick of
 * the bite can differ by one between runs; the settle printed is the one in the shot. The page is 960 x 540 at 2 device px per CSS px, so
 * one UI px is 4 device px in every shot.
 *
 * Needs the dev stack (`pnpm dev`; PGlite will do).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-366.mjs [outDir] [baseUrl] [seed]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-366` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/366`: the shots there are the task's record, and a plain rerun must not overwrite them (#503). To
 * replace the record on purpose, name that folder.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const SEED = Number(process.argv[4] ?? 1298);
const UI_W = 480;
/** `Button.Item1` in the packed input (packages/sim/src/input.ts): bit 6 of the buttons, which start at bit 23. */
const ITEM1 = (64 << 23) >>> 0;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const frames = (n = 2) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);

try {
  await page.goto(BASE);
  await page.waitForFunction(() => window.__iot?.game.scene.isActive('account'), null, { timeout: 30000 });
  const setup = await page.evaluate(
    async ({ username, password }) => {
      const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const reg = await post('/api/register', { username, password });
      const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
      return [reg.status, k.status];
    },
    { username: `lost${Date.now() % 100000}`, password: 'correct horse battery' },
  );
  if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
  await page.reload();
  await page.waitForFunction(() => window.__iot?.game.scene.isActive('start'), null, { timeout: 30000 });

  // The run: the autopilot from tick 0, four times the speed.
  await page.evaluate((seed) => window.__iot.startRun(seed, 'hookblade', undefined, undefined, { autopilot: {}, speed: 4 }), SEED);
  await page.waitForFunction((seed) => window.__iot.scene()?.session.seed === seed, SEED, { timeout: 30000 });
  console.log(`run: seed ${SEED}, the autopilot playing to the first chest`);

  // Every frame: once the first chest's Rations are in the slots, one tick of Item 1; after that the Kindled stands
  // still while a Husk lives in the room, and the autopilot walks it on while none does.
  await page.evaluate((ITEM1) => {
    const note = { ate: null, chest: null };
    window.__lost = note;
    const step = () => {
      const scene = window.__iot.scene();
      if (!scene) return;
      const session = scene.session;
      const st = session.state;
      if (st.status === 'playing') {
        const slot = st.player.items[0];
        if (note.ate === null) {
          if (st.chestsOpened >= 1 && slot && slot.id === 'ration' && slot.count > 0) {
            note.chest = { tick: st.tick, count: slot.count };
            let pressed = false;
            session.inputSource = (s) => {
              if (pressed) return 0;
              pressed = true;
              note.ate = s.tick;
              return ITEM1;
            };
          }
        } else {
          const fight = st.enemies.some((e) => e.core > 0);
          session.inputSource = fight ? () => 0 : null;
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, ITEM1);

  await page.waitForFunction(() => window.__iot.game.scene.isActive('results'), null, { timeout: 240000 });
  const note = await page.evaluate(() => window.__lost);
  if (note.ate === null) throw new Error(`seed ${SEED}: the run ended before a chest's Rations reached the slots; try another seed`);
  console.log(`  the first chest filled slot 1 with ${note.chest.count} by tick ${note.chest.tick}; ate one on tick ${note.ate}`);
  await page.waitForFunction(() => window.__iot.runSettle() !== null, null, { timeout: 30000 });
  const settle = await page.evaluate(() => window.__iot.runSettle());
  console.log(`  the server's settle: ${settle.status} after ${settle.ticks} ticks; ${JSON.stringify(settle.items)}`);
  if (settle.status !== 'dead') throw new Error(`seed ${SEED}: the run ended ${settle.status}, not in a death; try another seed`);

  // The line as drawn: the word RATIONS and the label right of it, on the same row.
  await frames(6);
  const line = await page.evaluate(() => {
    const scene = window.__iot.game.scene.getScene('results');
    const texts = scene.children.list.filter((o) => o.type === 'BitmapText');
    const word = texts.find((t) => t.text === 'RATIONS');
    if (!word) return null;
    const value = texts.find((t) => t !== word && t.y === word.y);
    return value ? { text: value.text, y: word.y, left: word.x, right: Math.round(value.x + value.width), width: Math.round(value.width) } : null;
  });
  if (!line) throw new Error('the results screen shows no RATIONS line');
  console.log(`  RATIONS  ${line.text}  (the value ${line.width} UI px wide; the line spans x ${line.left}..${line.right} of ${UI_W})`);
  if (!/LOST \d+/.test(line.text)) throw new Error(`the Rations line has no LOST part: "${line.text}"`);
  if (/FOUND/.test(line.text)) throw new Error(`a death's Rations line shows FOUND: "${line.text}"`);

  await page.screenshot({ path: join(OUT, 'results-lost.png') });
  console.log('  results-lost.png');
  const box = await page.evaluate(() => {
    const r = window.__iot.game.canvas.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width };
  });
  const k = box.width / UI_W;
  if (!Number.isInteger(k)) throw new Error(`the canvas is ${box.width} CSS px wide: not a whole number of px per UI px`);
  await page.screenshot({ path: join(OUT, 'results-lost-line.png'), clip: { x: box.x + 100 * k, y: box.y + (line.y - 20) * k, width: 280 * k, height: 40 * k } });
  console.log('  results-lost-line.png');
} finally {
  await browser.close();
}
