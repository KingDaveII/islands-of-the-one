#!/usr/bin/env node
/**
 * #564 end to end (docs/screenshots/564): ART's three rulings on #560 (docs/design/readability.md §3 and §4), played
 * in a browser at 480 x 270, the smallest frame. A new account and Kindled (Ash) with the island named, Kesh's first
 * word, the north-west plot a sown field, the materials for two pieces in the store, two Rations and three wild
 * slivers in the pack. Then:
 *
 * A. The inventory's pack pane (keys). A slot key (Q on a Ration) answered 7 s late: the waiting line stands on the
 *    ITEMS row, left-aligned at UI x 130, y 197, muted, clear of "PACK n/20" and of the item slots. The same key with
 *    the request cut off: "Can't reach the server. Try again in a moment." (156 px) in the same place, whole, one row.
 *    A move into the pack answered late: the same place. A move into the store answered late: the store's header,
 *    right-aligned, as before.
 * B. Build mode's list (the mouse). The clay channel built and selected: the list is 222 px. TAKE DOWN held back and
 *    then cut off: at 5 s the waiting line stands in the piece name's row (the name away), the list still 222 and
 *    MOVE and TAKE DOWN where they were; then "Can't reach the server…" takes the row in two rows, the list 233 and
 *    the buttons 11 px lower; both end above the pack button. When the line goes the name is back and the list 222.
 *    With no selection, a build the server refuses (the jars on the standing channel): its two rows under the
 *    divider, the list's padding under the second row.
 * C. TURN and the gear (touch). With the jars' ghost up, the ghost is put on every tile of the field in turn: TURN
 *    meets neither the list (4 px clear) nor the gear's drawn rectangle on any of them. On the tile of
 *    `docs/screenshots/554/13-` TURN now stands left of the ghost; where that place meets the gear too, its right
 *    edge is 4 px left of the gear; it holds its place through two turns. And with touch, MOVE's ghost and a first
 *    tap: "Tap again to build" stands in the selected piece's name row.
 *
 * Every state is checked through the scenes; it fails on the first that is not as described (`SOFT=1` goes on past
 * a failed check). Shots are whole-page. A held-back answer is the server's own, delivered late; a cut-off request
 * never reaches the server (the browser reports a network error, as with the network down).
 *
 * Needs the dev stack running on Postgres (`pnpm dev` with DATABASE_URL set: the grants go through the `inv:grant`
 * CLI).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-564.mjs [outDir] [baseUrl]
 *   ACCOUNT=<username> node tools/screenshots-564.mjs   # on an account an earlier run of this script made (tools/lib/account.mjs)
 *
 * Without an `outDir` the shots go to `test-results/screenshots-564` (git-ignored; tools/lib/shots-dir.mjs).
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
const context = await browser.newContext({ viewport: { width: 480, height: 270 }, hasTouch: true });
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
  await page.mouse.move(200, 150);
  await useAt(plotUse, 'the field');
  await until((x) => x.panel === plot1.id, "the field's panel");
  await clickButton('BUILD HERE');
  await until((x) => x.build !== null, 'build mode open');
  await frames(20);
};

// A new account, or with `ACCOUNT=<username>` the one an earlier run made (tools/lib/account.mjs: the dev server takes
// ten new accounts an hour): that one logs in, has what stands in the field taken down, and is granted nothing more.
const account = accountFor('list');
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
  cli('inv:grant', 'ration', '2', 'pack');
  cli('inv:grant', 'wild-sliver', '3', 'pack');
} else {
  // The first run left the Ration in the Q slot (part A): both item slots are emptied, so Q assigns it again.
  const cleared = await page.evaluate(async () => {
    const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return [(await post('/api/inventory/slot', { slot: 0, itemId: null })).status, (await post('/api/inventory/slot', { slot: 1, itemId: null })).status];
  });
  if (cleared.join() !== '200,200') throw new Error(`emptying the item slots failed: ${cleared.join()}`);
}
await page.reload();
await waitScene('start');
await page.keyboard.press('Enter');
await waitScene('holding');
await until((x) => x.response !== null && x.lettersLoaded && x.plots[0].drawn === 'named', 'the holding answered with the field');
await frames(3);



const apiData = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/api.json'), 'utf8'));
const WAIT_MS = apiData.waitingLineMs;
const LATE_MS = WAIT_MS + 2000;
const WAITING = 'Still waiting for the server.';
const UNREACHABLE = "Can't reach the server. Try again in a moment.";
const TAP_AGAIN = 'Tap again to build';
const piecesOf = (h) => h.response?.plots[0].pieces ?? [];
const expectTrue = (what, ok, detail = '') => expectEq(detail ? `${what} (${detail})` : what, ok, true);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const words = (r) => `x ${r.x}..${r.x + r.w}, y ${r.y}..${r.y + r.h}`;

const click = async (p) => {
  await page.mouse.move(p.x - 12, p.y);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  await frames(4);
};
/** The page point of a button's centre, by its label. */
const buttonAt = async (text) => {
  const at = await page.evaluate(
    new Function(
      'text',
      `${visibleObjects}
      const found = objects.filter((o) => o.type === 'Container' && o.visible).find((c) => c.list.some((child) => child.text === text));
      if (!found) return null;
      const b = found.getBounds();
      return { x: b.centerX, y: b.centerY };`,
    ),
    text,
  );
  if (!at) throw new Error(`no ${text} button`);
  return uiToPage(at.x, at.y);
};
/** The page point of the gear's centre. */
const gear = async () => {
  const g = (await holding()).touch.controls.find((c) => c.id === 'gear');
  return uiToPage(g.cx, g.cy);
};
/** The page point of TURN's centre. */
const turnAt = async () => {
  const q = await page.evaluate(() => {
    const b = window.__iot.holdingScene().build.turnButton;
    return { x: b.container.x + b.width / 2, y: b.container.y + b.height / 2 };
  });
  return uiToPage(q.x, q.y);
};

