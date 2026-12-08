/**
 * The rules for changing steering/config.json (src/server/steer.ts), pinned without I/O: each
 * edit the Calendar tab and the Board make as a pure function, read back through the producer's
 * own resolver; what is refused and when; the one pending change; the file's formatting.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AGENTS, type Session, type SteerEdit } from '../src/shared/types.js';
import {
  addDays,
  applyEdit,
  applyEdits,
  atOf,
  branchName,
  changeBody,
  changeRows,
  changesFrom,
  changeTitle,
  ConfigInvalid,
  dayOf,
  describeEdit,
  dropOld,
  editKey,
  effectiveEdits,
  formatConfig,
  instant,
  isEdit,
  local,
  mergeEdits,
  parseChangeBody,
  parseConfig,
  refusal,
  renewal,
  renewsOn,
  sessionsBetween,
  validate,
} from '../src/server/steer.js';

/**
 * A fixed config, written as the repo's Prettier writes it. The tests below pin values, so they
 * read this and never the live `steering/config.json`: David changes that file through the app,
 * and those PRs must pass CI whatever he sets.
 */
const FIXTURE = `{
  "schema": "steer-config/v2",
  "timezone": "Europe/Berlin",
  "presets": {
    "off": { "max_tasks": 0, "wall_minutes": 0, "pixellab_cap": 0, "roles": [] },
    "light": {
      "max_tasks": 3,
      "wall_minutes": 60,
      "pixellab_cap": 20,
      "roles": ["lead-dev", "reviewer"]
    },
    "normal": {
      "max_tasks": 8,
      "wall_minutes": 150,
      "pixellab_cap": 60,
      "roles": ["lead-dev", "art-director", "game-designer", "lore-writer", "reviewer"]
    },
    "heavy": {
      "max_tasks": 14,
      "wall_minutes": 240,
      "pixellab_cap": 150,
      "roles": ["lead-dev", "art-director", "game-designer", "lore-writer", "ops", "reviewer"]
    }
  },
  "sessions": {
    "repeating": [
      { "id": "tue-0207", "day": "tue", "at": "02:07", "preset": "normal" },
      { "id": "sat-0207", "day": "sat", "at": "02:07", "preset": "heavy" }
    ],
    "once": [{ "date": "2026-12-10", "at": "14:00", "preset": "light" }],
    "changed": [],
    "max_unreviewed": 7
  },
  "roles_disabled": [],
  "pins": [],
  "pixellab": { "floor": 100, "billing_anchor_day": 15 },
  "usage_week": { "resets_day": "mon", "resets_at": "17:00" }
}
`;
/** The live file: only round-tripped and validated, never read for its values. */
const LIVE = readFileSync(new URL('../../../steering/config.json', import.meta.url), 'utf8');
// Tuesday 2026-12-08, 15:00 in Berlin: today's 02:07 session has started.
const NOW = new Date('2026-12-08T14:00:00Z');
type Json = Record<string, unknown>;
const config = (): Json => parseConfig(FIXTURE);
const FROM = new Date('2026-12-07T23:00:00Z'); // Tuesday 00:00 in Berlin
const TO = new Date('2026-12-21T23:00:00Z');

/** The sessions of the fortnight from Tuesday the 8th, through the resolver. */
function read(c: Json, skipped = false): Session[] {
  expect(validate(formatConfig(c))).toBeNull();
  return sessionsBetween(c, FROM, TO, skipped);
}
const ids = (c: Json): string[] => read(c).map((s) => s.id);
const one = (c: Json, id: string): Session => {
  const s = read(c, true).find((x) => x.id === id);
  if (s === undefined) throw new Error(`no session ${id} in ${ids(c).join(' ')}`);
  return s;
};
const lists = (c: Json) => c.sessions as { repeating: Json[]; once: Json[]; changed: Json[] };
const edit = (c: Json, e: SteerEdit, now = NOW): Json => {
  const before = JSON.stringify(c);
  const out = applyEdit(c, e, now);
  expect(JSON.stringify(c), 'the input is untouched').toBe(before);
  return out;
};

describe('the fixture, as the resolver reads it', () => {
  it('a fortnight: the repeating sessions and the one-off', () => {
    expect(ids(config())).toEqual([
      '2026-12-08-0207',
      '2026-12-10-1400',
      '2026-12-12-0207',
      '2026-12-15-0207',
      '2026-12-19-0207',
    ]);
    expect(one(config(), '2026-12-10-1400')).toMatchObject({
      preset: 'light',
      repeats: false,
      max_tasks: 3,
      wall_minutes: 60,
      pixellab_cap: 20,
    });
  });
});

