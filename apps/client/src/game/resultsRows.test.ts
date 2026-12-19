import { DRAWABLE_CHARS, glyphOf, silkscreenFont } from '@iot/shared';
import type { RunResults } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { Palette } from '../palette.js';
import { LABEL_CAP_TOP, RESULT_ROW_PITCH, STOLEN_ROW, resultRowY, resultRows, sumRule } from './resultsRows.js';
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
const RIGHT = UI_W / 2 + 114;
const names = (r: RunResults): string[] => resultRows(r, 3).map((row) => row.name);
const row = (r: RunResults, name: string) => resultRows(r, 3).find((x) => x.name.startsWith(name));

describe("the results screen's Sparkglass sum (readability.md §4, #491)", () => {
  it('with a STOLEN row: FOUND, STOLEN, KEPT in that order, the STOLEN value with a minus in the loss colour', () => {
    for (const r of [results('cleared', 16, 14, 2), results('dead', 16, 7, 2)]) {
      expect(names(r).slice(4)).toEqual(['SPARKGLASS FOUND', STOLEN_ROW, r.status === 'cleared' ? 'SPARKGLASS KEPT (100%)' : 'SPARKGLASS KEPT (50%)']);
      expect(row(r, STOLEN_ROW)).toEqual({ name: STOLEN_ROW, value: '-2', color: Palette.healthLoss });
      expect(row(r, 'SPARKGLASS FOUND')).toMatchObject({ value: '16', color: Palette.spark });
      expect(row(r, 'SPARKGLASS KEPT')).toMatchObject({ value: r.status === 'cleared' ? '14' : '7', color: Palette.spark });
    }
  });

  it('the rule is 1 px high and 40 px wide, ends where the values end, and leaves 2 clear px above the capitals of KEPT', () => {
    const rows = resultRows(results('dead', 16, 7, 2), 3);
    const rule = sumRule(rows, RIGHT);
    expect(rule).toEqual({ x: RIGHT - 40, y: resultRowY(6), w: 40, h: 1 });
    if (!rule) return;
    const capLine = resultRowY(6) + LABEL_CAP_TOP;
    expect(capLine - (rule.y + rule.h)).toBe(2);
    // In the gap between the two rows: below the last pixel row of STOLEN's capitals (5 px tall from the cap line).
    const stolenInkEnd = resultRowY(5) + LABEL_CAP_TOP + 5;
    expect(rule.y).toBeGreaterThan(stolenInkEnd);
    // The same on a clear.
    expect(sumRule(resultRows(results('cleared', 16, 14, 2), 3), RIGHT)).toEqual(rule);
  });

  it('the cap line is where Silkscreen draws its capitals and digits, and the minus is a glyph the atlas has', () => {
    for (const ch of 'SPARKGLASS KEPT0123456789'.replace(/ /g, '')) expect(glyphOf(silkscreenFont, ch)?.yo, ch).toBe(LABEL_CAP_TOP);
    expect(DRAWABLE_CHARS.has('-')).toBe(true);
    expect(glyphOf(silkscreenFont, '-')).toBeDefined();
  });

  it('with no STOLEN row nothing changes: six rows, no minus, no rule', () => {
    for (const r of [results('cleared', 16, 16), results('dead', 16, 8), results('dead', 0, 0, 0)]) {
      const rows = resultRows(r, 3);
      expect(rows).toHaveLength(6);
      expect(rows.some((x) => x.name === STOLEN_ROW)).toBe(false);
      expect(rows.some((x) => x.value.startsWith('-'))).toBe(false);
      expect(sumRule(rows, RIGHT)).toBeNull();
    }
    expect(resultRows(results('dead', 16, 8), 3).map((x) => x.value)).toEqual(['1:00.00', '1/3', '9', '2', '16', '8']);
  });

  it('the rows keep their 14 px pitch, with or without STOLEN', () => {
    expect(RESULT_ROW_PITCH).toBe(14);
    expect(resultRowY(0)).toBe(78);
    expect(resultRowY(6) - resultRowY(5)).toBe(14);
    expect(resultRows(results('cleared', 16, 14, 2), 3)).toHaveLength(7);
  });

  it('shows the rooms cleared alone when the run does not say how many it has', () => {
    expect(resultRows(results('dead', 0, 0))[1]).toMatchObject({ name: 'ROOMS', value: '1' });
  });
});
