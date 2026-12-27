#!/usr/bin/env node
/**
 * #554 end to end (docs/screenshots/554): build mode's turn control and the presses that are not the ground's, played
 * in a browser with the mouse, the keys and touch (GAME DESIGN's rulings of 2026-12-25 in game-design.md, Controls and
 * "Building one"; ART's rules in docs/design/readability.md §3). A new account and Kindled (Ash) with the island
 * named, Kesh's first word, the north-west plot a sown field, the materials for two pieces granted, and the outcrop
 * being worked (so the activity chip is up). Then:
 *
 * 1. The margin, 1280 x 720 (the world view is narrower than the window). Outside build mode a tap in the dark band
 *    walks nowhere, leaves a walk under way alone, and still closes an open panel; a click there does nothing.
 * 2. Build mode with the mouse and the keys. No TURN; the turn hint (the R key, "turn") on the count row, flush right,
 *    2 px above the count, the list's height unchanged; R turns. The ghost does not follow the mouse into the margin
 *    and a click there sends nothing. A right click on a row, MOVE, TAKE DOWN, the chip, the pack button and the gear
 *    cancels one step each time and nothing is picked, moved, taken down, stopped or opened; a left click on the gear
 *    is one step too. Outside build mode a right click on the pack button still opens the inventory.
 * 2b. Build mode with the pad (#561; shots 15 and 16). The D-pad and Cross pick a piece; no TURN; the turn hint is
 *    L1 then R1 in the pad's family, then "turn", placed as the keys' is; R1 turns clockwise and L1 back; an Xbox
 *    pad's glyphs come when the pad does; Circle cancels a step at a time.
 * 3. Touch, 480 x 270. TURN is up and the hint is away. Two taps on TURN's spot turn the ghost 180 degrees: TURN and
 *    the ghost have not moved. With the ghost on the east column, under the side list, TURN stands left of it and
 *    4 px clear of the list, and holds there through two more turns and the footer line's going.
 * 4. "Tap again to build" (#557). With nothing out, the first tap says it and the second sends, and the line is gone
 *    with the send. With that build held back, a tap on a new tile moves the ghost and writes no line, before the
 *    5 s and after them (the waiting line stays through the tap); a second tap there is dropped.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`); it fails on the first that is not
 * as described (`SOFT=1` goes on past a failed check). Shots are whole-page. A headless browser has no pad: the
 * script puts a fake standard-mapping one on `navigator.getGamepads` in the page, which is the one place the client
 * reads a pad from (`connectedPad()`), and presses its buttons.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-554.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-554` (git-ignored; tools/lib/shots-dir.mjs).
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
/** The build, move, take-down and stop requests the page has sent. */
let sent = 0;
page.on('request', (req) => {
  if (/\/api\/(plots\/(build|move|take-down)|holding\/stop)$/.test(new URL(req.url()).pathname)) sent += 1;
});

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

const username = `turn${Date.now() % 100000}`;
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


const apiData = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/api.json'), 'utf8'));
const WAIT_MS = apiData.waitingLineMs;
const WAITING = 'Still waiting for the server.';
const TAP_AGAIN = 'Tap again to build';
const LIST_W = 156;
const LIST_PAD = 6;
const free = { col: plot1.rect.col + 1, row: plot1.rect.row + 4 };
const east = { col: plot1.rect.col + 5, row: plot1.rect.row + 2 };
const ghostAtTile = (h) => (h.ghost ? `${h.ghost.col},${h.ghost.row},${h.ghost.rotation}` : null);
const piecesOf = (h) => h.response?.plots[0].pieces ?? [];
const outcropUse = centre(layout.stations.find((s) => s.id === 'stone-outcrop').parts[0].interact);
const gear = async () => {
  const g = (await holding()).touch.controls.find((c) => c.id === 'gear');
  return uiToPage(g.cx, g.cy);
};
const rightClick = async (p) => {
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await frames(4);
};
const click = async (p) => {
  await page.mouse.move(p.x - 12, p.y);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await frames(4);
};
/** The world view (UI px) and a page point in the dark band left of it. */
const view = async () => {
  const f = await page.evaluate(() => {
    const q = window.__iot.holdingScene().frame;
    return { x: q.x, y: q.y, w: q.w, h: q.h };
  });
  return { rect: f, margin: await uiToPage(f.x / 2, f.y + f.h / 2) };
};
const turnRect = () =>
  page.evaluate(() => {
    const r = window.__iot.holdingScene().build.turnRect();
    return r ? `${r.x},${r.y},${r.w},${r.h}` : null;
  });
