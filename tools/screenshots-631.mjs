#!/usr/bin/env node
/**
 * #631, pictures for ART (docs/screenshots/631): a plot's tip drawn above the touch layer, the gear included (ART's
 * ruling on #629, readability.md §3 "A button is no exception"). The tip's box and line are at `DEPTH.cursor - 1`
 * (HoldingScene.ts); they were at the prompt's depth, under the touch layer's, and the gear was drawn through the
 * line (docs/screenshots/627/03-).
 *
 * 1. The mouse: #627's case 03 retaken, by the same search (tools/screenshots-627.mjs): the Kindled walked south of
 *    the north-east plot, the mouse on its ground in the window's top 18 UI px, so far right that both stops hold
 *    and the box lies across the gear and the purse.
 * 2. A finger, the touch layout (the same 960 x 540 window, a context with touch): a tap on a plot's ground from
 *    which the box lies across the gear.
 * 3. A finger: a tap on a plot's ground from which the box lies across the PACK button, if a standing spot gives one.
 *
 * Nothing is placed by hand: the Kindled is walked by a scripted roam input, the script looks on the scene as it
 * stands for a page point on a plot, off every drawn HUD rectangle, whose box (by the placing rule) would lie
 * across the button asked for, and moves the real mouse or taps there. It never sets the tip, the camera, the
 * pointer or a depth on the scene. What was drawn is read back twice:
 *
 * - from the scene: the box (`plotTipAt`), the buttons' drawn rectangles, the depths the tip and the touch layer have;
 * - **from the picture**: every colour inside the part of the box that lies on the button must be a colour the
 *   same box has over bare ground (its fill, its edge, its letters). A gear drawn through the box brings its own
 *   colours there and fails this; so the script fails on the build before #631 (seen: see the README).
 *
 * A finger's tap on a plot is also tap-to-walk: the Kindled sets off for the plot and the tip, which is the tapped
 * ground's, moves with the camera until the plot's panel opens. So 2 and 3 are shot two frames after the tap, while
 * he walks, and **the frame is held for the picture**: the game's loop is put to sleep (`game.loop.sleep()`), the
 * scene read, the picture taken, the scene read again (the same), and the loop woken. That is the one thing the
 * script does to the game besides input and the scripted walk: without it the box moves a few UI px while the
 * browser takes the picture, and the box read would not be the box shot. The frame shot is one the scene drew.
 *
 * The stack (tools/lib/dev-stack.mjs): without a `baseUrl` the script starts `pnpm dev` itself and stops it; with
 * one, the stack is the caller's.
 *
 *   node tools/screenshots-631.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-631` (git-ignored; tools/lib/shots-dir.mjs).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { accountFor, NAMED_ISLAND, openAccount } from './lib/account.mjs';
import { chromePath } from './lib/chrome-path.mjs';
import { devStack } from './lib/dev-stack.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const W = 960;
const H = 540;
/** The tip box's height, UI px (game/holdingView.ts `PLOT_TIP_H`). */
const TIP_H = 15;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const expectEq = (what, got, want) => {
  checks += 1;
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  console.log(`  ok: ${what}`);
};

const layout = JSON.parse(readFileSync(join(ROOT, 'packages/shared/data/holding.json'), 'utf8')).layouts[0];
const TILE_WORLD_PX = 32;
/** Sim px of a tile's middle. */
const tileMid = (col, row) => ({ x: (col + 0.5) * 16, y: (row + 0.5) * 16 });
const plotAt = (t) => layout.plots.find((q) => t.col >= q.rect.col && t.col < q.rect.col + q.rect.cols && t.row >= q.rect.row && t.row < q.rect.row + q.rect.rows) ?? null;
const inRect = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** The part two rectangles share. */
const shared = (a, b) => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y };
};
const fmt = (r) => `${r.w} x ${r.h} at UI ${r.x},${r.y}`;

