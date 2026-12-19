#!/usr/bin/env node
/**
 * #351 (docs/screenshots/351): the pad and key menu fixes, checked end to end and shot for David and ART. A new
 * account and Kindled land on the start screen; what the script does there follows the server's encounter picker
 * (`pnpm dev` has it on; `ENCOUNTER_PICKER=0` turns it off, as staging has it), so run it once against each to get
 * both sets:
 *
 * - **The hint lines** (`start-keys-picker-<on|off>.png`, `start-pad-picker-<on|off>.png`): on the keyboard the
 *   second line names "< > encounter" only with the picker on; on the pad the first line reads Left/Right as
 *   "encounter" with the picker on and as "items" with it off. The script reads the lines' words and fails unless
 *   they say so.
 * - **The widest panel** (`start-pad-left-stick-picker-<on|off>.png`, #375): the pad's "Left-stick aim" preset has
 *   the longest first line. Every start shot fails unless the panel keeps 4 UI px of floor from the blade of the
 *   Kindled on the shore (docs/design/readability.md section 5).
 * - **The arrows** (picker on): the Right arrow steps the ENCOUNTER row, the Left arrow steps it back, and no run
 *   starts. With the picker off they change nothing.
 * - **A refused start** (picker on; `start-refused.png`): the start names an encounter the server's tuning has not,
 *   a real `400`. The start screen stays, shows the server's line under the weapon's name and no run plays; the
 *   picker is still on, so the row stays.
 * - **The Name screen** (`name-keys.png`, `name-pad.png`): the Kindled walks to the Writ post and Use opens the Name
 *   screen. On the keyboard SLEEP has no glyph; with a fake standard-mapping DualSense as the device the Triangle
 *   glyph stands beside SLEEP. Circle closes the screen and does not sleep; reopened, Triangle sleeps (the sleep
 *   screen shows).
 *
 * `start-refused-picker-turned-off.png` is not this script's: it was made once by hand for #351, the real case of
 * docs/design/combat.md §9 "Turned off under an open page" (a page opened against a server with the picker on,
 * stepped to `nutshells`; the server restarted on the same database with `ENCOUNTER_PICKER=0`; START RUN). The line
 * shows, the row and the arrows' hint are gone, and the next START RUN played `cave` and was counted.
 *
 * The page is 960 x 540 at 2 device px per CSS px, so one UI px is 4 device px in every shot.
 *
 * Needs the dev stack (`pnpm dev`; PGlite will do).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-351.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-351` (git-ignored), never to
 * `docs/screenshots/351`: its shots there are #351's record (`start-refused.png` shows the row of that day), and a plain
 * rerun must not overwrite them (#483). To replace the record on purpose, name that folder.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n = 2) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
async function shot(name) {
  await frames(4);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}
const waitFor = (fn, what, arg) =>
  page.waitForFunction(fn, arg, { timeout: 30000 }).catch(() => {
    throw new Error(`never: ${what}`);
  });

/** The start screen as the playtests read it: the device, the row, the refusal, and the two hint lines' words. */
const start = () =>
  page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('start');
    const words = (row) => row.container.list.map((o) => o.text ?? `[${o.frame?.name ?? '?'}]`).join(' ');
    return {
      active: window.__iot.game.scene.isActive('start'),
      run: window.__iot.scene() !== null,
      device: window.__iot.device(),
      encounter: s.encounter,
      refusal: s.startRefusal,
      note: s.weaponNote?.text ?? null,
      lines: s.hintRows.map(words),
      // The hint panel's left and right edges (UI px): the widest line and 6 px of padding each side.
      panel: [Math.min(...s.hintRows.map((r) => r.container.x)) - 6, Math.max(...s.hintRows.map((r) => r.container.x + r.width)) + 6],
    };
  });
/**
 * The hint panel stays on the screen and keeps ART's 4 UI px of floor from the blade of the Kindled on the shore
 * (#375, docs/design/readability.md section 5). Where the Kindled stands and how far its blade reaches are the
 * client's own numbers, read from its source.
 */
const startHints = readFileSync(join(ROOT, 'apps/client/src/render/startHints.ts'), 'utf8');
const constant = (name) => {
  const m = new RegExp(`export const ${name} = (\\d+);`).exec(startHints);
  if (!m) throw new Error(`no ${name} in apps/client/src/render/startHints.ts`);
  return Number(m[1]);
};
const BLADE_END = constant('START_KINDLED_X') + constant('KINDLED_BLADE_REACH_EAST');
const CLEARANCE = constant('START_BLADE_CLEARANCE');
const fits = (s) => {
  const [left, right] = s.panel;
  if (right > 478) throw new Error(`the hint panel spans x ${left}..${right} of 480: it leaves the screen`);
  if (left - BLADE_END < CLEARANCE) throw new Error(`the hint panel starts at x ${left}, ${left - BLADE_END} px from the Kindled's blade (it ends before x ${BLADE_END}); the rule is ${CLEARANCE}`);
  console.log(`  the hint panel spans x ${left}..${right} of 480, ${left - BLADE_END} px from the blade`);
};

