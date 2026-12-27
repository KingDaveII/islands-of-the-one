#!/usr/bin/env node
/**
 * #530 end to end (docs/screenshots/530): a request the server never answers, and the holding's RESUME listener,
 * played in a browser. Two new accounts (Ash Kindled each).
 *
 * 1. The listener. The holding is opened three times (Esc to the start screen and back). The scene's `resume`
 *    listeners are counted each time (Phaser keeps the emitter between starts): the same number every time. Then the
 *    inventory is opened and closed: the resume sends one `GET /api/holding`, not one per earlier opening.
 * 2. A feed nobody answers, which the server applied. The island named, two wild slivers in the store, never fed.
 *    The script lets FEED ONE reach the server and holds the answer back for ever. While it is out FEED is dead
 *    (`busy`). After `requestTimeoutMs` (api.json) the client answers for the server: the panel says it can't reach
 *    it and `busy` is cleared. The script holds the read that follows back for 3 s: FEED pressed meanwhile sends
 *    nothing (#535). When the read lands it shows the Writ fed, the "can't reach the server" line goes with it
 *    (#534) and Kesh's first-feeding talk opens, as the feed's own answer would have opened it.
 * 3. A Name nobody answers, which the server applied. A second account, the island unnamed: CONFIRM on the Name
 *    screen reaches the server, the answer is held back. SLEEP's click is dropped while it is out. After the
 *    timeout the screen says it can't reach the server, the read that follows says the island is named, and the
 *    screen flares the Name and goes on to Kesh's lines instead of sending it again into `already-named`.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`) and the requests the page sent; it
 * fails on the first that is not as described. Shots are whole-page at 1280 x 720. It waits out the real timeout
 * twice, so it runs for about a minute and a half.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with `DATABASE_URL`: the CLI hook writes to its database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-530.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-530` (git-ignored; tools/lib/shots-dir.mjs).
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

const data = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8'));
const layout = data.layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const postUse = centre(layout.stations.find((s) => s.id === 'writ-post').parts[0].interact);

const TIMEOUT_MS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/api.json'), 'utf8')).requestTimeoutMs;
const UNREACHABLE = "Can't reach the server. Try again in a moment.";
const password = 'correct horse battery';
const grant = (username, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  inv:grant ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};
const busy = () => page.evaluate(() => window.__iot.holdingScene().busy);
const feedReread = () => page.evaluate(() => window.__iot.holdingScene().feedReread);
/** How long the script holds back the read after the feed's timeout (#535). */
const READ_DELAY_MS = 3000;
const resumeListeners = () => page.evaluate(() => window.__iot.holdingScene().events.listenerCount('resume'));

