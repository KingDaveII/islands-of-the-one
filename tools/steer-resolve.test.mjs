import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  instantOf,
  load,
  localTime,
  occurrences,
  sessionById,
  sessionFor,
  taskModel,
  validate,
  wallTime,
} from '../scripts/steer-resolve.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '../scripts/steer-resolve.mjs');
const SHIPPED = readFileSync(join(HERE, '../steering/config.json'), 'utf8');

const LIGHT = ['lead-dev', 'reviewer'];
const NORMAL = ['lead-dev', 'art-director', 'game-designer', 'lore-writer', 'reviewer'];
const HEAVY = ['lead-dev', 'art-director', 'game-designer', 'lore-writer', 'ops', 'reviewer'];

/** A fixed calendar: 02:07 every day (heavy on Sunday and Monday), never the shipped file. */
function config(patch = {}, sessions = {}) {
  return {
    schema: 'steer-config/v2',
    timezone: 'Europe/Berlin',
    presets: {
      off: { max_tasks: 0, wall_minutes: 0, pixellab_cap: 0, roles: [] },
      light: { max_tasks: 2, wall_minutes: 60, pixellab_cap: 20, roles: LIGHT },
      normal: { max_tasks: 4, wall_minutes: 150, pixellab_cap: 60, roles: NORMAL },
      heavy: { max_tasks: 7, wall_minutes: 240, pixellab_cap: 150, roles: HEAVY },
    },
    sessions: {
      repeating: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({
        id: `${day}-0207`,
        day,
        at: '02:07',
        preset: day === 'sun' || day === 'mon' ? 'heavy' : 'normal',
      })),
      once: [],
      changed: [],
      ...sessions,
    },
    roles_disabled: [],
    pins: [],
    pixellab: { floor: 100, billing_anchor_day: 15 },
    usage_week: { resets_day: 'mon', resets_at: '17:00' },
    ...patch,
  };
}

/** The sessions of a config (an object or text) between two times, with no hard ceilings. */
function between(from, to, cfg = config(), options = {}) {
  return occurrences(
    typeof cfg === 'string' ? cfg : JSON.stringify(cfg),
    new Date(from),
    new Date(to),
    { env: {}, ...options },
  );
}

/** The week of Monday 2026-12-07, in Berlin (CET). */
const WEEK = ['2026-12-07T00:00:00+01:00', '2026-12-14T00:00:00+01:00'];
const brief = (list) => list.map((s) => `${s.id} ${s.preset}${s.repeats ? '' : ' once'}`);

