import { defaultTuning, DRAWABLE_CHARS, roomTemplates, type HealthResponse } from '@iot/shared';
import { createRun, encounterNames, hashRunState, replayRun, setRunTuning, stepRun } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../api.js';
import { afterRefusedStart, choose, createPickerStore, currentEncounter, encounterField, encounterLabel, keepEncounter, nextEncounter, startTuning, stepEncounter } from './encounter.js';

describe('the encounter picker', () => {
  it('starts on cave and steps through every encounter, wrapping round', () => {
    expect(currentEncounter(defaultTuning)).toBe('cave');
    const names = encounterNames(defaultTuning);
    let t = defaultTuning;
    const seen: string[] = [];
    for (let i = 0; i < names.length; i++) {
      seen.push(currentEncounter(t));
      t = choose(t, nextEncounter(t));
    }
    expect(seen).toEqual(names);
    expect(currentEncounter(t)).toBe('cave');
  });

  it('never changes the tuning it is given', () => {
    const before = JSON.stringify(defaultTuning);
    const t = choose(defaultTuning, 'nutshells');
    expect(t.run.encounter).toBe('nutshells');
    expect(JSON.stringify(defaultTuning)).toBe(before);
  });

  it('writes every encounter name in characters the fonts can draw', () => {
    for (const name of encounterNames(defaultTuning))
      for (const ch of encounterLabel(name)) expect(DRAWABLE_CHARS.has(ch), `${name}: ${ch}`).toBe(true);
  });

  it('sends the encounter with a run start only when it is not the default', () => {
    expect(encounterField(defaultTuning, true)).toEqual({});
    expect(encounterField(choose(defaultTuning, 'cave'), true)).toEqual({});
    expect(encounterField(choose(defaultTuning, 'nutshells'), true)).toEqual({ encounter: 'nutshells' });
  });

  it('with the picker off sends no encounter and starts every run on the default one (#330)', () => {
    const picked = choose(defaultTuning, 'nutshells');
    expect(encounterField(picked, false)).toEqual({});
    expect(currentEncounter(startTuning(picked, false))).toBe('cave');
    expect(picked.run.encounter).toBe('nutshells');
    // Nothing to undo: the same tuning, not a copy. With the picker on the pick stands.
    expect(startTuning(defaultTuning, false)).toBe(defaultTuning);
    expect(startTuning(picked, true)).toBe(picked);
  });

  it('after a start refused for its encounter the choice is the default, so the row never repeats the refusal (#457)', () => {
    // A name the server's tuning has not ("No such encounter."): the row would have read it back in bright ink.
    const unknown = choose(defaultTuning, 'no-such-encounter');
    const after = afterRefusedStart(unknown, true, true);
    expect(currentEncounter(after)).toBe('cave');
    expect(encounterLabel(currentEncounter(after))).toBe('CAVE');
    expect(encounterNames(after)).toContain(currentEncounter(after));
    expect(unknown.run.encounter).toBe('no-such-encounter');
    // A known name the server refused all the same goes back too: the next START RUN must be one it takes.
    expect(currentEncounter(afterRefusedStart(choose(defaultTuning, 'nutshells'), true, true))).toBe('cave');
    // Any other refusal (the rack's, the limit, an ended session) leaves the choice: the same object.
    const picked = choose(defaultTuning, 'nutshells');
    expect(afterRefusedStart(picked, true, false)).toBe(picked);
    // The picker off: the row is gone and startTuning plays the default; nothing to do here.
    expect(afterRefusedStart(picked, false, true)).toBe(picked);
    expect(afterRefusedStart(defaultTuning, true, true)).toBe(defaultTuning);
  });

  it('steps back as well as on, wrapping round both ways (the pad\'s D-pad, #316)', () => {
    const names = encounterNames(defaultTuning);
    expect(names.length).toBeGreaterThan(1);
    // Back from the first is the last; on from the last is the first.
    expect(stepEncounter(defaultTuning, -1)).toBe(names[names.length - 1]);
    expect(stepEncounter(choose(defaultTuning, names[names.length - 1] ?? ''), 1)).toBe(names[0]);
    // A step on and a step back land where they began, from every encounter.
    for (const name of names) {
      const t = choose(defaultTuning, name);
      expect(stepEncounter(choose(t, stepEncounter(t, 1)), -1), name).toBe(name);
      expect(stepEncounter(choose(t, stepEncounter(t, -1)), 1), name).toBe(name);
      expect(stepEncounter(t, 1)).toBe(nextEncounter(t));
    }
    // A name the data doesn't list steps into the list either way.
    const lost = choose(defaultTuning, 'no-such-encounter');
    expect(stepEncounter(lost, 1)).toBe(names[0]);
    expect(stepEncounter(lost, -1)).toBe(names[names.length - 1]);
  });
});

