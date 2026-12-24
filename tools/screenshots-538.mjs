#!/usr/bin/env node
/**
 * #538 end to end (docs/screenshots/538): "a press on the HUD never reaches the ground" (GAME DESIGN #537), a
 * finger's tip on the ground it tapped and build mode's ghost under the HUD (ART #536, docs/design/readability.md §3),
 * played in a browser with the mouse and with touch. A new account and Kindled (Ash) with the island named, Kesh's
 * first word, the north-west plot a sown field, and the materials for two pieces granted. Then:
 *
 * 1. Build mode with the mouse, 1280 x 720. A row picked from the list: the ghost starts on the plot's start tile,
 *    not under the pointer on the list. With the ghost on a fitting tile, the mouse on the purse, the list's header
 *    and the gear: the ghost stays on that tile. A click on the purse and on the header: no request, the ghost not
 *    moved. A right click on the purse drops the ghost.
 * 2. Build mode in a 480 x 270 window, where the plot's east column lies under the side list. With a ghost up, a
 *    click on the list's padding over a tile where it would fit, and on the toast strip, sends no request and does
 *    not move the ghost. Enter with the mouse on the purse builds exactly on the tile the ghost kept. A click on the
 *    padding over that standing piece selects nothing. With touch: a row tapped, the ghost on the plot's start tile;
 *    TURN turns it in place; a tap on the ground places it ("Tap again to build"); taps on the purse, the header,
 *    the padding (twice) and the toast strip (twice) send nothing and leave the ghost, the first tap and the line;
 *    the second tap on the same tile confirms.
 * 3. Touch outside build mode, 1280 x 720. A tap on the purse and on the toast strip over walkable ground and over
 *    a plot starts no walk and opens nothing; a tap on the strip leaves a walk under way alone. A tap on the chip
 *    stops the action; with the chip gone a tap where it was walks.
 * 4. A finger's tip. A tap on a plot in the left half of the screen shows its tip; while the Kindled walks there and
 *    the camera scrolls, the tip keeps its line and its ground. The stick dragged and lifted over a plot leaves no
 *    tip. In the 480 x 270 window, the tip goes when the tapped ground scrolls out of view and is back with it.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`) and the requests the page sends; it
 * fails on the first that is not as described (`SOFT=1` goes on past a failed check, to see every point before a
 * fix). Shots are whole-page.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI). The toasts are posted through the dev server's own module (`/src/ui/toasts.ts`), so it is not for a built
 * client.
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-538.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-538` (git-ignored; tools/lib/shots-dir.mjs).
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
const outcropUse = centre(layout.stations.find((s) => s.id === 'stone-outcrop').parts[0].interact);
const plot1 = layout.plots[0];
const plotUse = centre(plot1.station.interact);
const TILE_WORLD_PX = 32;

/** The world tile (fractional col and row) under a page point, through the world camera. */
const tileUnder = (p) =>
  page.evaluate(
    ({ p, tile }) => {
      const s = window.__iot.holdingScene();
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      const w = s.cameras.main.getWorldPoint(((p.x - r.left) * c.width) / r.width, ((p.y - r.top) * c.height) / r.height);
      return { col: w.x / tile, row: w.y / tile };
    },
    { p, tile: TILE_WORLD_PX },
  );
/** The id of the plot under a page point, or null. */
async function plotUnder(p) {
  const t = await tileUnder(p);
  const q = layout.plots.find((q) => t.col >= q.rect.col && t.col < q.rect.col + q.rect.cols && t.row >= q.rect.row && t.row < q.rect.row + q.rect.rows);
  return q?.id ?? null;
}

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

/**
 * Walks the Kindled until the page point `p` lies over the middle of a plot (the camera follows the Kindled, so the
 * world slides under the HUD); fails if the camera's clamp keeps it from getting there.
 */