describe('occurrences', () => {
  it('a week of the repeating pattern: one a day at 02:07, each with its weight', () => {
    const week = between(...WEEK);
    expect(brief(week)).toEqual([
      '2026-12-07-0207 heavy',
      '2026-12-08-0207 normal',
      '2026-12-09-0207 normal',
      '2026-12-10-0207 normal',
      '2026-12-11-0207 normal',
      '2026-12-12-0207 normal',
      '2026-12-13-0207 heavy',
    ]);
    expect(week[0]).toEqual({
      id: '2026-12-07-0207',
      date: '2026-12-07',
      at: '02:07',
      day: 'mon',
      preset: 'heavy',
      repeats: true,
      repeating: 'mon-0207',
      max_tasks: 7,
      wall_minutes: 240,
      pixellab_cap: 150,
      pixellab_floor: 100,
      roles: HEAVY,
      pins: [],
      models: {
        producer: 'default',
        'lead-dev': 'default',
        'game-designer': 'default',
        'lore-writer': 'default',
        'art-director': 'default',
        ops: 'default',
        reviewer: 'default',
      },
      models_own: {},
      models_allowed: ['default'],
      start: '2026-12-07T01:07:00.000Z',
      end: '2026-12-07T05:07:00.000Z',
      branch: 'claude/session-2026-12-07-0207',
      report: 'docs/reports/2026-12-07-0207.md',
    });
  });

  it('the same config and times give the same sessions (a replay)', () => {
    const text = JSON.stringify(
      config({}, { once: [{ date: '2026-12-10', at: '14:00', preset: 'light' }] }),
    );
    const a = occurrences(text, new Date(WEEK[0]), new Date(WEEK[1]), { env: {} });
    const b = occurrences(text, new Date(WEEK[0]), new Date(WEEK[1]), { env: {} });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // And a parsed config gives what its text gives.
    expect(
      occurrences(load(text).config, new Date(WEEK[0]), new Date(WEEK[1]), { env: {} }),
    ).toEqual(a);
  });

  it('from is inside, to is outside', () => {
    expect(brief(between('2026-12-08T02:07:00+01:00', '2026-12-09T02:07:00+01:00'))).toEqual([
      '2026-12-08-0207 normal',
    ]);
  });

  it('a one-off session, with numbers and roles of its own', () => {
    const cfg = config(
      {},
      {
        once: [
          { date: '2026-12-10', at: '14:00', preset: 'heavy' },
          {
            date: '2026-12-11',
            at: '20:15',
            preset: 'light',
            max_tasks: 5,
            wall_minutes: 30,
            pixellab_cap: 0,
            roles: ['art-director'],
          },
        ],
      },
    );
    const once = between(...WEEK, cfg).filter((s) => !s.repeats);
    expect(once[0]).toMatchObject({
      id: '2026-12-10-1400',
      day: 'thu',
      preset: 'heavy',
      repeats: false,
      max_tasks: 7,
      wall_minutes: 240,
      start: '2026-12-10T13:00:00.000Z',
      end: '2026-12-10T17:00:00.000Z',
      branch: 'claude/session-2026-12-10-1400',
    });
    expect(once[0].repeating).toBeUndefined();
    expect(once[1]).toMatchObject({
      id: '2026-12-11-2015',
      preset: 'light',
      max_tasks: 5,
      wall_minutes: 30,
      pixellab_cap: 0,
      roles: ['art-director'],
      end: '2026-12-11T19:45:00.000Z',
    });
  });

  it('a changed occurrence: another time and weight, that one day only', () => {
    const cfg = config(
      {},
      { changed: [{ repeating: 'wed-0207', date: '2026-12-09', at: '03:00', preset: 'light' }] },
    );
    const two = between('2026-12-09T00:00:00+01:00', '2026-12-17T00:00:00+01:00', cfg).filter(
      (s) => s.day === 'wed',
    );
    expect(two[0]).toMatchObject({
      id: '2026-12-09-0300',
      at: '03:00',
      preset: 'light',
      repeats: true,
      repeating: 'wed-0207',
      changed: true,
      max_tasks: 2,
      wall_minutes: 60,
    });
    expect(two[1]).toMatchObject({ id: '2026-12-16-0207', preset: 'normal' });
    expect(two[1].changed).toBeUndefined();
  });

  it('a changed occurrence keeps what it does not name, and may carry its own numbers', () => {
    const cfg = config(
      {},
      { changed: [{ repeating: 'thu-0207', date: '2026-12-10', pixellab_cap: 5 }] },
    );
    expect(between(...WEEK, cfg)[3]).toMatchObject({
      id: '2026-12-10-0207',
      preset: 'normal',
      max_tasks: 4,
      pixellab_cap: 5,
      changed: true,
    });
  });

  it('a skipped occurrence is not there, unless asked for', () => {
    const cfg = config(
      {},
      { changed: [{ repeating: 'thu-0207', date: '2026-12-10', skip: true }] },
    );
    expect(brief(between(...WEEK, cfg))).not.toContain('2026-12-10-0207 normal');
    expect(between(...WEEK, cfg)).toHaveLength(6);
    const all = between(...WEEK, cfg, { skipped: true });
    expect(all).toHaveLength(7);
    expect(all[3]).toMatchObject({ id: '2026-12-10-0207', skip: true, repeating: 'thu-0207' });
  });

  it('roles_disabled is taken out of every session, a one-off with its own roles included', () => {
    const cfg = config(
      { roles_disabled: ['art-director', 'lore-writer'] },
      {
        once: [
          { date: '2026-12-10', at: '14:00', preset: 'light', roles: ['art-director', 'ops'] },
        ],
      },
    );
    const week = between(...WEEK, cfg);
    expect(week[0].roles).toEqual(['lead-dev', 'game-designer', 'ops', 'reviewer']);
    expect(week.find((s) => !s.repeats).roles).toEqual(['ops']);
  });

  it('passes the pins and the floor through', () => {
    const s = between(...WEEK, config({ pins: [12, 40], pixellab: { floor: 250 } }))[0];
    expect(s.pins).toEqual([12, 40]);
    expect(s.pixellab_floor).toBe(250);
  });

  it('uses the config’s time zone', () => {
    const s = between(...WEEK, config({ timezone: 'America/New_York' }))[0];
    expect(s).toMatchObject({ id: '2026-12-07-0207', start: '2026-12-07T07:07:00.000Z' });
  });
});

