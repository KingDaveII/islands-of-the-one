import { defaultTuning, DRAWABLE_CHARS, type HealthResponse } from '@iot/shared';
import { encounterNames } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../api.js';
import { choose, createPickerStore, currentEncounter, encounterField, encounterLabel, nextEncounter, startTuning } from './encounter.js';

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
});
