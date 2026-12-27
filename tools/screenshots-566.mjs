#!/usr/bin/env node
/**
 * #566 end to end (docs/screenshots/566): build mode's ghost aimed with keys (GAME DESIGN's ruling on #565,
 * docs/design-book/game-design.md, Controls, "Aiming the ghost with keys"; docs/design/holding.md "Build mode"),
 * and MOVE's ghost starting on the piece, played in a browser at 960 x 540. A new account and Kindled (Ash) with the
 * island named, Kesh's first word, the north-west plot a sown field and the materials for two pieces in the store.
 *
 * 1. Keys only, the mouse never touched (the script checks the game has seen no pointer move and no press): walk to
 *    the field, E, Tab to BUILD HERE, Enter; Enter on the clay channel's row (its ghost is on the plot's start tile
 *    since #571; when the shots in docs/screenshots/566 were made it was where the pointer was left, outside the
 *    plot, and the first press brought it in); W A S D and the four arrows each step
 *    the ghost one tile while the list's focus stays put and no card shows; a held key's repeats step nothing; at the
 *    plot's edge a further press stays; R turns it; Enter builds it, turned, where the keys put it.
 * 2. MOVE by keys: Enter on the standing channel's row, Enter on MOVE: the ghost stands exactly on the piece (the
 *    bug #566 found put it a tile off); the keys step it and Enter moves the piece.
 * 3. The mouse takes the ghost back: the jars' ghost stepped by keys stays on its tile while the pointer rests; the
 *    mouse moves and the ghost is under the pointer; a key steps it off the pointer and it stays, on the world and
 *    with a click on the list's header (which builds nothing); then a click with the mouse not moved builds under
 *    the pointer, not on the key's tile.
 * 4. MOVE by keys with the pointer resting on the world: the ghost starts on the piece, not under the pointer, and
 *    goes to the pointer when the mouse moves.
 * 5. The pad (a fake standard-mapping pad on `navigator.getGamepads`, as tools/screenshots-554.mjs): Cross on the
 *    standing channel's row and on MOVE: the ghost on the piece; the D-pad steps it a tile a press and stays at the
 *    plot's edge, the focus put; then an arrow key carries on from the pad's tile.
 *
 * Every state is checked through the scenes; it fails on the first that is not as described (`SOFT=1` goes on past
 * a failed check). Shots are whole-page.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-566.mjs [outDir] [baseUrl]
 *   ACCOUNT=<username> node tools/screenshots-566.mjs   # on an account an earlier run made
 *
 * Without an `outDir` the shots go to `test-results/screenshots-566` (git-ignored; tools/lib/shots-dir.mjs).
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
const username = REUSE || `keys${Date.now() % 100000}`;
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




const expectTrue = (what, ok, detail = '') => expectEq(detail ? `${what} (${detail})` : what, ok, true);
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

// ---------------------------------------------------------------------------------------------------------------
// 1. Keys only.
console.log('1. keys only, the mouse never touched');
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
let h = await holding();
expectEq('no ghost yet: W A S D do nothing', h.ghost, null);
const bareFocus = await focusNow();
for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) await key(code);
expectEq('W A S D with no ghost: no ghost, the focus where it was', `${(await holding()).ghost},${await focusNow()}`, `null,${bareFocus}`);
await key('Enter');
await until((x) => x.ghost?.pieceId === 'clay-channel', "the channel's ghost, by Enter on its row");
await frames(3);
g = await ghostNow();
// The mouse was never moved: the game's pointer is where it began, the page's corner, which at this size is ground
// outside the plot. Since #571 (GAME DESIGN's ruling on #568) the ghost does not start under it but on the plot's
// start tile (tools/screenshots-571.mjs); the first press here steps it to the plot's corner tile.
console.log(`  the new ghost is on tile ${g.on}`);
expectEq("the ghost starts on the plot's start tile, inside the plot (#571)", g.on, `${EDGE.left + 1},${EDGE.top + 1}`);
await shot('00-keys-only-the-new-ghost-on-the-start-tile');
await key('KeyA');
await key('KeyW');
g = await ghostNow();
const start = `${EDGE.left},${EDGE.top}`;
expectEq("A and W step it to the plot's corner tile", g.on, start);
const focusWithGhost = await focusNow();
// Each of the eight keys: one tile, the focus put, no card.
const STEPS = [
  ['ArrowDown', 0, 1],
  ['ArrowRight', 1, 0],
  ['KeyS', 0, 1],
  ['KeyD', 1, 0],
  ['ArrowUp', 0, -1],
  ['KeyW', 0, -1],
  ['ArrowLeft', -1, 0],
  ['KeyA', -1, 0],
];
let [col, row] = start.split(',').map(Number);
for (const [code, dc, dr] of STEPS) {
  await key(code);
  col += dc;
  row += dr;
  g = await ghostNow();
  expectEq(`${code} steps the ghost one tile`, g.on, `${col},${row}`);
  expectEq(`${code}: the list's focus stays put`, await focusNow(), focusWithGhost);
}
h = await holding();
expectEq('with the ghost up no card shows (#555)', h.build.tip, null);
expectEq('the turn hint (R) is up', h.build.turnHint !== null, true);
// Two down, one right, for the picture: the ghost away from where it started.
await key('KeyS');
await key('ArrowDown');
await key('KeyD');
g = await ghostNow();
expectEq('three more steps', g.on, `${col + 1},${row + 2}`);
[col, row] = g.on.split(',').map(Number);
await shot('01-keys-only-the-ghost-stepped-by-wasd-and-arrows');
// A held key: the first event steps, its repeats do not.
await page.keyboard.down('ArrowLeft');
for (let n = 0; n < 5; n++) await page.keyboard.down('ArrowLeft');
await frames(3);
g = await ghostNow();
expectEq('a held Left arrow (five repeats) steps one tile, not six', g.on, `${col - 1},${row}`);
await page.keyboard.up('ArrowLeft');
await page.keyboard.down('KeyD');
for (let n = 0; n < 5; n++) await page.keyboard.down('KeyD');
await page.keyboard.up('KeyD');
await frames(3);
g = await ghostNow();
expectEq('a held D (five repeats) steps one tile back', g.on, `${col},${row}`);
// The clamp: to the plot's right edge and one press more; then the bottom edge.
for (let n = col; n < EDGE.right; n++) await key('ArrowRight');
g = await ghostNow();
expectEq("the ghost is on the plot's right edge", g.on, `${EDGE.right},${row}`);
await key('ArrowRight');
await key('KeyD');
g = await ghostNow();
expectEq('two more presses to the right: it stays on the edge', g.on, `${EDGE.right},${row}`);
for (let n = row; n < EDGE.bottom; n++) await key('KeyS');
await key('KeyS');
await key('ArrowDown');
g = await ghostNow();
expectEq('and at the bottom edge: the corner tile', g.on, `${EDGE.right},${EDGE.bottom}`);
expectEq("the 1 x 4 channel hangs out of the plot there: red, the keys' tile inside", g.fits, false);
await shot('02-clamped-at-the-plots-corner-ghost-red');
for (let n = 0; n < R.cols + 2; n++) await key('KeyA');
for (let n = 0; n < R.rows + 2; n++) await key('KeyW');
g = await ghostNow();
expectEq('and the other corner, by A and W', g.on, `${EDGE.left},${EDGE.top}`);
// R turns it; to (8, 12): the turned channel lies along the bottom row, cols 7 to 10.
await key('KeyR');
g = await ghostNow();
expectEq('R turns the ghost on its tile', `${g.on};${g.at.split(',')[2]}`, `${EDGE.left},${EDGE.top};90`);
await key('KeyD');
for (let n = EDGE.top; n < EDGE.bottom; n++) await key('ArrowDown');
g = await ghostNow();
expectEq('the turned ghost stepped to its place, green', `${g.on};${g.at};${g.fits}`, `8,12;7,12,90;true`);
expectEq("the list's focus has not moved through all of it", await focusNow(), focusWithGhost);
await shot('03-keys-only-turned-and-in-place');
let before = sent;
await key('Enter');
h = await until((x) => standing(x, 'clay-channel') !== null && x.ghost === null, 'the channel built by Enter');
expectEq('Enter built it where the keys put it, turned', standing(h, 'clay-channel'), '7,12,90');
expectEq('one request', sent - before, 1);
g = await ghostNow();
expectEq('the game saw no pointer move and no press in all of that', `${g.pointer};${g.presses}`, `${untouched};0`);
expectEq('the keys are the device', g.device, 'keyboard');
await sleep(900);
await shot('04-keys-only-the-channel-built');

// ---------------------------------------------------------------------------------------------------------------
// 2. MOVE by keys.
console.log('2. MOVE by keys: the ghost starts on the piece');
await focusRow('clay-channel', () => key('ArrowUp'));
await key('Enter');
await until((x) => x.build.selected === 'clay-channel', 'the standing channel selected by Enter on its row');
expectEq('the focus is on MOVE', await focusNow(), JSON.stringify({ button: 'move' }));
await key('Enter');
await until((x) => x.ghost?.moving === true, "MOVE's ghost");
await frames(3);
g = await ghostNow();
expectEq("MOVE's ghost stands exactly on the piece (top-left 7,12, turned)", g.at, '7,12,90');
expectEq('centred on the tile the footprint is centred on', g.on, '8,12');
await shot('05-move-by-keys-the-ghost-on-the-piece');
await key('KeyW');
await key('ArrowRight');
g = await ghostNow();
expectEq('W and Right step it from there', `${g.on};${g.at};${g.fits}`, '9,11;8,11,90;true');
await key('KeyR');
await key('KeyR');
await key('KeyR');
await key('ArrowRight');
await key('ArrowRight');
await key('ArrowUp');
await key('ArrowUp');
g = await ghostNow();
expectEq('turned back upright by R and stepped to the east side, green', `${g.on};${g.at};${g.fits}`, '11,9;11,8,0;true');
await shot('06-move-by-keys-stepped-and-turned');
before = sent;
await key('Enter');
await until((x) => standing(x, 'clay-channel') === '11,8,0' && x.ghost === null, 'the channel moved by Enter');
expectEq('one request moved it', sent - before, 1);
g = await ghostNow();
expectEq('still no pointer move and no press', `${g.pointer};${g.presses}`, `${untouched};0`);

// ---------------------------------------------------------------------------------------------------------------
// 3. The mouse takes the ghost back.
console.log('3. the last one used aims: the mouse takes the ghost back');
await focusRow('seed-jars', () => key('ArrowDown'));
await key('Enter');
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost");
await key('KeyS');
await key('KeyS');
g = await ghostNow();
expectEq('the jars stepped by keys (from the start tile 8,8, #571, then down)', g.on, '8,10');
// The mouse comes onto the world, three tiles away.
await moveMouse(await tileToPage(7, 12));
g = await ghostNow();
expectEq('the mouse moves: the ghost is under the pointer', g.on, '7,12');
await shot('07-the-mouse-moved-the-ghost-under-the-pointer');
// A key steps it off the pointer, and it stays there while the pointer rests.
await key('KeyW');
await key('KeyW');
await frames(30);
g = await ghostNow();
expectEq('two W presses: two tiles above the resting pointer, and it stays', `${g.on};${g.fits}`, '7,10;true');
await shot('08-a-key-step-holds-over-the-resting-pointer');
// The mouse moves a few px on the same tile: the pointer's again.
const rest = await tileToPage(7, 12);
await page.mouse.move(rest.x + 3, rest.y + 2);
await frames(3);
g = await ghostNow();
expectEq('the mouse moves 3 px: the ghost is back under the pointer', g.on, '7,12');
// A key step, then a click on the list's header: the hold ends, the pointer is on the list, the ghost stays put, nothing is built.
await key('KeyW');
g = await ghostNow();
expectEq('W again', g.on, '7,11');
before = sent;
const header = await textAt((await holding()).build.title);
await page.mouse.move(header.x, header.y);
await frames(3);
g = await ghostNow();
expectEq("the mouse goes to the list's header: the ghost stays on the key's tile", g.on, '7,11');
await page.mouse.down();
await page.mouse.up();
await frames(4);
g = await ghostNow();
expectEq('a click on the header: the ghost is still there and nothing was sent', `${g.on};${sent - before}`, '7,11;0');
// Back on the world; a key steps it away; then a click with the mouse not moved builds under the pointer.
await moveMouse(await tileToPage(11, 12));
await key('KeyW');
await key('KeyA');
await frames(10);
g = await ghostNow();
expectEq("stepped off the pointer's tile (11,12) by W and A", g.on, '10,11');
before = sent;
await page.mouse.down();
await page.mouse.up();
h = await until((x) => standing(x, 'seed-jars') !== null && x.ghost === null, 'the jars built by the click');
expectEq("the click built under the pointer (11,12), not on the key's tile", standing(h, 'seed-jars'), '11,12,0');
expectEq('one request', sent - before, 1);
await sleep(900);
await shot('09-a-click-builds-under-the-pointer-not-on-the-keys-tile');

// ---------------------------------------------------------------------------------------------------------------
// 4. MOVE by keys with the pointer resting on the world.
console.log('4. MOVE by keys, the pointer resting on the world');
await moveMouse(await tileToPage(8, 8));
await focusRow('clay-channel', () => key('ArrowUp'));
await key('Enter');
await until((x) => x.build.selected === 'clay-channel', 'the channel selected by keys');
await key('Enter');
await until((x) => x.ghost?.moving === true, "MOVE's ghost");
await frames(10);
g = await ghostNow();
expectEq("MOVE by Enter: the ghost is on the piece, not under the pointer resting at (8,8)", `${g.at};${g.on}`, '11,8,0;11,9');
await shot('10-move-by-keys-pointer-resting-on-the-world');
const p88 = await tileToPage(8, 8);
await page.mouse.move(p88.x + 2, p88.y);
await frames(3);
g = await ghostNow();
expectEq('the mouse moves: the ghost goes to the pointer', g.on, '8,8');
await key('Escape');
h = await holding();
expectEq('Esc drops the ghost, build mode stays', `${h.ghost},${h.build !== null}`, 'null,true');
// The arrows are the list's again.
const f0 = await focusNow();
await key('ArrowDown');
expectTrue('with no ghost the Down arrow moves the focus again', (await focusNow()) !== f0);

// ---------------------------------------------------------------------------------------------------------------
// 5. The pad.
console.log('5. the pad: MOVE starts on the piece, the D-pad steps as before');
const PAD = { cross: 0, circle: 1, up: 12, down: 13, left: 14, right: 15 };
expectEq('the browser has no pad of its own', await page.evaluate(() => navigator.getGamepads().filter((x) => x !== null).length), 0);
await page.evaluate(() => {
  window.__pad566 = {
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
  };
  window.__getGamepads566 = navigator.getGamepads;
  navigator.getGamepads = () => [window.__pad566];
});
const padPress = async (button) => {
  await page.evaluate((b) => {
    window.__pad566.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad566.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
};
await padPress(PAD.down);
await focusRow('clay-channel', () => padPress(PAD.up));
expectEq('the D-pad makes the pad the device', (await ghostNow()).device, 'gamepad');
await padPress(PAD.cross);
await until((x) => x.build.selected === 'clay-channel', 'the channel selected by Cross on its row');
await padPress(PAD.cross);
await until((x) => x.ghost?.moving === true, "MOVE's ghost by Cross");
await frames(3);
g = await ghostNow();
expectEq("the pad's MOVE: the ghost stands exactly on the piece", `${g.at};${g.on}`, '11,8,0;11,9');
await shot('11-pad-move-the-ghost-on-the-piece');
const padFocus = await focusNow();
await padPress(PAD.left);
g = await ghostNow();
expectEq('D-pad Left: one tile', g.on, '10,9');
await padPress(PAD.down);
g = await ghostNow();
expectEq('D-pad Down: one tile', g.on, '10,10');
await padPress(PAD.right);
await padPress(PAD.up);
g = await ghostNow();
expectEq('D-pad Right and Up: back', g.on, '11,9');
for (let n = 0; n < 4; n++) await padPress(PAD.right);
g = await ghostNow();
expectEq("the D-pad stays at the plot's right edge", g.on, `${EDGE.right},9`);
expectEq("the list's focus stays put under the D-pad with a ghost up", await focusNow(), padFocus);
await shot('12-pad-dpad-steps-clamped-at-the-edge');
// A key carries on from the pad's tile (the pointer has not moved since).
await key('ArrowLeft');
g = await ghostNow();
expectEq("an arrow key steps from the pad's tile", `${g.on};${g.device}`, `${EDGE.right - 1},9;keyboard`);
await padPress(PAD.left);
g = await ghostNow();
expectEq("and the D-pad carries on from the key's", `${g.on};${g.device}`, `${EDGE.right - 2},9;gamepad`);
before = sent;
await padPress(PAD.circle);
h = await holding();
expectEq('Circle drops the ghost', `${h.ghost},${h.build !== null}`, 'null,true');
await padPress(PAD.circle);
await until((x) => x.build === null, 'a second Circle leaves build mode');
expectEq('the pad sent nothing', sent - before, 0);
h = await holding();
expectEq('the channel stands where the keys moved it, the jars where the click built them', `${standing(h, 'clay-channel')};${standing(h, 'seed-jars')}`, '11,8,0;11,12,0');
await page.evaluate(() => {
  navigator.getGamepads = window.__getGamepads566;
});

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