/** A new account with an Ash Kindled, signed in on the page; `named` names the island and takes Kesh's word. */
async function account(username, named) {
  await page.goto(BASE);
  await waitScene('account');
  const setup = await page.evaluate(
    async ({ username, password, named }) => {
      const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const out = [(await post('/api/register', { username, password })).status, (await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' })).status];
      if (named) out.push((await post('/api/writ/name', { name: 'Black Rock' })).status, (await post('/api/kesh/word', {})).status);
      return out;
    },
    { username, password, named },
  );
  if (setup.join() !== (named ? '201,201,200,200' : '201,201')) throw new Error(`setup failed: ${setup.join()}`);
}

async function openHolding() {
  await waitScene('start');
  await sleep(700);
  await page.keyboard.press('Enter');
  await waitScene('holding');
  await until((x) => x.response !== null && x.lettersLoaded, 'the holding answered and the letter sheet loaded');
  await frames(3);
}

/** Lets `path`'s requests reach the server and never hands the page an answer. Returns how many reached it. */
async function swallow(path) {
  const seen = { reached: 0, statuses: [] };
  await page.route(`**${path}`, async (route) => {
    const res = await route.fetch();
    seen.reached += 1;
    seen.statuses.push(res.status());
    // Never fulfilled: the page's request stays open until the client gives up on it.
  });
  return seen;
}

// 1. The listener.
console.log('the RESUME listener:');
const first = `ember${Date.now() % 100000}`;
await account(first, true);
// Two slivers: one is fed, the other keeps FEED ONE lit while the read after the feed is out (#535).
grant(first, 'wild-sliver', '2', 'store');
await page.reload();
const counts = [];
for (let opening = 0; opening < 3; opening++) {
  await openHolding();
  counts.push(await resumeListeners());
  if (opening < 2) {
    await page.keyboard.press('Escape');
    await waitScene('start');
  }
}
console.log(`  resume listeners at each opening: ${counts.join(', ')}`);
expectEq('the third opening has as many resume listeners as the first', counts[2], counts[0]);
let holdingGets = 0;
page.on('request', (r) => {
  if (r.method() === 'GET' && new URL(r.url()).pathname === '/api/holding') holdingGets += 1;
});
await page.keyboard.press('KeyI');
await waitScene('inventory');
await sleep(500);
// The inventory reads the holding once itself (its Words tab); what follows the Esc is the resume's.
const before = holdingGets;
await page.keyboard.press('Escape');
await until((x) => x.response !== null, 'back on the holding');
await sleep(800);
expectEq('coming back from the inventory reads the holding once', holdingGets - before, 1);

// 2. A feed nobody answers, which the server applied.
console.log('a feed nobody answers:');
await page.mouse.move(640, 300);
await useAt(postUse, 'the post');
await until((x) => x.writPanel?.feedOn === true, 'the Writ panel with the sliver');
expectEq('never fed', (await holding()).response.writ.fedAt, null);
const feed = await swallow('/api/writ/feed');
await clickButton('FEED ONE');
const feedSentAt = Date.now();
await sleep(TIMEOUT_MS - 4000);
expectEq('the feed reached the server and was applied', feed.statuses.join(), '200');
let h = await holding();
expectEq(`${Date.now() - feedSentAt} ms in: still out, the page knows nothing of it`, `${await busy()},${h.response.writ.fedAt},${h.writPanel.result}`, 'true,null,');
await clickButton('FEED ONE');
await frames(4);
expectEq('a second FEED while it is out sends nothing', feed.reached, 1);
await shot('01-feed-out');
// The read that follows the timeout is held back for READ_DELAY_MS, so the time between the two can be looked at.
await page.route('**/api/holding', async (route) => {
  if (route.request().method() !== 'GET') return route.continue();
  await sleep(READ_DELAY_MS);
  // A read still held back when the page has moved on (the next account) has nobody to go to.
  await route.continue().catch(() => undefined);
});
await until((x) => x.writPanel?.result === UNREACHABLE, 'the timeout answered for the server', 200, 50);
const answeredAfter = Date.now() - feedSentAt;
if (answeredAfter < TIMEOUT_MS - 200 || answeredAfter > TIMEOUT_MS + 3000) throw new Error(`answered after ${answeredAfter} ms, not about ${TIMEOUT_MS}`);
console.log(`  ok: the client gave up after ${answeredAfter} ms (requestTimeoutMs ${TIMEOUT_MS})`);
// #535: the read is out. The panel still shows the Writ unfed and FEED ONE lit (the inventory's read is not held
// back and may already show one sliver gone); a press now must not feed again.
h = await holding();
expectEq('the read is out: busy cleared, FEED held, the Writ still shown unfed with FEED ONE lit', `${await busy()},${await feedReread()},${h.response.writ.fedAt},${h.writPanel.feedOn}`, 'false,true,null,true');
await clickButton('FEED ONE');
await frames(4);
await sleep(300);
expectEq('FEED pressed before the read lands sends nothing', feed.reached, 1);
await shot('01b-feed-given-up-read-out');
// #534: the read shows the feed landed, so that feed's "can't reach the server" line goes with it, at once.
h = await until((x) => x.response?.writ.fedAt !== null, 'the read after it shows the Writ fed');
if (Date.now() - feedSentAt - answeredAfter < READ_DELAY_MS - 500) throw new Error('the read was not held back');
expectEq('the line is gone in the frame the read lands (its row too)', `${JSON.stringify(h.writPanel?.result)},${h.writPanel?.footer}`, '"",false');
expectEq('busy is cleared and FEED is given back', `${await busy()},${await feedReread()}`, 'false,false');
expectEq('the feed was sent once', feed.reached, 1);
h = await until((x) => x.talk !== null, "Kesh's first-feeding talk, told by the read");
console.log(`  the talk: ${JSON.stringify(h.talk.text ?? h.talk)}`);
await frames(6);
expectEq('the line stays gone under the talk', (await holding()).writPanel?.result ?? '', '');
await shot('02-feed-read-again-talk');
await page.unroute('**/api/writ/feed');
await page.unroute('**/api/holding');

// 3. A Name nobody answers, which the server applied.
console.log('a Name nobody answers:');
await context.clearCookies();
const second = `cinder${Date.now() % 100000}`;
await account(second, false);
await page.reload();
await openHolding();
await useAt(postUse, 'the post');
await until((x) => x.nameScreen !== null, 'the Name screen');
const naming = await swallow('/api/writ/name');
await page.fill('input[name="island-name"]', 'Black Rock');
await page.keyboard.press('Enter');
const nameSentAt = Date.now();
await sleep(3000);
expectEq('the Name reached the server and was accepted', naming.statuses.join(), '200');
await clickButton('SLEEP');
await frames(6);
h = await holding();
expectEq('SLEEP clicked while the Name is out is dropped: not sitting, the screen still open', `${h.sitting},${h.nameScreen !== null},${h.nameScreen?.accepted}`, 'false,true,null');
await shot('03-name-out-sleep-dropped');
await sleep(Math.max(0, nameSentAt + TIMEOUT_MS - 2000 - Date.now()));
h = await holding();
expectEq(`${Date.now() - nameSentAt} ms in: still out`, `${await busy()},${h.nameScreen?.accepted},${h.response.writ.name}`, 'true,null,null');
await until((x) => x.nameScreen?.accepted != null || x.talk !== null, 'the read after the timeout says the island is named: the screen flares it', 200, 50);
const namedAfter = Date.now() - nameSentAt;
if (namedAfter < TIMEOUT_MS - 200 || namedAfter > TIMEOUT_MS + 3000) throw new Error(`flared after ${namedAfter} ms, not about ${TIMEOUT_MS}`);
console.log(`  ok: the Name flared ${namedAfter} ms after it was sent`);
await shot('04-name-read-again-flare');
h = await until((x) => x.nameScreen === null && x.talk !== null, "the flare over: Kesh's lines after the naming", 200, 50);
expectEq('the Name was sent once', naming.reached, 1);
expectEq('the island is named', h.response.writ.name, 'Black Rock');
expectEq('busy is cleared', await busy(), false);
await shot('05-after-naming-talk');

await browser.close();
console.log(`done: ${OUT}`);
