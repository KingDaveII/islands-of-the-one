import { DRAWABLE_CHARS, defaultTuning, glyphOf, silkscreenFont } from '@iot/shared';
import { compileTuning, type RunResults } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { Palette } from '../palette.js';
import { KEPT_ROW, LABEL_CAP_TOP, RESULT_ROW_PITCH, STOLEN_ROW, keptLabel, resultRowY, resultRows, sumRule } from './resultsRows.js';
import { UI_W } from './view.js';

const results = (status: RunResults['status'], found: number, kept: number, stolen?: number): RunResults => ({
  status,
  ticks: 3600,
  kills: 9,
  perfectDodges: 2,
  sparkglassCollected: found,
  sparkglassKept: kept,
  roomsCleared: status === 'cleared' ? 3 : 1,
  ...(stolen ? { sparkglassStolen: stolen } : {}),
});
/** The run's numbers as today's tuning compiles them: three rooms, half kept on a death. */
const RUN = { keptOnDeath: 500, rooms: 3 };
const RIGHT = UI_W / 2 + 114;
const names = (r: RunResults): string[] => resultRows(r, RUN).map((row) => row.name);
const row = (r: RunResults, name: string) => resultRows(r, RUN).find((x) => x.name.startsWith(name));

describe("the results screen's Sparkglass sum (readability.md §4, #491)", () => {
  it('with a STOLEN row: FOUND, STOLEN, KEPT in that order, the STOLEN value with a minus in the loss colour', () => {
    for (const r of [results('cleared', 16, 14, 2), results('dead', 16, 7, 2)]) {
      expect(names(r).slice(4)).toEqual(['SPARKGLASS FOUND', STOLEN_ROW, r.status === 'cleared' ? 'SPARKGLASS KEPT' : 'SPARKGLASS KEPT (50%)']);
      expect(row(r, STOLEN_ROW)).toEqual({ name: STOLEN_ROW, value: '-2', color: Palette.healthLoss });
      expect(row(r, 'SPARKGLASS FOUND')).toMatchObject({ value: '16', color: Palette.spark });
      expect(row(r, 'SPARKGLASS KEPT')).toMatchObject({ value: r.status === 'cleared' ? '14' : '7', color: Palette.spark });
    }
  });

  it('the rule is 1 px high and 40 px wide, ends where the values end, and leaves 2 clear px above the capitals of KEPT', () => {
    const rows = resultRows(results('dead', 16, 7, 2), RUN);
    const rule = sumRule(rows, RIGHT);
    expect(rule).toEqual({ x: RIGHT - 40, y: resultRowY(6), w: 40, h: 1 });
    if (!rule) return;
    const capLine = resultRowY(6) + LABEL_CAP_TOP;
    expect(capLine - (rule.y + rule.h)).toBe(2);
    // In the gap between the two rows: below the last pixel row of STOLEN's capitals (5 px tall from the cap line).
    const stolenInkEnd = resultRowY(5) + LABEL_CAP_TOP + 5;
    expect(rule.y).toBeGreaterThan(stolenInkEnd);
    // The same on a clear.
    expect(sumRule(resultRows(results('cleared', 16, 14, 2), RUN), RIGHT)).toEqual(rule);
  });

  it('the cap line is where Silkscreen draws its capitals and digits, and the minus is a glyph the atlas has', () => {
    for (const ch of 'SPARKGLASS KEPT0123456789'.replace(/ /g, '')) expect(glyphOf(silkscreenFont, ch)?.yo, ch).toBe(LABEL_CAP_TOP);
    expect(DRAWABLE_CHARS.has('-')).toBe(true);
    expect(glyphOf(silkscreenFont, '-')).toBeDefined();
  });

  it('with no STOLEN row nothing changes: six rows, no minus, no rule', () => {
    for (const r of [results('cleared', 16, 16), results('dead', 16, 8), results('dead', 0, 0, 0)]) {
      const rows = resultRows(r, RUN);
      expect(rows).toHaveLength(6);
      expect(rows.some((x) => x.name === STOLEN_ROW)).toBe(false);
      expect(rows.some((x) => x.value.startsWith('-'))).toBe(false);
      expect(sumRule(rows, RIGHT)).toBeNull();
    }
    expect(resultRows(results('dead', 16, 8), RUN).map((x) => x.value)).toEqual(['1:00.00', '1/3', '9', '2', '16', '8']);
  });

  it('the rows keep their 14 px pitch, with or without STOLEN', () => {
    expect(RESULT_ROW_PITCH).toBe(14);
    expect(resultRowY(0)).toBe(78);
    expect(resultRowY(6) - resultRowY(5)).toBe(14);
    expect(resultRows(results('cleared', 16, 14, 2), RUN)).toHaveLength(7);
  });

  it('shows the rooms cleared alone when the run does not say how many it has', () => {
    expect(resultRows(results('dead', 0, 0), { keptOnDeath: 500 })[1]).toMatchObject({ name: 'ROOMS', value: '1' });
  });

  it('the KEPT label: no percentage on a clear, the death rule\'s own number on a death (#492, #505)', () => {
    expect(KEPT_ROW).toBe('SPARKGLASS KEPT');
    // A clear never carries a percentage, whatever the death rule is.
    for (const keptOnDeath of [0, 250, 500, 1000]) {
      expect(keptLabel(true, keptOnDeath)).toBe('SPARKGLASS KEPT');
      expect(resultRows(results('cleared', 16, 14, 2), { keptOnDeath, rooms: 3 }).at(-1)?.name).toBe('SPARKGLASS KEPT');
    }
    // A death follows the number: permille to percent, a tenth shown only when there is one.
    expect(keptLabel(false, 500)).toBe('SPARKGLASS KEPT (50%)');
    expect(keptLabel(false, 250)).toBe('SPARKGLASS KEPT (25%)');
    expect(keptLabel(false, 750)).toBe('SPARKGLASS KEPT (75%)');
    expect(keptLabel(false, 333)).toBe('SPARKGLASS KEPT (33.3%)');
    expect(keptLabel(false, 5)).toBe('SPARKGLASS KEPT (0.5%)');
    expect(keptLabel(false, 0)).toBe('SPARKGLASS KEPT (0%)');
    expect(keptLabel(false, 1000)).toBe('SPARKGLASS KEPT (100%)');
    expect(resultRows(results('dead', 16, 4, 0), { keptOnDeath: 250, rooms: 3 }).at(-1)).toMatchObject({ name: 'SPARKGLASS KEPT (25%)', value: '4' });
  });

  it("the shipped tuning's death label is its own run.sparkglassKeptOnDeath, as the sim compiles it", () => {
    const keptOnDeath = compileTuning(defaultTuning, 'hookblade').run.keptOnDeath;
    expect(keptOnDeath).toBe(Math.round(defaultTuning.run.sparkglassKeptOnDeath * 1000));
    expect(keptLabel(false, keptOnDeath)).toBe(`SPARKGLASS KEPT (${Number((keptOnDeath / 10).toFixed(1))}%)`);
  });

  it('every character a KEPT label can hold is one the atlas draws', () => {
    for (const ch of '().%0123456789') {
      expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
      expect(glyphOf(silkscreenFont, ch), ch).toBeDefined();
    }
  });
});
