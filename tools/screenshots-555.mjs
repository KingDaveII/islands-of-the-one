#!/usr/bin/env node
/**
 * #555 end to end (docs/screenshots/555): a row's card in build mode (ART, docs/design/readability.md §3), played in a
 * browser with the keys, the mouse and touch. A new account and Kindled (Ash) with the island named, Kesh's first
 * word, the north-west plot a sown field, and the materials for two pieces granted. Then:
 *
 * 1. Keys, 1280 x 720. The focused row's card shows with no ghost up; Enter picks and the card is away while the
 *    ghost is up; Esc drops the ghost and the card stays away until the focus moves; the same after Enter builds.
 * 2. The mouse. The card of the row under the pointer shows with a ghost up and goes when the pointer leaves the
 *    row; it shows too while the focused row's card is away.
 * 3. What Phaser sends a row's zone for a finger (printed, not checked: the rule does not lean on it): a touch that
 *    lifts on the row, and one that slides off it.
 * 4. Touch, 480 x 270. With the focus ring still on a row from the keys, no card. A quick tap on a row picks and
 *    shows no card in any frame; none through TURN, a ground tap and "Tap again to build". A finger resting on a
 *    row (the standing channel's, which the press selects): no card before `ui.cardHoldMs`, the card after it, gone
 *    when the finger lifts; and on the jars' row, gone when it slides off the row while still down. A second ground tap builds, with no card.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`, `build.tip`); it fails on the first
 * that is not as described (`SOFT=1` goes on past a failed check). Shots are whole-page. The pad is not played: a
 * headless browser has none (its rule is the keys', `buildCardRow`, tested in `game/buildCard.test.ts`).
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-555.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-555` (git-ignored; tools/lib/shots-dir.mjs).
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
const SOFT = process.env.SOFT === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
/** The build and move requests the page has sent. */
let sent = 0;
page.on('request', (req) => {
  if (/\/api\/plots\/(build|move)$/.test(new URL(req.url()).pathname)) sent += 1;
});
const cdp = await context.newCDPSession(page);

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
    ? { prompt: last.promptLabel, panel: last.panel, plotPanel: last.plotPanel !== null, build: last.build, ghost: last.ghost, walking: last.walking, talk: last.talk?.text, plotTip: last.plotTipAt, at: [last.state.x, last.state.y] }
    : { scenes: await scenes() };
  throw new Error(`never: ${what} (${JSON.stringify(seen)})`);
}

let failed = 0;
const expectEq = (what, got, want) => {
  if (got !== want) {
    const line = `${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`;
    if (!SOFT) throw new Error(line);
    failed += 1;
    console.log(`  NOT ok: ${line}`);
    return;
  }
  console.log(`  ok: ${what}`);
};

const visibleObjects = `
  const scene = window.__iot.holdingScene();
  const objects = scene.children.list.flatMap((o) => (o.type === 'Layer' ? o.list : [o]));
`;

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

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const plot1 = layout.plots[0];
const plotUse = centre(plot1.station.interact);
const TILE_WORLD_PX = 32;

/** The HUD's rectangles as drawn (UI px), by name, and the page point at the centre of each. */
const hud = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const page = (x, y) => ({ x: r.left + ((x * cam.zoom + cam.x) * r.width) / c.width, y: r.top + ((y * cam.zoom + cam.y) * r.height) / c.height });
    const of = (q) => ({ rect: { x: q.x, y: q.y, w: q.w, h: q.h }, centre: page(q.x + q.w / 2, q.y + q.h / 2), above: page(q.x + q.w / 2, q.y - 6), below: page(q.x + q.w / 2, q.y + q.h + 8) });
    return { chip: of(s.hud.chipRect), writ: of(s.hud.writRect), purse: of(s.hud.purseRect), pack: of(s.hud.packRect), toasts: of(s.hud.lastRects.toasts), list: s.build ? of(s.build.rect()) : null };
  });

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
const tap = async (p) => {
  await page.touchscreen.tap(p.x, p.y);
  await frames(3);
};
const moveMouse = async (p) => {
  await page.mouse.move(p.x - 1, p.y);
  await page.mouse.move(p.x, p.y);
  await frames(3);
};
/** The page point of a visible line of text on the UI camera. */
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
const openBuild = async () => {
  await page.mouse.move(640, 300);
  await useAt(plotUse, 'the field');
  await until((x) => x.panel === plot1.id, "the field's panel");
  await clickButton('BUILD HERE');
  await until((x) => x.build !== null, 'build mode open');
  await frames(20);
};
const resize = async (width, height) => {
  await page.setViewportSize({ width, height });
  await sleep(400);
  await frames(10);
};

