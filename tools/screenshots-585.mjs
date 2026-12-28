#!/usr/bin/env node
/**
 * #585: three browser checks of build mode's ghost that the unit tests cannot make, because the behaviour is the
 * scene's (apps/client/src/scenes/HoldingScene.ts), not a pure function's. Each asserts the tile the page asked of
 * the server (the request's body), or the tile the scene has the ghost on. Played at 960 x 540 on a new account and
 * Kindled (Ash) with the island named, Kesh's first word, the north-west plot a sown field and the materials for two
 * pieces in the store, as tools/screenshots-566.mjs.
 *
 * 1. A ghost the pointer left outside the plot comes in on the first key press (#566; `stepCursor`): the channel's
 *    ghost follows the mouse to ground left of the plot, and W brings it to the plot's left edge, one row up; the
 *    mouse then takes it out to the same ground again, and A (a step away from the plot) still brings it in, to the
 *    edge on its own row.
 * 2. A confirm builds where the ghost stands as it is handled, not where the last frame drew it (#569;
 *    `confirmGhost` asks `ghostTile()`):
 *    a. a step key and Enter between two frames: both keydowns are dispatched in one `page.evaluate`, so no frame
 *       runs between them, and the build asks for the tile the key stepped to;
 *    b. a mouse's move and click between two frames, dispatched the same way: the build asks for the tile the mouse
 *       moved to.
 * 3. A press without a move ends a key's hold (#566; the scene's `pointerdown` handler): MOVE's ghost stepped by a
 *    key while the pointer rests on another tile of the plot, then a click with the mouse not moved: the move asks
 *    for the pointer's tile, not the key's.
 *
 * Each check fails when its fix is undone (tried on 2026-12-28, one at a time: `confirmGhost` reading the ghost's own
 * tile fails 2a and 2b, the `pointerdown` handler not dropping `keyTile` fails 3, `stepGhostByKey` not clamping
 * fails 1). The script fails on the first state that is not as described (`SOFT=1` goes on past a failed check).
 * Shots are whole-page.
 *
 * What runs this (#589): nothing automatic. It is in no gate: `pnpm check` starts no browser, and the e2e smoke
 * (tools/e2e-smoke.mjs) does not play it. It is run by hand, against the dev stack, by whoever changes the ghost's,
 * the confirm's or the pointer's code in HoldingScene.ts or ui/buildMode.ts, before the change is handed back, and
 * its result goes in the hand-back (docs/design/holding.md §12, "What runs these browser checks").
 *
 * What moving check 2a (the one-frame confirm) into the smoke would cost, as worked out for #589 and not built:
 *
 * - in the page it is cheap: five setup POSTs (`SOWN_FIELD` less the Kindled the smoke has), the field's panel,
 *   build mode, a ghost, the two keydowns in one `page.evaluate` and one request read; some 80 lines and 2 to 4 s on the smoke's ~40 s. Played after the
 *   last hash is read and before the session's end, it moves none of the four replay hashes (the Take run's hash
 *   follows the pack, so it must not come before that run);
 * - what is not cheap is the channel's cost, 300 Twisted log and 150 Black stone in the store. Here they come from
 *   the `inv:grant` CLI, a second process on the same Postgres. The smoke's server is on PGlite in memory, which no
 *   second process can open. The ways round it each change more than the smoke: the smoke on Postgres (its CI job
 *   has none; the workflow is a protected path), a grant route or switch in the server for tests (a way to make
 *   items that is not play: an authority risk for one check), or the smoke stopping its server, granting on a
 *   `PGLITE_DIR` and starting it again (some 5 to 10 s more and a restart in a test that today proves one start).
 *   Earning 450 materials by working the stations is not a smoke's length.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-585.mjs [outDir] [baseUrl]
 *   ACCOUNT=<username> node tools/screenshots-585.mjs   # on an account an earlier run of this, -554, -555, -566 or -571 made (tools/lib/account.mjs)
 *
 * Without an `outDir` the shots go to `test-results/screenshots-585` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { accountFor, openAccount, SOWN_FIELD } from './lib/account.mjs';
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
/** The build, move, take-down and stop requests the page has sent, each with its route and its body: the tile asked of the server. */
const requests = [];
page.on('request', (req) => {
  const path = new URL(req.url()).pathname;
  if (/\/api\/(plots\/(build|move|take-down)|holding\/stop)$/.test(path)) requests.push({ path, body: req.postDataJSON() });
});
/** What was sent since `from` (a length of `requests`), as `route piece col,row,turn` lines. */
const sentSince = (from) => requests.slice(from).map((r) => `${r.path.replace('/api/plots/', '')} ${r.body.pieceId} ${r.body.col},${r.body.row},${r.body.rotation}`).join('; ');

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
// A new account, or with `ACCOUNT=<username>` the one an earlier run made (tools/lib/account.mjs: the dev server takes
// ten new accounts an hour): that one logs in, has what stands in the field taken down, and is granted nothing more.
const account = accountFor('keys');
const username = account.username;
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${out.trim()}`);
};

await page.goto(BASE);
await waitScene('account');
if (await openAccount(page, account, SOWN_FIELD)) {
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
/** The focused button's label on the station's panel. */
const panelFocus = () =>
  page.evaluate(() => {
    const p = window.__iot.holdingScene().panel;
    return p?.buttons[p.focus]?.button.container.list.find((o) => typeof o.text === 'string')?.text ?? null;
  });
const R = plot1.rect;
const EDGE = { left: R.col, right: R.col + R.cols - 1, top: R.row, bottom: R.row + R.rows - 1 };

const inPlot = (on) => {
  const [c, r] = on.split(',').map(Number);
  return c >= EDGE.left && c <= EDGE.right && r >= EDGE.top && r <= EDGE.bottom;
};
/** The list's focus to a row with no ghost up, by the arrows (down, then up: the list may not wrap). */
const toRow = async (pieceId) => {
  const want = JSON.stringify({ row: await rowOf(pieceId) });
  for (const code of ['ArrowDown', 'ArrowUp']) for (let n = 0; n < 12 && (await focusNow()) !== want; n++) await key(code);
  expectEq(`the focus is on the ${pieceId} row`, await focusNow(), want);
};
/** A ghost's top-left for the tile it is centred on, from where it stands now (the offset is the piece's and the turn's). */
const atFor = (g, col, row) => {
  const [oc, or] = g.on.split(',').map(Number);
  const [ac, ar, turn] = g.at.split(',').map(Number);
  return `${col + ac - oc},${row + ar - or},${turn}`;
};

await useAt(plotUse, 'the field');
await until((x) => x.panel === plot1.id, "the field's panel");
for (let n = 0; n < 8 && (await panelFocus()) !== 'BUILD HERE'; n++) await key('Tab');
expectEq("Tab brings the panel's focus to BUILD HERE", await panelFocus(), 'BUILD HERE');
await key('Enter');
await until((x) => x.build !== null, 'build mode open by Enter');
await frames(20);

// ---------------------------------------------------------------------------------------------------------------
// 1. A ghost outside the plot comes in on the first key press.
console.log('1. a ghost the pointer left outside the plot comes in on the first key press');
// A reused account's take-downs (tools/lib/account.mjs) are among the requests already.
const atStart = requests.length;
await toRow('clay-channel');
await key('Enter');
await until((x) => x.ghost?.pieceId === 'clay-channel', "the channel's ghost, by Enter on its row");
await frames(3);
let g = await ghostNow();
expectEq("the new ghost is on the plot's start tile (#571)", g.on, `${EDGE.left + 1},${EDGE.top + 1}`);
// Ground two tiles left of the plot, two rows down from its top: the mouse takes the ghost there.
const OUT_TILE = { col: EDGE.left - 2, row: EDGE.top + 2 };
await moveMouse(await tileToPage(OUT_TILE.col, OUT_TILE.row));
g = await ghostNow();
expectEq('the mouse moves to ground left of the plot: the ghost is under the pointer', g.on, `${OUT_TILE.col},${OUT_TILE.row}`);
expectEq('that tile is outside the plot', inPlot(g.on), false);
await shot('01-the-ghost-under-the-pointer-outside-the-plot');
await key('KeyW');
g = await ghostNow();
expectEq("W: the ghost comes in, to the plot's left edge, one row up", g.on, `${EDGE.left},${OUT_TILE.row - 1}`);
await frames(20);
expectEq('and stays there over the resting pointer', (await ghostNow()).on, `${EDGE.left},${OUT_TILE.row - 1}`);
await shot('02-the-first-key-press-brought-it-in');
// The same from a step that does not point at the plot: the mouse takes it out again, A (away from the plot) still brings it in.
const out = await tileToPage(OUT_TILE.col, OUT_TILE.row);
await page.mouse.move(out.x + 3, out.y + 2);
await frames(3);
expectEq('the mouse moves 3 px: the ghost is outside again', (await ghostNow()).on, `${OUT_TILE.col},${OUT_TILE.row}`);
await key('KeyA');
g = await ghostNow();
expectEq("A, away from the plot: the ghost still comes in, to the plot's left edge on its row", g.on, `${EDGE.left},${OUT_TILE.row}`);
expectEq('nothing was sent', sentSince(atStart), '');

// ---------------------------------------------------------------------------------------------------------------
// 2a. A step key and Enter between two frames.
console.log('2a. a step key and Enter between two frames: the build asks for the tile the key stepped to');
// To the east side, clear of the signpost in the plot's middle: three steps right along the row.
for (let n = 0; n < 3; n++) await key('KeyD');
g = await ghostNow();
const from = g.on;
expectEq('the ghost stepped along its row', g.on, `${EDGE.left + 3},${OUT_TILE.row}`);
const [fc, fr] = from.split(',').map(Number);
const stepped = atFor(g, fc + 1, fr);
let before = requests.length;
// Both keydowns in one task: the scene handles each as it is dispatched (game/keyQueue.ts), so no frame runs and the
// ghost is not redrawn between the step and the confirm.
const framesBetween = await page.evaluate(() => {
  const scene = window.__iot.holdingScene();
  const frame0 = scene.game.loop.frame;
  const press = (key, code, keyCode) => {
    for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true }));
  };
  press('d', 'KeyD', 68);
  press('Enter', 'Enter', 13);
  return scene.game.loop.frame - frame0;
});
expectEq('no frame ran between the two keys', framesBetween, 0);
let h = await until((x) => standing(x, 'clay-channel') !== null && x.ghost === null, 'the channel built by D and Enter');
expectEq(`one build, on the tile D stepped to (from ${from}, one to the right)`, sentSince(before), `build clay-channel ${stepped}`);
expectEq('and it stands there', standing(h, 'clay-channel'), stepped);
await sleep(900);
await shot('03-built-on-the-tile-the-key-stepped-to');

// ---------------------------------------------------------------------------------------------------------------
// 2b. A mouse's move and click between two frames.
console.log("2b. a mouse's move and click between two frames: the build asks for the tile the mouse moved to");
await toRow('seed-jars');
await key('Enter');
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost");
const T1 = { col: EDGE.left, row: EDGE.bottom };
// One in from the corner: the corner tile itself is outside the plot's ring.
const T2 = { col: EDGE.right - 1, row: EDGE.bottom };
await moveMouse(await tileToPage(T1.col, T1.row));
g = await ghostNow();
expectEq('the jars under the pointer, green', `${g.on};${g.fits}`, `${T1.col},${T1.row};true`);
const jarsAt = (col, row) => atFor(g, col, row);
before = requests.length;
const to = await tileToPage(T2.col, T2.row);
const mouse = await page.evaluate(({ x, y }) => {
  const scene = window.__iot.holdingScene();
  const canvas = scene.game.canvas;
  const frame0 = scene.game.loop.frame;
  const fire = (type, buttons) => canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons, bubbles: true, cancelable: true, view: window }));
  fire('mousemove', 0);
  fire('mousedown', 1);
  fire('mouseup', 0);
  return { frames: scene.game.loop.frame - frame0 };
}, to);
expectEq('no frame ran between the move and the click', mouse.frames, 0);
h = await until((x) => standing(x, 'seed-jars') !== null && x.ghost === null, 'the jars built by the click');
expectEq('one build, on the tile the mouse moved to, not the one the ghost was drawn on', sentSince(before), `build seed-jars ${jarsAt(T2.col, T2.row)}`);
expectEq('and they stand there', standing(h, 'seed-jars'), jarsAt(T2.col, T2.row));
await sleep(900);

// ---------------------------------------------------------------------------------------------------------------
// 3. A press without a move ends a key's hold.
console.log("3. a press without a move ends a key's hold: the click moves the piece under the pointer");
// The real mouse comes to rest on a free tile of the plot (the dispatched events above did not move it).
const REST = { col: EDGE.left, row: EDGE.bottom };
await moveMouse(await tileToPage(REST.col, REST.row));
await toRow('seed-jars');
await key('Enter');
await until((x) => x.build.selected === 'seed-jars', 'the standing jars selected by Enter on their row');
expectEq('the focus is on MOVE', await focusNow(), JSON.stringify({ button: 'move' }));
await key('Enter');
await until((x) => x.ghost?.moving === true, "MOVE's ghost");
await frames(10);
g = await ghostNow();
expectEq('MOVE by Enter: the ghost is on the piece, not under the resting pointer', g.at, jarsAt(T2.col, T2.row));
await key('KeyW');
await frames(10);
g = await ghostNow();
expectEq("W: one tile up from the piece, held over the resting pointer", g.on, `${T2.col},${T2.row - 1}`);
expectEq('the key holds the ghost (the scene has a key tile)', await page.evaluate(() => window.__iot.holdingScene().keyTile !== null), true);
await shot('04-move-stepped-by-a-key-the-pointer-resting-elsewhere');
before = requests.length;
await page.mouse.down();
await page.mouse.up();
h = await until((x) => standing(x, 'seed-jars') === jarsAt(REST.col, REST.row) && x.ghost === null, 'the jars moved by the click', 30).catch(async () => holding());
expectEq("one move, to the pointer's tile, not the key's", sentSince(before), `move seed-jars ${jarsAt(REST.col, REST.row)}`);
expectEq('and they stand there', standing(h, 'seed-jars'), jarsAt(REST.col, REST.row));
await sleep(900);
await shot('05-the-click-moved-it-under-the-pointer');

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
