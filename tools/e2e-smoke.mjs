#!/usr/bin/env node
/**
 * The headless smoke test (CI job `e2e-smoke`; `pnpm test:e2e:smoke`, which builds first).
 *
 * Proves that the built client and server start, that a player gets from the
 * start screen into a run, that the run plays, and that nothing throws: the
 * server from `apps/server/dist` on PGlite in memory (no DATABASE_URL), the
 * client from `apps/client/dist` through `vite preview` with the same /api
 * proxy as `pnpm dev`, both on free local ports; one Chrome, one page.
 *
 * Path: an account and a Kindled through the API (as the screenshot scripts
 * do), the start screen, a click on HOLDING, the holding, Esc back to the
 * start screen, the holding again and a mouse click on the menu gear beside the
 * purse back to the start screen (#244, the hand cursor over it first, #283), the holding a third time and a fake
 * pad's Options back to the start screen (#294), a second Options inside the start screen's guard that starts no run
 * (#310), the pad's D-pad stepping the ENCOUNTER row on and back (#316), three key presses within one frame that
 * reach a scene's listener three times (#321, #346), a click on START RUN, then `__iot.startRun(SEED)` with the
 * sim's autopilot from tick 0 until the run ends (or MAX_TICKS), and the determinism
 * check: `replayHash(record())` must equal `hash()`, and the server's replay of
 * the run's log (`runSettle()`) must give the same hash, with the Rations it
 * settled in the pack. Then the encounter picker (EF-6): a run of the
 * `nutshells` encounter on the same seed, its first room played by the
 * autopilot and left; it must differ from the first run's opening, replay to
 * its own hash, and the server's replay of the left run must match it; then
 * the same for `unwritten-test`, the Scratcher's test bed (#266). Then the
 * Take of a placed Pickup (#377, #464): a run kept to the room the shipped
 * Glowing Shell stands in; the autopilot clears it, a scripted input (part of
 * the run's record, like any input) walks the Kindled to the Shell, the TAKE
 * prompt and the tooltip show, one Interact press takes it; the bare cell and
 * the `+1 GLOWING SHELL` float (dark ink, no shadow) show, the pack holds it, `GET /api/pickups`
 * says it is gone, and a second visit shows the bare cell with no prompt. That
 * second visit, whose hash nothing reads, also holds the two frame calls no
 * unit test can reach (#605): its room banner must be up with its time
 * running down (`stepBanner` in `GameScene.update()`), and with a fake pad's
 * right stick held for two ticks the Haul guide's dots must be on the shot
 * (`drawAimLines` in `WorldRenderer.draw()`); the tick is the first from 30
 * on which the Haul is ready, read from the run's state (#613). All
 * the runs start with the autopilot and a hold already on their session
 * (`startRun`'s `playtest`), so the autopilot plays every tick from 0 and
 * each run stops on a tick, not on a frame, and the Take's script takes over
 * and presses on a tick (inside the hold, asked before every step), choosing
 * each tick's direction among eight fixed ones by integer compares on the
 * sim's own integers (no float trig feeds the record): the four printed
 * hashes are the same on every machine and every run of the smoke (#333,
 * #346). The Take run's hash also follows the first run's result (its item
 * slots are filled from the Rations that run left in the pack), so the two
 * move together (#483). The Take run's first `GET /api/pickups` is made to
 * fail, so the Shell shows only because the client asks again (#483).
 * Last, after every hash is read, a session's end in the real Phaser (#506,
 * #517): the holding is open, the session is ended behind the page (a plain
 * `POST /api/logout`, as a log-out in another tab), the holding asks, and
 * the sign-in form must be up alone (`__iot.scenesUp()`, the test the client
 * stops scenes by), with the server's line and empty fields, and still alone
 * some frames later, though the holding had just queued the start screen
 * with Phaser (the game loop sleeps around the `401` so the order is fixed).
 * The `401`s it causes on purpose are expected (below).
 * Then a phone opened upright and turned (#615, #618, #620): a second page with a touch screen 390 x 844, signed
 * out; the gate's `GET /api/me` is held until the gate is paused under the portrait line, answered there, and the
 * sign-in form must be up under the line and running, alone, once the page is turned to 844 x 390.
 *
 * Fails on any page error, any console.error (but ALLOWED_CONSOLE), a failed
 * or 4xx/5xx request to our own origin, a missing or one-colour canvas, a
 * missing `window.__iot`, differing hashes, or a timeout. Every wait is on
 * state (scenes, ticks, frames), never on a sleep.
 *
 * Screenshots (no host names in them; everything is local):
 * 01-start, 02-holding, 03-run, 04-end, 05-take-prompt, 06-taken, 07-haul-guide, 08-upright-turned, in OUT_DIR.
 *
 *   node tools/e2e-smoke.mjs [outDir]     # needs `pnpm build` first
 *
 * CHROME_PATH picks the browser; else the usual install paths. Nothing is downloaded.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { chromePath } from './lib/chrome-path.mjs';
import { aimFrame, aimKey, atRest, frozen, guideLength, lineDots, readDots } from './lib/held-frame.mjs';
import { labelAt } from './lib/iot-page.mjs';

/** The start screen's guard on START RUN by press, ms (controls.json `ui.startGuardMs`, #310). */
const START_GUARD_MS = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../packages/shared/data/controls.json'), 'utf8'),
).ui.startGuardMs;

/**
 * The protocol the client speaks and the header it says so in (`PROTOCOL_VERSION`, `PROTOCOL_HEADER`; accounts.md
 * "The protocol header"): the smoke's own calls send it as the client's do, so the server answers them in today's shape.
 */
const PROTOCOL = (() => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../packages/shared/src/protocol.ts'), 'utf8');
  const version = /^export const PROTOCOL_VERSION = (\d+);$/m.exec(src)?.[1];
  const header = /^export const PROTOCOL_HEADER = '([a-z-]+)';$/m.exec(src)?.[1];
  if (!version || !header) throw new Error('e2e-smoke: no PROTOCOL_VERSION or PROTOCOL_HEADER in packages/shared/src/protocol.ts');
  return { [header]: version };
})();

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv[2] ?? join(ROOT, 'test-results/e2e-smoke'));

/** The run's seed: fixed, so every smoke plays the same run. */
const SEED = 1298;
/** The sim ticks a run may play before the smoke stops it (60 per second; an autopilot run clears in about 3000). */
const MAX_TICKS = 60 * 60 * 2;
/** The mid-run screenshot: the first frame from this tick on with a Husk awake. */
const MID_TICK = 60 * 15;
/**
 * The encounter legs (EF-6): each of these encounters, played until its first room is cleared or this many ticks.
 * `unwritten-test` is the Scratcher's test bed (#266, #384): its first room, the Core Ring, brings the Scratchers.
 */
const ENCOUNTERS = ['nutshells', 'unwritten-test'];
const ENCOUNTER_TICKS = 60 * 40;
/**
 * The Take leg (#464): the first pickup placed by interactables.json, its room, its item's name and its tooltip, all
 * read from the data, so the leg follows the Shell when its stand-in cell moves. The room's tiles give the walk its
 * map; a tile is 16 sim px (`TILE_SIZE_PX`), and the sim's units per sim px are `SUB` of packages/sim/src/fixed.ts.
 */
const TAKE = (() => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const data = (file) => JSON.parse(readFileSync(join(dir, '../packages/shared/data', file), 'utf8'));
  const things = data('interactables.json');
  const def = things.definitions.find((d) => d.type === 'pickup' && things.placements.some((p) => p.id === d.id));
  if (!def) throw new Error('e2e-smoke: interactables.json places no pickup');
  const placement = things.placements.find((p) => p.id === def.id);
  const room = data('rooms.json').templates.find((t) => t.name === placement.template);
  if (!room) throw new Error(`e2e-smoke: rooms.json has no room "${placement.template}"`);
  const item = data('items.json').items.find((i) => i.id === def.itemId);
  if (!item) throw new Error(`e2e-smoke: items.json has no item "${def.itemId}"`);
  const sub = Number(/^export const SUB = (\d+);/m.exec(readFileSync(join(dir, '../packages/sim/src/fixed.ts'), 'utf8'))?.[1]);
  if (!Number.isInteger(sub) || sub <= 0) throw new Error('e2e-smoke: no SUB in packages/sim/src/fixed.ts');
  const tuning = data('tuning.json');
  return {
    id: def.id,
    itemId: def.itemId,
    quantity: def.quantity ?? 1,
    float: `+${def.quantity ?? 1} ${item.name.toUpperCase()}`,
    /** The float's ink (readability.md §2f point 7, #475): the world's dark ink, `hollow-deep` of palette.json, as a tint. */
    floatInk: parseInt(data('palette.json').tokens['hollow-deep'].slice(1), 16),
    tooltip: def.tooltip.text,
    room: room.name,
    tiles: room.tiles,
    col: placement.col,
    row: placement.row,
    sub,
    /** Half the prompt's range, sim px: where the walk stops, well inside the reach of the prompt. */
    reach: tuning.juice.promptRangePx / 2,
    /** The default encounter, named: the picker still holds the last encounter leg's choice, which names its own rooms. */
    encounter: tuning.run.encounter,
    /** The Haul guide's colour on a shot (#605): `Palette.guide`, `hollow-below` of palette.json. */
    guideHex: data('palette.json').tokens['hollow-below'].toLowerCase(),
  };
})();
/**
 * The Take leg's own seed: on it the fight ends across the room from the Shell, so the scripted walk is about 120
 * ticks of the run's record (on SEED it ends beside the Shell and the walk is none).
 */
