#!/usr/bin/env node
/**
 * #525 end to end (docs/screenshots/525): the tidy-ups after #522, played in a browser. A new account and Kindled
 * (Ash) with the island named, Kesh's first word and one wild sliver in the store (`inv:grant`). Then:
 *
 * 1. The Touchpad (the pad's `inventory` binding, button 17). With nothing open it opens the inventory, and the
 *    Touchpad closes it again without reopening it (one press, one effect). Over the Writ panel it does nothing, as
 *    the I key. Over a station panel it closes the panel and opens the inventory, as the I key.
 * 2. The chip. WORK HERE at the outcrop; a click on the chip stops the action; working again, the chip is there and
 *    clickable again (it stops a second time), and the mouse over it shows the hand.
 * 3. The seal, with the action running and an away card waiting (`holding:away`, run while the plot sentence panel
 *    is open, which keeps the card). While the seal plays (slowed through the tuning): the cursor over the chip, the
 *    gear and the pack button is the default arrow; a click on the chip sends no stop and the action keeps running;
 *    the Touchpad opens nothing; a heartbeat (`refresh()`) opens no away card. When the seal ends, the mouse still on
 *    the pack button, the hand is back. Kesh's talk follows; once it is closed, the next heartbeat opens the card.
 *    Under the card (#527) the cursor over the pack button, the gear and the chip is the arrow, and a click on the
 *    chip closes the card without stopping the action.
 * 4. SLEEP while a feed is with the server (the feed's answer held back 1.5 s by the script): the press is dropped,
 *    the Kindled does not sit, and Kesh's `afterFirstFeeding` talk opens when the answer lands.
 * 5. The sit (the scene's clock slowed, so the 1.6 s last long enough to check), an away card waiting again: the
 *    same checks as during the seal. Then the sleep screen and the log-out; logging in again through the API, the
 *    action is still running.
 *
 * Every state is checked through the scene's snapshot (`window.__iot.holding()`), the canvas's CSS cursor and the
 * requests the page sent; it fails on the first that is not as described. Shots are whole-page at 1280 x 720.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with `DATABASE_URL`: the two CLI hooks write to its database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-525.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-525` (git-ignored; tools/lib/shots-dir.mjs).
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
const sleeping = () => page.evaluate(() => window.__iot.sleeping());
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

/** Click a line of text (a row of the plot sentence panel) on the holding's UI camera. */
async function clickText(text) {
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

const setTuning = (patch) =>
  page.evaluate((patch) => {
    const t = window.__iot.tuning.get();
    const next = { ...t };
    for (const [k, v] of Object.entries(patch)) next[k] = { ...t[k], ...v };
    window.__iot.tuning.set(next);
  }, patch);
const resetTuning = () =>
  page.evaluate(() => {
    window.__iot.tuning.reset();
  });

/** The gear's centre and the pack button's, on the page: read before the scene under test, so a click costs no round trip. */
const gearAndPack = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const g = window.__iot.holding().touch.controls.find((c) => c.id === 'gear');
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const at = (x, y) => ({ x: r.left + ((x * cam.zoom + cam.x) * r.width) / c.width, y: r.top + ((y * cam.zoom + cam.y) * r.height) / c.height });
    const p = s.hud.packRect;
    return { gear: at(g.cx, g.cy), pack: at(p.x + p.w / 2, p.y + p.h / 2) };
  });

/** A fake standard-mapping pad with nothing pressed (as the smoke's). */
const addPad = () =>
  page.evaluate(() => {
    const pad = {
      id: '525 pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__pad525 = pad;
    navigator.getGamepads = () => [pad];
  });
/** One press of a pad button: down for two frames, up for two. */
async function padPress(button) {
  await page.evaluate((b) => {
    window.__pad525.buttons[b] = { pressed: true, touched: true, value: 1 };
  }, button);
  await frames(2);
  await page.evaluate((b) => {
    window.__pad525.buttons[b] = { pressed: false, touched: false, value: 0 };
  }, button);
  await frames(2);
}

const TOUCHPAD = 17;
const cursor = () => page.evaluate(() => window.__iot.game.canvas.style.cursor);
const hands = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    return { hud: s.hud.handCursor, gear: s.touch.handCursor };
  });

/** Where the game is: which scenes are up, and the holding's surfaces. */
const where = () =>
  page.evaluate(() => {
    const scene = window.__iot.game.scene;
    const h = window.__iot.holding();
    return {
      holding: scene.isActive('holding'),
      paused: scene.isPaused('holding'),
      inventory: scene.isActive('inventory'),
      start: scene.isActive('start'),
      sealing: h?.sealing ?? null,
      sitting: h?.sitting ?? false,
      away: (h?.away ?? null) !== null,
      working: (h?.response?.activity ?? null) !== null,
    };
  });

