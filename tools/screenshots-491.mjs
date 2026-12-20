#!/usr/bin/env node
/**
 * #491 (docs/screenshots/491): the results screen draws its Sparkglass sum (docs/design/readability.md §4, "The
 * results screen's three Sparkglass rows"): with a SPARKGLASS STOLEN row its value carries a minus and a 1 px rule
 * sits above KEPT's value; without one nothing changes. Four real runs, each played to its end, for ART to look at:
 *
 * - `clear-stolen`: the `unwritten-test` encounter as in tools/screenshots-266.mjs. The sim's autopilot fights the
 *   first wave, the Kindled stands still from the Scratchers' wave until one has left with glass, then the autopilot
 *   plays the run out and clears it.
 * - `death-stolen`: the same start; after the theft the autopilot plays until the Kindled carries some glass again,
 *   then the Kindled stands whenever an enemy is in the room, until it falls (so KEPT is half of something).
 * - `death-plain`: `unwritten-test` again; the autopilot plays until the Kindled carries some glass, then it stands
 *   whenever an enemy is in the room, until it falls. Nothing is stolen in that run, so no STOLEN row. (Until #511
 *   this header called it the default encounter. It never was: the case named no encounter, and `startRun` then
 *   plays the picker's last choice, the case before it. Every case now names its encounter and the script checks
 *   the run played it; the run, its ticks and its hash are the ones in `docs/screenshots/491` and `505`.)
 * - `clear-plain` (#511; first shot in `docs/screenshots/511`): the default encounter, `cave`, the autopilot playing
 *   it out and clearing it. No STOLEN row, and KEPT is FOUND.
 *
 * Each case gives `<name>.png` (the page) and `<name>-rows.png` (the panel alone). The page is 960 x 540 at 2 device
 * px per CSS px, so one UI px is 4 device px. Nothing is forced into a state: the results are each run's own, and the
 * script fails when a run ends another way than its case says, when its record does not replay to its hash, when the
 * drawn rows do not add up, when the minus or the rule is there without STOLEN (or missing with it), when the rule's
 * box on the page's own pixels is not the one §4 gives (see `ruleBox` below; #511), when the KEPT
 * row's name is not "SPARKGLASS KEPT" on a clear or "SPARKGLASS KEPT (<the run's death rule>%)" on a death (#505;
 * `docs/screenshots/505` is this script's shots after that change), or when the page throws.
 *
 * Needs the dev stack (`pnpm dev`: the encounter picker is on there; no account, no database).
 *
 *   pnpm dev   # in another shell
 *   node tools/screenshots-491.mjs [outDir] [baseUrl]
 *
 * Without an `outDir` the shots go to `test-results/screenshots-491` (git-ignored), never to
 * `docs/screenshots/491`: the shots there are #491's record, and a plain rerun must not overwrite them (#483). To
 * replace the record on purpose, name that folder.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const WAIT_MS = 240_000;
/** Page (CSS) px per UI px: the 480 x 270 UI grid on a 960 x 540 page. */
const CSS_PER_UI = 2;
/** Device px per UI px in a page screenshot: 2 CSS px a UI px, 2 device px a CSS px. */
const DEVICE_PER_UI = 4;
/** The rule of the sum as readability.md §4 point 2 gives it, UI px: its width, its height, the clear px above KEPT's capitals. */
const RULE = { w: 40, h: 1, aboveCaps: 2 };
/** Where a label's capitals start below the top of its line box (`LABEL_CAP_TOP` in apps/client/src/game/resultsRows.ts). */
const CAP_TOP = 3;
/** The design system's colours, for the rule's (`hollow-dusk`) and the panel face's (`hollow-deep`). */
const TOKENS = JSON.parse(
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'packages/shared/data/palette.json'), 'utf8'),
).tokens;

