import { ApiErrorCode, DRAWABLE_CHARS, RACK_TEXT, RUN_MAX_TICKS } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { beginOutcome, isRefusal, isUncounted, logToSend, notCountedLine, pickerStale, rationLine } from './serverRun.js';

/** The server's line for a start naming an encounter while its picker is off (docs/design/combat.md §9). */
const PICKER_OFF = 'Picking an encounter is for development and testing.';

describe("a run start's answer (#272, #351)", () => {
  it('is the run when started; any refusal the server answered stops it, with its line; only no answer at all plays it on its own (#351)', () => {
    const run = { runId: 'r', slots: [] };
    expect(beginOutcome({ ok: true, value: run })).toBe(run);
    // The rack's refusals: the screen also reads the rack again.
    expect(beginOutcome({ ok: false, error: 'not-owned', message: RACK_TEXT.NOT_OWNED })).toEqual({ refused: RACK_TEXT.NOT_OWNED, rack: true });
    expect(beginOutcome({ ok: false, error: 'not-taken', message: RACK_TEXT.NOT_TAKEN })).toEqual({ refused: RACK_TEXT.NOT_TAKEN, rack: true });
    // Every other refusal keeps the player on the start screen too: no run that would settle nothing.
    expect(beginOutcome({ ok: false, error: 'bad-request', message: PICKER_OFF })).toEqual({ refused: PICKER_OFF, rack: false });
    expect(beginOutcome({ ok: false, error: 'rate-limited', message: 'Slow down.' })).toEqual({ refused: 'Slow down.', rack: false });
    expect(beginOutcome({ ok: false, error: 'not-signed-in', message: 'Not signed in.' })).toEqual({ refused: 'Not signed in.', rack: false });
    for (const code of Object.values(ApiErrorCode)) {
      const outcome = beginOutcome({ ok: false, error: code, message: 'x' });
      expect(isRefusal(outcome), code).toBe(true);
      expect(isUncounted(outcome), code).toBe(false);
    }
    // The server never answered: the run plays on its own, and the results screen says why.
    expect(beginOutcome({ ok: false, error: 'unreachable', message: 'down' })).toEqual({ uncounted: 'down' });
    expect(isRefusal({ refused: 'x', rack: true })).toBe(true);
    expect(isRefusal({ refused: 'x', rack: false })).toBe(true);
    expect(isRefusal(run)).toBe(false);
    expect(isRefusal(null)).toBe(false);
    expect(isRefusal({ uncounted: 'x' })).toBe(false);
    expect(isUncounted({ uncounted: 'x' })).toBe(true);
    expect(isUncounted({ refused: 'x', rack: false })).toBe(false);
    expect(isUncounted(run)).toBe(false);
    expect(isUncounted(null)).toBe(false);
  });

  it("the picker's refusal line can be drawn on the start screen, every character", () => {
    for (const ch of PICKER_OFF) expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
  });

  it("the results screen's line for it names the server's reason, every character drawable", () => {
    const line = notCountedLine(PICKER_OFF);
    expect(line).toBe('Not counted: Picking an encounter is for development and testing.');
    for (const ch of line) expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
  });

  it('a bad-request to a start that named an encounter makes the client ask the picker again; nothing else does', () => {
    expect(pickerStale({ encounter: 'nutshells' }, { ok: false, error: 'bad-request' })).toBe(true);
    // The default is never sent, so a bad-request without one is about something else.
    expect(pickerStale({}, { ok: false, error: 'bad-request' })).toBe(false);
    expect(pickerStale({ encounter: 'nutshells' }, { ok: false, error: 'rate-limited' })).toBe(false);
    expect(pickerStale({ encounter: 'nutshells' }, { ok: false, error: 'unreachable' })).toBe(false);
    expect(pickerStale({ encounter: 'nutshells' }, { ok: true })).toBe(false);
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

  it('shows LOST between FOUND and TO STORE, also as the only part; the line is as before when nothing was lost (#342)', () => {
    const lost = (used: number, found: number, n: number | undefined, store: number) => [
      { itemId: 'ration', used, found, pack: 0, store, ...(n !== undefined ? { lost: n } : {}) },
    ];
    expect(rationLine(lost(2, 1, 2, 1))).toBe('USED 2  FOUND 1  LOST 2  TO STORE 1');
    // A death with 3 finds and 1 eaten.
    expect(rationLine(lost(1, 0, 3, 0))).toBe('USED 1  LOST 3');
    // A death with the finds untouched: LOST is the only part.
    expect(rationLine(lost(0, 0, 3, 0))).toBe('LOST 3');
    // A cleared run over the tide cap: the surplus.
    expect(rationLine(lost(0, 1, 2, 0))).toBe('FOUND 1  LOST 2');
    // Nothing lost, or a server from before the field: unchanged.
    expect(rationLine(lost(2, 1, 0, 1))).toBe('USED 2  FOUND 1  TO STORE 1');
    expect(rationLine(lost(2, 1, undefined, 1))).toBe('USED 2  FOUND 1  TO STORE 1');
    expect(rationLine(lost(0, 0, 0, 0))).toBeNull();
  });

  it('a death shows no FOUND part: its finds are not credited (#209)', () => {
    // Died having eaten 2 (against the lost finds, so the pack is unchanged): only USED.
    expect(rationLine(ration(2, 0, 0, 0))).toBe('USED 2');
    // Died with nothing found: nothing moved, no line.
    expect(rationLine(ration(0, 0, 0, 0))).toBeNull();
  });
});