describe('each edit, a pure function from (config, edit, now) to config, read by the resolver', () => {
  it('pause a role and bring it back', () => {
    const paused = edit(config(), { kind: 'pause-role', role: 'art-director' });
    expect(paused.roles_disabled).toEqual(['art-director']);
    expect(one(paused, '2026-12-15-0207').roles).not.toContain('art-director');
    expect(edit(paused, { kind: 'pause-role', role: 'art-director' })).toEqual(paused);
    const back = edit(paused, { kind: 'resume-role', role: 'art-director' });
    expect(back.roles_disabled).toEqual([]);
    expect(one(back, '2026-12-15-0207').roles).toContain('art-director');
  });

  it('pin and unpin: in order, no duplicates', () => {
    let c = edit(config(), { kind: 'pin', issue: 170 });
    c = edit(c, { kind: 'pin', issue: 12 });
    c = edit(c, { kind: 'pin', issue: 170 });
    expect(c.pins).toEqual([170, 12]);
    expect(one(c, '2026-12-15-0207').pins).toEqual([170, 12]);
    expect(edit(c, { kind: 'unpin', issue: 170 }).pins).toEqual([12]);
  });

  it('the PixelLab floor', () => {
    const c = edit(config(), { kind: 'floor', value: 250 });
    expect(c.pixellab).toEqual({ floor: 250, billing_anchor_day: 15 });
    expect(one(c, '2026-12-15-0207').pixellab_floor).toBe(250);
  });

  it('add a one-off: kept sorted by date; the same slot twice changes nothing', () => {
    const c = edit(config(), {
      kind: 'add-once',
      date: '2026-12-09',
      at: '09:15',
      preset: 'heavy',
    });
    expect(lists(c).once.map((e) => e.date)).toEqual(['2026-12-09', '2026-12-10']);
    expect(one(c, '2026-12-09-0915')).toMatchObject({ preset: 'heavy', repeats: false });
    expect(edit(c, { kind: 'add-once', date: '2026-12-09', at: '09:15', preset: 'light' })).toEqual(
      c,
    );
  });

  it('remove a one-off; one that is not there changes nothing', () => {
    const c = edit(config(), { kind: 'remove-once', date: '2026-12-10', at: '14:00' });
    expect(lists(c).once).toEqual([]);
    expect(ids(c)).not.toContain('2026-12-10-1400');
    expect(edit(c, { kind: 'remove-once', date: '2026-12-10', at: '14:00' })).toEqual(c);
  });

  it('change a one-off: its weight, its time, its day, its own numbers', () => {
    const at = { date: '2026-12-10', at: '14:00' };
    const heavy = edit(config(), { kind: 'change-once', ...at, to: { preset: 'heavy' } });
    expect(one(heavy, '2026-12-10-1400')).toMatchObject({ preset: 'heavy', max_tasks: 14 });

    const later = edit(config(), { kind: 'change-once', ...at, to: { at: '14:15' } });
    expect(ids(later)).toContain('2026-12-10-1415');
    expect(ids(later)).not.toContain('2026-12-10-1400');

    const moved = edit(config(), {
      kind: 'change-once',
      ...at,
      to: { at: '09:00' },
      toDate: '2026-12-11',
    });
    expect(lists(moved).once).toEqual([{ date: '2026-12-11', at: '09:00', preset: 'light' }]);

    const own = edit(config(), {
      kind: 'change-once',
      ...at,
      to: { own: { max_tasks: 5, wall_minutes: 30, pixellab_cap: 0, roles: ['lead-dev'] } },
    });
    expect(one(own, '2026-12-10-1400')).toMatchObject({
      preset: 'light',
      max_tasks: 5,
      wall_minutes: 30,
      pixellab_cap: 0,
      roles: ['lead-dev'],
    });
    // `own` replaces: what is not named goes back to the weight's; `{}` clears them all.
    const less = edit(own, { kind: 'change-once', ...at, to: { own: { max_tasks: 1 } } });
    expect(lists(less).once[0]).toEqual({ ...at, preset: 'light', max_tasks: 1 });
    const cleared = edit(own, { kind: 'change-once', ...at, to: { own: {} } });
    expect(cleared).toEqual(config());
  });

  it('repeat a one-off: from now on every week on its day, with its numbers', () => {
    const own = edit(config(), {
      kind: 'change-once',
      date: '2026-12-10',
      at: '14:00',
      to: { own: { max_tasks: 5 } },
    });
    const c = edit(own, { kind: 'repeat-once', date: '2026-12-10', at: '14:00' });
    expect(lists(c).once).toEqual([]);
    expect(lists(c).repeating.at(-1)).toEqual({
      id: 'thu-1400',
      day: 'thu',
      at: '14:00',
      preset: 'light',
      max_tasks: 5,
    });
    expect(ids(c)).toEqual(expect.arrayContaining(['2026-12-10-1400', '2026-12-17-1400']));
    expect(one(c, '2026-12-17-1400')).toMatchObject({ repeats: true, repeating: 'thu-1400' });
  });

  it('only this one: a `changed` entry; one that says nothing more is not kept', () => {
    const of = { repeating: 'tue-0207', date: '2026-12-15' };
    const c = edit(config(), { kind: 'change-one', ...of, to: { at: '03:00', preset: 'light' } });
    expect(lists(c).changed).toEqual([{ ...of, at: '03:00', preset: 'light' }]);
    expect(one(c, '2026-12-15-0300')).toMatchObject({ preset: 'light', changed: true });
    expect(ids(c)).not.toContain('2026-12-15-0207');
    // The other Tuesdays are as before.
    expect(ids(c)).toContain('2026-12-08-0207');

    // Back to the entry's own time and weight: nothing left to say.
    const back = edit(c, { kind: 'change-one', ...of, to: { at: '02:07', preset: 'normal' } });
    expect(lists(back).changed).toEqual([]);
    // A date that is not its day, or an entry that is not there: nothing.
    expect(
      edit(config(), {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-16',
        to: { at: '03:00' },
      }),
    ).toEqual(config());
    expect(
      edit(config(), {
        kind: 'change-one',
        repeating: 'mon-0207',
        date: '2026-12-14',
        to: { at: '03:00' },
      }),
    ).toEqual(config());
  });

  it('skip one, and bring it back', () => {
    const of = { repeating: 'tue-0207', date: '2026-12-15' };
    const changed = edit(config(), { kind: 'change-one', ...of, to: { preset: 'light' } });
    const c = edit(changed, { kind: 'skip-one', ...of });
    expect(lists(c).changed).toEqual([{ ...of, skip: true }]);
    expect(ids(c)).not.toContain('2026-12-15-0207');
    expect(one(c, '2026-12-15-0207').skip).toBe(true);
    // Changing a skipped one brings it back as changed.
    const again = edit(c, { kind: 'change-one', ...of, to: { preset: 'heavy' } });
    expect(lists(again).changed).toEqual([{ ...of, preset: 'heavy' }]);
    const back = edit(c, { kind: 'restore-one', ...of });
    expect(back).toEqual(config());
    expect(edit(back, { kind: 'restore-one', ...of })).toEqual(back);
  });

  it('every <day>: the repeating entry; its id follows its time', () => {
    const weight = edit(config(), {
      kind: 'change-repeating',
      id: 'sat-0207',
      to: { preset: 'light' },
    });
    expect(lists(weight).repeating[1]).toEqual({
      id: 'sat-0207',
      day: 'sat',
      at: '02:07',
      preset: 'light',
    });
    const moved = edit(config(), { kind: 'change-repeating', id: 'sat-0207', to: { at: '04:00' } });
    expect(lists(moved).repeating[1]).toMatchObject({ id: 'sat-0400', at: '04:00' });
    expect(ids(moved)).toEqual(expect.arrayContaining(['2026-12-12-0400', '2026-12-19-0400']));
    expect(lists(moved).changed).toEqual([]);
    expect(
      edit(config(), { kind: 'change-repeating', id: 'mon-0207', to: { at: '04:00' } }),
    ).toEqual(config());
  });

  it('every <day>, from one that was changed: that one follows the entry again', () => {
    const of = { repeating: 'sat-0207', date: '2026-12-12' };
    let c = edit(config(), { kind: 'change-one', ...of, to: { at: '05:00', preset: 'light' } });
    c = edit(c, { kind: 'skip-one', repeating: 'sat-0207', date: '2026-12-19' });
    const all = edit(c, {
      kind: 'change-repeating',
      id: 'sat-0207',
      to: { at: '06:00' },
      date: '2026-12-12',
    });
    // Its changed entries follow the new id; the one it was changed from keeps only its weight.
    expect(lists(all).changed).toEqual([
      { repeating: 'sat-0600', date: '2026-12-12', preset: 'light' },
      { repeating: 'sat-0600', date: '2026-12-19', skip: true },
    ]);
    expect(one(all, '2026-12-12-0600').preset).toBe('light');
    const weight = edit(all, {
      kind: 'change-repeating',
      id: 'sat-0600',
      to: { preset: 'normal' },
      date: '2026-12-12',
    });
    expect(lists(weight).changed).toEqual([
      { repeating: 'sat-0600', date: '2026-12-19', skip: true },
    ]);
  });

  it('moving a repeating session whose occurrence today has started keeps today as it ran', () => {
    const c = edit(config(), { kind: 'change-repeating', id: 'tue-0207', to: { at: '20:00' } });
    expect(lists(c).changed).toEqual([{ repeating: 'tue-2000', date: '2026-12-08', at: '02:07' }]);
    // No second run today; next Tuesday at the new time.
    expect(ids(c)).toContain('2026-12-08-0207');
    expect(ids(c)).not.toContain('2026-12-08-2000');
    expect(ids(c)).toContain('2026-12-15-2000');
    // Before it started (01:00 in Berlin), today's simply moves.
    const early = edit(
      config(),
      { kind: 'change-repeating', id: 'tue-0207', to: { at: '20:00' } },
      new Date('2026-12-08T00:00:00Z'),
    );
    expect(lists(early).changed).toEqual([]);
    expect(ids(early)).toContain('2026-12-08-2000');
  });

  it('stop repeating: the entry and its changed entries go', () => {
    const c = edit(config(), { kind: 'skip-one', repeating: 'sat-0207', date: '2026-12-12' });
    const stopped = edit(c, { kind: 'stop-repeating', id: 'sat-0207' });
    expect(lists(stopped).repeating.map((r) => r.id)).toEqual(['tue-0207']);
    expect(lists(stopped).changed).toEqual([]);
    expect(ids(stopped)).toEqual(['2026-12-08-0207', '2026-12-10-1400', '2026-12-15-0207']);
    expect(edit(stopped, { kind: 'stop-repeating', id: 'sat-0207' })).toEqual(stopped);
  });
});