const CASES = [
  { name: 'clear-stolen', seed: 266, encounter: 'unwritten-test', plan: 'theft-then-play', ends: 'cleared', stolen: true },
  { name: 'death-stolen', seed: 266, encounter: 'unwritten-test', plan: 'theft-then-stand', ends: 'dead', stolen: true },
  { name: 'death-plain', seed: 491, encounter: 'unwritten-test', plan: 'glass-then-stand', ends: 'dead', stolen: false },
  { name: 'clear-plain', seed: 491, encounter: 'cave', plan: 'play', ends: 'cleared', stolen: false },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/**
 * The rule of the sum, measured on the page's own pixels (`png`, a page screenshot), against readability.md §4
 * point 2: a 1 px `hollow-dusk` line across the last 40 UI px of the row, ending where the values end (`right`),
 * with 2 clear UI px between it and KEPT's capitals (`keptY` is the top of KEPT's line box, so its capitals start
 * `CAP_TOP` below). The band read is the gap between the two rows where the rule lives, from 20 UI px left of the
 * rule to 6 right of it: from under the ink of the row above KEPT down to KEPT's cap line. With `stolen`, the
 * pixels in it that are not the panel's face must be exactly the rule's box, in one colour; without, there must be
 * none. Either way the cap line itself must hold ink (KEPT's digits), so the 2 clear px are measured to drawn
 * capitals and not to a number. Throws with what it found; returns the box, UI px.
 */
async function ruleBox(png, { canvasX, canvasY, keptY, right, stolen }) {
  const band = { x0: right - RULE.w - 20, x1: right + 6, y0: keptY - 6, y1: keptY + CAP_TOP + 1 };
  const read = await page.evaluate(
    async ({ b64, band, k, ox, oy }) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const w = (band.x1 - band.x0) * k;
      const h = (band.y1 - band.y0) * k;
      const px = ctx.getImageData(ox + band.x0 * k, oy + band.y0 * k, w, h).data;
      // One entry per UI px of the band: its colour when its k x k device px are all the same, else 'mixed'.
      const cells = [];
      for (let y = band.y0; y < band.y1; y++) {
        for (let x = band.x0; x < band.x1; x++) {
          const seen = new Set();
          for (let dy = 0; dy < k; dy++) {
            for (let dx = 0; dx < k; dx++) {
              const i = (((y - band.y0) * k + dy) * w + (x - band.x0) * k + dx) * 4;
              seen.add(`#${[px[i], px[i + 1], px[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
            }
          }
          cells.push({ x, y, color: seen.size === 1 ? [...seen][0] : 'mixed' });
        }
      }
      return cells;
    },
    { b64: png.toString('base64'), band, k: DEVICE_PER_UI, ox: Math.round(canvasX * 2), oy: Math.round(canvasY * 2) },
  );
  const face = TOKENS['hollow-deep'].toLowerCase();
  const dusk = TOKENS['hollow-dusk'].toLowerCase();
  const capLine = keptY + CAP_TOP;
  const inked = read.filter((cell) => cell.color !== face);
  if (!inked.some((cell) => cell.y === capLine && cell.x >= right - RULE.w && cell.x < right))
    throw new Error(`no ink on KEPT's cap line (UI y ${capLine}) in the value column: the band is not where the row is`);
  const gap = inked.filter((cell) => cell.y < capLine);
  if (!stolen) {
    if (gap.length > 0) throw new Error(`no STOLEN row, but ${gap.length} UI px above KEPT are drawn on: ${JSON.stringify(gap.slice(0, 6))}`);
    return null;
  }
  if (gap.length === 0) throw new Error('a STOLEN row, but no rule is drawn above KEPT');
  const xs = gap.map((cell) => cell.x);
  const ys = gap.map((cell) => cell.y);
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
  const want = { x: right - RULE.w, y: capLine - RULE.aboveCaps - RULE.h, w: RULE.w, h: RULE.h };
  const colors = [...new Set(gap.map((cell) => cell.color))];
  if (JSON.stringify(box) !== JSON.stringify(want) || gap.length !== want.w * want.h)
    throw new Error(`the rule's box is ${JSON.stringify(box)} (${gap.length} UI px drawn on), not ${JSON.stringify(want)}`);
  if (colors.length !== 1 || colors[0] !== dusk) throw new Error(`the rule is drawn in ${colors.join(', ')}, not hollow-dusk ${dusk}`);
  return box;
}

try {
  await page.goto(BASE);
  await page.waitForFunction(() => Boolean(window.__iot), null, { timeout: 30000 });
  for (const c of CASES) {
    console.log(`${c.name}:`);
    await page.evaluate(
      ({ seed, encounter, plan }) => {
        // The hold is asked before every step and never holds: it is where the input is chosen for the next tick.
        // Standing is a scripted input of 0 (in the record like any other); null gives the tick back to the autopilot.
        let standing = false;
        const stand = (on) => {
          if (on === standing) return;
          standing = on;
          window.__iot.setInputSource(on ? () => 0 : null);
        };
        const hold = (s) => {
          const taken = (s.stats.stolen ?? 0) > 0;
          if (plan === 'theft-then-play') stand(s.room.wave >= 1 && !taken);
          else if (plan === 'theft-then-stand') stand(taken ? s.sparkglass >= 6 && s.enemies.length > 0 : s.room.wave >= 1);
          else if (plan === 'glass-then-stand') stand(s.sparkglass >= 4 && s.enemies.length > 0);
          return false;
        };
        return window.__iot.startRun(seed, 'hookblade', undefined, encounter, { autopilot: {}, speed: 5, hold });
      },
      { seed: c.seed, encounter: c.encounter, plan: c.plan },
    );
    await page.waitForFunction(() => Boolean(window.__iot.scene()?.session), null, { timeout: 15000 });
    await page.waitForFunction(() => window.__iot.scene()?.session.state.status !== 'playing', null, { polling: 'raf', timeout: WAIT_MS });
    const end = await page.evaluate(() => {
      const s = window.__iot.scene().session.state;
      const hash = window.__iot.hash();
      // The death rule the run ended with, in permille (the KEPT row's percentage, #505): read here, while the run's scene is up.
      const keptOnDeath = window.__iot.scene().session.run.params.run.keptOnDeath;
      const { encounter } = window.__iot.scene().session.run.params.run;
      return { status: s.status, tick: s.tick, hash, replay: window.__iot.replayHash(window.__iot.record()), keptOnDeath, encounter };
    });
    if (end.hash !== end.replay) throw new Error(`the record replays to ${end.replay}, the run is at ${end.hash}`);
    if (end.encounter !== c.encounter) throw new Error(`the run played "${end.encounter}", not "${c.encounter}"`);
    if (end.status !== c.ends) throw new Error(`the run ended ${end.status}, not ${c.ends}`);
    console.log(`  the run played "${end.encounter}" and ended ${end.status} at tick ${end.tick}; hash ${end.hash}, its replay the same`);

    await page.waitForFunction(() => window.__iot.game.scene.isActive('results'), null, { timeout: 30000 });
    await page.waitForTimeout(300);
    // Read off what is drawn: the three rows' values as text, and the panel's graphics for the rule.
    const drawn = await page.evaluate(() => {
      const scene = window.__iot.game.scene.getScene('results');
      const texts = scene.children.list.filter((o) => typeof o.text === 'string');
      const value = (prefix) => {
        const name = texts.find((o) => o.text.startsWith(prefix));
        const v = name && texts.find((o) => o !== name && o.y === name.y);
        return v ? v.text : null;
      };
      const title = texts.find((o) => o.text === 'SHARD CLEARED' || o.text === 'YOU FELL');
      const kept = texts.find((o) => o.text.startsWith('SPARKGLASS KEPT'));
      return {
        title: title?.text ?? null,
        found: value('SPARKGLASS FOUND'),
        stolen: value('SPARKGLASS STOLEN'),
        kept: value('SPARKGLASS KEPT'),
        keptLabel: kept?.text ?? null,
        rows: texts.filter((o) => o.x === kept?.x).length,
        // For the rule's box: the top of KEPT's line box, and where its value ends (the row's right edge), UI px.
        keptY: kept?.y ?? null,
        right: (() => {
          const v = kept && texts.find((o) => o !== kept && o.y === kept.y);
          return v ? v.x + v.width : null;
        })(),
      };
    });
    // The KEPT row's name (#505): no percentage on a clear; on a death the run's own death rule, permille as percent.
    const { keptOnDeath } = end;
    const wantLabel = c.ends === 'cleared' ? 'SPARKGLASS KEPT' : `SPARKGLASS KEPT (${keptOnDeath / 10}%)`;
    if (drawn.keptLabel !== wantLabel) throw new Error(`the KEPT row reads "${drawn.keptLabel}", not "${wantLabel}"`);
    const found = Number(drawn.found);
    const kept = Number(drawn.kept);
    if (drawn.found === null || drawn.kept === null) throw new Error(`a Sparkglass row is missing: ${JSON.stringify(drawn)}`);
    if (c.stolen) {
      if (drawn.stolen === null || !/^-[1-9]\d*$/.test(drawn.stolen)) throw new Error(`STOLEN reads "${drawn.stolen}", not a minus and an amount`);
      const carried = found + Number(drawn.stolen);
      if (kept !== (c.ends === 'cleared' ? carried : Math.floor((carried * keptOnDeath) / 1000))) throw new Error(`the rows do not add up: ${JSON.stringify(drawn)}`);
    } else {
      if (drawn.stolen !== null) throw new Error(`a STOLEN row in a run where nothing was taken: ${JSON.stringify(drawn)}`);
      if (kept !== (c.ends === 'cleared' ? found : Math.floor((found * keptOnDeath) / 1000))) throw new Error(`the rows do not add up: ${JSON.stringify(drawn)}`);
      if (!(found > 0)) throw new Error('nothing was found: the shot would show two zeros');
    }
    console.log(`  ${drawn.title}: FOUND ${drawn.found}, STOLEN ${drawn.stolen ?? '(no row)'}, ${drawn.keptLabel.slice(11)} ${drawn.kept}`);

    await frames();
    const shot = await page.screenshot({ path: join(OUT, `${c.name}.png`) });
    // The panel alone: 256 UI px wide from cx - 128, from y 68, its height following the row count, 2 UI px of air around.
    const rows = c.stolen ? 7 : 6;
    const canvas = await page.evaluate(() => {
      const r = window.__iot.game.canvas.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width };
    });
    const k = canvas.w / 480;
    if (k !== CSS_PER_UI) throw new Error(`one UI px is ${k} CSS px here, not ${CSS_PER_UI}`);
    const clip = { x: canvas.x + (240 - 128 - 2) * k, y: canvas.y + (68 - 2) * k, width: (256 + 4) * k, height: (rows * 14 + 16 + 4) * k };
    await page.screenshot({ path: join(OUT, `${c.name}-rows.png`), clip });
    // The rule's box, on the pixels of the page just shot (#511).
    const box = await ruleBox(shot, { canvasX: canvas.x, canvasY: canvas.y, keptY: drawn.keptY, right: drawn.right, stolen: c.stolen });
    console.log(
      box
        ? `  the rule: ${box.w} x ${box.h} UI px at (${box.x}, ${box.y}), hollow-dusk, ${RULE.aboveCaps} clear px above KEPT's capitals, ending where the values end (x ${drawn.right})`
        : '  no rule: nothing drawn between the row above KEPT and its capitals',
    );
    console.log(`  ${c.name}.png, ${c.name}-rows.png`);
  }
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
} finally {
  await browser.close();
}