const turnAt = async () => {
  const q = await page.evaluate(() => {
    const b = window.__iot.holdingScene().build.turnButton;
    return { x: b.container.x + b.width / 2, y: b.container.y + b.height / 2 };
  });
  return uiToPage(q.x, q.y);
};
const stillWorking = async (what) => expectEq(`${what}: the outcrop is still being worked`, (await holding()).response?.activity?.stationId, 'stone-outcrop');

// The outcrop worked, so the chip is up through build mode.
await page.mouse.move(640, 300);
await useAt(outcropUse, 'the outcrop');
await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
await page.keyboard.press('Enter');
await until((x) => x.response?.activity?.stationId === 'stone-outcrop', 'working the outcrop');
await page.keyboard.press('Escape');
await until((x) => x.panel === null && x.chip !== null, 'the panel closed, the chip up');

// 1. The margin, outside build mode.
console.log('the margin, 1280 x 720, outside build mode:');
let v = await view();
console.log(`  the world view is ${JSON.stringify(v.rect)} UI px; the band left of it is ${v.rect.x} UI px wide`);
expectEq('the window is larger than the world view', v.rect.x > 8, true);
let pos = (await holding()).state;
await tap(v.margin);
await sleep(500);
let h = await holding();
expectEq('touch is the device', h.touch.shown, true);
expectEq('a tap in the margin starts no walk and opens nothing', !h.walking && h.panel === null && h.plotPanel === null, true);
expectEq('the Kindled has not moved', Math.hypot(h.state.x - pos.x, h.state.y - pos.y) < 1, true);
await shot('01-tap-in-the-margin-no-walk');
// A walk under way is left alone by a tap in the margin.
const far = await tileToPage(plot1.rect.col + 2, plot1.rect.row + plot1.rect.rows + 2);
await tap(far);
await until((x) => x.walking, 'a tap on the ground walks', 30, 20);
await page.touchscreen.tap(v.margin.x, v.margin.y);
await frames(2);
h = await holding();
expectEq('a tap in the margin leaves the walk under way alone', h.walking, true);
await until((x) => !x.walking, 'the walk ends', 200, 50);
// A tap in the margin still closes an open panel.
await page.mouse.move(640, 300);
await useAt(outcropUse, 'the outcrop');
await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
v = await view();
await tap(v.margin);
await until((x) => x.panel === null, 'a tap in the margin closes the open panel', 30, 50);
console.log('  ok: a tap in the margin closes the open panel');
// The mouse.
pos = (await holding()).state;
await click(v.margin);
await sleep(300);
h = await holding();
expectEq('the mouse is the device again', h.touch.shown, false);
expectEq('a click in the margin starts no walk and opens nothing', !h.walking && h.panel === null && h.plotPanel === null && Math.hypot(h.state.x - pos.x, h.state.y - pos.y) < 1, true);