/** The answer to `path` is the server's own, given to the page `ms` after the request left. */
async function late(path, ms) {
  const seen = { reached: 0, sentAt: 0, path };
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    seen.reached += 1;
    seen.sentAt = Date.now();
    const res = await route.fetch();
    await sleep(Math.max(0, seen.sentAt + ms - Date.now()));
    await route.fulfill({ response: res }).catch(() => undefined);
  });
  return seen;
}

/** The request to `path` never reaches the server: cut off `ms` after it left (a network error, as with the network down). */
async function cutOff(path, ms) {
  const seen = { reached: 0, sentAt: 0, path };
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    seen.reached += 1;
    seen.sentAt = Date.now();
    await sleep(ms);
    await route.abort('failed').catch(() => undefined);
  });
  return seen;
}

async function untilOf(read, pred, what, tries = 100, every = 100) {
  let last;
  for (let i = 0; i < tries; i++) {
    last = await read();
    if (last && pred(last)) return last;
    await sleep(every);
  }
  throw new Error(`never: ${what} (${JSON.stringify(last)})`);
}

// ---------------------------------------------------------------------------------------------------------------
// A. The inventory's pack pane.
console.log("A. the inventory: the pack pane's lines on the ITEMS row");
await page.keyboard.press('KeyI');
await waitScene('inventory');
const inv = () =>
  page.evaluate(() => {
    const s = window.__iot.game.scene.getScene('inventory');
    const box = (t) => ({ x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.width), h: Math.round(t.height) });
    const items = s.children.list.find((o) => o.type === 'BitmapText' && o.text === 'ITEMS');
    return {
      loaded: s.loaded,
      busy: s.busy,
      line: s.refusalText.visible ? s.refusalText.text : '',
      said: s.refusal?.text ?? '',
      pane: s.refusal?.pane ?? null,
      box: box(s.refusalText),
      rows: s.refusalText.getTextBounds(false).lines.lengths.length,
      tint: s.refusalText.tintTopLeft,
      title: s.packTitle.text,
      titleBox: box(s.packTitle),
      itemsBox: items ? box(items) : null,
      // The item slots' zones as laid out (UI px): 20 px squares on the ITEMS row.
      slotBoxes: s.children.list.filter((o) => o.type === 'Zone' && o.width === 20 && o.height === 20).map((z) => ({ x: z.x, y: z.y, w: z.width, h: z.height })),
      focus: s.focus.pane,
      focusIndex: s.focus.index,
      packItems: s.cells.pack.map((c) => c?.itemId ?? null),
      pack: s.inventory.pack.length,
      pager: s.pager.container.visible,
      slots: s.inventory.slots,
    };
  });