/** The chip's centre on the page, with the gear's and the pack button's. */
const controlsAt = async () => {
  const at = await gearAndPack();
  const chip = await page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const cam = s.cameras.cameras[s.cameras.cameras.length - 1];
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    const p = s.hud.chipRect;
    return { x: r.left + (((p.x + p.w / 2) * cam.zoom + cam.x) * r.width) / c.width, y: r.top + (((p.y + p.h / 2) * cam.zoom + cam.y) * r.height) / c.height, w: p.w };
  });
  return { ...at, chip };
};

/** Every request the page sends to stop the action. */
let stops = 0;
page.on('request', (r) => {
  if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/holding/stop') stops += 1;
});

/** A heartbeat now, and its answer taken. */
async function heartbeat() {
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/holding' && r.request().method() === 'GET');
  await page.evaluate(() => {
    window.__iot.holdingScene().refresh();
  });
  await answered;
  await frames(4);
}

/**
 * What the two rulings say of the HUD during `surface` ('sealing' or 'sitting'), and the Touchpad and the away card
 * there: checked while it plays, the mouse left on the pack button at the end.
 */
async function hudDuring(surface, at) {
  const playing = async (what) => {
    const w = await where();
    if (!w.holding || w.paused || w.inventory || w.start) throw new Error(`${what} during the ${surface}: ${JSON.stringify(w)}`);
    if (!(surface === 'sealing' ? w.sealing !== null : w.sitting))
      throw new Error(`${what}: the ${surface} was over before it could be checked; the script's timing, not the game's`);
    return w;
  };
  const before = stops;
  // The chip: the arrow, and a click that stops nothing.
  await page.mouse.move(at.chip.x, at.chip.y);
  await frames(3);
  expectEq(`the cursor over the chip during the ${surface}`, await cursor(), 'default');
  await page.mouse.click(at.chip.x, at.chip.y);
  await sleep(250);
  let w = await playing('a click on the chip');
  expectEq('the chip click sent no stop', stops - before, 0);
  expectEq('the action is still running', w.working, true);
  expectEq('the chip still draws', (await holding()).chip !== null, true);
  // The gear: the arrow, and its click does nothing (#522).
  await page.mouse.move(at.gear.x, at.gear.y);
  await frames(3);
  expectEq(`the cursor over the gear during the ${surface}`, await cursor(), 'default');
  await page.mouse.click(at.gear.x, at.gear.y);
  await frames(3);
  await playing('a click on the gear');
  // The Touchpad opens nothing.
  await padPress(TOUCHPAD);
  await frames(2);
  await playing('the Touchpad');
  console.log('  ok: the Touchpad opened nothing');
  // A heartbeat's answer carries the card: it does not open here.
  await heartbeat();
  w = await playing('a heartbeat');
  const h = await holding();
  expectEq('the answer carries an away card', h.response.away !== null, true);
  expectEq(`no away card under the ${surface}`, w.away, false);
  // The pack button: the arrow, and its click does nothing (#522). The mouse stays here.
  await page.mouse.move(at.pack.x, at.pack.y);
  await frames(3);
  expectEq(`the cursor over the pack button during the ${surface}`, await cursor(), 'default');
  await page.mouse.click(at.pack.x, at.pack.y);
  await frames(3);
  await playing('a click on the pack button');
  const hand = await hands();
  expectEq('neither hand is up', `${hand.hud},${hand.gear}`, 'false,false');
}

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const kesh = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/kesh.json'), 'utf8'));
const words = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/words.json'), 'utf8')).words;
const adamah = words.find((w) => w.id === 'adamah');
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const postUse = centre(layout.stations.find((s) => s.id === 'writ-post').parts[0].interact);
const outcropUse = centre(layout.stations.find((s) => s.id === 'stone-outcrop').parts[0].interact);
const plot = layout.plots[0];
const plotUse = centre(plot.station.interact);

const username = `tidy${Date.now() % 100000}`;
const password = 'correct horse battery';
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${script} ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};

await page.goto(BASE);
await waitScene('account');
const setup = await page.evaluate(
  async ({ username, password }) => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { username, password });
    const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'ash' });
    const name = await post('/api/writ/name', { name: 'Black Rock' });
    const word = await post('/api/kesh/word', {});
    return [reg.status, k.status, name.status, word.status];
  },
  { username, password },
);
if (setup.join() !== '201,201,200,200') throw new Error(`setup failed: ${setup.join()}`);
cli('inv:grant', 'wild-sliver', '1', 'store');
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded, 'the holding answered and the letter sheet loaded');
await addPad();
await frames(3);