describe('daylight saving', () => {
  it('a time that does not exist runs at the next valid minute (2026-03-29, 02:00 → 03:00)', () => {
    const day = between('2026-03-29T00:00:00+01:00', '2026-03-30T00:00:00+02:00');
    expect(day).toHaveLength(1);
    // 02:07 is skipped: it runs at 03:00 CEST, and keeps the id of its scheduled time.
    expect(day[0]).toMatchObject({
      id: '2026-03-29-0207',
      at: '02:07',
      start: '2026-03-29T01:00:00.000Z',
    });
    expect(localTime('Europe/Berlin', new Date(day[0].start)).at).toBe('03:00');
    // The days around it are as ever.
    expect(between('2026-03-28T00:00:00+01:00', '2026-03-29T00:00:00+01:00')[0].start).toBe(
      '2026-03-28T01:07:00.000Z',
    );
    expect(between('2026-03-30T00:00:00+02:00', '2026-03-31T00:00:00+02:00')[0].start).toBe(
      '2026-03-30T00:07:00.000Z',
    );
  });

  it('a time that happens twice runs the first time only (2026-10-25, 03:00 → 02:00)', () => {
    const day = between('2026-10-25T00:00:00+02:00', '2026-10-26T00:00:00+01:00');
    expect(day).toHaveLength(1);
    // The first 02:07 is CEST (00:07 UTC), not the second (01:07 UTC).
    expect(day[0]).toMatchObject({ id: '2026-10-25-0207', start: '2026-10-25T00:07:00.000Z' });
    expect(
      sessionFor(config(), new Date('2026-10-25T02:10:00+02:00'), { env: {} }).session.id,
    ).toBe('2026-10-25-0207');
    expect(sessionFor(config(), new Date('2026-10-25T02:10:00+01:00'), { env: {} }).session).toBe(
      null,
    );
  });

  it('instantOf: plain, skipped and doubled times', () => {
    const at = (date, time) =>
      new Date(instantOf('Europe/Berlin', wallTime(date, time))).toISOString();
    expect(at('2026-12-10', '14:00')).toBe('2026-12-10T13:00:00.000Z');
    expect(at('2026-07-10', '14:00')).toBe('2026-07-10T12:00:00.000Z');
    expect(at('2026-03-29', '02:00')).toBe('2026-03-29T01:00:00.000Z');
    expect(at('2026-03-29', '02:59')).toBe('2026-03-29T01:00:00.000Z');
    expect(at('2026-03-29', '03:00')).toBe('2026-03-29T01:00:00.000Z');
    expect(at('2026-03-29', '01:59')).toBe('2026-03-29T00:59:00.000Z');
    expect(at('2026-10-25', '02:30')).toBe('2026-10-25T00:30:00.000Z');
    expect(at('2026-10-25', '03:00')).toBe('2026-10-25T02:00:00.000Z');
  });
});

describe('the session that is starting now', () => {
  const at = (now, cfg = config(), env = {}) =>
    sessionFor(typeof cfg === 'string' ? cfg : JSON.stringify(cfg), new Date(now), { env });

  it('from its start until 20 minutes after', () => {
    expect(at('2026-12-12T02:07:00+01:00').session).toMatchObject({ id: '2026-12-12-0207' });
    expect(at('2026-12-12T02:27:00+01:00').session).toMatchObject({ id: '2026-12-12-0207' });
    expect(at('2026-12-12T02:27:01+01:00').session).toBe(null);
    expect(at('2026-12-12T02:06:59+01:00').session).toBe(null);
  });

  it('none says why', () => {
    const none = at('2026-12-12T12:00:00+01:00');
    expect(none.session).toBe(null);
    expect(none.reason).toContain('no session starts');
  });

  it('a skipped occurrence is none; a changed one is found at its new time', () => {
    const cfg = config(
      {},
      {
        changed: [
          { repeating: 'thu-0207', date: '2026-12-10', skip: true },
          { repeating: 'wed-0207', date: '2026-12-09', at: '03:00', preset: 'light' },
        ],
      },
    );
    expect(at('2026-12-10T02:10:00+01:00', cfg).session).toBe(null);
    expect(at('2026-12-09T02:10:00+01:00', cfg).session).toBe(null);
    expect(at('2026-12-09T03:10:00+01:00', cfg).session).toMatchObject({
      id: '2026-12-09-0300',
      preset: 'light',
    });
  });

  it('by its id, hours later', () => {
    const text = JSON.stringify(config());
    expect(sessionById(text, '2026-12-13-0207', { env: {} })).toMatchObject({
      preset: 'heavy',
      pixellab_cap: 150,
    });
    expect(sessionById(text, '2026-12-13-0300', { env: {} })).toBe(null);
    expect(sessionById(text, 'tonight', { env: {} })).toBe(null);
    expect(sessionById('{', '2026-12-13-0207', { env: {} })).toBe(null);
  });
});

