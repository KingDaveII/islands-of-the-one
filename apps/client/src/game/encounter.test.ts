import { defaultTuning, DRAWABLE_CHARS } from '@iot/shared';
import { encounterNames } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { choose, currentEncounter, encounterField, encounterLabel, nextEncounter } from './encounter.js';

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
    expect(encounterField(defaultTuning)).toEqual({});
    expect(encounterField(choose(defaultTuning, 'cave'))).toEqual({});
    expect(encounterField(choose(defaultTuning, 'nutshells'))).toEqual({ encounter: 'nutshells' });
  });
});
