import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('enables dev CORS outside production only', () => {
    expect(loadConfig({}).devCors).toBe(true);
    expect(loadConfig({ NODE_ENV: 'production' }).devCors).toBe(false);
    // Playtest runs (rooms from the client, no pace check) everywhere but production (#204).
    expect(loadConfig({}).playtestRuns).toBe(true);
    expect(loadConfig({ NODE_ENV: 'production' }).playtestRuns).toBe(false);
  });

  it('turns the encounter picker on outside production, and in production only when ENCOUNTER_PICKER says so (#330)', () => {
    expect(loadConfig({}).encounterPicker).toBe(true);
    expect(loadConfig({ NODE_ENV: 'production' }).encounterPicker).toBe(false);
    for (const on of ['1', 'true', 'TRUE', ' 1 ']) expect(loadConfig({ NODE_ENV: 'production', ENCOUNTER_PICKER: on }).encounterPicker, on).toBe(true);
    for (const off of ['0', 'false']) {
      expect(loadConfig({ ENCOUNTER_PICKER: off }).encounterPicker, off).toBe(false);
      expect(loadConfig({ NODE_ENV: 'production', ENCOUNTER_PICKER: off }).encounterPicker, off).toBe(false);
    }
    // Unset, empty or not a switch: the default, so a typo never turns it on in production.
    for (const other of ['', 'yes', 'on', 'nutshells']) {
      expect(loadConfig({ NODE_ENV: 'production', ENCOUNTER_PICKER: other }).encounterPicker, other).toBe(false);
      expect(loadConfig({ ENCOUNTER_PICKER: other }).encounterPicker, other).toBe(true);
    }
  });

  it('reads the build version', () => {
    expect(loadConfig({}).version).toBe('dev');
    expect(loadConfig({ APP_VERSION: 'deadbeef' }).version).toBe('deadbeef');
  });
});
