#!/usr/bin/env node
/**
 * #544 end to end (docs/screenshots/544): "Still waiting for the server." in each place a request of the player's
 * can show it, played in a browser. One new account (an Ash Kindled, the island named, wild slivers in the pack and
 * the store).
 *
 * The script holds a request's answer back (or never lets the request out) and reads the screen: nothing before
 * `waitingLineMs` (api.json, 5 s), the line from then on, and gone with the answer or the give-up.
 *
 * 1. The Writ panel. FEED ONE never reaches the server and is never answered. Under 5 s the refusal's row is not
 *    there; from 5 s it holds the waiting line. At `requestTimeoutMs` (25 s) the client gives up: "Can't reach the
 *    server…" takes the row. The read that follows is held back 8 s, a wait of its own: 5 s into it the waiting line
 *    takes the row again, and when the read lands (the Writ still unfed) "Can't reach…" returns.
 * 2. The weapon rack's panel. TAKE is answered 7 s late: the line in the footer row, gone with the answer.
 * 3. The inventory, opened from the holding. A move from the pack to the store is answered 7 s late: the line in the
 *    store pane's header, gone with the answer.
 * 4. The start screen. START RUN is answered 7 s late: the line in the weapon note's place, then the run starts.
 * 5. The results screen. The run's end is answered 7 s late: the line where "Not counted" goes, then the answer.
 *
 * Every state is checked through the scenes and the requests the page sent; it fails on the first that is not as
 * described. Shots are whole-page at 1280 x 720. It waits out the real timeout once, so it runs for over a minute.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with `DATABASE_URL`: the CLI hook writes to its database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-544.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-544` (git-ignored; tools/lib/shots-dir.mjs).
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

/** Waits until `read()` satisfies `pred`. */
async function untilOf(read, pred, what, tries = 100, every = 100) {
  let last;
  for (let i = 0; i < tries; i++) {
    last = await read();
    if (last && pred(last)) return last;
    await sleep(every);
  }
  throw new Error(`never: ${what} (${JSON.stringify(last)?.slice(0, 300)})`);
}
const until = (pred, what, tries, every) =>
  untilOf(holding, pred, what, tries, every).catch(async (e) => {
    throw new Error(`${e.message.slice(0, 120)} (scenes: ${(await scenes()).join(', ')})`);
  });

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
const station = (kind) => {
  const s = layout.stations.find((s) => s.kind === kind);
  if (!s) throw new Error(`no ${kind} in the layout`);
  return centre(s.parts[0].interact);
};
const postUse = station('post');
const rackUse = station('rack');

const apiData = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/api.json'), 'utf8'));
const TIMEOUT_MS = apiData.requestTimeoutMs;
const WAIT_MS = apiData.waitingLineMs;
const UNREACHABLE = "Can't reach the server. Try again in a moment.";
const WAITING = 'Still waiting for the server.';
/** How late the script lets an answer come: over the wait, far under the timeout. */
const LATE_MS = WAIT_MS + 2000;
/** How long before the wait is up the "nothing yet" check is made. */
const EARLY_MS = 1200;
const password = 'correct horse battery';
const grant = (username, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'inv:grant', '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  inv:grant ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};
const busy = () => page.evaluate(() => window.__iot.holdingScene().busy);

/** The request `path` is answered by the server, and the page gets that answer `ms` later. Returns what was seen. */
async function late(path, ms, method = 'POST') {
  const seen = { reached: 0, sentAt: 0 };
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== method) return route.continue();
    seen.reached += 1;
    seen.sentAt = Date.now();
    const res = await route.fetch();
    await sleep(Math.max(0, seen.sentAt + ms - Date.now()));
    await route.fulfill({ response: res }).catch(() => undefined);
  });
  return seen;
}

/** Sleeps until `ms` after `since`. */
const at = (since, ms) => sleep(Math.max(0, since + ms - Date.now()));

// The account.
const username = `wait${Date.now() % 100000}`;
await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return [
      (await post('/api/register', { username, password })).status,
      (await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' })).status,
      (await post('/api/writ/name', { name: 'Black Rock' })).status,
      (await post('/api/kesh/word', {})).status,
    ];
  },
  { username, password },
);
if (setup.join() !== '201,201,200,200') throw new Error(`setup failed: ${setup.join()}`);
grant(username, 'wild-sliver', '2', 'store');
grant(username, 'wild-sliver', '3', 'pack');
await page.reload();
await waitScene('start');
await sleep(700);
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded, 'the holding answered and the letter sheet loaded');
await frames(3);
await page.mouse.move(640, 300);

