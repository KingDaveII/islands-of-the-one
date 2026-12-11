import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { loadConfig } from '../src/server/config.js';
import { demoSeed } from '../src/server/fixtures.js';
import { createFire } from '../src/server/fire.js';
import {
  actionsRunId,
  classifyAutoMergeErrors,
  combineChecks,
  combineRuns,
  createRestGitHub,
  GitHubError,
  WriteRefused,
} from '../src/server/github.js';
import { createPixelLab } from '../src/server/pixellab.js';
import { createScheduler } from '../src/server/scheduler.js';
import { BROKEN_ISSUE, startFakeGitHub, type FakeServer } from './fake-github-server.js';

const NOW = new Date('2026-12-07T15:00:00Z');
const TOKEN = 'github_pat_11TESTTOKENdoNotLeak_0123456789abcdefSECRET';
const HOST = 'localhost:5180';
const PIXELLAB_TOKEN = 'pl_TESTTOKEN_doNotLeak_PIXELLAB_9876543210';
const FIRE_TOKEN = 'sk-ant-oat01-TESTTOKEN_doNotLeak_FIRE_0123456789';
/** A further scheduled task's token (STEERING_FIRE_TOKEN_FABLE): the same rules. */
const FABLE_TOKEN = 'sk-ant-oat01-TESTTOKEN_doNotLeak_FABLE_9876543210';

/** A stand-in for PixelLab and the fire endpoint: answers `status`, echoing the credentials. */
async function echoServer(status: () => number, okBody: string) {
  const seen: { url: string; auth: string | undefined; body: string }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      seen.push({
        url: req.url ?? '',
        auth: req.headers.authorization,
        body: Buffer.concat(chunks).toString(),
      });
      const code = status();
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(
        code === 200
          ? okBody
          : JSON.stringify({ error: `bad token ${req.headers.authorization ?? ''}` }),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen,
    close: () =>
      new Promise<void>((done) =>
        server.close(() => {
          done();
        }),
      ),
  };
}

let fake: FakeServer | null = null;
afterEach(async () => {
  await fake?.close();
  fake = null;
});

async function start() {
  fake = await startFakeGitHub(demoSeed(NOW), TOKEN, () => NOW);
  const github = createRestGitHub({
    repo: 'KingDaveII/islands-of-the-one',
    token: () => Promise.resolve(TOKEN),
    baseUrl: fake.url,
  });
  return { fake, github };
}