await untilOf(inv, (x) => x.loaded && x.pack > 0, 'the inventory loaded with the pack');
let i;
const focusOn = async (itemId) => {
  const at = (await inv()).packItems.indexOf(itemId);
  if (at < 0) throw new Error(`no ${itemId} in the pack`);
  for (let n = 0; n < 12 && (await inv()).focusIndex !== at; n++) {
    const f = (await inv()).focusIndex;
    await page.keyboard.press(Math.floor(f / 5) < Math.floor(at / 5) ? 'ArrowDown' : Math.floor(f / 5) > Math.floor(at / 5) ? 'ArrowUp' : f < at ? 'ArrowRight' : 'ArrowLeft');
    await frames(2);
  }
  const now = await inv();
  expectEq(`the focus is on the ${itemId} in the pack`, `${now.focus},${now.focusIndex === at}`, 'pack,true');
};
/** The pack's line as drawn: where ART put it, and clear of the title and the slots. */
const onItemsRow = async (what, text) => {
  const now = await inv();
  expectEq(`${what}: the line is the pack pane's`, `${now.pane},${now.said}`, `pack,${text}`);
  expectEq(`${what}: left-aligned at UI x 130, y 197`, `${now.box.x},${now.box.y}`, '130,197');
  expectEq(`${what}: level with the word ITEMS`, now.box.y, now.itemsBox?.y);
  expectEq(`${what}: one row`, now.rows, 1);
  expectTrue(`${what}: "${now.title}" is not covered`, !overlap(now.box, now.titleBox), `the title ${words(now.titleBox)}, the line ${words(now.box)}`);
  expectEq(`${what}: two item slots, the line 12 px right of the second`, `${now.slotBoxes.length},${now.box.x - Math.max(...now.slotBoxes.map((z) => z.x + z.w))}`, '2,12');
  expectTrue(`${what}: clear of the slots`, now.slotBoxes.every((z) => !overlap(now.box, z)));
  expectTrue(`${what}: whole on the 480-wide screen`, now.box.x + now.box.w <= 480, `${now.box.w} px wide, to x ${now.box.x + now.box.w}`);
  return now;
};
await focusOn('ration');
let seen = await late('/api/inventory/slot', LATE_MS);
await page.keyboard.press('KeyQ');
await untilOf(inv, (x) => x.line === WAITING, 'the waiting line after the slot key', 400, 20);
console.log(`  the waiting line showed ${Date.now() - seen.sentAt} ms after the slot key`);
await frames(3);
i = await onItemsRow('a slot key answered late', WAITING);
const mutedTint = i.tint;
await shot('01-pack-waiting-line-on-the-items-row');
i = await untilOf(inv, (x) => x.line === '' && !x.busy, 'the answer: the line goes', 200, 25);
expectEq('answered once, the Ration in the slot', `${seen.reached},${i.slots[0]}`, '1,ration');
await page.unroute('**/api/inventory/slot');
// The same key, the request cut off: "Can't reach the server…" in the same place.
await cutOff('/api/inventory/slot', 300);
await page.keyboard.press('KeyQ');
await untilOf(inv, (x) => x.said === UNREACHABLE, '"Can\'t reach the server" after a cut-off slot key', 200, 20);
// Past its two blinks (it holds solid for 2 s).
await untilOf(inv, (x) => x.line === UNREACHABLE, 'the line drawn', 100, 20);
await sleep(450);
await untilOf(inv, (x) => x.line === UNREACHABLE, 'the line solid', 100, 20);
i = await onItemsRow('a cut-off slot key', UNREACHABLE);
expectEq('"Can\'t reach the server…" is 156 px wide', i.box.w, 156);
expectTrue("its ink is the refusal's, not the waiting line's", i.tint !== mutedTint);
await shot('02-pack-cant-reach-the-server-on-the-items-row');
await untilOf(inv, (x) => x.said === '' && !x.busy, 'the line has gone after its life', 200, 25);
await page.unroute('**/api/inventory/slot');
// A move into the store, answered late: the store's header, right-aligned, as before.
await focusOn('wild-sliver');
await late('/api/inventory/move', LATE_MS);
await page.keyboard.press('Enter');
await untilOf(inv, (x) => x.line === WAITING, 'the waiting line after a move into the store', 400, 20);
await frames(3);
i = await inv();
expectEq("a move into the store: the line is the store's", i.pane, 'store');
expectTrue("it is in the store's header row, right-aligned, not on the ITEMS row", i.box.y === i.titleBox.y + 1 && i.box.x > 240, words(i.box));
expectEq('in the same muted ink', i.tint, mutedTint);
await shot('03-store-waiting-line-in-its-header-unchanged');
await untilOf(inv, (x) => x.line === '' && !x.busy, 'the answer: the line goes', 200, 25);
await page.unroute('**/api/inventory/move');
// A move into the pack, answered late: the pack's line again, on the ITEMS row (checked, no shot).
for (let n = 0; n < 8 && (await inv()).focus !== 'store'; n++) {
  await page.keyboard.press('ArrowRight');
  await frames(2);
}
expectEq('the focus is on the store', (await inv()).focus, 'store');
seen = await late('/api/inventory/move', LATE_MS);
await page.keyboard.press('Enter');
await untilOf(inv, (x) => x.line === WAITING, 'the waiting line after a move into the pack', 400, 20);
await frames(3);
await onItemsRow('a move into the pack answered late', WAITING);
await untilOf(inv, (x) => x.line === '' && !x.busy, 'the answer: the line goes', 200, 25);
expectEq('answered once', seen.reached, 1);
await page.unroute('**/api/inventory/move');
await page.keyboard.press('Escape');
await waitScene('holding');
await until((x) => x.response !== null, 'back on the holding');