describe('what is refused now, in one line', () => {
  const why = (e: SteerEdit, c = config(), now = NOW) => refusal(c, e, now);

  it('a time that has passed, a slot that is taken, a weight that is not there', () => {
    expect(why({ kind: 'add-once', date: '2026-12-08', at: '14:00', preset: 'light' })).toBe(
      'That time has passed.',
    );
    expect(why({ kind: 'add-once', date: '2026-12-08', at: '15:15', preset: 'light' })).toBeNull();
    expect(why({ kind: 'add-once', date: '2026-12-10', at: '14:00', preset: 'heavy' })).toBe(
      'That slot is taken.',
    );
    expect(why({ kind: 'add-once', date: '2026-12-09', at: '09:00', preset: 'huge' })).toBe(
      'There is no weight "huge".',
    );
  });

  it('a session that would run past the day', () => {
    // heavy is 240 minutes: 20:00 is the last start.
    expect(why({ kind: 'add-once', date: '2026-12-09', at: '20:00', preset: 'heavy' })).toBeNull();
    expect(why({ kind: 'add-once', date: '2026-12-09', at: '20:15', preset: 'heavy' })).toBe(
      'It would run past the day.',
    );
    expect(why({ kind: 'change-once', date: '2026-12-10', at: '14:00', to: { at: '23:30' } })).toBe(
      'It would run past the day.',
    );
    expect(why({ kind: 'change-repeating', id: 'sat-0207', to: { at: '21:00' } })).toBe(
      'It would run past the day.',
    );
    expect(
      why({
        kind: 'change-one',
        repeating: 'sat-0207',
        date: '2026-12-12',
        to: { own: { wall_minutes: 1400 } },
      }),
    ).toBe('It would run past the day.');
  });

  it('a session that has already started, or is not there', () => {
    const started = new Date('2026-12-10T13:00:00Z'); // 14:00 in Berlin
    const at = { date: '2026-12-10', at: '14:00' };
    for (const e of [
      { kind: 'remove-once', ...at },
      { kind: 'repeat-once', ...at },
      { kind: 'change-once', ...at, to: { preset: 'heavy' } },
    ] satisfies SteerEdit[]) {
      expect(why(e), e.kind).toBeNull();
      expect(why(e, config(), started), e.kind).toBe('That session has already started.');
    }
    expect(why({ kind: 'remove-once', date: '2026-12-11', at: '14:00' })).toBe(
      'There is no such session now. Refresh.',
    );
    // Today's Tuesday session ran at 02:07.
    const today = { repeating: 'tue-0207', date: '2026-12-08' };
    expect(why({ kind: 'skip-one', ...today })).toBe('That session has already started.');
    expect(why({ kind: 'change-one', ...today, to: { preset: 'light' } })).toBe(
      'That session has already started.',
    );
    const next = { repeating: 'tue-0207', date: '2026-12-15' };
    expect(why({ kind: 'skip-one', ...next })).toBeNull();
    expect(why({ kind: 'change-one', ...next, to: { preset: 'light' } })).toBeNull();
    expect(why({ kind: 'skip-one', repeating: 'tue-0207', date: '2026-12-16' })).toBe(
      'There is no such session now. Refresh.',
    );
    expect(why({ kind: 'restore-one', ...next })).toBe('There is no such session now. Refresh.');
    expect(why({ kind: 'stop-repeating', id: 'mon-0207' })).toBe(
      'There is no such session now. Refresh.',
    );
    expect(why({ kind: 'stop-repeating', id: 'tue-0207' })).toBeNull();
    expect(why({ kind: 'change-repeating', id: 'mon-0207', to: { at: '03:00' } })).toBe(
      'There is no such session now. Refresh.',
    );
  });

  it('a skipped one comes back only while its time is still ahead', () => {
    const next = { repeating: 'tue-0207', date: '2026-12-15' };
    const skipped = applyEdit(config(), { kind: 'skip-one', ...next }, NOW);
    expect(why({ kind: 'restore-one', ...next }, skipped)).toBeNull();
    expect(why({ kind: 'restore-one', ...next }, skipped, new Date('2026-12-15T02:00:00Z'))).toBe(
      'That time has passed.',
    );
  });

  it('the settings are never refused', () => {
    expect(why({ kind: 'pause-role', role: 'ops' })).toBeNull();
    expect(why({ kind: 'pin', issue: 1 })).toBeNull();
    expect(why({ kind: 'floor', value: 0 })).toBeNull();
  });
});

