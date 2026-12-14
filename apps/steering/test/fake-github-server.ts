/**
 * A fake GitHub REST API on a local port, backed by the demo fixtures, for testing the real
 * client (github.ts) end to end. It records every request and, on purpose, echoes the
 * Authorization header in its error bodies, so a leak of the token would show.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createMemoryGitHub, type MemorySeed } from '../src/server/fixtures.js';
import { GitHubError, type Comment, type Issue, type Pull } from '../src/server/github.js';

export interface Recorded {
  method: string;
  url: string;
  auth: string | undefined;
  accept: string | undefined;
  body: unknown;
}

export interface FakeServer {
  url: string;
  requests: Recorded[];
  close: () => Promise<void>;
  gh: ReturnType<typeof createMemoryGitHub>;
}

/** Issues whose reads fail with a 500 that quotes the request's credentials. */
export const BROKEN_ISSUE = 666;

function rawIssue(i: Issue) {
  return {
    number: i.number,
    title: i.title,
    body: i.body,
    state: i.state,
    labels: i.labels.map((name) => ({ name })),
    user: { login: i.author },
    created_at: i.createdAt,
    closed_at: i.closedAt,
    html_url: i.url,
    comments: i.comments,
    ...(i.isPull ? { pull_request: { url: 'x' } } : {}),
  };
}

function rawComment(c: Comment) {
  return {
    id: c.id,
    user: { login: c.author },
    body: c.body,
    created_at: c.createdAt,
    html_url: c.url,
  };
}

function rawPull(p: Pull) {
  return {
    number: p.number,
    title: p.title,
    html_url: p.url,
    head: { ref: p.head, sha: p.headSha },
    base: { ref: p.base },
    body: p.body,
    node_id: p.nodeId,
    draft: p.draft,
    state: p.state,
    auto_merge: p.autoMerge ? { merge_method: 'squash' } : null,
    created_at: p.createdAt,
    closed_at: p.closedAt,
    merged_at: p.mergedAt,
  };
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text === '' ? undefined : (JSON.parse(text) as unknown);
}