const TAKE_SEED = 7;
/** The Take leg's run may play this many ticks (the autopilot clears the room in about 1500, the walk is under 300). */
const TAKE_TICKS = 60 * 90;
/** Real-time pacing of the run (presentation only, never part of the record): the session still steps at most 5 ticks a frame. */
const SPEED = 5;
/** A holding station's interact tile (`{ col, row }`, its first part's), from holding.json: where the Kindled stands to Use it. */
function holdingInteractTile(stationId) {
  const file = join(dirname(fileURLToPath(import.meta.url)), '../packages/shared/data/holding.json');
  const stations = JSON.parse(readFileSync(file, 'utf8')).layouts[0]?.stations ?? [];
  const tile = stations.find((s) => s.id === stationId)?.parts?.[0]?.interact;
  if (!tile) throw new Error(`e2e-smoke: holding.json has no station "${stationId}" with an interact tile`);
  return tile;
}

/** The whole smoke, startup to teardown. */
const BUDGET_MS = 180_000;
/** One wait on the page. */
const WAIT_MS = 30_000;
const VIEWPORT = { width: 960, height: 540 };

/**
 * Console errors that are known and harmless, each a RegExp with a comment saying why. Keep it short;
 * an entry here hides a real error with the same text.
 */
const ALLOWED_CONSOLE = [
  // At boot the portrait and gate scenes start in the same frame and both preload the font atlases
  // (render/text.ts preloadFonts: neither sees the texture yet); Phaser refuses the second add of the
  // same image and logs it. The first copy is the one used, so nothing is lost. Remove once fonts are
  // loaded once for every scene.
  /^Texture key already in use: (silkscreen|tiny5)-8px$/,
];