// ---------------------------------------------------------------------------------------------------------------
// B. Build mode's list.
console.log("B. build mode's list, clear of the pack button");
/** The list as drawn (UI px): its rectangle, the footer's line, the selected piece's name and buttons, the pack button. */
const listNow = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const b = s.build;
    const box = (t) => ({ x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.width), h: Math.round(t.height) });
    const list = b.rect();
    const pack = s.hud.packRect;
    return {
      list: { x: list.x, y: list.y, w: list.w, h: list.h },
      bottom: list.y + list.h,
      packTop: pack.y,
      underPack: list.x < pack.x + pack.w && pack.x < list.x + list.w,
      frameH: s.frame.h,
      line: b.result.visible ? b.result.text : '',
      said: b.foot.kind === 'line' ? b.foot.line : b.foot.kind === 'waiting' ? b.result.text : '',
      lineBox: box(b.result),
      lineRows: b.result.getTextBounds(false).lines.lengths.length,
      tint: b.result.tintTopLeft,
      name: b.selectedLine.visible ? b.selectedLine.text : '',
      nameBox: box(b.selectedLine),
      moveY: b.moveButton.container.y,
      takeDownY: b.takeDownButton.container.y,
      buttons: b.moveButton.container.visible,
      snap: { footer: b.snapshot().footer, footerRows: b.snapshot().footerRows, height: b.snapshot().height, selected: b.snapshot().selected },
    };
  });
