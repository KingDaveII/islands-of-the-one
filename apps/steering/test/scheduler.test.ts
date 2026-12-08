/**
 * The scheduler against the in-memory GitHub, a fake clock and a fake trigger: a session whose
 * time has come is claimed (its branch) and started exactly once, also across a restart; a
 * missed slot is skipped; a failed start releases its claim and is tried again; a session
 * builds on the newest work that still waits; the pile's limit and a session still running
 * hold the next one back; and a server without the trigger, a login or a real GitHub starts none.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { CalendarResponse, HealthResponse } from '../src/shared/types.js';
import { buildApp } from '../src/server/app.js';
import { hashPassword } from '../src/server/auth.js';
import { createFire, fireText, isFireUrl, type Fire, type FireResult } from '../src/server/fire.js';
import {
  createMemoryGitHub,
  demoSeed,
  STACKED_SHA,
  type MemoryGitHub,
} from '../src/server/fixtures.js';
import { createScheduler, PILE_TICKET, TICK_MS } from '../src/server/scheduler.js';
import { formatConfig } from '../src/server/steer.js';
import { calendar } from '../src/server/views.js';

/** Tuesday 2026-12-08, 15:00 in Berlin; the session under test is a one-off at 15:15. */
const START = new Date('2026-12-08T14:00:00Z');
const AT = Date.parse('2026-12-08T14:15:00Z');
const ID = '2026-12-08-1515';
const BRANCH = `claude/session-${ID}`;
const MINUTE = 60_000;

interface Cfg {
  sessions: { once: Record<string, unknown>[]; max_unreviewed: number };
  models: { allowed: string[]; roles: Record<string, string> };
}

function world(
  options: { pile?: boolean; edit?: (c: Cfg) => void; tasks?: readonly string[] } = {},
) {
  let now = START;
  const gh = createMemoryGitHub(demoSeed(START), () => now);
  if (options.pile !== true) {
    // Nothing waits for David: the demo's two session PRs and their branches are gone.
    gh.state.pulls = gh.state.pulls.filter((p) => p.number !== 189 && p.number !== 190);
    gh.state.branches = {};
  }
  const cfg = JSON.parse(gh.state.files['steering/config.json'] ?? '') as Cfg;
  cfg.sessions.once.push({ date: '2026-12-08', at: '15:15', preset: 'light' });
  options.edit?.(cfg);
  gh.state.files['steering/config.json'] = formatConfig(cfg as unknown as Record<string, unknown>);
  const fired: string[] = [];
  /** Which scheduled task each start went to, by its model. */
  const tasks: string[] = [];
  const answers: FireResult[] = [];
  const fires = new Map(
    ['default', ...(options.tasks ?? [])].map((model): [string, Fire] => [
      model,
      {
        start(text) {
          fired.push(text);
          tasks.push(model);
          return Promise.resolve(answers.shift() ?? { ok: true });
        },
      },
    ]),
  );
  const log: string[] = [];
  const make = () =>
    createScheduler({ github: gh, fires, now: () => now, log: (line) => log.push(line) });
  return {
    gh,
    fired,
    tasks,
    answers,
    log,
    make,
    scheduler: make(),
    at: (ms: number) => {
      now = new Date(ms);
    },
  };
}

const sessionBranches = (gh: MemoryGitHub): string[] =>
  Object.keys(gh.state.branches).filter((b) => b.startsWith('claude/session-'));

