/**
 * The sessions' work: their branches and pull requests, what came of a session, which open
 * session PRs build on which, and the rules for taking one in. Free of I/O (but for the one
 * question `stackOf` is given a way to ask) so the tests can pin them.
 */
import type { CheckView, Outcome } from '../shared/types.js';
import { combineRuns, SESSION_BRANCH_PREFIX, type Pull, type PullDetail } from './github.js';

export const SESSION_PREFIX = SESSION_BRANCH_PREFIX;
/** The runs from before the calendar: one a night, `claude/nightly-<night>`. */
export const NIGHTLY_PREFIX = 'claude/nightly-';
/** A report: `docs/reports/<session id>.md`, or an old night's `<night>.md`, `<night>-<run>.md`. */
export const REPORT_RE = /^docs\/reports\/(\d{4}-\d{2}-\d{2}(?:-\d+)?\.md)$/;
/** "Taken in. Staging is building it." for this long after the merge. */
export const BUILDING_MS = 30 * 60_000;
/** A merged session PR is listed for this long. */
export const TAKEN_MS = 12 * 3_600_000;
/** A session more than this past its start that was never started is missed, never run late. */
export const MISSED_MS = 10 * 60_000;
/** A started session with no finished PR counts as running for its length plus this. */
export const RUNNING_GRACE_MS = 30 * 60_000;
/** The producer closes a session that found nothing under a title that ends so. */
const NOTHING_RE = /\(nothing to pick\)\s*$/i;
const ID_RE = /^\d{4}-\d{2}-\d{2}-\d{4}$/;

/** The session a branch is the claim of (`claude/session-<id>`), or null. */
export function sessionIdOf(branch: string): string | null {
  if (!branch.startsWith(SESSION_PREFIX)) return null;
  const id = branch.slice(SESSION_PREFIX.length);
  return ID_RE.test(id) ? id : null;
}

export const branchOf = (id: string): string => `${SESSION_PREFIX}${id}`;

/** A session's pull request into main: one the calendar started, or an old night's. */
export function isSessionPull(pull: Pick<Pull, 'head' | 'base'>): boolean {
  return (
    pull.base === 'main' &&
    (sessionIdOf(pull.head) !== null || pull.head.startsWith(NIGHTLY_PREFIX))
  );
}

/** The open session PRs, oldest first: the pile that waits for David. */
export function pileOf(open: readonly Pull[]): Pull[] {
  return open
    .filter((p) => p.state === 'open' && isSessionPull(p))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
}

/**
 * What came of a session that was started, from its pull request (the newest from its branch)
 * and its start: still running, waiting for David, taken in, turned away, nothing to pick, or
 * stopped without a PR.
 */
export function outcomeOf(pull: Pull | null, startMs: number, minutes: number, now: Date): Outcome {
  const running = now.getTime() - startMs < minutes * 60_000 + RUNNING_GRACE_MS;
  if (pull === null) return running ? { kind: 'running' } : { kind: 'stopped' };
  if (pull.mergedAt !== null) return { kind: 'taken-in', pr: pull.number };
  if (pull.state === 'closed') {
    return NOTHING_RE.test(pull.title)
      ? { kind: 'nothing', pr: pull.number }
      : { kind: 'turned-away', pr: pull.number };
  }
  if (pull.draft && running) return { kind: 'running' };
  return { kind: 'waiting', pr: pull.number, draft: pull.draft };
}

/**
 * Which open session PRs each one builds on (its number → theirs, oldest first), by asking
 * whether one's head holds the other's (`holds(older, newer)`). A session that started while
 * earlier ones waited was claimed on top of the newest of them.
 */
export async function stackOf(
  pile: readonly Pull[],
  holds: (older: Pull, newer: Pull) => Promise<boolean>,
): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  for (const [i, pull] of pile.entries()) {
    const under = new Set<number>();
    for (let j = i - 1; j >= 0; j--) {
      const older = pile[j] as Pull;
      if (under.has(older.number)) continue;
      if (older.headSha !== pull.headSha && (await holds(older, pull))) {
        under.add(older.number);
        for (const n of out.get(older.number) ?? []) under.add(n);
      }
    }
    out.set(
      pull.number,
      pile.filter((p) => under.has(p.number)).map((p) => p.number),
    );
  }
  return out;
}

/** The PRs built on one (the reverse of `stackOf`), oldest first. */
export function builtOn(stack: ReadonlyMap<number, number[]>, number: number): number[] {
  return [...stack].filter(([, under]) => under.includes(number)).map(([n]) => n);
}

/** The issues a PR's description closes: its `Fixes #n` lines. */
export function fixesOf(body: string): number[] {
  const out: number[] = [];
  for (const m of body.matchAll(/^\s*(?:fixes|closes|resolves)\s+#(\d{1,9})\s*$/gim)) {
    const n = Number(m[1]);
    if (n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** GitHub's states in which the required checks passed and nothing stops a merge. */
const MERGEABLE_STATES = ['clean', 'unstable', 'has_hooks'];

/**
 * Why Take it in is not allowed, or null: only when GitHub reports the PR mergeable and the
 * required checks passed.
 */
export function blockedReason(pull: PullDetail, runs: readonly CheckView[] | null): string | null {
  if (pull.state !== 'open') return 'It is no longer open.';
  if (pull.draft) return 'It is still a draft: the session is not finished.';
  const checks = combineRuns(runs);
  if (checks === 'failure') return 'A check failed. Look on GitHub, or turn it away.';
  if (checks === 'pending') return 'The checks are still running.';
  if (pull.mergeable === false || pull.mergeableState === 'dirty') {
    return 'It conflicts with main.';
  }
  if (pull.mergeable === null || pull.mergeableState === 'unknown') {
    return 'GitHub is still working out whether it can be merged. Refresh in a moment.';
  }
  if (pull.mergeableState === 'behind') return 'It is behind main: update its branch on GitHub.';
  if (pull.mergeableState === 'blocked') return 'The required checks have not all passed.';
  if (!MERGEABLE_STATES.includes(pull.mergeableState)) {
    return `GitHub says it cannot be merged (${pull.mergeableState}).`;
  }
  return null;
}

/** The changed files counted by top-level folder (a file at the root counts as itself). */
export function folderCounts(files: readonly string[]): { folder: string; files: number }[] {
  const counts = new Map<string, number>();
  for (const f of files) {
    const i = f.indexOf('/');
    const key = i < 0 ? f : `${f.slice(0, i)}/`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([folder, n]) => ({ folder, files: n }))
    .sort((a, b) => b.files - a.files || a.folder.localeCompare(b.folder));
}

/** The report a session PR adds (the newest by name if it touches several). */
export function reportOf(files: readonly string[]): string | null {
  return (
    files
      .filter((f) => REPORT_RE.test(f))
      .sort()
      .at(-1) ?? null
  );
}
