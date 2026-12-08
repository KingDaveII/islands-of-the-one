import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FALLBACK, nightKey, resolve, weekdayOf } from '../scripts/steer-resolve.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '../scripts/steer-resolve.mjs');
const SHIPPED = readFileSync(join(HERE, '../steering/config.json'), 'utf8');

/** The config with the profile from the task (light early in the week, heavy at the weekend). */
function config(patch = {}) {
  return {
    schema: 'steer-config/v1',
    presets: {
      off: { max_tasks: 0, wall_minutes: 0, pixellab_night_cap: 0, roles: [] },
      light: {
        max_tasks: 2,
        wall_minutes: 60,
        pixellab_night_cap: 20,
        roles: ['lead-dev', 'reviewer'],
      },
      normal: {
        max_tasks: 4,
        wall_minutes: 150,
        pixellab_night_cap: 60,
        roles: ['lead-dev', 'art-director', 'game-designer', 'lore-writer', 'reviewer'],
      },
      heavy: {
        max_tasks: 7,
        wall_minutes: 240,
        pixellab_night_cap: 150,
        roles: ['lead-dev', 'art-director', 'game-designer', 'lore-writer', 'ops', 'reviewer'],
      },
    },
    weekday_profile: {
      mon: 'light',
      tue: 'light',
      wed: 'normal',
      thu: 'normal',
      fri: 'normal',
      sat: 'heavy',
      sun: 'heavy',
    },
    overrides: [],
    skip_tonight: false,
    roles_disabled: [],
    pins: [],
    pixellab: { floor: 100, billing_anchor_day: 15 },
    ...patch,
  };
}

/** Resolve a config object at a time, with no hard ceilings unless given. */
function at(now, cfg = config(), env = {}) {
  return resolve(typeof cfg === 'string' ? cfg : JSON.stringify(cfg), { now: new Date(now), env });
}

// Friday night: the run at 02:07 on Saturday 2026-12-12 (CET).
const FRI_NIGHT = '2026-12-12T02:07:00+01:00';

describe('the night key', () => {
  it('a run after midnight belongs to the night before', () => {
    expect(nightKey(new Date('2026-12-12T02:07:00+01:00'))).toBe('2026-12-11');
    expect(nightKey(new Date('2026-12-12T04:37:00+01:00'))).toBe('2026-12-11');
    expect(nightKey(new Date('2026-12-11T23:30:00+01:00'))).toBe('2026-12-11');
    expect(nightKey(new Date('2026-12-12T00:00:00+01:00'))).toBe('2026-12-11');
  });

  it('the night ends at 06:00 Berlin time', () => {
    expect(nightKey(new Date('2026-12-12T05:59:59+01:00'))).toBe('2026-12-11');
    expect(nightKey(new Date('2026-12-12T06:00:00+01:00'))).toBe('2026-12-12');
  });

  it('uses Berlin time, not the machine clock or UTC', () => {
    // 23:30 UTC on the 11th is 00:30 on the 12th in Berlin: still Friday night.
    expect(nightKey(new Date('2026-12-11T23:30:00Z'))).toBe('2026-12-11');
    // 05:30 UTC is 06:30 in Berlin: Saturday's night has begun (its day, really).
    expect(nightKey(new Date('2026-12-12T05:30:00Z'))).toBe('2026-12-12');
  });

  it('across the spring change (2026-03-29, 02:00 CET → 03:00 CEST)', () => {
    // 02:07 does not exist that night; the scheduler's 03:07 CEST still belongs to Saturday.
    expect(nightKey(new Date('2026-03-29T01:30:00+01:00'))).toBe('2026-03-28');
    expect(nightKey(new Date('2026-03-29T03:07:00+02:00'))).toBe('2026-03-28');
    expect(nightKey(new Date('2026-03-29T04:37:00+02:00'))).toBe('2026-03-28');
    // Six real hours back from 07:00 CEST is midnight CET: the new day.
    expect(nightKey(new Date('2026-03-29T06:59:00+02:00'))).toBe('2026-03-28');
    expect(nightKey(new Date('2026-03-29T07:00:00+02:00'))).toBe('2026-03-29');
  });

  it('across the autumn change (2026-10-25, 03:00 CEST → 02:00 CET)', () => {
    // 02:07 happens twice that night; both belong to Saturday.
    expect(nightKey(new Date('2026-10-25T02:07:00+02:00'))).toBe('2026-10-24');
    expect(nightKey(new Date('2026-10-25T02:07:00+01:00'))).toBe('2026-10-24');
    expect(nightKey(new Date('2026-10-25T04:59:00+01:00'))).toBe('2026-10-24');
    expect(nightKey(new Date('2026-10-25T05:00:00+01:00'))).toBe('2026-10-25');
  });

  it('names the weekday of a night', () => {
    expect(weekdayOf('2026-12-11')).toBe('fri');
    expect(weekdayOf('2026-12-13')).toBe('sun');
    expect(weekdayOf('2026-12-14')).toBe('mon');
  });
});

