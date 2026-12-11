/**
 * The app starts the sessions on the calendar. Every 20 seconds it reads steering/config.json
 * on main (kept for at most a minute), asks the resolver for the sessions of the next hour, and
 * for each whose start has come (and is not more than 10 minutes past):
 *
 *   1. the checks: not while `max_unreviewed` session PRs wait for David (one ticket is filed),
 *      not while an earlier session is still running;
 *   2. claims it by creating the branch `claude/session-<id>`, from the newest open session
 *      PR's branch when earlier work still waits, else from main. Creating a branch that exists
 *      fails, which makes the start exactly-once across restarts: a failed claim means it was
 *      already started;
 *   3. starts the scheduled task through its API trigger (fire.ts): the task for the session's
 *      producer model (`models.producer`; `default` is the usual task). A session that asks for
 *      a model no task is configured for is skipped before anything is claimed, never started
 *      on another model;
 *   4. if that fails, releases the claim and tries again a minute later, until 10 minutes past
 *      the start; then it gives up.
 *
 * A missed slot is skipped, never run late. Each decision is logged in one line: the session's
 * id and the outcome, never a token or an address.
 */
import { sessionById } from '../../../../scripts/steer-resolve.mjs';
import { DEFAULT_MODEL, type Session } from '../shared/types.js';
import { buildTicketBody } from './bodies.js';
import type { Fire } from './fire.js';
import { fireText } from './fire.js';
import { GitHubError, type GitHub, type Pull } from './github.js';
import { LABEL, TRUSTED_AUTHOR } from './rules.js';
import { MISSED_MS, outcomeOf, pileOf, SESSION_PREFIX, sessionIdOf } from './sessions.js';
import { BASE_BRANCH, CONFIG_PATH, instant, sessionsBetween, validate, zoneOf } from './steer.js';

export const TICK_MS = 20_000;
const CONFIG_MS = 60_000;
const RETRY_MS = 60_000;
const AHEAD_MS = 60 * 60_000;
/** The ticket filed when the pile is full (one at a time: found again by this title). */
/** Why a session whose producer model has no scheduled task is skipped (the calendar says the same). */
export const NO_TASK = 'no task for this model';
export const PILE_TICKET = 'Sessions wait for you: take them in or turn them away';

/** What the scheduler did with a session whose time came. */
export type Decision =
  | { kind: 'started'; on: string }
  | { kind: 'already' }
  | { kind: 'skipped'; why: string }
  | { kind: 'missed' }
  | { kind: 'failed' };

export interface Scheduler {
  /** One look at the calendar (what the timer runs). */
  tick(): Promise<void>;
  /** What was decided, by session id, since this process started. */
  decisions(): ReadonlyMap<string, Decision>;
  /** A settings change landed: read the config again at the next tick. */
  invalidate(): void;
  start(): void;
  stop(): void;
}

export interface SchedulerOptions {
  /** GitHub without the cache: every decision is made on its state now. */
  github: GitHub;
  /** The scheduled tasks by producer model; `default` is the usual one. */
  fires: ReadonlyMap<string, Fire>;
  now: () => Date;
  log: (line: string) => void;
  /** After a write: the app's cache is out of date. */
  changed?: () => void;
}

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const countWord = (n: number): string => COUNT_WORDS[n] ?? String(n);

