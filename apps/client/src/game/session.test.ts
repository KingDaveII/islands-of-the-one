import { hashRunState, replayRun } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { Session } from './session.js';

/** The autopilot plays, so the sampler is never read. */
const controls = {
  sample: (): number => 0,
  softLockDeg: (): number => 0,
};

/** A session played by the autopilot in frames of `frameMs` until it has been held for a few frames (or `frames` ran out). */
function play(frameMs: number, holdAt: number, speed: number, frames = 2000): Session {
  const session = new Session(1298, 'hookblade', controls);
  session.autopilot = {};
  session.speed = speed;
  session.holdWhen = (state) => state.tick >= holdAt;
  try {
    for (let i = 0; i < frames; i++) session.update(frameMs);
  } finally {
    session.dispose();
  }
  return session;
}

describe("a playtest's hold (#333)", () => {
  it('stops the run on the exact tick, whatever the frame time and speed, with the same state each time', () => {
    const runs = [play(1000 / 60, 300, 1), play(7, 300, 5), play(40, 300, 5), play(250, 300, 5)];
    for (const s of runs) {
      expect(s.state.tick).toBe(300);
      expect(s.run.record.inputs).toHaveLength(300);
    }
    const hashes = runs.map((s) => hashRunState(s.state));
    expect(new Set(hashes).size).toBe(1);
    // The hold is pacing only: the record replays to the same state.
    const first = runs[0];
    if (!first) throw new Error('no run');
    expect(hashRunState(replayRun(first.run.record).state)).toBe(hashes[0]);
  });

  it('takes no step while held and goes on when the hold lifts, without the held time saved up', () => {
    const session = new Session(1298, 'hookblade', controls);
    session.autopilot = {};
    session.holdWhen = () => true;
    for (let i = 0; i < 30; i++) session.update(250);
    expect(session.state.tick).toBe(0);
    session.holdWhen = null;
    session.update(1000 / 60 + 1);
    expect(session.state.tick).toBe(1);
    session.dispose();
  });
});