describe('precedence', () => {
  it('the weekday profile: Friday night is normal, even though the run is on Saturday', () => {
    const out = at(FRI_NIGHT);
    expect(out).toMatchObject({
      night: '2026-12-11',
      weekday: 'fri',
      source: 'weekday_profile',
      preset: 'normal',
      max_tasks: 4,
      wall_minutes: 150,
      pixellab_night_cap: 60,
      pixellab_floor: 100,
      skip: false,
    });
    expect(out.error).toBeUndefined();
    expect(at('2026-12-13T02:07:00+01:00').preset).toBe('heavy'); // Saturday night
    expect(at('2026-12-15T02:07:00+01:00').preset).toBe('light'); // Monday night
  });

  it('a day missing from the profile falls back to normal', () => {
    const cfg = config({ weekday_profile: { mon: 'light' } });
    expect(at(FRI_NIGHT, cfg)).toMatchObject({ source: 'default', preset: 'normal', max_tasks: 4 });
    expect(at(FRI_NIGHT, config({ weekday_profile: undefined })).preset).toBe('normal');
  });

  it('an override for tonight replaces the profile, field by field', () => {
    const cfg = config({
      overrides: [
        {
          night: '2026-12-11',
          preset: 'heavy',
          pixellab_night_cap: 200,
          max_tasks: 6,
          expires: '2026-12-12T09:00:00+01:00',
          note: 'end of the usage week',
        },
      ],
    });
    expect(at(FRI_NIGHT, cfg)).toMatchObject({
      source: 'override',
      preset: 'heavy',
      max_tasks: 6,
      wall_minutes: 240,
      pixellab_night_cap: 200,
      note: 'end of the usage week',
    });
  });

  it('an override without a preset changes only its fields on top of the profile', () => {
    const cfg = config({
      overrides: [
        { night: '2026-12-11', pixellab_night_cap: 0, expires: '2026-12-12T09:00:00+01:00' },
      ],
    });
    expect(at(FRI_NIGHT, cfg)).toMatchObject({
      source: 'override',
      preset: 'normal',
      max_tasks: 4,
      pixellab_night_cap: 0,
    });
  });

  it('the newest (last) unexpired override for tonight wins', () => {
    const cfg = config({
      overrides: [
        { night: '2026-12-11', preset: 'heavy', expires: '2026-12-12T09:00:00+01:00' },
        { night: '2026-12-11', preset: 'light', expires: '2026-12-12T09:00:00+01:00' },
        { night: '2026-12-11', preset: 'off', expires: '2026-12-12T01:00:00+01:00' }, // expired
        { night: '2026-12-12', preset: 'off', expires: '2026-12-13T09:00:00+01:00' }, // another night
      ],
    });
    expect(at(FRI_NIGHT, cfg)).toMatchObject({ source: 'override', preset: 'light', max_tasks: 2 });
  });

  it('an expired override is ignored', () => {
    const cfg = config({
      overrides: [{ night: '2026-12-11', preset: 'heavy', expires: '2026-12-12T02:00:00+01:00' }],
    });
    expect(at(FRI_NIGHT, cfg)).toMatchObject({ source: 'weekday_profile', preset: 'normal' });
  });

  it('skip_tonight beats every override and the profile', () => {
    const cfg = config({
      skip_tonight: true,
      overrides: [{ night: '2026-12-11', preset: 'heavy', expires: '2026-12-12T09:00:00+01:00' }],
    });
    expect(at(FRI_NIGHT, cfg)).toMatchObject({
      source: 'skip_tonight',
      skip: true,
      max_tasks: 0,
      wall_minutes: 0,
      pixellab_night_cap: 0,
      roles: [],
    });
  });

  it('roles_disabled is taken out of the roles last, overrides included', () => {
    const cfg = config({
      roles_disabled: ['art-director', 'lore-writer'],
      overrides: [{ night: '2026-12-11', preset: 'heavy', expires: '2026-12-12T09:00:00+01:00' }],
    });
    expect(at(FRI_NIGHT, cfg).roles).toEqual(['lead-dev', 'game-designer', 'ops', 'reviewer']);
  });

  it('passes the pins through', () => {
    expect(at(FRI_NIGHT, config({ pins: [12, 40] })).pins).toEqual([12, 40]);
  });
});