export async function startFakeGitHub(
  seed: MemorySeed,
  token: string,
  now: () => Date,
): Promise<FakeServer> {
  const gh = createMemoryGitHub(seed, now);
  const requests: Recorded[] = [];
  const repo = `/repos/${seed.repo}`;
  const trees: { id: string; parent: string; entries: { path: string; content: string }[] }[] = [];

  const server: Server = createServer((req, res) => {
    void (async () => {
      const body = await readBody(req);
      const url = new URL(req.url ?? '/', 'http://x');
      requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        auth: req.headers.authorization,
        accept: req.headers.accept,
        body,
      });
      const send = (status: number, data: unknown, type = 'application/json'): true => {
        res.writeHead(status, { 'content-type': type });
        res.end(typeof data === 'string' ? data : JSON.stringify(data));
        return true;
      };
      const echo = (status: number): true =>
        send(status, {
          message: `Bad credentials: ${req.headers.authorization ?? ''}`,
          documentation_url: 'x',
        });
      if (req.headers.authorization !== `Bearer ${token}`) return echo(401);
      const p = url.pathname;
      const q = url.searchParams;
      const m = (re: RegExp) => re.exec(p);
      let r: RegExpExecArray | null;
      try {
        if (req.method === 'GET' && p === `${repo}/commits`) {
          const list = await gh.listCommits(q.get('sha') ?? '', Number(q.get('per_page') ?? 30));
          return send(
            200,
            list.map((c) => ({
              sha: c.sha,
              commit: { message: c.message, committer: { date: c.date } },
            })),
          );
        }
        if (req.method === 'GET' && p === `${repo}/issues`) {
          const page = Number(q.get('page') ?? 1);
          const per = Number(q.get('per_page') ?? 30);
          const labels = q.get('labels');
          const creator = q.get('creator');
          const since = q.get('since');
          const all = await gh.listIssues({
            state: (q.get('state') ?? 'open') as 'open' | 'closed' | 'all',
            ...(labels === null ? {} : { labels: labels.split(',') }),
            ...(creator === null ? {} : { creator }),
            ...(since === null ? {} : { since }),
          });
          return send(200, all.slice((page - 1) * per, page * per).map(rawIssue));
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/issues\/(\d+)$/))) {
          const n = Number(r[1]);
          if (n === BROKEN_ISSUE) return echo(500);
          if (req.method === 'GET') return send(200, rawIssue(await gh.getIssue(n)));
          if (req.method === 'PATCH') {
            await gh.closeIssue(n, 'completed');
            return send(200, rawIssue(await gh.getIssue(n)));
          }
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/issues\/(\d+)\/comments$/))) {
          const n = Number(r[1]);
          if (req.method === 'GET') {
            const page = Number(q.get('page') ?? 1);
            if (page > 1) return send(200, []);
            return send(200, (await gh.listComments(n)).map(rawComment));
          }
          if (req.method === 'POST') {
            return send(
              201,
              rawComment(await gh.createComment(n, (body as { body: string }).body)),
            );
          }
        }
        if (req.method === 'POST' && p === `${repo}/issues`) {
          return send(
            201,
            rawIssue(
              await gh.createIssue(body as { title: string; body: string; labels: string[] }),
            ),
          );
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/issues\/(\d+)\/labels$/)) && req.method === 'POST') {
          await gh.addLabels(Number(r[1]), (body as { labels: string[] }).labels);
          return send(200, []);
        }
        if (
          (r = m(/^\/repos\/[^/]+\/[^/]+\/issues\/(\d+)\/labels\/(.+)$/)) &&
          req.method === 'DELETE'
        ) {
          const n = Number(r[1]);
          const label = decodeURIComponent(r[2] ?? '');
          if (!(await gh.getIssue(n)).labels.includes(label))
            return send(404, { message: 'Label does not exist' });
          await gh.removeLabel(n, label);
          return send(200, []);
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/git\/trees\/(.+)$/)) && req.method === 'GET') {
          const tree = await gh.getTree(decodeURIComponent(r[1] ?? ''));
          return send(200, {
            tree: tree.entries.map((e) => ({ ...e, type: 'blob' })),
            truncated: tree.truncated,
          });
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/git\/blobs\/([0-9a-f]+)$/)) && req.method === 'GET') {
          const bytes = await gh.getBlob(r[1] ?? '');
          res.writeHead(200, { 'content-type': 'application/octet-stream' });
          res.end(Buffer.from(bytes));
          return true;
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/contents\/(.+)$/)) && req.method === 'GET') {
          const path = decodeURIComponent(r[1] ?? '');
          if (req.headers.accept === 'application/vnd.github.raw+json') {
            const text = await gh.getFile(path, q.get('ref') ?? '');
            return text === null
              ? send(404, { message: 'Not Found' })
              : send(200, text, 'text/plain');
          }
          const names = await gh.listDirectory(path, q.get('ref') ?? '');
          return names.length === 0
            ? send(404, { message: 'Not Found' })
            : send(
                200,
                names.map((name) => ({ name, type: 'file' })),
              );
        }
        if (req.method === 'GET' && p === `${repo}/pulls`) {
          const state = q.get('state') === 'closed' ? 'closed' : 'open';
          if (Number(q.get('page') ?? 1) > 1) return send(200, []);
          return send(200, (await gh.listPulls(state)).map(rawPull));
        }
        if (req.method === 'POST' && p === `${repo}/pulls`) {
          const b = body as { title: string; body: string; head: string; base: string };
          return send(201, rawPull(await gh.createPull(b)));
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/pulls\/(\d+)$/))) {
          const n = Number(r[1]);
          if (req.method === 'GET') {
            const d = await gh.getPull(n);
            return send(200, {
              ...rawPull(d),
              merged: d.merged,
              mergeable: d.mergeable,
              mergeable_state: d.mergeableState,
            });
          }
          if (req.method === 'PATCH') {
            const b = body as { state?: string; title?: string; body?: string };
            if (b.state === 'closed') await gh.closePull(n);
            else await gh.updatePull(n, { title: b.title ?? '', body: b.body ?? '' });
            return send(200, rawPull(await gh.getPull(n)));
          }
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/pulls\/(\d+)\/files$/)) && req.method === 'GET') {
          if (Number(q.get('page') ?? 1) > 1) return send(200, []);
          return send(
            200,
            (await gh.listPullFiles(Number(r[1]))).map((filename) => ({ filename })),
          );
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/pulls\/(\d+)\/merge$/)) && req.method === 'PUT') {
          const b = body as { merge_method: 'merge' | 'squash'; sha: string };
          try {
            await gh.mergePull(Number(r[1]), { method: b.merge_method, sha: b.sha });
          } catch (err) {
            return send((err as { status?: number }).status ?? 500, { message: 'Not mergeable' });
          }
          return send(200, { merged: true });
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/git\/ref\/heads\/(.+)$/)) && req.method === 'GET') {
          const sha = await gh.branchSha(decodeURIComponent(r[1] ?? ''));
          return sha === null
            ? send(404, { message: 'Not Found' })
            : send(200, { object: { sha } });
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/git\/commits\/([^/]+)$/)) && req.method === 'GET') {
          return send(200, { sha: r[1], tree: { sha: `tree-${r[1] ?? ''}` } });
        }
        if (req.method === 'POST' && p === `${repo}/git/trees`) {
          const b = body as { base_tree: string; tree: { path: string; content: string }[] };
          const id = `newtree-${String(trees.length)}`;
          trees.push({ id, parent: b.base_tree.replace(/^tree-/, ''), entries: b.tree });
          return send(201, { sha: id });
        }
        if (req.method === 'POST' && p === `${repo}/git/commits`) {
          const b = body as { message: string; tree: string; parents: string[] };
          const tree = trees.find((t) => t.id === b.tree);
          const entry = tree?.entries[0];
          if (tree === undefined || entry === undefined) return send(422, { message: 'Bad tree' });
          const sha = await gh.commitFile({
            parent: b.parents[0] ?? '',
            path: entry.path,
            content: entry.content,
            message: b.message,
          });
          return send(201, { sha });
        }
        if (req.method === 'POST' && p === `${repo}/git/refs`) {
          const b = body as { ref: string; sha: string };
          const branch = b.ref.replace(/^refs\/heads\//, '');
          if (branch.startsWith('claude/session-')) {
            return (await gh.claimBranch(branch, b.sha))
              ? send(201, { ref: b.ref })
              : send(422, { message: 'Reference already exists' });
          }
          await gh.setBranch(branch, b.sha, 'create');
          return send(201, { ref: b.ref });
        }
        if (
          (r = m(/^\/repos\/[^/]+\/[^/]+\/git\/matching-refs\/heads\/(.+)$/)) &&
          req.method === 'GET'
        ) {
          if (Number(q.get('page') ?? 1) > 1) return send(200, []);
          const list = await gh.listBranches(decodeURIComponent(r[1] ?? ''));
          return send(
            200,
            list.map((b) => ({ ref: `refs/heads/${b.name}`, object: { sha: b.sha } })),
          );
        }
        if (
          (r = m(/^\/repos\/[^/]+\/[^/]+\/compare\/([^/.]+)\.\.\.([^/.]+)$/)) &&
          req.method === 'GET'
        ) {
          const c = await gh.compare(r[1] ?? '', r[2] ?? '');
          return send(200, {
            ahead_by: c.ahead,
            behind_by: c.behind,
            files: c.files.map((filename) => ({ filename })),
          });
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/git\/refs\/heads\/(.+)$/))) {
          const branch = decodeURIComponent(r[1] ?? '');
          if (req.method === 'PATCH') {
            await gh.setBranch(branch, (body as { sha: string }).sha, 'move');
            return send(200, {});
          }
          if (req.method === 'DELETE') {
            if ((await gh.branchSha(branch)) === null)
              return send(422, { message: 'Reference does not exist' });
            await gh.deleteBranch(branch);
            res.writeHead(204);
            res.end();
            return true;
          }
        }
        if (req.method === 'POST' && p === '/graphql') {
          const b = body as { variables: { id: string } };
          const result = await gh.enableAutoMerge(b.variables.id);
          if (result === 'enabled') {
            return send(200, {
              data: { enablePullRequestAutoMerge: { pullRequest: { number: 1 } } },
            });
          }
          // GitHub's own wording, and, on purpose, the credentials (a leak would show).
          const message =
            result === 'not_allowed'
              ? `Pull request Auto merge is not allowed for this repository (${req.headers.authorization ?? ''})`
              : result === 'clean'
                ? 'Pull request Pull request is in clean status'
                : 'Something else';
          return send(200, { data: { enablePullRequestAutoMerge: null }, errors: [{ message }] });
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/commits\/([^/]+)\/check-runs$/))) {
          // Like a token without the optional Checks permission, quoting the credentials.
          if (/^0+$/.test(r[1] ?? '')) return echo(403);
          const runs = (await gh.listChecks(r[1] ?? '')) ?? [];
          return send(200, {
            total_count: runs.length,
            check_runs: runs.map((c) => ({
              name: c.name,
              status: c.state === 'pending' ? 'in_progress' : 'completed',
              conclusion: c.state === 'pending' ? null : c.state,
              html_url: c.url,
              details_url: c.url,
              app: { slug: c.url.includes('/actions/runs/') ? 'github-actions' : 'other-app' },
            })),
          });
        }
        if (
          req.method === 'POST' &&
          (r = m(/^\/repos\/[^/]+\/[^/]+\/actions\/runs\/(\d+)\/rerun-failed-jobs$/))
        ) {
          if (!gh.rerunRun(Number(r[1]))) return send(404, { message: 'Not Found' });
          return send(201, {});
        }
        return send(404, { message: 'Not Found' });
      } catch (err) {
        const status = err instanceof GitHubError && err.status > 0 ? err.status : 404;
        return send(status, { message: 'Failed' });
      }
    })();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    gh,
    close: () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
  };
}
