import { roomTemplates } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import {
  autopilot,
  compileTuning,
  createRun,
  DEFAULT_ENCOUNTER,
  encounterNames,
  encounterOf,
  hashRunState,
  LEGACY_ENCOUNTER,
  replayRun,
  setRunTuning,
  stepRun,
  withEncounter,
  type Run,
  type Tuning,
} from '../src/index.js';
import { cloneTuning, tuning, WEAPON } from './helpers.js';

/**
 * Named encounters (EF-6, docs/design/combat.md §9): `run.encounters` in the
 * tuning, `run.encounter` the one a run plays, carried by the run record's
 * tuning. `cave` is the run as it was before encounters, to the hash.
 */

const SEED = 4242;

function drive(run: Run, maxTicks = 60 * 60 * 5): Run {
  for (let i = 0; i < maxTicks && run.state.status === 'playing'; i++) stepRun(run, autopilot(run.state, run.params));
  return run;
}

function play(t: Tuning, seed = SEED): Run {
  return drive(createRun({ seed, tuning: t, rooms: roomTemplates, weapon: WEAPON }));
}

/** The shipped tuning in the shape it had before EF-6: `cave`'s rooms as `run.rooms`, no encounters. */
function preEncounterTuning(): Tuning {
  const t = cloneTuning();
  const cave = t.run.encounters?.[DEFAULT_ENCOUNTER];
  if (!cave) throw new Error('the data has no cave');
  const run: Tuning['run'] = { ...t.run, rooms: cave.rooms.map((r) => ({ waves: r.waves })) };
  delete run.encounters;
  delete run.encounter;
  return { ...t, run };
}

describe('named encounters', () => {
  it('the data offers cave (the default) and a second encounter of the existing kinds', () => {
    expect(encounterNames(tuning)).toContain(DEFAULT_ENCOUNTER);
    expect(encounterNames(tuning)).toContain('nutshells');
    expect(tuning.run.encounter).toBe(DEFAULT_ENCOUNTER);
    expect(compileTuning(tuning, WEAPON).run.encounter).toBe(DEFAULT_ENCOUNTER);
    const unnamed = cloneTuning();
    delete unnamed.run.encounter;
    expect(encounterOf(unnamed).name).toBe(DEFAULT_ENCOUNTER);
  });

  it('every room template an encounter names is in rooms.json', () => {
    const names = new Set(roomTemplates.map((t) => t.name));
    for (const name of encounterNames(tuning)) {
      for (const room of encounterOf(withEncounter(tuning, name)).rooms) {
        if (room.template !== undefined) expect(names, `${name}: ${room.template}`).toContain(room.template);
      }
    }
  });

  it('cave plays exactly the run before encounters (same rooms, waves and hash)', () => {
    const old = preEncounterTuning();
    expect(encounterOf(old).name).toBe(LEGACY_ENCOUNTER);
    expect(compileTuning(old, WEAPON).run.rooms).toEqual(compileTuning(tuning, WEAPON).run.rooms);
    const a = play(tuning);
    const b = play(old);
    expect(a.state.status).toBe('cleared');
    expect(hashRunState(a.state)).toBe(hashRunState(b.state));
  });

  it('an encounter that names its templates plays them, in its order', () => {
    const run = createRun({ seed: SEED, tuning: withEncounter(tuning, 'nutshells'), rooms: roomTemplates, weapon: WEAPON });
    const named = encounterOf(run.tuning).rooms.map((r) => r.template);
    expect(run.state.roomOrder.map((i) => roomTemplates[i]?.name)).toEqual(named);
    expect(run.params.run.rooms).toHaveLength(named.length);
  });

  it('unwritten-test (UN-1) puts Scratchers in two named rooms, plays to an end and replays', () => {
    expect(encounterNames(tuning)).toContain('unwritten-test');
    const t = withEncounter(tuning, 'unwritten-test');
    const P = compileTuning(t, WEAPON);
    expect(P.run.rooms.map((r) => r.template)).toEqual(['Core Ring', 'Spill']);
    // The first wave is Peelings alone: their glass is what the Scratchers of the next come for.
    expect(P.run.rooms[0]?.waves.map((w) => [w.peeling, w.scratcher])).toEqual([
      [4, 0],
      [0, 3],
    ]);
    expect(P.run.rooms.flatMap((r) => r.waves).reduce((n, w) => n + w.scratcher, 0)).toBeGreaterThan(0);
    const run = play(t);
    expect(run.state.status).not.toBe('playing');
    const again = replayRun(run.record);
    expect(hashRunState(again.state)).toBe(hashRunState(run.state));
    expect(again.state).toEqual(run.state);
  });

  it('two encounters on one seed differ, and each replays from its record', () => {
    const cave = play(tuning);
    const other = play(withEncounter(tuning, 'nutshells'));
    expect(other.state.status).toBe('cleared');
    expect(other.record.tuning.run.encounter).toBe('nutshells');
    expect(hashRunState(other.state)).not.toBe(hashRunState(cave.state));
    for (const run of [cave, other]) {
      const again = replayRun(run.record);
      expect(hashRunState(again.state)).toBe(hashRunState(run.state));
      expect(again.state).toEqual(run.state);
    }
  });

  it('a non-default encounter replays with a mid-run tuning change', () => {
    const run = createRun({ seed: SEED, tuning: withEncounter(tuning, 'nutshells'), rooms: roomTemplates, weapon: WEAPON });
    for (let i = 0; i < 60 * 60 * 5 && run.state.status === 'playing'; i++) {
      if (run.state.tick === 300) {
        const t = JSON.parse(JSON.stringify(run.tuning)) as Tuning;
        t.husks.nutshell.speed = 30;
        setRunTuning(run, t);
      }
      stepRun(run, autopilot(run.state, run.params));
    }
    expect(run.record.tuningChanges).toHaveLength(1);
    expect(run.record.tuningChanges[0]?.tuning.run.encounter).toBe('nutshells');
    expect(hashRunState(replayRun(run.record).state)).toBe(hashRunState(run.state));
  });

  it('refuses an unknown encounter, a tuning with both shapes, and a template the run was not given', () => {
    expect(() => withEncounter(tuning, 'nowhere')).toThrow('unknown encounter "nowhere"');
    expect(() => withEncounter(tuning, 'toString')).toThrow('unknown encounter "toString"');
    const both = cloneTuning();
    both.run.rooms = [{ waves: [{ peeling: 1 }] }];
    expect(() => compileTuning(both, WEAPON)).toThrow('both');
    const few = roomTemplates.filter((t) => t.name !== 'Spill');
    expect(() => createRun({ seed: 1, tuning: withEncounter(tuning, 'nutshells'), rooms: few, weapon: WEAPON })).toThrow(
      'names room template "Spill"',
    );
  });
});
