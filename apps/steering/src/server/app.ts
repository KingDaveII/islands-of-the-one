/**
 * The steering server: the built client and a small JSON API under /api. It is the only thing
 * that talks to GitHub (through github.ts). No login in slice 1: it binds to localhost, refuses
 * any Host but localhost (a DNS-rebinding page cannot reach it) and, for every write, wants a
 * JSON body and an Origin matching the Host, like the game's API.
 */
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import {
  AREAS,
  HOW_BAD,
  KINDS,
  SCOPES,
  type ApiError,
  type Area,
  type CreatedResponse,
  type HowBad,
  type Kind,
  type MetaResponse,
  type OkResponse,
  type Scope,
} from '../shared/types.js';
import { buildRemarkBody, hasSignature, isBuild, remarkTitle } from './bodies.js';
import { withCache, type CachedGitHub } from './cache.js';
import { GitHubError, type GitHub, type Issue } from './github.js';
import { isTrusted, kindOf, LABEL, TRUSTED_AUTHOR } from './rules.js';
import * as views from './views.js';

export interface AppOptions {
  github: GitHub;
  /** No token: the in-memory fixtures stand in for GitHub. */
  demo: boolean;
  /** The built client (dist/client); omitted, only the API is served. */
  clientDir?: string;
  /** Host names besides localhost the server answers to (later: the WireGuard name). */
  allowedHosts?: readonly string[];
  now?: () => Date;
  cacheMs?: number;
  logger?: FastifyServerOptions['logger'];
}

export const LIMITS = { text: 20_000, where: 200, note: 500, answer: 10_000 } as const;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

