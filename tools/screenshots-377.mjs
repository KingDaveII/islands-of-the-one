#!/usr/bin/env node
/**
 * #377 (docs/screenshots/377): the Take of a placed Pickup, end to end in the shipped room. A new account and Kindled
 * play real runs against the dev stack, in the Shell Gallery, where the Glowing Shell stands on its stand-in cell
 * (16, 6). Nothing is faked: the sim's autopilot clears the first room, then a scripted input (part of the run's
 * record, like any input) walks the Kindled to the Shell and presses Interact; what shows is what the server answered.
 *
 *   01-shell-prompt.png   the Shell with its shadow, the TAKE prompt and LORE's tooltip (Calm, in reach)
 *   02-pack-full.png      the pack filled with `inv:grant`: the press answers "Your pack is full.", the Shell stands
 *   03-taken-float.png    a slot freed (a move to the store), the same press: the bare cell and `+1 GLOWING SHELL`
 *   04-bare-cell.png      a second run: the bare cell, no prompt, no tooltip
 *
 * Each also as a crop round the cell (`*-crop.png`, 200 x 120 UI px). The page is 960 x 540 at 2 device px per CSS
 * px, so one UI px is 4 device px.
 *
 * Needs the dev stack (`pnpm dev`) on a database the `inv:grant` CLI reaches (`DATABASE_URL`, or `PGLITE_DIR`).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-377.mjs [outDir] [baseUrl] [seed]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-377` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/screenshots/377`: the shots there are the task's record, and a plain rerun must not overwrite them (#503). To
 * replace the record on purpose, name that folder.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const SEED = Number(process.argv[4] ?? 1298);
const UI_W = 480;
const ROOM = 'Shell Gallery';
const PICKUP = 'glowing-shell';

const data = (file) => JSON.parse(readFileSync(join(ROOT, 'packages/shared/data', file), 'utf8'));
const inventoryData = data('inventory.json');
const placement = data('interactables.json').placements.find((p) => p.template === ROOM && p.id === PICKUP);
if (!placement) throw new Error(`interactables.json places no ${PICKUP} in the ${ROOM}`);

/** Sim units per sim px, from the sim's source (a tile is 16 sim px). */
const SUB = Number(/export const SUB = (\d+)/.exec(readFileSync(join(ROOT, 'packages/sim/src/fixed.ts'), 'utf8'))?.[1]);
if (!Number.isInteger(SUB) || SUB <= 0) throw new Error('could not read SUB from packages/sim/src/fixed.ts');

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const username = `take${Date.now() % 100000}`;
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${script} ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};
const api = (route, body) =>
  page.evaluate(
    async ({ route, body }) => {
      const res = await fetch(route, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
      const text = await res.text();
      return { status: res.status, body: text === '' ? null : JSON.parse(text) };
    },
    { route, body },
  );
const placed = () => page.evaluate(() => window.__iot.placed());
async function until(pred, what, tries = 300, every = 50) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    last = await placed();
    if (last && pred(last)) return last;
    await sleep(every);
  }
  throw new Error(`never: ${what} (last: ${JSON.stringify(last)})`);
}

/** The whole page, and a crop of 200 x 120 UI px round the Shell's cell. */
async function shot(name) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  const clip = await page.evaluate(
    ({ col, row, UI_W }) => {
      const scene = window.__iot.scene();
      const r = window.__iot.game.canvas.getBoundingClientRect();
      const k = r.width / UI_W;
      const at = scene.toUi(col * 16 + 8, row * 16 + 8);
      const x = Math.max(0, Math.min(UI_W - 200, Math.round(at.x) - 100));
      const y = Math.max(0, Math.round(at.y) - 84);
      return { x: r.left + x * k, y: r.top + y * k, width: 200 * k, height: 120 * k };
    },
    { col: placement.col, row: placement.row, UI_W },
  );
  await page.screenshot({ path: join(OUT, `${name}-crop.png`), clip });
  console.log(`  ${name}.png, ${name}-crop.png`);
}

/**
 * A run in the Shell Gallery: the autopilot fights until the first room is cleared and Calm, then the script's input
 * walks the Kindled round the central block to a point beside the Shell (18 sim px west, 12 south: clear of the prompt) and stands. `window.__take.press`
 * makes the next tick's input an Interact press.
 */