/** One page of the game on a new account, in the holding; the helpers that read and drive it. */
async function openHolding(browser, prefix, touch) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: touch });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  const scenes = () => page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key) ?? []);
  const waitScene = async (key, tries = 100) => {
    for (let i = 0; i < tries; i++) {
      if ((await scenes()).includes(key)) return;
      await sleep(100);
    }
    throw new Error(`scene ${key} never started (active: ${(await scenes()).join(', ')})`);
  };
  const frames = (n) =>
    page.evaluate(
      (n) =>
        new Promise((done) => {
          const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
          step(n);
        }),
      n,
    );
  const holding = () => page.evaluate(() => window.__iot.holding());

  // A new account with its Kindled and the island named (a plot has a tip only on a named island); no plot named.
  await page.goto(BASE);
  await waitScene('account');
  await openAccount(page, accountFor(prefix), NAMED_ISLAND);
  await page.reload();
  await waitScene('start');
  await sleep(800);
  if (!touch) {
    // The mouse is the device: moved, then Enter for HOLDING.
    await page.mouse.move(480, 300);
    await page.mouse.move(490, 310);
  }
  await page.keyboard.press('Enter');
  await waitScene('holding');
  for (let i = 0; ; i++) {
    const h = await holding();
    if (h && h.response !== null && h.lettersLoaded) break;
    if (i > 100) throw new Error('the holding never answered');
    await sleep(100);
  }
  await frames(3);

  /** The view, the HUD and the tip as the scene has them now (UI px), and the depths the tip and the touch layer were given. */
  const look = () =>
    page.evaluate(() => {
      const s = window.__iot.holdingScene();
      const cam = s.cameras.main;
      const ui = s.cameras.cameras[s.cameras.cameras.length - 1];
      return {
        device: window.__iot.device(),
        world: { x: cam.x, y: cam.y, w: cam.width, h: cam.height, zoom: cam.zoom },
        scroll: { x: cam.scrollX, y: cam.scrollY },
        zU: ui.zoom,
        canvas: [s.game.canvas.width, s.game.canvas.height],
        frame: s.frame,
        hud: s.hudDrawnRects(),
        panels: s.hud.panelRects(),
        pack: s.hud.packRect,
        purse: s.hud.purseRect,
        gear: s.touch.drawnRect('gear'),
        touchShown: s.touch.shown,
        tip: s.plotTipAt,
        tipW: s.plotTip.visible ? Math.round(s.plotTip.width) + 8 : null,
        depth: { tipBox: s.plotTipG.depth, tipLine: s.plotTip.depth, touch: s.touch.g.depth, prompt: s.prompt.container.depth },
        promptShown: s.prompt.container.visible,
        sameLayer: s.hudLayer.list.includes(s.plotTipG) && s.hudLayer.list.includes(s.touch.g),
        panel: s.plotPanel !== null && s.plotPanel !== undefined,
      };
    });

  /** Walk the Kindled to `to` (sim px) with a scripted roam input, then give the input back and let the camera settle. */
  const walkTo = async (to) => {
    await page.evaluate(({ x, y }) => {
      const s = window.__iot.holdingScene().session;
      s.inputSource = (state) => {
        const dx = x - state.x / 256;
        const dy = y - state.y / 256;
        if (Math.hypot(dx, dy) < 3) return 0;
        const dir = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 256) & 255;
        return ((dir & 0xff) << 12) | (7 << 20);
      };
    }, to);
    let at = null;
    for (let i = 0; i < 300; i++) {
      at = (await holding()).state;
      if (Math.hypot(at.x - to.x, at.y - to.y) < 4) break;
      await sleep(50);
    }
    await page.evaluate(() => {
      window.__iot.holdingScene().session.inputSource = null;
    });
    if (Math.hypot(at.x - to.x, at.y - to.y) >= 4) throw new Error(`the Kindled did not reach ${to.x},${to.y} (stands at ${at.x},${at.y})`);
    await sleep(300);
    await frames(20);
  };

  /** What the cameras put under page points (CSS px): the tile of the world, and the point in UI px. */
  const under = (points) =>
    page.evaluate(
      ({ points, tile }) => {
        const s = window.__iot.holdingScene();
        return points.map((p) => {
          const w = s.cameras.main.getWorldPoint(p.x, p.y);
          const u = s.cameras.cameras[s.cameras.cameras.length - 1].getWorldPoint(p.x, p.y);
          return { col: w.x / tile, row: w.y / tile, ui: { x: u.x, y: u.y } };
        });
      },
      { points, tile: TILE_WORLD_PX },
    );

  /**
   * The colours of a picture (a PNG Buffer) inside rectangles given in UI px (`zU` device px each): for each, its
   * colours as hex with their counts. Decoded in the page (any page can decode a picture).
   */
  const colours = (png, rects, zU) =>
    page.evaluate(
      async ({ b64, rects, zU }) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return rects.map((r) => {
          const found = {};
          if (r.w <= 0 || r.h <= 0) return found;
          const d = g.getImageData(r.x * zU, r.y * zU, r.w * zU, r.h * zU).data;
          for (let i = 0; i < d.length; i += 4) {
            const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
            found[hex] = (found[hex] ?? 0) + 1;
          }
          return found;
        });
      },
      { b64: png.toString('base64'), rects, zU },
    );

  return { context, page, frames, holding, look, walkTo, under, colours };
}

