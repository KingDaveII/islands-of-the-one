#!/usr/bin/env node
/**
 * #544 end to end (docs/screenshots/544): "Still waiting for the server." in each place a request of the player's
 * can show it, played in a browser (the places of the second half were added for #551, the build-mode tap for #552).
 * One new account (an Ash Kindled, the island not named yet, wild slivers and Rations in the pack, slivers and
 * building materials in the store, enough black stone for the store to have pages).
 *
 * The script holds a request's answer back (or never lets the request out) and reads the screen: nothing before
 * `waitingLineMs` (api.json, 5 s), the line from then on, and gone with the answer or the give-up. For each place it
 * also prints the line's box as drawn (UI px) and how many rows it took, so a wrapped line is seen.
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
 * Before those, from the island's first minutes (each answered 7 s late):
 *
 * A. The Name screen: CONFIRM, the line in the error line's place under the field.
 * B. The talk box: Kesh's tile (the last of his lines after the Name), the line in the note's place under his line;
 *    and, after C, his seeds.
 * C. The plot panel: a plot's sentence, the line in the refusal's row.
 * D. The station panel, on the field C named: SOW, WORK HERE and TAKE ALL, the line in the result's row.
 *
 * And with them:
 *
 * 3b. The inventory again: the store has pages, and the page counter is hidden while the line of part 3 has the
 *     header and back with the answer. A slot key (Q on a Ration): the line in the pack pane's header.
 * E. Build mode's footer, on that field: a build, a move and a take-down, each answered 7 s late.
 * F. #552, with touch: a build held back about 11 s. The waiting line has the footer from 5 s; a tap on another tile
 *    writes "Tap again to build" there, which keeps the row for its usual life (`REFUSAL_LIFE_MS`, 2.3 s); then the
 *    waiting line is back until the answer.
 * 6. The results screen when nobody answers either send of a run's end (the request never leaves the page): the line
 *    from 5 s after the first send, through the second send, until the client gives the second up (50 s); then
 *    "Not counted: …" in its place.
 *
 * Every state is checked through the scenes and the requests the page sent; it fails on the first that is not as
 * described. Shots are whole-page at 1280 x 720. It waits out the real timeout three times, so it runs for about six
 * minutes.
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
// `hasTouch` for part F's taps; the mouse and the keys play the rest.
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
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
      const s = window.__iot.holdingScene();
      const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      return { x: r.left + ((x * cam.zoom + cam.x) * r.width) / c.width, y: r.top + ((y * cam.zoom + cam.y) * r.height) / c.height };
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
const plot1 = layout.plots[0];
const plotUse = centre(plot1.station.interact);
const kesh = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/kesh.json'), 'utf8'));
const adamah = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/words.json'), 'utf8')).words.find((w) => w.id === 'adamah');
const TILE_WORLD_PX = 32;
/** A point of the world (world px) on the page, through the world camera. */
const worldToPage = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const s = window.__iot.holdingScene();
      const cam = s.cameras.main;
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      return { x: r.left + ((cam.x + (x - cam.scrollX) * cam.zoom) * r.width) / c.width, y: r.top + ((cam.y + (y - cam.scrollY) * cam.zoom) * r.height) / c.height };
    },
    { x, y },
  );
const tileToPage = (col, row) => worldToPage((col + 0.5) * TILE_WORLD_PX, (row + 0.5) * TILE_WORLD_PX);
const moveMouse = async (p) => {
  await page.mouse.move(p.x - 1, p.y);
  await page.mouse.move(p.x, p.y);
  await frames(3);
};
const tap = async (p) => {
  await page.touchscreen.tap(p.x, p.y);
  await frames(3);
};

const apiData = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/api.json'), 'utf8'));
const TIMEOUT_MS = apiData.requestTimeoutMs;
const WAIT_MS = apiData.waitingLineMs;
const UNREACHABLE = "Can't reach the server. Try again in a moment.";
const WAITING = 'Still waiting for the server.';
const TAP_AGAIN = 'Tap again to build';
/** A refusal line's life (REFUSAL_LIFE_MS, apps/client/src/game/inventoryView.ts): "Tap again to build" keeps the footer this long. */
const LINE_LIFE_MS = 2300;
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
  const seen = { reached: 0, sentAt: 0, path, ms };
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