async function putPlotUnder(p, plotId) {
  const q = layout.plots.find((x) => x.id === plotId);
  const want = { col: q.rect.col + q.rect.cols / 2 + 1, row: q.rect.row + q.rect.rows / 2 + 1 };
  for (let i = 0; i < 3; i++) {
    const now = await tileUnder(p);
    const h = await holding();
    await walkTo(h.state.x + (want.col - now.col) * 16, h.state.y + (want.row - now.row) * 16);
    await frames(20);
    if ((await plotUnder(p)) === plotId) return;
  }
  throw new Error(`could not bring ${plotId} under the point (${JSON.stringify(await tileUnder(p))})`);
}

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
/** The whole tile under a page point. */
const tileAt = async (p) => {
  const t = await tileUnder(p);
  return `${Math.floor(t.col)},${Math.floor(t.row)}`;
};
const pieceDefs = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/pieces.json'), 'utf8')).pieces;
/** The ghost of a piece on a tile, as the snapshot gives it: its footprint (turned) centred on the tile, top-left first (`ghostAt`). */
const ghostFor = (pieceId, tile, rotation) => {
  const f = pieceDefs.find((p) => p.id === pieceId).footprint;
  const [cols, rows] = rotation % 180 === 0 ? [f.cols, f.rows] : [f.rows, f.cols];
  return `${tile.col - Math.floor((cols - 1) / 2)},${tile.row - Math.floor((rows - 1) / 2)},${rotation}`;
};
const startTile = { col: plot1.rect.col + 1, row: plot1.rect.row + 1 };
const ghostAtTile = (h) => (h.ghost ? `${h.ghost.col},${h.ghost.row},${h.ghost.rotation}` : null);
const tap = async (p) => {
  await page.touchscreen.tap(p.x, p.y);
  await frames(3);
};
/** A toast on the strip (LORE's Writ line, as the game posts it), through the dev server's module. */
const postToast = async (n = 1) => {
  await page.evaluate(async (n) => {
    // The module as the page loaded it (after a hot update Vite serves it under a `?t=` address: the same instance only by the same address).
    const loaded = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => new URL(u).pathname === '/src/ui/toasts.ts');
    const { toastStore } = await import(loaded[loaded.length - 1] ?? '/src/ui/toasts.ts');
    for (let i = 0; i < n; i++) toastStore.post('writ-low', 'Your Writ has about a day left.', { name: 'writ-low' });
  }, n);
  await until((x) => x.toasts.rect.w > 0, 'the toast strip drawn');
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

const username = `hud${Date.now() % 100000}`;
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

// 1. Build mode with the mouse.
console.log('build mode, the mouse:');
await openBuild();
await page.mouse.click((await textAt('Clay channel')).x, (await textAt('Clay channel')).y);
await until((x) => x.ghost?.pieceId === 'clay-channel', 'the ghost');
await frames(3);
let h = await holding();
expectEq("a row picked with the mouse on the list: the ghost on the plot's start tile", ghostAtTile(h), ghostFor('clay-channel', startTile, 0));
await shot('01-picked-on-the-list-ghost-on-the-start-tile');
// The east column, which lies under the side list in the small window of part 2.
const east = { col: plot1.rect.col + 5, row: plot1.rect.row + 2 };
await moveMouse(await tileToPage(east.col, east.row));
h = await until((x) => x.pieces.ghost?.fits === true, 'a green ghost on the east column');
const kept = ghostAtTile(h);
let at = await hud();
const gear = async () => {
  const g = (await holding()).touch.controls.find((c) => c.id === 'gear');
  return uiToPage(g.cx, g.cy);
};
const header = async () => textAt((await holding()).build.title);
for (const [name, p] of [['the purse', at.purse.centre], ["the list's header", await header()], ['the gear', await gear()]]) {
  await moveMouse(p);
  h = await holding();
  expectEq(`the mouse on ${name}: the ghost stays on its last tile`, ghostAtTile(h), kept);
  expectEq(`the mouse on ${name}: the ghost is drawn, still green`, h.pieces.ghost?.fits, true);
  if (name === 'the purse') await shot('02-mouse-on-the-purse-ghost-stays');
}
for (const [name, p] of [['the purse', at.purse.centre], ["the list's header", await header()]]) {
  await moveMouse(p);
  const before = sent;
  await page.mouse.click(p.x, p.y);
  await sleep(300);
  h = await holding();
  expectEq(`a click on ${name} sends no request`, sent - before, 0);
  expectEq(`a click on ${name} does not move the ghost`, ghostAtTile(h), kept);
}
// A right click still cancels over the HUD: the ghost drops, build mode stays.
await moveMouse(at.purse.centre);
await page.mouse.click(at.purse.centre.x, at.purse.centre.y, { button: 'right' });
await frames(3);
h = await holding();
expectEq('a right click on the purse drops the ghost', h.ghost, null);
expectEq('build mode stays open', h.build !== null, true);
await page.keyboard.press('Escape');
await until((x) => x.build === null, 'build mode closed');