const clearOfPack = (what, l) => {
  expectTrue(`${what}: the list is over the pack button's column`, l.underPack);
  expectTrue(`${what}: the list ends above the pack button`, l.bottom < l.packTop, `the list ends at y ${l.bottom}, the pack button starts at y ${l.packTop}: ${l.packTop - l.bottom} px apart`);
};
await openBuild();
expectEq('the frame is 270 high', (await listNow()).frameH, 270);
await click(await textAt('Clay channel'));
await until((x) => x.ghost?.pieceId === 'clay-channel', "the channel's ghost");
const west = { col: plot1.rect.col + 1, row: plot1.rect.row + 3 };
await moveMouse(await tileToPage(west.col, west.row));
await until((x) => x.pieces.ghost?.fits === true, 'a green ghost on the west column');
const westAt = await tileToPage(west.col, west.row);
await page.mouse.click(westAt.x, westAt.y);
let h = await until((x) => piecesOf(x).length === 1 && x.ghost === null, 'the channel built', 60);
const stood = JSON.stringify(piecesOf(h));
await sleep(700);
await click(await textAt('Clay channel'));
await until((x) => x.build?.selected === 'clay-channel', 'the standing channel selected');
await frames(4);
const rest = await listNow();
expectEq('selected, no line: the name shows over MOVE and TAKE DOWN', `${rest.name},${rest.buttons},${rest.nameBox.y < rest.moveY}`, 'Clay channel,true,true');
expectEq('selected, no line: the list is 222 px', rest.list.h, 222);
clearOfPack('selected, no line', rest);
await shot('04-build-list-selected-no-line');
// TAKE DOWN: held back past the waiting line, then cut off (it never reaches the server).
seen = await cutOff('/api/plots/take-down', WAIT_MS + 2500);
await clickButton('TAKE DOWN');
await untilOf(listNow, (x) => x.line === WAITING, 'the waiting line after TAKE DOWN', 400, 20);
console.log(`  the waiting line showed ${Date.now() - seen.sentAt} ms after TAKE DOWN`);
await frames(3);
let l = await listNow();
expectEq("the waiting line stands in the piece name's row, and the name is away", `${l.lineBox.x},${l.lineBox.y},${l.name}`, `${rest.nameBox.x},${rest.nameBox.y},`);
expectEq('one row: the list is no taller (222) and no button has moved', `${l.snap.footerRows},${l.list.h},${l.moveY},${l.takeDownY}`, `1,222,${rest.moveY},${rest.takeDownY}`);
expectTrue('the line is above MOVE and TAKE DOWN', l.lineBox.y + 11 <= l.moveY);
clearOfPack('a one-row line', l);
const waitTint = l.tint;
await shot('05-build-list-selected-waiting-line-in-the-name-row');
// The cut-off: "Can't reach the server…" takes the row, in two rows.
await untilOf(listNow, (x) => x.said === UNREACHABLE, '"Can\'t reach the server" takes the row', 300, 20);
await untilOf(listNow, (x) => x.line === UNREACHABLE, 'the line drawn', 100, 20);
await sleep(450);
l = await untilOf(listNow, (x) => x.line === UNREACHABLE, 'the line solid', 100, 20);
expectEq('the piece is still selected', l.snap.selected, 'clay-channel');
expectEq('"Can\'t reach the server…" is two rows, counted as two', `${l.lineRows},${l.snap.footerRows}`, '2,2');
expectEq("it starts in the name's row, the name away", `${l.lineBox.x},${l.lineBox.y},${l.name}`, `${rest.nameBox.x},${rest.nameBox.y},`);
expectEq('the list is 233 px and the buttons 11 px lower', `${l.list.h},${l.moveY - rest.moveY},${l.takeDownY - rest.takeDownY}`, '233,11,11');
expectTrue('its second row ends above MOVE and TAKE DOWN', l.lineBox.y + 22 <= l.moveY);
expectTrue("its ink is the refusal's, not the waiting line's", l.tint !== waitTint);
clearOfPack('a two-row line', l);
await shot('06-build-list-selected-cant-reach-two-rows');
await untilOf(listNow, (x) => x.said === '' && !x.snap.footer, 'the line has gone after its life', 200, 25);
await frames(3);
l = await listNow();
expectEq('the line gone: the name is back, the list 222 again, the buttons where they were', `${l.name},${l.list.h},${l.moveY}`, `Clay channel,222,${rest.moveY}`);
for (let n = 0; n < 100 && (await page.evaluate(() => window.__iot.holdingScene().busy)); n++) await sleep(50);
expectEq('the take-down never reached the server: the piece stands as it did', JSON.stringify(piecesOf(await holding())), stood);
await page.unroute('**/api/plots/take-down');
// No selection: a build the server refuses (the jars on the standing channel), two rows under the divider.
await click(await textAt('Seed jars'));
await until((x) => x.ghost?.pieceId === 'seed-jars', "the jars' ghost");
await moveMouse(westAt);
await until((x) => x.pieces.ghost?.fits === false, 'a red ghost on the standing channel');
const bare = await listNow();
const before = sent;
await page.mouse.click(westAt.x, westAt.y);
await untilOf(listNow, (x) => x.said !== '' && x.said !== WAITING, "the server's refusal", 200, 20);
await untilOf(listNow, (x) => x.line !== '', 'the line drawn', 100, 20);
await sleep(450);
l = await untilOf(listNow, (x) => x.line !== '', 'the line solid', 100, 20);
console.log(`  the server refused: "${l.line}" (${l.lineRows} rows, ${l.lineBox.w} px wide)`);
expectEq('the build was sent once and refused', `${sent - before},${piecesOf(await holding()).length}`, '1,1');
expectEq('a placement refusal is two rows, counted as two', `${l.lineRows},${l.snap.footerRows}`, '2,2');
expectEq('no selection: no name, no buttons', `${l.name},${l.buttons}`, ',false');
expectEq("the list grew by the divider's 9 px and two rows of 11", l.list.h - bare.list.h, 9 + 22);
expectEq("the list's padding (6 px) is under the second row", l.bottom - (l.lineBox.y + 22), 6);
await shot('07-build-list-no-selection-refusal-two-rows');
await untilOf(listNow, (x) => x.said === '' && !x.snap.footer, 'the refusal has gone', 200, 25);

