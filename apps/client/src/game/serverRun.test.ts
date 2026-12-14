import { RACK_TEXT, RUN_MAX_TICKS } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { beginOutcome, isRackRefusal, logToSend, rationLine } from './serverRun.js';

describe("a run start's answer (#272)", () => {
  it('is the run when started; a rack refusal (not-owned, not-taken) stops it; any other refusal plays it on its own', () => {
    const run = { runId: 'r', slots: [] };
    expect(beginOutcome({ ok: true, value: run })).toBe(run);
    expect(beginOutcome({ ok: false, error: 'not-owned', message: RACK_TEXT.NOT_OWNED })).toEqual({ refused: RACK_TEXT.NOT_OWNED });
    expect(beginOutcome({ ok: false, error: 'not-taken', message: RACK_TEXT.NOT_TAKEN })).toEqual({ refused: RACK_TEXT.NOT_TAKEN });
    expect(beginOutcome({ ok: false, error: 'rate-limited', message: 'Slow down.' })).toBeNull();
    expect(beginOutcome({ ok: false, error: 'unreachable', message: '' })).toBeNull();
    expect(isRackRefusal({ refused: 'x' })).toBe(true);
    expect(isRackRefusal(run)).toBe(false);
    expect(isRackRefusal(null)).toBe(false);
  });
});

describe('the log a run sends', () => {
  it('is all of it under the cap', () => {
    expect(logToSend([1, 2, 3])).toEqual({ inputs: [1, 2, 3], cut: false });
  });

  it('stops at RUN_MAX_TICKS (20 minutes) and says it was cut, so the run settles as left there instead of being refused', () => {
    const long = new Array<number>(RUN_MAX_TICKS + 30).fill(7);
    const sent = logToSend(long);
    expect(sent.inputs).toHaveLength(RUN_MAX_TICKS);
    expect(sent.cut).toBe(true);
    expect(logToSend(new Array<number>(RUN_MAX_TICKS).fill(0)).cut).toBe(true);
    expect(logToSend(new Array<number>(RUN_MAX_TICKS - 1).fill(0)).cut).toBe(false);
  });
});

describe("the results screen's Rations line", () => {
  const ration = (used: number, found: number, pack: number, store: number) => [{ itemId: 'ration', used, found, pack, store }];
  it('shows USED, FOUND (credited) and TO STORE, each only when not 0, and nothing when nothing moved', () => {
    expect(rationLine(ration(2, 1, 0, 1))).toBe('USED 2  FOUND 1  TO STORE 1');
    expect(rationLine(ration(0, 2, 2, 0))).toBe('FOUND 2');
    expect(rationLine(ration(1, 0, -1, 0))).toBe('USED 1');
    expect(rationLine(ration(0, 0, 0, 0))).toBeNull();
    expect(rationLine([])).toBeNull();
  });

  it('a death shows no FOUND part: its finds are not credited (#209)', () => {
    // Died having eaten 2 (against the lost finds, so the pack is unchanged): only USED.
    expect(rationLine(ration(2, 0, 0, 0))).toBe('USED 2');
    // Died with finds untouched: nothing moved, no line.
    expect(rationLine(ration(0, 0, 0, 0))).toBeNull();
  });
});
