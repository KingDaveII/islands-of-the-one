import { describe, expect, it } from 'vitest';
import { autopilot, hashRunState, replayRun, runResults, setRunTuning, stepRun, type EnemyKind, type Run, type Tuning } from '../src/index.js';
import golden from './fixtures/golden-tuning.json' with { type: 'json' };
import { arenaWith, behaviourChecksum } from './helpers.js';

/**
 * One arena per enemy family (docs/tasks/enemy-families-plan.md §2 rules 4
 * and 5): a seeded room of the family's kinds on the family's frozen tuning
 * fixture, driven by the autopilot, replayed from its record, replayed with a
 * mid-fight tuning change, and pinned to a golden hash with a behaviour pin
 * beside it. A family's first task adds its fixture and its arena here.
 *
 * The golden hash moves with the state's shape (a renamed or added field) and
 * with behaviour; the behaviour pin has no key names in it and moves with
 * behaviour only. Change either only for an intended change to the sim, and
 * say so in the commit.
 */

const FROZEN_HUSKS: Tuning = golden;

/** Drive to the end of the fight (or `maxTicks`); returns the behaviour checksum over every tick. */
function fight(run: Run, maxTicks: number, onTick?: (run: Run) => void): number {
  let checksum = 0;
  for (let i = 0; i < maxTicks && run.state.status === 'playing'; i++) {
    onTick?.(run);
    stepRun(run, autopilot(run.state, run.params));
    checksum = behaviourChecksum(run.state, checksum);
  }
  return checksum;
}

describe('the Husk family arena', () => {
  const KINDS: EnemyKind[] = ['peeling', 'peeling', 'peeling', 'nutshell'];

  it('is one room whose one wave is the kinds asked for', () => {
    const run = arenaWith(KINDS, FROZEN_HUSKS, 31);
    expect(run.params.run.rooms).toEqual([{ waves: [{ nutshell: 1, peeling: 3 }] }]);
    while (run.state.enemies.length === 0) stepRun(run, 0);
    expect(run.state.enemies.map((e) => e.kind)).toEqual(['nutshell', 'peeling', 'peeling', 'peeling']);
  });

  it('replays from its record to the same hash', () => {
    const run = arenaWith(KINDS, FROZEN_HUSKS, 31);
    fight(run, 60 * 60);
    expect(run.state.status).toBe('cleared');
    const again = replayRun(run.record);
    expect(hashRunState(again.state)).toBe(hashRunState(run.state));
    expect(again.state).toEqual(run.state);
  });

  it('replays with a mid-fight tuning change', () => {
    const run = arenaWith(KINDS, FROZEN_HUSKS, 31);
    fight(run, 60 * 60, (r) => {
      if (r.state.tick !== 240) return;
      const t = JSON.parse(JSON.stringify(r.tuning)) as Tuning;
      t.husks.peeling.speed = 40;
      t.husks.nutshell.attack.startupMs = 1100;
      setRunTuning(r, t);
    });
    expect(run.record.tuningChanges).toHaveLength(1);
    expect(hashRunState(replayRun(run.record).state)).toBe(hashRunState(run.state));
    expect(hashRunState(replayRun({ ...run.record, tuningChanges: [] }).state)).not.toBe(hashRunState(run.state));
  });

  it('is pinned to a golden hash, with its behaviour pin beside it', () => {
    const run = arenaWith(KINDS, FROZEN_HUSKS, 31);
    const checksum = fight(run, 60 * 60);
    expect(hashRunState(run.state)).toMatchInlineSnapshot(`1645672897`);
    expect({ results: runResults(run), checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 1295928800,
        "results": {
          "kills": 4,
          "perfectDodges": 2,
          "roomsCleared": 1,
          "sparkglassCollected": 8,
          "sparkglassKept": 8,
          "status": "cleared",
          "ticks": 567,
        },
      }
    `);
  });
});
