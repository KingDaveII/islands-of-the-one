import type { RunResults } from '@iot/sim';
import { Palette } from '../palette.js';
import { formatTime } from './seed.js';

/**
 * The results screen's panel rows and the rule of its Sparkglass sum (docs/design/readability.md §4, "The results
 * screen's three Sparkglass rows"; #491), as numbers the scene draws and a test can read. UI px throughout.
 */

/** The top of the first row's line box. */
export const RESULT_ROWS_TOP = 78;
/** From one row to the next. */
export const RESULT_ROW_PITCH = 14;
/** Half the row's width: names start this far left of the screen's centre, values end this far right of it. */
export const RESULT_ROW_HALF = 114;
/** Where a label's capitals start below the top of its 8 px line box (Silkscreen at size 8: the box top of `K`). */
export const LABEL_CAP_TOP = 3;
/** The sum's rule: across the value column only, the last 40 px of the row. */
export const SUM_RULE_WIDTH = 40;
/** The clear px between the rule and the cap line of the row below it. */
export const SUM_RULE_ABOVE_CAPS = 2;

export const STOLEN_ROW = 'SPARKGLASS STOLEN';
export const KEPT_ROW = 'SPARKGLASS KEPT';

export interface ResultRow {
  name: string;
  value: string;
  /** The value's colour token; the name is always `uiInk`. */
  color: number;
}

/** What the rows need of the run beside its results. */
export interface ResultRun {
  /** The permille of the carried Sparkglass a death keeps (`Params.run.keptOnDeath`). */
  keptOnDeath: number;
  /** How many rooms the run's encounter has. */
  rooms?: number;
}

/**
 * The KEPT row's name (GAME DESIGN's ruling, #492; built in #505). On a clear it carries no percentage: the sum says
 * it, and "(100%)" read as a share of FOUND. On a death it carries the death rule's own number, from the run's tuning
 * and never a literal, so the label stays true when the number is tuned: 500 permille reads "(50%)", 333 "(33.3%)".
 */
export function keptLabel(cleared: boolean, keptOnDeath: number): string {
  if (cleared) return KEPT_ROW;
  const tenths = keptOnDeath % 10;
  const percent = tenths === 0 ? `${keptOnDeath / 10}` : `${Math.trunc(keptOnDeath / 10)}.${Math.abs(tenths)}`;
  return `${KEPT_ROW} (${percent}%)`;
}

/**
 * The rows, top to bottom. STOLEN is there only when something was taken (glass gone with a thief, or still in a
 * thief's hand at the end: UN-1, #487), between FOUND and KEPT, and its value carries a minus: FOUND counts the
 * stolen glass (#460), so the three rows are a sum, KEPT being FOUND minus STOLEN on a clear and the death rule's
 * part of that on a death.
 *
 * `run` is the run's own numbers: `keptOnDeath`, the permille of the carried glass a death keeps (the compiled
 * `run.sparkglassKeptOnDeath`, the number the sim worked KEPT out with), and `rooms`, how many rooms its encounter
 * has (absent: the rooms cleared alone).
 */
export function resultRows(r: RunResults, run: ResultRun): ResultRow[] {
  const { rooms } = run;
  const cleared = r.status === 'cleared';
  const rows: ResultRow[] = [
    { name: 'TIME', value: formatTime(r.ticks), color: Palette.uiInk },
    { name: 'ROOMS', value: rooms === undefined ? `${r.roomsCleared}` : `${r.roomsCleared}/${rooms}`, color: Palette.uiInk },
    { name: 'KILLS', value: `${r.kills}`, color: Palette.uiInk },
    { name: 'PERFECT DODGES', value: `${r.perfectDodges}`, color: Palette.spark },
    { name: 'SPARKGLASS FOUND', value: `${r.sparkglassCollected}`, color: Palette.spark },
  ];
  if (r.sparkglassStolen) rows.push({ name: STOLEN_ROW, value: `-${r.sparkglassStolen}`, color: Palette.healthLoss });
  rows.push({ name: keptLabel(cleared, run.keptOnDeath), value: `${r.sparkglassKept}`, color: Palette.spark });
  return rows;
}

/** The top of row `i`'s line box. */
export function resultRowY(i: number): number {
  return RESULT_ROWS_TOP + i * RESULT_ROW_PITCH;
}

/**
 * The "equals" line of the sum: a 1 px rule in the gap between the STOLEN row and the row under it (KEPT), ending
 * where the values end (`right`), with `SUM_RULE_ABOVE_CAPS` clear px above that row's capitals. Null without a
 * STOLEN row: nothing was taken, so there is no sum to draw.
 */
export function sumRule(rows: readonly ResultRow[], right: number): { x: number; y: number; w: number; h: number } | null {
  const stolen = rows.findIndex((row) => row.name === STOLEN_ROW);
  if (stolen < 0 || stolen + 1 >= rows.length) return null;
  return { x: right - SUM_RULE_WIDTH, y: resultRowY(stolen + 1) + LABEL_CAP_TOP - SUM_RULE_ABOVE_CAPS - 1, w: SUM_RULE_WIDTH, h: 1 };
}