const username = `card${Date.now() % 100000}`;
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${out.trim()}`);
};

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(async (username) => {
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const reg = await post('/api/register', { username, password: 'correct horse battery' });
  const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
  const name = await post('/api/writ/name', { name: 'Black Rock' });
  const word = await post('/api/kesh/word', {});
  const plot = await post('/api/plots/name', { plotId: 'plot-1', ground: 'adamah', virtue: null });
  const seeds = await post('/api/kesh/seeds', {});
  const sown = await post('/api/plots/sow', { plotId: 'plot-1' });
  return [reg.status, k.status, name.status, word.status, plot.status, seeds.status, sown.status];
}, username);
if (setup.join() !== '201,201,200,200,200,200,200') throw new Error(`setup failed: ${setup.join()}`);
cli('inv:grant', 'twisted-log', '1000');
cli('inv:grant', 'black-stone', '150');
cli('inv:grant', 'pale-grain', '40');
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded && x.plots[0].drawn === 'named', 'the holding answered with the field');
await frames(3);

const HOLD_MS = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/controls.json'), 'utf8')).ui.cardHoldMs;
/** The card of a row of the side list, as the list holds it. */
const cardOf = (i) => page.evaluate((i) => window.__iot.holdingScene().build.lines[i].card, i);
/** Every value `build.tip` takes over `n` frames, read in the page each frame. */
const tipsOver = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const seen = [];
        const step = (left) => {
          const tip = window.__iot.holding().build?.tip ?? null;
          if (!seen.includes(tip)) seen.push(tip);
          if (left <= 0) done(seen);
          else requestAnimationFrame(() => step(left - 1));
        };
        step(n);
      }),
    n,
  );
const noCardOver = async (what, n = 30) => expectEq(`${what}: no card in any frame`, JSON.stringify(await tipsOver(n)), '[null]');
const gear = async () => {
  const g = (await holding()).touch.controls.find((c) => c.id === 'gear');
  return uiToPage(g.cx, g.cy);
};
const header = async () => textAt((await holding()).build.title);
const touchPoint = (p) => [{ x: Math.round(p.x), y: Math.round(p.y), id: 1 }];
const fingerDown = (p) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoint(p) });
const fingerMove = (p) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoint(p) });
const fingerUp = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

// 1. Keys.
console.log('the keys, 1280 x 720:');
await openBuild();
const free = { col: plot1.rect.col + 1, row: plot1.rect.row + 4 };
// The east column: the channel fits there (the Kindled stands by the signpost, on the west side).
const east = { col: plot1.rect.col + 5, row: plot1.rect.row + 2 };
await moveMouse(await tileToPage(east.col, east.row));
let h = await holding();
const rowIds = h.build.rows.map((r) => r.pieceId);
const channelRow = rowIds.indexOf('clay-channel');
const jarsRow = rowIds.indexOf('seed-jars');
expectEq('build mode opens with no card (no key yet, the mouse on the ground)', h.build.tip, null);
// Up and Down until the focus is on the channel's row.
for (let i = 0; i < rowIds.length + 2 && (await holding()).build.focus.row !== channelRow; i++) {
  await page.keyboard.press('ArrowDown');
  await frames(2);
}
// One move more and back, so the focus has moved whichever row it started on.
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowUp');
await frames(3);
h = await holding();
expectEq('the focus is on the channel', h.build.focus.row, channelRow);
expectEq("no ghost: the focused row's card", h.build.tip, await cardOf(channelRow));
await shot('01-keys-focused-row-card-no-ghost');
await page.keyboard.press('Enter');
await until((x) => x.ghost?.pieceId === 'clay-channel', 'the ghost by Enter');
await frames(3);
h = await holding();
expectEq('a ghost up: the card is away', h.build.tip, null);
await noCardOver('with the ghost up');
await shot('02-keys-ghost-up-no-card');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowUp');
await frames(3);
expectEq('the focus moved with the ghost up: still no card', (await holding()).build.tip, null);
await page.keyboard.press('Escape');
await until((x) => x.ghost === null && x.build !== null, 'the ghost dropped by Esc');
await noCardOver('after the drop, the focus not moved', 40);
await shot('03-keys-ghost-dropped-card-stays-away');
await page.keyboard.press('ArrowDown');
await frames(3);
h = await holding();
expectEq('the focus moves: the card is back, on the row it moved to', h.build.tip, await cardOf(h.build.focus.row));
await page.keyboard.press('ArrowUp');
await frames(3);
expectEq('and back on the channel', (await holding()).build.tip, await cardOf(channelRow));
// Enter picks, Enter builds where the mouse left the ghost.
await page.keyboard.press('Enter');
await until((x) => x.ghost?.pieceId === 'clay-channel' && x.pieces.ghost?.fits === true, 'a green ghost under the mouse');
await page.keyboard.press('Enter');
await until((x) => x.response?.plots[0].pieces.length === 1 && x.ghost === null, 'the channel built by Enter', 60);
await noCardOver('after the build, as the piece rises', 60);
await shot('04-keys-built-card-stays-away');
await page.keyboard.press('ArrowDown');
await frames(3);
h = await holding();
expectEq('the focus moves: the card is back', h.build.tip, await cardOf(h.build.focus.row));

// 2. The mouse.
console.log('the mouse:');
for (let i = 0; i < rowIds.length + 2 && (await holding()).build.focus.row !== jarsRow; i++) {
  await page.keyboard.press('ArrowDown');
  await frames(2);
}
await page.keyboard.press('Enter');
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost by Enter");
await frames(3);
expectEq('the ghost up, the mouse on the ground: no card', (await holding()).build.tip, null);
const channelAt = await textAt('Clay channel');
const jarsAt = await textAt('Seed jars');
await moveMouse(channelAt);
h = await holding();
expectEq("the mouse on a row with the ghost up: that row's card", h.build.tip, await cardOf(channelRow));
expectEq('the ghost is still up', h.ghost?.pieceId, 'seed-jars');
await shot('05-mouse-on-a-row-card-with-the-ghost-up');
await moveMouse(await tileToPage(east.col, east.row));
expectEq('the mouse back on the ground: the card is gone', (await holding()).build.tip, null);
await page.keyboard.press('Escape');
await until((x) => x.ghost === null && x.build !== null, 'the ghost dropped');
await frames(3);
expectEq("dropped: the focused row's card is away", (await holding()).build.tip, null);
await moveMouse(jarsAt);
expectEq("the mouse on a row still shows that row's card", (await holding()).build.tip, await cardOf(jarsRow));
await moveMouse(await tileToPage(east.col, east.row));
expectEq('and it goes with the mouse', (await holding()).build.tip, null);

// 3. What Phaser sends a row's zone for a finger.
console.log("Phaser's events on a row's zone for a finger (printed, not checked):");
await page.evaluate((i) => {
  const zone = window.__iot.holdingScene().build.rows[i].zone;
  window.__zoneEvents = [];
  for (const name of ['pointerover', 'pointerout', 'pointerdown', 'pointerup'])
    zone.on(name, (p) => window.__zoneEvents.push(`${name}${p.wasTouch ? '' : ' (not touch)'}`));
}, jarsRow);
const zoneEvents = () =>
  page.evaluate(() => {
    const e = window.__zoneEvents;
    window.__zoneEvents = [];
    return e.join(', ') || 'nothing';
  });
await fingerDown(jarsAt);
await frames(4);
console.log(`  finger down on the row: ${await zoneEvents()}`);
await fingerUp();
await frames(4);
console.log(`  finger lifted on the row: ${await zoneEvents()}`);
await fingerDown(jarsAt);
await frames(4);
await zoneEvents();
const offRow = await tileToPage(free.col, free.row);
for (let i = 1; i <= 4; i++) await fingerMove({ x: jarsAt.x + ((offRow.x - jarsAt.x) * i) / 4, y: jarsAt.y + ((offRow.y - jarsAt.y) * i) / 4 });
await frames(4);
console.log(`  finger slid off the row, still down: ${await zoneEvents()}`);
await fingerUp();
await frames(4);
console.log(`  then lifted on the ground: ${await zoneEvents()}`);
expectEq('touch is the device', (await holding()).touch.shown, true);
// Leave build mode: part 4 starts clean, in the small window.
for (let i = 0; i < 3 && (await holding()).build !== null; i++) {
  await tap(await gear());
  await sleep(200);
}
await until((x) => x.build === null, 'build mode closed by the gear');

// 4. Touch.
console.log('touch, 480 x 270:');
await resize(480, 270);
await openBuild();
// The keys were used: the focus ring is on a row. A finger on the header makes touch the device.
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowUp');
await frames(3);
h = await holding();
expectEq("the keys, no ghost: the focused row's card", h.build.tip, await cardOf(h.build.focus.row));
await tap(await header());
h = await holding();
expectEq('touch is the device', h.touch.shown, true);
await noCardOver('touch, the focus ring on a row from the keys');
// A quick tap picks and shows nothing.
const jarsTouch = await textAt('Seed jars');
const channelTouch = await textAt('Clay channel');
const tapSeen = tipsOver(40);
await page.touchscreen.tap(jarsTouch.x, jarsTouch.y);
expectEq('a quick tap on a row: no card in any frame', JSON.stringify(await tapSeen), '[null]');
h = await holding();
expectEq('and the tap picked the piece', h.ghost?.pieceId, 'seed-jars');
await sleep(HOLD_MS + 200);
await noCardOver('long after the tap, the finger lifted');
await shot('06-touch-row-tapped-ghost-no-card');
const turnAt = async () => {
  const q = await page.evaluate(() => {
    const b = window.__iot.holdingScene().build.turnButton;
    return { x: b.container.x + b.width / 2, y: b.container.y + b.height / 2 };
  });
  return uiToPage(q.x, q.y);
};
let seen = tipsOver(30);
await tap(await turnAt());
expectEq('TURN: no card in any frame', JSON.stringify(await seen), '[null]');
expectEq('TURN turned the ghost', (await holding()).ghost?.rotation, 90);
await shot('07-touch-turn-no-card');
const ground = await tileToPage(free.col, free.row);
seen = tipsOver(40);
await tap(ground);
await until((x) => x.build.result === 'Tap again to build', 'the footer says "Tap again to build"', 30, 50);
expectEq('a ground tap and "Tap again to build": no card in any frame', JSON.stringify(await seen), '[null]');
await shot('08-touch-tap-again-to-build-no-card');
// A finger resting on a row.
await fingerDown(channelTouch);
await sleep(Math.round(HOLD_MS / 2));
h = await holding();
expectEq(`a finger down on a row for ${Math.round(HOLD_MS / 2)} ms: no card yet`, h.build.tip, null);
// The channel stands since part 1: its row selects it, on the way down as ever, and its card is read the same way.
expectEq('the press selected the standing channel on the way down', h.build.selected, 'clay-channel');
await sleep(HOLD_MS);
await frames(2);
h = await holding();
expectEq(`resting past ${HOLD_MS} ms: the row's card`, h.build.tip, await cardOf(channelRow));
await shot('09-touch-finger-resting-on-a-row-card');
seen = tipsOver(3);
await fingerUp();
await seen;
await frames(2);
expectEq('the finger lifts: the card is gone', (await holding()).build.tip, null);
await noCardOver('after the lift', 40);
await shot('10-touch-finger-lifted-no-card');
// Resting, then sliding off the row with the finger still down.
await fingerDown(jarsTouch);
await sleep(HOLD_MS + 150);
await frames(2);
h = await holding();
expectEq('resting on another row: its card', h.build.tip, await cardOf(jarsRow));
expectEq('that press picked on the way down', h.ghost?.pieceId, 'seed-jars');
const listLeft = (await hud()).list.rect.x;
const off = await uiToPage(listLeft - 30, 0);
for (let i = 1; i <= 4; i++) await fingerMove({ x: jarsTouch.x + ((off.x - jarsTouch.x) * i) / 4, y: jarsTouch.y });
await frames(2);
expectEq('the finger slides off the row, still down: the card is gone', (await holding()).build.tip, null);
await sleep(HOLD_MS + 150);
expectEq('and stays gone while it rests off the row', (await holding()).build.tip, null);
// Back onto the row without lifting: the rule's hold is from the finger going down on the row.
for (let i = 3; i >= 0; i--) await fingerMove({ x: jarsTouch.x + ((off.x - jarsTouch.x) * i) / 4, y: jarsTouch.y });
await sleep(HOLD_MS + 150);
console.log(`  as built (not ruled): slid back onto the row and resting, the card is ${(await holding()).build.tip === null ? 'not shown' : 'shown'}`);
await fingerUp();
await frames(3);
expectEq('lifted: no card', (await holding()).build.tip, null);
// The jars, by two taps on the ground, with no card.
h = await holding();
expectEq("the jars' ghost is up", h.ghost?.pieceId, 'seed-jars');
const before = sent;
seen = tipsOver(90);
await tap(ground);
await until((x) => x.build.result === 'Tap again to build', 'the footer says "Tap again to build"', 30, 50);
await tap(ground);
await until((x) => x.response?.plots[0].pieces.length === 2, 'the jars built by the second tap on the tile', 40);
expectEq('two ground taps built the jars with no card in any frame', JSON.stringify(await seen), '[null]');
expectEq('one request', sent - before, 1);
await frames(10);
await shot('11-touch-built-no-card');

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) not as described`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
