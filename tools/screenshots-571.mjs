#!/usr/bin/env node
/**
 * #571 end to end (docs/screenshots/571): GAME DESIGN's two rulings on #568 (docs/design-book/game-design.md,
 * Controls, "A piece picked with Enter starts inside the plot" and "Cross in build mode with no ghost up presses
 * what has the focus"; docs/design/holding.md "Build mode"), played in a browser at 960 x 540. A new account and
 * Kindled (Ash) with the island named, Kesh's first word, the north-west plot a sown field and the materials for two
 * pieces in the store. The setup is tools/screenshots-566.mjs's.
 *
 * 1. Keys only, the mouse never touched (the script checks the game has seen no pointer move and no press): walk to
 *    the field, E, Tab to BUILD HERE, Enter; Enter on the clay channel's row: its ghost is on the plot's start tile,
 *    inside the plot, not under the pointer in the page's corner; it holds there; the keys step it from there and
 *    Enter builds it (piece A).
 * 2. Keys with the pointer resting on the world, inside the plot and outside it: Enter on the seed jars' row puts
 *    the ghost on the start tile, not under the pointer; it holds; the mouse moves and the ghost follows it. A row
 *    clicked with the mouse starts as before (the start tile while the pointer is on the list, then the pointer).
 * 3. The pad (a fake standard-mapping pad on `navigator.getGamepads`, as tools/screenshots-554.mjs), no ghost up:
 *    with the cursor on standing piece A and the focus on the jars' unbuilt row, Cross picks the jars' ghost and does
 *    not select A; Left and Right change nothing (the cursor, the focus, the selection, no ghost); the jars are built
 *    (piece B); then with the cursor on A again and B selected from its row, Cross starts MOVE on B.
 *
 * Every state is checked through the scenes; it fails on the first that is not as described (`SOFT=1` goes on past
 * a failed check). Shots are whole-page.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-571.mjs [outDir] [baseUrl]
 *   ACCOUNT=<username> node tools/screenshots-571.mjs   # on an account an earlier run of this or of -566 made
 *
 * Without an `outDir` the shots go to `test-results/screenshots-571` (git-ignored; tools/lib/shots-dir.mjs).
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
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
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
// `ACCOUNT=<username>` plays on an account an earlier run of this script made (the dev server takes ten new accounts
// an hour): it logs in, takes down what stands in the field (the materials come back to the store) and grants nothing.
const REUSE = process.env.ACCOUNT ?? '';
const username = REUSE || `pick${Date.now() % 100000}`;
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${out.trim()}`);
};

await page.goto(BASE);
await waitScene('account');
if (REUSE) {
  const again = await page.evaluate(async (username) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const login = await post('/api/login', { username, password: 'correct horse battery' });
    const holding = await (await fetch('/api/holding')).json();
    const down = [];
    for (const p of holding.plots?.find((x) => x.id === 'plot-1')?.pieces ?? []) down.push((await post('/api/plots/take-down', { plotId: 'plot-1', pieceId: p.pieceId })).status);
    return [login.status, ...down];
  }, username);
  if (again.some((x) => x !== 200)) throw new Error(`login or take-down failed: ${again.join()}`);
  console.log(`  the account ${username} again, ${again.length - 1} piece(s) taken down`);
} else {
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
  if (setup.join() !== '201,201,200,200,200,200,200') throw new Error(`setup failed: ${setup.join()} (429: the dev server's ten new accounts an hour are used; ACCOUNT=<username> reuses one)`);
  cli('inv:grant', 'twisted-log', '1000');
  cli('inv:grant', 'black-stone', '150');
  cli('inv:grant', 'pale-grain', '40');
}
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded && x.plots[0].drawn === 'named', 'the holding answered with the field');
await frames(3);

const piecesOf = (h) => h.response?.plots[0].pieces ?? [];
const standing = (h, id) => {
  const p = piecesOf(h).find((x) => x.pieceId === id);
  return p ? `${p.col},${p.row},${p.rotation}` : null;
};
const key = async (code) => {
  await page.keyboard.press(code);
  await frames(3);
};
/** The scene's own view of the ghost: the tile it is centred on, its top-left and turn, whether it fits, and the pointer as the game has it. */
const ghostNow = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const p = s.input.activePointer;
    const fits = s.pieces.snapshot().ghost?.fits ?? null;
    return {
      on: s.ghostOn && s.ghost ? `${s.ghostOn.col},${s.ghostOn.row}` : null,
      at: s.ghost ? `${s.ghost.col},${s.ghost.row},${s.ghost.rotation}` : null,
      moving: s.ghost?.moving ?? null,
      fits,
      pointer: `${p.x},${p.y}`,
      presses: s.downs.size,
      device: window.__iot.device(),
    };
  });