// 1. The Touchpad.
console.log('the Touchpad:');
await padPress(TOUCHPAD);
await waitScene('inventory');
expectEq('the Touchpad opens the inventory with nothing open', (await where()).inventory, true);
await shot('01-touchpad-opened-the-inventory');
await sleep(300);
// The Touchpad closes it too (the inventory screen's own reading), and that press does not open it again.
await padPress(TOUCHPAD);
await until((x) => x.response !== null, 'back on the holding');
await sleep(400);
let w = await where();
expectEq('the Touchpad that closed the inventory did not reopen it', `${w.holding},${w.paused},${w.inventory}`, 'true,false,false');
// Over the Writ panel: nothing, as the I key.
await useAt(postUse, 'the post');
await until((x) => x.writPanel !== null && x.writPanel.state !== '', 'the Writ panel');
await padPress(TOUCHPAD);
await frames(4);
w = await where();
expectEq('the Touchpad over the Writ panel opens nothing', `${w.inventory},${(await holding()).writPanel !== null}`, 'false,true');
await page.keyboard.press('KeyI');
await frames(4);
expectEq('nor does the I key there', `${(await where()).inventory},${(await holding()).writPanel !== null}`, 'false,true');
await page.keyboard.press('Escape');
await until((x) => x.writPanel === null, 'the Writ panel closed');
// Over a station panel: the panel closes and the inventory opens, as the I key.
await useAt(outcropUse, 'the outcrop');
await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
await padPress(TOUCHPAD);
await waitScene('inventory');
expectEq('the Touchpad over a station panel opens the inventory', (await where()).inventory, true);
await sleep(300);
await page.keyboard.press('Escape');
await until((x) => x.response !== null, 'back on the holding');
await sleep(400);
expectEq('the panel was closed by it', (await holding()).panel, null);

// 2. The chip.
console.log('the chip:');
const workHere = async () => {
  await page.keyboard.press('KeyE');
  await until((x) => x.panel === 'stone-outcrop', "the outcrop's panel");
  await clickButton('WORK HERE');
  await until((x) => x.response?.activity?.stationId === 'stone-outcrop', 'working the outcrop');
  await page.keyboard.press('Escape');
  await until((x) => x.panel === null && x.chip !== null, 'the panel closed, the chip up');
  await frames(3);
};
await workHere();
let at = await controlsAt();
await page.mouse.click(at.chip.x, at.chip.y);
await until((x) => x.response?.activity === null, 'a click on the chip stops the action');
expectEq('one stop sent', stops, 1);
// The chip comes back with the next action, and takes a click again.
await workHere();
at = await controlsAt();
await page.mouse.move(at.pack.x, at.pack.y);
await frames(3);
expectEq('the hand over the pack button', await cursor(), 'pointer');
await page.mouse.move(at.chip.x, at.chip.y);
await frames(3);
expectEq('the hand over the chip that came back', await cursor(), 'pointer');
await shot('02-chip-working');
await page.mouse.click(at.chip.x, at.chip.y);
await until((x) => x.response?.activity === null, 'the chip that came back stops the action too');
expectEq('two stops sent', stops, 2);
await page.mouse.move(640, 300);
await frames(3);
expectEq('the arrow off the HUD', await cursor(), 'default');
await workHere();

