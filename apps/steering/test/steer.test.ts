import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AGENTS, type SteerEdit } from '../src/shared/types.js';
import {
  applyEdit,
  applyEdits,
  branchName,
  changeBody,
  changeRows,
  changeTitle,
  ConfigInvalid,
  dropExpired,
  effectiveEdits,
  formatConfig,
  isEdit,
  isLate,
  mergeEdits,
  parseChangeBody,
  parseConfig,
  renewal,
  resolveText,
  rolesBeforeDisabled,
  validate,
} from '../src/server/steer.js';

/**
 * A fixed config, written as the repo's Prettier writes it. The tests below pin values, so they
 * read this and never the live `steering/config.json`: David changes that file through the app,
 * and those PRs must pass CI whatever he sets.
 */
const FIXTURE = `{
  "schema": "steer-config/v1",
  "presets": {
    "off": { "max_tasks": 0, "wall_minutes": 0, "pixellab_night_cap": 0, "roles": [] },
    "light": {
      "max_tasks": 3,
      "wall_minutes": 60,
      "pixellab_night_cap": 20,
      "roles": ["lead-dev", "reviewer"]
    },
    "normal": {
      "max_tasks": 8,
      "wall_minutes": 150,
      "pixellab_night_cap": 60,
      "roles": ["lead-dev", "art-director", "game-designer", "lore-writer", "reviewer"]
    },
    "heavy": {
      "max_tasks": 14,
      "wall_minutes": 240,
      "pixellab_night_cap": 150,
      "roles": ["lead-dev", "art-director", "game-designer", "lore-writer", "ops", "reviewer"]
    }
  },
  "weekday_profile": {
    "mon": "normal",
    "tue": "normal",
    "wed": "normal",
    "thu": "normal",
    "fri": "normal",
    "sat": "heavy",
    "sun": "heavy"
  },
  "overrides": [],
  "skip_tonight": false,
  "roles_disabled": [],
  "pins": [],
  "pixellab": { "floor": 100, "billing_anchor_day": 15 }
}
`;
/** The live file: only round-tripped and validated, never read for its values. */
const LIVE = readFileSync(new URL('../../../steering/config.json', import.meta.url), 'utf8');
// Tuesday 2026-12-08, 15:00 Berlin: tonight is Tuesday's night (`normal` in the fixture).
const NOW = new Date('2026-12-08T14:00:00Z');
const config = () => parseConfig(FIXTURE, NOW);
/** Through the resolver, as the night will read it. */
const tonight = (c: Record<string, unknown>, now = NOW) => {
  const text = formatConfig(c);
  expect(validate(text, now)).toBeNull();
  return resolveText(text, now);
};

describe('each edit, a pure function from (config, edit, now) to config, read by the resolver', () => {
  it('pause a role: taken out of every night, the input untouched', () => {
    const before = config();
    const after = applyEdits(before, [{ kind: 'pause-role', role: 'art-director' }], NOW);
    expect(after.roles_disabled).toEqual(['art-director']);
    expect(before.roles_disabled).toEqual([]);
    expect(tonight(after).roles).toEqual(['lead-dev', 'game-designer', 'lore-writer', 'reviewer']);
    // Pausing twice is the same as once.
    const twice = applyEdit(after, { kind: 'pause-role', role: 'art-director' });
    expect(twice.roles_disabled).toEqual(['art-director']);
  });

  it('bring a role back', () => {
    const paused = applyEdits(
      config(),
      [
        { kind: 'pause-role', role: 'art-director' },
        { kind: 'pause-role', role: 'lore-writer' },
      ],
      NOW,
    );
    const back = applyEdit(paused, { kind: 'resume-role', role: 'art-director' });
    expect(back.roles_disabled).toEqual(['lore-writer']);
    expect(tonight(back).roles).toContain('art-director');
    expect(tonight(back).roles).not.toContain('lore-writer');
  });

  it('pin and unpin: in order, no duplicates', () => {
    let c = config();
    for (const issue of [175, 170, 175]) c = applyEdit(c, { kind: 'pin', issue });
    expect(tonight(c).pins).toEqual([175, 170]);
    c = applyEdit(c, { kind: 'unpin', issue: 175 });
    expect(tonight(c).pins).toEqual([170]);
    expect(applyEdit(c, { kind: 'unpin', issue: 999 }).pins).toEqual([170]);
  });

  it('the PixelLab floor', () => {
    const c = applyEdit(config(), { kind: 'floor', value: 250 });
    expect(c.pixellab).toEqual({ floor: 250, billing_anchor_day: 15 });
    expect(tonight(c).pixellab_floor).toBe(250);
  });

  it('expired overrides are dropped whenever the app writes; live ones stay', () => {
    const c = {
      ...config(),
      overrides: [
        { night: '2026-12-01', preset: 'heavy', expires: '2026-12-02T09:00:00+01:00' },
        { night: '2026-12-08', preset: 'light', expires: '2026-12-09T09:00:00+01:00' },
      ],
    };
    const after = applyEdits(c, [{ kind: 'pin', issue: 1 }], NOW);
    expect(after.overrides).toEqual([c.overrides[1]]);
    expect(tonight(after)).toMatchObject({ source: 'override', preset: 'light' });
    expect(dropExpired(c, NOW).overrides).toHaveLength(1);
    expect(changeRows(c, after)).toContainEqual({
      field: 'Expired overrides',
      old: '1',
      new: 'dropped',
    });
  });

  it('who works tonight before the paused roles are taken out, as if not skipped', () => {
    const c = { ...config(), roles_disabled: ['ops', 'art-director'], skip_tonight: true };
    expect(tonight(c).roles).toEqual([]);
    expect(rolesBeforeDisabled(c, NOW)).toEqual([
      'lead-dev',
      'art-director',
      'game-designer',
      'lore-writer',
      'reviewer',
    ]);
  });
});