const focusNow = async () => JSON.stringify((await holding()).build.focus);
const rowOf = async (pieceId) => (await holding()).build.rows.findIndex((r) => r.pieceId === pieceId);
/** The list's focus to a row, by a key or a pad button pressed until it is there (no ghost up). */
const focusRow = async (pieceId, press) => {
  const want = JSON.stringify({ row: await rowOf(pieceId) });
  for (let n = 0; n < 12 && (await focusNow()) !== want; n++) await press();
  expectEq(`the focus is on the ${pieceId} row`, await focusNow(), want);
};
/** The focused button's label on the station's panel. */
const panelFocus = () =>
  page.evaluate(() => {
    const p = window.__iot.holdingScene().panel;
    return p?.buttons[p.focus]?.button.container.list.find((o) => typeof o.text === 'string')?.text ?? null;
  });
const R = plot1.rect;
const EDGE = { left: R.col, right: R.col + R.cols - 1, top: R.row, bottom: R.row + R.rows - 1 };

const START = `${R.col + 1},${R.row + 1}`;
const inPlot = (on) => {
  const [c, r] = on.split(',').map(Number);
  return c >= EDGE.left && c <= EDGE.right && r >= EDGE.top && r <= EDGE.bottom;
};
/** The pad's cursor, the selection and the ghost, as the scene has them. */
const padNow = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    return { cursor: `${s.cursor.col},${s.cursor.row}`, selected: s.selectedPiece, ghost: s.ghost?.pieceId ?? null };
  });
/** The tile under the pointer as the game has it, through the world camera. */
const pointerTile = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const p = s.input.activePointer;
    const w = s.cameras.main.getWorldPoint(p.x, p.y);
    return `${Math.floor(w.x / 32)},${Math.floor(w.y / 32)}`;
  });

// ---------------------------------------------------------------------------------------------------------------
// 1. Keys only.
console.log('1. keys only, the mouse never touched: the ghost picked with Enter starts inside the plot');
let g = await ghostNow();
const untouched = g.pointer;
await useAt(plotUse, 'the field');
await until((x) => x.panel === plot1.id, "the field's panel");
for (let n = 0; n < 8 && (await panelFocus()) !== 'BUILD HERE'; n++) await key('Tab');
expectEq("Tab brings the panel's focus to BUILD HERE", await panelFocus(), 'BUILD HERE');
await key('Enter');
await until((x) => x.build !== null, 'build mode open by Enter');
await frames(20);
await focusRow('clay-channel', () => key('ArrowDown'));
await key('Enter');
await until((x) => x.ghost?.pieceId === 'clay-channel', "the channel's ghost, by Enter on its row");
await frames(3);
g = await ghostNow();
const cornerTile = await pointerTile();
expectEq('the pointer has never moved', g.pointer, untouched);
expectEq('the untouched pointer is over ground outside the plot', inPlot(cornerTile), false);
expectEq("the ghost is on the plot's start tile, not under the pointer", g.on, START);
expectEq('which is inside the plot', inPlot(g.on), true);
expectEq('and the channel fits there: green', g.fits, true);
await frames(40);
g = await ghostNow();
expectEq('forty frames later it is still there', g.on, START);
await shot('00-keys-pick-untouched-mouse-the-ghost-inside-the-plot');
const [sc, sr] = START.split(',').map(Number);
await key('ArrowDown');
g = await ghostNow();
expectEq('the first key press steps it one tile from the start tile', g.on, `${sc},${sr + 1}`);
await key('KeyW');
await key('ArrowLeft');
g = await ghostNow();
expectEq('W and Left: on the west column', `${g.on};${g.at};${g.fits}`, `${sc - 1},${sr};${sc - 1},${sr - 1},0;true`);
let before = sent;
await key('Enter');
let h = await until((x) => standing(x, 'clay-channel') !== null && x.ghost === null, 'the channel built by Enter');
expectEq('Enter built piece A there', standing(h, 'clay-channel'), `${sc - 1},${sr - 1},0`);
expectEq('one request', sent - before, 1);
g = await ghostNow();
expectEq('the game saw no pointer move and no press in all of that', `${g.pointer};${g.presses}`, `${untouched};0`);
await sleep(900);
await shot('01-keys-only-the-channel-built-from-the-start-tile');