// 3. The seal, the action running and an away card waiting.
console.log('the seal:');
await useAt(plotUse, 'the plot');
await until((x) => x.plotPanel !== null, 'the plot sentence panel');
await clickText(`${adamah.say} · ${adamah.meaning}`);
await until((x) => x.plotPanel?.picked.ground === 'adamah', 'the Ground picked');
cli('holding:away', '2');
at = await controlsAt();
await setTuning({ plots: { sealRingMs: 4000, sealLetterMs: 1000, sealSigilMs: 4000, sealGroundMs: 2500 } });
await clickButton('CONFIRM');
await until((x) => x.sealing === plot.id, 'the seal scene', 100, 30);
await hudDuring('sealing', at);
await shot('03-seal-chip-clicked-no-card');
await resetTuning();
// The seal over, the mouse where it was: the hand is back, and Kesh's talk follows.
let h = await until((x) => x.sealing === null && x.talk?.kind === 'line', "Kesh's talk after the seal", 300);
await frames(3);
expectEq('the hand is back over the pack button, the mouse not moved', await cursor(), 'pointer');
expectEq("Kesh's afterFirstPlot line", h.talk.text, kesh.afterFirstPlot[0].text);
expectEq('still no away card under the talk box', h.away, null);
for (let i = 0; i < 20 && (await holding()).talk !== null; i++) {
  await page.keyboard.press('KeyE');
  await sleep(250);
}
await until((x) => x.talk === null, 'the talk box closed');
// The card was kept: the next answer opens it.
await heartbeat();
await until((x) => x.away !== null, 'the away card after the seal and the talk');
await shot('04-away-card-after-the-seal');
// #527: under the card a press only closes it, so the cursor over the pack button, the chip and the gear is the
// arrow; a click on the chip closes the card and sends no stop, and the hand is back under the still mouse.
at = await controlsAt();
await page.mouse.move(at.pack.x, at.pack.y);
await frames(3);
expectEq('the arrow over the pack button under the away card', await cursor(), 'default');
await page.mouse.move(at.gear.x, at.gear.y);
await frames(3);
expectEq('the arrow over the gear under the away card', await cursor(), 'default');
await page.mouse.move(at.chip.x, at.chip.y);
await frames(3);
expectEq('the arrow over the chip under the away card', await cursor(), 'default');
await page.mouse.click(at.chip.x, at.chip.y);
await until((x) => x.away === null, 'the card closed on the click on the chip');
await frames(6);
expectEq('the hand is back over the chip, the mouse not moved', await cursor(), 'pointer');
expectEq('the action ran through all of it', (await where()).working, true);
expectEq('still two stops sent: the click under the card stopped nothing', stops, 2);

// 4. SLEEP while a feed is with the server.
console.log('SLEEP during a feed:');
await page.mouse.move(640, 300);
await useAt(postUse, 'the post');
await until((x) => x.writPanel?.feedOn === true, 'the Writ panel with the sliver');
expectEq('never fed', (await holding()).response.writ.fedAt, null);
await page.route('**/api/writ/feed', async (route) => {
  await sleep(1500);
  await route.continue();
});
await clickButton('FEED ONE');
await frames(2);
await clickButton('SLEEP');
await frames(6);
h = await holding();
expectEq('SLEEP during the feed is dropped: not sitting, the panel still open', `${h.sitting},${h.writPanel !== null}`, 'false,true');
h = await until((x) => x.talk?.kind === 'line', "Kesh's talk after the first feeding");
expectEq("Kesh's afterFirstFeeding line", h.talk.text, kesh.afterFirstFeeding[0].text);
expectEq('not sitting under it', h.sitting, false);
await shot('05-first-feeding-talk-not-under-a-sit');
await page.unroute('**/api/writ/feed');
for (let i = 0; i < 20 && (await holding()).talk !== null; i++) {
  await page.keyboard.press('KeyE');
  await sleep(250);
}
await until((x) => x.talk === null, 'the talk box closed');

// 5. The sit, an away card waiting again.
console.log('the sit:');
if ((await holding()).writPanel === null) await useAt(postUse, 'the post');
await until((x) => x.writPanel !== null && x.writPanel.state !== '', 'the Writ panel');
cli('holding:away', '2');
at = await controlsAt();
await page.evaluate(() => {
  window.__iot.holdingScene().time.timeScale = 0.1;
});
await clickButton('SLEEP');
await until((x) => x.sitting && x.writPanel === null, 'the Kindled at the post', 50, 10);
await hudDuring('sitting', at);
await shot('06-sit-chip-clicked-no-card');
await page.evaluate(() => {
  window.__iot.holdingScene().time.timeScale = 1;
});
let asleep = null;
for (let i = 0; i < 200 && !asleep; i++) {
  asleep = await sleeping();
  if (!asleep) await sleep(30);
}
if (!asleep) throw new Error(`the sleep screen never came (${(await scenes()).join()})`);
expectEq('the sleep screen follows the sit', (await scenes()).includes('holding'), false);
await waitScene('account');
expectEq('logged out', await page.evaluate(async () => (await fetch('/api/me')).status), 401);
// Logged in again: the action the chip was clicked over is still running.
const after = await page.evaluate(
  async ({ username, password }) => {
    await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
    const res = await fetch('/api/holding');
    return res.ok ? ((await res.json()).activity?.stationId ?? null) : `status ${res.status}`;
  },
  { username, password },
);
expectEq('after the sleep the action is still running on the server', after, 'stone-outcrop');
expectEq('two stops sent in all, both outside the seal and the sit', stops, 2);

await browser.close();
console.log(`done: ${OUT}`);
