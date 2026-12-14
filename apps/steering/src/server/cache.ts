/**
 * A short in-memory cache in front of GitHub's reads (about 30 s), so moving between tabs does
 * not spend the rate limit. Any write clears all of it, and so does the header's refresh.
 */
import type { GitHub } from './github.js';

export const CACHE_MS = 30_000;

export interface CachedGitHub extends GitHub {
  clear(): void;
  /** The same GitHub without the cache: for the checks before a write. */
  readonly fresh: GitHub;
}

export function withCache(inner: GitHub, ttlMs = CACHE_MS, now = () => Date.now()): CachedGitHub {
  const entries = new Map<string, { at: number; value: Promise<unknown> }>();

  function read<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>) {
    return (...args: A): Promise<R> => {
      const key = `${name}:${JSON.stringify(args)}`;
      const hit = entries.get(key);
      if (hit !== undefined && now() - hit.at < ttlMs) return hit.value as Promise<R>;
      const value = fn(...args);
      entries.set(key, { at: now(), value });
      // A failure is not kept: the next request tries again.
      value.catch(() => {
        if (entries.get(key)?.value === value) entries.delete(key);
      });
      return value;
    };
  }

  function write<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
    return async (...args: A): Promise<R> => {
      try {
        return await fn(...args);
      } finally {
        entries.clear();
      }
    };
  }

  const g = inner;
  const cached: CachedGitHub = {
    repo: g.repo,
    listCommits: read('listCommits', g.listCommits.bind(g)),
    listIssues: read('listIssues', g.listIssues.bind(g)),
    getIssue: read('getIssue', g.getIssue.bind(g)),
    listComments: read('listComments', g.listComments.bind(g)),
    getFile: read('getFile', g.getFile.bind(g)),
    listDirectory: read('listDirectory', g.listDirectory.bind(g)),
    getTree: read('getTree', g.getTree.bind(g)),
    // Blobs never change (the hash names the content); the library keeps what it read.
    getBlob: g.getBlob.bind(g),
    listPulls: read('listPulls', g.listPulls.bind(g)),
    getPull: read('getPull', g.getPull.bind(g)),
    listPullFiles: read('listPullFiles', g.listPullFiles.bind(g)),
    listChecks: read('listChecks', g.listChecks.bind(g)),
    branchSha: read('branchSha', g.branchSha.bind(g)),
    listBranches: read('listBranches', g.listBranches.bind(g)),
    compare: read('compare', g.compare.bind(g)),
    claimBranch: write(g.claimBranch.bind(g)),
    createIssue: write(g.createIssue.bind(g)),
    createComment: write(g.createComment.bind(g)),
    addLabels: write(g.addLabels.bind(g)),
    removeLabel: write(g.removeLabel.bind(g)),
    closeIssue: write(g.closeIssue.bind(g)),
    commitFile: write(g.commitFile.bind(g)),
    setBranch: write(g.setBranch.bind(g)),
    deleteBranch: write(g.deleteBranch.bind(g)),
    createPull: write(g.createPull.bind(g)),
    updatePull: write(g.updatePull.bind(g)),
    closePull: write(g.closePull.bind(g)),
    mergePull: write(g.mergePull.bind(g)),
    enableAutoMerge: write(g.enableAutoMerge.bind(g)),
    rerunFailedChecks: write(g.rerunFailedChecks.bind(g)),
    fresh: inner,
    clear: () => {
      entries.clear();
    },
  };
  return cached;
}