// ---------------------------------------------------------------------------------------------------------------
// 2. Keys, the pointer resting on the world.
console.log('2. keys, the pointer resting on the world');
await moveMouse(await tileToPage(11, 11));
expectEq('the pointer rests on tile 11,11, inside the plot', await pointerTile(), '11,11');
await focusRow('seed-jars', () => key('ArrowDown'));
await key('Enter');
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost, by Enter on its row");
await frames(30);
g = await ghostNow();
expectEq('Enter on the row: the ghost is on the start tile, not under the pointer at 11,11, and it stays', g.on, START);
await shot('02-keys-pick-pointer-resting-in-the-plot-the-ghost-on-the-start-tile');
const p1111 = await tileToPage(11, 11);
await page.mouse.move(p1111.x + 2, p1111.y);
await frames(3);
g = await ghostNow();
expectEq('the mouse moves 2 px: the ghost follows the pointer', g.on, '11,11');
await shot('03-the-mouse-moved-the-ghost-under-the-pointer');
await key('Escape');
expectEq('Esc drops the ghost', (await holding()).ghost, null);
// The pointer resting on the world outside the plot.
await moveMouse(await tileToPage(5, 11));
expectEq('the pointer rests on tile 5,11, outside the plot', await pointerTile(), '5,11');
await key('Enter');
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost again");
await frames(10);
g = await ghostNow();
expectEq('Enter with the pointer outside the plot: the start tile again', g.on, START);
// The mouse goes to the list: the start tile is the last one the ghost had on the world.
const header = await textAt((await holding()).build.title);
await page.mouse.move(header.x, header.y);
await frames(3);
g = await ghostNow();
expectEq("the mouse goes to the list's header: the ghost stays on the start tile", g.on, START);
await moveMouse(await tileToPage(10, 11));
g = await ghostNow();
expectEq('and back on the world it is under the pointer', g.on, '10,11');
await key('Escape');
// A press ends the hold too: Enter, then a click with the mouse not moved builds nothing away from the pointer.
// (The pointer is on 10,11; the click would build there. Checked without building: the right button cancels.)
await key('Enter');
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost a third time");
g = await ghostNow();
expectEq('Enter: the start tile', g.on, START);
await page.mouse.down({ button: 'right' });
await page.mouse.up({ button: 'right' });
await frames(3);
expectEq('a right click drops it, as ever', (await holding()).ghost, null);
// A row clicked with the mouse starts as before: on the start tile while the pointer is on the list, then the pointer's.
before = sent;
{
  const rows = (await holding()).build.rows;
  const at = await textAt(rows.find((r) => r.pieceId === 'seed-jars').name);
  await page.mouse.move(at.x, at.y);
  await frames(3);
  await page.mouse.down();
  await page.mouse.up();
  await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost, by a click on its row");
  await frames(3);
  g = await ghostNow();
  expectEq('a clicked row: the ghost on the start tile while the pointer is on the list (unchanged)', g.on, START);
  await moveMouse(await tileToPage(12, 10));
  g = await ghostNow();
  expectEq('and under the pointer on the world (unchanged)', g.on, '12,10');
  await key('Escape');
}
expectEq('nothing was sent in part 2', sent - before, 0);