// ---------------------------------------------------------------------------------------------------------------
// C. TURN and the gear, touch.
console.log('C. TURN and the touch gear');
await tap(await textAt('Seed jars'));
await until((x) => x.ghost?.pieceId === 'seed-jars' && x.touch.shown, "the jars' ghost, by a tap on its row");
await frames(6);
/** TURN, the list and the gear as drawn (UI px), and the anchored footprint. */
const turnNow = () =>
  page.evaluate(() => {
    const s = window.__iot.holdingScene();
    const t = s.build.turnRect();
    const list = s.build.rect();
    const g = s.touch.drawnRect('gear');
    const u = s.build.ghostUi;
    return {
      turn: t ? { x: t.x, y: t.y, w: t.w, h: t.h } : null,
      list: { x: list.x, y: list.y, w: list.w, h: list.h },
      gear: g ? { x: g.x, y: g.y, w: g.w, h: g.h } : null,
      ghost: u ? { left: Math.round(u.left), right: Math.round(u.right), top: Math.round(u.top) } : null,
      side: s.build.turnAt?.side ?? null,
      rotation: s.ghost?.rotation ?? null,
      at: s.ghost ? `${s.ghost.col},${s.ghost.row}` : null,
    };
  });
/** The ghost put on a tile as a tap puts it (the scene's tapped tile), without the tap: tiles under the gear or the list cannot be tapped. */
const ghostTo = async (col, row) => {
  await page.evaluate(({ col, row }) => {
    window.__iot.holdingScene().tapTile = { col, row };
  }, { col, row });
  await frames(3);
};
let t = await turnNow();
console.log(`  the list ${words(t.list)}; the gear ${words(t.gear)}; TURN is ${t.turn.w} x ${t.turn.h}`);
expectTrue('the gear is drawn left of the list', t.gear !== null && t.gear.x + t.gear.w <= t.list.x);
const tally = { right: 0, left: 0, leftOfGear: 0, inRow: 0 };
let fallbackTile = null;
for (let row = plot1.rect.row; row < plot1.rect.row + plot1.rect.rows; row++)
  for (let col = plot1.rect.col; col < plot1.rect.col + plot1.rect.cols; col++)
    for (const turns of [0, 1]) {
      await ghostTo(col, row);
      if (turns === 1) {
        await page.evaluate(() => window.__iot.holdingScene().turnGhost());
        await frames(2);
      }
      t = await turnNow();
      const where = `tile ${col},${row}${turns ? ', turned' : ''}: TURN ${words(t.turn)}, footprint x ${t.ghost.left}..${t.ghost.right}`;
      if (!(t.turn.x + t.turn.w <= t.list.x - 4)) throw new Error(`TURN is on the list or within 4 px of it: ${where}`);
      if (overlap(t.turn, t.gear)) throw new Error(`TURN meets the gear: ${where}`);
      if (turns === 1) {
        await page.evaluate(() => {
          const s = window.__iot.holdingScene();
          s.turnGhost();
          s.turnGhost();
          s.turnGhost();
        });
        continue;
      }
      const rowMeets = t.turn.y < t.gear.y + t.gear.h && t.gear.y < t.turn.y + t.turn.h;
      if (rowMeets) tally.inRow += 1;
      if (t.side === 'right') tally.right += 1;
      else if (rowMeets && t.turn.x + t.turn.w === t.gear.x - 4 && t.turn.x + t.turn.w < Math.min(t.ghost.left - 3, t.list.x - 4)) {
        tally.leftOfGear += 1;
        fallbackTile ??= { col, row };
      } else tally.left += 1;
    }