const PAD = () => {
  const pad = {
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
  };
  window.__pad = pad;
  window.__realPads = navigator.getGamepads.bind(navigator);
  navigator.getGamepads = () => [pad];
};
const padTap = async (i) => {
  for (const down of [true, false]) {
    await page.evaluate(({ i, down }) => Object.assign(window.__pad.buttons[i], { pressed: down, touched: down, value: down ? 1 : 0 }), { i, down });
    await frames(3);
  }
};
const padOff = () =>
  page.evaluate(() => {
    navigator.getGamepads = window.__realPads;
  });

const holding = () => page.evaluate(() => window.__iot.holding());
async function untilHolding(pred, what) {
  for (let i = 0; i < 150; i++) {
    const h = await holding();
    if (h && pred(h)) return h;
    await sleep(100);
  }
  throw new Error(`never: ${what}`);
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
  for (let i = 0; i < 200; i++) {
    const at = await page.evaluate(() => {
      const s = window.__iot.holdingScene().session.position();
      return { x: s.x, y: s.y };
    });
    if (Math.hypot(at.x - x, at.y - y) < 4) break;
    await sleep(50);
  }
  await page.evaluate(() => {
    window.__iot.holdingScene().session.inputSource = null;
  });
  await sleep(200);
}
const controls = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/controls.json'), 'utf8'));
const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const use = layout.stations.find((s) => s.id === 'writ-post').parts[0].interact;
const postUse = { x: (use.col + 0.5) * 16, y: (use.row + 0.5) * 16 };
async function openNameScreen() {
  await walkTo(postUse.x, postUse.y);
  await untilHolding((h) => h.prompt, 'the USE prompt at the post');
  await page.keyboard.press('KeyE');
  return untilHolding((h) => h.nameScreen !== null, 'the Name screen');
}