describe('hard ceilings from the environment', () => {
  const big = config(
    { pixellab: { floor: 10 } },
    {
      once: [
        {
          date: '2026-12-10',
          at: '14:00',
          preset: 'heavy',
          max_tasks: 20,
          wall_minutes: 600,
          pixellab_cap: 500,
        },
      ],
      repeating: [],
    },
  );
  const env = {
    HARD_MAX_TASKS: '8',
    HARD_WALL_MINUTES: '240',
    PIXELLAB_HARD_NIGHT_MAX: '200',
    PIXELLAB_HARD_FLOOR: '100',
  };
  const one = (cfg, e) => between(...WEEK, cfg, { env: e })[0];

  it('clamp the result: upper bounds on tasks, minutes and the cap; a lower bound on the floor', () => {
    expect(one(big, env)).toMatchObject({
      max_tasks: 8,
      wall_minutes: 240,
      pixellab_cap: 200,
      pixellab_floor: 100,
      end: '2026-12-10T17:00:00.000Z',
    });
  });

  it('values inside the ceilings stay as they are', () => {
    expect(one(config(), env)).toMatchObject({
      max_tasks: 7,
      wall_minutes: 240,
      pixellab_cap: 150,
      pixellab_floor: 100,
    });
    expect(one(config({ pixellab: { floor: 300 } }), env).pixellab_floor).toBe(300);
  });

  it('an unset (or empty) ceiling does not clamp', () => {
    expect(one(big, {})).toMatchObject({
      max_tasks: 20,
      wall_minutes: 600,
      pixellab_cap: 500,
      pixellab_floor: 10,
    });
    expect(one(big, { HARD_MAX_TASKS: '' }).max_tasks).toBe(20);
  });

  it('a ceiling that is set but not a whole number clamps to 0', () => {
    expect(one(big, { PIXELLAB_HARD_NIGHT_MAX: 'lots' }).pixellab_cap).toBe(0);
  });
});

describe('sessions never overlap', () => {
  const why = (sessions) => validate(JSON.stringify(config({}, sessions)));

  it('a one-off inside a repeating session is refused, naming both', () => {
    // Thursday's 02:07 runs 150 minutes, to 04:37.
    const bad = why({ once: [{ date: '2026-12-10', at: '04:00', preset: 'light' }] });
    expect(bad).toContain('overlap');
    expect(bad).toContain('2026-12-10-0207');
    expect(bad).toContain('2026-12-10-0400');
    expect(why({ once: [{ date: '2026-12-10', at: '04:37', preset: 'light' }] })).toBe(null);
  });

  it('a one-off that runs into the next session is refused', () => {
    expect(why({ once: [{ date: '2026-12-10', at: '01:30', preset: 'light' }] })).toContain(
      'overlap',
    );
    expect(why({ once: [{ date: '2026-12-10', at: '01:07', preset: 'light' }] })).toBe(null);
  });

  it('its own wall_minutes decide its length', () => {
    const once = { date: '2026-12-10', at: '01:30', preset: 'light' };
    expect(why({ once: [{ ...once, wall_minutes: 30 }] })).toBe(null);
    expect(why({ once: [{ ...once, at: '00:00', wall_minutes: 130 }] })).toContain('overlap');
  });

  it('across midnight', () => {
    expect(why({ once: [{ date: '2026-12-09', at: '23:30', preset: 'heavy' }] })).toContain(
      '2026-12-10-0207',
    );
  });

  it('two repeating sessions on a day, and from Sunday into Monday', () => {
    const rep = (id, day, at, preset) => ({ id, day, at, preset });
    expect(
      why({ repeating: [rep('a', 'mon', '02:00', 'normal'), rep('b', 'mon', '04:00', 'light')] }),
    ).toContain('overlap');
    expect(
      why({ repeating: [rep('a', 'sun', '23:00', 'heavy'), rep('b', 'mon', '02:00', 'light')] }),
    ).toContain('overlap');
    expect(
      why({ repeating: [rep('a', 'mon', '02:00', 'normal'), rep('b', 'mon', '04:30', 'light')] }),
    ).toBe(null);
  });

  it('a changed occurrence moved onto another session is refused; a skipped one frees its slot', () => {
    const once = [{ date: '2026-12-10', at: '05:00', preset: 'light' }];
    expect(
      why({ once, changed: [{ repeating: 'thu-0207', date: '2026-12-10', at: '03:00' }] }),
    ).toContain('overlap');
    const inside = [{ date: '2026-12-10', at: '03:00', preset: 'light' }];
    expect(why({ once: inside })).toContain('overlap');
    expect(
      why({ once: inside, changed: [{ repeating: 'thu-0207', date: '2026-12-10', skip: true }] }),
    ).toBe(null);
  });

  it('two sessions at the same minute, even of no length', () => {
    const once = { date: '2026-12-10', at: '12:00', preset: 'off' };
    expect(why({ once: [once, once] })).toContain('overlap');
  });
});