/** The page point of a visible line of text on the holding's UI camera. */
const textAt = async (text) => {
  const at = await page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const t = objects.find((o) => o.type === 'BitmapText' && o.text === text && o.visible);
      return t ? { x: t.x + t.width / 2, y: t.y + 4 } : null;`,
    ),
    text,
  );
  if (!at) throw new Error(`no text ${text}`);
  return uiToPage(at.x, at.y);
};
const clickText = async (text) => {
  const p = await textAt(text);
  await page.mouse.click(p.x, p.y);
};

/**
 * A visible line of the holding as drawn: its place and box (UI px), the rows it took (over one: it wrapped) and its
 * ink; null when no visible text says `text`.
 */
const lineBox = (text) =>
  page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const t = objects.find((o) => o.type === 'BitmapText' && o.text === text && o.visible);
      if (!t) return null;
      const b = t.getTextBounds(false);
      return { x: Math.round(t.x), y: Math.round(t.y), w: Math.round(b.local.width), h: Math.round(b.local.height), rows: b.lines.lengths.length, ink: t.tintTopLeft };`,
    ),
    text,
  );
const boxWords = (b) => (b ? `${b.rows} row${b.rows === 1 ? '' : 's'}, ${b.w} x ${b.h} UI px at ${b.x},${b.y}, ink #${b.ink.toString(16).padStart(6, '0')}` : 'not found as one visible text');

/**
 * One place, its request answered `seen.ms` late (`late`): nothing said `EARLY_MS` before the wait is up, the line
 * about `WAIT_MS` after the request left, and gone with the answer. `line` reads the place (the text it shows, '' for
 * none); `shown` runs while the line stands. Returns the measured times.
 */
async function lateCase(what, seen, line, shotName, shown) {
  await untilOf(() => Promise.resolve(seen), (x) => x.reached >= 1, `${what}: the request sent`, 150, 20);
  await at(seen.sentAt, WAIT_MS - EARLY_MS);
  expectEq(`${what}: ${Date.now() - seen.sentAt} ms in, out and nothing said`, `${await busy()},${await line()}`, 'true,');
  await untilOf(async () => ({ line: await line() }), (x) => x.line === WAITING, `${what}: the waiting line`, 150, 20);
  const after = Date.now() - seen.sentAt;
  if (after < WAIT_MS - 100 || after > WAIT_MS + 800) throw new Error(`${what}: the line showed after ${after} ms, not about ${WAIT_MS}`);
  await frames(3);
  const box = await lineBox(WAITING);
  console.log(`  ok: ${what}: the line showed ${after} ms after the request left (${boxWords(box)})`);
  if (shown) await shown();
  if (shotName) await shot(shotName);
  await untilOf(async () => ({ line: await line() }), (x) => x.line !== WAITING, `${what}: the answer takes the line`, 300, 20);
  const gone = Date.now() - seen.sentAt;
  if (gone < seen.ms - 150 || gone > seen.ms + 1500) throw new Error(`${what}: the line went after ${gone} ms, not with the answer at ${seen.ms}`);
  for (let i = 0; i < 50 && (await busy()); i++) await sleep(20);
  expectEq(`${what}: busy cleared`, await busy(), false);
  expectEq(`${what}: the line went with the answer (${gone} ms), sent once`, seen.reached, 1);
  await page.unroute(`**${seen.path}`);
  return { after, gone, box };
}

// The account.
const username = `wait${Date.now() % 100000}`;
await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return [(await post('/api/register', { username, password })).status, (await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' })).status];
  },
  { username, password },
);
if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
grant(username, 'wild-sliver', '2', 'store');
grant(username, 'wild-sliver', '3', 'pack');
// A consumable for the slot key (part 3b), the materials of part E's and F's pieces, and black stone past one page
// of the store (50 a cell, 44 cells a page).
grant(username, 'ration', '2', 'pack');
grant(username, 'twisted-log', '1000', 'store');
grant(username, 'pale-grain', '40', 'store');
grant(username, 'black-stone', '5000', 'store');
await page.reload();
await waitScene('start');
await sleep(700);
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded, 'the holding answered and the letter sheet loaded');
await frames(3);
await page.mouse.move(640, 300);
const snapLine = (read) => async () => read(await holding()) ?? '';
const talkNote = snapLine((x) => x.talk?.note);
/** What the script found at each place, for the last lines of its output. */
const found = [];
const note = (place, r) => found.push(`${place}: the line ${r.after} ms after the request left, gone at ${r.gone} ms; ${boxWords(r.box)}`);

