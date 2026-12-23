#!/usr/bin/env node
/**
 * #528 end to end (docs/screenshots/528): the tidy-ups after the second review of #520 to #527, played in a browser.
 * A new account and Kindled (Ash) with the island named, Kesh's first word and one wild sliver in the store
 * (`inv:grant`). Then:
 *
 * 1. The hand over a chip that comes back under a still mouse. WORK HERE at the outcrop, the mouse moved onto the
 *    chip (the hand), and from there on never moved: the action is stopped from the keyboard (E, Enter), so the chip
 *    goes and the cursor is the arrow; started again from the keyboard, the chip is back under the mouse and so is
 *    the hand (readability.md §3). A click there, still not moved, stops the action.
 * 2. The HUD's hand across a pause. The mouse on the chip, the hand up: the I key opens the inventory (the holding is
 *    paused) and the HUD has let its hand go; Esc closes it, and the hand is back under the still mouse.
 * 3. A feed the server does not answer (the script holds the request). SLEEP is dropped while the wait
 *    (`feedSleepWaitMs`) runs; after it SLEEP is taken, the feed still out: the Kindled sits. The answer is let
 *    through during the sit (the scene's clock slowed): the HUD takes it (the Writ is fed), Kesh's
 *    `afterFirstFeeding` talk does not open under the sit, and the sleep screen and the log-out follow. Logged in
 *    again, the Writ is fed and the talk is not told.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`), the canvas's CSS cursor and the
 * requests the page sent; it fails on the first that is not as described. Shots are whole-page at 1280 x 720.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with `DATABASE_URL`: the CLI hook writes to its database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-528.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-528` (git-ignored; tools/lib/shots-dir.mjs).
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
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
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

async function shot(name) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

const holding = () => page.evaluate(() => window.__iot.holding());
const sleeping = () => page.evaluate(() => window.__iot.sleeping());
const frames = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(n);
      }),
    n,
  );

/** Waits until the holding scene's snapshot satisfies `pred`. */
async function until(pred, what, tries = 100, every = 100) {
  for (let i = 0; i < tries; i++) {
    const h = await holding();
    if (h && pred(h)) return h;
    await sleep(every);
  }
  const last = await holding();
  const seen = last
    ? { prompt: last.promptLabel, panel: last.panel, plotPanel: last.plotPanel !== null, writPanel: last.writPanel !== null, sealing: last.sealing, sitting: last.sitting, talk: last.talk?.text }
    : { scenes: await scenes() };
  throw new Error(`never: ${what} (${JSON.stringify(seen)})`);
}

const expectEq = (what, got, want) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  console.log(`  ok: ${what}`);
};

/** A point of the holding's UI camera (UI px) on the page. */
const uiToPage = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const scene = window.__iot.holdingScene();
      const cam = scene.cameras.cameras[1];
      const canvas = window.__iot.game.canvas;
      const r = canvas.getBoundingClientRect();
      const css = r.width / canvas.width;
      return { x: r.left + x * cam.zoom * css, y: r.top + y * cam.zoom * css };
    },
    { x, y },
  );

const visibleObjects = `
  const scene = window.__iot.holdingScene();
  const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
`;