// 2. Build mode, the mouse and the keys.
console.log('build mode, the mouse and the keys, 1280 x 720:');
await openBuild();
h = await holding();
expectEq('the chip is up in build mode', h.chip !== null, true);
expectEq('no ghost: no TURN and no hint', `${h.build.turn},${h.build.turnHint}`, 'false,null');
const bare = h.build.height;
await click(await textAt('Clay channel'));
await until((x) => x.ghost?.pieceId === 'clay-channel', 'the ghost');
await frames(3);
h = await holding();
expectEq('the mouse: no TURN beside the ghost', h.build.turn, false);
expectEq('the turn hint is up', h.build.turnHint !== null, true);
let list = (await hud()).list.rect;
expectEq("the hint's right edge is the list's inner right edge", h.build.turnHint.x + h.build.turnHint.w, list.x + LIST_W - LIST_PAD);
expectEq("the hint's top is 2 px above the count's", h.build.turnHint.y, h.build.countAt.y - 2);
expectEq('the list is no taller for the hint', h.build.height, bare);
const hintItems = await page.evaluate(() => window.__iot.holdingScene().build.turnHint.container.list.map((o) => (o.type === 'Image' ? o.frame.name : o.text)));
expectEq('the hint reads the R key, then "turn"', hintItems.join(' '), 'key_r turn');
await moveMouse(await tileToPage(east.col, east.row));
await until((x) => x.pieces.ghost?.fits === true, 'a green ghost on the east column');
await page.keyboard.press('KeyR');
await frames(3);
h = await holding();
expectEq('R turns the ghost', h.ghost?.rotation, 90);
expectEq('with the keys: still no TURN, the hint up', `${h.build.turn},${h.build.turnHint !== null}`, 'false,true');
await shot('02-keys-turn-hint-on-the-count-row-no-turn-button');
await page.keyboard.press('KeyR');
await page.keyboard.press('KeyR');
await page.keyboard.press('KeyR');
await moveMouse(await tileToPage(east.col, east.row));
h = await until((x) => x.pieces.ghost?.fits === true && x.ghost.rotation === 0, 'the green ghost, turned round again');
const kept = ghostAtTile(h);
// The margin: the ghost does not follow the pointer there.
v = await view();
await moveMouse(v.margin);
h = await holding();
expectEq('the mouse in the margin: the ghost stays on its last tile in the view', ghostAtTile(h), kept);
expectEq('and is still drawn green', h.pieces.ghost?.fits, true);
await shot('03-mouse-in-the-margin-ghost-stays');
let before = sent;
await page.mouse.click(v.margin.x, v.margin.y);
await sleep(300);
h = await holding();
expectEq('a click in the margin sends no request', sent - before, 0);
expectEq('a click in the margin does not move the ghost', ghostAtTile(h), kept);
await moveMouse(await tileToPage(free.col, free.row));
await until((x) => ghostAtTile(x) !== kept, 'back over the world the ghost follows again');
// A right click on a row: one step (the ghost), and nothing is picked.
before = sent;
await rightClick(await textAt('Seed jars'));
h = await holding();
expectEq('a right click on a row drops the ghost and picks nothing', `${h.ghost},${h.build !== null},${h.build?.selected}`, 'null,true,null');
expectEq('and sends nothing', sent - before, 0);
await shot('04-right-click-on-a-row-cancels-picks-nothing');
await rightClick(await textAt('Seed jars'));
await until((x) => x.build === null, 'a second right click on the row leaves build mode');
h = await holding();
expectEq('and picked nothing on the way', h.ghost, null);
// Build the channel with the mouse, then select it.
await openBuild();
await click(await textAt('Clay channel'));
await until((x) => x.ghost?.pieceId === 'clay-channel', 'the ghost');
await moveMouse(await tileToPage(east.col, east.row));
await until((x) => x.pieces.ghost?.fits === true, 'a green ghost on the east column');
const eastAt = await tileToPage(east.col, east.row);
await page.mouse.click(eastAt.x, eastAt.y);
h = await until((x) => piecesOf(x).length === 1 && x.ghost === null, 'the channel built by a click', 60);
const stood = JSON.stringify(piecesOf(h));
await sleep(700);
const select = async () => {
  await click(await textAt('Clay channel'));
  await until((x) => x.build?.selected === 'clay-channel', 'the standing channel selected');
  await frames(3);
};
for (const name of ['MOVE', 'TAKE DOWN']) {
  await select();
  before = sent;
  const at = await page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const found = objects.filter((o) => o.type === 'Container' && o.visible).find((c) => c.list.some((child) => child.text === text));
      const b = found.getBounds();
      return { x: b.centerX, y: b.centerY };`,
    ),
    name,
  );
  const p = await uiToPage(at.x, at.y);
  await page.mouse.move(p.x, p.y);
  await frames(3);
  if (name === 'TAKE DOWN') await shot('05-selected-before-a-right-click-on-take-down');
  await rightClick(p);
  await sleep(300);
  h = await holding();
  expectEq(`a right click on ${name}: the selection is dropped, build mode stays`, `${h.build?.selected},${h.build !== null}`, 'null,true');
  expectEq(`a right click on ${name}: no ghost, nothing sent, the piece stands as it did`, `${h.ghost},${sent - before},${JSON.stringify(piecesOf(h))}`, `null,0,${stood}`);
}
await shot('06-right-click-on-take-down-piece-stands');
// The chip, the pack button and the gear, each with a ghost up.
const pickJars = async () => {
  await click(await textAt('Seed jars'));
  await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost");
  await frames(3);
};
let at = await hud();
for (const [name, p] of [['the chip', at.chip.centre], ['the pack button', at.pack.centre], ['the gear', await gear()]]) {
  await pickJars();
  before = sent;
  await rightClick(p);
  await sleep(300);
  h = await holding();
  expectEq(`a right click on ${name}: one step, the ghost dropped, build mode open`, `${h.ghost},${h.build !== null}`, 'null,true');
  expectEq(`a right click on ${name} sends nothing and opens nothing`, `${sent - before},${(await scenes()).includes('inventory')}`, '0,false');
  await stillWorking(`a right click on ${name}`);
}
await shot('07-right-click-on-chip-pack-gear-one-step-each');
// A left click on the gear is one step too.
await pickJars();
await click(await gear());
await sleep(300);
h = await holding();
expectEq('a left click on the gear: one step, the ghost dropped, build mode open', `${h.ghost},${h.build !== null}`, 'null,true');
await click(await gear());
await until((x) => x.build === null, 'a second click on the gear leaves build mode');
await sleep(300);
expectEq('and the holding is still the scene (no third step)', (await scenes()).includes('holding'), true);
// Outside build mode nothing changes: a right click on the pack button opens the inventory, as before.
at = await hud();
await rightClick(at.pack.centre);
await sleep(400);
const invOpen = (await scenes()).includes('inventory');
expectEq('outside build mode a right click on the pack button opens the inventory, as before', invOpen, true);
if (invOpen) {
  await page.keyboard.press('Escape');
  await sleep(400);
}
await until((x) => x.response !== null && !x.walking, 'the holding again');

// 2b. The pad (#561). A headless browser has none: a fake standard-mapping pad on navigator.getGamepads, which is
// all the client reads a pad through (`connectedPad()`), as tools/screenshots-task6.mjs and -522.mjs do.
console.log('build mode, the pad, 1280 x 720:');
const PAD_IDS = {
  ps: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
  xb: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)',
};
const PAD = { cross: 0, circle: 1, l1: 4, r1: 5, down: 13 };
const realPads = await page.evaluate(() => navigator.getGamepads().filter((g) => g !== null).length);
expectEq('the browser has no pad of its own', realPads, 0);
const addPad = (id) =>
  page.evaluate((id) => {
    const pad = {
      id,
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__pad554 = pad;
    window.__getGamepads554 = navigator.getGamepads;
    navigator.getGamepads = () => [window.__pad554];
  }, id);
const removePad = () =>
  page.evaluate(() => {
    navigator.getGamepads = window.__getGamepads554;
  });
/** One press of a pad button: down for two frames, up for two. */
const padPress = async (button) => {
  await page.evaluate((b) => {
    window.__pad554.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad554.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};
const device = () => page.evaluate(() => window.__iot.device());
const hintNow = () =>
  page.evaluate(() => window.__iot.holdingScene().build.turnHint.container.list.filter((o) => o.visible).map((o) => (o.type === 'Image' ? o.frame.name : o.text)));
await openBuild();
await addPad(PAD_IDS.ps);
await frames(3);
expectEq('a pad that is only plugged in changes nothing: the mouse and the keys are still the device', await device(), 'keyboard');
// Down to the Seed jars' row (the channel stands: its row would be selected, not picked), then Cross.
h = await holding();
const jarsRow = h.build.rows.findIndex((r) => r.pieceId === 'seed-jars');
for (let i = 0; i < h.build.rows.length && (await holding()).build.focus.row !== jarsRow; i++) await padPress(PAD.down);
h = await holding();
expectEq('the D-pad makes the pad the device', await device(), 'gamepad');
expectEq("the D-pad moved the focus to the Seed jars' row", h.build.focus.row, jarsRow);
expectEq('the pad, no ghost: no TURN and no hint', `${h.build.turn},${h.build.turnHint}`, 'false,null');
const padBare = h.build.height;
await padPress(PAD.cross);
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost, by Cross on its row");
await frames(3);
h = await holding();
expectEq('the pad: no TURN beside the ghost', h.build.turn, false);
expectEq('the turn hint is up', h.build.turnHint !== null, true);
list = (await hud()).list.rect;
expectEq("the pad's hint: its right edge is the list's inner right edge", h.build.turnHint.x + h.build.turnHint.w, list.x + LIST_W - LIST_PAD);
expectEq("the pad's hint: its top is 2 px above the count's", h.build.turnHint.y, h.build.countAt.y - 2);
expectEq("the list is no taller for the pad's hint", h.build.height, padBare);
const psHint = await hintNow();
console.log(`  the hint's items, DualSense: ${psHint.join(' ')}`);
expectEq('the hint is two glyphs (L1, then R1), then "turn"', `${psHint.length},${psHint.at(-1)}`, '3,turn');
expectEq('L1 stands before R1, in the DualSense family', /l1/i.test(psHint[0]) && /r1/i.test(psHint[1]) && psHint.slice(0, 2).every((n) => /ps/i.test(n)), true);
const padAt = `${h.ghost.col},${h.ghost.row}`;
await padPress(PAD.r1);
h = await holding();
expectEq('R1 turns the ghost clockwise', h.ghost?.rotation, 90);
await padPress(PAD.l1);
h = await holding();
expectEq('L1 turns it back', h.ghost?.rotation, 0);
await padPress(PAD.r1);
h = await holding();
expectEq('the ghost has not moved, and the hint is still up', `${h.ghost.col},${h.ghost.row},${h.ghost.rotation},${h.build.turnHint !== null}`, `${padAt},90,true`);
await shot('15-pad-turn-hint-l1-r1-dualsense');
// Another pad's family comes in the frame the pad does.
await page.evaluate((id) => {
  window.__pad554.id = id;
}, PAD_IDS.xb);
await frames(3);
const xbHint = await hintNow();
console.log(`  the hint's items, Xbox: ${xbHint.join(' ')}`);
expectEq('an Xbox pad: the same two buttons in its own family, then "turn"', xbHint.length === 3 && xbHint.at(-1) === 'turn' && xbHint.slice(0, 2).every((n) => /xb/i.test(n)) && xbHint[0] !== psHint[0] && xbHint[1] !== psHint[1], true);
h = await holding();
expectEq("the Xbox hint: its right edge is the list's inner right edge", h.build.turnHint.x + h.build.turnHint.w, list.x + LIST_W - LIST_PAD);
await shot('16-pad-turn-hint-xbox');
before = sent;
await padPress(PAD.circle);
h = await holding();
expectEq('Circle drops the ghost, build mode stays, the hint goes', `${h.ghost},${h.build !== null},${h.build?.turnHint}`, 'null,true,null');
await padPress(PAD.circle);
await until((x) => x.build === null, 'a second Circle leaves build mode');
expectEq('the pad sent nothing', sent - before, 0);
await removePad();
await frames(3);
expectEq('the pad gone: the keys are the device again', await device(), 'keyboard');
await until((x) => x.response !== null && !x.walking, 'the holding again');

// 3. Touch.
console.log('build mode, touch, 480 x 270:');
await resize(480, 270);
await openBuild();
await tap(await textAt('Seed jars'));
await until((x) => x.ghost?.pieceId === 'seed-jars' && x.touch.shown, "the jars' ghost, by a tap on its row");
await frames(4);
h = await holding();
expectEq('touch: TURN is up and the hint is away', `${h.build.turn},${h.build.turnHint}`, 'true,null');
const jarsStart = `${h.ghost.col},${h.ghost.row}`;
const spot = await turnAt();
const turnWas = await turnRect();
await shot('08-touch-turn-beside-the-ghost');
await tap(spot);
h = await holding();
expectEq('a tap on TURN turns the ghost', h.ghost?.rotation, 90);
expectEq('TURN has not moved with the turned footprint', await turnRect(), turnWas);
await tap(spot);
h = await holding();
expectEq('a second tap on the same spot turns it again: 180 degrees', h.ghost?.rotation, 180);
expectEq('TURN is where it was', await turnRect(), turnWas);
expectEq('the ghost has not moved', `${h.ghost.col},${h.ghost.row}`, jarsStart);
expectEq('TURN is no ground tap: no "Tap again to build"', h.build.result, '');
await shot('09-touch-two-taps-on-turn-180-ghost-not-moved');
// The east column, under the side list: TURN stands left of the ghost, clear of the list.
const eastStrip = await worldToPage((east.col + 0.15) * TILE_WORLD_PX, (east.row + 2.5) * TILE_WORLD_PX);
await tap(eastStrip);
await until((x) => x.build.result === TAP_AGAIN, 'a tap on the east column places the ghost', 30, 50);
await frames(3);
list = (await hud()).list.rect;
const ghostUi = await page.evaluate(() => window.__iot.holdingScene().build.ghostUi);
const t = (await turnRect()).split(',').map(Number);
console.log(`  the footprint is x ${Math.round(ghostUi.left)}..${Math.round(ghostUi.right)}, the list starts at x ${list.x}, TURN is x ${t[0]}..${t[0] + t[2]}`);
expectEq("TURN's right edge keeps 4 px from the list", t[0] + t[2] <= list.x - 4, true);
// Since #564 TURN keeps off the gear too: where the place left of the ghost would be on the gear or within 4 px of it
// in TURN's row, its right edge is 4 px left of the gear. Shot `10-` (TURN at x 263 to 301) meets no gear: none is
// drawn on or beside TURN there. The shot from before #564 with the gear over TURN is `13-`.
const gearBox = await page.evaluate(() => {
  const g = window.__iot.holdingScene().touch.drawnRect('gear');
  return g ? { x: g.x, y: g.y, w: g.w, h: g.h } : null;
});
const leftEdge = Math.round(Math.min(ghostUi.left - 3, list.x - 4));
const meetsGear = gearBox !== null && t[1] < gearBox.y + gearBox.h && gearBox.y < t[1] + t[3] && leftEdge - t[2] < gearBox.x + gearBox.w + 4 && leftEdge > gearBox.x - 4;
expectEq('TURN stands left of the ghost: 3 px off it, or 4 px off the list where that is farther left, or 4 px off the gear where that place meets it', t[0] + t[2], meetsGear ? gearBox.x - 4 : leftEdge);
await shot('10-touch-ghost-on-the-east-column-turn-left-of-it');
const eastTurn = await turnRect();
const eastSpot = await turnAt();
const rot = (await holding()).ghost.rotation;
await tap(eastSpot);
await tap(eastSpot);
h = await holding();
expectEq('two taps on TURN there: 180 degrees more', h.ghost.rotation, (rot + 180) % 360);
expectEq('TURN holds its place and its side through the turns', await turnRect(), eastTurn);
// The footer's line going after its life does not move TURN.
await until((x) => x.build.result === '' && !x.build.footer, '"Tap again to build" has gone', 80, 50);
expectEq('the footer line going does not move TURN', await turnRect(), eastTurn);

// 4. "Tap again to build" (#557).
console.log('"Tap again to build" and a request that is out (#557):');
/** Every (busy, footer line) pair seen over `n` frames, read in the page each frame. */
const footerOver = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const seen = [];
        const step = (left) => {
          const s = window.__iot.holdingScene();
          const pair = `${s.busy ? 'out' : 'idle'}:${window.__iot.holding().build?.result ?? ''}`;
          if (!seen.includes(pair)) seen.push(pair);
          if (left <= 0) done(seen);
          else requestAnimationFrame(() => step(left - 1));
        };
        step(n);
      }),
    n,
  );