describe('the scheduler', () => {
  it('starts a session at its time: the claim from main, then the trigger, once', async () => {
    const w = world();
    await w.scheduler.tick();
    w.at(AT - 1000);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
    expect(sessionBranches(w.gh)).toEqual([]);

    w.at(AT + 5000);
    await w.scheduler.tick();
    expect(w.gh.state.branches[BRANCH]).toBe(w.gh.state.commits[0]?.sha);
    expect(w.fired).toEqual([fireText(ID)]);
    expect(w.scheduler.decisions().get(ID)).toEqual({ kind: 'started', on: 'main' });
    expect(w.log).toContain(`session ${ID}: started on main`);

    for (const later of [TICK_MS, 2 * MINUTE, 20 * MINUTE]) {
      w.at(AT + later);
      await w.scheduler.tick();
    }
    expect(w.fired).toHaveLength(1);
  });

  it('does not start it twice after a restart: the branch is the claim', async () => {
    const w = world();
    w.at(AT);
    await w.scheduler.tick();
    expect(w.fired).toHaveLength(1);
    // A new process knows nothing of the first one's decisions.
    const restarted = w.make();
    w.at(AT + MINUTE);
    await restarted.tick();
    expect(w.fired).toHaveLength(1);
    expect(restarted.decisions().get(ID)).toEqual({ kind: 'already' });
    // Two processes at the same moment: the second claim fails.
    const other = world();
    other.at(AT);
    await Promise.all([other.scheduler.tick(), other.make().tick()]);
    expect(other.fired).toHaveLength(1);
  });

  it('skips a missed slot: more than 10 minutes past its start it is never run late', async () => {
    const w = world();
    w.at(AT + 10 * MINUTE + 1000);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
    expect(sessionBranches(w.gh)).toEqual([]);
    expect(w.scheduler.decisions().get(ID)).toEqual({ kind: 'missed' });
    expect(w.log).toContain(`session ${ID}: missed: more than 10 minutes past its start`);
    // Exactly 10 minutes late still starts.
    const late = world();
    late.at(AT + 10 * MINUTE);
    await late.scheduler.tick();
    expect(late.fired).toHaveLength(1);
  });

  it('a failed start releases its claim and is tried again a minute later, until 10 minutes past', async () => {
    const w = world();
    w.answers.push({ ok: false, status: 500 }, { ok: false, status: 0 });
    w.at(AT);
    await w.scheduler.tick();
    expect(w.fired).toHaveLength(1);
    expect(w.gh.state.branches[BRANCH]).toBeUndefined();
    expect(w.scheduler.decisions().has(ID)).toBe(false);
    // Not before a minute has passed.
    w.at(AT + 40_000);
    await w.scheduler.tick();
    expect(w.fired).toHaveLength(1);
    w.at(AT + MINUTE);
    await w.scheduler.tick();
    expect(w.fired).toHaveLength(2);
    expect(w.gh.state.branches[BRANCH]).toBeUndefined();
    w.at(AT + 2 * MINUTE);
    await w.scheduler.tick();
    expect(w.fired).toHaveLength(3);
    expect(w.gh.state.branches[BRANCH]).toBeDefined();
    expect(w.scheduler.decisions().get(ID)).toEqual({ kind: 'started', on: 'main' });
    expect(w.log.filter((l) => l.includes('the start failed'))).toEqual([
      `session ${ID}: the start failed (the trigger answered 500); claim released, trying again in a minute`,
      `session ${ID}: the start failed (the trigger answered nothing); claim released, trying again in a minute`,
    ]);

    // It keeps failing: it gives up, and leaves no claim.
    const down = world();
    for (let m = 0; m <= 11; m++) {
      down.answers.push({ ok: false, status: 503 });
      down.at(AT + m * MINUTE + 1);
      await down.scheduler.tick();
    }
    expect(down.fired.length).toBeGreaterThanOrEqual(10);
    expect(down.gh.state.branches[BRANCH]).toBeUndefined();
    expect(down.scheduler.decisions().get(ID)).toEqual({ kind: 'failed' });
  });

  it('with earlier work still waiting, the claim starts from the newest open session branch', async () => {
    const w = world({ pile: true });
    w.at(AT);
    await w.scheduler.tick();
    expect(w.gh.state.branches[BRANCH]).toBe(STACKED_SHA);
    expect(w.scheduler.decisions().get(ID)).toEqual({ kind: 'started', on: '#190' });
    expect(w.fired).toEqual([fireText(ID)]);
    // Nothing but the session's id is passed to the run.
    expect(w.fired[0]).not.toMatch(/190|abc1234|main/);
  });

  it('the pile’s limit: with max_unreviewed session PRs open the next is skipped and one ticket filed', async () => {
    const w = world({
      pile: true,
      edit: (c) => {
        c.sessions.max_unreviewed = 2;
        c.sessions.once.push({ date: '2026-12-08', at: '17:00', preset: 'light' });
      },
    });
    const tickets = () => w.gh.state.issues.filter((i) => i.title === PILE_TICKET);
    w.at(AT);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
    expect(w.gh.state.branches[BRANCH]).toBeUndefined();
    expect(w.scheduler.decisions().get(ID)).toEqual({
      kind: 'skipped',
      why: 'two sessions wait for you',
    });
    expect(w.log).toContain(`session ${ID}: skipped: two sessions wait for you`);
    expect(tickets()).toHaveLength(1);
    expect(tickets()[0]).toMatchObject({ state: 'open', labels: ['ask:david'] });
    expect(tickets()[0]?.body).toContain('### Needs\n\naction');
    // The next session is skipped too, and files no second ticket.
    w.at(Date.parse('2026-12-08T16:00:00Z'));
    await w.scheduler.tick();
    expect(w.scheduler.decisions().get('2026-12-08-1700')?.kind).toBe('skipped');
    expect(tickets()).toHaveLength(1);
    expect(w.fired).toEqual([]);
  });

  it('does not start while an earlier session is still running (its branch, no PR yet)', async () => {
    const w = world({
      edit: (c) => {
        c.sessions.once.push({ date: '2026-12-08', at: '12:30', preset: 'normal' });
      },
    });
    // The 12:30 session (150 minutes) was claimed and has left no PR: running until 15:30.
    w.gh.state.branches['claude/session-2026-12-08-1230'] = w.gh.state.commits[0]?.sha ?? '';
    w.at(AT);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
    expect(w.scheduler.decisions().get(ID)).toEqual({
      kind: 'skipped',
      why: 'the earlier session was still running',
    });

    // One that began longer ago than its length and 30 minutes does not hold the next back.
    const stale = world();
    stale.gh.state.branches['claude/session-2026-12-08-0207'] =
      stale.gh.state.commits[0]?.sha ?? '';
    stale.at(AT);
    await stale.scheduler.tick();
    expect(stale.fired).toHaveLength(1);
  });

  it('a broken config on main starts nothing, and says why once', async () => {
    const w = world();
    w.gh.state.files['steering/config.json'] = '{ broken';
    for (const ms of [AT, AT + TICK_MS, AT + 2 * TICK_MS]) {
      w.at(ms);
      await w.scheduler.tick();
    }
    expect(w.fired).toEqual([]);
    expect(w.log.filter((l) => l.startsWith('calendar: no session runs'))).toHaveLength(1);
  });

  it('reads the config again after a change landed, and at most a minute later anyway', async () => {
    const w = world();
    await w.scheduler.tick(); // reads the config with the 15:15 session
    const cfg = JSON.parse(w.gh.state.files['steering/config.json'] ?? '') as Cfg;
    cfg.sessions.once = [];
    w.gh.state.files['steering/config.json'] = formatConfig(
      cfg as unknown as Record<string, unknown>,
    );
    w.scheduler.invalidate();
    w.at(AT);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
  });

  it('a GitHub failure is logged in one line and the next tick tries again', async () => {
    const w = world();
    const real = w.gh.listPulls.bind(w.gh);
    let fail = true;
    w.gh.listPulls = (state) =>
      fail ? Promise.reject(new Error('socket hang up at 10.0.0.1')) : real(state);
    w.at(AT);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
    expect(w.log.at(-1)).toBe('calendar: a look at the calendar failed; trying again');
    fail = false;
    w.at(AT + MINUTE);
    await w.scheduler.tick();
    expect(w.fired).toHaveLength(1);
  });
});

