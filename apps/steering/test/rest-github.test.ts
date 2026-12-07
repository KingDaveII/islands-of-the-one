import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { loadConfig } from '../src/server/config.js';
import { demoSeed } from '../src/server/fixtures.js';
import { combineChecks, createRestGitHub, GitHubError } from '../src/server/github.js';
import { BROKEN_ISSUE, startFakeGitHub, type FakeServer } from './fake-github-server.js';

const NOW = new Date('2026-12-07T15:00:00Z');
const TOKEN = 'github_pat_11TESTTOKENdoNotLeak_0123456789abcdefSECRET';
const HOST = 'localhost:5180';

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
    expect(await github.getFile('steering/config.json', 'main')).toContain('steer-config/v1');
    expect(fake.requests.at(-1)).toMatchObject({
      url: '/repos/KingDaveII/islands-of-the-one/contents/steering/config.json?ref=main',
      accept: 'application/vnd.github.raw+json',
    });
    expect(await github.getFile('nope.md', 'main')).toBeNull();
    expect((await github.listDirectory('docs/reports', 'main')).sort()).toEqual([
      '2026-12-06.md',
      '2026-12-07.md',
      'README.md',
    ]);
    expect(await github.listDirectory('nope', 'main')).toEqual([]);
  });

  it('pulls and checks: a missing Checks permission reads as unknown', async () => {
    const { github } = await start();
    const pulls = await github.listOpenPulls();
    expect(pulls.map((p) => p.head)).toContain('claude/nightly-2026-12-07');
    expect(await github.checksState('abc1234def5678abc1234def5678abc1234def56')).toBe('success');
    expect(await github.checksState('0000000000000000000000000000000000000000')).toBe('unknown');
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
    const app = buildApp({
      github,
      demo: false,
      now: () => NOW,
      logger: { level: 'trace', stream },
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
      '/api/nights',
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
    await call('POST', '/api/refresh');
    // The failing calls happened and were logged, and the token did reach GitHub.
    expect(seen.some((s) => s.startsWith('502'))).toBe(true);
    expect(logs.join('')).toContain('GitHub call failed');
    expect(fake.requests.every((r) => r.auth === `Bearer ${TOKEN}`)).toBe(true);
    for (const s of [...seen, ...logs]) expect(s).not.toContain(TOKEN);
    expect(JSON.stringify(github)).not.toContain(TOKEN);
    await app.close();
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
    });
    expect(
      loadConfig({
        STEERING_REPO: 'a/b',
        STEERING_PORT: '6000',
        STEERING_ALLOWED_HOSTS: 'Steering.WG, x',
      }),
    ).toMatchObject({ repo: 'a/b', port: 6000, allowedHosts: ['steering.wg', 'x'] });
    expect(() => loadConfig({ STEERING_REPO: 'nope' })).toThrow(/STEERING_REPO/);
    expect(() => loadConfig({ STEERING_PORT: '99999' })).toThrow(/STEERING_PORT/);
  });
});