/** The box as drawn (UI px). */
const boxOf = (g) => ({ x: g.tip.x, y: g.tip.y, w: g.tipW, h: TIP_H });
/** What the placing rule gives for a point (UI px) and a box `w` wide: 6 right and 16 above, stopped 2 inside the view's right edge and the window's top. */
const ruled = (ui, g, w) => ({ x: Math.round(Math.min(g.frame.x + g.frame.w - w - 2, ui.x + 6)), y: Math.max(2, Math.round(ui.y - 16)), w, h: TIP_H });

/**
 * The picture's own word on what is on top (see the head of this file). `box` is the tip's box, `over` the drawn
 * rectangles it lies across that must be under it, `hud` every drawn HUD rectangle (UI px). Reads `png` and fails
 * when a colour inside `box ∩ over[i]` is not one the box has where it lies on no HUD rectangle.
 */
async function boxIsOnTop(p, png, g, box, over, names) {
  // The box's columns that lie on no drawn HUD rectangle, 3 UI px off its ends (its corners): its own colours.
  const clearCols = [];
  for (let x = box.x + 3; x < box.x + box.w - 3; x++) if (!g.hud.some((r) => overlap({ x, y: box.y, w: 1, h: box.h }, r))) clearCols.push({ x, y: box.y, w: 1, h: box.h });
  if (clearCols.length < 8) throw new Error(`the box has only ${clearCols.length} columns over bare ground: too few to take its colours from`);
  const own = new Set();
  for (const found of await p.colours(png, clearCols, g.zU)) for (const hex of Object.keys(found)) own.add(hex);
  console.log(`  the picture: the box's own colours, from its ${clearCols.length} columns over bare ground: ${[...own].sort().join(' ')}`);
  for (let i = 0; i < over.length; i++) {
    const part = shared(box, over[i]);
    const [found] = await p.colours(png, [part], g.zU);
    const strange = Object.entries(found)
      .filter(([hex]) => !own.has(hex))
      .sort((a, b) => b[1] - a[1]);
    const px = Object.values(found).reduce((a, b) => a + b, 0);
    console.log(`  the picture: where the box lies on ${names[i]} (${fmt(part)}): ${Object.keys(found).sort().join(' ')}`);
    expectEq(`in the picture, every one of the ${px} px of the box that lie on ${names[i]} has one of the box's own colours: nothing of ${names[i]} shows through`, strange, []);
  }
}

