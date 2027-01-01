#!/usr/bin/env node
/**
 * #617 (docs/screenshots/617): what closes the While you were away card, played once in a browser on the holding
 * (GAME DESIGN's ruling on #616: only a new press or a new push of the left stick from rest, and the press that
 * closes it does nothing else). Keyboard, mouse and a scripted pad on a desktop page, 1280 x 720.
 *
 * The card is raised under a session that is already playing: `holding:away <username> 2` moves the Kindled's
 * clocks back two hours in the dev server's database (the server's own CLI hook; no rule or game data changes), and
 * the scene's next heartbeat (`refresh()`, called here instead of waited for) brings the card with its answer.
 *
 * 1. E beside the stone outcrop: the card up, E closes it and opens nothing; a second E opens the outcrop's panel.
 * 2. A held key's auto-repeat: Z (bound to nothing, so Phaser has no key object for it and passes its repeats on)
 *    held as the card opens, repeating, then released: the card stays. Z pressed anew closes it.
 * 3. Walking under the card: D held (the Kindled walks right), the card opens and the Kindled stands; D's repeats
 *    leave the card up; Z pressed closes it, and D, still held, walks the Kindled on.
 * 4. The left stick (a scripted pad): pushed right as the card opens and held, swung to down, the card stays;
 *    centred, it stays; pushed again, it closes. Then at rest as the card opens: the first push closes it.
 * 5. The mouse: its left button held as the card opens and then released, the card stays; a click closes it.
 * 6. Touch, on an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3; the fingers of
 *    tools/lib/touch-fingers.mjs), the same account logged in again: beside the outcrop with the card up, a tap on
 *    the outcrop closes the card and opens nothing (a second tap there opens its panel); a finger held down as the
 *    card opens and then lifted leaves it up, and a tap closes it.
 *
 * Each shot is taken before its check, so a run on code without the rule still leaves the picture and then fails.
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with `DATABASE_URL`: the CLI hook writes to its database).
 *
 *   node tools/screenshots-617.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-617` (git-ignored; tools/lib/shots-dir.mjs), never
 * to `docs/screenshots/617`: the shots there are the task's record.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { accountFor, NAMED_ISLAND, openAccount } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { activeScenes, labelAt } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';
import { touchFingers } from './lib/touch-fingers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const STATION = 'stone-outcrop';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function expectEq(what, got, want) {
  if (got !== want) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  console.log(`  ok: ${what}`);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
// The page the helpers below read: the desktop's, then the phone's (part 6).
let page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

async function waitScene(key, tries = 150) {
  for (let i = 0; i < tries; i++) {
    if ((await activeScenes(page)).includes(key)) return;
    await sleep(100);
  }
  throw new Error(`scene ${key} never started (active: ${(await activeScenes(page)).join(', ')})`);
}
async function shot(name, settle = 300) {
  await sleep(settle);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}
const frames = (n) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(n);
      }),
    n,
  );
/** The holding as the script reads it: the card, the open panel, the prompt, where the Kindled stands (sim px). */
const holding = () =>
  page.evaluate(() => {
    const h = window.__iot.holding();
    return h && { away: h.away !== null, panel: h.panel, promptLabel: h.promptLabel, answered: h.response !== null, walking: h.walking, touch: h.touch.shown, x: h.state.x, y: h.state.y };
  });
async function until(pred, what, tries = 150, every = 50) {
  let h;
  for (let i = 0; i < tries; i++) {
    h = await holding();
    if (h && pred(h)) return h;
    await sleep(every);
  }
  throw new Error(`never: ${what} (${JSON.stringify(h)})`);
}
const api = (route) =>
  page.evaluate(async (route) => {
    const res = await fetch(route);
    return { status: res.status, body: res.status === 200 ? await res.json() : null };
  }, route);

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
    if (Math.hypot(h.x - x, h.y - y) < 4) break;
    await sleep(50);
  }
  await page.evaluate(() => {
    window.__iot.holdingScene().session.inputSource = null;
  });
  await sleep(200);
}

/** A pad the page reads: axes and buttons the script sets. */
const addPad = () =>
  page.evaluate(() => {
    const pad = {
      id: '617 pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
      timestamp: 0,
    };
    window.__pad617 = pad;
    navigator.getGamepads = () => [pad];
  });
const removePad = () =>
  page.evaluate(() => {
    navigator.getGamepads = () => [];
  });
/** The left stick, for at least a few drawn frames. */
async function stick(x, y) {
  await page.evaluate(
    ({ x, y }) => {
      window.__pad617.axes[0] = x;
      window.__pad617.axes[1] = y;
    },
    { x, y },
  );
  await frames(6);
}