describe('the one pending change', () => {
  it('a later edit on the same thing replaces the earlier and moves to the end', () => {
    const merged = mergeEdits(
      [
        { kind: 'pause-role', role: 'ops' },
        { kind: 'pin', issue: 170 },
        { kind: 'floor', value: 150 },
      ],
      [
        { kind: 'resume-role', role: 'ops' },
        { kind: 'floor', value: 200 },
      ],
    );
    expect(merged).toEqual([
      { kind: 'pin', issue: 170 },
      { kind: 'resume-role', role: 'ops' },
      { kind: 'floor', value: 200 },
    ]);
  });

  it('only edits that change something count: undoing a pending edit leaves nothing', () => {
    const c = config();
    const all = mergeEdits(
      [{ kind: 'pause-role', role: 'ops' }],
      [{ kind: 'resume-role', role: 'ops' }],
    );
    expect(effectiveEdits(c, all)).toEqual([]);
    expect(effectiveEdits(c, [{ kind: 'floor', value: 100 }])).toEqual([]);
    expect(effectiveEdits(c, [{ kind: 'floor', value: 101 }])).toHaveLength(1);
  });

  it('rebuilt from a main that changed underneath: its change is kept, the edits replayed', () => {
    const edits: SteerEdit[] = [
      { kind: 'pause-role', role: 'art-director' },
      { kind: 'pin', issue: 170 },
    ];
    // Someone pinned #160 and raised the floor on main meanwhile.
    const newMain = applyEdits(
      config(),
      [
        { kind: 'pin', issue: 160 },
        { kind: 'floor', value: 300 },
      ],
      NOW,
    );
    const rebuilt = applyEdits(newMain, effectiveEdits(newMain, edits), NOW);
    expect(tonight(rebuilt)).toMatchObject({ pins: [160, 170], pixellab_floor: 300 });
    expect(rebuilt.roles_disabled).toEqual(['art-director']);
  });

  it('the PR keeps its edits in its description; a damaged list reads as none', () => {
    const edits: SteerEdit[] = [
      { kind: 'pause-role', role: 'ops' },
      { kind: 'pin', issue: 170 },
    ];
    const after = applyEdits(config(), edits, NOW);
    const body = changeBody(changeRows(config(), after), edits);
    expect(body).toContain('| Paused roles | none | ops |');
    expect(body).toContain('| Pins | none | #170 |');
    expect(body).toContain('Opened by the steering app for David.');
    expect(parseChangeBody(body)).toEqual(edits);
    expect(parseChangeBody('no list')).toBeNull();
    expect(
      parseChangeBody('<!-- steering-edits: [{"kind":"pause-role","role":"root"}] -->'),
    ).toBeNull();
    expect(parseChangeBody('<!-- steering-edits: [not json] -->')).toBeNull();
    expect(changeTitle(edits)).toBe('Steering: pause ops, pin #170');
  });

  it('the branch is the app’s own, named by the UTC time', () => {
    expect(branchName(new Date('2026-12-08T01:30:05.123Z'))).toBe('steer/config-20261208T013005Z');
  });
});