try {
  await page.goto(BASE);
  await waitFor(() => window.__iot?.game.scene.isActive('account'), 'the account screen');
  const setup = await page.evaluate(
    async ({ username, password }) => {
      const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const reg = await post('/api/register', { username, password });
      const k = await post('/api/kindled', { name: 'Iltani', remembrance: 'tide' });
      return [reg.status, k.status];
    },
    { username: `menu${Date.now() % 100000}`, password: 'correct horse battery' },
  );
  if (setup.join() !== '201,201') throw new Error(`setup failed: ${setup.join()}`);
  await page.reload();
  await waitFor(() => window.__iot?.game.scene.isActive('start'), 'the start screen');
  // The picker's answer (the server's /health), then a moment for the row.
  await page.evaluate(() => window.__iot.encounterPicker());
  await sleep(1000);
  const picker = await page.evaluate(() => window.__iot.encounterPicker());
  const tag = picker ? 'on' : 'off';
  console.log(`the start screen, the server's encounter picker ${tag}:`);

  // The keyboard's hint lines.
  await page.keyboard.press('Shift');
  await frames();
  let s = await start();
  if (s.device !== 'keyboard') throw new Error(`the device is ${s.device}, expected the keyboard`);
  if ((s.encounter !== null) !== picker) throw new Error(`the picker is ${tag} and the ENCOUNTER row is ${s.encounter === null ? 'not drawn' : 'drawn'}`);
  console.log(`  keys: ${s.lines[1]}`);
  if (s.lines[1].includes('< > encounter') !== picker) throw new Error(`the key hint line ${picker ? 'does not name' : 'names'} the arrows with the picker ${tag}`);
  fits(s);
  await shot(`start-keys-picker-${tag}`);

  // The arrows: NEXT and back with the picker on, nothing with it off; never a run.
  const first = s.encounter;
  await page.keyboard.press('ArrowRight');
  await frames();
  const stepped = (await start()).encounter;
  if (picker && stepped === first) throw new Error(`the Right arrow left the encounter on ${first}`);
  if (!picker && stepped !== null) throw new Error('the Right arrow did something with the picker off');
  await page.keyboard.press('ArrowLeft');
  await frames();
  s = await start();
  if (s.encounter !== first) throw new Error(`the Left arrow did not step back to ${first}`);
  if (!s.active || s.run) throw new Error('the arrows left the start screen or started a run');
  console.log(picker ? `  the arrows stepped ${first} > ${stepped} > ${first}` : '  the arrows did nothing');

  // The pad's hint lines.
  await page.evaluate(PAD);
  await frames();
  await padTap(12); // D-pad up: read by nothing here, and makes the pad the device.
  s = await start();
  if (s.device !== 'gamepad') throw new Error(`the device is ${s.device}, expected the pad`);
  console.log(`  pad: ${s.lines[0]}`);
  const want = picker ? /\[ps_dpad_left\] \[ps_dpad_right\] encounter {2}·/ : /\[ps_dpad_left\] \[ps_dpad_right\] items {2}·/;
  if (!want.test(s.lines[0])) throw new Error(`the pad's first hint line does not read Left/Right as "${picker ? 'encounter' : 'items'}" with the picker ${tag}`);
  if (s.lines[0].includes(picker ? 'items' : 'encounter')) throw new Error(`the pad's first hint line still says "${picker ? 'items' : 'encounter'}"`);
  fits(s);
  await shot(`start-pad-picker-${tag}`);
  await padOff();

  // The widest panel the screen has (#375): the pad's "Left-stick aim" preset, chosen as the controls screen
  // remembers it. The Kindled's place is set by this one.
  const PRESET_KEY = 'iot.controls.preset';
  const reopen = async () => {
    await page.reload();
    await waitFor(() => window.__iot?.game.scene.isActive('start'), 'the start screen');
    await page.evaluate(() => window.__iot.encounterPicker());
    await waitFor((on) => (window.__iot.game.scene.getScene('start').encounter !== null) === on, 'the ENCOUNTER row as the picker says', picker);
  };
  await page.evaluate((key) => localStorage.setItem(key, 'left-stick'), PRESET_KEY);
  await reopen();
  await page.evaluate(PAD);
  await frames();
  await padTap(12);
  s = await start();
  if (s.device !== 'gamepad') throw new Error(`the device is ${s.device}, expected the pad`);
  if (!s.lines[0].startsWith('Left-stick aim:')) throw new Error(`the pad's first hint line is not the Left-stick aim preset's: ${s.lines[0]}`);
  console.log(`  pad, Left-stick aim: ${s.lines[0]}`);
  fits(s);
  await shot(`start-pad-left-stick-picker-${tag}`);
  await padOff();
  await page.evaluate((key) => localStorage.removeItem(key), PRESET_KEY);
  await reopen();
  // START RUN by press is guarded for `ui.startGuardMs` after the screen opens (#310): wait it out.
  await sleep(controls.ui.startGuardMs + 200);
  await page.keyboard.press('Shift');
  await frames();

  // A refused start (picker on): a real 400 for an encounter the server's tuning has not.
  if (picker) {
    console.log('a refused start:');
    await page.evaluate(() => {
      const t = window.__iot.tuning.get();
      window.__iot.tuning.set({ ...t, run: { ...t.run, encounter: 'no-such-encounter' } });
    });
    await page.keyboard.press('Shift+Enter');
    await waitFor(() => window.__iot.game.scene.getScene('start').startRefusal !== null, "the refused start's line");
    s = await start();
    if (!s.active || s.run) throw new Error('a refused start left the start screen or played a run');
    if (!s.refusal || s.note !== s.refusal) throw new Error(`the line under the weapon is "${s.note}", the server's was "${s.refusal}"`);
    if (s.encounter === null) throw new Error('a start refused with the picker still on took the ENCOUNTER row away');
    console.log(`  stayed on the start screen: "${s.refusal}"`);
    await shot('start-refused');
    await page.evaluate((encounter) => {
      const t = window.__iot.tuning.get();
      window.__iot.tuning.set({ ...t, run: { ...t.run, encounter } });
    }, first);
  }

  // The Name screen: SLEEP's glyph on the pad, Circle never sleeps, Triangle sleeps.
  console.log('the Name screen:');
  await page.keyboard.press('Enter');
  await waitFor(() => window.__iot.holding()?.response != null, 'the holding');
  await untilHolding((h) => h.lettersLoaded, 'the letter sheet');
  let h = await openNameScreen();
  if (h.nameScreen.sleepGlyph) throw new Error('SLEEP shows a pad glyph on the keyboard');
  await shot('name-keys');
  await page.evaluate(PAD);
  await frames();
  await padTap(12);
  h = await untilHolding((x) => x.nameScreen?.sleepGlyph === true, "SLEEP's glyph with the pad as the device");
  await shot('name-pad');
  await padTap(1); // Circle: closes, never sleeps.
  h = await untilHolding((x) => x.nameScreen === null, 'Circle closed the Name screen');
  await sleep(300);
  if ((await page.evaluate(() => window.__iot.sleeping())) !== null || !(await page.evaluate(() => window.__iot.game.scene.isActive('holding'))))
    throw new Error('Circle on the Name screen slept or left the holding');
  console.log('  Circle closed the screen and did not sleep');
  await padOff();
  await page.keyboard.press('Shift');
  await frames();
  await openNameScreen();
  await page.evaluate(PAD);
  await frames();
  await padTap(3); // Triangle: SLEEP.
  await waitFor(() => window.__iot.sleeping() !== null, 'the sleep screen after Triangle');
  console.log(`  Triangle slept: "${(await page.evaluate(() => window.__iot.sleeping())).line}"`);
} finally {
  await browser.close();
}