const account = accountFor('away');
const cli = (script, ...args) => {
  const out = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', script, '--', account.username, ...args], { cwd: ROOT, encoding: 'utf8' });
  console.log(`  ${script} ${args.join(' ')}: ${out.trim().split('\n').at(-1)}`);
};
/** Two hours away under the open holding, and the heartbeat that brings the card. */
async function raiseCard() {
  // The dismissal of the card before this one has reached the server.
  for (let i = 0; i < 100 && (await api('/api/holding')).body?.away !== null; i++) await sleep(100);
  cli('holding:away', '2');
  await page.evaluate(() => {
    window.__iot.holdingScene().refresh();
  });
  await until((h) => h.away, 'the away card');
  await frames(3);
}
/** The card has been up for `ms` and is still up. */
async function staysUp(what, ms = 700) {
  await sleep(ms);
  expectEq(what, (await holding()).away, true);
}

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const centre = (p) => ({ x: (p.col + 0.5) * 16, y: (p.row + 0.5) * 16 });
const part = layout.stations.find((s) => s.id === STATION).parts[0];
const outcropUse = centre(part.interact);
/** The middle of the outcrop's prop (sim px): a tap there is a Use of it. */
const outcropProp = { x: (part.rect.col + part.rect.cols / 2) * 16, y: (part.rect.row + part.rect.rows / 2) * 16 };
/** A point of the world (sim px) on the page, through the holding's projection. */
const simToPage = (sim) =>
  page.evaluate((sim) => {
    const s = window.__iot.holdingScene();
    const ui = s.toUi(sim.x, sim.y);
    const z = s.uiZoom();
    const c = s.game.canvas;
    const r = c.getBoundingClientRect();
    return { x: r.left + (ui.x * z * r.width) / c.width, y: r.top + (ui.y * z * r.height) / c.height };
  }, sim);

console.log('the holding:');
await page.goto(BASE);
await waitScene('account');
// The outcrop worked, so the time away makes something and the card has its lines.
await openAccount(page, account, [...NAMED_ISLAND, { url: '/api/holding/work', body: { stationId: STATION }, status: 200 }]);
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((h) => h.answered, 'the holding answered');
await sleep(500);
expectEq('no card on a holding just opened', (await holding()).away, false);
/** Where the Kindled starts: open ground, with room to walk. */
const home = await holding();

// 1. E beside the outcrop.
console.log('E beside the outcrop, the card up:');
await walkTo(outcropUse.x, outcropUse.y);
await until((h) => h.promptLabel === 'USE', 'the USE prompt at the outcrop');
await raiseCard();
await shot('01-card-up-beside-the-outcrop');
await page.keyboard.press('KeyE');
await until((h) => !h.away, 'the card closed on E');
// Long enough for a Use to be played: it opens the panel on the frame the card closes, or the next tick.
await sleep(600);
await shot('02-e-closed-the-card', 0);
expectEq('E closed the card and opened nothing', (await holding()).panel, null);
expectEq('the prompt is back', (await holding()).promptLabel, 'USE');
await page.keyboard.press('KeyE');
await until((h) => h.panel === STATION, "a second E opens the outcrop's panel");
await shot('03-second-e-opens-the-panel');
console.log("  ok: a second E opened the outcrop's panel");
await page.keyboard.press('Escape');
await until((h) => h.panel === null, 'the panel closed');

// 2. A held key's auto-repeat. Playwright's second `down` of a key already down is a keydown with `repeat: true`.
console.log("a held key's repeat (Z):");
await page.keyboard.down('KeyZ');
await raiseCard();
for (let i = 0; i < 8; i++) {
  await page.keyboard.down('KeyZ');
  await sleep(40);
}
await sleep(300);
await shot('04-z-held-and-repeating-card-up', 0);
expectEq('Z held as the card opened, repeating: the card stays', (await holding()).away, true);
await page.keyboard.up('KeyZ');
await staysUp("Z's release: the card stays", 400);
await page.keyboard.press('KeyZ');
await until((h) => !h.away, 'the card closed on a new press of Z');
console.log('  ok: a new press of Z closed it');

// 3. Walking under the card.
console.log('walking (D held) as the card opens:');
// Back from the outcrop to open ground first, so there is room to walk right.
await walkTo(home.x, home.y);
const start = await holding();
await page.keyboard.down('KeyD');
await until((h) => h.x > start.x + 4, 'the Kindled walks right on D');
await raiseCard();
let h = await holding();
for (let i = 0; i < 8; i++) {
  await page.keyboard.down('KeyD');
  await sleep(40);
}
await sleep(300);
await shot('05-d-held-card-up-kindled-stands', 0);
let now = await holding();
expectEq('D held and repeating: the card stays', now.away, true);
expectEq('the Kindled stands still under the card', `${now.x},${now.y}`, `${h.x},${h.y}`);
await page.keyboard.press('KeyZ');
await until((x) => !x.away, 'the card closed on Z');
h = await holding();
await sleep(400);
now = await holding();
await page.keyboard.up('KeyD');
// Walks on, or stands against a wall it has reached: either way the direction is read again; say which.
console.log(`  D still held after the card went: x ${h.x.toFixed(1)} -> ${now.x.toFixed(1)}`);
expectEq('D, still held once the card has gone, walks the Kindled on', now.x > h.x, true);