// A. The Name screen: CONFIRM answered late.
console.log('the Name screen:');
await useAt(postUse, 'the post');
await until((x) => x.nameScreen !== null, 'the Name screen');
const naming = await late('/api/writ/name', LATE_MS);
await page.fill('input[name="island-name"]', 'Black Rock');
await page.keyboard.press('Enter');
note('the Name screen', await lateCase('CONFIRM', naming, snapLine((x) => x.nameScreen?.error), '10-name-screen-waiting'));
let h = await until((x) => x.nameScreen === null && x.talk?.kind === 'line', "the Name flared, Kesh's lines after it", 200, 50);
expectEq('the island is named', h.response.writ.name, 'Black Rock');

// B. The talk box: Kesh's tile answered late.
console.log('the talk box:');
const word = await late('/api/kesh/word', LATE_MS);
for (let i = 1; i < kesh.afterNaming.length; i++) {
  await page.keyboard.press('KeyE');
  await until((x) => x.talk?.text === kesh.afterNaming[i].text, `line ${i + 1} after the Name`);
}
note("the talk box, Kesh's tile", await lateCase("Kesh's tile", word, talkNote, '11-talk-box-tile-waiting', async () => {
  // A confirm while the toss is out is held: the line stays his.
  await page.keyboard.press('KeyE');
  await frames(4);
  expectEq('a confirm while the toss is out leaves his line up', (await holding()).talk?.text, kesh.afterNaming.at(-1).text);
}));
h = await until((x) => x.response?.words.includes('adamah'), 'the word is known');
expectEq('no note left under his line', h.talk?.note ?? '', '');
await until((x) => x.floats.length === 0 && x.kesh.flight === null, 'the tile landed', 100, 50);
await page.keyboard.press('KeyE');
await until((x) => x.talk === null && x.writPanel !== null, 'the Writ panel after the lines');
await page.keyboard.press('Escape');
await until((x) => x.writPanel === null, 'the Writ panel closed');

// C. The plot panel: a plot's sentence answered late; then Kesh's seeds, late too.
console.log('the plot panel:');
await useAt(plotUse, 'the plot');
await until((x) => x.plotPanel !== null, 'the plot sentence panel');
await clickText(`${adamah.say} · ${adamah.meaning}`);
h = await until((x) => x.plotPanel?.picked.ground === 'adamah' && x.plotPanel.confirmOn, 'the Ground picked, CONFIRM lit');
const sentenceRest = h.plotPanel.height;
const sentence = await late('/api/plots/name', LATE_MS);
const seeds = await late('/api/kesh/seeds', LATE_MS);
await clickButton('CONFIRM');
note('the plot panel', await lateCase("a plot's sentence", sentence, snapLine((x) => x.plotPanel?.result), '12-plot-panel-waiting', async () => {
  const p = (await holding()).plotPanel;
  expectEq("the refusal's row is there for it, the panel taller", `${p.footer},${p.height > sentenceRest}`, 'true,true');
}));
await until((x) => x.plotPanel === null && x.response?.plots[0].ground === 'adamah', 'the plot named, the panel closed');
await until((x) => x.sealing === null && x.talk?.kind === 'line', "Kesh's seeds line after the seal", 300);
note("the talk box, Kesh's seeds", await lateCase("Kesh's seeds", seeds, talkNote, '13-talk-box-seeds-waiting'));
await until((x) => x.response?.kesh.seedsDue === false, 'the seeds given');
for (let i = 0; i < 20 && (await holding()).talk !== null; i++) {
  await page.keyboard.press('KeyE');
  await sleep(250);
}
await until((x) => x.talk === null, 'the talk box closed');

