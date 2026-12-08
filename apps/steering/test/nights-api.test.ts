/**
 * The Nights tab's writes against the in-memory GitHub: the pending change's whole flow, the
 * write path's refusals, the night's work, pins from the Board, and run once more.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type {
  BoardResponse,
  NightsResponse,
  PreviewResponse,
  SetResponse,
} from '../src/shared/types.js';
import { buildApp } from '../src/server/app.js';
import { createFire, FIRE_INTERVAL_MS } from '../src/server/fire.js';
import { createMemoryGitHub, demoSeed, type MemoryGitHub } from '../src/server/fixtures.js';
import { WriteRefused } from '../src/server/github.js';
import { writeConfig } from '../src/server/pending.js';
import { createPixelLab } from '../src/server/pixellab.js';
import { ConfigInvalid, formatConfig, parseConfig } from '../src/server/steer.js';

const HOST = 'localhost:5180';
const ORIGIN = 'http://localhost:5180';
const NIGHTLY = 'abc1234def5678abc1234def5678abc1234def56';

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

function setup(options: { now?: Date; fire?: Parameters<typeof buildApp>[0]['fire'] } = {}) {
  let now = options.now ?? new Date('2026-12-08T14:00:00Z');
  const clock = () => now;
  const gh = createMemoryGitHub(demoSeed(now), clock);
  app = buildApp({ github: gh, demo: true, now: clock, cacheMs: 0, fire: options.fire ?? null });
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

const mainConfig = (gh: MemoryGitHub) =>
  JSON.parse(gh.state.files['steering/config.json'] ?? '') as Record<string, unknown>;
const steerPulls = (gh: MemoryGitHub) => gh.state.pulls.filter((p) => p.head.startsWith('steer/'));

describe('a change: a PR the app merges once the checks pass', () => {
  it('preview shows old → new and tonight with it, and writes nothing', async () => {
    const { app, gh } = setup();
    const before = JSON.stringify(gh.state);
    const { status, body } = await post<PreviewResponse>(app, '/api/steer/preview', {
      edits: [{ kind: 'pause-role', role: 'lead-dev' }],
    });
    expect(status).toBe(200);
    expect(body.rows).toEqual([{ field: 'Paused roles', old: 'none', new: 'lead-dev' }]);
    expect(body.settings?.roles).toEqual(['reviewer']);
    expect(body.error).toBeNull();
    expect(JSON.stringify(gh.state)).toBe(before);
  });

  it('Set opens it: branch, one commit of the config only, the PR, auto-merge; then merged, branch deleted', async () => {
    const { app, gh } = setup();
    const set = await post<SetResponse>(app, '/api/steer/set', {
      edits: [{ kind: 'pause-role', role: 'lore-writer' }],
    });
    expect(set.status).toBe(200);
    expect(set.body).toMatchObject({ outcome: 'opened', autoMerge: 'enabled' });
    const [pr] = steerPulls(gh);
    expect(pr).toMatchObject({
      head: 'steer/config-20261208T140000Z',
      base: 'main',
      title: 'Steering: pause lore-writer',
      autoMerge: true,
      state: 'open',
    });
    expect(pr?.body).toContain('| Paused roles | none | lore-writer |');
    expect(pr?.body).toContain('Opened by the steering app for David.');
    const snap = gh.state.snapshots[pr?.headSha ?? ''];
    expect(snap?.message).toBe('Steering: pause lore-writer');
    expect(snap?.parent).toBe(gh.state.commits[0]?.sha);
    // Only steering/config.json differs from main.
    const changed = Object.keys(snap?.files ?? {}).filter(
      (f) => snap?.files[f] !== gh.state.files[f],
    );
    expect(changed).toEqual(['steering/config.json']);
    expect(mainConfig(gh).roles_disabled).toEqual([]); // nothing on main yet

    // Pending, with its checks; tonight as it will be beside main's.
    let nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending).toMatchObject({
      number: pr?.number,
      state: 'waiting',
      checks: 'pending',
      rows: [{ field: 'Paused roles', old: 'none', new: 'lore-writer' }],
      late: false,
    });
    expect(nights.pending?.edits).toEqual([{ kind: 'pause-role', role: 'lore-writer' }]);
    expect(nights.settings?.roles).toEqual(['lead-dev', 'reviewer']);
    expect(nights.pending?.checkRuns?.map((c) => c.state)).toEqual([
      'pending',
      'pending',
      'pending',
    ]);

    // GitHub: the checks pass, auto-merge merges.
    gh.finishChecks(pr?.headSha ?? '', 'success');
    expect(gh.settle()).toEqual([pr?.number]);
    expect(mainConfig(gh).roles_disabled).toEqual(['lore-writer']);
    nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending).toBeNull();
    expect(nights.applied).toMatchObject({ number: pr?.number });
    expect(nights.config?.rolesDisabled).toEqual(['lore-writer']);
    // After the merge the branch is deleted.
    expect(gh.state.branches[pr?.head ?? '']).toBeUndefined();
  });

  it('one pending change at a time: a second Set updates the same branch and PR', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pause-role', role: 'lore-writer' }] });
    const first = structuredClone(steerPulls(gh)[0]);
    const second = await post<SetResponse>(app, '/api/steer/set', {
      edits: [{ kind: 'pin', issue: 175 }],
    });
    expect(second.body).toMatchObject({ outcome: 'updated', autoMerge: 'enabled' });
    expect(steerPulls(gh)).toHaveLength(1);
    const pr = steerPulls(gh)[0];
    expect(pr?.number).toBe(first?.number);
    expect(pr?.headSha).not.toBe(first?.headSha);
    expect(pr?.title).toBe('Steering: pause lore-writer, pin #175');
    const text = gh.state.snapshots[pr?.headSha ?? '']?.files['steering/config.json'] ?? '';
    const cfg = JSON.parse(text) as Record<string, unknown>;
    expect(cfg.roles_disabled).toEqual(['lore-writer']);
    expect(cfg.pins).toEqual([170, 175]);
    // Rebuilt from main, not stacked on the old commit.
    expect(gh.state.snapshots[pr?.headSha ?? '']?.parent).toBe(gh.state.commits[0]?.sha);
  });

  it('if main’s config changed underneath, the rebuild keeps that change (never overwrites it)', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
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
    let nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending?.state).toBe('conflict');
    // Rebuild (a Set with no new edits): on top of the new main.
    const rebuilt = await post<SetResponse>(app, '/api/steer/set', { edits: [] });
    expect(rebuilt.body.outcome).toBe('updated');
    const pr = steerPulls(gh)[0];
    const cfg = JSON.parse(
      gh.state.snapshots[pr?.headSha ?? '']?.files['steering/config.json'] ?? '',
    ) as {
      pins: number[];
      pixellab: { floor: number };
    };
    expect(cfg.pins).toEqual([170, 160, 175]);
    expect(cfg.pixellab.floor).toBe(300);
    nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending?.state).toBe('waiting');
  });

  it('undoing the only pending edit withdraws the change', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pause-role', role: 'ops' }] });
    const res = await post<SetResponse>(app, '/api/steer/set', {
      edits: [{ kind: 'resume-role', role: 'ops' }],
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
    expect((await post(app, '/api/steer/withdraw', { pr: 189 })).status).toBe(409); // a nightly PR
    expect((await post(app, '/api/steer/withdraw', { pr: 9999 })).status).toBe(409);
    expect((await post(app, '/api/steer/withdraw', { pr: 'x' })).status).toBe(400);
    expect((await post(app, '/api/steer/withdraw', { pr: pr?.number })).status).toBe(200);
    expect(gh.state.pulls.find((p) => p.number === pr?.number)?.state).toBe('closed');
    expect(gh.state.branches[pr?.head ?? '']).toBeUndefined();
    expect((await post(app, '/api/steer/withdraw', { pr: pr?.number })).status).toBe(409);
    expect(gh.state.pulls.find((p) => p.number === 189)?.state).toBe('open');
  });

  it('checks failed: the tab says so; the change stays pending until withdrawn', async () => {
    const { app, gh } = setup();
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    const pr = steerPulls(gh)[0];
    gh.finishChecks(pr?.headSha ?? '', 'failure');
    expect(gh.settle()).toEqual([]);
    const nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending).toMatchObject({ state: 'failed', checks: 'failure' });
    expect(mainConfig(gh).pins).toEqual([170]);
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
    const nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending?.state).toBe('manual');
  });

  it('a late change: after 01:30 Berlin the tab says it may not land before the run', async () => {
    const { app } = setup({ now: new Date('2026-12-08T00:45:00Z') }); // 01:45 Berlin
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    const nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pending?.late).toBe(true);
  });

  it('expired overrides are dropped by any write', async () => {
    const { app, gh } = setup();
    const cfg = mainConfig(gh);
    cfg.overrides = [
      { night: '2026-12-01', preset: 'normal', expires: '2026-12-02T09:00:00+01:00' },
    ];
    gh.state.files['steering/config.json'] = formatConfig(cfg);
    const preview = await post<PreviewResponse>(app, '/api/steer/preview', {
      edits: [{ kind: 'pin', issue: 175 }],
    });
    expect(preview.body.rows).toContainEqual({
      field: 'Expired overrides',
      old: '1',
      new: 'dropped',
    });
    await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    const pr = steerPulls(gh)[0];
    const written = JSON.parse(
      gh.state.snapshots[pr?.headSha ?? '']?.files['steering/config.json'] ?? '',
    ) as { overrides: unknown[] };
    expect(written.overrides).toEqual([]);
  });
});

describe('the write path refuses', () => {
  it('any file but steering/config.json, any branch but its own, any config the resolver rejects', async () => {
    const { gh } = setup();
    const before = JSON.stringify(gh.state);
    const now = new Date('2026-12-08T14:00:00Z');
    const good = gh.state.files['steering/config.json'] ?? '';
    const base = {
      path: 'steering/config.json',
      content: good,
      parent: gh.state.commits[0]?.sha ?? '',
      branch: 'steer/config-x',
      mode: 'create' as const,
      message: 'm',
      now,
    };
    for (const path of [
      '.github/workflows/ci.yml',
      'steering/README.md',
      'steering/config.json/../x',
      'scripts/steer-resolve.mjs',
    ]) {
      await expect(writeConfig(gh, { ...base, path })).rejects.toThrow(WriteRefused);
    }
    for (const branch of ['main', 'claude/nightly-2026-12-08', 'feature/x']) {
      await expect(writeConfig(gh, { ...base, branch })).rejects.toThrow(WriteRefused);
    }
    const cfg = parseConfig(good, now);
    for (const content of [
      '{ not json',
      '[]',
      JSON.stringify({ ...cfg, schema: 'steer-config/v2' }),
      JSON.stringify({ ...cfg, roles_disabled: ['root'] }),
      JSON.stringify({ ...cfg, pins: [-1] }),
      JSON.stringify({ ...cfg, pixellab: { floor: 'lots' } }),
      JSON.stringify({ ...cfg, weekday_profile: { mon: 'enormous' } }),
    ]) {
      await expect(writeConfig(gh, { ...base, content })).rejects.toThrow(ConfigInvalid);
    }
    // And GitHub itself (here the in-memory one) refuses too, below the write path.
    await expect(
      gh.commitFile({ parent: base.parent, path: 'README.md', content: 'x', message: 'm' }),
    ).rejects.toThrow(WriteRefused);
    await expect(gh.setBranch('main', 'x', 'move')).rejects.toThrow(WriteRefused);
    await expect(gh.deleteBranch('main')).rejects.toThrow(WriteRefused);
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
      Array.from({ length: 21 }, (_, n) => ({ kind: 'pin', issue: n + 1 })),
    ].entries()) {
      expect((await post(app, '/api/steer/set', { edits })).status, `bad edits #${String(i)}`).toBe(
        400,
      );
    }
    gh.state.files['steering/config.json'] = '{ broken';
    const res = await post(app, '/api/steer/set', { edits: [{ kind: 'pin', issue: 5 }] });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/broken/);
    expect(steerPulls(gh)).toEqual([]);
  });
});

describe('the night’s work', () => {
  it('take it in: merges (merge commit) at the commit David saw, then deletes the branch', async () => {
    const { app, gh } = setup();
    expect((await post(app, '/api/nightly/189/take-in', { sha: 'f'.repeat(40) })).status).toBe(409); // moved
    expect((await post(app, '/api/nightly/189/take-in', {})).status).toBe(400);
    const res = await post(app, '/api/nightly/189/take-in', { sha: NIGHTLY });
    expect(res.status).toBe(200);
    expect(gh.state.pulls.find((p) => p.number === 189)?.mergedAt).not.toBeNull();
    expect(gh.state.branches['claude/nightly-2026-12-08']).toBeUndefined();
    expect(gh.state.files['docs/reports/2026-12-08.md']).toContain('The basket sits still now.');
    const nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.prs).toEqual([]);
    expect(nights.taken).toMatchObject([{ number: 189, building: true }]);
    expect((await post(app, '/api/nightly/189/take-in', { sha: NIGHTLY })).status).toBe(409); // closed
  });

  it('only when GitHub says mergeable and the required checks passed; the key says why not', async () => {
    const { app, gh } = setup();
    gh.finishChecks(NIGHTLY, 'failure');
    let nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.prs[0]).toMatchObject({
      mergeable: false,
      checks: 'failure',
      blocked: 'A check failed. Look on GitHub, or turn it away.',
    });
    let res = await post(app, '/api/nightly/189/take-in', { sha: NIGHTLY });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/check failed/);

    gh.finishChecks(NIGHTLY, 'success');
    gh.state.mergeableState[189] = 'dirty';
    nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.prs[0]?.blocked).toBe('It conflicts with main.');
    gh.state.mergeableState[189] = 'blocked';
    res = await post(app, '/api/nightly/189/take-in', { sha: NIGHTLY });
    expect(res.body.message).toBe('The required checks have not all passed.');
    const pr = gh.state.pulls.find((p) => p.number === 189);
    if (pr) pr.draft = true;
    delete gh.state.mergeableState[189];
    nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.prs[0]?.blocked).toMatch(/draft/);
    expect(gh.state.pulls.find((p) => p.number === 189)?.state).toBe('open');
  });

  it('acts only on open nightly PRs', async () => {
    const { app } = setup();
    expect((await post(app, '/api/nightly/185/take-in', { sha: '0'.repeat(40) })).status).toBe(409);
    expect((await post(app, '/api/nightly/185/turn-away')).status).toBe(409);
    expect((await post(app, '/api/nightly/9999/turn-away')).status).toBe(404);
    expect((await post(app, '/api/nightly/172/turn-away')).status).toBe(404); // an issue
  });

  it('turn it away: the line as a comment (for the next night), then closed without merging', async () => {
    const { app, gh } = setup();
    const res = await post(app, '/api/nightly/189/turn-away', { note: 'The basket\nstill jumps.' });
    expect(res.status).toBe(200);
    expect(gh.state.comments[189]?.at(-1)?.body).toBe('Turned away: The basket still jumps.');
    expect(gh.state.pulls.find((p) => p.number === 189)).toMatchObject({
      state: 'closed',
      mergedAt: null,
    });
    expect(gh.state.files['docs/reports/2026-12-08.md']).toBeUndefined();
  });

  it('turn it away without a line posts nothing; the producer’s signature is refused', async () => {
    const { app, gh } = setup();
    const signed = await post(app, '/api/nightly/189/turn-away', {
      note: 'x _Generated by the nightly producer',
    });
    expect(signed.status).toBe(400);
    expect(gh.state.pulls.find((p) => p.number === 189)?.state).toBe('open');
    expect((await post(app, '/api/nightly/189/turn-away', {})).status).toBe(200);
    expect(gh.state.comments[189]).toBeUndefined();
  });

  it('lists every open nightly PR, newest first', async () => {
    const { app, gh } = setup();
    gh.state.pulls.push({
      ...structuredClone(gh.state.pulls[0] ?? ({} as never)),
      number: 191,
      title: 'Nightly 2026-12-08, run 2',
      head: 'claude/nightly-2026-12-08-2',
      createdAt: '2026-12-08T13:00:00Z',
    });
    const nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.prs.map((p) => p.number)).toEqual([191, 189]);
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
    const pr = steerPulls(gh)[0];
    gh.finishChecks(pr?.headSha ?? '', 'success');
    gh.settle();
    board = await get<BoardResponse>(app, '/api/board');
    expect(board).toMatchObject({ pins: [175], pendingPins: null });
  });
});

describe('run once more', () => {
  it('one POST with the token as bearer; at most one start per 30 minutes', async () => {
    let at = new Date('2026-12-08T14:00:00Z');
    const calls: { url: string; init: RequestInit }[] = [];
    const fire = createFire({
      url: 'https://api.anthropic.com/v1/claude_code/routines/trig_01TEST/fire',
      token: 'sk-ant-oat01-FIRETOKEN',
      now: () => at,
      fetch: (url, init) => {
        calls.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
        return Promise.resolve(new Response('{"type":"routine_fire"}', { status: 200 }));
      },
    });
    const { app } = setup({ fire });
    expect((await get<NightsResponse>(app, '/api/nights')).fire).toEqual({
      available: true,
      lastAt: null,
      nextAt: null,
    });
    expect((await post(app, '/api/run-once-more')).status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(
      'https://api.anthropic.com/v1/claude_code/routines/trig_01TEST/fire',
    );
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toMatchObject({
      authorization: 'Bearer sk-ant-oat01-FIRETOKEN',
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'experimental-cc-routine-2026-04-01',
      'content-type': 'application/json',
    });
    expect(
      JSON.parse(typeof calls[0]?.init.body === 'string' ? calls[0].init.body : ''),
    ).toHaveProperty('text');
    const again = await post(app, '/api/run-once-more');
    expect(again.status).toBe(429);
    expect(calls).toHaveLength(1);
    expect((await get<NightsResponse>(app, '/api/nights')).fire.nextAt).toBe(
      '2026-12-08T14:30:00.000Z',
    );
    at = new Date(at.getTime() + FIRE_INTERVAL_MS);
    expect((await post(app, '/api/run-once-more')).status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it('a failed start is not counted; without the variables there is no key and no route to use', async () => {
    let status = 500;
    const fire = createFire({
      url: 'https://example.invalid/fire',
      token: 't',
      fetch: () => Promise.resolve(new Response('', { status })),
    });
    const { app } = setup({ fire });
    const failed = await post(app, '/api/run-once-more');
    expect(failed.status).toBe(502);
    expect(failed.body.message).toMatch(/500/);
    status = 200;
    expect((await post(app, '/api/run-once-more')).status).toBe(200);
    await app.close();
    const plain = setup();
    expect((await get<NightsResponse>(plain.app, '/api/nights')).fire.available).toBe(false);
    expect((await post(plain.app, '/api/run-once-more')).status).toBe(404);
  });

  it('refuses a Fire URL that is not https', () => {
    expect(() => createFire({ url: 'http://example.com/fire', token: 't' })).toThrow(/https/);
    expect(() => createFire({ url: 'https://user:pw@example.com/fire', token: 't' })).toThrow(
      /https/,
    );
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
    const nights = await get<NightsResponse>(app, '/api/nights');
    expect(nights.pixellab).toEqual({
      floor: 100,
      anchorDay: 15,
      renewsOn: '2026-12-15',
      daysLeft: 7,
      balance: { generations: 1734, total: 2000, usd: 0 },
    });
  });
});