describe('the trigger', () => {
  it('one POST with the token as bearer and the session in the text; the token is never logged', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fire = createFire({
      url: 'https://api.anthropic.com/v1/claude_code/routines/trig_x/fire',
      token: 'sk-ant-oat01-SECRET',
      fetch: (url, init) => {
        calls.push({ url: typeof url === 'string' ? url : '', init: init ?? {} });
        return Promise.resolve(Response.json({ type: 'routine_fire' }));
      },
    });
    const w = world();
    const log: string[] = [];
    const scheduler = createScheduler({
      github: w.gh,
      fires: new Map([['default', fire]]),
      now: () => new Date(AT),
      log: (line) => log.push(line),
    });
    await scheduler.tick();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.anthropic.com/v1/claude_code/routines/trig_x/fire');
    expect(calls[0]?.init.method).toBe('POST');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer sk-ant-oat01-SECRET');
    expect(calls[0]?.init.body).toBe(JSON.stringify({ text: fireText(ID) }));
    expect(log.join('\n')).not.toMatch(/SECRET|sk-ant|anthropic\.com|trig_x/);
  });

  it('a refusal or no answer is a failed start with its status only', async () => {
    const refused = createFire({
      url: 'https://example.test/fire',
      token: 't',
      fetch: () => Promise.resolve(new Response('no', { status: 429 })),
    });
    expect(await refused.start('x')).toEqual({ ok: false, status: 429 });
    const silent = createFire({
      url: 'https://example.test/fire',
      token: 't',
      fetch: () => Promise.reject(new Error('connect ECONNREFUSED token=t')),
    });
    expect(await silent.start('x')).toEqual({ ok: false, status: 0 });
  });

  it('refuses a Fire URL that is not https', () => {
    expect(isFireUrl('https://api.anthropic.com/v1/x/fire')).toBe(true);
    expect(isFireUrl('http://127.0.0.1:9/fire')).toBe(true);
    for (const url of ['http://example.test/fire', 'ftp://x', 'https://user:pw@x.test/', 'nope']) {
      expect(isFireUrl(url), url).toBe(false);
      expect(() => createFire({ url, token: 't' })).toThrow();
    }
  });
});