// D. The station panel, on the new field: SOW, WORK HERE and TAKE ALL answered late.
console.log('the station panel:');
await useAt(plotUse, 'the field');
h = await until((x) => x.panel === plot1.id, "the field's panel");
const stationRest = h.panelBox.height;
const stationLine = snapLine((x) => x.result);
const stationRow = async () => {
  const b = (await holding()).panelBox;
  expectEq("the result's row is there for it, the panel taller", `${b.footer},${b.height > stationRest}`, 'true,true');
};
const sow = await late('/api/plots/sow', LATE_MS);
await clickButton('SOW');
note('the station panel, SOW', await lateCase('SOW', sow, stationLine, '14-station-panel-sow-waiting', stationRow));
h = await until((x) => x.panelLines?.work === 'WORK HERE', 'the field sown: WORK HERE');
const sownRest = h.panelBox.height;
const work = await late('/api/holding/work', LATE_MS);
await clickButton('WORK HERE');
note('the station panel, WORK HERE', await lateCase('WORK HERE', work, stationLine, '15-station-panel-work-waiting', async () => {
  const b = (await holding()).panelBox;
  expectEq("the result's row is there for it, the panel taller", `${b.footer},${b.height > sownRest}`, 'true,true');
}));
await until((x) => x.response?.activity?.stationId === plot1.id && x.panelLines?.work === 'STOP WORKING', 'working the field');
const takeAll = await late('/api/holding/take', LATE_MS);
await clickButton('TAKE ALL');
note('the station panel, TAKE ALL', await lateCase('TAKE ALL', takeAll, stationLine, '16-station-panel-take-all-waiting'));
h = await holding();
expectEq('the row went with the line', `${h.result},${h.panelBox.footer}`, ',false');
await page.keyboard.press('Escape');
await until((x) => x.panel === null, "the field's panel closed");

// 1. The Writ panel: a feed nobody answers, and the read after it.
console.log('the Writ panel:');
await useAt(postUse, 'the post');
await until((x) => x.writPanel?.feedOn === true, 'the Writ panel with the sliver');
h = await holding();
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
/** When each held read left the page. */
const readsAt = [];
await at(feedAt, TIMEOUT_MS - 3000);
expectEq(`${Date.now() - feedAt} ms in: the line still stands, solid`, (await holding()).writPanel.result, WAITING);
await page.route('**/api/holding', async (route) => {
  if (route.request().method() !== 'GET') return route.continue();
  readHeld += 1;
  readsAt.push(Date.now());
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
// Counted from the read's own sending as the page's route saw it: `gaveUpAt` is when this script noticed the
// give-up, up to a look later (a 4891 ms reading failed the check below once, the read being 5 s out all the same).
const readSentAt = readsAt.find((t) => t >= gaveUpAt - 1000) ?? gaveUpAt;
const readShownAfter = Date.now() - readSentAt;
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
    return {
      loaded: s.loaded,
      busy: s.busy,
      line: s.refusalText.visible ? s.refusalText.text : '',
      pane: s.refusal?.pane ?? null,
      x: s.refusalText.x,
      w: s.refusalText.width,
      rows: s.refusalText.getTextBounds(false).lines.lengths.length,
      focus: s.focus.pane,
      focusIndex: s.focus.index,
      pack: s.inventory.pack.length,
      packItems: s.cells.pack.map((c) => c?.itemId ?? null),
      storeCells: s.cells.store.length,
      pager: s.pager.container.visible,
      // The pack pane's title and the line as drawn (UI px): the title's right end and the line's left end.
      titleRight: Math.round(s.packTitle.x + s.packTitle.width),
      lineLeft: Math.round(s.refusalText.x),
      slots: s.inventory.slots,
    };
  });