async function runToShell() {
  await page.evaluate(({ seed, room }) => window.__iot.startRun(seed, 'hookblade', [room], undefined, { autopilot: {}, speed: 4 }), { seed: SEED, room: ROOM });
  await page.waitForFunction((seed) => window.__iot.scene()?.session.seed === seed, SEED, { timeout: 30000 });
  await page.evaluate(
    ({ col, row, SUB }) => {
      const note = { press: false, there: false, walking: false };
      window.__take = note;
      const scene = window.__iot.scene();
      const session = scene.session;
      const step = () => {
        if (window.__iot.scene() !== scene || window.__take !== note) return;
        const st = session.state;
        if (!note.walking && st.status === 'playing' && st.roomIndex === 0 && st.room.phase === 'cleared' && st.context === 'calm') {
          note.walking = true;
          session.speed = 1;
          session.inputSource = (s) => {
            const px = s.player.x / SUB;
            const py = s.player.y / SUB;
            const goal = { x: col * 16 + 8 - 18, y: row * 16 + 8 + 12 };
            // Round the central block (rows 8-9, columns 14-17): west to column 11, north to the Shell's row, then east.
            let to = goal;
            if (py > goal.y + 6 && px > 11.5 * 16 + 4) to = { x: 11.5 * 16, y: py };
            else if (py > goal.y + 6) to = { x: px, y: goal.y };
            const dx = to.x - px;
            const dy = to.y - py;
            const press = note.press ? 256 : 0;
            note.press = false;
            // Aim east, at the Shell.
            if (Math.hypot(dx, dy) < 2) {
              note.there = to === goal;
              return (press << 23) >>> 0;
            }
            const dir = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 256) & 255;
            return ((dir << 12) | (7 << 20) | (press << 23)) >>> 0;
          };
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    { col: placement.col, row: placement.row, SUB },
  );
  await page.waitForFunction(() => window.__take.there === true, null, { timeout: 240000 });
  await sleep(400);
}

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
    { username, password: 'correct horse battery' },
  );
  if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
  await page.reload();
  await page.waitForFunction(() => window.__iot?.game.scene.isActive('start'), null, { timeout: 30000 });

  // 1. The Shell, its prompt and its tooltip.
  console.log(`run 1: seed ${SEED}, the ${ROOM}`);
  await runToShell();
  const standing = await until((p) => p.prompt === 'TAKE' && p.tip !== null, 'the TAKE prompt and the tooltip at the Shell');
  console.log(`  drawn: ${JSON.stringify(standing.things)}; the tip: "${standing.tip.text}"`);
  if (standing.things[0]?.look !== 'standing' || standing.things[0].shadow.w === 0) throw new Error('the Shell does not stand with its shadow');
  await shot('01-shell-prompt');

  // 2. A full pack: the press is refused with LORE's line, the Shell stands, the prompt stays.
  const slot = inventoryData.slotSize.material;
  const before = await api('/api/inventory');
  const used = before.body.pack.length;
  cli('inv:grant', 'black-stone', String(slot * (inventoryData.packSlots - used)), 'pack');
  await page.evaluate(() => (window.__take.press = true));
  const full = await until((p) => p.tip?.text === 'Your pack is full.', 'the full-pack line');
  if (full.things[0]?.look !== 'standing' || full.prompt !== 'TAKE') throw new Error(`a refused Take moved the Shell: ${JSON.stringify(full)}`);
  await sleep(100);
  await shot('02-pack-full');
  // A second refused press shows it again (one line, never two): let it go, press, and it is back.
  await until((p) => p.tip?.text !== 'Your pack is full.', 'the line to leave after its hold', 200, 50);
  await page.evaluate(() => (window.__take.press = true));
  await until((p) => p.tip?.text === 'Your pack is full.', 'the full-pack line on the second refused press');
  console.log('  refused twice, the line shown both times');

  // 3. A slot freed: the same press takes it. The bare cell in that frame, the float over it.
  const move = await api('/api/inventory/move', { itemId: 'black-stone', from: 'pack', to: 'store', quantity: slot });
  if (move.status !== 200) throw new Error(`the move to the store failed: ${move.status} ${JSON.stringify(move.body)}`);
  // The float lives 900 ms: a watcher in the page stops the game loop 150 ms after the bare cell shows, so both shots
  // are of that one frame (pacing only; the loop wakes after them).
  await page.evaluate(() => {
    let since = null;
    const watch = (t) => {
      const look = window.__iot.placed()?.things[0]?.look;
      if (look === 'bare' && since === null) since = t;
      if (since !== null && t - since >= 150) {
        window.__iot.game.loop.sleep();
        window.__take.frozen = true;
        return;
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    window.__take.press = true;
  });
  await page.waitForFunction(() => window.__take.frozen === true, null, { timeout: 30000 });
  const taken = await placed();
  if (taken.things[0]?.look !== 'bare' || taken.prompt !== null || taken.things[0].shadow.w !== 0)
    throw new Error(`after the Take the cell is not bare, or has a prompt or a shadow: ${JSON.stringify(taken)}`);
  const floats = await page.evaluate(() => {
    const walk = (o) => (o.list ? o.list.flatMap(walk) : o.type === 'BitmapText' && o.visible ? [o.text] : []);
    return [...new Set(window.__iot.scene().children.list.flatMap(walk))].filter((t) => t.startsWith('+'));
  });
  if (!floats.includes('+1 GLOWING SHELL')) throw new Error(`no +1 GLOWING SHELL float on screen: ${JSON.stringify(floats)}`);
  await shot('03-taken-float');
  await page.evaluate(() => window.__iot.game.loop.wake());
  console.log(`  taken; floats on screen at the shot: ${JSON.stringify(floats)}`);
  const inv = await api('/api/inventory');
  const shell = inv.body.pack.find((s) => s.itemId === PICKUP);
  console.log(`  the pack now holds: ${JSON.stringify(shell)}`);
  if (!shell) throw new Error('the pack holds no Glowing Shell after the Take');
  const gone = await api('/api/pickups');
  console.log(`  GET /api/pickups: ${JSON.stringify(gone.body)}`);

  // 4. A second visit: the bare cell, no prompt, no tooltip.
  console.log('run 2: the same room again');
  await runToShell();
  const bare = await until((p) => p.things[0]?.look === 'bare', 'the bare cell on the second visit');
  if (bare.prompt !== null || bare.tip !== null) throw new Error(`the bare cell prompts: ${JSON.stringify(bare)}`);
  console.log(`  drawn: ${JSON.stringify(bare.things)}; prompt ${bare.prompt}, tip ${bare.tip}`);
  await shot('04-bare-cell');
} finally {
  await browser.close();
}