describe('the producer’s model: one scheduled task per model', () => {
  const producer = (model: string) => (c: Cfg) => {
    (c.sessions.once.at(-1) as Record<string, unknown>).models = { producer: model };
  };

  it('starts the task that matches the session’s producer model', async () => {
    const w = world({ tasks: ['fable', 'sonnet'], edit: producer('fable') });
    w.at(AT + 5000);
    await w.scheduler.tick();
    expect(w.tasks).toEqual(['fable']);
    expect(w.fired).toEqual([fireText(ID)]);
    expect(w.gh.state.branches[BRANCH]).toBeDefined();
    expect(w.log).toContain(`session ${ID}: started on main, the fable task`);
  });

  it('the standing choice for the producer picks the task too; a session’s own wins', async () => {
    const standing = world({
      tasks: ['fable', 'sonnet'],
      edit: (c) => {
        c.models.roles.producer = 'sonnet';
      },
    });
    standing.at(AT);
    await standing.scheduler.tick();
    expect(standing.tasks).toEqual(['sonnet']);

    const own = world({
      tasks: ['fable', 'sonnet'],
      edit: (c) => {
        c.models.roles.producer = 'sonnet';
        producer('fable')(c);
      },
    });
    own.at(AT);
    await own.scheduler.tick();
    expect(own.tasks).toEqual(['fable']);
  });

  it('nothing chosen, or only a role’s model: the default task', async () => {
    const w = world({
      tasks: ['fable'],
      edit: (c) => {
        (c.sessions.once.at(-1) as Record<string, unknown>).models = { 'lead-dev': 'fable' };
      },
    });
    w.at(AT);
    await w.scheduler.tick();
    expect(w.tasks).toEqual(['default']);
    expect(w.log).toContain(`session ${ID}: started on main`);
  });

  it('no task for the model: skipped with the reason, nothing claimed, never another model', async () => {
    const w = world({ tasks: ['sonnet'], edit: producer('fable') });
    w.at(AT + 5000);
    await w.scheduler.tick();
    expect(w.fired).toEqual([]);
    expect(sessionBranches(w.gh)).toEqual([]);
    expect(w.scheduler.decisions().get(ID)).toEqual({
      kind: 'skipped',
      why: 'no task for this model',
    });
    expect(w.log).toContain(`session ${ID}: skipped: no task for this model (fable)`);
    // Decided once: not tried again, not started late.
    for (const later of [MINUTE, 5 * MINUTE, 20 * MINUTE]) {
      w.at(AT + later);
      await w.scheduler.tick();
    }
    expect(w.fired).toEqual([]);
    expect(w.log.filter((l) => l.includes(ID))).toHaveLength(1);
  });

  it('the calendar marks it as soon as it is scheduled, and says why once its time has passed', async () => {
    const w = world({ tasks: ['sonnet'], edit: producer('fable') });
    w.gh.state.files['steering/config.json'] = formatConfig({
      ...(JSON.parse(w.gh.state.files['steering/config.json'] ?? '') as Record<string, unknown>),
    });
    const ctx = (on: boolean) => ({
      pixellab: null,
      scheduler: { on, why: null, models: on ? ['default', 'sonnet'] : [] },
      decisions: () => w.scheduler.decisions(),
      tidied: new Set<number>(),
    });
    const block = async (now: Date, on = true) => {
      const cal = await calendar(w.gh, now, ctx(on), null);
      return cal.days.flatMap((d) => d.blocks).find((b) => b.key === ID);
    };
    const before = await block(START);
    expect(before).toMatchObject({ state: 'upcoming', noTask: true });
    expect(before?.session?.models.producer).toBe('fable');
    // Every other session asks for nothing: no mark. And none where the app starts nothing.
    const cal = await calendar(w.gh, START, ctx(true), null);
    expect(cal.days.flatMap((d) => d.blocks).filter((b) => b.noTask)).toHaveLength(1);
    expect(await block(START, false)).toMatchObject({ noTask: false });

    w.at(AT + 5000);
    await w.scheduler.tick();
    expect(await block(new Date(AT + 6000))).toMatchObject({
      state: 'past',
      noTask: false,
      outcome: { kind: 'skipped', why: 'no task for this model' },
    });
  });
});