// 2. The small window: the plot's east column under the side list.
console.log('build mode, 480 x 270:');
await resize(480, 270);
await openBuild();
/** A point on the list's left padding (no row's zone) over a tile of the plot's east column. */
const paddingOver = async (rowTile) => {
  const t = await tileToPage(east.col, rowTile);
  const list = (await hud()).list;
  const left = await uiToPage(list.rect.x + 2, 0);
  return { x: left.x, y: t.y };
};
/** The strip of an east-column tile that shows left of the list: the mouse there is on the world. */
const eastOnWorld = async (rowTile) => worldToPage((east.col + 0.15) * TILE_WORLD_PX, (rowTile + 0.5) * TILE_WORLD_PX);
let row = await textAt('Clay channel');
await page.mouse.click(row.x, row.y);
await until((x) => x.ghost?.pieceId === 'clay-channel', 'the ghost');
await moveMouse(await eastOnWorld(east.row));
h = await until((x) => x.pieces.ghost?.fits === true, 'a green ghost on the east column');
expectEq('the east column fits here too', ghostAtTile(h), kept);
const onFitting = await paddingOver(east.row);
expectEq("the list's padding lies over that fitting tile", await tileAt(onFitting), `${east.col},${east.row}`);
const west = { col: plot1.rect.col + 1, row: plot1.rect.row + 3 };
await moveMouse(await tileToPage(west.col, west.row));
h = await until((x) => x.pieces.ghost?.fits === true && ghostAtTile(x) !== kept, 'a green ghost on the west side');
const keptWest = ghostAtTile(h);
await postToast(3);
at = await hud();
console.log(`  the toast strip's centre is over tile ${await tileAt(at.toasts.centre)}`);
for (const [name, p] of [["the list's padding over a fitting tile", onFitting], ['the toast strip', at.toasts.centre]]) {
  await moveMouse(p);
  h = await holding();
  expectEq(`the mouse on ${name}: the ghost stays`, ghostAtTile(h), keptWest);
  const before = sent;
  await page.mouse.click(p.x, p.y);
  await sleep(300);
  h = await holding();
  expectEq(`a click on ${name} sends no request`, sent - before, 0);
  expectEq(`a click on ${name} does not move the ghost`, ghostAtTile(h), keptWest);
  await shot(name === 'the toast strip' ? '04-click-on-the-toast-strip-ghost-stays' : '03-click-on-the-padding-over-a-fitting-tile-ghost-stays');
}
// Enter with the mouse on the purse builds exactly where the ghost stayed.
await moveMouse(await eastOnWorld(east.row));
await until((x) => ghostAtTile(x) === kept && x.pieces.ghost?.fits === true, 'the green ghost on the east column again');
await moveMouse(at.purse.centre);
h = await holding();
expectEq('the ghost on its tile, the mouse on the purse', ghostAtTile(h), kept);
let before = sent;
await page.keyboard.press('Enter');
h = await until((x) => x.response?.plots[0].pieces.length === 1, 'the channel built', 40).catch(async (err) => {
  // Before the fix the ghost had followed the mouse off the plot and the server refused: build it by hand to go on.
  if (!SOFT) throw err;
  failed += 1;
  console.log('  NOT ok: Enter with the mouse on the purse built the channel on its kept tile');
  await moveMouse(await eastOnWorld(east.row));
  await page.keyboard.press('Enter');
  return until((x) => x.response?.plots[0].pieces.length === 1, 'the channel built with the mouse on the tile');
});
expectEq('Enter sent one request', sent - before, 1);
const built = h.response.plots[0].pieces[0];
expectEq('built exactly where the ghost stayed', `${built.col},${built.row},${built.rotation}`, kept);
await sleep(700);
await shot('05-enter-on-the-purse-built-where-the-ghost-stayed');
// The standing channel under the list's padding: a click there selects nothing.
const onPiece = await paddingOver(built.row + 1);
expectEq("the list's padding lies over the standing channel", await tileAt(onPiece), `${east.col},${built.row + 1}`);
await moveMouse(onPiece);
await page.mouse.click(onPiece.x, onPiece.y);
await frames(4);
h = await holding();
expectEq("a click on the list's padding over the standing piece selects nothing", h.build.selected, null);
await shot('06-click-on-the-padding-over-a-piece-selects-nothing');
const jarsRow = await textAt('Seed jars');
const free = { col: plot1.rect.col + 1, row: plot1.rect.row + 4 };
const onPadding = onFitting;