const started = Date.now();
const log = (line) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s] ${line}`);
/** Checks this run could not make (a machine too slow for a timing check): named where they happen and again in the last line. */
const notChecked = [];
/** Logs we print go through this: no address of any kind leaves the machine in a CI log. */
const redact = (text) =>
  text
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<addr>')
    .replace(/localhost(?::\d+)?/g, '<addr>');

function freePort() {
  return new Promise((ok, fail) => {
    const srv = createServer();
    srv.once('error', fail);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => ok(port));
    });
  });
}

// --- Teardown, whatever happens ------------------------------------------------

let server = null;
let client = null;
let browser = null;
const serverLog = [];

async function teardown() {
  await browser?.close().catch(() => {});
  await client?.close().catch(() => {});
  if (server && server.exitCode === null) server.kill('SIGTERM');
}

function printServerLog() {
  if (serverLog.length === 0) return;
  console.error('--- server log (last lines) ---');
  for (const line of serverLog.slice(-25)) console.error(redact(line));
}

const watchdog = setTimeout(() => {
  console.error(`e2e-smoke: FAILED: the smoke took over ${BUDGET_MS / 1000} s`);
  printServerLog();
  void teardown().finally(() => process.exit(1));
}, BUDGET_MS);

// --- The checks ----------------------------------------------------------------

const problems = [];
/** Settles (never resolves) on the first problem noted, so a wait stops at once instead of timing out. */
let problemNoted;
const firstProblem = new Promise((_, fail) => {
  problemNoted = fail;
});
firstProblem.catch(() => {});
function note(problem) {
  problems.push(problem);
  problemNoted(new Error('a problem was noted'));
}
function check(where) {
  if (problems.length === 0) return;
  throw new Error(`${where}:\n  ${problems.join('\n  ')}`);
}

async function main() {
  if (
    !existsSync(join(ROOT, 'apps/server/dist/main.js')) ||
    !existsSync(join(ROOT, 'apps/client/dist/index.html'))
  ) {
    throw new Error('no build: run `pnpm build` first (or `pnpm test:e2e:smoke`, which does)');
  }
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  // The server: the built one, on PGlite in memory.
  const serverPort = await freePort();
  // No DATABASE_URL or PGLITE_DIR (PGlite in memory), no NODE_ENV (plain-HTTP cookies), migrations applied.
  const { DATABASE_URL, PGLITE_DIR, NODE_ENV, SKIP_MIGRATIONS, ...inherited } = process.env;
  void [DATABASE_URL, PGLITE_DIR, NODE_ENV, SKIP_MIGRATIONS];
  // The encounter picker is a development and testing tool (#330): on for the smoke's server, whose encounter leg uses it.
  const env = { ...inherited, PORT: String(serverPort), HOST: '127.0.0.1', ENCOUNTER_PICKER: '1' };
  server = spawn(process.execPath, ['dist/main.js'], {
    cwd: join(ROOT, 'apps/server'),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => serverLog.push(...chunk.split('\n').filter((l) => l !== '')));
  }
  const health = `http://127.0.0.1:${serverPort}/health`;
  for (;;) {
    if (server.exitCode !== null)
      throw new Error(`the server exited (${server.exitCode}) before /health answered`);
    if (Date.now() - started > WAIT_MS) throw new Error('the server never answered /health');
    const ok = await fetch(health).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) break;
    // The server is a separate process: poll its /health, the state we wait on, a few times a second.
    await new Promise((r) => setTimeout(r, 100));
  }
  log('server up (PGlite in memory)');

  // The client: the built one, served by `vite preview` with the dev proxy aimed at this server.
  const clientPort = await freePort();
  const target = `http://127.0.0.1:${serverPort}`;
  client = await preview({
    root: join(ROOT, 'apps/client'),
    configFile: join(ROOT, 'apps/client/vite.config.ts'),
    logLevel: 'silent',
    preview: {
      host: '127.0.0.1',
      port: clientPort,
      strictPort: true,
      open: false,
      proxy: {
        '/api': { target, changeOrigin: false },
        '/health': { target, changeOrigin: false },
      },
    },
  });
  const BASE = `http://127.0.0.1:${clientPort}`;
  const own = (url) => url.startsWith(`${BASE}/`) || url === BASE;
  const pathOf = (url) => url.slice(BASE.length) || '/';
  log('client up (vite preview of the build)');

  // The browser: one Chrome, one page, every error noted.
  browser = await chromium.launch({ executablePath: chromePath(), headless: true });
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) =>
    note(`page error: ${redact((e.stack ?? e.message).split('\n').slice(0, 4).join('\n    '))}`),
  );
  /**
   * The one request the smoke fails on purpose (the Take leg's first `GET /api/pickups`, #483): its failure and the
   * browser's own console line for it are expected, once each; any other failed request is still a problem.
   */
  const forced = { request: null, consoleLines: 0 };
  /**
   * The session-end step (the last one) ends the session on purpose: from then on `on` is true and a `401` to one of
   * `paths` (the holding's two requests) and the browser's console line for it are expected and counted; a `401`
   * anywhere else, or any other status, is still a problem. The list also lets through the one request of the start
   * screen the holding had queued: its `create` runs for the one step after the loop wakes, before it is stopped,
   * and asks `GET /api/holding` (`StartScene.create`). A new request there to another path would fail the step.
   */
  const ended = { on: false, paths: ['/api/holding', '/api/inventory'], refused: [] };
  const endedSession = (url) => ended.on && own(url) && ended.paths.includes(pathOf(url));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (ALLOWED_CONSOLE.some((re) => re.test(text))) return;
    if (forced.consoleLines > 0 && forced.request !== null && m.location().url === forced.request.url() && text.startsWith('Failed to load resource')) {
      forced.consoleLines--;
      return;
    }
    if (endedSession(m.location().url) && text.startsWith('Failed to load resource') && text.includes('401')) return;
    note(`console.error: ${redact(text)}`);
  });
  page.on('requestfailed', (r) => {
    if (r === forced.request) return;
    if (own(r.url()))
      note(`request failed: ${r.method()} ${pathOf(r.url())} (${r.failure()?.errorText ?? '?'})`);
  });
  page.on('response', (r) => {
    if (r.status() === 401 && endedSession(r.url())) ended.refused.push(pathOf(r.url()));
    else if (own(r.url()) && r.status() >= 400)
      note(`HTTP ${r.status()}: ${r.request().method()} ${pathOf(r.url())}`);
  });

  /** Wait until `fn(arg)` is truthy in the page, polled every animation frame; its value. Fails at once on a problem. */
  async function until(what, fn, arg) {
    try {
      const handle = await Promise.race([
        page.waitForFunction(fn, arg, { polling: 'raf', timeout: WAIT_MS }),
        firstProblem,
      ]);
      return await handle.jsonValue();
    } catch (e) {
      check(`while waiting for ${what}`);
      throw new Error(
        `timed out waiting for ${what} (${redact(String(e.message).split('\n')[0])})`,
        { cause: e },
      );
    }
  }
  /** Wait for `n` more frames to render (a scene's first frame drawn before its screenshot). */
  async function frames(n) {
    const from = await page.evaluate(() => window.__iot.game.loop.frame);
    await until(`${n} frames`, ({ from, n }) => window.__iot.game.loop.frame >= from + n, {
      from,
      n,
    });
  }
  const sceneActive = (key) =>
    until(`the ${key} scene`, (key) => window.__iot?.game.scene.isActive(key) ?? false, key);
  async function click(key, text) {
    const at = await labelAt(page, key, text);
    if (!at) throw new Error(`no "${text}" on the ${key} scene`);
    await page.mouse.click(at.x, at.y);
  }
  /** Save the canvas as `name`.png and fail if it is all one colour. */
  async function shot(name) {
    const canvas = page.locator('#game canvas');
    if ((await canvas.count()) !== 1) throw new Error(`${name}: no game canvas on the page`);
    const png = await canvas.screenshot({ path: join(OUT, `${name}.png`) });
    const colours = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const seen = new Set();
      for (let i = 0; i < d.length && seen.size < 16; i += 4)
        seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      return seen.size;
    }, png.toString('base64'));
    if (colours < 2) throw new Error(`${name}: the canvas is blank (one colour)`);
    check(name);
    log(`  ${name}.png`);
  }

  // An account and a Kindled through the API (the browser context's cookie jar keeps the session).
  const post = async (route, data) => {
    const res = await context.request.post(`${BASE}${route}`, { data, headers: { origin: BASE, ...PROTOCOL } });
    if (res.status() !== 201) throw new Error(`POST ${route}: HTTP ${res.status()}`);
  };
  await post('/api/register', { username: 'smoke', password: 'correct horse battery' });
  await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });

  // The start screen.
  await page.goto(BASE);
  if (!(await page.evaluate(() => typeof window.__iot === 'object' && window.__iot !== null)))
    throw new Error('no window.__iot');
  await sceneActive('start');
  await frames(2);
  await shot('01-start');

  // The holding, by its button, and back by Esc.
  await click('start', 'HOLDING');
  await until('the holding answered', () => window.__iot.holding()?.response != null);
  await frames(2);
  await shot('02-holding');
  await page.keyboard.press('Escape');
  await sceneActive('start');
  check('back on the start screen');

  // The holding again, and back by a mouse click on the menu gear, drawn beside the purse on every device (#244).
  await click('start', 'HOLDING');
  await until('the holding answered again', () => window.__iot.holding()?.response != null);
  await until('the gear beside the purse', () => (window.__iot.holding()?.touch.controls ?? []).some((c) => c.id === 'gear'));
  const gear = await page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('holding');
    const g = window.__iot.holding().touch.controls.find((c) => c.id === 'gear');
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const sx = g.cx * cam.zoom + cam.x;
    const sy = g.cy * cam.zoom + cam.y;
    return { x: r.left + (sx * r.width) / c.width, y: r.top + (sy * r.height) / c.height };
  });
  // The mouse on the gear shows the hand cursor, as over the pack button (#283).
  await page.mouse.move(gear.x - 40, gear.y + 40);
  await page.mouse.move(gear.x, gear.y, { steps: 4 });
  await until('the hand cursor over the gear', () => window.__iot.game.canvas.style.cursor === 'pointer');
  check('the hand cursor over the gear');
  await page.mouse.click(gear.x, gear.y);
  await sceneActive('start');
  check('the gear led back to the start screen');

  // The holding a third time, with a fake standard-mapping pad: Cross as Use at the outcrop (#319), Cross on its panel
  // (#298), then back by Options (#294), button 9. It is let go and taken away again on the start screen, where a fresh Options press would start a run.
  await click('start', 'HOLDING');
  await until('the holding answered a third time', () => window.__iot.holding()?.response != null);
  await page.evaluate(() => {
    const pad = {
      id: 'smoke pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__smokePad = { pad, real: navigator.getGamepads.bind(navigator) };
    navigator.getGamepads = () => [pad];
  });
  await frames(2);
  if ((await page.evaluate(() => window.__iot.game.scene.isActive('holding'))) !== true)
    throw new Error('a pad with nothing pressed left the holding');
  // With a panel open the pad's Cross presses its focused button (#298), though every preset binds Cross as the Calm
  // interact: the outcrop's WORK HERE starts the work and the same button, now STOP, stops it. Then Options is a full
  // Esc: the first press closes the panel and stays on the holding, the next leaves.
  const padTap = async (i) => {
    for (const down of [true, false]) {
      await page.evaluate(
        ({ i, down }) => Object.assign(window.__smokePad.pad.buttons[i], { pressed: down, touched: down, value: down ? 1 : 0 }),
        { i, down },
      );
      await frames(2);
    }
  };
  // The panel is opened as a player opens it (#319): the Kindled walks to the outcrop and, with nothing open, the
  // pad's Cross is Use. The walk starts where a finger's tap lands in the scene (#520): `touchTap` with the UI point of
  // the outcrop's interact tile (holding.json), so the tap's own way runs (what is open, the UI point to the world,
  // what the point lands on, the goal tile, the path), not `walkTo` called with the tile. It is not a finger on the
  // canvas: this page has no touch screen, so Phaser listens for no touch events and a CDP touch reaches the scene as
  // a mouse press, which walks nowhere; a touch context would change what every other step of the smoke plays on
  // (the device, the touch layer), and walking by held keys would hang on frame timing. The finger itself is played
  // in tools/screenshots-m2-10.mjs. The start and the `walking` read are one evaluate, so no frame runs between them.
  const outcropAt = holdingInteractTile('stone-outcrop');
  const walking = await page.evaluate((tile) => {
    const scene = window.__iot.holdingScene();
    const tilePx = 16;
    const ui = scene.toUi((tile.col + 0.5) * tilePx, (tile.row + 0.5) * tilePx);
    scene.touchTap(ui.x, ui.y);
    return window.__iot.holding()?.walking;
  }, outcropAt);
  if (walking !== true) throw new Error('a tap on the tile before the outcrop started no walk');
  await until('the Kindled walked to the outcrop', () => {
    const h = window.__iot.holding();
    return h != null && !h.walking && h.prompt;
  });
  if ((await page.evaluate(() => window.__iot.holding()?.panel)) != null)
    throw new Error('a panel opened before the pad was pressed');
  await padTap(0);
  await until("the pad's Cross was Use at the outcrop", () => window.__iot.holding()?.panel === 'stone-outcrop');
  check("with nothing open the pad's Cross was Use: the outcrop's panel opened");
  await frames(2);
  const working = () => page.evaluate(() => window.__iot.holding()?.response?.activity?.stationId === 'stone-outcrop');
  if (await working()) throw new Error('the outcrop was already being worked');
  await padTap(0);
  await until("the pad's Cross pressed WORK HERE", () => window.__iot.holding()?.response?.activity?.stationId === 'stone-outcrop');
  if ((await page.evaluate(() => window.__iot.holding()?.panel)) !== 'stone-outcrop')
    throw new Error("the pad's Cross closed the panel instead of pressing its button");
  await padTap(0);
  await until("the pad's Cross pressed STOP", () => window.__iot.holding()?.response?.activity == null);
  check("the pad's Cross pressed the panel's focused button");
  await padTap(9);
  await until("the pad's Options closed the panel", () => window.__iot.holding()?.panel == null);
  await frames(2);
  if ((await page.evaluate(() => window.__iot.game.scene.isActive('holding'))) !== true)
    throw new Error("the pad's Options that closed the panel also left the holding");
  check("the pad's Options closed the panel and stayed");
  // Options leaves; then the double-tap's second press, right after arriving: the start screen's guard drops it
  // (#310), so no run starts. The whole tap runs inside the page, frame by frame, so it lands well inside the guard;
  // on a machine too slow for that the check is not made, and the log says so there and again in the last line
  // (`notChecked`), rather than failing on timing or passing in silence.
  const doubleTap = await page.evaluate(async (guardMs) => {
    const iot = window.__iot;
    const button = window.__smokePad.pad.buttons[9];
    const set = (down) => Object.assign(button, { pressed: down, touched: down, value: down ? 1 : 0 });
    const frames = (n) =>
      new Promise((done) => {
        const from = iot.game.loop.frame;
        const tick = () => (iot.game.loop.frame >= from + n ? done() : requestAnimationFrame(tick));
        tick();
      });
    set(true);
    const t0 = performance.now();
    while (!iot.game.scene.isActive('start')) {
      if (performance.now() - t0 > 10_000) return { arrived: false };
      await frames(1);
    }
    const arrived = performance.now();
    set(false);
    await frames(2);
    set(true);
    await frames(2);
    const pressedWithin = performance.now() - arrived;
    set(false);
    await frames(3);
    // A start is with the server first: give a dropped press's absence time to show, still inside the guard or not.
    await new Promise((r) => setTimeout(r, Math.max(0, guardMs - (performance.now() - arrived)) + 300));
    return {
      arrived: true,
      pressedWithin,
      onStart: iot.game.scene.isActive('start'),
      run: iot.scene() !== null,
    };
  }, START_GUARD_MS);
  if (!doubleTap.arrived) throw new Error("the pad's Options did not lead back to the start screen");
  if (doubleTap.pressedWithin < START_GUARD_MS - 100) {
    if (!doubleTap.onStart || doubleTap.run)
      throw new Error(
        `a second Options ${Math.round(doubleTap.pressedWithin)} ms after arriving on the start screen started a run (the guard is ${START_GUARD_MS} ms)`,
      );
    log(`a second Options ${Math.round(doubleTap.pressedWithin)} ms after arriving started no run`);
  } else {
    log(
      `NOT CHECKED: the start screen's guard (#310). This machine was too slow: the double-tap's second press came ${Math.round(doubleTap.pressedWithin)} ms after arriving, and the check needs it under ${START_GUARD_MS - 100} ms (the guard is ${START_GUARD_MS} ms). The rest of the smoke goes on; rerun on a faster machine to check the guard.`,
    );
    notChecked.push("the start screen's guard (#310)");
    if (doubleTap.run) throw new Error('the skipped guard check left a run started; rerun the smoke test');
  }
  // The pad reaches the ENCOUNTER row (#316; this server's picker is on): the D-pad's right is NEXT, its left steps
  // back, so the run below still plays the default encounter.
  const rowEncounter = () => page.evaluate(() => window.__iot.game.scene.getScene('start').encounter);
  await until('the ENCOUNTER row', () => window.__iot.game.scene.getScene('start').encounter !== null);
  const firstEncounter = await rowEncounter();
  await padTap(15);
  const steppedEncounter = await rowEncounter();
  // With the pad as the device the D-pad's glyphs flank NEXT (#350): the left one on its left, clear of the name.
  const flank = await page.evaluate(() => window.__iot.game.scene.getScene('start').encounterRow);
  if (!flank?.left || !flank.right) throw new Error("the ENCOUNTER row shows no D-pad glyphs with the pad as the device");
  if (!(flank.name.x + flank.name.width < flank.left.x && flank.left.x + flank.left.width < flank.next.x && flank.next.x + flank.next.width < flank.right.x))
    throw new Error(`the ENCOUNTER row does not read name, left glyph, NEXT, right glyph: ${JSON.stringify(flank)}`);
  if (steppedEncounter === firstEncounter) throw new Error(`the pad's D-pad right left the encounter on ${firstEncounter}`);
  await padTap(14);
  if ((await rowEncounter()) !== firstEncounter)
    throw new Error(`the pad's D-pad left did not step back from ${steppedEncounter} to ${firstEncounter}`);
  if ((await page.evaluate(() => window.__iot.game.scene.isActive('start') && window.__iot.scene() === null)) !== true)
    throw new Error("the pad's D-pad on the start screen left it or started a run");
  log(`the pad's D-pad stepped the encounter ${firstEncounter} > ${steppedEncounter} > ${firstEncounter}`);
  check("the pad's D-pad stepped the ENCOUNTER row, its glyphs flanking NEXT");
  await frames(2);
  await page.evaluate(() => {
    navigator.getGamepads = window.__smokePad.real;
  });
  await frames(2);
  await sceneActive('start');
  check("the pad's Options led back to the start screen");

  // Quick presses (#321): three presses of a key within one frame reach a scene's listener three times. main.ts adds
  // its queue-emptying listener after Phaser's own and relies on the capture phase to run first, which only a browser
  // proves (#346). All six events are sent in one task, so no game step comes between them; without the fix the
  // listener runs eleven times. F9 is bound to nothing.
  const quick = await page.evaluate(() => {
    const keyboard = window.__iot.game.scene.getScene('start').input.keyboard;
    let heard = 0;
    const count = () => heard++;
    keyboard.on('keydown-F9', count);
    for (let i = 0; i < 3; i++)
      for (const type of ['keydown', 'keyup'])
        document.body.dispatchEvent(new KeyboardEvent(type, { key: 'F9', code: 'F9', keyCode: 120, which: 120, bubbles: true }));
    keyboard.off('keydown-F9', count);
    return heard;
  });
  if (quick !== 3) throw new Error(`three key presses within one frame reached the start screen's listener ${quick} times`);
  log('three key presses within one frame were heard three times');
  check('the quick key presses');

  // The arrows step the ENCOUNTER row too (#351; this server's picker is on): the Right arrow is NEXT, the Left arrow
  // goes back, and the key hint line's presses start nothing.
  await page.keyboard.press('ArrowRight');
  await frames(2);
  const arrowed = await rowEncounter();
  // The keyboard is the device now, and the D-pad's glyphs are gone from the row (#350): NEXT stands alone.
  const onKeys = await page.evaluate(() => ({ device: window.__iot.device(), row: window.__iot.game.scene.getScene('start').encounterRow }));
  if (onKeys.device !== 'keyboard') throw new Error(`after an arrow key the device is ${onKeys.device}, not the keyboard`);
  if (!onKeys.row) throw new Error('the ENCOUNTER row is gone with the keyboard as the device');
  if (onKeys.row.left || onKeys.row.right)
    throw new Error(`the ENCOUNTER row still shows a D-pad glyph with the keyboard as the device: ${JSON.stringify(onKeys.row)}`);
  if (arrowed === firstEncounter) throw new Error(`the Right arrow left the encounter on ${firstEncounter}`);
  await page.keyboard.press('ArrowLeft');
  await frames(2);
  if ((await rowEncounter()) !== firstEncounter) throw new Error(`the Left arrow did not step back from ${arrowed} to ${firstEncounter}`);
  if ((await page.evaluate(() => window.__iot.game.scene.isActive('start') && window.__iot.scene() === null)) !== true)
    throw new Error('the arrows on the start screen left it or started a run');
  log(`the arrows stepped the encounter ${firstEncounter} > ${arrowed} > ${firstEncounter}`);
  check('the arrows stepped the ENCOUNTER row, with no D-pad glyph on it');

  // Into a run by its button, then the fixed seed. Its autopilot, speed and hold go in with the start (`startRun`'s
  // `playtest`), on the session as it is made: the autopilot plays from tick 0 and the run stops on tick MAX_TICKS at
  // the latest, whatever frame the scene starts on or a poll lands on, so the hash below is the same on every
  // machine (#346). The hold notes the first tick it was asked on, which proves that.
  await click('start', 'START RUN');
  await until('a run', () => window.__iot.scene() !== null);
  await page.evaluate(
    ({ seed, speed, max }) => {
      window.__smokeHeldFrom = null;
      return window.__iot.startRun(seed, 'hookblade', undefined, undefined, {
        autopilot: {},
        speed,
        hold: (st) => {
          window.__smokeHeldFrom ??= st.tick;
          return st.tick >= max;
        },
      });
    },
    { seed: SEED, speed: SPEED, max: MAX_TICKS },
  );
  await until('the seeded run', (seed) => window.__iot.scene()?.session.seed === seed, SEED);
  log(`run: seed ${SEED}, the autopilot playing`);

  // Mid-run, a fight on: held still for the shot, then on (the end of the run stands in if no Husk is awake by then).
  await until(
    `a fight after tick ${MID_TICK}`,
    (tick) => {
      const s = window.__iot.scene();
      if (!s) return false;
      const st = s.session.state;
      const fight = st.tick >= tick && st.enemies.some((h) => h.core > 0 && h.action !== 'spawn');
      if (!fight && st.status === 'playing') return false;
      window.__iot.setSpeed(0);
      return true;
    },
    MID_TICK,
  );
  await frames(2);
  await shot('03-run');
  await page.evaluate((speed) => window.__iot.setSpeed(speed), SPEED);

  // The end of the run (or MAX_TICKS): its record and hash read on the frame it stops, before the results screen.
  const end = await until(
    'the end of the run',
    (max) => {
      const s = window.__iot.scene();
      if (!s) return false;
      const st = s.session.state;
      if (st.status === 'playing' && st.tick < max) return false;
      window.__iot.setSpeed(0);
      window.__smokeEnd = { record: window.__iot.record(), hash: window.__iot.hash() };
      return { status: st.status, tick: st.tick, hash: window.__smokeEnd.hash };
    },
    MAX_TICKS,
  );
  log(`run: ${end.status} after ${end.tick} ticks`);
  const heldFrom = await page.evaluate(() => window.__smokeHeldFrom);
  if (heldFrom !== 0)
    throw new Error(`the run's hold was first asked on tick ${heldFrom}, not 0: the autopilot did not play from the start and the hash would not be stable`);
  const replayed = await page.evaluate(() => window.__iot.replayHash(window.__smokeEnd.record));
  if (end.hash === null || replayed !== end.hash)
    throw new Error(`the replay's hash ${replayed} differs from the run's ${end.hash}`);
  log(`replay: hash ${end.hash >>> 0} matches`);

  // The server replays the same log when the run ends (docs/design/inventory.md "Runs"): the same hash, and the
  // Rations it settled are in the pack (a fresh account: what this run found less what it used).
  if (end.status !== 'playing') {
    const settle = await until('the server to settle the run', (hash) => {
      const s = window.__iot.runSettle();
      return s && s.hash === hash ? s : false;
    }, end.hash);
    const ration = settle.items.find((i) => i.itemId === 'ration') ?? { used: 0, found: 0, pack: 0, store: 0 };
    const inPack = (await (await context.request.get(`${BASE}/api/inventory`, { headers: PROTOCOL })).json()).pack.find(
      (e) => e.itemId === 'ration',
    )?.quantity ?? 0;
    if (inPack !== ration.pack)
      throw new Error(`the pack holds ${inPack} rations, the settle put ${ration.pack} there`);
    log(`server replay: ${settle.status}, hash matches; rations found ${ration.found}, used ${ration.used}, in the pack ${inPack}`);
  }
  if (end.status !== 'playing') await sceneActive('results');
  await frames(2);
  await shot('04-end');
  check('the end');

  // The encounter picker (EF-6): the same seed in another encounter plays other rooms, replays, and the server
  // (told the encounter at the start) replays the same run when it is left. Once per encounter of ENCOUNTERS.
  const encounterLeg = async (encounter) => {
    const settledBefore = await page.evaluate(() => window.__iot.runSettle()?.hash ?? null);
    // The hash is sampled on a tick, not on the wall clock (#333): the autopilot and the hold are on the run's session
    // as it is made (`startRun`'s `playtest`, #346), so the autopilot plays from tick 0 whenever the scene starts, and
    // the session holds itself (asked before every step) on the first tick the room is cleared, or on tick
    // ENCOUNTER_TICKS. So the hash printed below is the same on every machine and every run of the smoke.
    await page.evaluate(
      ({ seed, encounter, max, speed }) => {
        window.__smokeHeldFrom = null;
        return window.__iot.startRun(seed, 'hookblade', undefined, encounter, {
          autopilot: {},
          speed,
          hold: (st) => {
            window.__smokeHeldFrom ??= st.tick;
            return st.status !== 'playing' || st.room.phase === 'cleared' || st.tick >= max;
          },
        });
      },
      { seed: SEED, encounter, max: ENCOUNTER_TICKS, speed: SPEED },
    );
    await until(
      `the ${encounter} run`,
      ({ seed, encounter }) => {
        const s = window.__iot.scene();
        return s !== null && s.session.seed === seed && s.session.run.params.run.encounter === encounter;
      },
      { seed: SEED, encounter },
    );
    const other = await until(
      `the encounter's first room cleared (or tick ${ENCOUNTER_TICKS})`,
      (max) => {
        const s = window.__iot.scene();
        if (!s) return false;
        const st = s.session.state;
        if (st.status === 'playing' && st.room.phase !== 'cleared' && st.tick < max) return false;
        // Held by its hold on this very tick; the speed goes to 0 as well, as everywhere else in the smoke.
        window.__iot.setSpeed(0);
        window.__smokeOther = { record: window.__iot.record(), hash: window.__iot.hash() };
        return { tick: st.tick, phase: st.room.phase, rooms: s.session.run.params.run.rooms.length, hash: window.__smokeOther.hash };
      },
      ENCOUNTER_TICKS,
    );
    log(`encounter ${encounter}: ${other.rooms} rooms, room 1 ${other.phase} after ${other.tick} ticks`);
    // A run that had already stepped before the autopilot took over would play, and hash, differently each time.
    const otherHeldFrom = await page.evaluate(() => window.__smokeHeldFrom);
    if (otherHeldFrom !== 0)
      throw new Error(`the ${encounter} run's hold was first asked on tick ${otherHeldFrom}, not 0; its hash would not be stable`);
    const otherReplayed = await page.evaluate(() => window.__iot.replayHash(window.__smokeOther.record));
    if (other.hash === null || otherReplayed !== other.hash)
      throw new Error(`the ${encounter} run's replay hash ${otherReplayed} differs from its ${other.hash}`);
    // Leave it: stopping the run's scene sends its log, and the server's replay of the left run gives the same hash.
    await page.evaluate(() => window.__iot.game.scene.stop('game'));
    const otherSettle = await until(
      `the server to settle the ${encounter} run`,
      (before) => {
        const s = window.__iot.runSettle();
        return s && s.hash !== before ? s : false;
      },
      settledBefore,
    );
    if (otherSettle.hash !== other.hash)
      throw new Error(`the server's replay of the ${encounter} run gave ${otherSettle.hash}, the client ${other.hash}`);
    log(`encounter ${encounter}: replay and server replay match (hash ${other.hash >>> 0} at tick ${other.tick})`);
    check(`the ${encounter} run`);
    return other.hash;
  };
  const seen = [end.hash];
  for (const encounter of ENCOUNTERS) {
    const hash = await encounterLeg(encounter);
    if (seen.includes(hash)) throw new Error(`the ${encounter} run has the hash of a run before it`);
    seen.push(hash);
  }

  // The Take of a placed Pickup (#377, #464), signed in as every run above: a run kept to the Shell's room. The
  // autopilot clears it; from the first tick it is cleared and Calm a scripted input walks the Kindled to the Shell
  // (over the room's floor, breadth-first from the Shell's cell, so it finds its way from wherever the fight ended)
  // and stands; one press of Interact takes it. The switch, the stop beside the Shell and the press are all made
  // inside the hold, which is asked before every step: the run's ticks, and so its hash, are the same every time.
  //
  // The run's first `GET /api/pickups` is made to fail here (#483: the request is aborted before it leaves the
  // browser, as a dropped network would), so the Shell shows only if the client asks again by itself (`GoneAsk`).
  // The question is no part of the sim: the hold keeps the run beside the Shell until the prompt shows, whenever the
  // answer comes, so the record and the hash do not move with it.
  const settledBeforeTake = await page.evaluate(() => window.__iot.runSettle()?.hash ?? null);
  const pickupsUrl = `${BASE}/api/pickups`;
  let pickupAsks = 0;
  const failFirstAsk = async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    pickupAsks++;
    if (pickupAsks > 1) return route.fallback();
    forced.request = route.request();
    forced.consoleLines = 1;
    return route.abort('connectionfailed');
  };
  await page.route(pickupsUrl, failFirstAsk);
  await page.evaluate(
    ({ seed, speed, max, take }) => {
      const TILE = 16;
      const cols = take.tiles[0].length;
      const rows = take.tiles.length;
      const open = (c, r) => r >= 0 && r < rows && c >= 0 && c < cols && !'#o'.includes(take.tiles[r][c]);
      // Steps to the Shell's cell from every floor cell, through the four neighbours.
      const steps = Array.from({ length: rows }, () => new Array(cols).fill(-1));
      steps[take.row][take.col] = 0;
      const queue = [[take.col, take.row]];
      for (let i = 0; i < queue.length; i++) {
        const [c, r] = queue[i];
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (!open(c + dc, r + dr) || steps[r + dr][c + dc] >= 0) continue;
          steps[r + dr][c + dc] = steps[r][c] + 1;
          queue.push([c + dc, r + dr]);
        }
      }
      // Everything the walk decides on is in the sim's own units (integers, `take.sub` to a sim px), compared with
      // whole-number arithmetic only: no Math.hypot or Math.atan2, whose last bits differ between browsers, comes
      // near an input that enters the record.
      const U = take.sub;
      const CELL = TILE * U;
      const centre = (c, r) => ({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 });
      const shell = centre(take.col, take.row);
      const reach = Math.floor(take.reach * U);
      const near = (st) => (shell.x - st.player.x) ** 2 + (shell.y - st.player.y) ** 2 <= reach ** 2;
      // The eight directions an input may walk, 1/256 turn (0 is +x, 64 is +y), by the signs of the way to go.
      const DIRS = { '1,0': 0, '1,1': 32, '0,1': 64, '-1,1': 96, '-1,0': 128, '-1,-1': 160, '0,-1': 192, '1,-1': 224 };
      const note = { walkFrom: null, there: null, press: false, pressed: null, lost: false };
      window.__smokeTake = note;
      window.__smokeHeldFrom = null;
      // One tick's input (packages/sim/src/input.ts: the move direction in bits 12-19 as 1/256 turn, the magnitude in
      // 20-22, the buttons from bit 23; Interact is button 256).
      const input = (st) => {
        if (near(st)) {
          // The press, on the one step the hold lets through; the world's clock stops with it (pacing only), so the
          // float the answer brings stays up for the checks and the shot.
          note.pressed = st.tick;
          window.__iot.setSpeed(0);
          return (256 << 23) >>> 0;
        }
        const p = { x: st.player.x, y: st.player.y };
        const c = Math.floor(p.x / CELL);
        const r = Math.floor(p.y / CELL);
        // Towards the centre of the neighbour cell one step nearer the Shell; first to this cell's own centre when off
        // it across the way to go, so a corner is never cut.
        let to = shell;
        let best = steps[r]?.[c] ?? -1;
        if (best < 0) note.lost = true;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = steps[r + dr]?.[c + dc] ?? -1;
          if (n < 0 || n >= best) continue;
          best = n;
          const here = centre(c, r);
          const off = dc !== 0 ? p.y - here.y : p.x - here.x;
          to = Math.abs(off) > 2 * U ? (dc !== 0 ? { x: p.x, y: here.y } : { x: here.x, y: p.y }) : centre(c + dc, r + dr);
        }
        // Along an axis when the way to go is more than twice as long on it as across it, else the diagonal.
        const dx = to.x - p.x;
        const dy = to.y - p.y;
        const sx = Math.abs(dx) * 2 > Math.abs(dy) ? Math.sign(dx) : 0;
        const sy = Math.abs(dy) * 2 > Math.abs(dx) ? Math.sign(dy) : 0;
        if (sx === 0 && sy === 0) return 0;
        return ((DIRS[`${sx},${sy}`] << 12) | (7 << 20)) >>> 0;
      };
      return window.__iot.startRun(seed, 'hookblade', [take.room], take.encounter, {
        autopilot: {},
        speed,
        hold: (st) => {
          window.__smokeHeldFrom ??= st.tick;
          if (st.status !== 'playing' || st.tick >= max || note.pressed !== null) return true;
          if (note.walkFrom === null) {
            if (st.roomIndex !== 0 || st.room.phase !== 'cleared' || st.context !== 'calm') return false;
            note.walkFrom = st.tick;
            window.__iot.setInputSource(input);
          }
          if (!near(st)) return false;
          // Beside the Shell: held here until the smoke has seen the prompt and says press.
          note.there ??= st.tick;
          return !note.press;
        },
      });
    },
    { seed: TAKE_SEED, speed: SPEED, max: TAKE_TICKS, take: TAKE },
  );
  await until(
    `the run in the ${TAKE.room}`,
    ({ seed, room }) => {
      const s = window.__iot.scene();
      return s !== null && s.session.seed === seed && s.session.run.templates.length === 1 && s.session.run.templates[0].name === room;
    },
    { seed: TAKE_SEED, room: TAKE.room },
  );
  const takeState = () =>
    page.evaluate(() => {
      const st = window.__iot.scene()?.session.state;
      return { note: window.__smokeTake, status: st?.status, tick: st?.tick, phase: st?.room.phase, context: st?.context, placed: window.__iot.placed() };
    });
  // Beside the Shell, standing in its Kindled's world: the TAKE prompt and LORE's tooltip over it.
  try {
    await until(
      'the Kindled beside the Shell with the TAKE prompt and its tooltip',
      ({ id, tooltip }) => {
        const p = window.__iot.placed();
        if (window.__smokeTake.there === null || !p) return false;
        return p.things.find((t) => t.id === id)?.look === 'standing' && p.prompt === 'TAKE' && p.tip?.text === tooltip;
      },
      { id: TAKE.id, tooltip: TAKE.tooltip },
    );
  } catch (e) {
    throw new Error(`${e.message}; the run: ${JSON.stringify(await takeState().catch(() => null))}`, { cause: e });
  }
  const beside = await takeState();
  // One room entered: the question that was failed, and the one the client asked again at once, which was answered.
  await page.unroute(pickupsUrl, failFirstAsk);
  // The allowance ends with the forced failure: if the browser printed no console line for the aborted request, a
  // later "Failed to load resource" for this URL is a problem like any other.
  forced.consoleLines = 0;
  if (forced.request === null || pickupAsks !== 2)
    throw new Error(`the Take run asked GET /api/pickups ${pickupAsks} times, not 2 (the first made to fail, then once more)`);
  log(`take: seed ${TAKE_SEED}, the ${TAKE.room} cleared by tick ${beside.note.walkFrom}, beside the ${TAKE.id} on tick ${beside.note.there}; TAKE and the tooltip show (the first GET /api/pickups was made to fail; the client asked again)`);
  await frames(2);
  await shot('05-take-prompt');

  // The press: the server grants it, the bare cell shows with no prompt and no tip, and the float rises from the cell.
  await page.evaluate(() => {
    window.__smokeTake.press = true;
  });
  try {
    await until(
      'the bare cell and the float after the Take',
      ({ id, float }) => {
        const p = window.__iot.placed();
        if (window.__smokeTake.pressed === null || p?.things.find((t) => t.id === id)?.look !== 'bare') return false;
        const walk = (o) => (o.list ? o.list.flatMap(walk) : o.type === 'BitmapText' && o.visible ? [o.text] : []);
        return window.__iot.scene().children.list.flatMap(walk).includes(float);
      },
      { id: TAKE.id, float: TAKE.float },
    );
  } catch (e) {
    throw new Error(`${e.message}; the run: ${JSON.stringify(await takeState().catch(() => null))}`, { cause: e });
  }
  await frames(2);
  const taken = await takeState();
  if (taken.placed.prompt !== null || taken.placed.tip !== null)
    throw new Error(`the bare cell still has a prompt or a tip: ${JSON.stringify(taken.placed)}`);
  if (taken.note.lost) throw new Error("the Take's walk left the room's floor");
  // The float as drawn (#475): one text in the world's dark ink. A coloured float is drawn twice (its drop shadow).
  const floatInks = await page.evaluate((float) => {
    const walk = (o) => (o.list ? o.list.flatMap(walk) : o.type === 'BitmapText' && o.visible && o.text === float ? [o.tintTopLeft] : []);
    return window.__iot.scene().children.list.flatMap(walk);
  }, TAKE.float);
  if (floatInks.length !== 1 || floatInks[0] !== TAKE.floatInk)
    throw new Error(`the Take float is not one text in dark ink (${TAKE.floatInk}): its texts' tints are ${JSON.stringify(floatInks)}`);
  await shot('06-taken');
  // What the server holds: the item in the pack, the pickup gone from this Kindled's world.
  const getJson = async (route) => (await context.request.get(`${BASE}${route}`, { headers: PROTOCOL })).json();
  const held = (await getJson('/api/inventory')).pack.find((e) => e.itemId === TAKE.itemId)?.quantity ?? 0;
  if (held !== TAKE.quantity) throw new Error(`the pack holds ${held} of ${TAKE.itemId} after the Take, not ${TAKE.quantity}`);
  const gone = (await getJson('/api/pickups')).gone;
  if (!gone.includes(TAKE.id)) throw new Error(`GET /api/pickups does not say ${TAKE.id} is gone: ${JSON.stringify(gone)}`);
  // The run with the scripted walk and the press in its record replays to its hash, here and on the server.
  if ((await page.evaluate(() => window.__smokeHeldFrom)) !== 0)
    throw new Error("the Take run's hold was not first asked on tick 0; its hash would not be stable");
  const takeRun = await page.evaluate(() => {
    const record = window.__iot.record();
    return { hash: window.__iot.hash(), replayed: window.__iot.replayHash(record), tick: window.__iot.scene().session.state.tick };
  });
  if (takeRun.hash === null || takeRun.replayed !== takeRun.hash)
    throw new Error(`the Take run's replay hash ${takeRun.replayed} differs from its ${takeRun.hash}`);
  if (seen.includes(takeRun.hash)) throw new Error('the Take run has the hash of a run before it');
  await page.evaluate(() => window.__iot.game.scene.stop('game'));
  const takeSettle = await until(
    'the server to settle the Take run',
    (before) => {
      const s = window.__iot.runSettle();
      return s && s.hash !== before ? s : false;
    },
    settledBeforeTake,
  );
  if (takeSettle.hash !== takeRun.hash) throw new Error(`the server's replay of the Take run gave ${takeSettle.hash}, the client ${takeRun.hash}`);
  // This hash is not the Take run's alone (#483): the run is the smoke account's, and the server fills its item
  // slots from the pack, which holds the Rations the first (cave) run settled. Those counts are part of the run's
  // state from tick 0, so when the cave run's result changes (its finds, what it ate), this hash moves with it though
  // nothing about the Take did. A moved Take hash with a moved cave hash is one change, not two. It is kept on the
  // one account on purpose: the smoke then also holds a Take in a run with carried Rations, as a player's is.
  log(`take: ${TAKE.float} on the press of tick ${taken.note.pressed}; the pack holds it, the server says it is gone; replay and server replay match (hash ${takeRun.hash >>> 0} at tick ${takeRun.tick})`);
  check('the Take');

  // A second visit: the bare cell from the start (the server's `gone` list), no prompt and no tip.
  // The room banner (#605): up, among the scene's drawn texts, its line taken and its time running down. `showBanner`
  // alone puts it up; only `stepBanner`, the last call of `GameScene.update()`, gives it its line and takes each
  // frame's time off it, and no test without a browser runs `update()`. A room banner lives 1.4 s, so it is not
  // looked for from here once the run has started (a slow runner could come too late, #620): a watcher in the page
  // is set going before `startRun`, looks on every frame the page draws, and keeps what it saw: the first life seen
  // on this run (by its seed: the scene object still holds the last run until this one's `create`), then a later
  // frame with less, the banner's line taken. It runs on the page's frames, as the game does, so no frame of the
  // banner passes it unseen, and it stops once it has seen that (or when the leg stops it, below).
  await page.evaluate((seed) => {
    const watch = { first: null, seen: null, stop: false };
    window.__smokeBanner = watch;
    const walk = (o) => (o.list ? o.list.flatMap(walk) : o.type === 'BitmapText' && o.visible ? [o.text] : []);
    const look = () => {
      if (watch.stop) return;
      const s = window.__iot.scene();
      if (s?.session?.seed === seed && s.banner?.visible && s.bannerLife > 0) {
        watch.first ??= s.bannerLife;
        if (!s.bannerPending && s.bannerLife < watch.first) {
          watch.seen = { text: s.banner.text, drawn: s.children.list.flatMap(walk).includes(s.banner.text), from: watch.first, life: s.bannerLife };
          return;
        }
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, TAKE_SEED + 1);
  await page.evaluate(
    ({ seed, speed, room, encounter }) =>
      window.__iot.startRun(seed + 1, 'hookblade', [room], encounter, { autopilot: {}, speed, hold: (st) => st.tick >= 30 }),
    { seed: TAKE_SEED, speed: SPEED, room: TAKE.room, encounter: TAKE.encounter },
  );
  await until('the second visit', (seed) => window.__iot.scene()?.session.seed === seed, TAKE_SEED + 1);
  let banner;
  try {
    banner = await until("the second visit's room banner with its time running down", () => window.__smokeBanner.seen ?? false);
  } finally {
    await page.evaluate(() => {
      window.__smokeBanner.stop = true;
    });
  }
  if (!/^ROOM 1\/\d+$/.test(banner.text) || !banner.drawn)
    throw new Error(`the second visit's banner is not a drawn "ROOM 1/n": ${JSON.stringify(banner)}`);
  log(`banner: ${banner.text} is up on the second visit, its time running down (${Math.round(banner.from)} > ${Math.round(banner.life)} ms)`);
  const again = await until(
    'the bare cell on the second visit',
    (id) => {
      const p = window.__iot.placed();
      return p?.things.find((t) => t.id === id)?.look === 'bare' ? p : false;
    },
    TAKE.id,
  );
  if (again.prompt !== null || again.tip !== null) throw new Error(`the bare cell prompts on the second visit: ${JSON.stringify(again)}`);
  await until('the second visit held on its tick', () => window.__iot.scene().session.state.tick >= 30);
  // The Haul guide (#605): `drawAimLines`, one call in `WorldRenderer.draw()` that only a pad's or touch's reticle
  // reaches, and the autopilot's runs have neither. Here, on the run held on tick 30: the autopilot let go, then a
  // fake pad with its right stick held and two ticks played from the pad (the aim is taken when the controls are
  // sampled, which the autopilot never does), then held again.
  // The guide is drawn only while the Haul is ready, and nothing here fixes what the autopilot did in its 30 ticks:
  // with other tuning it may have thrown the Haul (#613). So the tick is chosen from the run's state: with the
  // autopilot off and nothing pressed, the run plays on until the Haul's cooldown is 0 and no ability is under way
  // (no tick at all when it is ready on tick 30, as with today's tuning), and only then is the stick's direction
  // worked out, from where the Kindled then stands. A run that ends first (the Kindled fell while it stood) says so.
  // The guide's dots are worked out from the scene as the
  // renderer walks them (tools/lib/held-frame.mjs, shared with tools/screenshots-591.mjs) and read off a shot of the
  // frame they were worked out from: three in four must be the guide's colour (a few may lie under a Husk or the reticle).
  // The stick's direction is one of eight, the first with open floor for the Haul's whole range from where the
  // Kindled stands (so the guide is whole, and nothing of a wall's own `hollow-below` lies under its dots). These two
  // ticks are in this run's record and the server replays them like any input; no hash the smoke reads is this
  // run's.
  const guideFrom = Date.now();
  await page.evaluate(() => {
    window.__iot.setAutopilot(null);
    window.__smokeReady = (st) => (st.player.cooldowns[0] ?? 0) === 0 && st.player.action !== 'ability';
    window.__iot.setHold((st) => st.tick >= 30 && window.__smokeReady(st));
  });
  const ready = await until('the Haul ready on the second visit (its cooldown run down, no ability under way), or the run over', () => {
    const s = window.__iot.scene();
    const st = s.session.state;
    const now = { tick: st.tick, status: st.status, cooldown: st.player.cooldowns[0] ?? 0, action: st.player.action };
    return st.status !== 'playing' || (st.tick >= 30 && window.__smokeReady(st)) ? now : false;
  });
  if (ready.status !== 'playing')
    throw new Error(
      `the Haul guide: the second visit ended (${ready.status}) on tick ${ready.tick} before the Haul was ready (cooldown ${ready.cooldown} ticks, the Kindled's action ${ready.action}): the autopilot threw the Haul before tick 30 and the Kindled did not outlast its cooldown standing still; hold the second visit on an earlier tick`,
    );
  if (ready.tick > 30) log(`guide: the Haul was not ready on tick 30; waited to tick ${ready.tick} for it`);
  const stick = await page.evaluate((take) => {
    const s = window.__iot.scene();
    const st = s.session.state;
    const TILE = 16;
    const x = st.player.x / take.sub;
    const y = st.player.y / take.sub;
    const reach = (s.session.run.params.weapon.abilities[0]?.haul?.range ?? 0) / take.sub + TILE;
    const floor = (px, py) => {
      const t = take.tiles[Math.floor(py / TILE)]?.[Math.floor(px / TILE)];
      return t !== undefined && !'#oD'.includes(t);
    };
    // Open: floor along the aim and half a tile to either side of it, to a tile past the Haul's range.
    const open = ([dx, dy]) => {
      const n = Math.hypot(dx, dy);
      for (let d = 0; d <= reach; d += 4)
        for (const side of [-TILE / 2, 0, TILE / 2])
          if (!floor(x + (dx / n) * d - (dy / n) * side, y + (dy / n) * d + (dx / n) * side)) return false;
      return true;
    };
    const dir = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]].find(open);
    if (!dir) return null;
    const pad = {
      id: 'smoke pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, dir[0], dir[1]],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__smokeGuide = { real: navigator.getGamepads.bind(navigator), stop: st.tick + 2 };
    navigator.getGamepads = () => [pad];
    return dir;
  }, TAKE);
  if (!stick) throw new Error(`the Haul guide: no direction from the Kindled on tick ${ready.tick} of the ${TAKE.room} has open floor for the Haul's range; hold the second visit on another tick`);
  await until('the pad as the device', () => window.__iot.device() === 'gamepad');
  await page.evaluate(() => {
    window.__iot.setHold((st) => st.tick >= window.__smokeGuide.stop);
  });
  await until("the pad's aim, held two ticks on", () => {
    const s = window.__iot.scene();
    return s.session.state.tick >= window.__smokeGuide.stop && s.controls.reticle()?.kind === 'pad';
  });
  // The read and the shot are of one frame: after the wait for the frame at rest the game's loop sleeps while the
  // frame is read and shot (`frozen`), and wakes after. The rest alone is judged by the clock (the same over three
  // reads 50 ms apart) while the camera eases by the frame, toward the pad's new aim, and stands on its last px but
  // one for 6 frames before its last step: on a slow runner (about 25 frames a second and fewer) the three reads
  // fell before that step and the shot after it, one world px further along the guide, where none of its dots are
  // (every 4th px): "0 of 52", on a frame that did draw the guide.
  await atRest(page, aimFrame, aimKey, { frames: 4, reads: 3, every: 50 });
  const { aimed, guideShot } = await frozen(page, async () => ({
    aimed: await aimFrame(page),
    guideShot: await page.locator('#game canvas').screenshot({ path: join(OUT, '07-haul-guide.png') }),
  }));
  if (aimed.reticle?.kind !== 'pad')
    throw new Error(`the Haul guide: the frame shot has no pad reticle (${JSON.stringify(aimed.reticle)}; the device ${aimed.device}), though the pad was the device two ticks before and nothing else was pressed`);
  if (aimed.cooldown !== 0 || aimed.range <= 0)
    throw new Error(`the Haul guide: the Haul is not ready on tick ${aimed.tick} (cooldown ${aimed.cooldown} ticks, range ${aimed.range}), so no guide is drawn, though it was ready on tick ${ready.tick} and the pad pressed nothing since: the weapon's first ability has no Haul range, or something else threw it`);
  const guideDots = lineDots(aimed, guideLength(aimed));
  const guideRead = await readDots(page, guideShot, aimed, guideDots, 0);
  const guideLit = guideRead.found.find(([hex]) => hex === TAKE.guideHex)?.[1] ?? 0;
  const guideColours = guideRead.found.map(([hex, n]) => `${hex} x${n}`).join(', ');
  if (guideDots.length < 8 || guideLit * 4 < guideDots.length * 3)
    throw new Error(`the Haul guide is not on the shot (07-haul-guide.png): ${guideLit} of its ${guideDots.length} dots are ${TAKE.guideHex}; the colours at their middles: ${guideColours}`);
  await page.evaluate(() => {
    navigator.getGamepads = window.__smokeGuide.real;
  });
  // The fake pad is gone, and the device with it (#620): the client reads the pads before every step and goes back
  // to the keyboard when the pad that was the device is no longer there (`DeviceTracker.pad(null)`). Waited for
  // here, so the legs after this one never read a pad's hints.
  await until('the keyboard as the device again, the fake pad gone', () => window.__iot.device() === 'keyboard');
  log(`guide: the pad's stick at ${stick.join()}, the Haul guide's dots on the shot: ${guideLit} of ${guideDots.length} are ${TAKE.guideHex} (tick ${aimed.tick}; the check took ${Date.now() - guideFrom} ms)`);
  log('  07-haul-guide.png');
  check('the Haul guide');
  await page.evaluate(() => window.__iot.game.scene.stop('game'));
  await until('the server to settle the second visit', (before) => {
    const s = window.__iot.runSettle();
    return s && s.hash !== before ? s : false;
  }, takeSettle.hash);
  log('take: a second visit shows the bare cell, no prompt');
  check('the second visit');

  // A session that ends under the open page, in the real Phaser (#506, #517). Every hash above is read already, and
  // nothing here starts a run. The holding is opened and has its first answer; the session is ended behind the
  // client's back; the holding's own refresh (what its heartbeat calls) is the next request, answered `401`.
  // The hardest moment for it (#517): the holding has just asked Phaser for another screen (`this.scene.start`, as
  // its Esc does), which Phaser queues until the next frame, and the `401` lands before that frame. The game loop is
  // put to sleep around it so that this order is the same on every run; the queued start plays when it wakes, and
  // must not come up beside the form.
  await page.evaluate(() => window.__iot.game.scene.start('holding'));
  // Both requests of the holding's first refresh are answered before the session ends (the holding's answer and
  // the inventory's): one still on its way at the log-out would be answered `401` and the client would leave on its
  // own, before the start screen is queued.
  await until(
    'the holding and its inventory before the session ends',
    () => window.__iot.game.scene.isActive('holding') && window.__iot.holding()?.response != null && window.__iot.holdingScene()?.inventory != null,
  );
  await frames(2);
  const before = await page.evaluate(() => window.__iot.scenesUp());
  if (!before.includes('holding') || before.includes('account')) throw new Error(`before the session ends the scenes up are ${before.join()}`);
  check('the holding before the session ends');
  // The loop sleeps before the log-out, so no timer of the holding (its heartbeat, `heartbeatMs`, a Phaser timer)
  // asks between the log-out and the refresh below, and the `401`s are expected from before the log-out is sent.
  // What is assumed: no heartbeat is on its way at this moment; the holding opened a moment ago and the next one is
  // `heartbeatMs` (30 s) after that, far more than the step takes up to here.
  await page.evaluate(() => window.__iot.game.loop.sleep());
  ended.on = true;
  const out = await context.request.post(`${BASE}/api/logout`, { data: {}, headers: { origin: BASE, ...PROTOCOL } });
  if (out.status() !== 204) throw new Error(`the log-out behind the page: HTTP ${out.status()}`);
  if (ended.refused.length !== 0) throw new Error(`a request was answered 401 before the holding asked: ${ended.refused.join()}`);
  await page.evaluate(() => {
    const holding = window.__iot.holdingScene();
    holding.scene.start('start');
    holding.refresh();
  });
  /** The scenes up but the portrait notice, and what the form shows. */
  const formNow = () => {
    const account = window.__iot.game.scene.getScene('account');
    return {
      up: window.__iot.scenesUp().filter((key) => key !== 'portrait'),
      active: window.__iot.game.scene.isActive('account'),
      notice: account.notice,
      shown: account.error?.text ?? null,
      inputs: [...document.querySelectorAll('form input')].map((i) => i.value),
    };
  };
  await until('the sign-in form after the session ended', () => window.__iot.game.scene.isActive('account'));
  const LINE = 'Not signed in.';
  const alone = (form, when) => {
    if (form.up.join() !== 'account' || !form.active) throw new Error(`${when}: not the sign-in form alone: ${form.up.join()}`);
    if (form.notice !== LINE || form.shown !== LINE) throw new Error(`${when}: the form reads "${form.shown}" (its notice "${form.notice}"), not "${LINE}"`);
    if (form.inputs.length !== 2 || form.inputs.some((v) => v !== '')) throw new Error(`${when}: the form's inputs are ${JSON.stringify(form.inputs)}`);
  };
  alone(await page.evaluate(formNow), 'as the form opens');
  // Still alone some frames on: the start screen the holding had queued did not come up beside it.
  await page.evaluate(() => window.__iot.game.loop.wake());
  await frames(10);
  alone(await page.evaluate(formNow), '10 frames later');
  if (ended.refused.length === 0) throw new Error('the session ended, but no request of the holding was answered 401');
  const me = await context.request.get(`${BASE}/api/me`, { headers: PROTOCOL });
  if (me.status() !== 401) throw new Error(`after the session ended the server answers /api/me with ${me.status()}`);
  log(`session end: 401 to ${[...new Set(ended.refused)].sort().join(' and ')}; the sign-in form alone, "${LINE}", fields empty`);
  check('the session end');

  // A phone opened upright, then turned (#615, #618, #620): a page of its own, signed out, with a touch screen
  // 390 x 844. The gate's `GET /api/me` is held on its way until the portrait line is up and the gate is paused
  // under it, so the answer always comes to a paused gate (the order a real phone has on a slow network, made the
  // same on every run); let go, it is answered `401` there. Still upright, the gate must have gone on to the
  // sign-in form (paused in its turn); turned sideways, the form must be up alone and running, its two fields
  // shown. Its own context: no cookie, and none of the first page's listeners, so it has its own: a page error, a
  // console.error, a failed request or a 4xx/5xx here is a problem, and the `401` to `/api/me` (with the browser's
  // console line for it) is the one answer expected.
  const uprightFrom = Date.now();
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  try {
    const upright = await phone.newPage();
    upright.on('pageerror', (e) => note(`the upright page: page error: ${redact((e.stack ?? e.message).split('\n').slice(0, 4).join('\n    '))}`));
    upright.on('response', (r) => {
      if (!own(r.url()) || r.status() < 400) return;
      if (r.status() === 401 && pathOf(r.url()) === '/api/me') return;
      note(`the upright page: HTTP ${r.status()}: ${r.request().method()} ${pathOf(r.url())}`);
    });
    // As the main page (#628): every console.error is a problem but ALLOWED_CONSOLE and the browser's own line for
    // the one answer expected here, the `401` to `/api/me`; a request of ours that fails is one too.
    upright.on('console', (m) => {
      if (m.type() !== 'error') return;
      const text = m.text();
      if (ALLOWED_CONSOLE.some((re) => re.test(text))) return;
      const at = m.location().url;
      if (own(at) && pathOf(at) === '/api/me' && text.startsWith('Failed to load resource') && text.includes('401')) return;
      note(`the upright page: console.error: ${redact(text)}`);
    });
    upright.on('requestfailed', (r) => {
      if (own(r.url())) note(`the upright page: request failed: ${r.method()} ${pathOf(r.url())} (${r.failure()?.errorText ?? '?'})`);
    });
    const waitUpright = async (what, fn, arg) => {
      try {
        return await (await Promise.race([upright.waitForFunction(fn, arg, { polling: 'raf', timeout: WAIT_MS }), firstProblem])).jsonValue();
      } catch (e) {
        check(`while waiting for ${what}`);
        throw new Error(`timed out waiting for ${what} (${redact(String(e.message).split('\n')[0])})`, { cause: e });
      }
    };
    let letGo = null;
    let gateAsked;
    const asked = new Promise((resolve) => {
      gateAsked = resolve;
    });
    // The route is in place before the page loads (awaited: a gate that asked first would go unheld, #625).
    await upright.route('**/api/me', (route) => {
      letGo = () => route.continue();
      gateAsked();
    });
    await upright.goto(BASE);
    // A gate that stops asking fails here, by name, on a problem noted or after one wait: not at the watchdog (#625).
    let gaveUp;
    try {
      await Promise.race([
        asked,
        firstProblem,
        new Promise((_, fail) => {
          gaveUp = setTimeout(() => fail(new Error(`nothing asked in ${WAIT_MS / 1000} s`)), WAIT_MS);
        }),
      ]);
    } catch (e) {
      check("while waiting for the upright page's gate to ask who is signed in");
      throw new Error(`timed out waiting for the upright page's gate to ask who is signed in (GET /api/me) (${redact(String(e.message).split('\n')[0])})`, { cause: e });
    } finally {
      clearTimeout(gaveUp);
    }
    await waitUpright(
      'the portrait line with the gate paused under it',
      () => window.__iot?.game.scene.getScene('portrait')?.blocked === true && window.__iot.game.scene.isPaused('gate'),
    );
    const answered = upright.waitForResponse((r) => pathOf(r.url()) === '/api/me');
    await letGo();
    if ((await answered).status() !== 401) throw new Error(`the upright page: /api/me was answered ${(await answered).status()}, not 401`);
    // Under the line the gate took its answer: it is gone and the form is up (paused, like everything under the line).
    const under = await waitUpright('the sign-in form up under the portrait line', () => {
      const up = window.__iot.scenesUp().filter((key) => key !== 'portrait');
      return up.join() === 'account' && window.__iot.game.scene.isPaused('account') ? { up, blocked: window.__iot.game.scene.getScene('portrait').blocked } : false;
    });
    if (under.blocked !== true) throw new Error('the upright page: the portrait line went before the phone was turned');
    await upright.setViewportSize({ width: 844, height: 390 });
    const turned = await waitUpright('the sign-in form running after the turn', () => {
      const game = window.__iot.game;
      if (game.scene.getScene('portrait').blocked || !game.scene.isActive('account')) return false;
      const inputs = [...document.querySelectorAll('form input')];
      const shown = inputs.filter((i) => i.getClientRects().length > 0 && getComputedStyle(i).visibility !== 'hidden').length;
      return shown === inputs.length ? { up: window.__iot.scenesUp().filter((key) => key !== 'portrait'), inputs: inputs.length } : false;
    });
    if (turned.up.join() !== 'account' || turned.inputs !== 2)
      throw new Error(`the upright page after the turn: scenes up ${turned.up.join()}, ${turned.inputs} fields shown; expected the sign-in form alone with its two fields`);
    await upright.locator('#game canvas').screenshot({ path: join(OUT, '08-upright-turned.png') });
    log(`upright: opened upright, /api/me answered 401 under the portrait line, the sign-in form up there and running after the turn (the leg took ${Date.now() - uprightFrom} ms)`);
    log('  08-upright-turned.png');
  } finally {
    await phone.close();
  }
  check('the phone opened upright');
}

let failed = false;
try {
  await main();
  log(
    `e2e-smoke: passed in ${((Date.now() - started) / 1000).toFixed(1)} s${notChecked.length > 0 ? `, but NOT CHECKED on this machine: ${notChecked.join('; ')}` : ''}`,
  );
} catch (e) {
  failed = true;
  console.error(`e2e-smoke: FAILED: ${redact(e instanceof Error ? e.message : String(e))}`);
  printServerLog();
} finally {
  clearTimeout(watchdog);
  await teardown();
}
process.exit(failed ? 1 : 0);
