/**
 * The Calendar and Work tabs' routes against the in-memory GitHub: the pending change's whole
 * flow with calendar edits, the write path's refusals, the week as the calendar shows it (what
 * is pending, what came of each session), Run now, the pile of session PRs with taking one in
 * and turning one away when sessions build on each other, and pins from the Board.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type {
  BlockView,
  BoardResponse,
  CalendarResponse,
  NextResponse,
  PreviewResponse,
  RunNowResponse,
  SetResponse,
  WorkResponse,
} from '../src/shared/types.js';
import { buildApp } from '../src/server/app.js';
import {
  createMemoryGitHub,
  demoSeed,
  SESSION_SHA,
  STACKED_SHA,
  type MemoryGitHub,
} from '../src/server/fixtures.js';
import { GitHubError, WriteRefused } from '../src/server/github.js';
import { writeConfig } from '../src/server/pending.js';
import { createPixelLab } from '../src/server/pixellab.js';
import { ConfigInvalid, formatConfig, parseConfig } from '../src/server/steer.js';

const HOST = 'localhost:5180';
const ORIGIN = 'http://localhost:5180';
/** The demo's pile: #189 (Monday's session) and #190 (Tuesday's, built on it). */
const FIRST = '2026-12-07-0207';
const SECOND = '2026-12-08-0207';

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

/** Tuesday 2026-12-08, 15:00 in Berlin (the demo config's zone). */
function setup(
  options: { now?: Date; pixellab?: Parameters<typeof buildApp>[0]['pixellab'] } = {},
) {
  let now = options.now ?? new Date('2026-12-08T14:00:00Z');
  const clock = () => now;
  const gh = createMemoryGitHub(demoSeed(now), clock);
  app = buildApp({
    github: gh,
    demo: true,
    now: clock,
    cacheMs: 0,
    pixellab: options.pixellab ?? null,
  });
  return {
    app,
    gh,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
  };
}