describe('the REST client (github.ts) against a fake GitHub', () => {
  it('sends the token as a Bearer header and the API version, and maps the answers', async () => {
    const { fake, github } = await start();
    const commits = await github.listCommits('main', 3);
    expect(commits).toHaveLength(3);
    expect(fake.requests[0]).toMatchObject({
      method: 'GET',
      url: '/repos/KingDaveII/islands-of-the-one/commits?sha=main&per_page=3',
      auth: `Bearer ${TOKEN}`,
    });
    const issues = await github.listIssues({
      state: 'open',
      labels: ['ask:david'],
      creator: 'KingDaveII',
    });
    expect(issues.map((i) => i.number).sort()).toEqual([186, 187, 188]);
    expect(fake.requests.at(-1)?.url).toBe(
      '/repos/KingDaveII/islands-of-the-one/issues?state=open&labels=ask%3Adavid&creator=KingDaveII&per_page=100&page=1',
    );
    expect(issues[0]?.labels).toContain('ask:david');
  });

  it('makes each write as GitHub documents it', async () => {
    const { fake, github } = await start();
    const created = await github.createIssue({ title: 'T', body: 'B', labels: ['steer:remark'] });
    await github.createComment(186, 'Yes.');
    await github.addLabels(176, ['agent:ready']);
    await github.removeLabel(176, 'agent:ready');
    await github.removeLabel(176, 'agent:ready'); // already gone: not an error
    await github.closeIssue(172, 'completed');
    const writes = fake.requests
      .filter((r) => r.method !== 'GET')
      .map((r) => [r.method, r.url, r.body]);
    expect(writes).toEqual([
      [
        'POST',
        '/repos/KingDaveII/islands-of-the-one/issues',
        { title: 'T', body: 'B', labels: ['steer:remark'] },
      ],
      ['POST', '/repos/KingDaveII/islands-of-the-one/issues/186/comments', { body: 'Yes.' }],
      [
        'POST',
        '/repos/KingDaveII/islands-of-the-one/issues/176/labels',
        { labels: ['agent:ready'] },
      ],
      ['DELETE', '/repos/KingDaveII/islands-of-the-one/issues/176/labels/agent%3Aready', undefined],
      ['DELETE', '/repos/KingDaveII/islands-of-the-one/issues/176/labels/agent%3Aready', undefined],
      [
        'PATCH',
        '/repos/KingDaveII/islands-of-the-one/issues/172',
        { state: 'closed', state_reason: 'completed' },
      ],
    ]);
    expect(created.number).toBeGreaterThan(190);
    expect(fake.gh.state.issues.find((i) => i.number === 172)?.state).toBe('closed');
  });

  it('reads files raw from a ref, lists folders, and says null / [] for what is not there', async () => {
    const { fake, github } = await start();
    expect(await github.getFile('steering/config.json', 'main')).toContain('steer-config/v2');
    expect(fake.requests.at(-1)).toMatchObject({
      url: '/repos/KingDaveII/islands-of-the-one/contents/steering/config.json?ref=main',
      accept: 'application/vnd.github.raw+json',
    });
    expect(await github.getFile('nope.md', 'main')).toBeNull();
    expect((await github.listDirectory('docs/reports', 'main')).sort()).toEqual([
      '2026-12-05-0207.md',
      '2026-12-06.md',
      '2026-12-07.md',
      'README.md',
    ]);
    expect(await github.listDirectory('nope', 'main')).toEqual([]);
  });

  it('the tree at a commit and a blob’s bytes (the chat’s library)', async () => {
    const { github } = await start();
    const tree = await github.getTree('main');
    expect(tree.truncated).toBe(false);
    const doc = tree.entries.find((e) => e.path === 'docs/design-book/game-design.md');
    if (doc === undefined) throw new Error('no game-design.md in the tree');
    expect(doc.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(Buffer.from(await github.getBlob(doc.sha)).toString('utf8')).toContain('# Game design');
    expect(doc.size).toBe((await github.getBlob(doc.sha)).length);
    const picture = tree.entries.find((e) => e.path.endsWith('art-09-husk-concept-sheet.png'));
    expect(
      Buffer.from(await github.getBlob(picture?.sha ?? ''))
        .subarray(1, 4)
        .toString('latin1'),
    ).toBe('PNG');
    // Only a blob's own name is asked for: never a path.
    await expect(github.getBlob('../../contents/.env')).rejects.toThrow();
  });

  it('pulls and checks: a missing Checks permission reads as unknown', async () => {
    const { github } = await start();
    const pulls = await github.listPulls('open');
    expect(pulls.map((p) => p.head)).toContain('claude/session-2026-12-06-0207');
    expect(pulls[0]).toMatchObject({ base: 'main', nodeId: 'PR_189', autoMerge: false });
    const runs = await github.listChecks('abc1234def5678abc1234def5678abc1234def56');
    expect(runs?.map((r) => r.state)).toEqual(['success', 'success', 'success']);
    expect(combineRuns(runs)).toBe('success');
    expect(await github.listChecks('0000000000000000000000000000000000000000')).toBeNull();
    expect(await github.getPull(189)).toMatchObject({
      merged: false,
      mergeable: true,
      mergeableState: 'clean',
    });
    expect((await github.listPullFiles(189)).length).toBe(5);
  });

  it('fails with the method, path and status only', async () => {
    const { github } = await start();
    const err = await github.getIssue(BROKEN_ISSUE).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).message).toBe(
      'GitHub answered 500 to GET /repos/KingDaveII/islands-of-the-one/issues/666',
    );
    expect(JSON.stringify(err)).not.toContain(TOKEN);
    expect(String((err as Error).stack)).not.toContain(TOKEN);
  });

  it('the write path, as GitHub documents it: tree, commit, branch, PR, auto-merge by GraphQL', async () => {
    const { fake, github } = await start();
    const app = buildApp({ github, demo: false, now: () => NOW });
    const post = (url: string, payload: unknown) =>
      app.inject({
        method: 'POST',
        url,
        headers: {
          host: HOST,
          origin: 'http://localhost:5180',
          'content-type': 'application/json',
        },
        payload: JSON.stringify(payload),
      });
    const res = await post('/api/steer/set', { edits: [{ kind: 'pause-role', role: 'ops' }] });
    expect(res.json()).toMatchObject({ outcome: 'opened', autoMerge: 'enabled' });
    const writes = fake.requests
      .filter((r) => r.method !== 'GET')
      .map((r) => [r.method, r.url.replace('/repos/KingDaveII/islands-of-the-one', '')]);
    expect(writes).toEqual([
      ['POST', '/git/trees'],
      ['POST', '/git/commits'],
      ['POST', '/git/refs'],
      ['POST', '/pulls'],
      ['POST', '/graphql'],
    ]);
    const tree = fake.requests.find((r) => r.url.endsWith('/git/trees'))?.body as {
      tree: { path: string; mode: string; content: string }[];
    };
    expect(tree.tree.map((t) => [t.path, t.mode])).toEqual([['steering/config.json', '100644']]);
    expect(tree.tree[0]?.content).toContain('"roles_disabled": ["ops"]');
    expect(fake.requests.find((r) => r.url.endsWith('/git/refs'))?.body).toMatchObject({
      ref: 'refs/heads/steer/config-20261207T150000Z',
    });
    const gql = fake.requests.find((r) => r.url === '/graphql')?.body as { query: string };
    expect(gql.query).toContain('enablePullRequestAutoMerge');
    expect(gql.query).toContain('mergeMethod: SQUASH');

    // A second Set moves the same branch (force) and updates the PR; withdraw closes and deletes.
    fake.requests.length = 0;
    await post('/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    expect(
      fake.requests
        .filter((r) => r.method !== 'GET')
        .map((r) => [r.method, r.url.replace('/repos/KingDaveII/islands-of-the-one', '')]),
    ).toEqual([
      ['POST', '/git/trees'],
      ['POST', '/git/commits'],
      ['PATCH', '/git/refs/heads/steer/config-20261207T150000Z'],
      ['PATCH', '/pulls/191'],
    ]);
    expect(
      fake.requests.find((r) => r.method === 'PATCH' && r.url.includes('/git/refs/'))?.body,
    ).toMatchObject({ force: true });
    fake.requests.length = 0;
    expect((await post('/api/steer/withdraw', { pr: 191 })).statusCode).toBe(200);
    expect(
      fake.requests
        .filter((r) => r.method !== 'GET')
        .map((r) => [r.method, r.url.replace('/repos/KingDaveII/islands-of-the-one', ''), r.body]),
    ).toEqual([
      ['PATCH', '/pulls/191', { state: 'closed' }],
      ['DELETE', '/git/refs/heads/steer/config-20261207T150000Z', undefined],
    ]);
    await app.close();
  });

  it('run the check again: rerun-failed-jobs once per failed Actions run of the repo, no other', async () => {
    const { fake, github } = await start();
    const app = buildApp({ github, demo: false, now: () => NOW });
    const post = (url: string, payload: unknown) =>
      app.inject({
        method: 'POST',
        url,
        headers: {
          host: HOST,
          origin: 'http://localhost:5180',
          'content-type': 'application/json',
        },
        payload: JSON.stringify(payload),
      });
    await post('/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    const pull = fake.gh.state.pulls.find((p) => p.head.startsWith('steer/config-'));
    if (pull === undefined) throw new Error('no pending change');
    const pr = pull.number;
    // Nothing failed yet (the checks run): nothing to run again.
    const early = await post('/api/steer/rerun', { pr });
    expect(early.statusCode).toBe(409);
    expect(early.json()).toMatchObject({ message: `No check of #${String(pr)} has failed.` });

    fake.gh.finishChecks(pull.headSha, 'failure');
    const runs = fake.gh.state.checks[pull.headSha] ?? [];
    const failed = runs.find((r) => r.state === 'failure');
    const id = actionsRunId(failed?.url ?? '', 'KingDaveII/islands-of-the-one');
    expect(id).not.toBeNull();
    fake.requests.length = 0;
    expect((await post('/api/steer/rerun', { pr })).statusCode).toBe(200);
    expect(
      fake.requests
        .filter((r) => r.method !== 'GET')
        .map((r) => [r.method, r.url.replace('/repos/KingDaveII/islands-of-the-one', '')]),
    ).toEqual([['POST', `/actions/runs/${String(id)}/rerun-failed-jobs`]]);
    expect((await github.listChecks(pull.headSha))?.map((r) => r.state)).toEqual([
      'pending',
      'success',
      'success',
    ]);

    // A failed check of another app, or a run in another repository: not the app's to start.
    fake.gh.finishChecks(pull.headSha, 'failure');
    const [first] = fake.gh.state.checks[pull.headSha] ?? [];
    if (first === undefined) throw new Error('no checks');
    first.url = 'https://ci.example.com/build/7';
    expect(await github.rerunFailedChecks(pull.headSha)).toBe(0);
    first.url = 'https://github.com/someone/else/actions/runs/7/job/8';
    expect(await github.rerunFailedChecks(pull.headSha)).toBe(0);
    fake.requests.length = 0;
    const none = await post('/api/steer/rerun', { pr });
    expect(none.statusCode).toBe(409);
    expect(fake.requests.filter((r) => r.method !== 'GET')).toEqual([]);
    // Only the app's own changes.
    expect((await post('/api/steer/rerun', { pr: 189 })).statusCode).toBe(409);
    await app.close();
  });

  it('auto-merge refused by the repo setting: classified, the PR left open; merges with a merge commit', async () => {
    const { fake, github } = await start();
    fake.gh.state.allowAutoMerge = false;
    const app = buildApp({ github, demo: false, now: () => NOW });
    const res = await app.inject({
      method: 'POST',
      url: '/api/steer/set',
      headers: { host: HOST, origin: 'http://localhost:5180', 'content-type': 'application/json' },
      payload: JSON.stringify({ edits: [{ kind: 'pin', issue: 175 }] }),
    });
    expect(res.json()).toMatchObject({ outcome: 'opened', autoMerge: 'not_allowed' });
    // GitHub's message quoted the credentials; the answer does not.
    expect(res.body).not.toContain(TOKEN);
    const take = await app.inject({
      method: 'POST',
      url: '/api/sessions/189/take-in',
      headers: { host: HOST, origin: 'http://localhost:5180', 'content-type': 'application/json' },
      payload: JSON.stringify({ sha: 'abc1234def5678abc1234def5678abc1234def56', also: [] }),
    });
    expect(take.statusCode).toBe(200);
    const merge = fake.requests.find((r) => r.url.endsWith('/pulls/189/merge'));
    expect(merge).toMatchObject({
      method: 'PUT',
      body: { merge_method: 'merge', sha: 'abc1234def5678abc1234def5678abc1234def56' },
    });
    expect(fake.requests.at(-1)).toMatchObject({
      method: 'DELETE',
      url: '/repos/KingDaveII/islands-of-the-one/git/refs/heads/claude/session-2026-12-06-0207',
    });
    await app.close();
  });

  it('refuses to write any other file or branch before asking GitHub', async () => {
    const { fake, github } = await start();
    await expect(
      github.commitFile({
        parent: 'abc',
        path: '.github/workflows/ci.yml',
        content: 'x',
        message: 'm',
      }),
    ).rejects.toThrow(WriteRefused);
    await expect(github.setBranch('main', 'abc', 'move')).rejects.toThrow(WriteRefused);
    await expect(github.setBranch('steer/../main', 'abc', 'move')).rejects.toThrow(WriteRefused);
    await expect(github.deleteBranch('main')).rejects.toThrow(WriteRefused);
    await expect(github.deleteBranch('feature/x')).rejects.toThrow(WriteRefused);
    expect(fake.requests).toEqual([]);
  });

  it('classifies GraphQL’s refusals without quoting them', () => {
    expect(
      classifyAutoMergeErrors(['Pull request Auto merge is not allowed for this repository']),
    ).toBe('not_allowed');
    expect(classifyAutoMergeErrors(['Pull request Pull request is in clean status'])).toBe('clean');
    expect(classifyAutoMergeErrors(['Resource not accessible by personal access token'])).toBe(
      'failed',
    );
  });

  it('finds an Actions check’s workflow run in its link, only in this repository', () => {
    const repo = 'KingDaveII/islands-of-the-one';
    const run = 'https://github.com/KingDaveII/islands-of-the-one/actions/runs/48121367363';
    expect(actionsRunId(`${run}/job/147672552647`, repo)).toBe(48121367363);
    expect(actionsRunId(run, repo)).toBe(48121367363);
    expect(actionsRunId(`${run.toLowerCase()}?pr=193`, repo)).toBe(48121367363);
    expect(actionsRunId('https://github.com/someone/else/actions/runs/1/job/2', repo)).toBeNull();
    expect(actionsRunId(`https://github.com/${repo}/pull/193/checks`, repo)).toBeNull();
    expect(actionsRunId(`https://github.com/${repo}/actions/runs/x/job/2`, repo)).toBeNull();
    expect(actionsRunId(`https://github.com/${repo}-fork/actions/runs/1`, repo)).toBeNull();
    expect(actionsRunId('', repo)).toBeNull();
  });

  it('combines check runs: any failure fails, anything running is pending', () => {
    expect(combineChecks([])).toBe('unknown');
    expect(
      combineChecks([
        { status: 'completed', conclusion: 'success' },
        { status: 'completed', conclusion: 'skipped' },
      ]),
    ).toBe('success');
    expect(
      combineChecks([
        { status: 'completed', conclusion: 'success' },
        { status: 'in_progress', conclusion: null },
      ]),
    ).toBe('pending');
    expect(
      combineChecks([
        { status: 'in_progress', conclusion: null },
        { status: 'completed', conclusion: 'failure' },
      ]),
    ).toBe('failure');
  });
});