// 1. The Writ panel: a feed nobody answers, and the read after it.
console.log('the Writ panel:');
await useAt(postUse, 'the post');
await until((x) => x.writPanel?.feedOn === true, 'the Writ panel with the sliver');
let h = await holding();
const restHeight = h.writPanel.height;
expectEq('no row before the press', `${JSON.stringify(h.writPanel.result)},${h.writPanel.footer}`, '"",false');
let feeds = 0;
// The feed never leaves the page's side and is never answered: the server knows nothing of it.
await page.route('**/api/writ/feed', () => {
  feeds += 1;
});
await clickButton('FEED ONE');
const feedAt = Date.now();
await at(feedAt, WAIT_MS - EARLY_MS);
h = await holding();
expectEq(`${Date.now() - feedAt} ms in: out, and nothing said`, `${await busy()},${JSON.stringify(h.writPanel.result)},${h.writPanel.footer}`, 'true,"",false');
h = await until((x) => x.writPanel?.result === WAITING, 'the waiting line in the Writ panel', 100, 20);
const shownAfter = Date.now() - feedAt;
if (shownAfter < WAIT_MS - 100 || shownAfter > WAIT_MS + 800) throw new Error(`the line showed after ${shownAfter} ms, not about ${WAIT_MS}`);
console.log(`  ok: the line showed ${shownAfter} ms after the press (waitingLineMs ${WAIT_MS})`);
expectEq('the refusal\'s row is there for it, one row taller', `${h.writPanel.footer},${h.writPanel.height > restHeight}`, 'true,true');
await frames(3);
await shot('01-writ-panel-waiting');
await clickButton('FEED ONE');
await frames(4);
expectEq('a second FEED while it is out sends nothing, and no button changed', `${feeds},${(await holding()).writPanel.feedOn}`, '1,true');
// The read that follows the give-up is held back, so its own wait can be seen.
const READ_LATE_MS = WAIT_MS + 3000;
let readHeld = 0;
await at(feedAt, TIMEOUT_MS - 3000);
expectEq(`${Date.now() - feedAt} ms in: the line still stands, solid`, (await holding()).writPanel.result, WAITING);
await page.route('**/api/holding', async (route) => {
  if (route.request().method() !== 'GET') return route.continue();
  readHeld += 1;
  await sleep(READ_LATE_MS);
  await route.continue().catch(() => undefined);
});
h = await until((x) => x.writPanel?.result === UNREACHABLE, 'the give-up: "can\'t reach the server" takes the row', 400, 25);
const gaveUpAt = Date.now();
const gaveUpAfter = gaveUpAt - feedAt;
if (gaveUpAfter < TIMEOUT_MS - 200 || gaveUpAfter > TIMEOUT_MS + 3000) throw new Error(`gave up after ${gaveUpAfter} ms, not about ${TIMEOUT_MS}`);
console.log(`  ok: the client gave up after ${gaveUpAfter} ms and the row changed hands (footer ${h.writPanel.footer})`);
expectEq('the read after it is out, FEED held', `${await busy()},${await page.evaluate(() => window.__iot.holdingScene().feedReread)}`, 'false,true');
await sleep(400);
await shot('02-writ-panel-gave-up');
await at(gaveUpAt, WAIT_MS - EARLY_MS);
h = await holding();
if (h.writPanel.result === WAITING) throw new Error("the read's waiting line showed before its own 5 s");
console.log(`  ok: ${Date.now() - gaveUpAt} ms into the read: no waiting line (the row holds ${JSON.stringify(h.writPanel.result)})`);
await until((x) => x.writPanel?.result === WAITING, "the read's own waiting line", 100, 20);
const readShownAfter = Date.now() - gaveUpAt;
if (readShownAfter < WAIT_MS - 100 || readShownAfter > WAIT_MS + 800) throw new Error(`the read's line showed after ${readShownAfter} ms, not about ${WAIT_MS}`);
console.log(`  ok: the read's waiting line showed ${readShownAfter} ms after the read was sent`);
await frames(3);
await shot('03-writ-panel-read-waiting');
h = await until((x) => x.writPanel?.result === UNREACHABLE, 'the read landed, the Writ unfed: "can\'t reach the server" returns', 200, 25);
expectEq('FEED is given back, the Writ still unfed, the feed never reached the server', `${await page.evaluate(() => window.__iot.holdingScene().feedReread)},${h.response.writ.fedAt},${feeds}`, 'false,null,1');
if (readHeld < 1) throw new Error('the read was not held back');
await sleep(400);
await shot('04-writ-panel-cant-reach-returns');
await page.unroute('**/api/writ/feed');
await page.unroute('**/api/holding');
await until((x) => x.writPanel?.result === '' && x.writPanel.footer === false, 'the line and its row go after their usual time', 100, 50);
await page.keyboard.press('Escape');
await until((x) => x.writPanel === null, 'the Writ panel closed');