describe('a config that does not validate has no sessions, and says why', () => {
  const rep = config().sessions.repeating;
  const broken = {
    'JSON that does not parse': '{"schema": ',
    'the old schema': JSON.stringify(config({ schema: 'steer-config/v1' })),
    'no time zone': JSON.stringify(config({ timezone: undefined })),
    'an unknown time zone': JSON.stringify(config({ timezone: 'Europe/Atlantis' })),
    'an unknown preset in a repeating session': JSON.stringify(
      config({}, { repeating: [{ id: 'mon-0207', day: 'mon', at: '02:07', preset: 'huge' }] }),
    ),
    'an unknown preset in a one-off': JSON.stringify(
      config({}, { once: [{ date: '2026-12-10', at: '14:00', preset: 'huge' }] }),
    ),
    'an unknown day': JSON.stringify(
      config({}, { repeating: [{ id: 'x', day: 'monday', at: '02:07', preset: 'light' }] }),
    ),
    'a time that is not one': JSON.stringify(
      config({}, { once: [{ date: '2026-12-10', at: '24:00', preset: 'light' }] }),
    ),
    'a date that is not one': JSON.stringify(
      config({}, { once: [{ date: '2026-02-30', at: '14:00', preset: 'light' }] }),
    ),
    'two repeating sessions with one id': JSON.stringify(
      config({}, { repeating: [rep[0], { ...rep[0], day: 'tue' }] }),
    ),
    'a change to a session that does not exist': JSON.stringify(
      config({}, { changed: [{ repeating: 'wed-0900', date: '2026-12-09', skip: true }] }),
    ),
    'a change on the wrong weekday': JSON.stringify(
      config({}, { changed: [{ repeating: 'wed-0207', date: '2026-12-10', skip: true }] }),
    ),
    'two changes to one occurrence': JSON.stringify(
      config(
        {},
        {
          changed: [
            { repeating: 'wed-0207', date: '2026-12-09', at: '03:00' },
            { repeating: 'wed-0207', date: '2026-12-09', skip: true },
          ],
        },
      ),
    ),
    'a negative number in a preset': JSON.stringify(
      config({
        presets: { ...config().presets, normal: { ...config().presets.normal, max_tasks: -1 } },
      }),
    ),
    'a bad number in a one-off': JSON.stringify(
      config(
        {},
        { once: [{ date: '2026-12-10', at: '14:00', preset: 'light', wall_minutes: 1.5 }] },
      ),
    ),
    'an unknown role': JSON.stringify(config({ roles_disabled: ['producer'] })),
    'an unknown role in a one-off': JSON.stringify(
      config({}, { once: [{ date: '2026-12-10', at: '14:00', preset: 'light', roles: ['dev'] }] }),
    ),
    'a missing floor': JSON.stringify(config({ pixellab: {} })),
    'no sessions': JSON.stringify(config({ sessions: undefined })),
    'a pile limit of none': JSON.stringify(config({}, { max_unreviewed: 0 })),
    'a usage week without a time': JSON.stringify(config({ usage_week: { resets_day: 'mon' } })),
    'overlapping sessions': JSON.stringify(
      config({}, { once: [{ date: '2026-12-10', at: '03:00', preset: 'light' }] }),
    ),
    null: 'null',
    'a list': '[]',
    'a string': '"light"',
    'an empty file': '',
  };

  for (const [what, text] of Object.entries(broken)) {
    it(what, () => {
      const why = validate(text);
      expect(typeof why).toBe('string');
      expect(why.length).toBeGreaterThan(0);
      expect(load(text).config).toBe(null);
      expect(between(...WEEK, text)).toEqual([]);
      const none = sessionFor(text, new Date('2026-12-12T02:07:00+01:00'), { env: {} });
      expect(none.session).toBe(null);
      expect(none.reason).toContain(why);
    });
  }

  it('no config at all', () => {
    expect(validate(null)).toBe('no config could be read');
    expect(occurrences(null, new Date(WEEK[0]), new Date(WEEK[1]), { env: {} })).toEqual([]);
  });

  it('says why', () => {
    expect(validate(broken['the old schema'])).toContain('steer-config/v1');
    expect(validate(broken['an unknown preset in a one-off'])).toContain('huge');
    expect(validate(broken['a change on the wrong weekday'])).toContain('wed');
  });

  it('accepts any minute, and a config with no optional part', () => {
    const cfg = config(
      { usage_week: undefined, roles_disabled: undefined, pins: undefined },
      {
        once: [{ date: '2026-12-10', at: '13:53', preset: 'light' }],
        changed: undefined,
      },
    );
    expect(validate(JSON.stringify(cfg))).toBe(null);
  });
});

