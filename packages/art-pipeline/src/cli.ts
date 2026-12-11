import { PipelineError } from './errors.js';
import { HAND_DRAWN_LOCK, pin, readLock, resolveTargets } from './handDrawn.js';
import { ICON_BOARD_NAME, STATION_ICON_BOARD_NAME, writeIconBoard } from './icons.js';
import { buildAndWrite, checkAll, recipeNames, REPO_ROOT } from './sheets.js';

/**
 * pnpm art:build <sheet> | --all   build recipes and write their outputs
 * pnpm art:check                   rebuild every recipe in memory, fail on any difference, and check
 *                                  the hand-drawn sheets against their pins
 * pnpm art:pin <script> | --all    rerun ART's drawing scripts under art/clean/ and the generators under
 *                                  the lock's roots (python3 + Pillow) and pin what they read and wrote
 *                                  (handDrawn.ts)
 */
function main(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command === 'check') {
    const problems = checkAll();
    for (const p of problems) console.error(p);
    if (problems.length) return 1;
    console.log(
      `art:check: ${recipeNames().length} recipes, the icon boards and the hand-drawn sheets, every output matches`,
    );
    return 0;
  }
  if (command === 'build') {
    const sheets = rest.includes('--all') ? recipeNames() : rest.filter((a) => !a.startsWith('-'));
    if (!sheets.length) {
      console.error('usage: pnpm art:build <sheet> [<sheet>...] | --all');
      return 2;
    }
    let failed = 0;
    const all = rest.includes('--all');
    if (all || sheets.includes(ICON_BOARD_NAME) || sheets.includes(STATION_ICON_BOARD_NAME)) {
      try {
        console.log(`${ICON_BOARD_NAME}: → ${writeIconBoard(REPO_ROOT).join(', ')}`);
      } catch (e) {
        if (!(e instanceof PipelineError)) throw e;
        failed++;
        console.error(`${ICON_BOARD_NAME}: build failed`);
        for (const p of e.problems) console.error(`  ${p}`);
      }
    }
    for (const sheet of sheets.filter((s) => s !== ICON_BOARD_NAME && s !== STATION_ICON_BOARD_NAME)) {
      try {
        const r = buildAndWrite(sheet);
        const t = r.report.totals;
        console.log(
          `${sheet}${r.recipe.draft ? ' (draft)' : ''}: ${t.frames} frames, ${t.offPalette} off-palette px snapped, ` +
            `${t.outlineGaps} outline gaps${t.masked !== undefined ? `, ${t.masked} masked px` : ''}, ` +
            `${'skinProblems' in r && r.recipe.kind === 'kindled' ? `${r.skinProblems.length} skin regions to resolve ` : ''}→ ${[...r.outputs.keys()].join(', ')}`,
        );
      } catch (e) {
        if (!(e instanceof PipelineError)) throw e;
        failed++;
        console.error(`${sheet}: build failed`);
        for (const p of e.problems) console.error(`  ${p}`);
      }
    }
    return failed ? 1 : 0;
  }
  if (command === 'pin') {
    try {
      const targets = resolveTargets(rest, REPO_ROOT, readLock(REPO_ROOT));
      if (!targets.length) {
        console.error('usage: pnpm art:pin <script or folder> [...] | --all');
        return 2;
      }
      const r = pin(REPO_ROOT, targets);
      console.log(`art:pin: ${r.pinned.length} scripts pinned in ${HAND_DRAWN_LOCK}`);
      if (r.libraries.length) console.log(`  imported by them: ${r.libraries.join(', ')}`);
      if (r.changed.length) console.log(`  files that differ from git now (review and commit them):\n    ${r.changed.join('\n    ')}`);
      return 0;
    } catch (e) {
      if (!(e instanceof PipelineError)) throw e;
      console.error('art:pin failed');
      for (const p of e.problems) console.error(`  ${p}`);
      return 1;
    }
  }
  console.error('usage: art-pipeline build <sheet>... | --all, art-pipeline check, or art-pipeline pin <script>... | --all');
  return 2;
}

process.exitCode = main(process.argv.slice(2));
