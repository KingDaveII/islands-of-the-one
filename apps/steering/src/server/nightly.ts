/**
 * The night's work: the open nightly PRs (`claude/nightly-…`) and the rules for taking one in.
 * Free of I/O so the tests can pin them.
 */
import type { CheckView } from '../shared/types.js';
import { combineRuns, type Pull, type PullDetail } from './github.js';

export const NIGHTLY_PREFIX = 'claude/nightly-';
/** A night's report: `docs/reports/<night>.md` or `<night>-<run>.md`. */
export const REPORT_RE = /^docs\/reports\/(\d{4}-\d{2}-\d{2}(?:-\d+)?\.md)$/;
/** "Taken in. Staging is building it." for this long after the merge. */
export const BUILDING_MS = 30 * 60_000;
/** A merged nightly PR is listed for this long. */
export const TAKEN_MS = 12 * 3_600_000;

export function isNightly(pull: Pick<Pull, 'head' | 'base'>): boolean {
  return pull.head.startsWith(NIGHTLY_PREFIX) && pull.base === 'main';
}

/** GitHub's states in which the required checks passed and nothing stops a merge. */
const MERGEABLE_STATES = ['clean', 'unstable', 'has_hooks'];

/**
 * Why Take it in is not allowed, or null: only when GitHub reports the PR mergeable and the
 * required checks passed.
 */
export function blockedReason(pull: PullDetail, runs: readonly CheckView[] | null): string | null {
  if (pull.state !== 'open') return 'It is no longer open.';
  if (pull.draft) return 'It is still a draft: the night is not finished.';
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

/** The report a nightly PR adds (the newest by name if it touches several). */
export function reportOf(files: readonly string[]): string | null {
  return (
    files
      .filter((f) => REPORT_RE.test(f))
      .sort()
      .at(-1) ?? null
  );
}