describe('the one pending change', () => {
  it('old `once` and `changed` entries are dropped whenever the app writes; newer ones stay', () => {
    const c = config();
    lists(c).once.push({ date: '2026-11-24', at: '10:00', preset: 'light' });
    lists(c).once.push({ date: '2026-11-23', at: '10:00', preset: 'light' });
    lists(c).changed.push({ repeating: 'tue-0207', date: '2026-11-17', skip: true });
    lists(c).changed.push({ repeating: 'tue-0207', date: '2026-11-24', skip: true });
    const kept = dropOld(c, NOW);
    // 14 days before the 8th is the 24th of November: that day stays.
    expect(lists(kept).once.map((e) => e.date)).toEqual(['2026-12-10', '2026-11-24']);
    expect(lists(kept).changed.map((e) => e.date)).toEqual(['2026-11-24']);
    expect(lists(c).once).toHaveLength(3);
    // Nothing old: the very same object.
    expect(dropOld(config(), NOW)).toEqual(config());
    const written = applyEdits(c, [{ kind: 'pin', issue: 5 }], NOW);
    expect(lists(written).once.map((e) => e.date)).toEqual(['2026-12-10', '2026-11-24']);
    expect(written.pins).toEqual([5]);
  });

  it('a later edit on the same setting replaces the earlier and moves to the end', () => {
    const merged = mergeEdits(
      [
        { kind: 'pause-role', role: 'ops' },
        { kind: 'pin', issue: 7 },
        { kind: 'floor', value: 50 },
      ],
      [
        { kind: 'resume-role', role: 'ops' },
        { kind: 'floor', value: 75 },
      ],
    );
    expect(merged).toEqual([
      { kind: 'pin', issue: 7 },
      { kind: 'resume-role', role: 'ops' },
      { kind: 'floor', value: 75 },
    ]);
    expect(editKey({ kind: 'pause-role', role: 'ops' })).toBe('role:ops');
    expect(editKey({ kind: 'unpin', issue: 7 })).toBe('pin:7');
    expect(editKey({ kind: 'floor', value: 1 })).toBe('floor');
  });

  it('edits to the calendar have no key: each is kept, in the order made', () => {
    const add: SteerEdit = { kind: 'add-once', date: '2026-12-09', at: '09:00', preset: 'light' };
    const move: SteerEdit = {
      kind: 'change-once',
      date: '2026-12-09',
      at: '09:00',
      to: { at: '09:15' },
    };
    const again: SteerEdit = {
      kind: 'change-once',
      date: '2026-12-09',
      at: '09:15',
      to: { at: '09:30' },
    };
    expect(editKey(add)).toBeNull();
    expect(editKey({ kind: 'skip-one', repeating: 'tue-0207', date: '2026-12-15' })).toBeNull();
    const all = mergeEdits([add, move], [again]);
    expect(all).toEqual([add, move, again]);
    expect(lists(applyEdits(config(), all, NOW)).once).toEqual([
      { date: '2026-12-09', at: '09:30', preset: 'light' },
      { date: '2026-12-10', at: '14:00', preset: 'light' },
    ]);
  });

  it('only edits that change something count; together undone, nothing is left', () => {
    const add: SteerEdit = { kind: 'add-once', date: '2026-12-09', at: '09:00', preset: 'light' };
    expect(
      effectiveEdits(
        config(),
        [
          { kind: 'resume-role', role: 'ops' },
          add,
          { kind: 'remove-once', date: '2026-12-11', at: '09:00' },
          { kind: 'pin', issue: 3 },
        ],
        NOW,
      ),
    ).toEqual([add, { kind: 'pin', issue: 3 }]);
    expect(
      effectiveEdits(
        config(),
        [add, { kind: 'remove-once', date: '2026-12-09', at: '09:00' }],
        NOW,
      ),
    ).toEqual([]);
    expect(
      effectiveEdits(
        config(),
        [
          { kind: 'pause-role', role: 'ops' },
          { kind: 'resume-role', role: 'ops' },
        ],
        NOW,
      ),
    ).toEqual([]);
  });

  it('rebuilt from a main that changed underneath: its change is kept, the edits replayed', () => {
    const edits: SteerEdit[] = [
      { kind: 'pin', issue: 9 },
      { kind: 'skip-one', repeating: 'sat-0207', date: '2026-12-12' },
      { kind: 'remove-once', date: '2026-12-10', at: '14:00' },
    ];
    // Meanwhile on main: another pin, and the one-off is already gone.
    const main = config();
    main.pins = [4];
    lists(main).once = [];
    const effective = effectiveEdits(main, edits, NOW);
    expect(effective).toEqual(edits.slice(0, 2));
    const rebuilt = applyEdits(main, effective, NOW);
    expect(rebuilt.pins).toEqual([4, 9]);
    expect(lists(rebuilt).changed).toEqual([
      { repeating: 'sat-0207', date: '2026-12-12', skip: true },
    ]);
    expect(validate(formatConfig(rebuilt))).toBeNull();
  });

  it('what would change, old → new, setting by setting and session by session', () => {
    const after = applyEdits(
      config(),
      [
        { kind: 'pause-role', role: 'ops' },
        { kind: 'pin', issue: 170 },
        { kind: 'floor', value: 250 },
        { kind: 'add-once', date: '2026-12-09', at: '09:00', preset: 'heavy' },
        { kind: 'remove-once', date: '2026-12-10', at: '14:00' },
        { kind: 'skip-one', repeating: 'tue-0207', date: '2026-12-15' },
        {
          kind: 'change-repeating',
          id: 'sat-0207',
          to: { preset: 'light', own: { max_tasks: 5 } },
        },
      ],
      NOW,
    );
    expect(changeRows(config(), after)).toEqual([
      { field: 'Paused roles', old: 'none', new: 'ops' },
      { field: 'Pins', old: 'none', new: '#170' },
      { field: 'PixelLab floor', old: '100', new: '250' },
      { field: 'Every sat (sat-0207)', old: '02:07 heavy', new: '02:07 light, 5 tasks' },
      { field: 'Once, 2026-12-09', old: 'none', new: '09:00 heavy' },
      { field: 'Once, 2026-12-10', old: '14:00 light', new: 'removed' },
      { field: 'tue-0207 on 2026-12-15', old: 'as every week', new: 'skipped' },
    ]);
    expect(changeRows(config(), config())).toEqual([]);
    const stopped = applyEdit(config(), { kind: 'stop-repeating', id: 'sat-0207' }, NOW);
    expect(changeRows(config(), stopped)).toEqual([
      { field: 'Every sat (sat-0207)', old: '02:07 heavy', new: 'stops' },
    ]);
  });

  it('entries dropped for their age are one row, not a change of David’s', () => {
    const main = config();
    lists(main).once.unshift({ date: '2026-11-01', at: '10:00', preset: 'light' });
    const after = applyEdits(main, [{ kind: 'pin', issue: 1 }], NOW);
    expect(changesFrom(main, after, NOW)).toEqual([
      { field: 'Pins', old: 'none', new: '#1' },
      { field: 'Old entries', old: '1', new: 'dropped' },
    ]);
  });

  it('each edit in a few words; the title is one line of at most 120 characters', () => {
    const edits: SteerEdit[] = [
      { kind: 'pause-role', role: 'ops' },
      { kind: 'resume-role', role: 'ops' },
      { kind: 'pin', issue: 170 },
      { kind: 'unpin', issue: 170 },
      { kind: 'floor', value: 50 },
      { kind: 'add-once', date: '2026-12-10', at: '14:00', preset: 'heavy' },
      { kind: 'remove-once', date: '2026-12-10', at: '14:00' },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: { at: '14:15' } },
      { kind: 'repeat-once', date: '2026-12-10', at: '14:00' },
      { kind: 'change-one', repeating: 'tue-0207', date: '2026-12-15', to: { preset: 'light' } },
      { kind: 'skip-one', repeating: 'tue-0207', date: '2026-12-15' },
      { kind: 'restore-one', repeating: 'tue-0207', date: '2026-12-15' },
      { kind: 'change-repeating', id: 'tue-0207', to: { own: {} } },
      { kind: 'stop-repeating', id: 'tue-0207' },
    ];
    const words = edits.map(describeEdit);
    expect(words).toEqual([
      'pause ops',
      'bring back ops',
      'pin #170',
      'unpin #170',
      'PixelLab floor 50',
      'add heavy 2026-12-10 14:00',
      'remove 2026-12-10 14:00',
      '2026-12-10 14:00: 14:15',
      'repeat 2026-12-10 14:00 every week',
      'tue-0207 on 2026-12-15: light',
      'skip tue-0207 on 2026-12-15',
      'tue-0207 on 2026-12-15 as every week',
      'every tue-0207: the weight’s numbers',
      'stop tue-0207',
    ]);
    expect(changeTitle(edits.slice(0, 2))).toBe('Steering: pause ops, bring back ops');
    const long = changeTitle(edits);
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith('...')).toBe(true);
    expect(long).not.toContain('\n');
    expect(changeTitle([])).toBe('Steering: tidy the config');
  });

  it('the PR keeps its edits in its description; a damaged list reads as none', () => {
    const edits: SteerEdit[] = [
      { kind: 'pin', issue: 170 },
      { kind: 'add-once', date: '2026-12-09', at: '09:00', preset: 'heavy' },
      {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-15',
        to: { own: { roles: ['ops'] } },
      },
    ];
    const rows = changeRows(config(), applyEdits(config(), edits, NOW));
    const body = changeBody(rows, edits);
    expect(body).toContain('| Pins | none | #170 |');
    expect(body).toContain('Opened by the steering app for David.');
    expect(parseChangeBody(body)).toEqual(edits);
    expect(parseChangeBody('No list here.')).toBeNull();
    expect(parseChangeBody('<!-- steering-edits: [{"kind":"pin"}] -->')).toBeNull();
    expect(parseChangeBody('<!-- steering-edits: [not json] -->')).toBeNull();
    expect(parseChangeBody(body.replace('"kind":"pin"', '"kind":"delete-everything"'))).toBeNull();
    expect(parseChangeBody(changeBody([], []))).toEqual([]);
  });

  it('the branch is the app’s own, named by the UTC time', () => {
    expect(branchName(new Date('2026-12-08T01:30:00.123Z'))).toBe('steer/config-20261208T013000Z');
  });
});