async function get<T>(a: FastifyInstance, path: string): Promise<T> {
  const res = await a.inject({ method: 'GET', url: path, headers: { host: HOST } });
  expect(res.statusCode, `${path}: ${res.body}`).toBe(200);
  return res.json<T>();
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a typed view of the JSON
async function post<T = Record<string, unknown>>(
  a: FastifyInstance,
  path: string,
  payload: unknown = {},
) {
  const res = await a.inject({
    method: 'POST',
    url: path,
    headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json' },
    payload: JSON.stringify(payload),
  });
  return { status: res.statusCode, body: res.json<T & { error?: string; message?: string }>() };
}

interface Sessions {
  repeating: Record<string, unknown>[];
  once: Record<string, unknown>[];
  changed: Record<string, unknown>[];
}
type Cfg = Record<string, unknown> & { sessions: Sessions; pins: number[] };
const mainConfig = (gh: MemoryGitHub) =>
  JSON.parse(gh.state.files['steering/config.json'] ?? '') as Cfg;
const steerPulls = (gh: MemoryGitHub) => gh.state.pulls.filter((p) => p.head.startsWith('steer/'));
const pendingConfig = (gh: MemoryGitHub) =>
  JSON.parse(
    gh.state.snapshots[steerPulls(gh).at(-1)?.headSha ?? '']?.files['steering/config.json'] ?? '',
  ) as Cfg;
const pullOf = (gh: MemoryGitHub, n: number) => gh.state.pulls.find((p) => p.number === n);
const blocksOf = (c: CalendarResponse): BlockView[] => c.days.flatMap((d) => d.blocks);
const blockOf = (c: CalendarResponse, key: string) => blocksOf(c).find((b) => b.key === key);
/** GitHub: the pending change's checks pass and auto-merge merges it. */
function land(gh: MemoryGitHub): void {
  gh.finishChecks(steerPulls(gh).at(-1)?.headSha ?? '', 'success');
  gh.settle();
}
const ADD = { kind: 'add-once', date: '2026-12-11', at: '12:00', preset: 'heavy' };

describe('a change: a PR the app merges once the checks pass', () => {
  it('preview shows old → new, and writes nothing', async () => {
    const { app, gh } = setup();
    const before = JSON.stringify(gh.state);
    const { status, body } = await post<PreviewResponse>(app, '/api/steer/preview', {
      edits: [{ kind: 'pause-role', role: 'lead-dev' }],
    });
    expect(status).toBe(200);
    expect(body.rows).toEqual([{ field: 'Paused roles', old: 'none', new: 'lead-dev' }]);
    expect(body.error).toBeNull();
    expect(JSON.stringify(gh.state)).toBe(before);
  });

  it('Set opens it: branch, one commit of the config only, the PR, auto-merge; then merged, branch deleted', async () => {
    const { app, gh } = setup();
    const set = await post<SetResponse>(app, '/api/steer/set', { edits: [ADD] });
    expect(set.status).toBe(200);
    expect(set.body).toMatchObject({ outcome: 'opened', autoMerge: 'enabled' });
    const [pr] = steerPulls(gh);
    expect(pr).toMatchObject({
      head: 'steer/config-20261208T140000Z',
      base: 'main',
      title: 'Steering: add heavy 2026-12-11 12:00',
      autoMerge: true,
      state: 'open',
    });
    expect(pr?.body).toContain('Opened by the steering app for David.');
    const snap = gh.state.snapshots[pr?.headSha ?? ''];
    expect(snap?.parent).toBe(gh.state.commits[0]?.sha);
    // Only steering/config.json differs from main.
    const changed = Object.keys(snap?.files ?? {}).filter(
      (f) => snap?.files[f] !== gh.state.files[f],
    );
    expect(changed).toEqual(['steering/config.json']);
    expect(mainConfig(gh).sessions.once).toHaveLength(1); // nothing on main yet

    // Pending, with its checks; the calendar shows the block as it will be, marked.
    let cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.pending).toMatchObject({ number: pr?.number, state: 'waiting', checks: 'pending' });
    expect(cal.pending?.edits).toEqual([ADD]);
    expect(cal.pending?.rows).toHaveLength(1);
    expect(blockOf(cal, '2026-12-11-1200')).toMatchObject({
      pending: 'added',
      state: 'upcoming',
      preset: 'heavy',
      minute: 720,
      minutes: 240,
    });
    expect(blockOf(cal, '2026-12-10-0207')?.pending).toBeNull();

    // GitHub: the checks pass, auto-merge merges.
    land(gh);
    expect(mainConfig(gh).sessions.once).toContainEqual({
      date: '2026-12-11',
      at: '12:00',
      preset: 'heavy',
    });
    cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.pending).toBeNull();
    expect(cal.applied).toMatchObject({ number: pr?.number });
    expect(blockOf(cal, '2026-12-11-1200')?.pending).toBeNull();
    // After the merge the branch is deleted.
    expect(gh.state.branches[pr?.head ?? '']).toBeUndefined();
  });

  it('one pending change at a time: each edit joins the same branch and PR, rebuilt from main', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [ADD] });
    const first = structuredClone(steerPulls(gh)[0]);
    const second = await post<SetResponse>(app, '/api/steer/set', {
      edits: [{ kind: 'skip-one', repeating: 'thu-0207', date: '2026-12-10' }],
    });
    expect(second.body).toMatchObject({ outcome: 'updated', autoMerge: 'enabled' });
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    expect(steerPulls(gh)).toHaveLength(1);
    const pr = steerPulls(gh)[0];
    expect(pr?.number).toBe(first?.number);
    expect(pr?.headSha).not.toBe(first?.headSha);
    const cfg = pendingConfig(gh);
    expect(cfg.sessions.once).toHaveLength(2);
    expect(cfg.sessions.changed).toEqual([
      { repeating: 'thu-0207', date: '2026-12-10', skip: true },
    ]);
    expect(cfg.pins).toEqual([170, 175]);
    // Rebuilt from main, not stacked on the old commit.
    expect(gh.state.snapshots[pr?.headSha ?? '']?.parent).toBe(gh.state.commits[0]?.sha);

    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, '2026-12-10-0207')).toMatchObject({ pending: 'changed', skipped: true });
    // A skipped session is not "still to come": Wed 02:07 and 14:00, Fri 02:07 and 12:00, Sat, Sun.
    expect(cal.ahead).toEqual({
      sessions: 6,
      minutes: 150 + 60 + 150 + 240 + 150 + 240,
      pixellab: 60 + 20 + 60 + 150 + 60 + 150,
    });
  });

  it('a session the pending change removes is still on main until it lands: marked, not counted', async () => {
    const { app } = setup();
    await post(app, '/api/steer/set', {
      edits: [{ kind: 'remove-once', date: '2026-12-09', at: '14:00' }],
    });
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, '2026-12-09-1400')).toMatchObject({
      pending: 'removed',
      state: 'upcoming',
    });
    expect(cal.ahead.sessions).toBe(5);
  });

  it('refuses a past time, a started session and a taken slot in one line, and writes nothing', async () => {
    const { app, gh } = setup();
    const refused = async (edit: unknown): Promise<string | undefined> => {
      const res = await post(app, '/api/steer/set', { edits: [edit] });
      expect(res.status).toBe(409);
      return res.body.message;
    };
    expect(await refused({ ...ADD, date: '2026-12-08', at: '09:00' })).toBe(
      'That time has passed.',
    );
    // Overlaps Friday's 02:07 session (150 minutes).
    expect(await refused({ ...ADD, at: '03:00' })).toBe('That slot is taken.');
    expect(await refused({ ...ADD, date: '2026-12-09', at: '14:00' })).toBe('That slot is taken.');
    expect(await refused({ kind: 'skip-one', repeating: 'tue-0207', date: '2026-12-08' })).toBe(
      'That session has already started.',
    );
    expect(await refused({ ...ADD, at: '22:00' })).toBe('It would run past the day.');
    expect(steerPulls(gh)).toEqual([]);
    // The preview says the same without writing.
    const preview = await post<PreviewResponse>(app, '/api/steer/preview', {
      edits: [{ ...ADD, at: '03:00' }],
    });
    expect(preview.body).toMatchObject({ edits: [], error: 'That slot is taken.' });
  });

  it('if main’s config changed underneath, the rebuild keeps that change (never overwrites it)', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [ADD] });
    // David edits main by hand meanwhile: a new floor and a pin.
    const edited = {
      ...mainConfig(gh),
      pins: [170, 160],
      pixellab: { floor: 300, billing_anchor_day: 15 },
    };
    gh.state.files['steering/config.json'] = formatConfig(edited);
    gh.state.commits.unshift({
      sha: 'f'.repeat(40),
      date: '2026-12-08T14:30:00Z',
      message: 'by hand',
    });
    let cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.pending?.state).toBe('conflict');
    // Rebuild (a Set with no new edits): on top of the new main.
    const rebuilt = await post<SetResponse>(app, '/api/steer/set', { edits: [] });
    expect(rebuilt.body.outcome).toBe('updated');
    const cfg = pendingConfig(gh) as Cfg & { pixellab: { floor: number } };
    expect(cfg.pins).toEqual([170, 160]);
    expect(cfg.pixellab.floor).toBe(300);
    expect(cfg.sessions.once).toHaveLength(2);
    cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.pending?.state).toBe('waiting');
  });

  it('undoing the only pending edit withdraws the change', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [ADD] });
    const res = await post<SetResponse>(app, '/api/steer/set', {
      edits: [{ kind: 'remove-once', date: ADD.date, at: ADD.at }],
    });
    expect(res.body).toEqual({ outcome: 'withdrawn', autoMerge: null, pending: null });
    expect(steerPulls(gh)[0]?.state).toBe('closed');
    expect(Object.keys(gh.state.branches).filter((b) => b.startsWith('steer/'))).toEqual([]);
    // A Set that changes nothing opens nothing.
    expect(
      (
        await post<SetResponse>(app, '/api/steer/set', {
          edits: [{ kind: 'resume-role', role: 'ops' }],
        })
      ).body.outcome,
    ).toBe('unchanged');
    expect(steerPulls(gh)).toHaveLength(1);
  });

  it('withdraw closes the PR and deletes the branch; only the app’s own open PRs', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'floor', value: 150 }] });
    const pr = steerPulls(gh)[0];
    expect((await post(app, '/api/steer/withdraw', { pr: 189 })).status).toBe(409); // a session's PR
    expect((await post(app, '/api/steer/withdraw', { pr: 9999 })).status).toBe(409);
    expect((await post(app, '/api/steer/withdraw', { pr: 'x' })).status).toBe(400);
    expect((await post(app, '/api/steer/withdraw', { pr: pr?.number })).status).toBe(200);
    expect(pullOf(gh, pr?.number ?? 0)?.state).toBe('closed');
    expect(gh.state.branches[pr?.head ?? '']).toBeUndefined();
    expect((await post(app, '/api/steer/withdraw', { pr: pr?.number })).status).toBe(409);
    expect(pullOf(gh, 189)?.state).toBe('open');
  });

  it('checks failed: the tab says so; the change stays pending until withdrawn', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    gh.finishChecks(steerPulls(gh)[0]?.headSha ?? '', 'failure');
    expect(gh.settle()).toEqual([]);
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.pending).toMatchObject({ state: 'failed', checks: 'failure' });
    expect(mainConfig(gh).pins).toEqual([170]);
  });

  it('run the check again: the failed checks start again, and the change lands once they pass', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    const pull = steerPulls(gh)[0];
    if (pull === undefined) throw new Error('no pending change');
    const pr = pull.number;
    expect((await post(app, '/api/steer/rerun', { pr })).status).toBe(409); // nothing failed
    gh.finishChecks(pull.headSha, 'failure');
    expect((await post(app, '/api/steer/rerun', { pr: 'x' })).status).toBe(400);
    expect((await post(app, '/api/steer/rerun', { pr: 189 })).status).toBe(409); // a session's PR
    expect((await post(app, '/api/steer/rerun', { pr: 9999 })).status).toBe(409);
    expect((await post(app, '/api/steer/rerun', { pr })).status).toBe(200);
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.pending).toMatchObject({ number: pr, state: 'waiting', checks: 'pending' });
    expect(cal.pending?.checkRuns?.map((r) => r.state)).toEqual(['pending', 'success', 'success']);
    // The same commit: auto-merge is still on, so it lands once they pass.
    gh.finishChecks(pull.headSha, 'success');
    expect(gh.settle()).toEqual([pr]);
    expect(mainConfig(gh).pins).toEqual([170, 175]);
    expect((await post(app, '/api/steer/rerun', { pr })).status).toBe(409); // no longer open
  });

  it('run the check again refused by GitHub (no Actions permission, a run still going): says so', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    const pull = steerPulls(gh)[0];
    if (pull === undefined) throw new Error('no pending change');
    gh.finishChecks(pull.headSha, 'failure');
    gh.rerunFailedChecks = () =>
      Promise.reject(new GitHubError('POST', '/repos/x/y/actions/runs/1/rerun-failed-jobs', 403));
    const res = await post<{ message: string }>(app, '/api/steer/rerun', { pr: pull.number });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/^GitHub would not start the checks again/);
    expect((await get<CalendarResponse>(app, '/api/calendar')).pending?.state).toBe('failed');
  });

  it('auto-merge refused (the repo setting is off): the PR stays open, the tab says merge by hand', async () => {
    const { app, gh } = setup();
    gh.state.allowAutoMerge = false;
    const res = await post<SetResponse>(app, '/api/steer/set', {
      edits: [{ kind: 'pin', issue: 175 }],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ outcome: 'opened', autoMerge: 'not_allowed' });
    expect(steerPulls(gh)[0]).toMatchObject({ state: 'open', autoMerge: false });
    expect((await get<CalendarResponse>(app, '/api/calendar')).pending?.state).toBe('manual');
  });

  it('one-off and changed entries older than 14 days are dropped by any write', async () => {
    const { app, gh } = setup();
    const cfg = mainConfig(gh);
    cfg.sessions.once.unshift({ date: '2026-11-20', at: '10:00', preset: 'light' });
    cfg.sessions.changed.push({ repeating: 'mon-0207', date: '2026-11-16', skip: true });
    gh.state.files['steering/config.json'] = formatConfig(cfg);
    const preview = await post<PreviewResponse>(app, '/api/steer/preview', {
      edits: [{ kind: 'pin', issue: 175 }],
    });
    expect(preview.body.rows).toContainEqual({ field: 'Old entries', old: '2', new: 'dropped' });
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    expect(pendingConfig(gh).sessions.once).toEqual([
      { date: '2026-12-09', at: '14:00', preset: 'light' },
    ]);
    expect(pendingConfig(gh).sessions.changed).toEqual([]);
  });
});