await untilOf(inv, (x) => x.loaded && x.pack > 0, 'the inventory loaded with the pack');
expectEq('the focus is on the pack', (await inv()).focus, 'pack');
// #551: the store has pages, so its header's right end holds the page counter until a line takes it.
let i = await inv();
expectEq(`the store has pages (${i.storeCells} cells) and shows its counter`, `${i.storeCells > 44},${i.pager}`, 'true,true');
const move = await late('/api/inventory/move', LATE_MS);
await page.keyboard.press('Enter');
const moveAt = Date.now();
await at(moveAt, WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - moveAt} ms in: out, and nothing said`, `${(await inv()).busy},${(await inv()).line}`, 'true,');
expectEq(`${Date.now() - moveAt} ms in: the page counter still shows`, (await inv()).pager, true);
i = await untilOf(inv, (x) => x.line === WAITING, "the waiting line in the store's header", 100, 20);
const moveShown = Date.now() - moveAt;
console.log(`  ok: the line showed ${moveShown} ms after the move, in the ${i.pane} pane's header (x ${i.x}, ${i.w} px wide, ${i.rows} row)`);
expectEq('it is in the header of the pane the move went to', i.pane, 'store');
expectEq('the page counter is hidden under the line', i.pager, false);
await frames(3);
await shot('06-inventory-store-header-waiting');
await shot('17-inventory-store-pages-counter-hidden');
await untilOf(inv, (x) => x.line === '' && !x.busy, 'the answer: the line goes', 100, 25);
expectEq('answered once', move.reached, 1);
await frames(3);
expectEq('the page counter is back with the answer', (await inv()).pager, true);
found.push(`the inventory, a store with pages: the line ${moveShown} ms after the move, 1 row, the page counter hidden under it and back with the answer`);
await page.unroute('**/api/inventory/move');