// 2. The rack panel: TAKE answered late.
console.log('the rack panel:');
await useAt(rackUse, 'the rack');
h = await until((x) => x.rackPanel !== null, 'the rack panel');
const take = await late('/api/holding/rack/choose', LATE_MS);
// The playtests' way in to TAKE (the panel's button calls the same function): the weapon already taken is chosen
// again, which the server answers as it answers any choice.
const weaponId = h.response.rack.chosen;
await page.evaluate((id) => window.__iot.holdingScene().chooseWeapon(id), weaponId);
const takeAt = Date.now();
await at(takeAt, WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - takeAt} ms in: nothing said`, (await holding()).rackPanel.result, '');
await until((x) => x.rackPanel?.result === WAITING, 'the waiting line in the rack panel', 100, 20);
console.log(`  ok: the line showed ${Date.now() - takeAt} ms after TAKE`);
await frames(3);
await shot('05-rack-panel-waiting');
await until((x) => x.rackPanel?.result === '', 'the answer: the line goes', 100, 25);
expectEq('answered once, busy cleared', `${take.reached},${await busy()}`, '1,false');
await page.unroute('**/api/holding/rack/choose');
await page.keyboard.press('Escape');
await until((x) => x.rackPanel === null, 'the rack panel closed');

// 3. The inventory: a move answered late.
console.log('the inventory:');
await page.keyboard.press('KeyI');
await waitScene('inventory');
const inv = () =>
  page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('inventory');
    return { loaded: s.loaded, busy: s.busy, line: s.refusalText.visible ? s.refusalText.text : '', pane: s.refusal?.pane ?? null, x: s.refusalText.x, w: s.refusalText.width, focus: s.focus.pane, pack: s.inventory.pack.length };
  });
await untilOf(inv, (x) => x.loaded && x.pack > 0, 'the inventory loaded with the pack');
expectEq('the focus is on the pack', (await inv()).focus, 'pack');
const move = await late('/api/inventory/move', LATE_MS);
await page.keyboard.press('Enter');
const moveAt = Date.now();
await at(moveAt, WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - moveAt} ms in: out, and nothing said`, `${(await inv()).busy},${(await inv()).line}`, 'true,');
let i = await untilOf(inv, (x) => x.line === WAITING, "the waiting line in the store's header", 100, 20);
console.log(`  ok: the line showed ${Date.now() - moveAt} ms after the move, in the ${i.pane} pane's header (x ${i.x}, ${i.w} px wide)`);
expectEq('it is in the header of the pane the move went to', i.pane, 'store');
await frames(3);
await shot('06-inventory-store-header-waiting');
await untilOf(inv, (x) => x.line === '' && !x.busy, 'the answer: the line goes', 100, 25);
expectEq('answered once', move.reached, 1);
await page.unroute('**/api/inventory/move');
await page.keyboard.press('Escape');
await until((x) => x.response !== null, 'back on the holding');

// 4. The start screen: START RUN answered late.
console.log('the start screen:');
await page.keyboard.press('Escape');
await waitScene('start');
await sleep(900);
const start = () =>
  page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('start');
    return { waiting: s.waitingShown, note: s.weaponNote.text };
  });
const noteBefore = (await start()).note;
const begin = await late('/api/run/start', LATE_MS);
await page.keyboard.press('Shift+Enter');
const startAt = Date.now();
await at(startAt, WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - startAt} ms in: the note line as it was`, `${(await start()).waiting},${(await start()).note}`, `false,${noteBefore}`);
await untilOf(start, (x) => x.waiting && x.note === WAITING, 'the waiting line in the note line', 100, 20);
console.log(`  ok: the line showed ${Date.now() - startAt} ms after START RUN (the note before: ${JSON.stringify(noteBefore)})`);
await frames(3);
await shot('07-start-screen-waiting');
// 5. The results screen: the run's end answered late. The run is left to end by itself at speed.
const end = await late('/api/run/end', LATE_MS);
await waitScene('game', 60);
expectEq('START RUN was sent once', begin.reached, 1);
await page.unroute('**/api/run/start');
console.log('the results screen:');
await page.evaluate(() => {
  window.__iot.setAutopilot({});
  window.__iot.setSpeed(8);
});
await waitScene('results', 1800);
const results = () =>
  page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('results');
    const texts = s.children.list.filter((o) => typeof o.text === 'string' && o.visible).map((o) => o.text);
    return { texts };
  });
await untilOf(() => Promise.resolve(end), (x) => x.reached === 1, "the run's end sent");
await at(end.sentAt, WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - end.sentAt} ms after the end was sent: nothing under the panel`, (await results()).texts.includes(WAITING), false);
await untilOf(results, (x) => x.texts.includes(WAITING), 'the waiting line under the results panel', 100, 20);
console.log(`  ok: the line showed ${Date.now() - end.sentAt} ms after the end was sent`);
await frames(3);
await shot('08-results-waiting');
const after = await untilOf(results, (x) => !x.texts.includes(WAITING), 'the answer: the line goes', 100, 25);
await frames(3);
console.log(`  after the answer: ${JSON.stringify(after.texts.filter((t) => t.startsWith('Not counted') || t === 'RATIONS'))}`);
expectEq('the end was sent once, and the server settled it', `${end.reached},${(await page.evaluate(() => window.__iot.runSettle()))?.status !== undefined}`, '1,true');
await shot('09-results-answered');

await browser.close();
console.log(`done: ${OUT}`);