describe('an edit of the encounter while a run plays (#316)', () => {
  it('keeps the run\'s own encounter and every other edited number', () => {
    const edited = { ...choose(defaultTuning, 'nutshells'), softlock: { ...defaultTuning.softlock, angleDeg: 33 } };
    const kept = keepEncounter(edited, 'cave');
    expect(currentEncounter(kept)).toBe('cave');
    expect(kept.softlock.angleDeg).toBe(33);
    // The edit itself is untouched (it is the next run's), and a tuning already on the run's encounter is passed as is.
    expect(edited.run.encounter).toBe('nutshells');
    expect(keepEncounter(defaultTuning, 'cave')).toBe(defaultTuning);
    expect(keepEncounter(edited, 'nutshells')).toBe(edited);
  });

  it('leaves the run on its rooms and waves, and the run still replays to the same hash', () => {
    const run = createRun({ seed: 316, tuning: defaultTuning, rooms: [...roomTemplates], weapon: 'hookblade' });
    const before = { encounter: run.params.run.encounter, rooms: JSON.stringify(run.params.run.rooms) };
    expect(before.encounter).toBe('cave');
    for (let i = 0; i < 120; i++) stepRun(run, 0);
    // What the session does with a mid-run F2 change of `run.encounter`.
    setRunTuning(run, keepEncounter(choose(defaultTuning, 'nutshells'), before.encounter));
    for (let i = 0; i < 120; i++) stepRun(run, 0);
    expect(run.params.run.encounter).toBe('cave');
    expect(JSON.stringify(run.params.run.rooms)).toBe(before.rooms);
    expect(run.record.tuningChanges.map((c) => c.tuning.run.encounter)).toEqual(['cave']);
    expect(hashRunState(replayRun(run.record).state)).toBe(hashRunState(run.state));
  });
});

describe('whether the picker is on', () => {
  const health = (encounterPicker?: boolean): ApiResult<HealthResponse> => ({
    ok: true,
    value: { status: 'ok', version: 'dev', ...(encounterPicker === undefined ? {} : { encounterPicker }) },
  });
  const down: ApiResult<HealthResponse> = { ok: false, status: 0, error: 'unreachable', message: 'down' };

  it('is off until the server says on, and tells its listeners', async () => {
    let calls = 0;
    const store = createPickerStore(() => {
      calls++;
      return Promise.resolve(health(true));
    });
    let told = 0;
    store.subscribe(() => told++);
    expect(store.on()).toBe(false);
    await Promise.all([store.ask(), store.ask()]);
    expect(store.on()).toBe(true);
    expect([calls, told]).toEqual([1, 1]);
    await store.ask();
    expect([calls, told]).toEqual([1, 1]);
  });

  it('stays off for a server that says off, or says nothing (an older one)', async () => {
    for (const answer of [health(false), health()]) {
      const store = createPickerStore(() => Promise.resolve(answer));
      let told = 0;
      store.subscribe(() => told++);
      await store.ask();
      expect(store.on()).toBe(false);
      expect(told).toBe(0);
    }
  });

  it('stays off when the server can\'t be reached, and asks again next time', async () => {
    const answers = [down, health(true)];
    const store = createPickerStore(() => Promise.resolve(answers.shift() ?? down));
    await store.ask();
    expect(store.on()).toBe(false);
    await store.ask();
    expect(store.on()).toBe(true);
  });

  it('asks again once its answer is forgotten (the flag flipped off under an open page, #333), and tells its listeners', async () => {
    const answers = [health(true), health(false)];
    let calls = 0;
    const store = createPickerStore(() => {
      calls++;
      return Promise.resolve(answers.shift() ?? down);
    });
    let told = 0;
    store.subscribe(() => told++);
    await store.ask();
    expect([store.on(), calls, told]).toEqual([true, 1, 1]);
    store.forget();
    // The last answer stands until the next one comes.
    expect([store.on(), calls]).toEqual([true, 1]);
    await store.ask();
    expect([store.on(), calls, told]).toEqual([false, 2, 2]);
  });
});