// 3b. A slot key on a Ration: the line in the pack pane's header.
i = await inv();
const ration = i.packItems.indexOf('ration');
if (ration < 0) throw new Error(`no Ration in the pack (${i.packItems.join()})`);
for (let n = 0; n < 12 && (await inv()).focusIndex !== ration; n++) {
  const f = (await inv()).focusIndex;
  await page.keyboard.press(Math.floor(f / 5) < Math.floor(ration / 5) ? 'ArrowDown' : Math.floor(f / 5) > Math.floor(ration / 5) ? 'ArrowUp' : f < ration ? 'ArrowRight' : 'ArrowLeft');
  await frames(2);
}
i = await inv();
expectEq('the focus is on the Ration, no slot holds it', `${i.focus},${i.focusIndex === ration},${i.slots.includes('ration')}`, 'pack,true,false');
const slot = await late('/api/inventory/slot', LATE_MS);
await page.keyboard.press('KeyQ');
await untilOf(() => Promise.resolve(slot), (x) => x.reached >= 1, 'the slot sent', 100, 20);
await at(slot.sentAt, WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - slot.sentAt} ms in: out, and nothing said`, `${(await inv()).busy},${(await inv()).line}`, 'true,');
i = await untilOf(inv, (x) => x.line === WAITING, "the waiting line in the pack's header", 100, 20);
const slotShown = Date.now() - slot.sentAt;
if (slotShown < WAIT_MS - 100 || slotShown > WAIT_MS + 800) throw new Error(`the slot's line showed after ${slotShown} ms, not about ${WAIT_MS}`);
console.log(`  ok: the line showed ${slotShown} ms after the slot key, in the ${i.pane} pane's header (x ${i.x}, ${i.w} px wide, ${i.rows} row)`);
expectEq('it is in the pack pane\'s header, and the store keeps its page counter', `${i.pane},${i.pager}`, 'pack,true');
// The pack pane is 5 cells wide: its header has no room for its title and a 92 px line side by side. Printed, not
// failed: where the line goes there is ART's to rule (#551's hand-back).
const packClash = i.titleRight - i.lineLeft;
console.log(`  NOTE: the pack's title ends at x ${i.titleRight} and the line starts at x ${i.lineLeft}: ${packClash > 0 ? `they overlap by ${packClash} UI px` : `${-packClash} UI px apart`}`);
await frames(3);
await shot('18-inventory-pack-header-slot-waiting');
i = await untilOf(inv, (x) => x.line === '' && !x.busy, 'the answer: the line goes', 100, 25);
expectEq('answered once, the Ration in the slot', `${slot.reached},${i.slots[0]}`, '1,ration');
found.push(`the inventory, a slot: the line ${slotShown} ms after the key, in the pack pane's header, 1 row; ${packClash > 0 ? `it overlaps the pane's title by ${packClash} UI px` : 'clear of the title'}`);
await page.unroute('**/api/inventory/slot');
await page.keyboard.press('Escape');
await until((x) => x.response !== null, 'back on the holding');

// E. Build mode's footer: a build, a move and a take-down answered late.
console.log("build mode's footer:");
await page.mouse.move(640, 300);
await useAt(plotUse, 'the field');
await until((x) => x.panel === plot1.id, "the field's panel");
await clickButton('BUILD HERE');
h = await until((x) => x.build !== null, 'build mode open');
await frames(20);
const listRest = h.build.height;
const buildLine = snapLine((x) => x.build?.result);
const piecesOf = (x) => x.response?.plots[0].pieces ?? [];
await clickText('Clay channel');
await until((x) => x.ghost?.pieceId === 'clay-channel', "the channel's ghost");
const east = { col: plot1.rect.col + 5, row: plot1.rect.row + 2 };
const west = { col: plot1.rect.col + 1, row: plot1.rect.row + 3 };
await moveMouse(await tileToPage(east.col, east.row));
await until((x) => x.pieces.ghost?.fits === true, 'a green ghost on the east column');
const building = await late('/api/plots/build', LATE_MS);
await page.mouse.click((await tileToPage(east.col, east.row)).x, (await tileToPage(east.col, east.row)).y);
note("build mode's footer, a build", await lateCase('a build', building, buildLine, '19-build-footer-build-waiting', async () => {
  const b = (await holding()).build;
  expectEq("the footer's row is there for it, the list taller", `${b.footer},${b.height > listRest}`, 'true,true');
}));
h = await until((x) => piecesOf(x).length === 1, 'the channel built');
let standing = piecesOf(h)[0];
// A move: the standing channel selected, MOVE, its ghost on the west side.
await sleep(700);
await moveMouse(await tileToPage(standing.col, standing.row + 1));
await page.mouse.click((await tileToPage(standing.col, standing.row + 1)).x, (await tileToPage(standing.col, standing.row + 1)).y);
await until((x) => x.build?.selected === 'clay-channel', 'the channel selected');
await clickButton('MOVE');
await until((x) => x.ghost?.moving === true, "the move's ghost");
await moveMouse(await tileToPage(west.col, west.row));
await until((x) => x.pieces.ghost?.fits === true && x.ghost.col !== standing.col, 'a green ghost on the west side');
const moving = await late('/api/plots/move', LATE_MS);
await page.mouse.click((await tileToPage(west.col, west.row)).x, (await tileToPage(west.col, west.row)).y);
note("build mode's footer, a move", await lateCase('a move', moving, buildLine, '20-build-footer-move-waiting'));
h = await until((x) => piecesOf(x).length === 1 && piecesOf(x)[0].col !== standing.col, 'the channel moved');
standing = piecesOf(h)[0];
// A take-down: the footer then holds the selected piece's line, its two buttons and the waiting line.
await sleep(300);
await moveMouse(await tileToPage(standing.col, standing.row + 1));
await page.mouse.click((await tileToPage(standing.col, standing.row + 1)).x, (await tileToPage(standing.col, standing.row + 1)).y);
await until((x) => x.build?.selected === 'clay-channel', 'the channel selected again');
const takingDown = await late('/api/plots/take-down', LATE_MS);
await clickButton('TAKE DOWN');
let listOverPack = 0;
note("build mode's footer, a take-down", await lateCase('a take-down', takingDown, buildLine, '21-build-footer-take-down-waiting', async () => {
  // The list at its tallest (the selected piece's buttons and the line) against the pack button under it. Printed, not failed (ART's).
  const r = await page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const list = s.build.rect();
    return { listBottom: list.y + list.h, packTop: s.hud.packRect.y, sideBySide: list.x < s.hud.packRect.x + s.hud.packRect.w && s.hud.packRect.x < list.x + list.w };
  });
  listOverPack = r.sideBySide ? r.listBottom - r.packTop : 0;
  console.log(`  NOTE: the list ends at y ${r.listBottom}, the pack button starts at y ${r.packTop}: ${listOverPack > 0 ? `the list covers ${listOverPack} UI px of it` : 'clear of it'}`);
}));
if (listOverPack > 0) found.push(`build mode's list with a piece selected and the line: it covers ${listOverPack} UI px of the pack button`);
await until((x) => piecesOf(x).length === 0 && x.build?.selected === null, 'the channel taken down');
await until((x) => x.floats.length === 0, 'the refund floats gone', 100, 50);