describe('the token never leaves the server', () => {
  it('is in no API response, header or log line, even when GitHub echoes it in errors', async () => {
    const { fake, github } = await start();
    const logs: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _enc, done) {
        logs.push(chunk.toString('utf8'));
        done();
      },
    });
    // PixelLab and the fire endpoint: both fail, echoing the credentials they were sent.
    const pixellab = await echoServer(() => 401, '{}');
    const fireServer = await echoServer(() => 403, '{}');
    const app = buildApp({
      github,
      demo: false,
      now: () => NOW,
      logger: { level: 'trace', stream },
      pixellab: createPixelLab({ token: PIXELLAB_TOKEN, url: `${pixellab.url}/v2/balance` }),
      fire: createFire({ url: `${fireServer.url}/fire`, token: FIRE_TOKEN }),
    });
    const seen: string[] = [];
    const call = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
      const res = await app.inject({
        method,
        url,
        headers: {
          host: HOST,
          origin: 'http://localhost:5180',
          ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
        },
        ...(method === 'POST' ? { payload: JSON.stringify(payload ?? {}) } : {}),
      });
      seen.push(`${res.statusCode} ${JSON.stringify(res.headers)} ${res.body}`);
      return res;
    };
    for (const url of [
      '/api/meta',
      '/api/builds',
      '/api/remarks',
      '/api/tickets',
      '/api/board',
      '/api/issues/172',
      '/api/issues/186',
      '/api/calendar',
      '/api/calendar?week=2026-11-30',
      '/api/work',
      '/api/next',
      `/api/issues/${BROKEN_ISSUE}`,
      '/api/issues/9999',
      '/',
      '/nope',
    ]) {
      await call('GET', url);
    }
    await call('POST', '/api/remarks', { text: 'Hello', build: 'e4f1a9c' });
    await call('POST', '/api/tickets/186/answer', { text: 'Yes.' });
    await call('POST', '/api/tickets/187/done', { note: 'ok' });
    await call('POST', '/api/tickets/188/drop');
    await call('POST', '/api/issues/176/approve');
    await call('POST', '/api/issues/176/take-back');
    await call('POST', '/api/issues/172/not-fixed', { note: 'still broken' });
    await call('POST', '/api/issues/175/verified');
    await call('POST', `/api/tickets/${BROKEN_ISSUE}/answer`, { text: 'x' });
    await call('POST', '/api/steer/preview', { edits: [{ kind: 'pin', issue: 175 }] });
    await call('POST', '/api/steer/set', { edits: [{ kind: 'pin', issue: 175 }] });
    await call('GET', '/api/calendar');
    await call('POST', '/api/steer/run-now', { preset: 'light' });
    await call('POST', '/api/steer/withdraw', { pr: 191 });
    await call('POST', '/api/sessions/189/turn-away', { note: 'not now', also: [190] });
    await call('POST', '/api/refresh');
    // The scheduler, a minute into Tuesday's 02:07 session: it claims, and the trigger refuses.
    const scheduler = createScheduler({
      github,
      fires: new Map([
        ['default', createFire({ url: `${fireServer.url}/fire`, token: FIRE_TOKEN })],
      ]),
      now: () => new Date('2026-12-08T01:08:00Z'),
      log: (line) => logs.push(line),
    });
    await scheduler.tick();
    // A further task's trigger (one per producer model) is refused the same way.
    const other = createScheduler({
      github,
      fires: new Map([
        ['default', createFire({ url: `${fireServer.url}/fire`, token: FABLE_TOKEN })],
      ]),
      now: () => new Date('2026-12-08T01:08:30Z'),
      log: (line) => logs.push(line),
    });
    await other.tick();
    expect(fireServer.seen.at(-1)?.auth).toBe(`Bearer ${FABLE_TOKEN}`);
    // The failing calls happened and were logged, and the token did reach GitHub.
    expect(seen.some((s) => s.startsWith('502'))).toBe(true);
    expect(logs.join('')).toContain('GitHub call failed');
    expect(fake.requests.every((r) => r.auth === `Bearer ${TOKEN}`)).toBe(true);
    // The other two secrets reached their hosts, and nowhere else.
    expect(pixellab.seen[0]?.auth).toBe(`Bearer ${PIXELLAB_TOKEN}`);
    expect(fireServer.seen[0]?.auth).toBe(`Bearer ${FIRE_TOKEN}`);
    expect(logs).toContain(
      'session 2026-12-08-0207: the start failed (the trigger answered 403); claim released, trying again in a minute',
    );
    for (const s of [...seen, ...logs]) {
      expect(s).not.toContain(TOKEN);
      expect(s).not.toContain(PIXELLAB_TOKEN);
      expect(s).not.toContain(FIRE_TOKEN);
      expect(s).not.toContain(FABLE_TOKEN);
    }
    expect(JSON.stringify(github)).not.toContain(TOKEN);
    await app.close();
    await pixellab.close();
    await fireServer.close();
  });

  it('is read from the environment once, trimmed; without it the server runs the demo', () => {
    expect(loadConfig({ STEERING_GITHUB_TOKEN: `  ${TOKEN}\n` }).token).toBe(TOKEN);
    expect(loadConfig({})).toEqual({
      mode: 'local',
      unconfiguredReason: null,
      token: null,
      passwordHash: null,
      repo: 'KingDaveII/islands-of-the-one',
      host: '127.0.0.1',
      port: 5180,
      basePath: '/',
      allowedHosts: [],
      trustProxy: false,
      version: 'dev',
      pixellabToken: null,
      fire: null,
      fires: {},
      chat: null,
      warnings: [],
    });
    expect(
      loadConfig({
        STEERING_REPO: 'a/b',
        STEERING_PORT: '6000',
        STEERING_ALLOWED_HOSTS: 'Steering.WG, x',
      }),
    ).toMatchObject({ repo: 'a/b', port: 6000, allowedHosts: ['steering.wg', 'x'] });
    // PixelLab and the trigger: read once, trimmed; the fire key needs both variables.
    const both = loadConfig({
      STEERING_PIXELLAB_TOKEN: ` ${PIXELLAB_TOKEN} `,
      STEERING_FIRE_URL: 'https://api.anthropic.com/v1/claude_code/routines/trig_01X/fire',
      STEERING_FIRE_TOKEN: FIRE_TOKEN,
    });
    expect(both).toMatchObject({
      pixellabToken: PIXELLAB_TOKEN,
      fire: {
        url: 'https://api.anthropic.com/v1/claude_code/routines/trig_01X/fire',
        token: FIRE_TOKEN,
      },
      warnings: [],
    });
    // One further task per producer model, named by the variable's suffix.
    const DEFAULT_TASK = {
      STEERING_FIRE_URL: 'https://api.anthropic.com/v1/claude_code/routines/trig_01X/fire',
      STEERING_FIRE_TOKEN: FIRE_TOKEN,
    };
    const FABLE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_02F/fire';
    const two = loadConfig({
      ...DEFAULT_TASK,
      STEERING_FIRE_URL_FABLE: ` ${FABLE_URL} `,
      STEERING_FIRE_TOKEN_FABLE: ` ${FABLE_TOKEN}\n`,
      // Compose passes the ones not set as empty: they are not tasks.
      STEERING_FIRE_URL_SONNET: '',
      STEERING_FIRE_TOKEN_SONNET: '',
    });
    expect(two.fires).toEqual({ fable: { url: FABLE_URL, token: FABLE_TOKEN } });
    expect(two.warnings).toEqual([]);
    for (const [env, said] of [
      [
        { ...DEFAULT_TASK, STEERING_FIRE_TOKEN_FABLE: FABLE_TOKEN },
        /needs both STEERING_FIRE_URL_FABLE/,
      ],
      [
        {
          ...DEFAULT_TASK,
          STEERING_FIRE_URL_FABLE: 'http://evil.example/fire',
          STEERING_FIRE_TOKEN_FABLE: FABLE_TOKEN,
        },
        /STEERING_FIRE_URL_FABLE is not an https URL/,
      ],
      [
        { STEERING_FIRE_URL_FABLE: FABLE_URL, STEERING_FIRE_TOKEN_FABLE: FABLE_TOKEN },
        /the fable task is set without the default one/,
      ],
      [
        {
          ...DEFAULT_TASK,
          STEERING_FIRE_URL_DEFAULT: FABLE_URL,
          STEERING_FIRE_TOKEN_DEFAULT: FABLE_TOKEN,
        },
        /without _DEFAULT/,
      ],
    ] as const) {
      const bad = loadConfig(env);
      expect(bad.fires).toEqual({});
      expect(bad.warnings).toHaveLength(1);
      expect(bad.warnings[0]).toMatch(said);
      expect(JSON.stringify(bad.warnings)).not.toContain(FABLE_TOKEN);
      expect(JSON.stringify(bad.warnings)).not.toContain('trig_02F');
    }
    expect(
      loadConfig({
        STEERING_HOST: '0.0.0.0',
        ...DEFAULT_TASK,
        STEERING_FIRE_URL_FABLE: FABLE_URL,
        STEERING_FIRE_TOKEN_FABLE: FABLE_TOKEN,
      }),
    ).toMatchObject({ mode: 'unconfigured', fire: null, fires: {} });
    const half = loadConfig({ STEERING_FIRE_TOKEN: FIRE_TOKEN });
    expect(half.fire).toBeNull();
    expect(half.warnings).toEqual([
      'starting sessions needs both STEERING_FIRE_URL and STEERING_FIRE_TOKEN: the app starts none',
    ]);
    const plain = loadConfig({
      STEERING_FIRE_URL: 'http://evil.example/fire',
      STEERING_FIRE_TOKEN: FIRE_TOKEN,
    });
    expect(plain.fire).toBeNull();
    expect(JSON.stringify(plain.warnings)).not.toContain(FIRE_TOKEN);
    // Not used when the app does not start.
    expect(
      loadConfig({
        STEERING_HOST: '0.0.0.0',
        STEERING_PIXELLAB_TOKEN: PIXELLAB_TOKEN,
        STEERING_FIRE_URL: 'https://x.example/fire',
        STEERING_FIRE_TOKEN: FIRE_TOKEN,
      }),
    ).toMatchObject({ mode: 'unconfigured', pixellabToken: null, fire: null });
    expect(() => loadConfig({ STEERING_REPO: 'nope' })).toThrow(/STEERING_REPO/);
    expect(() => loadConfig({ STEERING_PORT: '99999' })).toThrow(/STEERING_PORT/);
  });
});