describe('models: per role, per session and per task', () => {
  const ALLOWED = ['default', 'opus', 'sonnet', 'haiku', 'fable'];
  const models = (roles = {}) => ({ models: { allowed: ALLOWED, roles } });
  const monday = (cfg) => between(...WEEK, cfg)[0];
  const sunday = (cfg) => between(...WEEK, cfg)[6];

  it('nothing chosen: every role and the producer on default', () => {
    const s = monday(config(models()));
    expect(Object.keys(s.models)).toEqual([
      'producer',
      'lead-dev',
      'game-designer',
      'lore-writer',
      'art-director',
      'ops',
      'reviewer',
    ]);
    expect(new Set(Object.values(s.models))).toEqual(new Set(['default']));
    expect(s.models_own).toEqual({});
    expect(s.models_allowed).toEqual(ALLOWED);
  });

  it('the standing choice holds for every session; the rest stay on default', () => {
    const cfg = config(models({ 'lore-writer': 'fable', producer: 'opus', ops: 'default' }));
    for (const s of between(...WEEK, cfg)) {
      expect(s.models).toMatchObject({
        producer: 'opus',
        'lore-writer': 'fable',
        ops: 'default',
        'lead-dev': 'default',
      });
      expect(s.models_own).toEqual({});
    }
  });

  it("a session's own models win over the standing choice, for that session only", () => {
    const cfg = config(models({ 'lore-writer': 'sonnet' }), {
      once: [
        {
          date: '2026-12-10',
          at: '14:00',
          preset: 'light',
          models: { producer: 'fable', 'lore-writer': 'fable' },
        },
      ],
    });
    const week = between(...WEEK, cfg);
    const once = week.find((s) => s.id === '2026-12-10-1400');
    expect(once.models).toMatchObject({ producer: 'fable', 'lore-writer': 'fable' });
    expect(once.models_own).toEqual({ producer: 'fable', 'lore-writer': 'fable' });
    expect(week[0].models).toMatchObject({ producer: 'default', 'lore-writer': 'sonnet' });
  });

  it('a repeating entry carries models; one changed occurrence lays its own over them', () => {
    const cfg = config(models({ reviewer: 'opus' }));
    cfg.sessions.repeating[0].models = { producer: 'fable', 'lead-dev': 'fable' };
    cfg.sessions.changed = [
      {
        repeating: 'mon-0207',
        date: '2026-12-07',
        // `default` here: no choice for this one, so the standing choice (none) holds again.
        models: { 'lead-dev': 'default', 'lore-writer': 'haiku' },
      },
    ];
    expect(validate(JSON.stringify(cfg))).toBeNull();
    const s = monday(cfg);
    expect(s.models).toMatchObject({
      producer: 'fable',
      'lead-dev': 'default',
      'lore-writer': 'haiku',
      reviewer: 'opus',
    });
    expect(s.models_own).toEqual({ producer: 'fable', 'lore-writer': 'haiku' });
    // The Monday after is the repeating entry alone.
    const next = between('2026-12-14T00:00:00+01:00', '2026-12-15T00:00:00+01:00', cfg)[0];
    expect(next.models_own).toEqual({ producer: 'fable', 'lead-dev': 'fable' });
    expect(sunday(cfg).models_own).toEqual({});
  });

  it('precedence: the issue label, over the session, over the role, over the file', () => {
    const cfg = config(models({ 'lore-writer': 'sonnet', 'game-designer': 'opus' }));
    cfg.sessions.repeating[0].models = { 'lore-writer': 'fable' };
    const s = monday(cfg);
    // The file: nothing chosen anywhere.
    expect(taskModel(s, 'lead-dev', ['role:dev'])).toBe('default');
    // The role's standing choice.
    expect(taskModel(s, 'game-designer', ['role:design', 'size:s'])).toBe('opus');
    // The session over the role.
    expect(taskModel(s, 'lore-writer', ['role:lore'])).toBe('fable');
    expect(taskModel(sunday(cfg), 'lore-writer', [])).toBe('sonnet');
    // The label over all of them.
    expect(taskModel(s, 'lore-writer', ['role:lore', 'model:haiku'])).toBe('haiku');
    expect(taskModel(s, 'game-designer', ['model:fable'])).toBe('fable');
    expect(taskModel(s, 'lead-dev', ['model:opus'])).toBe('opus');
  });

  it('a label is honoured only for an allowed name, and only when there is exactly one', () => {
    const cfg = config({ models: { allowed: ['default', 'fable'], roles: { ops: 'fable' } } });
    const s = monday(cfg);
    expect(taskModel(s, 'ops', ['model:opus'])).toBe('fable');
    expect(taskModel(s, 'lead-dev', ['model:opus'])).toBe('default');
    expect(taskModel(s, 'lead-dev', ['model:gpt'])).toBe('default');
    expect(taskModel(s, 'lead-dev', ['model:default'])).toBe('default');
    expect(taskModel(s, 'lead-dev', ['model:fable'])).toBe('fable');
    expect(taskModel(s, 'lead-dev', ['model:fable', 'model:opus'])).toBe('default');
    // No session, or one from before models: no choice.
    expect(taskModel(null, 'lead-dev', ['model:fable'])).toBe('default');
    expect(taskModel({}, 'lead-dev')).toBe('default');
  });

  it('unknown names, roles and shapes are refused', () => {
    const bad = (patch, sessions) => validate(JSON.stringify(config(patch, sessions)));
    expect(bad(models({ 'lore-writer': 'gpt' }))).toBe(
      'models.roles: lore-writer asks for "gpt", which is not in models.allowed',
    );
    expect(bad(models({ janitor: 'fable' }))).toBe('models.roles: unknown role "janitor"');
    expect(bad({ models: { allowed: ['opus'] } })).toBe('models.allowed does not name "default"');
    expect(bad({ models: { allowed: 'fable' } })).toMatch(/^models\.allowed is not a list/);
    expect(bad({ models: { allowed: ['default', 'Fable!'] } })).toMatch(/^models\.allowed/);
    expect(bad({ models: [] })).toBe('models is not an object');
    const once = (m) => ({
      once: [{ date: '2026-12-10', at: '14:00', preset: 'light', models: m }],
    });
    expect(bad(models(), once({ producer: 'gpt' }))).toBe(
      'sessions.once[0]: models: producer asks for "gpt", which is not in models.allowed',
    );
    expect(bad(models(), once({ nobody: 'fable' }))).toBe(
      'sessions.once[0]: models: unknown role "nobody"',
    );
    expect(bad(models(), once('fable'))).toBe('sessions.once[0]: models is not an object');
    // Without `models` in the config only `default` can be asked for.
    expect(bad({}, once({ producer: 'fable' }))).toMatch(/not in models\.allowed$/);
    expect(bad({}, once({ producer: 'default' }))).toBeNull();
    const cfg = config(models());
    cfg.sessions.repeating[1].models = { reviewer: 'nope' };
    expect(validate(JSON.stringify(cfg))).toMatch(/^sessions\.repeating\[1\]: models: reviewer/);
    cfg.sessions.repeating[1].models = {};
    cfg.sessions.changed = [{ repeating: 'tue-0207', date: '2026-12-08', models: { ops: 'x' } }];
    expect(validate(JSON.stringify(cfg))).toMatch(/^sessions\.changed\[0\]: models: ops/);
    // A refused config has no sessions at all.
    expect(between(...WEEK, cfg)).toEqual([]);
  });
});