// F. #552, touch: "Tap again to build" keeps the footer's row from the waiting line for its life.
console.log('build mode, touch, a tap while a build is out (#552):');
await tap(await textAt('Seed jars'));
await until((x) => x.ghost?.pieceId === 'seed-jars' && x.touch.shown, "the jars' ghost, by a tap on its row");
const first = { col: plot1.rect.col + 1, row: plot1.rect.row + 4 };
const other = { col: plot1.rect.col + 3, row: plot1.rect.row + 1 };
await tap(await tileToPage(first.col, first.row));
await until((x) => x.build.result === TAP_AGAIN, 'the first tap: "Tap again to build"', 30, 50);
const HELD_MS = WAIT_MS + LINE_LIFE_MS + 3500;
const held = await late('/api/plots/build', HELD_MS);
await tap(await tileToPage(first.col, first.row));
await untilOf(() => Promise.resolve(held), (x) => x.reached >= 1, 'the second tap sent the build', 100, 20);
await until((x) => x.build.result === WAITING, 'the waiting line in the footer', 400, 20);
const heldShown = Date.now() - held.sentAt;
if (heldShown < WAIT_MS - 100 || heldShown > WAIT_MS + 800) throw new Error(`the line showed after ${heldShown} ms, not about ${WAIT_MS}`);
console.log(`  ok: the waiting line showed ${heldShown} ms after the build left`);
await frames(3);
await shot('22-touch-build-out-waiting');
// A tap on another tile: the ghost goes there and the footer says so, though the build is over 5 s out.
const otherAt = await tileToPage(other.col, other.row);
const tappedAt = Date.now();
await tap(otherAt);
h = await holding();
expectEq('the tap moved the ghost and sent nothing', `${h.ghost?.col !== undefined && h.build.footer},${held.reached}`, 'true,1');
/** What the footer said at each look, with the time since the tap. */
const looks = [];
let back = 0;
while (Date.now() - tappedAt < LINE_LIFE_MS + 1500) {
  const said = (await holding()).build?.result ?? null;
  const t = Date.now() - tappedAt;
  looks.push({ t, said });
  if (said === WAITING) {
    back = t;
    break;
  }
  if (looks.filter((l) => l.said === TAP_AGAIN).length === 12) {
    await shot('23-touch-tap-again-keeps-the-row');
  }
  await sleep(20);
}
const others = [...new Set(looks.map((l) => l.said))].filter((x) => x !== TAP_AGAIN && x !== WAITING && x !== '');
expectEq('the footer said only "Tap again to build" (blinking in) until the waiting line', others.join('|'), '');
expectEq('"Tap again to build" was read', looks.some((l) => l.said === TAP_AGAIN), true);
if (back < LINE_LIFE_MS - 150 || back > LINE_LIFE_MS + 600) throw new Error(`the waiting line came back ${back} ms after the tap, not about ${LINE_LIFE_MS} (${JSON.stringify(looks.slice(-5))})`);
console.log(`  ok: "Tap again to build" kept the row; the waiting line was back ${back} ms after the tap (its life ${LINE_LIFE_MS}), ${Date.now() - held.sentAt} ms after the build left`);
await frames(3);
await shot('24-touch-waiting-line-back');
// A second tap on that tile is dropped while the build is out.
await tap(await tileToPage(other.col, other.row));
await sleep(200);
expectEq('a second tap there while the build is out sends nothing', held.reached, 1);
await until((x) => x.build.result !== WAITING && piecesOf(x).length === 1, 'the answer: the line goes, the jars built', 400, 20);
const heldGone = Date.now() - held.sentAt;
if (heldGone < HELD_MS - 150 || heldGone > HELD_MS + 1500) throw new Error(`the line went after ${heldGone} ms, not with the answer at ${HELD_MS}`);
h = await holding();
expectEq('built where the second tap confirmed, not where the later tap went', `${piecesOf(h)[0].pieceId},${piecesOf(h)[0].col},${piecesOf(h)[0].row}`, `seed-jars,${first.col},${first.row}`);
found.push(`#552, touch: the waiting line ${heldShown} ms after the build left; "Tap again to build" kept the row, the waiting line back ${back} ms after the tap; gone with the answer at ${heldGone} ms`);
await page.unroute('**/api/plots/build');
await page.mouse.move(640, 300);
for (let n = 0; n < 4 && (await holding()).build !== null; n++) {
  await page.keyboard.press('Escape');
  await sleep(250);
}
await until((x) => x.build === null && x.panel === null, 'build mode closed');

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
await page.unroute('**/api/run/end');