const first = { col: plot1.rect.col + 1, row: plot1.rect.row + 4 };
const other = { col: plot1.rect.col + 2, row: plot1.rect.row + 1 };
const third = { col: plot1.rect.col + 1, row: plot1.rect.row + 2 };
const firstAt = await tileToPage(first.col, first.row);
await tap(firstAt);
await until((x) => x.build.result === TAP_AGAIN, 'nothing out: the first tap says "Tap again to build"', 30, 50);
await shot('11-touch-first-tap-tap-again-to-build');
// Wait for the line's blink to be solid, so the send is what takes it away.
await sleep(600);
expectEq('the line is up before the second tap', (await holding()).build.result, TAP_AGAIN);
const HELD_MS = WAIT_MS + 3500;
const held = { reached: 0, sentAt: 0 };
await page.route('**/api/plots/build', async (route) => {
  held.reached += 1;
  held.sentAt = Date.now();
  const res = await route.fetch();
  await sleep(Math.max(0, held.sentAt + HELD_MS - Date.now()));
  await route.fulfill({ response: res }).catch(() => undefined);
});
let seen = footerOver(40);
await page.touchscreen.tap(firstAt.x, firstAt.y);
seen = await seen;
expectEq('the second tap sent the build', held.reached, 1);
expectEq('the line is never up with the build out: it goes in the frame of the send', seen.includes(`out:${TAP_AGAIN}`), false);
expectEq('and the footer is empty once it is out', seen.at(-1), 'out:');
await shot('12-touch-second-tap-sent-line-gone');
// Before the 5 s: a tap on a new tile moves the ghost and writes nothing.
seen = footerOver(60);
await tap(await tileToPage(other.col, other.row));
h = await holding();
const movedTo = ghostAtTile(h);
expectEq('build out, under 5 s: a tap on a new tile moves the ghost', h.ghost !== null && `${h.ghost.col},${h.ghost.row}` !== `${first.col},${first.row}`, true);
expectEq('and writes no line', JSON.stringify(await seen), '["out:"]');
// Past the 5 s: the waiting line, which stays through a tap on another new tile.
await until((x) => x.build.result === WAITING, 'the waiting line in the footer', 400, 20);
console.log(`  ok: the waiting line showed ${Date.now() - held.sentAt} ms after the build left`);
seen = footerOver(60);
await tap(await tileToPage(third.col, third.row));
h = await holding();
expectEq('build out, past 5 s: a tap on a new tile moves the ghost', h.ghost !== null && ghostAtTile(h) !== movedTo, true);
expectEq('and the waiting line stays through the tap', JSON.stringify(await seen), `["out:${WAITING}"]`);
await shot('13-touch-build-out-tap-moves-ghost-waiting-line-stays');
await tap(await tileToPage(third.col, third.row));
await sleep(200);
expectEq('a second tap there while the build is out sends nothing', held.reached, 1);
h = await until((x) => piecesOf(x).length === 2 && x.build.result !== WAITING, 'the answer: the line goes, the jars built', 400, 20);
const jars = piecesOf(h).find((p) => p.pieceId === 'seed-jars');
expectEq('built where the second tap confirmed, not where the later taps went', `${jars.col},${jars.row}`, `${first.col},${first.row}`);
await page.unroute('**/api/plots/build');
await frames(10);
await shot('14-touch-built-where-confirmed');

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) not as described`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
