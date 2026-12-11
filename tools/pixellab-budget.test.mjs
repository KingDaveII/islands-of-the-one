import { execFileSync, spawn } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FREE_TOOLS } from '../.claude/hooks/pixellab-budget.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const HOOK = join(ROOT, '.claude/hooks/pixellab-budget.sh');
const TOKEN = 'test-token-not-real';

// ---------------------------------------------------------------------------------------------
// A small fake of PixelLab's balance endpoint.

const fake = { generations: 1000, status: 200, body: null, hang: false, calls: 0 };
let server;
let url;

beforeAll(async () => {
  server = createServer((req, res) => {
    fake.calls++;
    if (fake.hang) return; // never answers
    if (req.url !== '/v2/balance' || req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(401).end('{"detail":"unauthorized"}');
      return;
    }
    res.writeHead(fake.status, { 'content-type': 'application/json' });
    res.end(
      fake.body ??
        JSON.stringify({
          credits: { type: 'usd', usd: 50.0 },
          subscription: {
            type: 'generations',
            status: 'active',
            generations: fake.generations,
            total: 2000,
          },
        }),
    );
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/v2/balance`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

// ---------------------------------------------------------------------------------------------
// A project whose origin/main holds a config and the resolver.

const dirs = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function sh(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** A calendar with one session a day, started a minute ago (so it is "now" for the hook). */
function configText({ cap = 5, floor = 100, at = minutesAgo(1) } = {}) {
  const preset = { max_tasks: 2, wall_minutes: 60, pixellab_cap: cap, roles: ['art-director'] };
  const hhmm = at.toISOString().slice(11, 16);
  return JSON.stringify({
    schema: 'steer-config/v2',
    timezone: 'UTC',
    presets: { normal: preset },
    sessions: {
      repeating: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({
        id: `${day}-daily`,
        day,
        at: hhmm,
        preset: 'normal',
      })),
    },
    roles_disabled: [],
    pins: [],
    pixellab: { floor, billing_anchor_day: 15 },
  });
}

const minutesAgo = (n) => new Date(Date.now() - n * 60_000);
/** The id of the session `configText({ at })` has at that time. */
const idAt = (at) =>
  `${at.toISOString().slice(0, 10)}-${at.toISOString().slice(11, 16).replace(':', '')}`;
/** What the producer writes at its start: which session this run is. */
function claim(dir, id) {
  mkdirSync(join(dir, '.claude/state'), { recursive: true });
  writeFileSync(join(dir, '.claude/state/session.json'), JSON.stringify({ id }));
}

/** A clone whose origin/main has the given config (or none), and the real resolver. */
function project({ config = configText(), resolver = true } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'iot-budget-'));
  dirs.push(base);
  const origin = join(base, 'origin.git');
  const work = join(base, 'work');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['init', '-q', '-b', 'main', work]);
  mkdirSync(join(work, 'steering'));
  mkdirSync(join(work, 'scripts'));
  writeFileSync(join(work, 'README.md'), 'fixture\n');
  if (config !== null) writeFileSync(join(work, 'steering/config.json'), config);
  if (resolver)
    copyFileSync(join(ROOT, 'scripts/steer-resolve.mjs'), join(work, 'scripts/steer-resolve.mjs'));
  sh(work, 'add', '-A');
  sh(work, 'commit', '-q', '-m', 'main');
  sh(work, 'remote', 'add', 'origin', origin);
  sh(work, 'push', '-q', 'origin', 'main');
  sh(work, 'fetch', '-q', 'origin');
  return work;
}

/** Runs the hook as Claude Code would: the tool call on stdin, the environment given. */
function hook(dir, tool, env = {}) {
  return new Promise((done) => {
    const child = spawn(HOOK, [], {
      env: {
        PATH: process.env.PATH ?? '',
        HOME: process.env.HOME ?? '',
        CLAUDE_PROJECT_DIR: dir,
        PIXELLAB_BALANCE_URL: url,
        PIXELLAB_API_TOKEN: TOKEN,
        ...env,
      },
    });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (code) => done({ code, stderr }));
    child.stdin.end(
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: `mcp__pixellab__${tool}`,
        tool_input: {},
        cwd: dir,
      }),
    );
  });
}

const PAID = 'create_character';
const NIGHTLY = { IOT_NIGHTLY: '1' };
const state = (dir) =>
  JSON.parse(readFileSync(join(dir, '.claude/state/pixellab-session.json'), 'utf8'));

beforeEach(() => {
  Object.assign(fake, { generations: 1000, status: 200, body: null, hang: false, calls: 0 });
});

describe('the free list', () => {
  it('holds only tools that read or poll', () => {
    for (const name of FREE_TOOLS)
      expect(name).toMatch(/^(get_|list_|search_|view_|wait_for_|agent_list$|agent_inspect$)/);
    expect(FREE_TOOLS.has('create_character')).toBe(false);
    expect(FREE_TOOLS.has('pixelart_workbench')).toBe(false);
  });

  it('a free tool passes with the endpoint down and no config', async () => {
    const dir = project({ config: null });
    const down = { PIXELLAB_BALANCE_URL: 'http://127.0.0.1:9/v2/balance', ...NIGHTLY };
    for (const tool of ['get_balance', 'list_jobs', 'wait_for_jobs', 'get_character']) {
      expect((await hook(dir, tool, down)).code, tool).toBe(0);
    }
  });
});

describe('the session cap (IOT_NIGHTLY=1)', () => {
  it('under the cap passes and records the session', async () => {
    const dir = project({ config: configText({ cap: 5 }) });
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
    fake.generations = 997;
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
    const s = state(dir);
    expect(s).toMatchObject({
      nightly: true,
      start_balance: 1000,
      balance_now: 997,
      spend: 3,
      cap: 5,
      floor: 100,
    });
    expect(s.session).toMatch(/^\d{4}-\d{2}-\d{2}-\d{4}$/);
    expect(s.calls.map((c) => c.balance_before)).toEqual([1000, 997]);
    expect(existsSync(join(dir, `.claude/state/pixellab-start-${s.session}.json`))).toBe(true);
  });

  it('at the cap blocks', async () => {
    const dir = project({ config: configText({ cap: 5 }) });
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
    fake.generations = 995;
    const res = await hook(dir, PAID, NIGHTLY);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('spent 5 of its cap of 5');
  });

  it('a cap of 0 blocks the first paid call', async () => {
    const dir = project({ config: configText({ cap: 0 }) });
    const res = await hook(dir, PAID, NIGHTLY);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('cap of 0');
  });

  it('no session on the calendar now means a cap of 0', async () => {
    const dir = project({ config: configText({ cap: 50, at: minutesAgo(90) }) });
    const res = await hook(dir, PAID, NIGHTLY);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('no session');
    expect(res.stderr).toContain('cap is 0');
  });

  it('hours into a session, the id the producer wrote at its start holds its cap', async () => {
    const at = minutesAgo(90);
    const dir = project({ config: configText({ cap: 5, at }) });
    claim(dir, idAt(at));
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
    expect(state(dir)).toMatchObject({ session: idAt(at), cap: 5, spend: 0 });
    fake.generations = 995;
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
  });

  it('every session has its own cap: a later one starts from its own first call', async () => {
    const [first, second] = [minutesAgo(120), minutesAgo(1)];
    const once = (at) => ({
      date: at.toISOString().slice(0, 10),
      at: at.toISOString().slice(11, 16),
      preset: 'normal',
    });
    const config = JSON.parse(configText({ cap: 5 }));
    config.sessions = { once: [once(first), once(second)] };
    const dir = project({ config: JSON.stringify(config) });
    claim(dir, idAt(first));
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
    fake.generations = 995;
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
    // The next session has spent nothing yet, whatever the one before it spent.
    claim(dir, idAt(second));
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
    expect(state(dir)).toMatchObject({
      session: idAt(second),
      start_balance: 995,
      spend: 0,
      cap: 5,
    });
    fake.generations = 990;
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
  });

  it('an id that is not on the calendar, or older than a day, has a cap of 0', async () => {
    const at = minutesAgo(1);
    const dir = project({ config: configText({ cap: 50, at }) });
    claim(dir, '2020-01-01-0207');
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
    claim(dir, idAt(new Date(at.getTime() - 3 * 24 * 3_600_000)));
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
    claim(dir, idAt(new Date(at.getTime() + 24 * 3_600_000)));
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
    claim(dir, idAt(at));
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(0);
  });

  it('PIXELLAB_HARD_NIGHT_MAX clamps the cap', async () => {
    const dir = project({ config: configText({ cap: 50 }) });
    const env = { ...NIGHTLY, PIXELLAB_HARD_NIGHT_MAX: '2' };
    expect((await hook(dir, PAID, env)).code).toBe(0);
    fake.generations = 998;
    expect((await hook(dir, PAID, env)).code).toBe(2);
  });

  it('the cap comes from origin/main, not from an edited working tree', async () => {
    const at = minutesAgo(1);
    const dir = project({ config: configText({ cap: 0, at }) });
    // The session's branch raises its cap and even commits it: origin/main still says 0.
    writeFileSync(join(dir, 'steering/config.json'), configText({ cap: 1000, at }));
    sh(dir, 'checkout', '-q', '-b', 'claude/session-x');
    sh(dir, 'commit', '-q', '-am', 'raise the cap');
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
  });

  it('the resolver comes from origin/main too: without it the cap is 0', async () => {
    const dir = project({ resolver: false });
    copyFileSync(join(ROOT, 'scripts/steer-resolve.mjs'), join(dir, 'scripts/steer-resolve.mjs'));
    const res = await hook(dir, PAID, NIGHTLY);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('cap is 0');
  });

  it('a config that does not validate has no session: the cap is 0', async () => {
    const broken = JSON.stringify({
      ...JSON.parse(configText({ cap: 50 })),
      schema: 'steer-config/v1',
    });
    const dir = project({ config: broken });
    expect((await hook(dir, PAID, NIGHTLY)).code).toBe(2);
    // The floor still holds for a manual session.
    expect((await hook(dir, PAID)).code).toBe(0);
  });

  it('a manual session (no IOT_NIGHTLY) is held only by the floor', async () => {
    const dir = project({ config: configText({ cap: 0 }) });
    expect((await hook(dir, PAID)).code).toBe(0);
    fake.generations = 500;
    expect((await hook(dir, PAID)).code).toBe(0);
    expect(state(dir)).toMatchObject({ nightly: false, cap: null, spend: 500 });
  });
});

describe('the floor', () => {
  it('at the floor blocks, with and without IOT_NIGHTLY', async () => {
    const dir = project({ config: configText({ cap: 50, floor: 100 }) });
    fake.generations = 100;
    for (const env of [{}, NIGHTLY]) {
      const res = await hook(dir, PAID, env);
      expect(res.code).toBe(2);
      expect(res.stderr).toContain('at or below the floor of 100');
    }
    fake.generations = 101;
    expect((await hook(dir, PAID)).code).toBe(0);
  });

  it('PIXELLAB_HARD_FLOOR raises the floor, never lowers it', async () => {
    const dir = project({ config: configText({ floor: 100 }) });
    fake.generations = 400;
    expect((await hook(dir, PAID, { PIXELLAB_HARD_FLOOR: '500' })).code).toBe(2);
    fake.generations = 90;
    expect((await hook(dir, PAID, { PIXELLAB_HARD_FLOOR: '10' })).code).toBe(2);
  });

  it('USD credits never count as available', async () => {
    const dir = project();
    fake.body = JSON.stringify({ credits: { usd: 999 }, subscription: { generations: 50 } });
    expect((await hook(dir, PAID)).code).toBe(2);
  });
});

describe('fails closed', () => {
  it('the endpoint down blocks a paid tool', async () => {
    const dir = project();
    const res = await hook(dir, PAID, { PIXELLAB_BALANCE_URL: 'http://127.0.0.1:9/v2/balance' });
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('could not be read');
  });

  it('an error status, a body that is not JSON or has no generations blocks', async () => {
    const dir = project();
    fake.status = 500;
    expect((await hook(dir, PAID)).code).toBe(2);
    fake.status = 200;
    fake.body = 'not json';
    expect((await hook(dir, PAID)).code).toBe(2);
    fake.body = JSON.stringify({ credits: { usd: 10 } });
    expect((await hook(dir, PAID)).code).toBe(2);
  });

  it('no token blocks without calling the endpoint', async () => {
    const dir = project();
    const res = await hook(dir, PAID, { PIXELLAB_API_TOKEN: '' });
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('PIXELLAB_API_TOKEN');
    expect(fake.calls).toBe(0);
  });

  it('no config on origin/main blocks, nightly or not', async () => {
    const dir = project({ config: null });
    for (const env of [{}, NIGHTLY]) {
      const res = await hook(dir, PAID, env);
      expect(res.code).toBe(2);
      expect(res.stderr).toContain('origin/main');
    }
  });

  it('a config that does not parse blocks', async () => {
    const dir = project({ config: '{"schema": ' });
    expect((await hook(dir, PAID)).code).toBe(2);
  });

  it('a balance that does not answer in time blocks', async () => {
    const dir = project();
    fake.hang = true;
    const res = await hook(dir, PAID, { PIXELLAB_BALANCE_TIMEOUT_S: '1' });
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('could not be read');
  }, 15_000);

  it('hook input that is not JSON blocks', async () => {
    const res = await new Promise((done) => {
      const child = spawn(HOOK, [], { env: { PATH: process.env.PATH ?? '' } });
      child.on('close', (code) => done(code));
      child.stdin.end('nope');
    });
    expect(res).toBe(2);
  });
});