// Touch.
console.log('build mode, touch:');
await tap(jarsRow);
await until((x) => x.ghost?.pieceId === 'seed-jars' && x.touch.shown, "the jars' ghost, by a tap on its row");
await frames(4);
h = await holding();
expectEq("a row tapped: the ghost on the plot's start tile", ghostAtTile(h), ghostFor('seed-jars', startTile, 0));
expectEq('TURN is up', h.build.turn, true);
const turnAt = async () => {
  const q = await page.evaluate(() => {
    const b = window.__iot.holdingScene().build.turnButton;
    return { x: b.container.x + b.width / 2, y: b.container.y + b.height / 2 };
  });
  return uiToPage(q.x, q.y);
};
before = sent;
await tap(await turnAt());
await frames(4);
h = await holding();
expectEq('TURN before the first ground tap turns the ghost and does not move it', ghostAtTile(h), ghostFor('seed-jars', startTile, 90));
expectEq('TURN is no ground tap: no "Tap again to build"', h.build.result, '');
expectEq('TURN sends no request', sent - before, 0);
await shot('07-touch-turn-before-the-first-ground-tap');
await tap(await turnAt());
await tap(await turnAt());
await tap(await turnAt());
h = await holding();
expectEq('three more turns: round again, the tile the same', ghostAtTile(h), ghostFor('seed-jars', startTile, 0));
// The first tap on the ground.
const ground = await tileToPage(free.col, free.row);
await tap(ground);
h = await holding();
const jarsKept = ghostFor('seed-jars', free, 0);
expectEq('a tap on the ground places the ghost', ghostAtTile(h), jarsKept);
// The footer's line blinks in: look until it is up.
await until((x) => x.build.result === 'Tap again to build', 'the footer says "Tap again to build"', 30, 50);
console.log('  ok: and says so');
await postToast(3);
at = await hud();
before = sent;
for (const [name, p] of [['the purse', at.purse.centre], ["the list's header", await header()], ["the list's padding over the plot", onPadding], ["the list's padding again", onPadding], ['the toast strip', at.toasts.centre], ['the toast strip again', at.toasts.centre]]) {
  await tap(p);
  await sleep(150);
  h = await holding();
  expectEq(`a tap on ${name} sends no request`, sent - before, 0);
  expectEq(`a tap on ${name} does not move the ghost`, ghostAtTile(h), jarsKept);
}
await shot('08-touch-taps-on-the-hud-ghost-and-first-tap-stay');
// The earlier first tap still counts: one more tap on the same tile confirms.
await tap(ground);
const jarsBuilt = await until((x) => x.response?.plots[0].pieces.length === 2, 'the jars built by the second tap on the tile', 40).then(
  () => true,
  (err) => {
    // Before the fix the taps on the HUD had moved or confirmed the ghost: go on without the jars.
    if (!SOFT) throw err;
    return false;
  },
);
expectEq('the second tap on the tile built the jars', jarsBuilt, true);
expectEq('the second tap on the tile sent one request', sent - before, 1);
await sleep(700);
for (let i = 0; i < 3 && (await holding()).build !== null; i++) {
  await tap(await gear());
  await sleep(200);
}
await until((x) => x.build === null, 'build mode closed by the gear');