describe('the write path refuses', () => {
  it('any file but steering/config.json, any branch but its own, any config the resolver rejects', async () => {
    const { gh } = setup();
    const before = JSON.stringify(gh.state);
    const good = gh.state.files['steering/config.json'] ?? '';
    const base = {
      path: 'steering/config.json',
      content: good,
      parent: gh.state.commits[0]?.sha ?? '',
      branch: 'steer/config-x',
      mode: 'create' as const,
      message: 'm',
    };
    for (const path of [
      '.github/workflows/ci.yml',
      'steering/README.md',
      'steering/config.json/../x',
      'scripts/steer-resolve.mjs',
    ]) {
      await expect(writeConfig(gh, { ...base, path })).rejects.toThrow(WriteRefused);
    }
    for (const branch of [
      'main',
      `claude/session-${FIRST}`,
      'claude/nightly-2026-12-08',
      'feature/x',
    ]) {
      await expect(writeConfig(gh, { ...base, branch })).rejects.toThrow(WriteRefused);
    }
    const cfg = parseConfig(good) as Cfg;
    for (const content of [
      '{ not json',
      '[]',
      JSON.stringify({ ...cfg, schema: 'steer-config/v1' }),
      JSON.stringify({ ...cfg, timezone: 'Mars/Olympus' }),
      JSON.stringify({ ...cfg, roles_disabled: ['root'] }),
      JSON.stringify({ ...cfg, pins: [-1] }),
      JSON.stringify({ ...cfg, pixellab: { floor: 'lots' } }),
      JSON.stringify({
        ...cfg,
        sessions: { ...cfg.sessions, once: [{ date: '2026-12-09', at: '03:00', preset: 'light' }] },
      }),
    ]) {
      await expect(writeConfig(gh, { ...base, content })).rejects.toThrow(ConfigInvalid);
    }
    // And GitHub itself (here the in-memory one) refuses too, below the write path.
    await expect(
      gh.commitFile({ parent: base.parent, path: 'README.md', content: 'x', message: 'm' }),
    ).rejects.toThrow(WriteRefused);
    await expect(gh.setBranch('main', 'x', 'move')).rejects.toThrow(WriteRefused);
    await expect(gh.setBranch(`claude/session-${FIRST}`, 'x', 'move')).rejects.toThrow(
      WriteRefused,
    );
    await expect(gh.deleteBranch('main')).rejects.toThrow(WriteRefused);
    await expect(gh.deleteBranch('claude/reviewer-notes')).rejects.toThrow(WriteRefused);
    // A claim is a session's branch and nothing else.
    for (const branch of ['main', 'steer/config-x', 'claude/x', 'claude/session-tonight']) {
      await expect(gh.claimBranch(branch, base.parent)).rejects.toThrow(WriteRefused);
    }
    expect(JSON.stringify(gh.state)).toBe(before);
    // The good one goes through.
    await expect(writeConfig(gh, base)).resolves.toMatch(/^[0-9a-f]{40}$/);
  });

  it('edits the tab does not make, and a broken config on main', async () => {
    const { app, gh } = setup();
    for (const [i, edits] of [
      undefined,
      'pin',
      [{ kind: 'pin', issue: -3 }],
      [{ kind: 'pause-role', role: 'everyone' }],
      [{ kind: 'write', path: 'x', content: 'y' }],
      [{ ...ADD, at: '12:07' }],
      [{ ...ADD, date: '2026-02-30' }],
      [{ ...ADD, preset: '../x' }],
      Array.from({ length: 21 }, (_, n) => ({ kind: 'pin', issue: n + 1 })),
    ].entries()) {
      expect((await post(app, '/api/steer/set', { edits })).status, `bad edits #${String(i)}`).toBe(
        400,
      );
    }
    expect(
      (await post(app, '/api/steer/set', { edits: [{ ...ADD, preset: 'huge' }] })).status,
    ).toBe(409);
    gh.state.files['steering/config.json'] = '{ broken';
    const res = await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 5 }] });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/broken/);
    expect(steerPulls(gh)).toEqual([]);
    // No session runs, and the calendar says why.
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal.error).toMatch(/JSON/i);
    expect(cal.config).toBeNull();
    expect(cal.ahead.sessions).toBe(0);
    expect(await get<NextResponse>(app, '/api/next')).toMatchObject({ next: null });
  });
});