// 4. The left stick.
console.log('the left stick:');
await walkTo(outcropUse.x, outcropUse.y);
await addPad();
await frames(3);
await stick(0.9, 0);
await raiseCard();
await sleep(400);
await shot('06-stick-pushed-as-the-card-opened', 0);
expectEq('pushed right as the card opened and held: the card stays', (await holding()).away, true);
await stick(0.7, 0.7);
await stick(0, 0.9);
await staysUp('swung round to down without coming to rest: the card stays', 300);
await stick(0.2, 0.1);
await staysUp('centred: the card stays', 300);
await stick(0, -0.9);
await until((x) => !x.away, 'the card closed on a push from rest');
console.log('  ok: centred, then pushed: it closed');
await stick(0, 0);
await raiseCard();
await staysUp('at rest as the card opened: the card stays', 300);
await stick(-0.9, 0);
await until((x) => !x.away, 'the card closed on the first push');
console.log('  ok: at rest as it opened, the first push closed it');
await stick(0, 0);
await removePad();
await frames(3);

// 5. The mouse.
console.log('the mouse:');
// Bare ground between the plots, above where the card opens: off the HUD (a press on the chip would stop the action).
const GROUND = { x: 450, y: 200 };
await page.mouse.move(GROUND.x, GROUND.y);
await page.mouse.down();
await raiseCard();
await staysUp('the left button held as the card opened: the card stays', 400);
await page.mouse.up();
await staysUp("the button's release: the card stays", 400);
await shot('07-mouse-released-card-up', 0);
await page.mouse.click(GROUND.x, GROUND.y);
await until((x) => !x.away, 'the card closed on a click');
await sleep(400);
expectEq('the action the Kindled was on is still running (the held press was on the ground)', (await api('/api/holding')).body?.activity?.stationId, STATION);
expectEq('the click that closed the card opened nothing', (await holding()).panel, null);
await shot('08-click-closed-the-card', 0);
await context.close();

// 6. Touch: an emulated phone, the same account.
console.log('touch (an emulated phone):');
const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
page = await phone.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
const { down, up, tap } = touchFingers(page, await phone.newCDPSession(page));
await page.goto(BASE);
await waitScene('account');
await openAccount(page, { username: account.username, reuse: true });
await page.reload();
await waitScene('start');
await tap({ x: 20, y: 20 });
const toHolding = await labelAt(page, 'start', 'HOLDING');
if (!toHolding) throw new Error('the start screen has no HOLDING');
await tap(toHolding);
await waitScene('holding');
await until((x) => x.answered && x.touch, 'the holding answered, the touch layer up');
await sleep(500);
expectEq('no card on logging in again at once', (await holding()).away, false);
await walkTo(outcropUse.x, outcropUse.y);
await until((x) => x.promptLabel === 'USE', 'the USE prompt at the outcrop');
await raiseCard();
await shot('10-phone-card-up-beside-the-outcrop');
// A tap on the outcrop, in reach: without the card it is a Use and opens the panel at once.
await tap(await simToPage(outcropProp));
await until((x) => !x.away, 'the card closed on a tap');
await sleep(600);
await shot('11-phone-tap-closed-the-card', 0);
h = await holding();
expectEq('the tap on the outcrop closed the card and opened nothing', h.panel, null);
expectEq('and started no walk', h.walking, false);
await tap(await simToPage(outcropProp));
await until((x) => x.panel === STATION, "a second tap on the outcrop opens its panel");
console.log("  ok: a second tap there opened the outcrop's panel");
await tap({ x: 420, y: 60 });
await until((x) => x.panel === null, 'the panel closed by a tap outside');
// A finger already down as the card opens, on bare ground left of the middle (the stick's side).
await down(1, { x: 200, y: 250 });
await raiseCard();
await staysUp('a finger held down as the card opened: the card stays', 400);
await up(1);
await staysUp("the finger's lift: the card stays", 400);
await shot('12-phone-finger-lifted-card-up', 0);
await tap({ x: 200, y: 250 });
await until((x) => !x.away, 'the card closed on a tap');
await sleep(400);
h = await holding();
expectEq('the tap that closed the card started no walk and opened nothing', `${h.walking},${h.panel}`, 'false,null');

await browser.close();
console.log(`done: ${OUT}`);
