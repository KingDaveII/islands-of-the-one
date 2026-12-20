#!/usr/bin/env node
/**
 * #295 (docs/reports/media/2026-12-10-1545): the rack panel's footer. A new account and Kindled land on the holding
 * (the kit hangs the Hookblade); the Sling and the Keelmaul are granted onto the rack with `inv:grant`. Use on the
 * rack opens the panel: with no refusal it ends under its last row, no footer. Choosing the Sling (not ready) is
 * refused: the footer (a divider and the server's line) grows the panel downward by 22 UI px, its top where it was;
 * once the line has gone the footer goes too. Shots at 1280 x 720, deviceScaleFactor 2.
 *
 * Needs the dev stack on Postgres (`pnpm dev` with DATABASE_URL set; the CLI writes to the same database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-295.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-295` (git-ignored; tools/lib/shots-dir.mjs), never to
 * `docs/reports/media/2026-12-10-1545`: the shots there are the task's record, and a plain rerun must not overwrite
 * them (#503). To replace the record on purpose, name that folder.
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const scenes = () => page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key) ?? []);

async function waitScene(key, tries = 100) {
  for (let i = 0; i < tries; i++) {
    if ((await scenes()).includes(key)) return;
    await sleep(100);
  }
  throw new Error(`scene ${key} never started (active: ${(await scenes()).join(', ')})`);
}

async function shot(name, settle = 300) {
  await sleep(settle);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

const holding = () => page.evaluate(() => window.__iot.holding());
/** Waits until the holding scene's snapshot satisfies `pred`. */
async function until(pred, what, tries = 100, every = 100) {
  for (let i = 0; i < tries; i++) {
    const h = await holding();
    if (h && pred(h)) return h;
    await sleep(every);
  }
  const last = await holding();
  const seen = last
    ? { prompt: last.promptLabel, panel: last.panel, rackPanel: last.rackPanel, talk: last.talk, at: [last.state.x, last.state.y] }
    : { scenes: await scenes() };
  throw new Error(`never: ${what} (${JSON.stringify(seen)})`);
}

/** Steer the Kindled to a point (sim px) with the roam's own scripted input, then let the controls back in. */
async function walkTo(x, y) {
  await page.evaluate(
    ({ x, y }) => {
      const s = window.__iot.holdingScene().session;
      s.inputSource = (state) => {
        const dx = x - state.x / 256;
        const dy = y - state.y / 256;
        if (Math.hypot(dx, dy) < 3) return 0;
        const dir = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 256) & 255;
        return ((dir & 0xff) << 12) | (7 << 20);
      };
    },
    { x, y },
  );
  for (let i = 0; i < 300; i++) {
    const h = await holding();
    if (Math.hypot(h.state.x - x, h.state.y - y) < 4) break;
    await sleep(50);
  }
  await page.evaluate(() => {
    window.__iot.holdingScene().session.inputSource = null;
  });
  await sleep(200);
}

const username = `footer${Date.now() % 100000}`;
const password = 'correct horse battery';
const expectEq = (what, got, want) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const rackUse = centre(layout.stations.find((s) => s.id === 'weapon-rack').parts[0].interact);
const grant = (...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  inv:grant ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};

async function land() {
  await page.reload();
  await waitScene('start');
  await page.keyboard.press('Enter');
  await waitScene('holding');
  return until((x) => x.response !== null, 'the holding answered');
}

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { username, password });
    const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
    return [reg.status, k.status];
  },
  { username, password },
);
if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
await land();
console.log('grants:');
grant('sling', '1');
grant('keelmaul', '1');
let h = await land();
expectEq('three weapons on the rack', h.response.rack.weapons.map((w) => w.itemId).join(), 'hookblade,sling,keelmaul');

console.log('the rack panel:');
await walkTo(rackUse.x, rackUse.y);
await until((x) => x.promptLabel === 'USE' && x.prompt, 'the USE prompt at the rack');
await page.keyboard.press('KeyE');
h = await until((x) => x.rackPanel !== null && x.rackPanel.rows.length === 3, 'the rack panel with three rows');
expectEq('every row draws its icon', h.rackPanel.rows.map((r) => r.icon).join(), 'true,true,true');
expectEq('lit, sunken, sunken', h.rackPanel.rows.map((r) => r.lit).join(), 'true,false,false');
expectEq('no footer without a refusal', h.rackPanel.footer, false);
const rest = h.rackPanel.height;
await shot('01-rack-panel-no-footer', 500);

console.log('a refusal:');
await page.evaluate(() => {
  window.__iot.holdingScene().chooseWeapon('sling');
});
await until((x) => x.rackPanel?.footer === true, 'the footer with the refusal');
// Past the two blinks (300 ms), into the 2 s hold.
await sleep(400);
h = await until((x) => x.rackPanel?.result !== '', 'the refusal held', 20, 50);
expectEq('the footer adds 22 px', h.rackPanel.height - rest, 22);
console.log(`  the line: ${h.rackPanel.result}`);
await shot('02-rack-panel-refusal-footer', 0);

h = await until((x) => x.rackPanel?.footer === false, 'the footer gone with the line');
expectEq('the height back', h.rackPanel.height, rest);
expectEq('no line', h.rackPanel.result, '');

await browser.close();