describe('the guard and the file', () => {
  it('accepts each edit the tabs make', () => {
    const good: unknown[] = [
      { kind: 'pause-role', role: 'ops' },
      { kind: 'resume-role', role: 'reviewer' },
      { kind: 'pin', issue: 170 },
      { kind: 'unpin', issue: 1 },
      { kind: 'floor', value: 0 },
      { kind: 'add-once', date: '2026-12-10', at: '14:15', preset: 'heavy' },
      { kind: 'remove-once', date: '2026-12-10', at: '14:07' },
      { kind: 'repeat-once', date: '2026-12-10', at: '14:00' },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: { at: '14:15' } },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: {}, toDate: '2026-12-11' },
      {
        kind: 'change-once',
        date: '2026-12-10',
        at: '14:00',
        to: { preset: 'light', own: { max_tasks: 50, wall_minutes: 1440, pixellab_cap: 10000 } },
        toDate: '2026-12-11',
      },
      { kind: 'change-one', repeating: 'tue-0207', date: '2026-12-15', to: { own: {} } },
      { kind: 'skip-one', repeating: 'tue-0207', date: '2026-12-15' },
      { kind: 'restore-one', repeating: 'tue-0207', date: '2026-12-15' },
      { kind: 'change-repeating', id: 'tue-0207', to: { own: { roles: [...AGENTS] } } },
      { kind: 'change-repeating', id: 'tue-0207', to: { at: '03:00' }, date: '2026-12-15' },
      { kind: 'stop-repeating', id: 'tue-0207' },
    ];
    for (const e of good) expect(isEdit(e), JSON.stringify(e)).toBe(true);
  });

  it('refuses everything else', () => {
    const bad: unknown[] = [
      null,
      'pin',
      [],
      {},
      { kind: 'delete-everything' },
      { kind: 'pause-role', role: 'boss' },
      { kind: 'pause-role', role: 'ops', extra: 1 },
      { kind: 'pin', issue: 0 },
      { kind: 'pin', issue: 1.5 },
      { kind: 'pin', issue: '170' },
      { kind: 'floor', value: -1 },
      { kind: 'floor', value: 100_001 },
      // New sessions are on the 15-minute grid.
      { kind: 'add-once', date: '2026-12-10', at: '14:07', preset: 'heavy' },
      { kind: 'add-once', date: '2026-02-30', at: '14:00', preset: 'heavy' },
      { kind: 'add-once', date: '10.12.2026', at: '14:00', preset: 'heavy' },
      { kind: 'add-once', date: '2026-12-10', at: '24:00', preset: 'heavy' },
      { kind: 'add-once', date: '2026-12-10', at: '14:00', preset: 'Heavy!' },
      { kind: 'add-once', date: '2026-12-10', at: '14:00' },
      { kind: 'remove-once', date: '2026-12-10' },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: {} },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: { at: '25:00' } },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: { day: 'mon' } },
      { kind: 'change-once', date: '2026-12-10', at: '14:00', to: { at: '15:00' }, toDate: 'soon' },
      { kind: 'change-one', repeating: 'tue-0207', date: '2026-12-15', to: {} },
      {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-15',
        to: { own: { max_tasks: 51 } },
      },
      {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-15',
        to: { own: { wall_minutes: 1441 } },
      },
      {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-15',
        to: { own: { pixellab_cap: 10_001 } },
      },
      {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-15',
        to: { own: { roles: ['boss'] } },
      },
      {
        kind: 'change-one',
        repeating: 'tue-0207',
        date: '2026-12-15',
        to: { own: { roles: ['ops', 'ops'] } },
      },
      { kind: 'change-one', repeating: 'tue-0207', date: '2026-12-15', to: { own: { floor: 1 } } },
      { kind: 'skip-one', repeating: 'Tue 02:07', date: '2026-12-15' },
      { kind: 'skip-one', repeating: 'tue-0207' },
      { kind: 'change-repeating', id: 'tue-0207', to: { at: '03:00' }, date: 'tuesday' },
      { kind: 'stop-repeating', id: '' },
      { kind: 'stop-repeating', id: 'tue-0207', date: '2026-12-15' },
    ];
    for (const e of bad) expect(isEdit(e), JSON.stringify(e)).toBe(false);
  });

  it('writes the file as the repo’s Prettier does: the fixture comes back byte for byte', () => {
    expect(formatConfig(config())).toBe(FIXTURE);
    // An edit changes only its own lines.
    const after = formatConfig(applyEdit(config(), { kind: 'pin', issue: 170 }, NOW));
    const [a, b] = [FIXTURE.split('\n'), after.split('\n')];
    expect(b).toHaveLength(a.length);
    expect(b.filter((line, i) => line !== a[i])).toEqual(['  "pins": [170],']);
  });

  it('the live file comes back byte for byte (whatever it holds)', () => {
    expect(validate(LIVE)).toBeNull();
    expect(formatConfig(parseConfig(LIVE))).toBe(LIVE);
  });

  it('a config the resolver refuses is ConfigInvalid, and never parsed', () => {
    expect(validate(FIXTURE)).toBeNull();
    expect(validate(null)).not.toBeNull();
    expect(validate('{')).not.toBeNull();
    const v1 = FIXTURE.replace('steer-config/v2', 'steer-config/v1');
    expect(validate(v1)).not.toBeNull();
    expect(() => parseConfig(v1)).toThrow(ConfigInvalid);
    expect(() => parseConfig('not json')).toThrow(ConfigInvalid);
    // Two sessions in one slot: the resolver's to refuse.
    const overlap = applyEdit(
      config(),
      { kind: 'add-once', date: '2026-12-12', at: '03:00', preset: 'light' },
      NOW,
    );
    expect(validate(formatConfig(overlap))).toMatch(/^two sessions overlap/);
  });
});