describe('the guard and the file', () => {
  it('accepts only the edits the tab makes', () => {
    for (const ok of [
      { kind: 'pause-role', role: 'ops' },
      { kind: 'resume-role', role: 'reviewer' },
      { kind: 'pin', issue: 1 },
      { kind: 'unpin', issue: 170 },
      { kind: 'floor', value: 0 },
    ]) {
      expect(isEdit(ok), JSON.stringify(ok)).toBe(true);
    }
    for (const bad of [
      null,
      [],
      { kind: 'pause-role', role: 'producer' },
      { kind: 'pause-role', role: 'ops', extra: 1 },
      { kind: 'pin', issue: 0 },
      { kind: 'pin', issue: 1.5 },
      { kind: 'pin', issue: '170' },
      { kind: 'floor', value: -1 },
      { kind: 'floor', value: 100_001 },
      { kind: 'skip', value: true },
      { kind: 'write', path: '.github/workflows/ci.yml' },
    ]) {
      expect(isEdit(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('writes the file as the repo’s Prettier does: the fixture comes back byte for byte', () => {
    expect(formatConfig(config())).toBe(FIXTURE);
    const paused = formatConfig(applyEdit(config(), { kind: 'pause-role', role: 'ops' }));
    expect(paused).toContain('  "roles_disabled": ["ops"],\n');
    // Only that line differs.
    const a = FIXTURE.split('\n');
    const b = paused.split('\n');
    expect(b.filter((line, i) => line !== a[i])).toEqual(['  "roles_disabled": ["ops"],']);
  });

  it('the live file comes back byte for byte (whatever it holds)', () => {
    expect(formatConfig(parseConfig(LIVE, NOW))).toBe(LIVE);
  });

  it('a config the resolver refuses is ConfigInvalid', () => {
    expect(() => parseConfig('{ nope', NOW)).toThrow(ConfigInvalid);
    expect(() => parseConfig(JSON.stringify({ ...config(), pins: ['x'] }), NOW)).toThrow(
      /pins is not a list/,
    );
  });
});

describe('the live steering/config.json, whatever David has set in it', () => {
  // Each kind of edit the app makes, applied in memory to the file on this branch. Nothing is
  // asserted about the file or the result but that the resolver's validation accepts it, so this
  // holds for any valid config and fails only if an edit could make the app write an invalid one.
  const live = (): Record<string, unknown> => parseConfig(LIVE, NOW);
  const edits: SteerEdit[] = [
    ...AGENTS.flatMap((role): SteerEdit[] => [
      { kind: 'pause-role', role },
      { kind: 'resume-role', role },
    ]),
    { kind: 'pin', issue: 1 },
    { kind: 'pin', issue: 999_999_999 },
    { kind: 'unpin', issue: 1 },
    { kind: 'floor', value: 0 },
    { kind: 'floor', value: 250 },
    { kind: 'floor', value: 100_000 },
  ];

  it.each(edits.map((e) => [JSON.stringify(e), e] as const))('%s stays valid', (_, edit) => {
    expect(validate(formatConfig(applyEdits(live(), [edit], NOW)), NOW)).toBeNull();
  });

  it('all of them at once stay valid', () => {
    expect(validate(formatConfig(applyEdits(live(), edits, NOW)), NOW)).toBeNull();
  });
});

describe('time, Berlin', () => {
  it('a pending change is late from 01:30 until the run at 02:07', () => {
    expect(isLate(new Date('2026-12-08T00:29:00Z'))).toBe(false); // 01:29
    expect(isLate(new Date('2026-12-08T00:30:00Z'))).toBe(true); // 01:30
    expect(isLate(new Date('2026-12-08T01:06:00Z'))).toBe(true); // 02:06
    expect(isLate(new Date('2026-12-08T01:07:00Z'))).toBe(false); // 02:07
    expect(isLate(new Date('2026-07-08T23:45:00Z'))).toBe(true); // 01:45 summer time
  });

  it('the renewal: the anchor day this month or the next, clamped to the month', () => {
    expect(renewal(15, new Date('2026-12-07T12:00:00Z'))).toEqual({
      renewsOn: '2026-12-15',
      daysLeft: 8,
    });
    expect(renewal(15, new Date('2026-12-15T12:00:00Z'))).toEqual({
      renewsOn: '2027-01-15',
      daysLeft: 31,
    });
    expect(renewal(31, new Date('2027-02-10T12:00:00Z'))).toEqual({
      renewsOn: '2027-02-28',
      daysLeft: 18,
    });
    expect(renewal(null, NOW)).toEqual({ renewsOn: null, daysLeft: null });
  });
});