/** Click a button by its label on the holding's UI camera. */
async function clickButton(text) {
  const at = await page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const found = objects
        .filter((o) => o.type === 'Container' && o.visible)
        .flatMap((c) => c.list.map((child) => ({ c, child })))
        .find(({ child }) => child.text === text);
      if (!found) return null;
      const b = found.c.getBounds();
      return { x: b.centerX, y: b.centerY };`,
    ),
    text,
  );
  if (!at) throw new Error(`no ${text} button`);
  const p = await uiToPage(at.x, at.y);
  await page.mouse.click(p.x, p.y);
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

async function useAt(at, what) {
  await walkTo(at.x, at.y);
  await until((x) => x.promptLabel === 'USE', `the USE prompt at ${what}`);
  await page.keyboard.press('KeyE');
}

const cursor = () => page.evaluate(() => window.__iot.game.canvas.style.cursor);
const hudHandUp = () => page.evaluate(() => window.__iot.holdingScene().hud.handCursor);
const paused = () => page.evaluate(() => window.__iot.game.scene.isPaused('holding'));

/** The chip's centre and the pack button's, on the page. */
const controlsAt = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const at = (p) => ({ x: r.left + (((p.x + p.w / 2) * cam.zoom + cam.x) * r.width) / c.width, y: r.top + (((p.y + p.h / 2) * cam.zoom + cam.y) * r.height) / c.height });
    return { chip: at(s.hud.chipRect), pack: at(s.hud.packRect) };
  });

/** Every request the page sends to stop the action. */
let stops = 0;
page.on('request', (r) => {
  if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/holding/stop') stops += 1;
});

const data = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8'));
const layout = data.layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const postUse = centre(layout.stations.find((s) => s.id === 'writ-post').parts[0].interact);
const outcropUse = centre(layout.stations.find((s) => s.id === 'stone-outcrop').parts[0].interact);

const username = `tidy${Date.now() % 100000}`;
const password = 'correct horse battery';
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${script} ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { username, password });
    const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
    const name = await post('/api/writ/name', { name: 'Black Rock' });
    const word = await post('/api/kesh/word', {});
    return [reg.status, k.status, name.status, word.status];
  },
  { username, password },
);
if (setup.join() !== '201,201,200,200') throw new Error(`setup failed: ${setup.join()}`);
cli('inv:grant', 'wild-sliver', '1', 'store');
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded, 'the holding answered and the letter sheet loaded');
await frames(3);

// 1. The chip that comes back under a still mouse.
console.log('the chip under a still mouse:');
await useAt(outcropUse, 'the outcrop');
await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
await clickButton('WORK HERE');
await until((x) => x.response?.activity?.stationId === 'stone-outcrop', 'working the outcrop');
await page.keyboard.press('Escape');
await until((x) => x.panel === null && x.chip !== null, 'the panel closed, the chip up');
await frames(3);
let at = await controlsAt();
await page.mouse.move(at.chip.x, at.chip.y);
await frames(3);
expectEq('the hand over the chip', await cursor(), 'pointer');
// From here the mouse is not moved. The keyboard stops the action: E opens the panel, Enter presses STOP.
/** The station panel's focused button, pressed from the keyboard; the panel closed again. */
const panelPress = async (what, done) => {
  await page.keyboard.press('KeyE');
  await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel, from the keyboard");
  await page.keyboard.press('Enter');
  await until(done, what);
  await page.keyboard.press('Escape');
  await until((x) => x.panel === null, 'the panel closed');
  await frames(4);
};
await panelPress('the keyboard stopped the action', (x) => x.response?.activity === null);
expectEq('one stop sent, by the keyboard', stops, 1);
expectEq('the chip is gone', (await holding()).chip, null);
expectEq('the arrow where the chip was', await cursor(), 'default');
await shot('01-chip-gone-arrow');
await panelPress('the keyboard started the action again', (x) => x.response?.activity?.stationId === 'stone-outcrop');
expectEq('the chip is back', (await holding()).chip !== null, true);
expectEq('the hand is back over the chip, the mouse not moved', await cursor(), 'pointer');
await shot('02-chip-back-hand');
await page.mouse.down();
await page.mouse.up();
await until((x) => x.response?.activity === null, 'a click there, the mouse still not moved, stops the action');
expectEq('two stops sent', stops, 2);
await frames(4);
expectEq('the arrow again once the chip went', await cursor(), 'default');

// 2. The HUD's hand across a pause.
console.log("the HUD's hand across a pause:");
await panelPress('working again', (x) => x.response?.activity?.stationId === 'stone-outcrop');
expectEq('the hand over the chip, the mouse still not moved', `${await cursor()},${await hudHandUp()}`, 'pointer,true');
await page.keyboard.press('KeyI');
await waitScene('inventory');
await frames(4);
expectEq('the holding is paused under the inventory', await paused(), true);
expectEq('the HUD let its hand go on the pause', await hudHandUp(), false);
await sleep(300);
await page.keyboard.press('Escape');
await until((x) => x.response !== null, 'back on the holding');
for (let i = 0; i < 50 && (await paused()); i++) await sleep(50);
await frames(6);
expectEq('back on the holding the hand is up again, the mouse not moved', `${await cursor()},${await hudHandUp()}`, 'pointer,true');
await page.mouse.down();
await page.mouse.up();
await until((x) => x.response?.activity === null, 'a click there stops the action');
expectEq('three stops sent', stops, 3);

// 3. A feed the server does not answer.
console.log('a feed that is not answered:');
await page.mouse.move(640, 300);
await useAt(postUse, 'the post');
await until((x) => x.writPanel?.feedOn === true, 'the Writ panel with the sliver');
expectEq('never fed', (await holding()).response.writ.fedAt, null);
let release = () => {};
const held = new Promise((r) => {
  release = r;
});
let feedAnswered = false;
await page.route('**/api/writ/feed', async (route) => {
  await held;
  await route.continue();
});
page.on('response', (r) => {
  if (new URL(r.url()).pathname === '/api/writ/feed') feedAnswered = true;
});
await clickButton('FEED ONE');
const sentAt = Date.now();
await frames(2);
await clickButton('SLEEP');
await frames(6);
let h = await holding();
expectEq('SLEEP right after the feed is dropped: not sitting, the panel still open', `${h.sitting},${h.writPanel !== null}`, 'false,true');
// Most of the wait gone, still dropped.
await sleep(Math.max(0, sentAt + data.feedSleepWaitMs - 1500 - Date.now()));
await clickButton('SLEEP');
await frames(6);
h = await holding();
expectEq(`SLEEP ${Date.now() - sentAt} ms into the wait of ${data.feedSleepWaitMs} is dropped too`, `${h.sitting},${h.writPanel !== null}`, 'false,true');
await shot('03-feed-out-sleep-dropped');
// The wait over, the feed still out: SLEEP is taken.
await sleep(Math.max(0, sentAt + data.feedSleepWaitMs + 300 - Date.now()));
expectEq('the feed is still not answered', feedAnswered, false);
await page.evaluate(() => {
  window.__iot.holdingScene().time.timeScale = 0.1;
});
await clickButton('SLEEP');
h = await until((x) => x.sitting && x.writPanel === null, 'the Kindled at the post, the feed still out', 50, 10);
expectEq('SLEEP after the wait is taken', h.sitting, true);
// The answer lands during the sit.
release();
await until((x) => x.response?.writ.fedAt !== null, 'the feed answered during the sit, the HUD took it');
await frames(6);
h = await holding();
expectEq('still sitting', h.sitting, true);
expectEq("Kesh's first-feeding talk does not open under the sit", h.talk, null);
await shot('04-answer-during-the-sit-no-talk');
await page.evaluate(() => {
  window.__iot.holdingScene().time.timeScale = 1;
});
let asleep = null;
for (let i = 0; i < 200 && !asleep; i++) {
  asleep = await sleeping();
  if (!asleep) await sleep(30);
}
if (!asleep) throw new Error(`the sleep screen never came (${(await scenes()).join()})`);
expectEq('the sleep screen follows the sit', (await scenes()).includes('holding'), false);
await waitScene('account');
expectEq('logged out', await page.evaluate(async () => (await fetch('/api/me')).status), 401);
await page.unroute('**/api/writ/feed');
// Logged in again: the Writ is fed, and the talk that answer would have opened is not told.
const login = await page.evaluate(
  async ({ username, password }) =>
    (await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) })).status,
  { username, password },
);
expectEq('logged in again', login, 200);
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded, 'the holding again');
await sleep(600);
h = await holding();
expectEq('the Writ is fed', h.response.writ.fedAt !== null, true);
expectEq('no talk opens on the next visit: the first-feeding line is not told later', h.talk, null);

await browser.close();
console.log(`done: ${OUT}`);
