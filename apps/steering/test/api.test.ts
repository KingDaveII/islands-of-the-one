import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type {
  BoardResponse,
  IssueDetail,
  MetaResponse,
  WorkResponse,
  RemarksResponse,
  TicketsResponse,
} from '../src/shared/types.js';
import { buildApp } from '../src/server/app.js';
import { parseRemark, PRODUCER_SIGNATURE } from '../src/server/bodies.js';
import { createMemoryGitHub, demoSeed, type MemoryGitHub } from '../src/server/fixtures.js';
import { ranOn } from '../src/server/views.js';

const NOW = new Date('2026-12-07T15:00:00Z');
const HOST = 'localhost:5180';
const ORIGIN = 'http://localhost:5180';

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

function setup(): { app: FastifyInstance; gh: MemoryGitHub } {
  const gh = createMemoryGitHub(demoSeed(NOW), () => NOW);
  app = buildApp({ github: gh, demo: true, now: () => NOW });
  return { app, gh };
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a typed view of the JSON
async function get<T>(a: FastifyInstance, path: string): Promise<{ status: number; body: T }> {
  const res = await a.inject({ method: 'GET', url: path, headers: { host: HOST } });
  return { status: res.statusCode, body: res.json<T>() };
}

async function post(
  a: FastifyInstance,
  path: string,
  payload: unknown = {},
  headers: Record<string, string> = {},
) {
  const res = await a.inject({
    method: 'POST',
    url: path,
    headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json', ...headers },
    payload: JSON.stringify(payload),
  });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
}

const issue = (gh: MemoryGitHub, n: number) => {
  const i = gh.state.issues.find((x) => x.number === n);
  if (i === undefined) throw new Error(`no #${n}`);
  return i;
};

describe('the read routes (demo mode)', () => {
  it('meta says demo mode and the repo', async () => {
    const { app } = setup();
    const { status, body } = await get<MetaResponse>(app, '/api/meta');
    expect(status).toBe(200);
    expect(body).toMatchObject({
      demo: true,
      repo: 'KingDaveII/islands-of-the-one',
      trustedAuthor: 'KingDaveII',
    });
  });

  it('builds: the commits on main, newest first, short hash and first line', async () => {
    const { app } = setup();
    const { body } = await get<{ builds: { short: string; title: string }[] }>(app, '/api/builds');
    expect(body.builds[0]).toMatchObject({
      short: 'e4f1a9c',
      title: 'Merge pull request #173: Nightly 2026-12-07',
    });
  });

  it('remarks: newest first, state from the labels, the producer’s acknowledgement rendered', async () => {
    const { app } = setup();
    const { body } = await get<RemarksResponse>(app, '/api/remarks');
    expect(body.remarks.map((r) => r.number)).toEqual([184, 181]);
    const [fresh, read] = body.remarks;
    expect(fresh).toMatchObject({
      read: false,
      planned: false,
      build: '5bdcd88',
      areas: ['design'],
    });
    expect(read).toMatchObject({
      read: true,
      planned: true,
      absorbed: true,
      where: 'holding, the field',
    });
    expect(read?.acks).toHaveLength(1);
    expect(read?.acks[0]?.html).toContain('<a href="#/board/170">#170</a>');
  });

  it('tickets: unanswered first, oldest first; parsed; the badge counts the unanswered', async () => {
    const { app } = setup();
    const { body } = await get<TicketsResponse>(app, '/api/tickets');
    expect(body.tickets.map((t) => [t.number, t.answered])).toEqual([
      [186, false],
      [187, false],
      [188, true],
    ]);
    expect(body.unanswered).toBe(2);
    const [banner, key, waymark] = body.tickets;
    expect(banner?.needs).toBe('answer');
    expect(banner?.blocks).toEqual([
      { number: 166, title: 'Room banner timing' },
      { number: 170, title: 'Basket jumps on pick-up' },
    ]);
    expect(key?.needs).toBe('action');
    expect(waymark?.answers[0]?.html).toContain('the Low Shoal');
  });

  it('board: tasks only (no remarks, tickets or others’ issues), closed only from the last 14 days', async () => {
    const { app } = setup();
    const { body } = await get<BoardResponse>(app, '/api/board');
    expect(body.pins).toEqual([170]);
    expect(body.pendingPins).toBeNull();
    const byNumber = Object.fromEntries(body.cards.map((c) => [c.number, c.column]));
    expect(byNumber).toEqual({
      160: 'closed',
      166: 'needs-you',
      170: 'tonight',
      171: 'needs-you',
      172: 'to-verify',
      175: 'ready',
      176: 'backlog',
      177: 'backlog',
    });
  });

  it('an issue: body and trusted comments rendered, others only counted; untrusted issues not served', async () => {
    const { app } = setup();
    const { body } = await get<IssueDetail>(app, '/api/issues/172');
    expect(body.bodyHtml).toContain('&lt;script&gt;');
    expect(body.bodyHtml).not.toContain('<script');
    expect(body.comments.map((c) => c.by)).toEqual(['producer']);
    expect(body.hiddenComments).toBe(1);
    expect((await get(app, '/api/issues/190')).status).toBe(404);
    expect((await get(app, '/api/issues/9999')).status).toBe(404);
    expect((await get(app, '/api/issues/abc')).status).toBe(400);
  });

  it('work: the open session PRs with their checks, the reports; the old route is gone', async () => {
    const { app } = setup();
    const { body } = await get<WorkResponse>(app, '/api/work');
    expect(body.prs.map((p) => p.number)).toEqual([190, 189]);
    expect(body.prs[1]).toMatchObject({
      number: 189,
      url: 'https://github.com/KingDaveII/islands-of-the-one/pull/189',
      diffUrl: 'https://github.com/KingDaveII/islands-of-the-one/pull/189/files',
      draft: false,
      checks: 'success',
      mergeable: true,
      blocked: null,
    });
    expect(body.prs[1]?.checkRuns?.map((c) => c.name)).toEqual([
      'check + build',
      'e2e-smoke',
      'guard',
    ]);
    // The models a session ran on, from its report's "Models:" line; none named: as usual.
    expect(body.prs[1]?.report?.models).toEqual([
      { who: 'producer', model: 'fable', issue: null },
      { who: 'lore-writer', model: 'fable', issue: null },
      { who: 'lore-writer', model: 'opus', issue: 175 },
    ]);
    expect(body.prs[0]?.report?.models).toEqual([]);
    expect(body.reports[0]?.models).toEqual([]);
    // A report that is only linked was not read.
    for (const r of body.reports) expect(r.models === null).toBe(r.html === null);
    expect(body.reports[0]?.name).toBe('2026-12-07.md');
    expect(body.reports[0]?.html).toContain(
      'href="https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/reports/media/2026-12-07/holding.png"',
    );
    expect((await get(app, '/api/nights')).status).toBe(404);
    expect((await get(app, '/api/health')).body).toEqual({
      ok: true,
      mode: 'demo',
      version: 'dev',
      scheduler: 'off',
    });
  });
});

describe('the models a report names', () => {
  it('reads the "Models:" line: who, the model, the task it was for', () => {
    expect(ranOn('# Session x\n\n## Summary\n\nDone.\n\nModels: producer fable.\n')).toEqual([
      { who: 'producer', model: 'fable', issue: null },
    ]);
    // As a list item, bold, with code spans, "on", and a full model id.
    expect(
      ranOn('- **Models:** `producer` on `fable`, reviewer claude-opus-5-5; ops haiku (#12)\n'),
    ).toEqual([
      { who: 'producer', model: 'fable', issue: null },
      { who: 'reviewer', model: 'claude-opus-5-5', issue: null },
      { who: 'ops', model: 'haiku', issue: 12 },
    ]);
    // No line, or one that names nothing: none. Only the first line counts.
    expect(ranOn('# Session x\n\nThe models of the boats are new.\n')).toEqual([]);
    expect(ranOn('Models: as their files say.\n')).toEqual([]);
    expect(ranOn('Models: ops fable.\nModels: ops opus.\n')).toEqual([
      { who: 'ops', model: 'fable', issue: null },
    ]);
    // Nothing but names comes through: no markup, no link.
    expect(ranOn('Models: <b>x</b> y, [a](http://x) b, ops fable.\n')).toEqual([
      { who: 'ops', model: 'fable', issue: null },
    ]);
  });
});

describe('sending a remark', () => {
  it('creates the issue with the README’s body, the two labels and a short title', async () => {
    const { app, gh } = setup();
    const { status, body } = await post(app, '/api/remarks', {
      text: 'The sea is too loud.\n\nAbout the art, the gulls flicker.',
      build: 'E4F1A9C',
      areas: ['art', 'dev'],
      where: 'the ship',
    });
    expect(status).toBe(201);
    const created = issue(gh, body.number as number);
    expect(created.labels).toEqual(['steer:remark', 'triage:new']);
    expect(created.title).toBe('Remark: The sea is too loud. About the art,…');
    expect(parseRemark(created.body)).toEqual({
      build: 'e4f1a9c',
      remark: 'The sea is too loud.\n\nAbout the art, the gulls flicker.',
      areas: ['dev', 'art'],
      kind: 'auto',
      howBad: 'auto',
      scope: 'auto',
      where: 'the ship',
    });
    // It shows up in the list, not read yet.
    const list = await get<RemarksResponse>(app, '/api/remarks');
    expect(list.body.remarks[0]).toMatchObject({ number: body.number, read: false });
  });

  it('takes the options when set', async () => {
    const { app, gh } = setup();
    const { body } = await post(app, '/api/remarks', {
      text: 'x',
      build: 'abcdef1',
      kind: 'bug',
      howBad: 'p1',
      scope: 'standing',
    });
    expect(parseRemark(issue(gh, body.number as number).body)).toMatchObject({
      kind: 'bug',
      howBad: 'p1',
      scope: 'standing',
    });
  });

  it('refuses bad input, and the producer’s signature line', async () => {
    const { app, gh } = setup();
    const before = gh.state.issues.length;
    for (const bad of [
      { text: '', build: 'abcdef1' },
      { text: 'x' },
      { text: 'x', build: 'main' },
      { text: 'x', build: 'abcdef1', areas: ['music'] },
      { text: 'x', build: 'abcdef1', kind: 'rant' },
      { text: 7, build: 'abcdef1' },
      { text: 'x'.repeat(20_001), build: 'abcdef1' },
      { text: `ok\n\n${PRODUCER_SIGNATURE} (Claude Code)_`, build: 'abcdef1' },
    ]) {
      expect((await post(app, '/api/remarks', bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(
        400,
      );
    }
    expect((await post(app, '/api/remarks', [1, 2])).status).toBe(400);
    expect(gh.state.issues.length).toBe(before);
  });
});

describe('the tickets', () => {
  it('answer posts David’s text as a comment, and the ticket moves to answered', async () => {
    const { app, gh } = setup();
    expect(
      (await post(app, '/api/tickets/186/answer', { text: 'Yes, until the first hit.' })).status,
    ).toBe(200);
    expect(gh.state.comments[186]?.at(-1)?.body).toBe('Yes, until the first hit.');
    const { body } = await get<TicketsResponse>(app, '/api/tickets');
    expect(body.unanswered).toBe(1);
    expect(body.tickets.find((t) => t.number === 186)?.answered).toBe(true);
  });

  it('an answer may never carry the producer’s signature (it would be read as the producer’s)', async () => {
    const { app, gh } = setup();
    const res = await post(app, '/api/tickets/186/answer', {
      text: `Yes.\n---\n${PRODUCER_SIGNATURE}_`,
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('signature');
    expect(gh.state.comments[186]).toBeUndefined();
  });

  it('done posts "done", with the note when there is one', async () => {
    const { app, gh } = setup();
    await post(app, '/api/tickets/187/done', {});
    expect(gh.state.comments[187]?.at(-1)?.body).toBe('done');
    await post(app, '/api/tickets/187/done', { note: 'Added it at 9:00.' });
    expect(gh.state.comments[187]?.at(-1)?.body).toBe('done\n\nAdded it at 9:00.');
  });

  it('drop closes the ticket without a comment', async () => {
    const { app, gh } = setup();
    expect((await post(app, '/api/tickets/188/drop')).status).toBe(200);
    expect(issue(gh, 188).state).toBe('closed');
    expect(gh.state.comments[188]).toHaveLength(1);
  });

  it('works only on open tickets by the trusted account', async () => {
    const { app } = setup();
    expect((await post(app, '/api/tickets/172/answer', { text: 'x' })).status).toBe(409); // a task
    expect((await post(app, '/api/tickets/190/answer', { text: 'x' })).status).toBe(404); // not trusted
    expect((await post(app, '/api/tickets/9999/answer', { text: 'x' })).status).toBe(404);
    await post(app, '/api/tickets/188/drop');
    expect((await post(app, '/api/tickets/188/answer', { text: 'x' })).status).toBe(409); // closed
  });
});

describe('the board’s actions', () => {
  it('approve adds agent:ready; take back removes it', async () => {
    const { app, gh } = setup();
    expect((await post(app, '/api/issues/176/approve')).status).toBe(200);
    expect(issue(gh, 176).labels).toContain('agent:ready');
    expect((await post(app, '/api/issues/176/approve')).status).toBe(409);
    expect((await post(app, '/api/issues/176/take-back')).status).toBe(200);
    expect(issue(gh, 176).labels).not.toContain('agent:ready');
    expect((await post(app, '/api/issues/176/take-back')).status).toBe(409);
  });

  it('verified closes a To verify card', async () => {
    const { app, gh } = setup();
    expect((await post(app, '/api/issues/172/verified')).status).toBe(200);
    expect(issue(gh, 172).state).toBe('closed');
  });

  it('not fixed removes done, adds agent:ready and posts the line (with the build)', async () => {
    const { app, gh } = setup();
    const res = await post(app, '/api/issues/172/not-fixed', {
      note: 'Still overlaps\non the left.',
      build: 'e4f1a9c',
    });
    expect(res.status).toBe(200);
    expect(issue(gh, 172).labels).toEqual(['role:dev', 'size:m', 'agent:ready']);
    expect(gh.state.comments[172]?.at(-1)?.body).toBe(
      'Not fixed in build e4f1a9c: Still overlaps on the left.',
    );
  });

  it('not fixed needs its line; verified and not fixed need a To verify card', async () => {
    const { app } = setup();
    expect((await post(app, '/api/issues/172/not-fixed', {})).status).toBe(400);
    expect((await post(app, '/api/issues/176/verified')).status).toBe(409);
    expect((await post(app, '/api/issues/176/not-fixed', { note: 'x' })).status).toBe(409);
  });

  it('a task’s model: one model label, set, changed and cleared', async () => {
    const { app, gh } = setup();
    const detail = async () => (await get<IssueDetail>(app, '/api/issues/176')).body;
    expect(await detail()).toMatchObject({
      model: null,
      modelChoices: ['opus', 'sonnet', 'fable'],
    });
    expect((await post(app, '/api/issues/176/model', { model: 'fable' })).status).toBe(200);
    expect(issue(gh, 176).labels).toContain('model:fable');
    expect((await detail()).model).toBe('fable');
    // Another model replaces it: never two model labels.
    expect((await post(app, '/api/issues/176/model', { model: 'opus' })).status).toBe(200);
    expect(issue(gh, 176).labels.filter((l) => l.startsWith('model:'))).toEqual(['model:opus']);
    // Setting it again changes nothing; `default` (or no model) clears it, with any stray one.
    expect((await post(app, '/api/issues/176/model', { model: 'opus' })).status).toBe(200);
    issue(gh, 176).labels.push('model:haiku');
    expect((await detail()).model).toBeNull();
    expect((await post(app, '/api/issues/176/model', { model: 'default' })).status).toBe(200);
    expect(issue(gh, 176).labels.filter((l) => l.startsWith('model:'))).toEqual([]);
    expect((await post(app, '/api/issues/176/model')).status).toBe(200);
    expect((await detail()).model).toBeNull();
    // The other labels are untouched.
    expect(issue(gh, 176).labels).toEqual(['role:ops', 'size:m']);
  });

  it('a task’s model: only a name with a label that the config allows, only on an open task', async () => {
    const { app, gh } = setup();
    for (const model of ['haiku', 'gpt', 'model:fable', '', 7]) {
      expect((await post(app, '/api/issues/176/model', { model })).status, String(model)).toBe(400);
    }
    expect((await post(app, '/api/issues/181/model', { model: 'fable' })).status).toBe(409);
    expect((await post(app, '/api/issues/186/model', { model: 'fable' })).status).toBe(409);
    expect((await post(app, '/api/issues/160/model', { model: 'fable' })).status).toBe(409);
    expect((await post(app, '/api/issues/190/model', { model: 'fable' })).status).toBe(404);
    expect(gh.state.issues.flatMap((i) => i.labels).filter((l) => l.startsWith('model:'))).toEqual(
      [],
    );
    // A config that allows fewer names offers fewer.
    const cfg = JSON.parse(gh.state.files['steering/config.json'] ?? '') as {
      models: { allowed: string[] };
    };
    cfg.models.allowed = ['default', 'fable'];
    gh.state.files['steering/config.json'] = JSON.stringify(cfg);
    await post(app, '/api/refresh');
    expect((await get<IssueDetail>(app, '/api/issues/176')).body.modelChoices).toEqual(['fable']);
    expect((await post(app, '/api/issues/176/model', { model: 'opus' })).status).toBe(400);
    expect((await post(app, '/api/issues/176/model', { model: 'fable' })).status).toBe(200);
    // A remark or a ticket has no model.
    expect((await get<IssueDetail>(app, '/api/issues/186')).body).toMatchObject({
      model: null,
      modelChoices: [],
    });
  });

  it('acts only on tasks: not on remarks, tickets, closed or others’ issues', async () => {
    const { app } = setup();
    expect((await post(app, '/api/issues/181/approve')).status).toBe(409);
    expect((await post(app, '/api/issues/186/approve')).status).toBe(409);
    expect((await post(app, '/api/issues/160/approve')).status).toBe(409);
    expect((await post(app, '/api/issues/190/approve')).status).toBe(404);
  });
});

describe('the guards on every write', () => {
  it('refuses a missing or foreign Origin', async () => {
    const { app, gh } = setup();
    const noOrigin = await app.inject({
      method: 'POST',
      url: '/api/issues/176/approve',
      headers: { host: HOST, 'content-type': 'application/json' },
      payload: '{}',
    });
    expect(noOrigin.statusCode).toBe(403);
    expect(
      (await post(app, '/api/issues/176/approve', {}, { origin: 'https://evil.example' })).status,
    ).toBe(403);
    expect(issue(gh, 176).labels).not.toContain('agent:ready');
  });

  it('refuses a body that is not JSON', async () => {
    const { app } = setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/issues/176/approve',
      headers: { host: HOST, origin: ORIGIN, 'content-type': 'text/plain' },
      payload: 'hi',
    });
    expect(res.statusCode).toBe(415);
    const broken = await post(app, '/api/remarks', undefined);
    expect(broken.status).toBe(400);
  });

  it('answers only to localhost (a DNS-rebinding page gets nothing), plus the allowed hosts', async () => {
    const { app } = setup();
    for (const host of ['evil.example:5180', 'localhost.evil.example', '127.0.0.1.nip.io:5180']) {
      const res = await app.inject({ method: 'GET', url: '/api/meta', headers: { host } });
      expect(res.statusCode, host).toBe(421);
    }
    for (const host of ['127.0.0.1:5180', '[::1]:5180', 'LOCALHOST:5180']) {
      const res = await app.inject({ method: 'GET', url: '/api/meta', headers: { host } });
      expect(res.statusCode, host).toBe(200);
    }
    const gh = createMemoryGitHub(demoSeed(NOW));
    const other = buildApp({ github: gh, demo: true, allowedHosts: ['steering.wg'] });
    expect(
      (await other.inject({ url: '/api/meta', headers: { host: 'steering.wg' } })).statusCode,
    ).toBe(200);
    await other.close();
  });

  it('sends the security headers and no-store on the API', async () => {
    const { app } = setup();
    const res = await app.inject({ url: '/api/meta', headers: { host: HOST } });
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('the cache', () => {
  it('serves reads from memory for a while, and a write or a refresh clears it', async () => {
    const { app, gh } = setup();
    const first = await get<BoardResponse>(app, '/api/board');
    issue(gh, 177).labels.push('agent:ready'); // changed on "GitHub" behind the app's back
    const cached = await get<BoardResponse>(app, '/api/board');
    expect(cached.body).toEqual(first.body);
    expect((await post(app, '/api/refresh')).status).toBe(200);
    const fresh = await get<BoardResponse>(app, '/api/board');
    expect(fresh.body.cards.find((c) => c.number === 177)?.column).toBe('ready');
  });
});