// 3. Touch outside build mode.
console.log('touch on the HUD, outside build mode:');
await resize(1280, 720);
at = await hud();
const quiet = (x) => !x.walking && x.panel === null && x.plotPanel === null && x.writPanel === null && x.rackPanel === null;
// Walkable ground under the purse (the north-east plot, not named: Use on it would open its panel).
await putPlotUnder(at.purse.centre, 'plot-2');
at = await hud();
expectEq('a plot lies under the purse', await plotUnder(at.purse.centre), 'plot-2');
let pos = (await holding()).state;
await tap(at.purse.centre);
await sleep(500);
h = await holding();
expectEq('a tap on the purse starts no walk and opens nothing', quiet(h), true);
expectEq('the Kindled has not moved', Math.hypot(h.state.x - pos.x, h.state.y - pos.y) < 1, true);
expectEq('a tap on the purse leaves no tip', h.plotTip, false);
await shot('09-tap-on-the-purse-no-walk');
// The toast strip over the south-west plot.
await postToast(2);
at = await hud();
await putPlotUnder(at.toasts.centre, 'plot-3');
await postToast(2);
at = await hud();
expectEq('a plot lies under the toast strip', await plotUnder(at.toasts.centre), 'plot-3');
pos = (await holding()).state;
await tap(at.toasts.centre);
await sleep(500);
h = await holding();
expectEq('a tap on the toast strip starts no walk and opens nothing', quiet(h), true);
expectEq('the Kindled has not moved', Math.hypot(h.state.x - pos.x, h.state.y - pos.y) < 1, true);
expectEq('a tap on the toast strip leaves no tip', h.plotTip, false);
await shot('10-tap-on-the-toast-strip-no-walk');
// A walk under way is left alone by a tap on the strip.
const far = await tileToPage(15, 5);
await tap(far);
await until((x) => x.walking, 'a walk across the island');
await postToast(1);
at = await hud();
await tap(at.toasts.centre);
await frames(6);
expectEq('a tap on the toast strip leaves the walk under way alone', (await holding()).walking, true);
h = await until((x) => !x.walking, 'the walk arrived', 200);
const goal = centre({ col: 15, row: 5 });
expectEq('and it ends where it was going', Math.hypot(h.state.x - goal.x, h.state.y - goal.y) < 24, true);
for (let i = 0; i < 80 && (await holding()).toasts.lines.length > 0; i++) await sleep(250);

// The chip: its tap stops the action; with the chip gone, a tap where it was is on the world.
await page.mouse.move(640, 300);
await useAt(outcropUse, 'the outcrop');
await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
await page.keyboard.press('Enter');
await until((x) => x.response?.activity?.stationId === 'stone-outcrop', 'working the outcrop');
await page.keyboard.press('Escape');
await until((x) => x.panel === null && x.chip !== null, 'the panel closed, the chip up');
await frames(20);
at = await hud();
const chipPoint = at.chip.centre;
pos = (await holding()).state;
await tap(chipPoint);
await until((x) => x.response?.activity === null, 'the tap on the chip stopped the action');
await frames(6);
h = await holding();
expectEq('the chip is gone', h.chip, null);
expectEq('the tap on the chip walked nowhere', !h.walking && Math.hypot(h.state.x - pos.x, h.state.y - pos.y) < 1, true);
await tap(chipPoint);
const moved = async () => {
  for (let i = 0; i < 20; i++) {
    const x = await holding();
    if (x.walking || Math.hypot(x.state.x - pos.x, x.state.y - pos.y) > 1 || x.plotPanel !== null) return true;
    await sleep(50);
  }
  return false;
};
expectEq('with the chip gone, a tap where it was works on the world (a walk, or the plot used)', await moved(), true);
await shot('11-chip-gone-tap-where-it-was-walks');
await sleep(300);
if ((await holding()).plotPanel !== null) await tap(await gear());
await page.keyboard.press('KeyW');
await sleep(300);