/** What the scene says of the order: the tip and the touch layer in one layer, the tip's depth above the touch layer's and the prompt's. */
function depthsRight(g) {
  expectEq('the tip and the touch layer are in the same layer (the HUD layer), so the depth decides', g.sameLayer, true);
  expectEq("the tip's box and line have one depth, above the touch layer's and the prompt's", [g.depth.tipBox === g.depth.tipLine, g.depth.tipBox > g.depth.touch, g.depth.tipBox > g.depth.prompt], [true, true, true]);
  console.log(`  depths: the tip ${g.depth.tipBox}, the touch layer ${g.depth.touch}, the prompt ${g.depth.prompt}`);
}

mkdirSync(OUT, { recursive: true });
const shoot = (name, png) => {
  writeFileSync(join(OUT, `${name}.png`), png);
  console.log(`  ${name}.png`);
};
const stack = await devStack(process.argv[3]);
const BASE = stack.base;
let browser;
try {
  browser = await chromium.launch({ executablePath: chromePath() });
  const plot2 = layout.plots[1];

  // 1. The mouse: #627's case 03, the same standing spots and the same choice of point.
  console.log('1. the mouse in the top 18 UI px, where the right stop holds too: the box across the gear and the purse');
  {
    const p = await openHolding(browser, 'tipgear', false);
    const first = await p.look();
    expectEq('the view is the whole window: no margin above it, the UI at 2', [first.world.x, first.world.y, first.world.w, first.world.h, first.zU, ...first.canvas], [0, 0, W, H, 2, W, H]);
    const spots = [];
    for (const dRow of [12, 11, 13]) for (const dCol of [5, 3, 1, 0, -2, -4]) spots.push(tileMid(plot2.rect.col + dCol, plot2.rect.row + dRow));
    let done = false;
    const why = [];
    for (const spot of spots) {
      try {
        await p.walkTo(spot);
      } catch (e) {
        why.push(String(e.message));
        continue;
      }
      const v = await p.look();
      const right = v.frame.x + v.frame.w;
      const points = [];
      for (let y = 0; y < 18 * v.zU; y += 2) for (let x = 482; x < W; x += 2) points.push({ x, y });
      const seen = await p.under(points);
      const ok = points.map((pt, i) => ({ p: pt, ...seen[i] })).filter((c) => plotAt(c) && c.ui.y < 18 && !v.hud.some((r) => inRect(r, c.ui)));
      if (ok.length === 0) {
        why.push(`from ${spot.x},${spot.y}: no point of the band right of the middle is on a plot and off the HUD`);
        continue;
      }
      ok.sort((a, b) => Math.hypot(a.ui.x - 400, a.ui.y - 4) - Math.hypot(b.ui.x - 400, b.ui.y - 4));
      for (const c of ok.slice(0, 40)) {
        await p.page.mouse.move(c.p.x - 1, c.p.y);
        await p.page.mouse.move(c.p.x, c.p.y);
        await p.frames(3);
        const g = await p.look();
        if (!g.tip) continue;
        const box = boxOf(g);
        if (c.ui.x + 6 <= right - box.w - 2 || !inRect(box, c.ui)) continue;
        console.log(`  the Kindled at ${spot.x},${spot.y} sim px; the mouse at page ${c.p.x},${c.p.y} (UI ${c.ui.x},${c.ui.y}), on ${plotAt(c).id}`);
        expectEq('the device is not touch (keys and the mouse), and the gear is drawn all the same', [g.device !== 'touch', g.gear !== null], [true, true]);
        console.log(`  the tip: "${g.tip.text}", its box ${fmt(box)}; the view's right edge at UI ${right}`);
        expectEq("both stops hold: the box 2 inside the view's right edge and 2 inside the window's top", [box.x + box.w, box.y], [right - 2, 2]);
        if (!g.gear) throw new Error('the gear is not drawn');
        console.log(`  the gear ${fmt(g.gear)}; the purse ${fmt(g.purse)}`);
        expectEq('the box lies across the gear and across the purse', [overlap(box, g.gear), overlap(box, g.purse)], [true, true]);
        const png = await p.page.screenshot();
        const after = await p.look();
        expectEq('the box stood still while the picture was taken', after.tip, g.tip);
        // The picture first, then the scene's numbers: on the build before #631 it is the picture that fails.
        await boxIsOnTop(p, png, g, box, [g.gear, g.purse], ['the gear', 'the purse']);
        depthsRight(g);
        console.log(`  also in the picture: the E USE / TALK prompt ${g.promptShown ? 'shows' : 'does not show'} (the holding's own, for what is in the Kindled's reach)`);
        shoot('01-mouse-tip-over-the-gear-and-the-purse', png);
        done = true;
        break;
      }
      if (done) break;
      why.push(`from ${spot.x},${spot.y}: ${ok.length} points on a plot in the band, none far enough right for the box to be under the pointer`);
    }
    if (!done) throw new Error(`no picture of the tip across the gear:\n  ${why.join('\n  ')}`);
    await p.context.close();
  }

  // 2 and 3. A finger.
  console.log('2. a finger, the touch layout: a tap on ground whose box lies across the gear');
  const p = await openHolding(browser, 'tiptap', true);
  {
    // The first touch makes touch the device: a tap on the purse, a drawn HUD element (it walks nowhere: #537).
    const v = await p.look();
    const at = { x: (v.purse.x + v.purse.w / 2) * v.zU, y: (v.purse.y + v.purse.h / 2) * v.zU };
    await p.page.touchscreen.tap(at.x, at.y);
    await p.frames(6);
    const g = await p.look();
    expectEq('after a tap on the purse touch is the device and the touch layer shows', [g.device, g.touchShown], ['touch', true]);
    expectEq('the view is the whole window, the UI at 2', [g.world.x, g.world.y, g.world.w, g.world.h, g.zU], [0, 0, W, H, 2]);
    console.log(`  the touch layout: the gear ${g.gear ? fmt(g.gear) : 'not drawn'}; PACK ${fmt(g.pack)}; the purse ${fmt(g.purse)}`);
  }

  /**
   * From each standing spot in turn: the page points on a plot, off every drawn HUD rectangle, whose ruled box (for
   * the unnamed plot's line, `tipW` wide) lies across `target(look)`; a tap on the best of them, a picture within
   * frames, and the checks. Answers whether a picture was taken; `why` gets a line per spot that gave none.
   */
  async function tapAcross(name, what, target, spots, tipW, why) {
    for (const spot of spots) {
      try {
        await p.walkTo(spot);
      } catch (e) {
        why.push(String(e.message));
        continue;
      }
      const v = await p.look();
      const t = target(v);
      if (!t) {
        why.push(`from ${spot.x},${spot.y}: ${what} is not drawn`);
        continue;
      }
      const points = [];
      for (let y = 2; y < H; y += 4) for (let x = 2; x < W; x += 4) points.push({ x, y });
      const seen = await p.under(points);
      const ok = points
        .map((pt, i) => ({ p: pt, ...seen[i] }))
        .filter((c) => plotAt(c) && inRect(v.frame, c.ui) && !v.hud.some((r) => inRect(r, c.ui)))
        .map((c) => ({ ...c, box: ruled(c.ui, v, tipW) }))
        .filter((c) => overlap(c.box, t));
      if (ok.length === 0) {
        why.push(`from ${spot.x},${spot.y}: no point on a plot and off the HUD puts the box across ${what} (${fmt(t)})`);
        continue;
      }
      // The most of the button under the box first; among equals, a tap further from the button.
      const area = (c) => {
        const part = shared(c.box, t);
        return part.w * part.h;
      };
      ok.sort((a, b) => area(b) - area(a) || Math.hypot(b.ui.x - t.x, b.ui.y - t.y) - Math.hypot(a.ui.x - t.x, a.ui.y - t.y));
      const c = ok[0];
      await p.page.touchscreen.tap(c.p.x, c.p.y);
      await p.frames(2);
      // The frame is held for the picture (see the head of this file): the loop sleeps, the scene is read, the
      // picture taken, the scene read again, and the loop wakes.
      await p.page.evaluate(() => window.__iot.game.loop.sleep());
      let g, png, after;
      try {
        g = await p.look();
        png = await p.page.screenshot();
        after = await p.look();
      } finally {
        await p.page.evaluate(() => window.__iot.game.loop.wake());
      }
      const tapPurse = async () => {
        // Any other touch takes the tip away, and a tap on the purse walks nowhere.
        await p.page.touchscreen.tap((v.purse.x + v.purse.w / 2) * v.zU, (v.purse.y + v.purse.h / 2) * v.zU);
        await p.frames(3);
      };
      if (!g.tip) {
        why.push(`from ${spot.x},${spot.y}: a tap at page ${c.p.x},${c.p.y} showed no tip (plot panel open: ${g.panel})`);
        await tapPurse();
        continue;
      }
      const box = boxOf(g);
      const tNow = target(g);
      if (!overlap(box, tNow)) {
        why.push(`from ${spot.x},${spot.y}: two frames after a tap at page ${c.p.x},${c.p.y} the box (${fmt(box)}) was off ${what} already`);
        await tapPurse();
        continue;
      }
      const walk = await p.holding();
      console.log(`  the Kindled set off from ${spot.x},${spot.y} sim px; the tap at page ${c.p.x},${c.p.y} (UI ${c.ui.x},${c.ui.y}), on ${plotAt(c).id}; after the picture he is at ${walk.state.x.toFixed(1)},${walk.state.y.toFixed(1)}, walking: ${JSON.stringify(walk.walking)}`);
      expectEq('touch is the device and the touch layer shows', [g.device, g.touchShown], ['touch', true]);
      expectEq('the held frame stood still while the picture was taken (the box and the camera)', [after.tip, after.scroll], [g.tip, g.scroll]);
      console.log(`  the tip: "${g.tip.text}", its box ${fmt(box)} (where the rule put it for the tapped point before he set off: ${fmt(c.box)}); ${what} ${fmt(tNow)}`);
      expectEq(`the box lies across ${what}`, overlap(box, tNow), true);
      expectEq('the tapped point is off every drawn HUD rectangle', v.hud.some((r) => inRect(r, c.ui)), false);
      const across = g.hud.filter((r) => overlap(box, r));
      await boxIsOnTop(p, png, g, box, across, across.map((r) => `the drawn rectangle ${fmt(r)}`));
      depthsRight(g);
      shoot(name, png);
      await tapPurse();
      return true;
    }
    return false;
  }

  // Standing spots (tiles from a plot's corner): south of a plot its ground comes under the view's top, where the
  // gear is; north of one, under the view's bottom, where PACK is. The north-east plot first, as in 1.
  const plots = [plot2, ...layout.plots.filter((x) => x !== plot2)];
  const spotsBy = (offsets) => plots.flatMap((q) => offsets.map(([dCol, dRow]) => tileMid(q.rect.col + dCol, q.rect.row + dRow)));
  const gearSpots = spotsBy([[5, 12], [0, 12], [5, 10], [-4, 12]]);
  const packSpots = spotsBy([[0, -5], [5, -5], [-4, -5], [0, -3], [-6, -3]]);
  // The unnamed plot's line is every plot's here (none is named): its box's width is the first picture's.
  const TIP_W = 195;
  const whyGear = [];
  if (!(await tapAcross('02-finger-tip-over-the-gear', 'the gear', (v) => v.gear, gearSpots, TIP_W, whyGear))) throw new Error(`no picture of a finger's tip across the gear:\n  ${whyGear.join('\n  ')}`);

  console.log('3. a finger: a tap on ground whose box lies across PACK');
  const whyPack = [];
  if (!(await tapAcross('03-finger-tip-over-pack', 'PACK', (v) => v.pack, packSpots, TIP_W, whyPack))) console.log(`  NOT REACHED: no picture of a finger's tip across PACK:\n    ${whyPack.join('\n    ')}`);
  await p.context.close();
  console.log(`${checks} checks`);
} finally {
  await browser?.close();
  await stack.stop();
}
