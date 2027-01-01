#!/usr/bin/env node
/**
 * #628 (docs/screenshots/628): #625's two changes played once in a browser, on the build with them and on the build
 * before them. Until now both rested on tests under the Phaser stand-in.
 *
 * A. The start screen while LOG OUT waits. `POST /api/logout` is held on its way in the browser (a server that does
 *    not answer), LOG OUT is clicked, and then each other way off the screen is pressed, each on a freshly opened
 *    start screen: the four buttons by click, their keys, and the pad (Cross, Options, Triangle, Square, the
 *    inventory binding's Touchpad and View). What scenes are up after each press is read. Then the held request is
 *    dropped unanswered (the session's cookie stays good) and the page is opened again for the next way.
 * B. The waiting line: LOG OUT clicked, the other three buttons and START RUN (at 3 s) clicked under it, and the
 *    frame on which the note line first reads "Still waiting for the server." is timed from the LOG OUT click. The
 *    request is then let through: the server's own answer opens the sign-in form.
 * C. START RUN first: `POST /api/run/start` is held too. START RUN is clicked, LOG OUT 3 s later, then the run's
 *    start is let through (the server starts the run) and what the screen does with that answer is read; the
 *    waiting line is timed from both clicks.
 * D. The waiting line across a pause under the portrait line (an emulated phone, 844 x 390): LOG OUT tapped, the
 *    phone turned upright 1.5 s later for 6 s, and the start screen's clock (`time.now`) and its waiting line read
 *    before, under and after the pause.
 * E. The away card under a pad walking on a light tilt (as tools/screenshots-617.mjs raises the card:
 *    `holding:away <username> 2` and the scene's next heartbeat). The left stick at 0.35 walks the Kindled, the
 *    card opens, the stick goes to 0.9; then to rest and to 0.9 again.
 *
 * The third argument says which build the page serves: `with` (the default) or `without` (the client before #625).
 * On `with` the script checks #625's rules and fails on the first that does not hold. On `without` it checks
 * nothing of the rules: it writes down what the old build did, which is the other half of the record. Pictures are
 * named `with-…` and `without-…`.
 *
 * The stack (tools/lib/dev-stack.mjs): without a `baseUrl` the script starts `pnpm dev` itself and stops it; with
 * one, the stack is the caller's. Part E needs the server on Postgres (`DATABASE_URL`: the CLI writes to its
 * database), and the repo it runs `holding:away` from is this one.
 *
 *   node tools/screenshots-628.mjs [outDir] [baseUrl] [with|without]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-628` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { ACCOUNT_PASSWORD, accountFor, NAMED_ISLAND, openAccount } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { devStack } from './lib/dev-stack.mjs';
import { labelAt } from './lib/iot-page.mjs';
import { shotsDir } from './lib/shots-dir.mjs';
import { touchFingers } from './lib/touch-fingers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = shotsDir(process.argv[2], import.meta.url);
const BUILD = process.argv[4] ?? 'with';
if (BUILD !== 'with' && BUILD !== 'without') throw new Error(`the third argument is "with" or "without", not ${JSON.stringify(BUILD)}`);
const WITH = BUILD === 'with';
const WAITING = 'Still waiting for the server.';
/** Past the start screen's arrival guard (controls.json `startGuardMs`, 600): START RUN and LOG OUT by press are taken. */
const PAST_GUARD_MS = 900;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** What was seen, in order: printed, and written beside the pictures as `<build>-seen.json`. */
const seen = [];
const saw = (what, value) => {
  seen.push({ what, value });
  console.log(`  seen: ${what}: ${JSON.stringify(value)}`);
};
let checks = 0;
/** On the build with #625, a rule that must hold; on the build without, only written down. */
function rule(what, got, want) {
  saw(what, got);
  if (!WITH) return;
  checks += 1;
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

mkdirSync(OUT, { recursive: true });
const stack = await devStack(process.argv[3]);
const BASE = stack.base;
let browser;
try {
  browser = await chromium.launch({ executablePath: chromePath() });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  let page = await context.newPage();
  const pageErrors = [];
  const watch = (p) => p.on('pageerror', (e) => pageErrors.push(e.message));
  watch(page);

  /** The scenes running (not paused), but the portrait line's. */
  const running = () => page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key).filter((k) => k !== 'portrait') ?? []);
  /** Every scene that is up (running or paused), but the portrait line's. */
  const up = () => page.evaluate(() => window.__iot?.scenesUp().filter((k) => k !== 'portrait') ?? []);
  async function waitScene(key, tries = 200) {
    for (let i = 0; i < tries; i++) {
      if ((await running()).includes(key)) return;
      await sleep(100);
    }
    throw new Error(`scene ${key} never started (running: ${(await running()).join(', ')})`);
  }
  async function shot(name) {
    await page.screenshot({ path: join(OUT, `${BUILD}-${name}.png`) });
    console.log(`  ${BUILD}-${name}.png`);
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
  /** The start screen as it stands: its note line, whether that is the waiting line, its clock, whether it is paused. */
  const startNow = () =>
    page.evaluate(() => {
      const g = window.__iot.game;
      const s = g.scene.getScene('start');
      return { note: s.weaponNote?.text ?? '', waitingShown: s.waitingShown === true, now: s.time.now, paused: g.scene.isPaused('start'), at: performance.now() };
    });
  /** Hold every request to `path` on its way: `asked` resolves with the first one, `routes` has them all. */
  async function hold(path) {
    const h = { path, routes: [], asked: null };
    let first;
    h.asked = new Promise((r) => {
      first = r;
    });
    await page.route(`**${path}`, (route) => {
      h.routes.push(route);
      first();
    });
    return h;
  }
  /** Drop what was held, unanswered (the client reads no answer; the server never saw it), and stop holding. */
  async function dropHeld(h) {
    for (const r of h.routes.splice(0)) await r.abort().catch(() => undefined);
    await page.unroute(`**${h.path}`);
  }
  /** Let what was held through to the server, and stop holding. */
  async function letThrough(h) {
    for (const r of h.routes.splice(0)) await r.continue().catch(() => undefined);
    await page.unroute(`**${h.path}`);
  }
  async function click(word) {
    const at = await labelAt(page, 'start', word);
    if (!at) throw new Error(`the start screen has no ${word}`);
    await page.mouse.click(at.x, at.y);
    return at;
  }
  /** A pad the page reads, no button down. */
  const addPad = () =>
    page.evaluate(() => {
      const pad = {
        id: '628 pad',
        index: 0,
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })),
        timestamp: 0,
      };
      window.__pad628 = pad;
      navigator.getGamepads = () => [pad];
    });
  /** One pad button, down for a few drawn frames and up again. */
  async function padPress(index) {
    const set = (down) =>
      page.evaluate(
        ({ index, down }) => {
          window.__pad628.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        },
        { index, down },
      );
    await set(true);
    await frames(4);
    await set(false);
    await frames(2);
  }
  async function stick(x, y) {
    await page.evaluate(
      ({ x, y }) => {
        window.__pad628.axes[0] = x;
        window.__pad628.axes[1] = y;
      },
      { x, y },
    );
    await frames(6);
  }
  /** The start screen, opened anew and past its arrival guard. */
  async function openStart() {
    await page.goto(BASE);
    await waitScene('start');
    await sleep(PAST_GUARD_MS);
  }
  const login = (username) =>
    page.evaluate(
      async ({ username, password }) => (await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) })).status,
      { username, password: ACCOUNT_PASSWORD },
    );

  // The account of parts A to D.
  console.log(`the build ${BUILD} #625, on ${stack.owner === 'own' ? "the script's own stack" : 'a stack already up'}`);
  const account = accountFor('hold');
  await page.goto(BASE);
  // The first load of a dev stack just started compiles the client: a longer wait, once.
  await waitScene('account', 900);
  await openAccount(page, account, NAMED_ISLAND);

  // A. Each way off the screen, under a LOG OUT that waits.
  console.log('A. the start screen while LOG OUT waits:');
  const WAYS = [
    { way: 'HOLDING clicked', press: () => click('HOLDING') },
    { way: 'START RUN clicked', press: () => click('START RUN') },
    { way: 'INVENTORY clicked', press: () => click('INVENTORY') },
    { way: 'CONTROLS clicked', press: () => click('CONTROLS') },
    { way: 'Enter', press: () => page.keyboard.press('Enter') },
    { way: 'Shift+Enter', press: () => page.keyboard.press('Shift+Enter') },
    { way: 'the controls key (C)', press: () => page.keyboard.press('KeyC') },
    { way: 'the inventory key (I)', press: () => page.keyboard.press('KeyI') },
    { way: 'the pad: Cross', pad: 0 },
    { way: 'the pad: Options', pad: 9 },
    { way: 'the pad: Triangle', pad: 3 },
    { way: 'the pad: Square', pad: 2 },
    { way: 'the pad: the Touchpad (the inventory binding)', pad: 17 },
    { way: 'the pad: View (the inventory binding)', pad: 8 },
  ];
  for (const w of WAYS) {
    await openStart();
    if (w.pad !== undefined) {
      await addPad();
      await frames(3);
    }
    const out = await hold('/api/logout');
    await click('LOG OUT');
    await out.asked;
    await frames(3);
    if (w.pad !== undefined) await padPress(w.pad);
    else await w.press();
    await sleep(700);
    rule(`LOG OUT waits, then ${w.way}: the scenes running`, await running(), ['start']);
    if (w.way === 'HOLDING clicked') await shot('01-log-out-waits-holding-clicked');
    await dropHeld(out);
    await sleep(400);
  }

  // B. The waiting line, and the server's own answer.
  console.log('B. the waiting line under a LOG OUT that waits:');
  await openStart();
  let out = await hold('/api/logout');
  const before = await startNow();
  await click('LOG OUT');
  const t0 = Date.now();
  await out.asked;
  if (WITH) {
    await sleep(1000);
    await click('HOLDING');
    await click('INVENTORY');
    await click('CONTROLS');
    await sleep(Math.max(0, 3000 - (Date.now() - t0)));
    await click('START RUN');
    saw('START RUN clicked this long after LOG OUT (ms)', Date.now() - t0);
    await sleep(300);
    rule('LOG OUT waits, the four buttons clicked over 3 s: the scenes running', await running(), ['start']);
    rule('the note line 3.3 s after LOG OUT', (await startNow()).note, before.note);
    await shot('02-log-out-waits-four-buttons-clicked-3s');
  }
  // On the build without #625 nothing else is clicked here: any of the four leaves the screen (part A), and this
  // part is about the line alone.
  // The frame the line comes, from the click (the page's own clock against Date.now() here: a few ms of slack).
  let shownAfter = null;
  while (Date.now() - t0 < 9500) {
    if ((await startNow()).note === WAITING) {
      shownAfter = Date.now() - t0;
      break;
    }
    await sleep(20);
  }
  saw('the waiting line first read this long after the LOG OUT click (ms; null: not within 9.5 s)', shownAfter);
  if (WITH) {
    checks += 1;
    if (shownAfter === null || shownAfter < 4900 || shownAfter > 5600) throw new Error(`the waiting line came ${shownAfter} ms after LOG OUT, not at 5 s`);
  }
  await shot('03-log-out-waits-the-waiting-line');
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/logout').catch(() => null);
  await letThrough(out);
  const res = await answered;
  saw("the server's answer to the log-out let through", res?.status() ?? null);
  await waitScene('account');
  await sleep(300);
  rule('after the answer: the scenes up', await up(), ['account']);
  await shot('04-log-out-answered-the-form');
  if ((await login(account.username)) !== 200) throw new Error('logging in again failed');

  // C. START RUN first, LOG OUT over it.
  console.log('C. START RUN waits, then LOG OUT:');
  await openStart();
  const run = await hold('/api/run/start');
  out = await hold('/api/logout');
  await click('START RUN');
  const r0 = Date.now();
  await run.asked;
  await sleep(Math.max(0, 3000 - (Date.now() - r0)));
  await click('LOG OUT');
  const l0 = Date.now();
  await out.asked;
  saw('LOG OUT clicked this long after START RUN (ms)', l0 - r0);
  // 5 s after START RUN, 2 s after LOG OUT: the start's line would be due, the log-out's is not.
  await sleep(Math.max(0, 5600 - (Date.now() - r0)));
  rule('5.6 s after START RUN, 2.6 s after LOG OUT: the waiting line shows', (await startNow()).note === WAITING, false);
  // The run's start reaches the server and is answered.
  const started = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/run/start').catch(() => null);
  await letThrough(run);
  saw("the server's answer to the run's start let through", (await started)?.status() ?? null);
  await sleep(800);
  rule("the run's start answered under the waiting LOG OUT: the scenes running", await running(), ['start']);
  await shot('05-start-run-answered-under-log-out');
  if ((await running()).includes('start')) {
    let lineAfter = null;
    while (Date.now() - l0 < 9500) {
      if ((await startNow()).note === WAITING) {
        lineAfter = Date.now() - l0;
        break;
      }
      await sleep(20);
    }
    saw('the waiting line first read this long after the LOG OUT click (ms; null: not within 9.5 s)', lineAfter);
    if (WITH) {
      checks += 1;
      if (lineAfter === null || lineAfter < 4900 || lineAfter > 5600) throw new Error(`the waiting line came ${lineAfter} ms after LOG OUT, not at 5 s`);
    }
    await shot('06-start-run-given-up-the-log-outs-waiting-line');
  }
  await letThrough(out);
  await sleep(1200);
  rule('after the log-out is answered: the scenes up', await up(), ['account']);
  await context.close();

  // D. The waiting line across a pause under the portrait line.
  console.log('D. the waiting line across a pause (an emulated phone):');
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page = await phone.newPage();
  watch(page);
  const { tap } = touchFingers(page, await phone.newCDPSession(page));
  await page.goto(BASE);
  await waitScene('account');
  if ((await login(account.username)) !== 200) throw new Error('logging in on the phone failed');
  await openStart();
  // A first touch on nothing: the device becomes touch, as on a phone in hand.
  await tap({ x: 20, y: 200 });
  out = await hold('/api/logout');
  const toLogOut = await labelAt(page, 'start', 'LOG OUT');
  if (!toLogOut) throw new Error('the start screen has no LOG OUT');
  const atTap = await startNow();
  await tap(toLogOut);
  const p0 = Date.now();
  await out.asked;
  const clock = [];
  const read = async (when) => {
    const s = await startNow();
    clock.push({ when, sinceTapMs: Date.now() - p0, sceneClockSinceTapMs: Math.round(s.now - atTap.now), paused: s.paused, waitingShown: s.waitingShown, note: s.note });
  };
  await sleep(Math.max(0, 1400 - (Date.now() - p0)));
  await read('before the turn');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => window.__iot.game.scene.getScene('portrait')?.blocked === true && window.__iot.game.scene.isPaused('start'), null, { polling: 'raf' });
  await read('upright, just paused');
  await sleep(Math.max(0, 4000 - (Date.now() - p0)));
  await read('upright, 4 s');
  await sleep(Math.max(0, 7000 - (Date.now() - p0)));
  await read('upright, 7 s (2 s past the wait)');
  await shot('07-phone-upright-log-out-waits-under-the-line');
  await page.setViewportSize({ width: 844, height: 390 });
  // The first frames back: read as soon as the scene runs again.
  await page.waitForFunction(() => !window.__iot.game.scene.isPaused('start') && window.__iot.game.scene.isActive('start'), null, { polling: 'raf' });
  await frames(2);
  await read('turned back, two frames on');
  await sleep(500);
  await read('turned back, half a second on');
  await shot('08-phone-turned-back-the-waiting-line');
  for (const c of clock) saw(`the start screen's clock, ${c.when}`, c);
  const under = clock.filter((c) => c.when.startsWith('upright'));
  const back = clock.find((c) => c.when === 'turned back, two frames on');
  saw("the scene's clock under the pause: stood still", under.every((c) => c.sceneClockSinceTapMs === under[0].sceneClockSinceTapMs));
  saw("the scene's clock on the first frames back, less the time since the tap (ms; near 0: it jumped over the pause)", back.sceneClockSinceTapMs - back.sinceTapMs);
  await dropHeld(out);
  await sleep(600);
  saw('the held log-out dropped: the scenes up', await up());
  await phone.close();

  // E. The away card under a pad walking on a light tilt.
  console.log('E. the away card under a pad on a light tilt:');
  const desk = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  page = await desk.newPage();
  watch(page);
  const away = accountFor('tilt');
  const holding = () =>
    page.evaluate(() => {
      const h = window.__iot.holding();
      return h && { away: h.away !== null, answered: h.response !== null, x: h.state.x, y: h.state.y, gait: h.state.gait };
    });
  async function until(pred, what, tries = 200, every = 50) {
    let h;
    for (let i = 0; i < tries; i++) {
      h = await holding();
      if (h && pred(h)) return h;
      await sleep(every);
    }
    throw new Error(`never: ${what} (${JSON.stringify(h)})`);
  }
  const holdingApi = () =>
    page.evaluate(async () => {
      const r = await fetch('/api/holding');
      return r.status === 200 ? await r.json() : null;
    });
  async function raiseCard() {
    for (let i = 0; i < 100 && (await holdingApi())?.away !== null; i++) await sleep(100);
    const line = execFileSync('pnpm', ['--silent', '--filter', '@iot/server', 'holding:away', '--', away.username, '2'], { cwd: ROOT, encoding: 'utf8' });
    console.log(`  holding:away 2: ${line.trim().split('\n').at(-1)}`);
    await page.evaluate(() => {
      window.__iot.holdingScene().refresh();
    });
    await until((h) => h.away, 'the away card');
    await frames(3);
  }
  await page.goto(BASE);
  await waitScene('account');
  // The outcrop worked, so the time away makes something and the card has its lines.
  await openAccount(page, away, [...NAMED_ISLAND, { url: '/api/holding/work', body: { stationId: 'stone-outcrop' }, status: 200 }]);
  await page.goto(BASE);
  await waitScene('start');
  await page.keyboard.press('Enter');
  await waitScene('holding');
  await until((h) => h.answered, 'the holding answered');
  await sleep(500);
  await addPad();
  await frames(3);
  // A light tilt to the right of where the Kindled starts (open ground; holding.md's own example, 0.35): past the
  // walk's deadzone (0.2), short of the menus' threshold (0.5). The push is 0.9.
  const TILT = { x: 0.35, y: 0 };
  const PUSH = { x: 0.9, y: 0 };
  saw('the light tilt and the push (left stick x, y)', { tilt: TILT, push: PUSH });
  const from = await holding();
  await stick(TILT.x, TILT.y);
  const walking = await until((h) => Math.hypot(h.x - from.x, h.y - from.y) > 6, 'the Kindled walks on the light tilt');
  saw('on the light tilt the Kindled walks (sim px moved, his gait)', { moved: Number(Math.hypot(walking.x - from.x, walking.y - from.y).toFixed(1)), gait: walking.gait });
  await raiseCard();
  await sleep(400);
  const stood = await holding();
  await sleep(400);
  const still = await holding();
  saw('the card up under the light tilt: the card, and whether the Kindled stands', { card: still.away, stands: still.x === stood.x && still.y === stood.y });
  await shot('09-card-up-under-a-light-tilt');
  await stick(PUSH.x, PUSH.y);
  await sleep(600);
  const pushed = await holding();
  rule('walking on the light tilt as the card opened, then pushed to 0.9: the card is still up', pushed.away, true);
  await shot('10-pushed-harder-from-the-light-tilt');
  if (pushed.away) {
    await stick(0, 0);
    await sleep(400);
    rule('the stick let go to rest: the card is still up', (await holding()).away, true);
    await stick(PUSH.x, PUSH.y);
    await until((h) => !h.away, 'the card closed on a push from rest');
    saw('rest, then a push: the card closed', true);
    await sleep(300);
    await shot('11-rest-then-a-push-closed-the-card');
  } else {
    // The old build closed it on the harder push. Shown once more from rest, so both builds have the second half.
    await stick(0, 0);
    await raiseCard();
    await sleep(400);
    saw('a new card, the stick at rest: the card is up', (await holding()).away);
    await stick(PUSH.x, PUSH.y);
    await until((h) => !h.away, 'the card closed on a push from rest');
    saw('rest, then a push: the card closed', true);
  }
  await stick(0, 0);
  await desk.close();

  saw('page errors over the whole play', pageErrors);
  writeFileSync(join(OUT, `${BUILD}-seen.json`), `${JSON.stringify(seen, null, 2)}\n`);
  console.log(`done: ${OUT} (${WITH ? `${checks} rules held` : 'the build without #625: nothing checked, everything written down'})`);
} finally {
  await browser?.close();
  await stack.stop();
}