// 4. A finger's tip.
console.log("a finger's tip:");
await page.mouse.move(640, 300);
await walkTo(centre({ col: 20, row: 13 }).x, centre({ col: 20, row: 13 }).y);
await frames(20);
// The named field, in the left half of the screen (where a touch also anchors the stick).
const fieldPoint = await tileToPage(plot1.rect.col + 1, plot1.rect.row + 1);
expectEq('the field is in the left half of the screen', fieldPoint.x < 640, true);
await tap(fieldPoint);
h = await holding();
expectEq('a tap on a plot in the left half shows its tip', h.plotTip, true);
const first = h.plotTipAt;
const scroll0 = h.scroll;
await shot('12-tap-on-a-plot-tip');
await until((x) => Math.hypot(x.scroll.x - scroll0.x, x.scroll.y - scroll0.y) >= 24, 'the walk scrolled the camera', 100, 50);
await frames(2);
h = await holding();
expectEq('the tip still shows while the camera scrolls', h.plotTip, true);
if (h.plotTipAt && first) {
  expectEq('the same line', h.plotTipAt.text, first.text);
  expectEq('on the same ground', `${Math.round(h.plotTipAt.world.x)},${Math.round(h.plotTipAt.world.y)}`, `${Math.round(first.world.x)},${Math.round(first.world.y)}`);
  const zoom = await page.evaluate(() => {
    const s = window.__iot.holdingScene();
    return s.cameras.main.zoom / s.cameras.cameras[s.cameras.cameras.length - 1].zoom;
  });
  const drift = Math.hypot(h.plotTipAt.x - first.x + (h.scroll.x - scroll0.x) * zoom, h.plotTipAt.y - first.y + (h.scroll.y - scroll0.y) * zoom);
  expectEq('the tip moved with the ground (within a UI px)', drift <= 1.5, true);
}
await shot('13-the-camera-scrolled-the-tip-on-the-same-ground');
await page.keyboard.press('KeyW');
await until((x) => !x.walking, 'the walk ended by a key');
await sleep(200);
if ((await holding()).panel !== null) await page.keyboard.press('Escape');

// The stick, lifted over a plot: no tip.
await page.mouse.move(640, 300);
await walkTo(centre({ col: 15, row: 16 }).x, centre({ col: 15, row: 16 }).y);
await frames(20);
const lift = await tileToPage(plot1.rect.col + 2, plot1.rect.row + 2);
expectEq('the lift point is on the field', await plotUnder(lift), 'plot-1');
const from = { x: lift.x - 60, y: lift.y };
const touchPoint = (p) => [{ x: Math.round(p.x), y: Math.round(p.y), id: 1 }];
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoint(from) });
for (let i = 1; i <= 6; i++) {
  await sleep(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoint({ x: from.x + i * 10, y: from.y }) });
}
await sleep(60);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await frames(6);
h = await holding();
expectEq('touch is the device', h.touch.shown, true);
expectEq('the stick lifted over a plot leaves no tip', h.plotTip, false);
await shot('14-stick-lifted-over-a-plot-no-tip');
await sleep(400);

// The tapped ground out of view, in the small window.
await resize(480, 270);
await page.mouse.move(240, 135);
await walkTo(centre({ col: 15, row: 9 }).x, centre({ col: 15, row: 9 }).y);
await frames(20);
// Out of the field's reach, so the tap walks and does not open its panel.
const corner = await tileToPage(plot1.rect.col + 4, plot1.rect.row + 1);
await tap(corner);
h = await holding();
expectEq('a tap on the field shows its tip (480 x 270)', h.plotTip, true);
const spot = h.plotTipAt?.world;
// Away to the south-east by the roam's scripted input (it ends the tap walk): the tapped ground leaves the view.
await walkTo(centre({ col: 22, row: 19 }).x, centre({ col: 22, row: 19 }).y);
await frames(20);
h = await holding();
if (spot) {
  const p = await worldToPage(spot.x, spot.y);
  expectEq('the tapped ground is out of view', p.x < 0 || p.y < 0, true);
}
expectEq('no tip while the tapped ground is out of view', h.plotTip, false);
await shot('15-tapped-ground-out-of-view-no-tip');
await walkTo(centre({ col: 15, row: 9 }).x, centre({ col: 15, row: 9 }).y);
await frames(20);
h = await holding();
expectEq('the tip is back with the ground', h.plotTip, true);
if (spot && h.plotTipAt) expectEq('on the same ground', `${Math.round(h.plotTipAt.world.x)},${Math.round(h.plotTipAt.world.y)}`, `${Math.round(spot.x)},${Math.round(spot.y)}`);

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) not as described`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
