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
  draft: boolean;
  createdAt: string;
}

export type ChecksState = 'success' | 'failure' | 'pending' | 'unknown';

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
  listOpenPulls(): Promise<Pull[]>;
  checksState(sha: string): Promise<ChecksState>;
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

    async listOpenPulls() {
      const raw = await paged<{
        number: number;
        title: string;
        html_url: string;
        head: { ref: string; sha: string };
        draft?: boolean;
        created_at: string;
      }>(`${repoPath}/pulls?state=open`);
      return raw.map((p) => ({
        number: p.number,
        title: p.title,
        url: p.html_url,
        head: p.head.ref,
        headSha: p.head.sha,
        draft: p.draft === true,
        createdAt: p.created_at,
      }));
    },

    async checksState(sha) {
      try {
        const raw = await json<{ check_runs: { status: string; conclusion: string | null }[] }>(
          'GET',
          `${repoPath}/commits/${enc(sha)}/check-runs?per_page=100`,
        );
        return combineChecks(raw.check_runs);
      } catch (err) {
        // The token may lack the optional Checks permission: say "unknown", not fail the tab.
        if (err instanceof GitHubError) return 'unknown';
        throw err;
      }
    },
  };
}

/** One state for a commit's check runs: any failure fails, anything running is pending. */
export function combineChecks(runs: { status: string; conclusion: string | null }[]): ChecksState {
  if (runs.length === 0) return 'unknown';
  const bad = ['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale'];
  if (runs.some((r) => r.conclusion !== null && bad.includes(r.conclusion))) return 'failure';
  if (runs.some((r) => r.status !== 'completed')) return 'pending';
  return 'success';
}
