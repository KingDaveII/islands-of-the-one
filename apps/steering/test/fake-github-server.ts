/**
 * A fake GitHub REST API on a local port, backed by the demo fixtures, for testing the real
 * client (github.ts) end to end. It records every request and, on purpose, echoes the
 * Authorization header in its error bodies, so a leak of the token would show.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createMemoryGitHub, type MemorySeed } from '../src/server/fixtures.js';
import type { Comment, Issue } from '../src/server/github.js';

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
          return send(
            200,
            (await gh.listOpenPulls()).map((pr) => ({
              number: pr.number,
              title: pr.title,
              html_url: pr.url,
              head: { ref: pr.head, sha: pr.headSha },
              draft: pr.draft,
              created_at: pr.createdAt,
            })),
          );
        }
        if ((r = m(/^\/repos\/[^/]+\/[^/]+\/commits\/([^/]+)\/check-runs$/))) {
          // Like a token without the optional Checks permission, quoting the credentials.
          if (r[1]?.startsWith('0000')) return echo(403);
          const state = await gh.checksState(r[1] ?? '');
          const runs =
            state === 'unknown'
              ? []
              : [{ status: 'completed', conclusion: state === 'success' ? 'success' : 'failure' }];
          return send(200, { total_count: runs.length, check_runs: runs });
        }
        return send(404, { message: 'Not Found' });
      } catch {
        return send(404, { message: 'Not Found' });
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
