/**
 * The only module that talks to GitHub. The rest of the app sees the `GitHub` interface, so
 * the demo fixtures (fixtures.ts), the tests' fakes and, later, a GitHub App's installation
 * token can stand in without touching anything else: `createRestGitHub` takes a token
 * *provider*, not a token.
 *
 * The token stays in this module's closure. It never goes into an error message, a log line or
 * an object that could be serialized; `GitHubError` carries the method, the path and the HTTP
 * status only.
 */

export interface Commit {
  sha: string;
  date: string;
  message: string;
}

export interface Issue {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  labels: string[];
  author: string;
  createdAt: string;
  closedAt: string | null;
  url: string;
  comments: number;
  /** The issues endpoints also return pull requests; callers drop them. */
  isPull: boolean;
}

export interface Comment {
  id: number;
  author: string;
  body: string;
  createdAt: string;
  url: string;
}

export interface Pull {
  number: number;
  title: string;
  url: string;
  head: string;
  headSha: string;
  /** The branch it merges into. */
  base: string;
  body: string;
  /** GraphQL's id, for the one GraphQL call (auto-merge). */
  nodeId: string;
  draft: boolean;
  state: 'open' | 'closed';
  /** Auto-merge is on for it. */
  autoMerge: boolean;
  createdAt: string;
  closedAt: string | null;
  mergedAt: string | null;
}

/** One pull request as GitHub has it now, with what only the single read reports. */
export interface PullDetail extends Pull {
  merged: boolean;
  /** null while GitHub is still working it out. */
  mergeable: boolean | null;
  /** GitHub's `mergeable_state`: clean, unstable, blocked, behind, dirty, draft, unknown, … */
  mergeableState: string;
}

export interface Branch {
  name: string;
  sha: string;
}

export interface Comparison {
  ahead: number;
  behind: number;
  files: string[];
}

/** A file in a commit's tree: its path, the blob that holds it and its size in bytes. */
export interface TreeEntry {
  path: string;
  sha: string;
  size: number;
}

export type ChecksState = 'success' | 'failure' | 'pending' | 'unknown';

export interface CheckRun {
  name: string;
  state: 'success' | 'failure' | 'pending' | 'skipped';
  url: string;
}

/**
 * What enabling auto-merge came to: on; refused because the repository does not allow it;
 * refused because the PR can already be merged (merge it now instead); refused otherwise.
 */
export type AutoMergeResult = 'enabled' | 'not_allowed' | 'clean' | 'failed';

export interface IssueQuery {
  state: 'open' | 'closed' | 'all';
  /** All of these labels (GitHub's `labels` filter is an AND). */
  labels?: string[];
  creator?: string;
  /** Only issues updated at or after this ISO time. */
  since?: string;
  sort?: 'created' | 'updated';
  direction?: 'asc' | 'desc';
  /** At most this many (default: all, up to 500). */
  limit?: number;
}