describe('which server starts the sessions', () => {
  const HOST = 'localhost:5180';
  const fire: Fire = { start: () => Promise.resolve({ ok: true }) };
  let apps: ReturnType<typeof buildApp>[] = [];
  afterEach(async () => {
    await Promise.all(apps.map((a) => a.close()));
    apps = [];
  });
  async function standing(options: Partial<Parameters<typeof buildApp>[0]>) {
    const app = buildApp({
      github: createMemoryGitHub(demoSeed(START), () => START),
      demo: false,
      now: () => START,
      logger: false,
      ...options,
    });
    apps.push(app);
    const health = (
      await app.inject({ url: '/api/health', headers: { host: HOST } })
    ).json<HealthResponse>();
    return { app, health };
  }

  it('only with the trigger, a login and a real GitHub; the health route says which', async () => {
    const auth = {
      passwordHash: await hashPassword('a long enough password'),
      secureCookie: false,
    };
    const on = await standing({ fire, auth });
    expect(on.health.scheduler).toBe('on');
    expect(on.app.scheduler).not.toBeNull();
    // Nothing else is told to someone who is not logged in.
    expect(Object.keys(on.health).sort()).toEqual(['mode', 'ok', 'scheduler', 'version']);

    for (const [name, options, why] of [
      ['no trigger', { auth }, 'The app cannot start sessions: the trigger is not set.'],
      ['no login', { fire }, 'The app starts sessions only where it has a login.'],
      ['demo mode', { fire, auth, demo: true }, 'The demo starts no sessions.'],
    ] as const) {
      const off = await standing(options);
      expect(off.health.scheduler, name).toBe('off');
      expect(off.app.scheduler, name).toBeNull();
      if ('auth' in options) continue; // the calendar needs a session there
      const cal = (
        await off.app.inject({ url: '/api/calendar', headers: { host: HOST } })
      ).json<CalendarResponse>();
      expect(cal.scheduler).toEqual({ on: false, why, models: [] });
    }
  });

  it('nothing in demo mode: its scheduler never ticks, whatever the calendar holds', async () => {
    const fired: string[] = [];
    const counting: Fire = {
      start(text) {
        fired.push(text);
        return Promise.resolve({ ok: true });
      },
    };
    let now = START;
    const gh = createMemoryGitHub(demoSeed(START), () => now);
    const app = buildApp({
      github: gh,
      demo: true,
      fire: counting,
      now: () => now,
      logger: false,
    });
    apps.push(app);
    await app.listen({ host: '127.0.0.1', port: 0 });
    now = new Date('2026-12-09T01:08:00Z'); // a minute into Wednesday's 02:07 session
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(app.scheduler).toBeNull();
    expect(fired).toEqual([]);
    expect(Object.keys(gh.state.branches).filter((b) => b.includes('2026-12-09'))).toEqual([]);
  });
});