// 6. The results screen, nobody answering either send of the run's end.
console.log('the results screen, both sends unanswered:');
await sleep(700);
await page.keyboard.press('Enter');
await waitScene('start');
await sleep(900);
/** When each send of the run's end left the page; none reaches the server and none is answered. */
const ends = [];
await page.route('**/api/run/end', () => {
  ends.push(Date.now());
});
await page.keyboard.press('Shift+Enter');
await waitScene('game', 100);
await page.evaluate(() => {
  window.__iot.setAutopilot({});
  window.__iot.setSpeed(8);
});
await waitScene('results', 1800);
await untilOf(() => Promise.resolve(ends), (x) => x.length === 1, "the run's end sent");
const notCounted = (x) => x.texts.find((t) => t.startsWith('Not counted')) ?? '';
await at(ends[0], WAIT_MS - EARLY_MS);
expectEq(`${Date.now() - ends[0]} ms after the first send: nothing under the panel`, `${(await results()).texts.includes(WAITING)},${notCounted(await results())}`, 'false,');
await untilOf(results, (x) => x.texts.includes(WAITING), 'the waiting line under the results panel', 100, 20);
const endShown = Date.now() - ends[0];
if (endShown < WAIT_MS - 100 || endShown > WAIT_MS + 800) throw new Error(`the line showed after ${endShown} ms, not about ${WAIT_MS}`);
console.log(`  ok: the line showed ${endShown} ms after the first send`);
// The first send is given up at 25 s and the second goes out: the line stands through it, counted from the first.
await untilOf(() => Promise.resolve(ends), (x) => x.length === 2, 'the second send', 400, 100);
const secondAfter = ends[1] - ends[0];
if (secondAfter < TIMEOUT_MS - 200 || secondAfter > TIMEOUT_MS + 3000) throw new Error(`the second send left after ${secondAfter} ms, not about ${TIMEOUT_MS}`);
await sleep(1500);
expectEq(`${Date.now() - ends[0]} ms in, the second send out (${secondAfter} ms after the first): the line still stands, nothing else`, `${(await results()).texts.includes(WAITING)},${notCounted(await results())}`, 'true,');
await shot('25-results-second-send-still-waiting');
await at(ends[0], 2 * TIMEOUT_MS - 2500);
expectEq(`${Date.now() - ends[0]} ms in: the line still stands`, (await results()).texts.includes(WAITING), true);
const gaveUp = await untilOf(results, (x) => notCounted(x) !== '', 'the second give-up: "Not counted"', 400, 25);
const endedAfter = Date.now() - ends[0];
if (endedAfter < 2 * TIMEOUT_MS - 300 || endedAfter > 2 * TIMEOUT_MS + 4000) throw new Error(`"Not counted" after ${endedAfter} ms, not about ${2 * TIMEOUT_MS}`);
expectEq(`"Not counted" took the place ${endedAfter} ms after the first send, the waiting line gone in the same look`, gaveUp.texts.includes(WAITING), false);
console.log(`  it says: ${JSON.stringify(notCounted(gaveUp))}`);
expectEq('two sends, no third', ends.length, 2);
await frames(3);
await shot('26-results-not-counted');
await sleep(1500);
expectEq('no third send after it', ends.length, 2);
found.push(`the results screen, both sends unanswered: the line ${endShown} ms after the first send, standing through the second (sent at ${secondAfter} ms), ${JSON.stringify(notCounted(gaveUp))} at ${endedAfter} ms`);

console.log('what each place showed:');
for (const line of found) console.log(`  ${line}`);

await browser.close();
console.log(`done: ${OUT}`);
