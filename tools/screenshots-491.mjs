#!/usr/bin/env node
/**
 * #491 (docs/screenshots/491): the results screen draws its Sparkglass sum (docs/design/readability.md §4, "The
 * results screen's three Sparkglass rows"): with a SPARKGLASS STOLEN row its value carries a minus and a 1 px rule
 * sits above KEPT's value; without one nothing changes. Three real runs, each played to its end, for ART to look at:
 *
 * - `clear-stolen`: the `unwritten-test` encounter as in tools/screenshots-266.mjs. The sim's autopilot fights the
 *   first wave, the Kindled stands still from the Scratchers' wave until one has left with glass, then the autopilot
 *   plays the run out and clears it.
 * - `death-stolen`: the same start; after the theft the autopilot plays until the Kindled carries some glass again,
 *   then the Kindled stands whenever an enemy is in the room, until it falls (so KEPT is half of something).
 * - `death-plain`: the default encounter; the autopilot plays until the Kindled carries some glass, then it stands
 *   whenever an enemy is in the room, until it falls. Nothing is stolen there, so no STOLEN row.
 *
 * Each case gives `<name>.png` (the page) and `<name>-rows.png` (the panel alone). The page is 960 x 540 at 2 device
 * px per CSS px, so one UI px is 4 device px. Nothing is forced into a state: the results are each run's own, and the
 * script fails when a run ends another way than its case says, when its record does not replay to its hash, when the
 * drawn rows do not add up, when the minus or the rule is there without STOLEN (or missing with it), when the KEPT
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
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { chromePath } from './lib/chrome-path.mjs';
import { shotsDir } from './lib/shots-dir.mjs';

const OUT = shotsDir(process.argv[2], import.meta.url);
const BASE = process.argv[3] ?? 'http://localhost:5173';
const WAIT_MS = 240_000;
/** Page (CSS) px per UI px: the 480 x 270 UI grid on a 960 x 540 page. */
const CSS_PER_UI = 2;

const CASES = [
  { name: 'clear-stolen', seed: 266, encounter: 'unwritten-test', plan: 'theft-then-play', ends: 'cleared', stolen: true },
  { name: 'death-stolen', seed: 266, encounter: 'unwritten-test', plan: 'theft-then-stand', ends: 'dead', stolen: true },
  { name: 'death-plain', seed: 491, encounter: undefined, plan: 'glass-then-stand', ends: 'dead', stolen: false },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath() });
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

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
          else stand(s.sparkglass >= 4 && s.enemies.length > 0);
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
      return { status: s.status, tick: s.tick, hash, replay: window.__iot.replayHash(window.__iot.record()), keptOnDeath };
    });
    if (end.hash !== end.replay) throw new Error(`the record replays to ${end.replay}, the run is at ${end.hash}`);
    if (end.status !== c.ends) throw new Error(`the run ended ${end.status}, not ${c.ends}`);
    console.log(`  the run ended ${end.status} at tick ${end.tick}; hash ${end.hash}, its replay the same`);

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
    await page.screenshot({ path: join(OUT, `${c.name}.png`) });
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
    console.log(`  ${c.name}.png, ${c.name}-rows.png`);
  }
  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
} finally {
  await browser.close();
}
