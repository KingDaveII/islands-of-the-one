import { RUN_MAX_TICKS } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { logToSend } from './serverRun.js';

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