export function createScheduler(options: SchedulerOptions): Scheduler {
  const { github: gh, fires, now, log } = options;
  const decided = new Map<string, Decision>();
  const tried = new Map<string, number>();
  const failed = new Set<string>();
  let config: { at: number; text: string | null } | null = null;
  let said: string | null = null;
  let busy = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const decide = (id: string, decision: Decision, line: string): void => {
    decided.set(id, decision);
    log(`session ${id}: ${line}`);
  };

  async function readConfig(at: number): Promise<string | null> {
    if (config === null || at - config.at >= CONFIG_MS) {
      config = { at, text: await gh.getFile(CONFIG_PATH, BASE_BRANCH) };
      const why = validate(config.text);
      // Said once per reason, not every 20 seconds.
      if (why !== said) {
        said = why;
        log(
          why === null
            ? 'calendar: steering/config.json on main is valid'
            : `calendar: no session runs, ${why}`,
        );
      }
    }
    return config.text;
  }

  /** One ticket while the pile is full, if none is open. */
  async function fileTicket(waiting: number, max: number): Promise<void> {
    const open = await gh.listIssues({
      state: 'open',
      labels: [LABEL.ticket],
      creator: TRUSTED_AUTHOR,
    });
    if (open.some((i) => i.title === PILE_TICKET)) return;
    await gh.createIssue({
      title: PILE_TICKET,
      body: buildTicketBody({
        needs: 'action',
        ask: `${String(waiting)} sessions wait for you in the steering app, under Work. Take them in or turn them away; then answer "done".`,
        context: `With ${String(max)} session pull requests open (sessions.max_unreviewed in steering/config.json), the app starts no further session: each would build on all of them.`,
        blocks: [],
      }),
      labels: [LABEL.ticket],
    });
  }

  /** An earlier session that is still at work, or null. */
  async function running(
    text: string | null,
    open: readonly Pull[],
    at: Date,
  ): Promise<string | null> {
    const branches = await gh.listBranches(SESSION_PREFIX);
    if (branches.length === 0) return null;
    const closed = await gh.listPulls('closed');
    const zone = zoneOf(JSON.parse(text ?? '{}') as Record<string, unknown>);
    for (const branch of branches) {
      const id = sessionIdOf(branch.name);
      if (id === null) continue;
      const pulls = [...open, ...closed].filter((p) => p.head === branch.name);
      const pull = pulls.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
      const began = instant(zone, id.slice(0, 10), `${id.slice(11, 13)}:${id.slice(13, 15)}`);
      const session = sessionById(text, id, { env: {} }) as Session | null;
      const minutes = session?.wall_minutes ?? 240;
      if (outcomeOf(pull, began.getTime(), minutes, at).kind === 'running') return id;
    }
    return null;
  }

  async function attempt(session: Session, text: string | null, at: Date): Promise<void> {
    const { id, branch } = session;
    if ((await gh.branchSha(branch)) !== null) {
      decide(id, { kind: 'already' }, 'already started (its branch exists)');
      return;
    }
    const model = session.models.producer;
    const fire = fires.get(model);
    if (fire === undefined) {
      decide(id, { kind: 'skipped', why: NO_TASK }, `skipped: ${NO_TASK} (${model})`);
      return;
    }
    const open = await gh.listPulls('open');
    const pile = pileOf(open);
    const parsed = JSON.parse(text ?? '{}') as { sessions?: { max_unreviewed?: number } };
    const max = parsed.sessions?.max_unreviewed ?? 7;
    if (pile.length >= max) {
      const why = `${countWord(pile.length)} sessions wait for you`;
      decide(id, { kind: 'skipped', why }, `skipped: ${why}`);
      await fileTicket(pile.length, max);
      options.changed?.();
      return;
    }
    const earlier = await running(text, open, at);
    if (earlier !== null) {
      const why = 'the earlier session was still running';
      decide(id, { kind: 'skipped', why }, `skipped: ${why} (${earlier})`);
      return;
    }

    // The claim: on top of the newest work that still waits, else on main.
    const newest = pile.at(-1);
    const base = newest?.headSha ?? (await gh.branchSha(BASE_BRANCH));
    if (base === null) throw new GitHubError('GET', '/git/ref/heads/main', 404);
    const on = newest === undefined ? 'main' : `#${String(newest.number)}`;
    if (!(await gh.claimBranch(branch, base))) {
      decide(id, { kind: 'already' }, 'already started (its branch was claimed first)');
      return;
    }
    options.changed?.();
    const result = await fire.start(fireText(id));
    if (result.ok) {
      failed.delete(id);
      decide(
        id,
        { kind: 'started', on },
        `started on ${on}${model === DEFAULT_MODEL ? '' : `, the ${model} task`}`,
      );
      return;
    }
    await gh.deleteBranch(branch);
    options.changed?.();
    failed.add(id);
    log(
      `session ${id}: the start failed (the trigger answered ${result.status === 0 ? 'nothing' : String(result.status)}); claim released, trying again in a minute`,
    );
  }

  async function tick(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const at = now();
      const text = await readConfig(at.getTime());
      const due = sessionsBetween(
        text,
        new Date(at.getTime() - MISSED_MS - 2 * TICK_MS),
        new Date(at.getTime() + AHEAD_MS),
      ).filter((s) => Date.parse(s.start) <= at.getTime());
      for (const session of due) {
        const { id } = session;
        if (decided.has(id)) continue;
        if (at.getTime() - Date.parse(session.start) > MISSED_MS) {
          if (failed.has(id)) decide(id, { kind: 'failed' }, 'gave up: the start kept failing');
          else if ((await gh.branchSha(session.branch)) !== null) {
            decide(id, { kind: 'already' }, 'already started (its branch exists)');
          } else decide(id, { kind: 'missed' }, 'missed: more than 10 minutes past its start');
          continue;
        }
        const last = tried.get(id);
        if (last !== undefined && at.getTime() - last < RETRY_MS) continue;
        tried.set(id, at.getTime());
        await attempt(session, text, at);
      }
    } catch (err) {
      // GitHubError carries the method, the path and the status only.
      log(
        `calendar: ${err instanceof GitHubError ? err.message : 'a look at the calendar failed'}; trying again`,
      );
    } finally {
      busy = false;
    }
  }

  return {
    tick,
    decisions: () => decided,
    invalidate: () => {
      config = null;
    },
    start() {
      if (timer !== undefined) return;
      timer = setInterval(() => void tick(), TICK_MS);
      timer.unref();
      void tick();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