class BadRequest extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** The request's Origin names the host it was sent to. */
export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined || host === undefined) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function hostName(host: string | undefined): string | null {
  if (host === undefined) return null;
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function body(req: FastifyRequest): Record<string, unknown> {
  if (!isObject(req.body)) throw new BadRequest('bad_body', 'The body must be a JSON object.');
  return req.body;
}

function text(
  b: Record<string, unknown>,
  key: string,
  max: number,
  { required = false, oneLine = false } = {},
): string {
  const v = b[key];
  if (v === undefined || v === null) {
    if (required) throw new BadRequest('bad_body', `${key} is required.`);
    return '';
  }
  if (typeof v !== 'string') throw new BadRequest('bad_body', `${key} must be text.`);
  let t = v.replace(/\r\n?/g, '\n').trim();
  if (oneLine) t = t.replace(/\s*\n\s*/g, ' ');
  if (required && t === '') throw new BadRequest('bad_body', `${key} is empty.`);
  if (t.length > max) throw new BadRequest('bad_body', `${key} is longer than ${max} characters.`);
  if (hasSignature(t)) {
    throw new BadRequest(
      'signature',
      'That line is the nightly producer’s signature; the app never posts it.',
    );
  }
  return t;
}

function oneOf<T extends string>(
  b: Record<string, unknown>,
  key: string,
  values: readonly T[],
  fallback: T,
): T {
  const v = b[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'string' || !(values as readonly string[]).includes(v)) {
    throw new BadRequest('bad_body', `${key} must be one of ${values.join(', ')}.`);
  }
  return v as T;
}

function issueNumber(req: FastifyRequest): number {
  const raw = (req.params as { n?: string }).n ?? '';
  if (!/^\d{1,9}$/.test(raw) || Number(raw) === 0)
    throw new BadRequest('bad_number', 'Not an issue number.');
  return Number(raw);
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/** The built client, read once into memory: a fixed set of paths, nothing resolved from a URL. */
function loadClient(dir: string): Map<string, { type: string; data: Buffer }> {
  const files = new Map<string, { type: string; data: Buffer }>();
  const walk = (sub: string): void => {
    for (const name of readdirSync(join(dir, sub))) {
      const rel = sub === '' ? name : `${sub}/${name}`;
      if (statSync(join(dir, rel)).isDirectory()) walk(rel);
      else {
        files.set(`/${rel}`, {
          type: CONTENT_TYPES[extname(name)] ?? 'application/octet-stream',
          data: readFileSync(join(dir, rel)),
        });
      }
    }
  };
  walk('');
  return files;
}

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
};

export function buildApp(options: AppOptions): FastifyInstance & { github: CachedGitHub } {
  const now = options.now ?? (() => new Date());
  const gh = withCache(options.github, options.cacheMs);
  const allowed = new Set([
    ...LOCAL_HOSTS,
    ...(options.allowedHosts ?? []).map((h) => h.toLowerCase()),
  ]);
  const client = options.clientDir === undefined ? null : loadClient(options.clientDir);

  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 64 * 1024 });

  app.addHook('onRequest', async (req, reply) => {
    const name = hostName(req.headers.host);
    if (name === null || !allowed.has(name)) {
      return reply.code(421).send({ error: 'host', message: 'Unknown host.' } satisfies ApiError);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (!sameOrigin(req.headers.origin, req.headers.host)) {
        return reply
          .code(403)
          .send({ error: 'origin', message: 'Cross-origin request refused.' } satisfies ApiError);
      }
      const media = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
      if (media !== 'application/json') {
        return reply
          .code(415)
          .send({ error: 'media', message: 'Send a JSON body.' } satisfies ApiError);
      }
    }
    return undefined;
  });

  app.addHook('onSend', async (req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    return payload;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof BadRequest) {
      return reply
        .code(err.status)
        .send({ error: err.code, message: err.message } satisfies ApiError);
    }
    if (err instanceof GitHubError) {
      req.log.warn(
        { status: err.status, method: err.method, path: err.path },
        'GitHub call failed',
      );
      const status = err.status === 404 ? 404 : 502;
      return reply.code(status).send({ error: 'github', message: err.message } satisfies ApiError);
    }
    const e = err as { statusCode?: number; message?: string };
    if (typeof e.statusCode === 'number' && e.statusCode >= 400 && e.statusCode < 500) {
      return reply
        .code(e.statusCode)
        .send({ error: 'bad_request', message: 'Bad request.' } satisfies ApiError);
    }
    req.log.error({ err: { name: err instanceof Error ? err.name : 'Error' } }, 'request failed');
    return reply
      .code(500)
      .send({ error: 'internal', message: 'Something went wrong.' } satisfies ApiError);
  });

  const ok = (): OkResponse => ({ ok: true });

  /** The issue as GitHub has it now (not cached), checked before any write to it. */
  async function target(
    n: number,
    kind: 'ticket' | 'task',
    check?: (i: Issue) => string | null,
  ): Promise<Issue> {
    let issue: Issue;
    try {
      issue = await gh.fresh.getIssue(n);
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) {
        throw new BadRequest('not_found', `There is no issue #${n}.`, 404);
      }
      throw err;
    }
    if (!isTrusted(issue)) throw new BadRequest('not_found', `#${n} is not listed here.`, 404);
    if (kindOf(issue) !== kind) throw new BadRequest('wrong_kind', `#${n} is not a ${kind}.`, 409);
    if (issue.state !== 'open') throw new BadRequest('closed', `#${n} is closed.`, 409);
    const why = check?.(issue) ?? null;
    if (why !== null) throw new BadRequest('wrong_state', why, 409);
    return issue;
  }

  // --- reads ---------------------------------------------------------------------------------

  app.get('/api/meta', (): Promise<MetaResponse> =>
    Promise.resolve({
      repo: gh.repo,
      demo: options.demo,
      trustedAuthor: TRUSTED_AUTHOR,
      repoUrl: `https://github.com/${gh.repo}`,
    }),
  );
  app.get('/api/builds', async () => ({ builds: await views.builds(gh) }));
  app.get('/api/remarks', async () => ({ remarks: await views.remarks(gh) }));
  app.get('/api/tickets', async () => views.tickets(gh));
  app.get('/api/board', async () => ({ cards: await views.board(gh, now()) }));
  app.get('/api/issues/:n', async (req) => {
    const detail = await views.issueDetail(gh, issueNumber(req));
    if (detail === null) throw new BadRequest('not_found', 'Not listed here.', 404);
    return detail;
  });
  app.get('/api/nights', async () => views.nights(gh, now()));

  // --- writes --------------------------------------------------------------------------------

  app.post('/api/refresh', () => {
    gh.clear();
    return Promise.resolve(ok());
  });

  app.post('/api/remarks', async (req, reply): Promise<CreatedResponse> => {
    const b = body(req);
    const build = text(b, 'build', 40, { required: true }).toLowerCase();
    if (!isBuild(build)) throw new BadRequest('bad_body', 'build is not a commit hash.');
    const remark = text(b, 'text', LIMITS.text, { required: true });
    const rawAreas = b.areas ?? [];
    if (
      !Array.isArray(rawAreas) ||
      !rawAreas.every((a) => (AREAS as readonly unknown[]).includes(a))
    ) {
      throw new BadRequest('bad_body', `areas must be a list of ${AREAS.join(', ')}.`);
    }
    const where = text(b, 'where', LIMITS.where, { oneLine: true });
    const issue = await gh.createIssue({
      title: remarkTitle(remark),
      body: buildRemarkBody({
        build,
        remark,
        areas: rawAreas as Area[],
        kind: oneOf<Kind>(b, 'kind', KINDS, 'auto'),
        howBad: oneOf<HowBad>(b, 'howBad', HOW_BAD, 'auto'),
        scope: oneOf<Scope>(b, 'scope', SCOPES, 'auto'),
        where: where === '' ? null : where,
      }),
      labels: [LABEL.remark, LABEL.triageNew],
    });
    reply.code(201);
    return { number: issue.number, url: issue.url };
  });

  app.post('/api/tickets/:n/answer', async (req) => {
    const n = issueNumber(req);
    const answer = text(body(req), 'text', LIMITS.answer, { required: true });
    await target(n, 'ticket');
    await gh.createComment(n, answer);
    return ok();
  });

  app.post('/api/tickets/:n/done', async (req) => {
    const n = issueNumber(req);
    const note = text(body(req), 'note', LIMITS.answer);
    await target(n, 'ticket');
    await gh.createComment(n, note === '' ? 'done' : `done\n\n${note}`);
    return ok();
  });

  app.post('/api/tickets/:n/drop', async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'ticket');
    await gh.closeIssue(n, 'not_planned');
    return ok();
  });

  app.post('/api/issues/:n/approve', async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'task', (i) =>
      i.labels.includes(LABEL.ready) ? `#${n} is already approved.` : null,
    );
    await gh.addLabels(n, [LABEL.ready]);
    return ok();
  });

  app.post('/api/issues/:n/take-back', async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'task', (i) =>
      i.labels.includes(LABEL.ready) ? null : `#${n} is not approved.`,
    );
    await gh.removeLabel(n, LABEL.ready);
    return ok();
  });

  const needsDone = (i: Issue): string | null =>
    i.labels.includes(LABEL.done) ? null : `#${i.number} is not waiting to be verified.`;

  app.post('/api/issues/:n/verified', async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'task', needsDone);
    await gh.closeIssue(n, 'completed');
    return ok();
  });

  app.post('/api/issues/:n/not-fixed', async (req) => {
    const n = issueNumber(req);
    const b = body(req);
    const note = text(b, 'note', LIMITS.note, { required: true, oneLine: true });
    const build = text(b, 'build', 40).toLowerCase();
    if (build !== '' && !isBuild(build))
      throw new BadRequest('bad_body', 'build is not a commit hash.');
    await target(n, 'task', needsDone);
    await gh.removeLabel(n, LABEL.done);
    await gh.addLabels(n, [LABEL.ready]);
    await gh.createComment(
      n,
      `Not fixed${build === '' ? '' : ` in build ${build.slice(0, 7)}`}: ${note}`,
    );
    return ok();
  });

  // --- the client ----------------------------------------------------------------------------

  app.get('/*', async (req: FastifyRequest, reply: FastifyReply) => {
    const path = req.url.split('?')[0] ?? '/';
    if (path.startsWith('/api/')) {
      return reply
        .code(404)
        .send({ error: 'not_found', message: 'No such route.' } satisfies ApiError);
    }
    const file = client?.get(path === '/' ? '/index.html' : path);
    if (file === undefined) {
      return reply.code(404).type('text/plain; charset=utf-8').send('Not found.');
    }
    if (path.startsWith('/assets/'))
      reply.header('cache-control', 'public, max-age=31536000, immutable');
    else reply.header('cache-control', 'no-cache');
    return reply.type(file.type).send(file.data);
  });

  return Object.assign(app, { github: gh });
}