describe('the live steering/config.json, whatever David has set in it', () => {
  const live = (): Json => parseConfig(LIVE);
  // Far enough ahead that nothing in it has started; sessions are found in the file itself.
  const now = new Date();
  const ahead = sessionsBetween(live(), now, new Date(now.getTime() + 21 * 86_400_000));
  const once = ahead.find((s) => !s.repeats);
  const repeating = ahead.find((s) => s.repeating !== undefined);
  const free = addDays(local('UTC', now).date, 400);
  const edits: SteerEdit[] = [
    { kind: 'pause-role', role: 'ops' },
    { kind: 'resume-role', role: 'ops' },
    { kind: 'pin', issue: 999_999 },
    { kind: 'unpin', issue: 999_999 },
    { kind: 'floor', value: 123 },
    { kind: 'add-once', date: free, at: '12:00', preset: 'off' },
    ...(once === undefined
      ? []
      : ([
          { kind: 'remove-once', date: once.date, at: once.at },
          { kind: 'change-once', date: once.date, at: once.at, to: { own: { max_tasks: 1 } } },
        ] satisfies SteerEdit[])),
    ...(repeating?.repeating === undefined
      ? []
      : ([
          { kind: 'skip-one', repeating: repeating.repeating, date: repeating.date },
          {
            kind: 'change-one',
            repeating: repeating.repeating,
            date: repeating.date,
            to: { own: { max_tasks: 1 } },
          },
          { kind: 'change-repeating', id: repeating.repeating, to: { own: { max_tasks: 1 } } },
          { kind: 'stop-repeating', id: repeating.repeating },
        ] satisfies SteerEdit[])),
  ];

  it.each(edits.map((e) => [describeEdit(e), e] as const))('%s: stays valid', (_name, e) => {
    const after = applyEdit(live(), e, now);
    const text = formatConfig(after);
    expect(validate(text)).toBeNull();
    expect(formatConfig(parseConfig(text))).toBe(text);
  });

  it('all of them at once stay valid', () => {
    expect(validate(formatConfig(applyEdits(live(), edits, now)))).toBeNull();
  });
});