describe('the calendar', () => {
  it('a week: seven days from Monday, the markers, the next session for the header', async () => {
    const { app } = setup();
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(cal).toMatchObject({
      now: '2026-12-08T14:00:00.000Z',
      error: null,
      week: '2026-12-07',
      earlier: '2026-11-30',
      later: '2026-12-14',
      current: true,
      scheduler: { on: false, why: 'The demo starts no sessions.' },
    });
    expect(cal.days.map((d) => `${d.day} ${String(d.number)}`)).toEqual([
      'mon 7',
      'tue 8',
      'wed 9',
      'thu 10',
      'fri 11',
      'sat 12',
      'sun 13',
    ]);
    // Now is 15:00 on Tuesday; the usage week resets on Monday at 17:00.
    expect(cal.days.map((d) => d.nowAt)).toEqual([null, 900, null, null, null, null, null]);
    expect(cal.days.map((d) => d.resetAt)).toEqual([1020, null, null, null, null, null, null]);
    expect(cal.days.some((d) => d.renews)).toBe(false);
    expect(cal.ahead).toEqual({ sessions: 6, minutes: 900, pixellab: 410 });
    expect(cal.config).toMatchObject({ timezone: 'Europe/Berlin', maxUnreviewed: 7, pins: [170] });
    expect(cal.pixellab).toMatchObject({ renewsOn: '2026-12-15', daysLeft: 7 });

    // The week after holds the 15th: PixelLab renews on its Tuesday.
    const later = await get<CalendarResponse>(app, `/api/calendar?week=${cal.later}`);
    expect(later.current).toBe(false);
    expect(later.days.map((d) => d.renews)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    // Any day names its week.
    expect((await get<CalendarResponse>(app, '/api/calendar?week=2026-12-17')).week).toBe(
      '2026-12-14',
    );
    const bad = await app.inject({ url: '/api/calendar?week=tomorrow', headers: { host: HOST } });
    expect(bad.statusCode).toBe(400);

    expect(await get<NextResponse>(app, '/api/next')).toEqual({
      next: {
        id: '2026-12-09-0207',
        start: '2026-12-09T01:07:00.000Z',
        day: 'wed',
        at: '02:07',
        preset: 'normal',
      },
      error: null,
    });
  });

  it('history in the same view: what came of each session, from its branch and its PR', async () => {
    const { app } = setup();
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, FIRST)).toMatchObject({
      state: 'past',
      outcome: { kind: 'waiting', pr: 189, draft: false },
      work: FIRST,
      preset: 'heavy',
    });
    expect(blockOf(cal, SECOND)?.outcome).toEqual({ kind: 'waiting', pr: 190, draft: false });
    expect(blockOf(cal, '2026-12-09-0207')).toMatchObject({ state: 'upcoming', outcome: null });

    const before = await get<CalendarResponse>(app, `/api/calendar?week=${cal.earlier}`);
    expect(blockOf(before, '2026-12-06-0207')?.outcome).toEqual({ kind: 'taken-in', pr: 183 });
    expect(blockOf(before, '2026-12-05-0207')?.outcome).toEqual({ kind: 'nothing', pr: 182 });
    // No trace and more than 10 minutes past its start: missed.
    expect(blockOf(before, '2026-12-04-0207')).toMatchObject({
      state: 'past',
      outcome: { kind: 'missed' },
      work: null,
    });
    // A run from before the calendar, at its real time: its PR was opened 150 hours ago.
    const nightly = blocksOf(before).find((b) => b.key === 'nightly-173');
    expect(nightly).toMatchObject({
      date: '2026-12-02',
      at: '09:00',
      session: null,
      preset: null,
      outcome: { kind: 'taken-in', pr: 173 },
    });
    // That day's slot is not called missed beside it.
    expect(blockOf(before, '2026-12-02-0207')).toBeUndefined();
    // Further back than two weeks nothing is called missed.
    const old = await get<CalendarResponse>(app, '/api/calendar?week=2026-11-16');
    expect(blocksOf(old)).toEqual([]);
  });

  it('a claimed branch with no PR yet is running, for its length and 30 minutes; then stopped', async () => {
    const { app, gh, advance } = setup();
    advance(12 * 3_600_000); // Wednesday 03:00 in Berlin: its 02:07 session began 53 minutes ago
    await gh.claimBranch('claude/session-2026-12-09-0207', gh.state.commits[0]?.sha ?? '');
    let cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, '2026-12-09-0207')).toMatchObject({
      state: 'running',
      outcome: { kind: 'running' },
    });
    // A draft PR while it works is still running; a finished one waits.
    gh.push('claude/session-2026-12-09-0207', { 'docs/reports/2026-12-09-0207.md': '# Session\n' });
    const pull = gh.openPull({
      head: 'claude/session-2026-12-09-0207',
      title: 'Session 2026-12-09-0207',
      draft: true,
    });
    cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, '2026-12-09-0207')?.outcome).toEqual({ kind: 'running' });
    advance(3 * 3_600_000);
    cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, '2026-12-09-0207')).toMatchObject({
      state: 'past',
      outcome: { kind: 'waiting', pr: pull.number, draft: true },
    });
    // With no PR at all it stopped.
    await gh.closePull(pull.number);
    gh.state.pulls = gh.state.pulls.filter((p) => p.number !== pull.number);
    cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, '2026-12-09-0207')?.outcome).toEqual({ kind: 'stopped' });
  });

  it('a session the config no longer has is still shown where it ran', async () => {
    const { app, gh } = setup();
    const cfg = mainConfig(gh);
    cfg.sessions.repeating = cfg.sessions.repeating.filter((r) => r.day !== 'mon');
    gh.state.files['steering/config.json'] = formatConfig(cfg);
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, FIRST)).toMatchObject({
      session: null,
      preset: null,
      outcome: { kind: 'waiting', pr: 189 },
      work: FIRST,
    });
  });

  it('Run now: a one-off at the next quarter hour at least 10 minutes away; the one after when taken', async () => {
    const { app, gh } = setup({ now: new Date('2026-12-08T14:06:00Z') }); // 15:06 in Berlin
    const res = await post<RunNowResponse>(app, '/api/steer/run-now', { preset: 'light' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      outcome: 'opened',
      date: '2026-12-08',
      at: '15:30',
      start: '2026-12-08T14:30:00.000Z',
    });
    expect(pendingConfig(gh).sessions.once).toContainEqual({
      date: '2026-12-08',
      at: '15:30',
      preset: 'light',
    });
    // Again: that slot is taken for an hour, so the next free quarter.
    const again = await post<RunNowResponse>(app, '/api/steer/run-now', {});
    expect(again.body).toMatchObject({ outcome: 'updated', at: '16:30' });
    expect(pendingConfig(gh).sessions.once).toContainEqual({
      date: '2026-12-08',
      at: '16:30',
      preset: 'normal',
    });
    expect((await post(app, '/api/steer/run-now', { preset: 'off' })).status).toBe(400);
  });
});