const tiles = plot1.rect.cols * plot1.rect.rows;
console.log(`  ok: on all ${tiles} tiles of the field, as placed and turned once, TURN meets neither the list nor the gear`);
console.log(`  (${tally.right} right of the ghost, ${tally.left} left of it, ${tally.leftOfGear} left of the gear; TURN's row met the gear's on ${tally.inRow})`);
expectTrue("the gear is in TURN's row on some tiles of the field", tally.inRow > 0);
// The tile of 554/13-: a real tap; TURN was under the gear there.
const third = { col: plot1.rect.col + 1, row: plot1.rect.row + 2 };
await ghostTo(plot1.rect.col + 1, plot1.rect.row + 4);
await tap(await tileToPage(third.col, third.row));
await until((x) => x.build.result === TAP_AGAIN, 'a tap places the ghost on the tile of 554/13-', 30, 50);
await frames(3);
t = await turnNow();
console.log(`  554/13-'s tile: footprint x ${t.ghost.left}..${t.ghost.right}, TURN ${words(t.turn)}, the gear ${words(t.gear)}`);
expectTrue('there TURN is clear of the gear', !overlap(t.turn, t.gear));
expectEq('TURN stands left of the ghost, its right edge 3 px off the footprint', `${t.side},${t.turn.x + t.turn.w}`, `left,${t.ghost.left - 3}`);
await shot('08-touch-turn-left-of-the-ghost-clear-of-the-gear');
const heldAt = JSON.stringify(t.turn);
const spot = await turnAt();
await tap(spot);
await tap(spot);
t = await turnNow();
expectEq('two taps on TURN: 180 degrees, TURN where it was', `${t.rotation},${JSON.stringify(t.turn)}`, `180,${heldAt}`);
await shot('09-touch-two-taps-on-turn-it-holds-its-place');
// Where the place left of the ghost meets the gear too: 4 px left of the gear.
if (fallbackTile) {
  await ghostTo(fallbackTile.col, fallbackTile.row);
  await until((x) => !x.build.footer, 'the earlier tap\'s "Tap again to build" has gone', 80, 50);
  t = await turnNow();
  console.log(`  tile ${fallbackTile.col},${fallbackTile.row}: footprint x ${t.ghost.left}..${t.ghost.right}, TURN ${words(t.turn)}, the gear ${words(t.gear)}`);
  expectEq("left of the ghost would meet the gear: TURN's right edge is 4 px left of the gear", t.turn.x + t.turn.w, t.gear.x - 4);
  await shot('10-touch-turn-4px-left-of-the-gear');
} else console.log('  NOTE: on no tile of the field does the place left of the ghost meet the gear; no shot 10');
// MOVE's ghost with touch: "Tap again to build" stands in the selected piece's name row.
await tap(await gear());
await until((x) => x.ghost === null && x.build !== null, 'a tap on the gear drops the ghost');
await until((x) => !x.build.footer, 'the footer line has gone', 80, 50);
await tap(await textAt('Clay channel'));
await until((x) => x.build?.selected === 'clay-channel', 'the standing channel selected by a tap');
await frames(3);
const touchRest = await listNow();
await tap(await buttonAt('MOVE'));
await until((x) => x.ghost?.moving === true, "MOVE's ghost");
await tap(await tileToPage(plot1.rect.col + 2, plot1.rect.row + 4));
await until((x) => x.build.result === TAP_AGAIN, 'the first tap says "Tap again to build"', 30, 50);
await sleep(500);
l = await untilOf(listNow, (x) => x.line === TAP_AGAIN, 'the line solid', 100, 20);
expectEq('the piece is still selected under MOVE\'s ghost', l.snap.selected, 'clay-channel');
expectEq('"Tap again to build" stands in the name\'s row, the name away, no button moved, the list 222', `${l.lineBox.y},${l.name},${l.moveY},${l.list.h}`, `${touchRest.nameBox.y},,${touchRest.moveY},222`);
clearOfPack('touch, "Tap again to build" with a selection', l);
t = await turnNow();
expectTrue('TURN is clear of the list and the gear there too', t.turn.x + t.turn.w <= t.list.x - 4 && !overlap(t.turn, t.gear));
await shot('11-touch-tap-again-to-build-in-the-name-row');
expectEq('nothing but the one refused build was sent since', sent - before, 1);

await browser.close();
if (failed > 0) {
  console.log(`${failed} check(s) not as described`);
  process.exit(1);
}
console.log(`done: ${OUT}`);