describe('hard ceilings from the environment', () => {
  const heavy = config({
    overrides: [
      {
        night: '2026-12-11',
        preset: 'heavy',
        pixellab_night_cap: 500,
        max_tasks: 20,
        wall_minutes: 600,
        expires: '2026-12-12T09:00:00+01:00',
      },
    ],
    pixellab: { floor: 10 },
  });
  const env = {
    HARD_MAX_TASKS: '8',
    HARD_WALL_MINUTES: '240',
    PIXELLAB_HARD_NIGHT_MAX: '200',
    PIXELLAB_HARD_FLOOR: '100',
  };

  it('clamp the result: upper bounds on tasks, minutes and the cap; a lower bound on the floor', () => {
    expect(at(FRI_NIGHT, heavy, env)).toMatchObject({
      max_tasks: 8,
      wall_minutes: 240,
      pixellab_night_cap: 200,
      pixellab_floor: 100,
    });
  });

  it('values inside the ceilings stay as they are', () => {
    expect(at(FRI_NIGHT, config(), env)).toMatchObject({
      max_tasks: 4,
      wall_minutes: 150,
      pixellab_night_cap: 60,
      pixellab_floor: 100,
    });
    expect(at(FRI_NIGHT, config({ pixellab: { floor: 300 } }), env).pixellab_floor).toBe(300);
  });

  it('an unset (or empty) ceiling does not clamp', () => {
    expect(at(FRI_NIGHT, heavy, {})).toMatchObject({
      max_tasks: 20,
      wall_minutes: 600,
      pixellab_night_cap: 500,
      pixellab_floor: 10,
    });
    expect(at(FRI_NIGHT, heavy, { HARD_MAX_TASKS: '' }).max_tasks).toBe(20);
  });

  it('a ceiling that is set but not a whole number clamps to 0', () => {
    expect(at(FRI_NIGHT, heavy, { PIXELLAB_HARD_NIGHT_MAX: 'lots' }).pixellab_night_cap).toBe(0);
  });

  it('clamp the fallback too', () => {
    expect(at(FRI_NIGHT, '{', { HARD_MAX_TASKS: '1', PIXELLAB_HARD_FLOOR: '150' })).toMatchObject({
      max_tasks: 1,
      pixellab_floor: 150,
    });
  });
});