describe('time, in the config’s zone', () => {
  it('an instant’s local date, time and weekday, and back', () => {
    expect(local('Europe/Berlin', NOW)).toEqual({ date: '2026-12-08', at: '15:00', day: 'tue' });
    expect(local('Europe/Berlin', new Date('2026-12-08T23:30:00Z'))).toEqual({
      date: '2026-12-09',
      at: '00:30',
      day: 'wed',
    });
    expect(local('UTC', NOW)).toEqual({ date: '2026-12-08', at: '14:00', day: 'tue' });
    expect(instant('Europe/Berlin', '2026-12-08', '15:00').toISOString()).toBe(
      '2026-12-08T14:00:00.000Z',
    );
    expect(instant('Europe/Berlin', '2026-07-01', '02:07').toISOString()).toBe(
      '2026-07-01T00:07:00.000Z',
    );
  });

  it('daylight saving in Berlin: a skipped time is the next valid minute, a repeated one the first', () => {
    // 29 March 2026: 02:00 to 03:00 does not exist.
    expect(instant('Europe/Berlin', '2026-03-29', '02:07').toISOString()).toBe(
      '2026-03-29T01:00:00.000Z',
    );
    expect(instant('Europe/Berlin', '2026-03-29', '03:00').toISOString()).toBe(
      '2026-03-29T01:00:00.000Z',
    );
    // 25 October 2026: 02:00 to 03:00 happens twice; the earlier one (still summer time).
    expect(instant('Europe/Berlin', '2026-10-25', '02:07').toISOString()).toBe(
      '2026-10-25T00:07:00.000Z',
    );
  });

  it('dates: days on, the weekday, a minute of the day as HH:MM', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-08', 0)).toBe('2026-12-08');
    expect(dayOf('2026-12-08')).toBe('tue');
    expect(dayOf('2026-12-13')).toBe('sun');
    expect(dayOf('2026-12-14')).toBe('mon');
    expect(atOf(0)).toBe('00:00');
    expect(atOf(127)).toBe('02:07');
    expect(atOf(1425)).toBe('23:45');
  });

  it('the renewal: the anchor day this month or the next, clamped to the month', () => {
    expect(renewal(15, '2026-12-08')).toEqual({ renewsOn: '2026-12-15', daysLeft: 7 });
    expect(renewal(15, '2026-12-15')).toEqual({ renewsOn: '2027-01-15', daysLeft: 31 });
    expect(renewal(31, '2026-02-10')).toEqual({ renewsOn: '2026-02-28', daysLeft: 18 });
    expect(renewal(31, '2026-02-28')).toEqual({ renewsOn: '2026-03-31', daysLeft: 31 });
    expect(renewal(null, '2026-12-08')).toEqual({ renewsOn: null, daysLeft: null });
    expect(renewal(0, '2026-12-08')).toEqual({ renewsOn: null, daysLeft: null });
    expect(renewsOn(15, '2026-12-15')).toBe(true);
    expect(renewsOn(15, '2026-12-14')).toBe(false);
    expect(renewsOn(31, '2026-02-28')).toBe(true);
    expect(renewsOn(31, '2026-04-30')).toBe(true);
    expect(renewsOn(null, '2026-12-15')).toBe(false);
  });
});