export interface GitHub {
  readonly repo: string;
  listCommits(branch: string, count: number): Promise<Commit[]>;
  listIssues(query: IssueQuery): Promise<Issue[]>;
  getIssue(number: number): Promise<Issue>;
  listComments(number: number): Promise<Comment[]>;
  createIssue(input: { title: string; body: string; labels: string[] }): Promise<Issue>;
  createComment(number: number, body: string): Promise<Comment>;
  addLabels(number: number, labels: string[]): Promise<void>;
  removeLabel(number: number, label: string): Promise<void>;
  closeIssue(number: number, reason: 'completed' | 'not_planned'): Promise<void>;
  /** A file's text at a ref, or null if there is none. */
  getFile(path: string, ref: string): Promise<string | null>;
  /** The names of the files in a folder at a ref ([] if there is none). */
  listDirectory(path: string, ref: string): Promise<string[]>;
  /** Every file in a commit (or a branch's head), read in one call; `truncated` if GitHub cut it. */
  getTree(ref: string): Promise<{ entries: TreeEntry[]; truncated: boolean }>;
  /** A blob's bytes, by its hash (from `getTree`). */
  getBlob(sha: string): Promise<Uint8Array>;
  /** Open pull requests; closed: the 100 most recently updated. */
  listPulls(state: 'open' | 'closed'): Promise<Pull[]>;
  getPull(number: number): Promise<PullDetail>;
  /** The paths a pull request changes (up to 500). */
  listPullFiles(number: number): Promise<string[]>;
  /** A commit's check runs, or null when they cannot be read (no Checks permission). */
  listChecks(sha: string): Promise<CheckRun[] | null>;
  /** A branch's head commit, or null if there is no such branch. */
  branchSha(branch: string): Promise<string | null>;
  /** The branches whose names start with a prefix, with their head commits. */
  listBranches(prefix: string): Promise<Branch[]>;
  /**
   * How `head` stands to `base`: the commits it is ahead and behind, and the files that differ
   * (up to 300). `behind` 0 means everything in `base` is in `head`.
   */
  compare(base: string, head: string): Promise<Comparison>;
  /**
   * Claims a session: creates its branch `claude/session-<id>` at a commit. False when the
   * branch is already there (someone claimed it first). Only session branches.
   */
  claimBranch(branch: string, sha: string): Promise<boolean>;
  /**
   * A new commit on top of `parent` that changes one file, on no branch yet. Only the files in
   * WRITABLE_FILES: anything else is refused before GitHub is asked.
   */
  commitFile(input: {
    parent: string;
    path: string;
    content: string;
    message: string;
  }): Promise<string>;
  /** Creates a branch at a commit, or moves one there (force). Only the app's own `steer/`. */
  setBranch(branch: string, sha: string, mode: 'create' | 'move'): Promise<void>;
  /** Deletes a branch (gone already is fine). Only `steer/…` and a session's branch. */
  deleteBranch(branch: string): Promise<void>;
  createPull(input: { title: string; body: string; head: string; base: string }): Promise<Pull>;
  updatePull(number: number, input: { title: string; body: string }): Promise<void>;
  closePull(number: number): Promise<void>;
  /** Merges at `sha` (GitHub refuses if the head moved since). */
  mergePull(number: number, input: { method: 'merge' | 'squash'; sha: string }): Promise<void>;
  /** Turns on auto-merge (squash): GraphQL's enablePullRequestAutoMerge, the one GraphQL call. */
  enableAutoMerge(nodeId: string): Promise<AutoMergeResult>;
  /**
   * Starts the failed jobs of a commit's failed GitHub Actions checks again (GitHub's
   * rerun-failed-jobs, once per workflow run). The number of workflow runs started again: 0
   * when no failed check is an Actions run of this repository.
   */
  rerunFailedChecks(sha: string): Promise<number>;
}

/** The only files the app ever writes. */
export const WRITABLE_FILES: readonly string[] = ['steering/config.json'];
/** The app's own branches: the only ones it creates or moves. */
export const OWN_BRANCH_PREFIX = 'steer/';
/** A session's branch, `claude/session-<id>`: the app creates it as its claim on the session. */
export const SESSION_BRANCH_PREFIX = 'claude/session-';
const SESSION_BRANCH_RE = /^claude\/session-\d{4}-\d{2}-\d{2}-\d{4}$/;
/** The branches it may delete: its own, and a session's (or an old night's) once done with. */
const DELETABLE_PREFIXES = [OWN_BRANCH_PREFIX, SESSION_BRANCH_PREFIX, 'claude/nightly-'];

/** A write the app never makes, refused before GitHub is asked. */
export class WriteRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WriteRefused';
  }
}

const BRANCH_RE = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;

/** Throws unless the app may write this file. */
export function assertWritableFile(path: string): void {
  if (!WRITABLE_FILES.includes(path)) {
    throw new WriteRefused(`The app writes only ${WRITABLE_FILES.join(', ')}, not ${path}.`);
  }
}

/** Throws unless the branch is one of the app's own (`steer/…`). */
export function assertOwnBranch(branch: string): void {
  if (!BRANCH_RE.test(branch) || branch.includes('..') || !branch.startsWith(OWN_BRANCH_PREFIX)) {
    throw new WriteRefused(`The app moves only its own ${OWN_BRANCH_PREFIX}… branches.`);
  }
}