describe('the shipped steering/config.json', () => {
  it('is valid', () => {
    expect(validate(SHIPPED)).toBe(null);
  });

  // The file is David's, and the steering app changes it through PRs that need this check to
  // pass: its sessions, presets, roles and pins are never pinned here. The calendar it shipped
  // with (02:07 every day, heavy on Sunday and Monday) is pinned on a copy below.
  it('has sessions only where its own lists put them', () => {
    const cfg = JSON.parse(SHIPPED);
    const week = between(...WEEK, SHIPPED, { skipped: true });
    for (const s of week) {
      expect(s.repeats ? cfg.sessions.repeating.some((r) => r.id === s.repeating) : true).toBe(
        true,
      );
    }
  });

  it('the calendar it shipped with: exactly one session a day at 02:07, heavy on Sunday and Monday', () => {
    const cfg = JSON.parse(SHIPPED);
    const shipped = {
      ...cfg,
      roles_disabled: [],
      pins: [],
      sessions: {
        repeating: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({
          id: `${day}-0207`,
          day,
          at: '02:07',
          preset: day === 'sun' || day === 'mon' ? 'heavy' : 'normal',
        })),
        once: [],
        changed: [],
      },
    };
    const month = between('2026-12-01T00:00:00+01:00', '2027-01-01T00:00:00+01:00', shipped);
    expect(month).toHaveLength(31);
    for (const s of month) {
      expect(s.at).toBe('02:07');
      expect(s.preset).toBe(s.day === 'sun' || s.day === 'mon' ? 'heavy' : 'normal');
    }
    expect(new Set(month.map((s) => s.date)).size).toBe(31);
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
  const NOW = '2026-12-12T02:10:00+01:00';

  it('--session reads a config from stdin and prints the session as JSON', () => {
    const { code, out } = cli(['--session', '--now', NOW], JSON.stringify(config()));
    expect(code).toBe(0);
    expect(JSON.parse(out)).toMatchObject({
      id: '2026-12-12-0207',
      preset: 'normal',
      repeats: true,
      branch: 'claude/session-2026-12-12-0207',
    });
  });

  it('--session with nothing on the calendar now prints a null session and the reason', () => {
    const { code, out } = cli(
      ['--session', '--now', '2026-12-12T12:00:00+01:00'],
      JSON.stringify(config()),
    );
    expect(code).toBe(0);
    const none = JSON.parse(out);
    expect(none.session).toBe(null);
    expect(none.reason).toContain('no session starts');
  });

  it('reads a path and prints one field', () => {
    const dir = mkdtempSync(join(tmpdir(), 'steer-resolve-'));
    const path = join(dir, 'config.json');
    writeFileSync(path, JSON.stringify(config()));
    expect(cli([path, '--session', '--now', NOW, '--field', 'max_tasks']).out).toBe('4');
    expect(cli([path, '--session', '--now', NOW, '--field', 'id']).out).toBe('2026-12-12-0207');
    expect(JSON.parse(cli([path, '--now', NOW, '--field', 'roles']).out)).toEqual(NORMAL);
    expect(cli([path, '--now', '2026-12-12T12:00:00+01:00', '--field', 'pixellab_cap']).out).toBe(
      'null',
    );
    rmSync(dir, { recursive: true, force: true });
  });

  it('--task-model prints the model one task runs on, from a session as --session printed it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'steer-'));
    try {
      const cfg = config({
        models: { allowed: ['default', 'opus', 'fable'], roles: { 'lore-writer': 'opus' } },
      });
      const path = join(dir, 'session.json');
      writeFileSync(path, cli(['--session', '--now', NOW], JSON.stringify(cfg)).out);
      const model = (...args) => cli([path, '--task-model', ...args]).out;
      expect(model('lore-writer')).toBe('opus');
      expect(model('lore-writer', '--labels', 'role:lore, model:fable')).toBe('fable');
      expect(model('lead-dev', '--labels', 'role:dev,model:sonnet')).toBe('default');
      expect(cli([join(dir, 'none.json'), '--task-model', 'ops']).out).toBe('default');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('--upcoming prints the next seven days', () => {
    const { out } = cli(['--upcoming', '--now', NOW], JSON.stringify(config()));
    const next = JSON.parse(out);
    expect(next.sessions).toHaveLength(7);
    expect(next.sessions[0].id).toBe('2026-12-13-0207');
    expect(next.error).toBeUndefined();
  });

  it('never fails on a broken or missing config', () => {
    const broken = cli(['--session', '--now', NOW], 'nope');
    expect(broken.code).toBe(0);
    expect(JSON.parse(broken.out).session).toBe(null);
    expect(JSON.parse(broken.out).reason).toContain('does not parse');
    expect(cli(['/no/such/config.json', '--field', 'reason']).out).toContain(
      'no config could be read',
    );
    expect(JSON.parse(cli(['--upcoming'], 'nope').out)).toMatchObject({ sessions: [] });
  });

  it('refuses a --now that is not a time', () => {
    expect(cli(['--now', 'tonight'], '{}').code).toBe(2);
  });
});