// ---------------------------------------------------------------------------------------------------------------
// 3. The pad.
console.log('3. the pad, no ghost up: Cross presses only the focus');
const PAD = { cross: 0, circle: 1, up: 12, down: 13, left: 14, right: 15 };
expectEq('the browser has no pad of its own', await page.evaluate(() => navigator.getGamepads().filter((x) => x !== null).length), 0);
await page.evaluate(() => {
  window.__pad571 = {
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
  };
  window.__getGamepads571 = navigator.getGamepads;
  navigator.getGamepads = () => [window.__pad571];
});
const padPress = async (button) => {
  await page.evaluate((b) => {
    window.__pad571.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad571.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};
/** Whether a tile is one of a standing piece's (the channel upright: one column, four rows). */
const A_TILES = [0, 1, 2, 3].map((n) => `${sc - 1},${sr - 1 + n}`);
await padPress(PAD.down);
expectEq('the D-pad makes the pad the device', (await ghostNow()).device, 'gamepad');
// The cursor onto piece A: MOVE on A leaves it on the piece (as #566 found), Circle drops the ghost.
await focusRow('clay-channel', () => padPress(PAD.up));
await padPress(PAD.cross);
await until((x) => x.build.selected === 'clay-channel', 'A selected by Cross on its row');
expectEq('the focus is on MOVE', await focusNow(), JSON.stringify({ button: 'move' }));
await padPress(PAD.cross);
await until((x) => x.ghost?.moving === true, "A's MOVE ghost by Cross");
await padPress(PAD.circle);
let pad = await padNow();
expectEq('Circle drops the ghost and the selection; the cursor is on piece A', `${pad.ghost};${pad.selected};${A_TILES.includes(pad.cursor)}`, 'null;null;true');
const onA = pad.cursor;
// The focus on the jars' unbuilt row, the cursor on A: Cross picks the jars and does not select A.
await focusRow('seed-jars', () => padPress(PAD.down));
// Left and Right with no ghost up: nothing changes.
const focusBefore = await focusNow();
before = sent;
for (const b of [PAD.left, PAD.left, PAD.right, PAD.right, PAD.right]) await padPress(b);
pad = await padNow();
expectEq('Left twice and Right three times with no ghost: the cursor, the selection, no ghost, the focus as they were', `${pad.cursor};${pad.selected};${pad.ghost};${await focusNow()}`, `${onA};null;null;${focusBefore}`);
await shot('04-pad-no-ghost-cursor-on-the-channel-focus-on-the-jars-row');
await padPress(PAD.cross);
await frames(3);
pad = await padNow();
h = await holding();
expectEq("Cross with the cursor on A and the focus on the jars' row: the jars' ghost, A not selected", `${pad.ghost};${pad.selected};${h.build.selected}`, 'seed-jars;null;null');
g = await ghostNow();
expectEq("the pad's new ghost is on the cursor, as before (on A: red)", `${g.on};${g.fits}`, `${onA};false`);
await shot('05-pad-cross-picked-the-focused-rows-ghost-not-the-piece-under-the-cursor');
// With a ghost up nothing changed: the D-pad steps it, Cross builds. To 11,12.
const [ac, ar] = onA.split(',').map(Number);
for (let n = ac; n < 11; n++) await padPress(PAD.right);
for (let n = ar; n < 12; n++) await padPress(PAD.down);
g = await ghostNow();
expectEq('the D-pad steps the ghost to 11,12, green', `${g.on};${g.fits}`, '11,12;true');
await padPress(PAD.cross);
h = await until((x) => standing(x, 'seed-jars') !== null && x.ghost === null, 'the jars built by Cross');
expectEq('Cross built piece B there, one request', `${standing(h, 'seed-jars')};${sent - before}`, '11,12,0;1');
await sleep(900);
// The cursor back onto A (MOVE on A, Circle), then B selected from its row: Cross starts MOVE on B.
await focusRow('clay-channel', () => padPress(PAD.up));
await padPress(PAD.cross);
await until((x) => x.build.selected === 'clay-channel', 'A selected again');
await padPress(PAD.cross);
await until((x) => x.ghost?.moving === true, "A's MOVE ghost again");
await padPress(PAD.circle);
pad = await padNow();
expectEq('the cursor is on A again, nothing selected, no ghost', `${A_TILES.includes(pad.cursor)};${pad.selected};${pad.ghost}`, 'true;null;null');
await focusRow('seed-jars', () => padPress(PAD.down));
await padPress(PAD.cross);
await until((x) => x.build.selected === 'seed-jars', 'B selected by Cross on its row (the cursor on A)');
expectEq('the focus is on MOVE', await focusNow(), JSON.stringify({ button: 'move' }));
await shot('06-pad-jars-selected-from-their-row-the-cursor-on-the-channel');
await padPress(PAD.cross);
await until((x) => x.ghost?.moving === true, 'a MOVE ghost by Cross');
await frames(3);
pad = await padNow();
g = await ghostNow();
expectEq("Cross starts MOVE on B, not a selection of A: B's ghost, on B", `${pad.ghost};${pad.selected};${g.at}`, 'seed-jars;seed-jars;11,12,0');
await shot('07-pad-cross-started-move-on-the-jars');
// Cross a third time confirms where it stands: allowed, and nothing moves.
await padPress(PAD.cross);
h = await until((x) => x.ghost === null, 'the move confirmed where the piece stands');
expectEq('the jars stand where they stood', standing(h, 'seed-jars'), '11,12,0');
// TAKE DOWN is reached only by moving the focus to it: Cross on the row puts the focus on MOVE, never on TAKE DOWN.
await focusRow('seed-jars', () => padPress(PAD.down));
await padPress(PAD.cross);
await until((x) => x.build.selected === 'seed-jars', 'B selected once more');
expectEq('the focus is on MOVE, not TAKE DOWN', await focusNow(), JSON.stringify({ button: 'move' }));
await padPress(PAD.circle);
await padPress(PAD.circle);
await until((x) => x.build === null, 'Circle leaves build mode');
h = await holding();
expectEq('both pieces stand', `${standing(h, 'clay-channel')};${standing(h, 'seed-jars')}`, `${sc - 1},${sr - 1},0;11,12,0`);
await page.evaluate(() => {
  navigator.getGamepads = window.__getGamepads571;
});

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