/** Throws unless the branch is a session's claim, `claude/session-YYYY-MM-DD-HHMM`. */
export function assertSessionBranch(branch: string): void {
  if (!SESSION_BRANCH_RE.test(branch)) {
    throw new WriteRefused(`The app claims only ${SESSION_BRANCH_PREFIX}<id> branches.`);
  }
}

/** Throws unless the app may delete the branch. */
export function assertDeletableBranch(branch: string): void {
  if (
    !BRANCH_RE.test(branch) ||
    branch.includes('..') ||
    !DELETABLE_PREFIXES.some((p) => branch.startsWith(p))
  ) {
    throw new WriteRefused('The app deletes only its own branches and sessions’ branches.');
  }
}

/**
 * The workflow run an Actions check belongs to, from its link
 * (`https://github.com/<repo>/actions/runs/<id>/job/<job>`), or null when the link is not one
 * of this repository's runs.
 */
export function actionsRunId(url: string, repo: string): number | null {
  const prefix = `https://github.com/${repo.toLowerCase()}/actions/runs/`;
  if (!url.toLowerCase().startsWith(prefix)) return null;
  const id = /^(\d{1,15})(?:[/?#]|$)/.exec(url.slice(prefix.length))?.[1];
  return id === undefined ? null : Number(id);
}

/** GraphQL's refusal, classified without quoting GitHub's message (it may echo the request). */
export function classifyAutoMergeErrors(messages: readonly string[]): AutoMergeResult {
  const all = messages.join('\n');
  if (/not allowed|isn't allowed|is not enabled|auto-merge is disabled/i.test(all)) {
    return 'not_allowed';
  }
  if (/clean status|already mergeable|can be merged/i.test(all)) return 'clean';
  return 'failed';
}

/** A failed GitHub call: method, path and status, never a header or the token. */
export class GitHubError extends Error {
  constructor(
    readonly method: string,
    readonly path: string,
    readonly status: number,
  ) {
    super(`GitHub answered ${status} to ${method} ${path}`);
    this.name = 'GitHubError';
  }
}

/** Not found (404) is an answer, not a failure, for the few calls that expect it. */
export function isNotFound(err: unknown): boolean {
  return err instanceof GitHubError && err.status === 404;
}

export interface RestOptions {
  repo: string;
  /** Gives the credential for each call: the fine-grained token now, an App's token later. */
  token: () => Promise<string>;
  /** https://api.github.com unless a test points it at a fake. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function isRepoName(repo: string): boolean {
  return REPO_RE.test(repo);
}

interface RawLabel {
  name?: unknown;
}

interface RawIssue {
  number: number;
  title: string;
  body: string | null;
  state: string;
  labels: (RawLabel | string)[];
  user: { login: string } | null;
  created_at: string;
  closed_at: string | null;
  html_url: string;
  comments: number;
  pull_request?: unknown;
}

interface RawComment {
  id: number;
  user: { login: string } | null;
  body: string | null;
  created_at: string;
  html_url: string;
}

function toIssue(raw: RawIssue): Issue {
  return {
    number: raw.number,
    title: raw.title,
    body: raw.body ?? '',
    state: raw.state === 'closed' ? 'closed' : 'open',
    labels: raw.labels
      .map((l) => (typeof l === 'string' ? l : typeof l.name === 'string' ? l.name : ''))
      .filter((l) => l !== ''),
    author: raw.user?.login ?? '',
    createdAt: raw.created_at,
    closedAt: raw.closed_at,
    url: raw.html_url,
    comments: raw.comments,
    isPull: raw.pull_request !== undefined && raw.pull_request !== null,
  };
}

function toComment(raw: RawComment): Comment {
  return {
    id: raw.id,
    author: raw.user?.login ?? '',
    body: raw.body ?? '',
    createdAt: raw.created_at,
    url: raw.html_url,
  };
}

interface RawPull {
  number: number;
  title: string;
  html_url: string;
  head: { ref: string; sha: string };
  base: { ref: string };
  body: string | null;
  node_id: string;
  draft?: boolean;
  state: string;
  auto_merge: unknown;
  created_at: string;
  closed_at: string | null;
  merged_at: string | null;
  merged?: boolean;
  mergeable?: boolean | null;
  mergeable_state?: string;
}

function toPull(raw: RawPull): Pull {
  return {
    number: raw.number,
    title: raw.title,
    url: raw.html_url,
    head: raw.head.ref,
    headSha: raw.head.sha,
    base: raw.base.ref,
    body: raw.body ?? '',
    nodeId: raw.node_id,
    draft: raw.draft === true,
    state: raw.state === 'closed' ? 'closed' : 'open',
    autoMerge: raw.auto_merge !== null && raw.auto_merge !== undefined,
    createdAt: raw.created_at,
    closedAt: raw.closed_at,
    mergedAt: raw.merged_at,
  };
}

const PAGE = 100;
const MAX_PAGES = 5;

export function createRestGitHub(options: RestOptions): GitHub {
  const { repo } = options;
  if (!isRepoName(repo)) throw new Error('STEERING_REPO is not "owner/name"');
  const base = (options.baseUrl ?? 'https://api.github.com').replace(/\/$/, '');
  const doFetch = options.fetch ?? fetch;
  const repoPath = `/repos/${repo}`;

  async function call(
    method: string,
    path: string,
    body?: unknown,
    accept = 'application/vnd.github+json',
  ): Promise<Response> {
    const headers: Record<string, string> = {
      accept,
      authorization: `Bearer ${await options.token()}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'iot-steering',
    };
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, init);
    } catch {
      // The cause may quote the request; say only what failed.
      throw new GitHubError(method, path, 0);
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new GitHubError(method, path, res.status);
    }
    return res;
  }

  async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await call(method, path, body);
    return (await res.json()) as T;
  }

  async function paged<T>(path: string, limit = PAGE * MAX_PAGES): Promise<T[]> {
    const out: T[] = [];
    const sep = path.includes('?') ? '&' : '?';
    for (let page = 1; page <= MAX_PAGES && out.length < limit; page++) {
      const items = await json<T[]>('GET', `${path}${sep}per_page=${PAGE}&page=${page}`);
      out.push(...items);
      if (items.length < PAGE) break;
    }
    return out.slice(0, limit);
  }

  const enc = encodeURIComponent;
  const refPath = (branch: string) => branch.split('/').map(enc).join('/');

  return {
    repo,

    async listCommits(branch, count) {
      const raw = await json<
        { sha: string; commit: { message: string; committer: { date: string } | null } }[]
      >('GET', `${repoPath}/commits?sha=${enc(branch)}&per_page=${Math.min(count, PAGE)}`);
      return raw.map((c) => ({
        sha: c.sha,
        date: c.commit.committer?.date ?? '',
        message: c.commit.message,
      }));
    },

    async listIssues(query) {
      const params = new URLSearchParams({ state: query.state });
      if (query.labels && query.labels.length > 0) params.set('labels', query.labels.join(','));
      if (query.creator !== undefined) params.set('creator', query.creator);
      if (query.since !== undefined) params.set('since', query.since);
      if (query.sort !== undefined) params.set('sort', query.sort);
      if (query.direction !== undefined) params.set('direction', query.direction);
      const raw = await paged<RawIssue>(`${repoPath}/issues?${params.toString()}`, query.limit);
      return raw.map(toIssue);
    },

    async getIssue(number) {
      return toIssue(await json<RawIssue>('GET', `${repoPath}/issues/${number}`));
    },

    async listComments(number) {
      const raw = await paged<RawComment>(`${repoPath}/issues/${number}/comments`);
      return raw.map(toComment);
    },

    async createIssue(input) {
      return toIssue(await json<RawIssue>('POST', `${repoPath}/issues`, input));
    },

    async createComment(number, body) {
      return toComment(
        await json<RawComment>('POST', `${repoPath}/issues/${number}/comments`, { body }),
      );
    },

    async addLabels(number, labels) {
      await call('POST', `${repoPath}/issues/${number}/labels`, { labels });
    },

    async removeLabel(number, label) {
      try {
        await call('DELETE', `${repoPath}/issues/${number}/labels/${enc(label)}`);
      } catch (err) {
        if (!isNotFound(err)) throw err; // already gone
      }
    },

    async closeIssue(number, reason) {
      await call('PATCH', `${repoPath}/issues/${number}`, {
        state: 'closed',
        state_reason: reason,
      });
    },

    async getFile(path, ref) {
      try {
        const res = await call(
          'GET',
          `${repoPath}/contents/${path.split('/').map(enc).join('/')}?ref=${enc(ref)}`,
          undefined,
          'application/vnd.github.raw+json',
        );
        return await res.text();
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },

    async listDirectory(path, ref) {
      try {
        const raw = await json<{ name: string; type: string }[]>(
          'GET',
          `${repoPath}/contents/${path.split('/').map(enc).join('/')}?ref=${enc(ref)}`,
        );
        return Array.isArray(raw) ? raw.filter((e) => e.type === 'file').map((e) => e.name) : [];
      } catch (err) {
        if (isNotFound(err)) return [];
        throw err;
      }
    },

    async getTree(ref) {
      const raw = await json<{
        tree: { path: string; type: string; sha: string; size?: number }[];
        truncated?: boolean;
      }>('GET', `${repoPath}/git/trees/${refPath(ref)}?recursive=1`);
      return {
        entries: raw.tree
          .filter((e) => e.type === 'blob')
          .map((e) => ({ path: e.path, sha: e.sha, size: e.size ?? 0 })),
        truncated: raw.truncated === true,
      };
    },

    async getBlob(sha) {
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new GitHubError('GET', '/git/blobs', 404);
      const res = await call(
        'GET',
        `${repoPath}/git/blobs/${sha}`,
        undefined,
        'application/vnd.github.raw+json',
      );
      return new Uint8Array(await res.arrayBuffer());
    },

    async listPulls(state) {
      const raw =
        state === 'open'
          ? await paged<RawPull>(`${repoPath}/pulls?state=open`)
          : await json<RawPull[]>(
              'GET',
              `${repoPath}/pulls?state=closed&sort=updated&direction=desc&per_page=${PAGE}`,
            );
      return raw.map(toPull);
    },

    async getPull(number) {
      const raw = await json<RawPull>('GET', `${repoPath}/pulls/${number}`);
      return {
        ...toPull(raw),
        merged: raw.merged === true,
        mergeable: typeof raw.mergeable === 'boolean' ? raw.mergeable : null,
        mergeableState: raw.mergeable_state ?? 'unknown',
      };
    },

    async listPullFiles(number) {
      const raw = await paged<{ filename: string }>(`${repoPath}/pulls/${number}/files`);
      return raw.map((f) => f.filename);
    },

    async listChecks(sha) {
      try {
        const raw = await json<{
          check_runs: {
            name: string;
            status: string;
            conclusion: string | null;
            html_url: string | null;
          }[];
        }>('GET', `${repoPath}/commits/${enc(sha)}/check-runs?per_page=100`);
        return raw.check_runs.map((r) => ({
          name: r.name,
          state: checkState(r),
          url: r.html_url ?? '',
        }));
      } catch (err) {
        // The token may lack the optional Checks permission: "unknown", not a failed tab.
        if (err instanceof GitHubError) return null;
        throw err;
      }
    },

    async rerunFailedChecks(sha) {
      const raw = await json<{
        check_runs: {
          status: string;
          conclusion: string | null;
          details_url: string | null;
          html_url: string | null;
          app: { slug?: string } | null;
        }[];
      }>('GET', `${repoPath}/commits/${enc(sha)}/check-runs?per_page=100`);
      const ids = new Set<number>();
      for (const r of raw.check_runs) {
        if (checkState(r) !== 'failure' || r.app?.slug !== 'github-actions') continue;
        const id = actionsRunId(r.details_url ?? r.html_url ?? '', repo);
        if (id !== null) ids.add(id);
      }
      for (const id of ids) {
        await call('POST', `${repoPath}/actions/runs/${id}/rerun-failed-jobs`, {});
      }
      return ids.size;
    },

    async branchSha(branch) {
      try {
        const raw = await json<{ object: { sha: string } }>(
          'GET',
          `${repoPath}/git/ref/heads/${refPath(branch)}`,
        );
        return raw.object.sha;
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },

    async listBranches(prefix) {
      const raw = await paged<{ ref: string; object: { sha: string } }>(
        `${repoPath}/git/matching-refs/heads/${refPath(prefix)}`,
      );
      return raw.map((r) => ({ name: r.ref.replace(/^refs\/heads\//, ''), sha: r.object.sha }));
    },

    async compare(base, head) {
      const raw = await json<{
        ahead_by: number;
        behind_by: number;
        files?: { filename: string }[];
      }>('GET', `${repoPath}/compare/${enc(base)}...${enc(head)}?per_page=1`);
      return {
        ahead: raw.ahead_by,
        behind: raw.behind_by,
        files: (raw.files ?? []).map((f) => f.filename),
      };
    },

    async claimBranch(branch, sha) {
      assertSessionBranch(branch);
      try {
        await call('POST', `${repoPath}/git/refs`, { ref: `refs/heads/${branch}`, sha });
        return true;
      } catch (err) {
        // 422: the reference already exists.
        if (err instanceof GitHubError && err.status === 422) return false;
        throw err;
      }
    },

    async commitFile({ parent, path, content, message }) {
      assertWritableFile(path);
      const base = await json<{ tree: { sha: string } }>(
        'GET',
        `${repoPath}/git/commits/${enc(parent)}`,
      );
      const tree = await json<{ sha: string }>('POST', `${repoPath}/git/trees`, {
        base_tree: base.tree.sha,
        tree: [{ path, mode: '100644', type: 'blob', content }],
      });
      const commit = await json<{ sha: string }>('POST', `${repoPath}/git/commits`, {
        message,
        tree: tree.sha,
        parents: [parent],
      });
      return commit.sha;
    },

    async setBranch(branch, sha, mode) {
      assertOwnBranch(branch);
      if (mode === 'create') {
        await call('POST', `${repoPath}/git/refs`, { ref: `refs/heads/${branch}`, sha });
      } else {
        await call('PATCH', `${repoPath}/git/refs/heads/${refPath(branch)}`, { sha, force: true });
      }
    },

    async deleteBranch(branch) {
      assertDeletableBranch(branch);
      try {
        await call('DELETE', `${repoPath}/git/refs/heads/${refPath(branch)}`);
      } catch (err) {
        // 404 or 422: already gone.
        if (!(err instanceof GitHubError && (err.status === 404 || err.status === 422))) throw err;
      }
    },

    async createPull(input) {
      return toPull(await json<RawPull>('POST', `${repoPath}/pulls`, input));
    },

    async updatePull(number, input) {
      await call('PATCH', `${repoPath}/pulls/${number}`, input);
    },

    async closePull(number) {
      await call('PATCH', `${repoPath}/pulls/${number}`, { state: 'closed' });
    },

    async mergePull(number, { method, sha }) {
      await call('PUT', `${repoPath}/pulls/${number}/merge`, { merge_method: method, sha });
    },

    async enableAutoMerge(nodeId) {
      const res = await json<{ data?: unknown; errors?: { message?: unknown }[] }>(
        'POST',
        '/graphql',
        {
          query:
            'mutation($id: ID!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: SQUASH }) { pullRequest { number } } }',
          variables: { id: nodeId },
        },
      );
      const errors = res.errors ?? [];
      if (errors.length === 0) return 'enabled';
      return classifyAutoMergeErrors(
        errors.map((e) => (typeof e.message === 'string' ? e.message : '')),
      );
    },
  };
}

/** One run's state: success, failure, still running, or skipped (neutral and skipped). */
export function checkState(run: { status: string; conclusion: string | null }): CheckRun['state'] {
  if (run.status !== 'completed' || run.conclusion === null) return 'pending';
  if (run.conclusion === 'success') return 'success';
  if (run.conclusion === 'skipped' || run.conclusion === 'neutral') return 'skipped';
  return 'failure';
}

/** One state for a list of check runs (null: they could not be read). */
export function combineRuns(runs: readonly CheckRun[] | null): ChecksState {
  if (runs === null || runs.length === 0) return 'unknown';
  if (runs.some((r) => r.state === 'failure')) return 'failure';
  if (runs.some((r) => r.state === 'pending')) return 'pending';
  return 'success';
}

/** One state for a commit's raw check runs: any failure fails, anything running is pending. */
export function combineChecks(runs: { status: string; conclusion: string | null }[]): ChecksState {
  return combineRuns(runs.map((r) => ({ name: '', url: '', state: checkState(r) })));
}