describe('the sessions’ work', () => {
  it('the pile, newest first: what each builds on, what is built on it, what it adds', async () => {
    const { app } = setup();
    const work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs.map((p) => [p.number, p.session])).toEqual([
      [190, SECOND],
      [189, FIRST],
    ]);
    expect(work.prs[0]).toMatchObject({
      buildsOn: [{ number: 189 }],
      builtOn: [],
      mergeable: true,
      checks: 'success',
      // What it adds on top of #189, not the pile's whole diff.
      files: 2,
      folders: [
        { folder: 'apps/', files: 1 },
        { folder: 'docs/', files: 1 },
      ],
      report: { name: `${SECOND}.md` },
    });
    expect(work.prs[1]).toMatchObject({
      buildsOn: [],
      builtOn: [{ number: 190 }],
      files: 4,
      report: { name: `${FIRST}.md` },
    });
    expect(work.prs[1]?.report?.html).toContain('The basket sits still now.');
    expect(work.taken).toEqual([]);
    // The reports on main, newest first; the newest few rendered.
    expect(work.reports.map((r) => r.name)).toEqual([
      '2026-12-07.md',
      '2026-12-06-0207.md',
      '2026-12-06.md',
    ]);
  });

  it('taking one in takes in everything it builds on; GitHub marks the earlier PRs merged', async () => {
    const { app, gh } = setup();
    // The confirm listed nothing, or something else: refused, nothing merged.
    for (const also of [[], [185], 'all']) {
      const res = await post(app, '/api/sessions/190/take-in', { sha: STACKED_SHA, also });
      expect(res.status, JSON.stringify(also)).toBe(also === 'all' ? 400 : 409);
    }
    expect(
      (await post(app, '/api/sessions/190/take-in', { sha: 'f'.repeat(40), also: [189] })).status,
    ).toBe(409); // moved
    expect((await post(app, '/api/sessions/190/take-in', {})).status).toBe(400);
    expect(pullOf(gh, 190)?.state).toBe('open');

    const res = await post(app, '/api/sessions/190/take-in', { sha: STACKED_SHA, also: [189] });
    expect(res.status).toBe(200);
    expect(pullOf(gh, 190)?.mergedAt).not.toBeNull();
    expect(pullOf(gh, 189)).toMatchObject({ state: 'closed' });
    expect(pullOf(gh, 189)?.mergedAt).not.toBeNull();
    // No comment, no close by hand: only the one merge.
    expect(gh.state.comments[189]).toBeUndefined();
    expect(gh.state.files[`docs/reports/${FIRST}.md`]).toContain('The basket sits still now.');
    expect(gh.state.files[`docs/reports/${SECOND}.md`]).toContain('Station tooltips');
    expect(gh.state.branches[`claude/session-${SECOND}`]).toBeUndefined();
    const work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs).toEqual([]);
    expect(work.taken.map((t) => [t.number, t.building])).toEqual([
      [189, true],
      [190, true],
    ]);
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, FIRST)?.outcome).toEqual({ kind: 'taken-in', pr: 189 });
    expect(
      (await post(app, '/api/sessions/190/take-in', { sha: STACKED_SHA, also: [] })).status,
    ).toBe(409); // closed
  });

  it('taking an earlier one alone is allowed; the later ones stay open, on top of main', async () => {
    const { app, gh } = setup();
    const res = await post(app, '/api/sessions/189/take-in', { sha: SESSION_SHA, also: [] });
    expect(res.status).toBe(200);
    expect(pullOf(gh, 189)?.mergedAt).not.toBeNull();
    expect(pullOf(gh, 190)).toMatchObject({ state: 'open', mergedAt: null });
    const work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs).toMatchObject([{ number: 190, buildsOn: [], mergeable: true }]);
    expect(
      (await post(app, '/api/sessions/190/take-in', { sha: STACKED_SHA, also: [] })).status,
    ).toBe(200);
  });

  it('the claim of a session whose PR is closed is tidied away an hour later, not sooner', async () => {
    const { app, gh, advance } = setup();
    // #183 was taken in on GitHub hours ago; #190 is closed there just now.
    gh.state.branches['claude/session-2026-12-06-0207'] = SESSION_SHA;
    await gh.closePull(190);
    await get<WorkResponse>(app, '/api/work');
    expect(gh.state.branches['claude/session-2026-12-06-0207']).toBeUndefined();
    expect(gh.state.branches[`claude/session-${SECOND}`]).toBe(STACKED_SHA);
    advance(3_600_000 + 1);
    await get<CalendarResponse>(app, '/api/calendar');
    expect(gh.state.branches[`claude/session-${SECOND}`]).toBeUndefined();
    expect(gh.state.branches[`claude/session-${FIRST}`]).toBe(SESSION_SHA); // still open
  });

  it('only when GitHub says mergeable and the required checks passed; the key says why not', async () => {
    const { app, gh } = setup();
    gh.finishChecks(SESSION_SHA, 'failure');
    let work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs[1]).toMatchObject({
      mergeable: false,
      checks: 'failure',
      blocked: 'A check failed. Look on GitHub, or turn it away.',
    });
    let res = await post(app, '/api/sessions/189/take-in', { sha: SESSION_SHA, also: [] });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/check failed/);

    gh.finishChecks(SESSION_SHA, 'success');
    gh.state.mergeableState[189] = 'dirty';
    work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs[1]?.blocked).toBe('It conflicts with main.');
    gh.state.mergeableState[189] = 'blocked';
    res = await post(app, '/api/sessions/189/take-in', { sha: SESSION_SHA, also: [] });
    expect(res.body.message).toBe('The required checks have not all passed.');
    const pr = pullOf(gh, 189);
    if (pr) pr.draft = true;
    delete gh.state.mergeableState[189];
    work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs[1]?.blocked).toMatch(/draft/);
    expect(pullOf(gh, 189)?.state).toBe('open');
  });

  it('acts only on open session PRs', async () => {
    const { app } = setup();
    expect((await post(app, '/api/sessions/185/take-in', { sha: '0'.repeat(40) })).status).toBe(
      409,
    );
    expect((await post(app, '/api/sessions/185/turn-away')).status).toBe(409);
    expect((await post(app, '/api/sessions/183/turn-away')).status).toBe(409); // taken in already
    expect((await post(app, '/api/sessions/9999/turn-away')).status).toBe(404);
    expect((await post(app, '/api/sessions/172/turn-away')).status).toBe(404); // an issue
  });

  it('turning one away turns away every session built on it, and puts their tasks back', async () => {
    const { app, gh } = setup();
    // #170 and #175 (Fixes lines of #189) and #172 (of #190) as a session leaves them.
    for (const n of [170, 175, 172]) {
      const issue = gh.state.issues.find((i) => i.number === n);
      if (issue === undefined) throw new Error(`no issue ${String(n)}`);
      issue.state = 'open';
      issue.closedAt = null;
      issue.labels = ['role:dev', 'done', 'agent:claimed'];
    }
    const comments = (n: number) => (gh.state.comments[n] ?? []).map((c) => c.body);
    const had = comments(172).length;
    // The confirm must have listed what is built on it.
    expect((await post(app, '/api/sessions/189/turn-away', { note: 'x' })).status).toBe(409);
    expect(pullOf(gh, 189)?.state).toBe('open');

    const res = await post(app, '/api/sessions/189/turn-away', {
      note: 'The basket\nstill jumps.',
      also: [190],
    });
    expect(res.status).toBe(200);
    for (const n of [189, 190]) {
      expect(pullOf(gh, n)).toMatchObject({ state: 'closed', mergedAt: null });
    }
    expect(comments(189).at(-1)).toBe('Turned away: The basket still jumps.');
    expect(comments(190).at(-1)).toBe('Turned away with #189, which it builds on.');
    expect(Object.keys(gh.state.branches).filter((b) => b.startsWith('claude/session-'))).toEqual(
      [],
    );
    expect(gh.state.files[`docs/reports/${FIRST}.md`]).toBeUndefined();
    // Each task: `done` and `agent:claimed` off, `agent:ready` back, one line saying whose work.
    for (const [n, session, pr] of [
      [170, FIRST, 189],
      [175, FIRST, 189],
      [172, SECOND, 190],
    ] as const) {
      const issue = gh.state.issues.find((i) => i.number === n);
      expect(issue?.labels, String(n)).toEqual(['role:dev', 'agent:ready']);
      expect(issue?.state).toBe('open');
      expect(comments(n).at(-1)).toBe(
        `The work of session ${session} on this was turned away (#${String(pr)}): it is open again.`,
      );
    }
    expect(comments(172)).toHaveLength(had + 1);
    // The app's comments never carry the producer's signature.
    expect([...comments(170), ...comments(189), ...comments(190)].join('\n')).not.toContain(
      '_Generated by the nightly producer',
    );
    const cal = await get<CalendarResponse>(app, '/api/calendar');
    expect(blockOf(cal, SECOND)?.outcome).toEqual({ kind: 'turned-away', pr: 190 });
    expect((await get<WorkResponse>(app, '/api/work')).prs).toEqual([]);
  });

  it('turning away the newest alone leaves what it builds on; no line posts nothing; no signature', async () => {
    const { app, gh } = setup();
    const signed = await post(app, '/api/sessions/190/turn-away', {
      note: 'x _Generated by the nightly producer',
    });
    expect(signed.status).toBe(400);
    expect(pullOf(gh, 190)?.state).toBe('open');
    expect((await post(app, '/api/sessions/190/turn-away', {})).status).toBe(200);
    expect(gh.state.comments[190]).toBeUndefined();
    expect(pullOf(gh, 190)?.state).toBe('closed');
    expect(pullOf(gh, 189)?.state).toBe('open');
    expect(gh.state.branches[`claude/session-${FIRST}`]).toBe(SESSION_SHA);
    // #172, its Fixes line, is not a task that is open with the session's labels: only a comment
    // would be new, and a closed issue gets none.
    const fixed = gh.state.issues.find((i) => i.number === 172);
    if (fixed?.state === 'closed')
      expect(gh.state.comments[172]?.at(-1)?.body).not.toMatch(/turned away/);
  });

  it('a run from before the calendar is in the pile too, and can be taken in or turned away', async () => {
    const { app, gh } = setup();
    const sha = gh.state.commits[0]?.sha ?? '';
    gh.state.branches['claude/nightly-2026-12-08'] = sha;
    gh.push('claude/nightly-2026-12-08', { 'docs/reports/2026-12-08.md': '# Nightly\n' });
    const pull = gh.openPull({ head: 'claude/nightly-2026-12-08', title: 'Nightly 2026-12-08' });
    const work = await get<WorkResponse>(app, '/api/work');
    expect(work.prs.map((p) => [p.number, p.session])).toEqual([
      [pull.number, null],
      [190, SECOND],
      [189, FIRST],
    ]);
    expect((await post(app, `/api/sessions/${String(pull.number)}/turn-away`, {})).status).toBe(
      200,
    );
    expect(gh.state.branches['claude/nightly-2026-12-08']).toBeUndefined();
  });
});