describe('a broken config resolves to light with no PixelLab spend', () => {
  const broken = {
    'JSON that does not parse': '{"schema": ',
    'a wrong schema': JSON.stringify(config({ schema: 'steer-config/v2' })),
    'an unknown preset in the profile': JSON.stringify(
      config({ weekday_profile: { ...config().weekday_profile, fri: 'huge' } }),
    ),
    'an unknown preset in an override': JSON.stringify(
      config({
        overrides: [{ night: '2026-12-11', preset: 'huge', expires: '2026-12-12T09:00:00+01:00' }],
      }),
    ),
    'an override with no expiry': JSON.stringify(
      config({ overrides: [{ night: '2026-12-11', preset: 'heavy' }] }),
    ),
    'a negative number in a preset': JSON.stringify(
      config({
        presets: { ...config().presets, normal: { ...config().presets.normal, max_tasks: -1 } },
      }),
    ),
    'an unknown role': JSON.stringify(config({ roles_disabled: ['producer'] })),
    'a missing floor': JSON.stringify(config({ pixellab: {} })),
    null: 'null',
    'a list': '[]',
    'a string': '"light"',
    'an empty file': '',
  };

  for (const [what, text] of Object.entries(broken)) {
    it(what, () => {
      const out = at(FRI_NIGHT, text);
      expect(out).toMatchObject({
        night: '2026-12-11',
        source: 'fallback',
        preset: 'light',
        max_tasks: FALLBACK.max_tasks,
        wall_minutes: FALLBACK.wall_minutes,
        pixellab_night_cap: 0,
        roles: ['lead-dev', 'reviewer'],
      });
      expect(typeof out.error).toBe('string');
      expect(out.error.length).toBeGreaterThan(0);
    });
  }

  it('no config at all', () => {
    const out = resolve(null, { now: new Date(FRI_NIGHT), env: {} });
    expect(out).toMatchObject({
      preset: 'light',
      pixellab_night_cap: 0,
      error: 'no config could be read',
    });
  });

  it('says why', () => {
    expect(at(FRI_NIGHT, broken['a wrong schema']).error).toContain('steer-config/v2');
    expect(at(FRI_NIGHT, broken['an unknown preset in the profile']).error).toContain('huge');
  });
});

describe('the shipped steering/config.json', () => {
  // The file is David's, and the steering app changes it through PRs that need this check to pass:
  // only its validity is pinned here, never the presets, roles or pins he has chosen.
  it('resolves without an error on every night of a week, to one of its own presets', () => {
    const presets = Object.keys(JSON.parse(SHIPPED).presets);
    for (let i = 0; i < 7; i++) {
      const out = at(`2026-12-${String(8 + i).padStart(2, '0')}T02:07:00+01:00`, SHIPPED);
      expect(out.error).toBeUndefined();
      expect(out.source).not.toBe('fallback');
      expect(presets).toContain(out.preset);
    }
  });
});

describe('the command line', () => {
  /** @param {string[]} args @param {string} [input] */
  function cli(args, input) {
    const res = spawnSync(process.execPath, [SCRIPT, ...args], {
      input,
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '' },
    });
    return { code: res.status, out: res.stdout.trim(), err: res.stderr };
  }

  it('reads a config from stdin and prints the settings as JSON', () => {
    const { code, out } = cli(['--now', FRI_NIGHT], JSON.stringify(config()));
    expect(code).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ night: '2026-12-11', preset: 'normal' });
  });

  it('reads a path and prints one field', () => {
    const dir = mkdtempSync(join(tmpdir(), 'steer-resolve-'));
    const path = join(dir, 'config.json');
    writeFileSync(path, JSON.stringify(config()));
    expect(cli([path, '--now', FRI_NIGHT, '--field', 'max_tasks']).out).toBe('4');
    expect(cli([path, '--now', FRI_NIGHT, '--field', 'night']).out).toBe('2026-12-11');
    expect(JSON.parse(cli([path, '--now', FRI_NIGHT, '--field', 'roles']).out)).toEqual([
      'lead-dev',
      'art-director',
      'game-designer',
      'lore-writer',
      'reviewer',
    ]);
    rmSync(dir, { recursive: true, force: true });
  });

  it('never fails on a broken or missing config', () => {
    expect(cli(['--now', FRI_NIGHT, '--field', 'pixellab_night_cap'], 'nope')).toMatchObject({
      code: 0,
      out: '0',
    });
    expect(cli(['/no/such/config.json', '--field', 'error']).out).toBe('no config could be read');
  });

  it('refuses a --now that is not a time', () => {
    expect(cli(['--now', 'tonight'], '{}').code).toBe(2);
  });
});