describe('pins from the Board', () => {
  it('Pin adds the issue to the pending change, the Board shows it pending, then pinned', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    let board = await get<BoardResponse>(app, '/api/board');
    expect(board.pins).toEqual([170]);
    expect(board.pendingPins).toEqual([170, 175]);
    await post(app, '/api/steer/set', { edits: [{ kind: 'unpin', issue: 170 }] });
    board = await get<BoardResponse>(app, '/api/board');
    expect(board.pendingPins).toEqual([175]);
    land(gh);
    board = await get<BoardResponse>(app, '/api/board');
    expect(board).toMatchObject({ pins: [175], pendingPins: null });
  });
});

describe('PixelLab', () => {
  it('reads the balance with the token, caches it five minutes, says unknown when it fails', async () => {
    let at = 0;
    let calls = 0;
    let ok = true;
    const pl = createPixelLab({
      token: 'pl-TOKEN',
      now: () => at,
      fetch: (_url, init) => {
        calls += 1;
        expect((init?.headers as Record<string, string>).authorization).toBe('Bearer pl-TOKEN');
        return Promise.resolve(
          ok
            ? Response.json({
                credits: { type: 'usd', usd: 0 },
                subscription: { generations: 1734.0, total: 2000.0 },
              })
            : new Response('nope', { status: 500 }),
        );
      },
    });
    expect(await pl.balance()).toEqual({ generations: 1734, total: 2000, usd: 0 });
    at = 4 * 60_000;
    expect(await pl.balance()).toEqual({ generations: 1734, total: 2000, usd: 0 });
    expect(calls).toBe(1);
    ok = false;
    at = 5 * 60_000;
    expect(await pl.balance()).toBeNull();
    expect(calls).toBe(2);

    const gh = createMemoryGitHub(demoSeed(new Date('2026-12-08T14:00:00Z')));
    ok = true;
    at = 20 * 60_000;
    app = buildApp({
      github: gh,
      demo: true,
      now: () => new Date('2026-12-08T14:00:00Z'),
      pixellab: pl,
    });
    const nights = await get<CalendarResponse>(app, '/api/calendar');
    expect(nights.pixellab).toEqual({
      floor: 100,
      anchorDay: 15,
      renewsOn: '2026-12-15',
      daysLeft: 7,
      balance: { generations: 1734, total: 2000, usd: 0 },
    });
  });
});
