/**
 * The steering server: the built client and a small JSON API under `<base>api/`, at a base path
 * (`/` on David's machine and on staging, where it has a host name of its own). It is the only thing that talks to GitHub
 * (through github.ts). Every request: a known Host (a DNS-rebinding page cannot reach it), and
 * for every write a JSON body and an Origin matching the Host, like the game's API. With a
 * password hash (`auth`), every route but the login page, its POST, the health route and the
 * static assets needs a session (auth.ts); without one the server must only be on loopback
 * (config.ts decides).
 */
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { Writable } from 'node:stream';
import { extname, join } from 'node:path';
import {
  AREAS,
  HOW_BAD,
  KINDS,
  SCOPES,
  type ApiError,
  type Area,
  type CreatedResponse,
  type HealthResponse,
  type HowBad,
  type Kind,
  type MetaResponse,
  type OkResponse,
  type RunNowResponse,
  type Scope,
  type SetResponse,
  type SteerEdit,
  DEFAULT_MODEL,
  WEIGHTS,
  type Weight,
} from '../shared/types.js';
import {
  checkPassword,
  clearedCookie,
  cookieSpec,
  LoginLimiter,
  readCookie,
  sessionCookie,
  Sessions,
  type CookieSpec,
  type LoginLimits,
} from './auth.js';
import {
  CHAT_LIMITS,
  CHAT_MODELS,
  type ChatEvent,
  type ChatView,
  type DraftResponse,
  type Problem,
  type SourceSheet,
} from '../shared/chat.js';
import { buildRemarkBody, hasSignature, isBuild, remarkTitle } from './bodies.js';
import { ChatRefused, createChats, type ChatHandle, type ChatOptions, type Chats } from './chat.js';
import { headingAt, readFile, readSection } from './library.js';
import { renderFile } from './markdown.js';
import { problemsLine, publicProblems } from './record.js';
import { withCache, type CachedGitHub } from './cache.js';
import type { Fire } from './fire.js';
import { GitHubError, WriteRefused, type GitHub, type Issue, type PullDetail } from './github.js';
import { Conflict, preview, rerunChecks, setChange, withdraw } from './pending.js';
import type { PixelLab } from './pixellab.js';
import { isTrusted, kindOf, LABEL, MODEL_LABEL, TRUSTED_AUTHOR } from './rules.js';
import { createScheduler, type Scheduler } from './scheduler.js';
import { blockedReason, builtOn, fixesOf, isSessionPull, pileOf, sessionIdOf } from './sessions.js';
import {
  BASE_BRANCH,
  ConfigInvalid,
  CONFIG_PATH,
  GRID_MINUTES,
  instant,
  isEdit,
  local,
  parseConfig,
  zoneOf,
} from './steer.js';
import * as views from './views.js';

/** What the logs may say: level and, for tests, where they go. Never a header, body or address. */
export interface LogOptions {
  level: string;
  stream?: Pick<Writable, 'write'>;
}

/** What both the app and the unconfigured stand-in share. */
export interface BaseOptions {
  /** `/` or `/steer/` (config.ts normalizes it); default `/`. */
  basePath?: string;
  /** Host names besides localhost the server answers to (staging's domain). */
  allowedHosts?: readonly string[];
  /** Fastify's trustProxy: which peers may set X-Forwarded-For. Default: none. */
  trustProxy?: boolean | string;
  /** The commit the image was built from, for the health route. */
  version?: string;
  logger?: LogOptions | false;
}

export interface AuthOptions {
  /** The argon2id PHC string. */
  passwordHash: string;
  /** Secure on the cookie: always, except when the server is bound to loopback. */
  secureCookie: boolean;
  limits?: LoginLimits;
}

export interface AppOptions extends BaseOptions {
  github: GitHub;
  /** No token: the in-memory fixtures stand in for GitHub. */
  demo: boolean;
  /** The login; omitted (or null), no login (only allowed on loopback: config.ts). */
  auth?: AuthOptions | null;
  /** The built client (dist/client); omitted, only the API is served. */
  clientDir?: string;
  now?: () => Date;
  cacheMs?: number;
  /** STEERING_PIXELLAB_TOKEN's balance reader; null or omitted: "balance unknown". */
  pixellab?: PixelLab | null;
  /**
   * The scheduled tasks' triggers by producer model: `default` (STEERING_FIRE_URL and
   * STEERING_FIRE_TOKEN) and one per further model (…_<NAME>); a single Fire is the default
   * task alone. With it, a login and a real GitHub, the app starts the sessions on the
   * calendar; null or omitted: it starts none.
   */
  fire?: Fire | ReadonlyMap<string, Fire> | null;
  /**
   * The chat beside a ticket: Anthropic's API key, the models and the month's budget
   * (config.ts). Null or omitted: no "Start chat"; everything else works as without it.
   */
  chat?: ChatOptions | null;
}

/** A route as registered: what the auth test walks. */
export interface RouteInfo {
  method: string;
  url: string;
}

export const LIMITS = {
  text: 20_000,
  where: 200,
  note: 500,
  answer: 10_000,
  edits: 20,
} as const;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** A record that may not go to the public repo: the parts to remove, by position. */
class NotPublic extends Error {
  constructor(readonly problems: Problem[]) {
    super(problemsLine(problems));
  }
}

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

function edits(b: Record<string, unknown>): SteerEdit[] {
  const raw = b.edits;
  if (!Array.isArray(raw) || raw.length > LIMITS.edits || !raw.every(isEdit)) {
    throw new BadRequest(
      'bad_body',
      `edits must be a list of at most ${String(LIMITS.edits)} changes the Calendar tab makes.`,
    );
  }
  return raw;
}

const isDay = (v: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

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
  '.woff2': 'font/woff2',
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
  // Another site's page (the game's, on the next host name) cannot even embed an answer.
  'cross-origin-resource-policy': 'same-origin',
  'x-robots-tag': 'noindex, nofollow',
  // Everything, the assets included: the page is small and the data is David's.
  'cache-control': 'no-store',
};

/** The path of a request URL, without its query. */
const pathOf = (url: string): string => url.split('?')[0] ?? '/';

/**
 * Fastify with the checks every request passes, in both the app and the unconfigured stand-in:
 * the Host allow-list, the Origin and JSON body on every write, the security headers, logs that
 * carry the method, the URL and the status only (never a header, a body or an address).
 */
function guardedFastify(options: BaseOptions): FastifyInstance & { routes: RouteInfo[] } {
  const allowed = new Set([
    ...LOCAL_HOSTS,
    ...(options.allowedHosts ?? []).map((h) => h.toLowerCase()),
  ]);
  const log = options.logger ?? false;
  const logger: FastifyServerOptions['logger'] =
    log === false
      ? false
      : {
          level: log.level,
          ...(log.stream === undefined ? {} : { stream: log.stream }),
          serializers: {
            req: (r: { method: string; url: string }) => ({ method: r.method, url: r.url }),
            res: (r: { statusCode: number }) => ({ statusCode: r.statusCode }),
          },
        };
  const app = Fastify({
    logger,
    bodyLimit: 64 * 1024,
    trustProxy: options.trustProxy ?? false,
  });

  const routes: RouteInfo[] = [];
  app.addHook('onRoute', (r) => {
    for (const method of [r.method].flat()) routes.push({ method, url: r.url });
  });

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

  app.addHook('onSend', async (_req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    return payload;
  });

  return Object.assign(app, { routes });
}

/** The notice without the built client (its styled copy is the client's unconfigured.html). */
const UNCONFIGURED_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Steering: not configured</title>
  </head>
  <body>
    <h1>Steering is not configured</h1>
    <p>This server has no login set up, so the app does not start here.</p>
    <p>The steps are in docs/DEPLOY.md, under "The steering app".</p>
  </body>
</html>
`;

/** The files of the built client the stand-in serves: its page's stylesheet and fonts only. */
const UNCONFIGURED_ASSET = /^\/assets\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.(css|woff2)$/;

/**
 * The stand-in when the app may not start (no or a broken password hash on a non-loopback
 * address): one page saying so and the health route, nothing else; no GitHub, no demo data.
 * With the built client, the page is its unconfigured.html, in the app's look.
 */
export function buildUnconfiguredApp(
  options: BaseOptions & { clientDir?: string } = {},
): FastifyInstance & { routes: RouteInfo[] } {
  const b = options.basePath ?? '/';
  const app = guardedFastify(options);
  const client = options.clientDir === undefined ? null : loadClient(options.clientDir);
  // Asset URLs from the base path, so the page is styled at any path it is answered on.
  const page =
    client
      ?.get('/unconfigured.html')
      ?.data.toString('utf8')
      .replaceAll('"./assets/', `"${b}assets/`) ?? UNCONFIGURED_PAGE;
  app.get(`${b}api/health`, (): Promise<HealthResponse> =>
    Promise.resolve({
      ok: true,
      mode: 'unconfigured',
      version: options.version ?? 'dev',
      scheduler: 'off',
    }),
  );
  app.all('/*', async (req, reply) => {
    const path = pathOf(req.url);
    if (path.startsWith(`${b}api/`)) {
      return reply
        .code(503)
        .send({ error: 'unconfigured', message: 'Steering is not configured.' } satisfies ApiError);
    }
    const rel = `/${path.slice(b.length)}`;
    const asset =
      req.method === 'GET' && path.startsWith(b) && UNCONFIGURED_ASSET.test(rel)
        ? client?.get(rel)
        : undefined;
    if (asset !== undefined) return reply.type(asset.type).send(asset.data);
    return reply.code(503).type('text/html; charset=utf-8').send(page);
  });
  return app;
}

export type SteeringApp = FastifyInstance & {
  github: CachedGitHub;
  routes: RouteInfo[];
  sessions: Sessions | null;
  /** Starts the sessions on the calendar; null where this server starts none. */
  scheduler: Scheduler | null;
};

/** Run now starts at the next 15-minute mark at least this far away. */
export const RUN_NOW_LEAD_MS = 10 * 60_000;

export function buildApp(options: AppOptions): SteeringApp {
  const now = options.now ?? (() => new Date());
  const gh = withCache(options.github, options.cacheMs);
  const client = options.clientDir === undefined ? null : loadClient(options.clientDir);
  const b = options.basePath ?? '/';
  /** A route's full path: `r('api/meta')` is `/steer/api/meta` under `/steer/`. */
  const r = (p: string): string => `${b}${p}`;

  const app = guardedFastify(options);

  // --- the login ----------------------------------------------------------------------------

  const auth = options.auth ?? null;
  const sessions = auth === null ? null : new Sessions(() => now().getTime());
  const limiter = auth === null ? null : new LoginLimiter(auth.limits, () => now().getTime());
  const cookie: CookieSpec | null = auth === null ? null : cookieSpec(b, auth.secureCookie);

  // --- the scheduler: only with the trigger, a login and a real GitHub ------------------------

  const given = options.fire ?? null;
  const fires: ReadonlyMap<string, Fire> | null =
    given === null
      ? null
      : given instanceof Map
        ? given
        : new Map([[DEFAULT_MODEL, given as Fire]]);
  const fire = fires?.get(DEFAULT_MODEL) ?? null;
  const schedulerOff = options.demo
    ? 'The demo starts no sessions.'
    : fire === null
      ? 'The app cannot start sessions: the trigger is not set.'
      : auth === null
        ? 'The app starts sessions only where it has a login.'
        : null;
  const scheduler: Scheduler | null =
    fires === null || schedulerOff !== null
      ? null
      : createScheduler({
          // Without the cache: a start is decided on GitHub's state now.
          github: options.github,
          fires,
          now,
          log: (line) => {
            app.log.info(line);
          },
          changed: () => {
            gh.clear();
          },
        });
  app.addHook('onClose', () => {
    scheduler?.stop();
    return Promise.resolve();
  });

  /**
   * What answers without a session. Exact paths only (no prefix match beyond the assets'
   * flat names), so a new route is guarded unless it is added here.
   */
  const isPublic = (method: string, path: string): boolean => {
    if (method === 'GET' || method === 'HEAD') {
      if (path === r('login') || path === r('api/health')) return true;
      const asset = path.startsWith(r('assets/')) ? path.slice(r('assets/').length) : null;
      return asset !== null && /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(asset);
    }
    return method === 'POST' && path === r('api/login');
  };

  const tokenOf = (req: FastifyRequest): string | null =>
    cookie === null ? null : readCookie(req.headers.cookie, cookie.name);

  if (sessions !== null && cookie !== null) {
    // Added after the guards above, so a bad Host or Origin is refused before this runs.
    app.addHook('onRequest', async (req, reply) => {
      const path = pathOf(req.url);
      if (isPublic(req.method, path)) return undefined;
      const token = tokenOf(req);
      const check = sessions.check(token);
      if (check.ok) {
        if (check.renewed && token !== null)
          reply.header('set-cookie', sessionCookie(cookie, token));
        return undefined;
      }
      if (path.startsWith(r('api/'))) {
        return reply
          .code(401)
          .send({ error: 'login', message: 'Log in first.' } satisfies ApiError);
      }
      return reply.code(303).header('location', r('login')).send();
    });
  }

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof BadRequest) {
      return reply
        .code(err.status)
        .send({ error: err.code, message: err.message } satisfies ApiError);
    }
    if (err instanceof ChatRefused) {
      return reply
        .code(err.status)
        .send({ error: err.code, message: err.message } satisfies ApiError);
    }
    if (err instanceof NotPublic) {
      return reply.code(422).send({
        error: 'not_public',
        message: err.message,
        problems: err.problems,
      } satisfies ApiError & { problems: Problem[] });
    }
    if (err instanceof Conflict) {
      return reply.code(409).send({ error: 'conflict', message: err.message } satisfies ApiError);
    }
    if (err instanceof ConfigInvalid) {
      return reply
        .code(422)
        .send({ error: 'invalid_config', message: err.message } satisfies ApiError);
    }
    if (err instanceof WriteRefused) {
      return reply.code(403).send({ error: 'refused', message: err.message } satisfies ApiError);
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

  // --- the chat beside a ticket: only with a key --------------------------------------------

  const chats: Chats | null =
    options.chat == null
      ? null
      : createChats({
          github: gh,
          options: options.chat,
          now,
          log: (line) => {
            app.log.warn(line);
          },
        });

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

  // The login page; with no login (local use) and once logged in, the app itself.
  app.get(r('login'), async (req, reply) => {
    if (sessions === null || sessions.check(tokenOf(req)).ok) {
      return reply.code(303).header('location', b).send();
    }
    const file = client?.get('/login.html');
    if (file === undefined) {
      return reply.code(404).type('text/plain; charset=utf-8').send('Not found.');
    }
    return reply.type(file.type).send(file.data);
  });

  if (auth !== null && sessions !== null && limiter !== null && cookie !== null) {
    // Every failure gets the same answer after the same work (one argon2 verification); a
    // limited attempt is refused before any. Nothing about it is logged.
    app.post(r('api/login'), { bodyLimit: 4096 }, async (req, reply) => {
      const password = body(req).password;
      if (typeof password !== 'string') {
        throw new BadRequest('bad_body', 'password must be text.');
      }
      const attempt = limiter.begin(req.ip);
      if (attempt === null) {
        return reply.code(429).send({
          error: 'rate_limited',
          message: 'Too many failed logins. Try again later.',
        } satisfies ApiError);
      }
      if (!(await checkPassword(auth.passwordHash, password))) {
        return reply
          .code(401)
          .send({ error: 'login', message: 'Wrong password.' } satisfies ApiError);
      }
      attempt.succeeded();
      reply.header('set-cookie', sessionCookie(cookie, sessions.create()));
      return ok();
    });

    app.post(r('api/logout'), async (req, reply) => {
      body(req);
      sessions.drop(tokenOf(req));
      reply.header('set-cookie', clearedCookie(cookie));
      return ok();
    });
  }

  // --- reads ---------------------------------------------------------------------------------

  app.get(r('api/health'), (): Promise<HealthResponse> =>
    Promise.resolve({
      ok: true,
      mode: options.demo ? 'demo' : 'live',
      version: options.version ?? 'dev',
      scheduler: scheduler === null ? 'off' : 'on',
    }),
  );

  app.get(r('api/meta'), (): Promise<MetaResponse> =>
    Promise.resolve({
      repo: gh.repo,
      demo: options.demo,
      login: auth !== null,
      trustedAuthor: TRUSTED_AUTHOR,
      repoUrl: `https://github.com/${gh.repo}`,
      chat:
        chats === null
          ? null
          : { models: chats.models.map((id) => ({ id, name: CHAT_MODELS[id]?.name ?? id })) },
    }),
  );
  app.get(r('api/builds'), async () => ({ builds: await views.builds(gh) }));
  app.get(r('api/remarks'), async () => ({ remarks: await views.remarks(gh) }));
  app.get(r('api/tickets'), async () => views.tickets(gh));
  app.get(r('api/board'), async () => {
    const [cards, pins] = await Promise.all([views.board(gh, now()), views.boardPins(gh, now())]);
    return { cards, ...pins };
  });
  app.get(r('api/issues/:n'), async (req) => {
    const detail = await views.issueDetail(gh, issueNumber(req));
    if (detail === null) throw new BadRequest('not_found', 'Not listed here.', 404);
    return detail;
  });
  const sessionsContext: views.SessionsContext = {
    pixellab: options.pixellab ?? null,
    scheduler: {
      on: scheduler !== null,
      why: schedulerOff,
      models: scheduler === null || fires === null ? [] : [...fires.keys()],
    },
    decisions: () => scheduler?.decisions() ?? new Map(),
    tidied: new Set(),
  };
  app.get(r('api/calendar'), async (req) => {
    const week = (req.query as { week?: unknown }).week;
    if (week !== undefined && (typeof week !== 'string' || !isDay(week))) {
      throw new BadRequest('bad_week', 'week must be a date, YYYY-MM-DD.');
    }
    return views.calendar(gh, now(), sessionsContext, week ?? null);
  });
  app.get(r('api/work'), async () => views.work(gh, now(), sessionsContext));
  app.get(r('api/next'), async () => views.next(gh, now()));

  // --- writes --------------------------------------------------------------------------------

  app.post(r('api/refresh'), () => {
    gh.clear();
    return Promise.resolve(ok());
  });

  app.post(r('api/remarks'), async (req, reply): Promise<CreatedResponse> => {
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

  app.post(r('api/tickets/:n/answer'), async (req) => {
    const n = issueNumber(req);
    const answer = text(body(req), 'text', LIMITS.answer, { required: true });
    await target(n, 'ticket');
    await gh.createComment(n, answer);
    return ok();
  });

  app.post(r('api/tickets/:n/done'), async (req) => {
    const n = issueNumber(req);
    const note = text(body(req), 'note', LIMITS.answer);
    await target(n, 'ticket');
    await gh.createComment(n, note === '' ? 'done' : `done\n\n${note}`);
    return ok();
  });

  app.post(r('api/tickets/:n/drop'), async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'ticket');
    await gh.closeIssue(n, 'not_planned');
    return ok();
  });

  app.post(r('api/issues/:n/approve'), async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'task', (i) =>
      i.labels.includes(LABEL.ready) ? `#${n} is already approved.` : null,
    );
    await gh.addLabels(n, [LABEL.ready]);
    return ok();
  });

  app.post(r('api/issues/:n/take-back'), async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'task', (i) =>
      i.labels.includes(LABEL.ready) ? null : `#${n} is not approved.`,
    );
    await gh.removeLabel(n, LABEL.ready);
    return ok();
  });

  /**
   * A task's model: its `model:<name>` label, set (one of the names the card offers) or cleared
   * (`default`). The producer honours it over the session's and the role's choice.
   */
  app.post(r('api/issues/:n/model'), async (req) => {
    const n = issueNumber(req);
    const choices = await views.modelChoices(gh);
    const model = oneOf(body(req), 'model', [DEFAULT_MODEL, ...choices], DEFAULT_MODEL);
    const issue = await target(n, 'task');
    const wanted = model === DEFAULT_MODEL ? null : `${MODEL_LABEL}${model}`;
    for (const label of issue.labels) {
      if (label.startsWith(MODEL_LABEL) && label !== wanted) await gh.removeLabel(n, label);
    }
    if (wanted !== null && !issue.labels.includes(wanted)) await gh.addLabels(n, [wanted]);
    return ok();
  });

  const needsDone = (i: Issue): string | null =>
    i.labels.includes(LABEL.done) ? null : `#${i.number} is not waiting to be verified.`;

  app.post(r('api/issues/:n/verified'), async (req) => {
    const n = issueNumber(req);
    body(req);
    await target(n, 'task', needsDone);
    await gh.closeIssue(n, 'completed');
    return ok();
  });

  app.post(r('api/issues/:n/not-fixed'), async (req) => {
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

  /** Say something: David's comment on a task that waits on him and has no ticket yet. */
  app.post(r('api/issues/:n/say'), async (req) => {
    const n = issueNumber(req);
    const said = text(body(req), 'text', LIMITS.answer, { required: true });
    await target(n, 'task', (i) =>
      i.labels.includes(LABEL.blocked) ? null : `#${n} does not wait on you.`,
    );
    await gh.createComment(n, said);
    return ok();
  });

  // --- the chat ---------------------------------------------------------------------------------

  if (chats !== null) {
    const publicRules = { hosts: options.allowedHosts ?? [] };

    /** The open ticket or task a chat is about, as GitHub has it now. */
    async function subject(n: number): Promise<{ issue: Issue; kind: 'ticket' | 'task' }> {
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
      const kind = kindOf(issue);
      if (kind === 'remark') {
        throw new BadRequest('wrong_kind', 'A chat is about a ticket or a task.', 409);
      }
      if (issue.state !== 'open') throw new BadRequest('closed', `#${n} is closed.`, 409);
      return { issue, kind };
    }

    const chatOf = (n: number): ChatHandle => {
      const chat = chats.get(n);
      if (chat === null) {
        throw new BadRequest('no_chat', `There is no chat on #${n} (they are kept a day).`, 404);
      }
      return chat;
    };

    /**
     * A reply as server-sent events on the POST's own answer: `status` lines while it reads,
     * `delta`s of text, then `done` with the chat, or `error`. The headers every answer carries
     * are written here by hand, since the stream bypasses Fastify's own sending.
     */
    async function streamed(
      reply: FastifyReply,
      chat: ChatHandle,
      said: string | null,
    ): Promise<void> {
      reply.hijack();
      const raw = reply.raw;
      // What the hooks set so far (a renewed session cookie), then every answer's headers.
      for (const [name, value] of Object.entries(reply.getHeaders())) {
        if (value !== undefined) raw.setHeader(name, value);
      }
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) raw.setHeader(name, value);
      raw.setHeader('content-type', 'text/event-stream; charset=utf-8');
      raw.setHeader('x-accel-buffering', 'no');
      raw.writeHead(200);
      const emit = (e: ChatEvent): void => {
        // David may have closed the panel: the reply is still written, and kept.
        if (!raw.destroyed && !raw.writableEnded) {
          raw.write(`event: ${e.kind}\ndata: ${JSON.stringify(e)}\n\n`);
        }
      };
      try {
        await chat.reply(said, emit);
        emit({ kind: 'done', chat: await chat.view() });
      } catch (err) {
        const message = err instanceof ChatRefused ? err.message : 'The chat failed; try again.';
        if (!(err instanceof ChatRefused)) reply.log.error('a chat reply failed');
        const view = await chat.view().catch(() => null);
        emit({ kind: 'error', message, chat: view });
      } finally {
        raw.end();
      }
    }

    /** The chat on an issue as the server remembers it; `chat: null` when there is none. */
    app.get(r('api/chat/:n'), async (req): Promise<{ chat: ChatView | null }> => {
      const chat = chats.get(issueNumber(req));
      return { chat: chat === null ? null : await chat.view() };
    });

    /** Start chat: the briefing, written before David asks anything. */
    app.post(r('api/chat/:n/start'), async (req, reply) => {
      const n = issueNumber(req);
      const model = oneOf(body(req), 'model', ['', ...chats.models], '');
      let chat = chats.get(n);
      if (chat === null) {
        const { issue, kind } = await subject(n);
        const comments = issue.comments > 0 ? await gh.fresh.listComments(n) : [];
        chat = await chats.start({ issue, kind, comments }, model === '' ? null : model);
      } else if ((await chat.view()).messages.length > 0) {
        throw new ChatRefused('exists', `There is a chat on #${n} already.`);
      }
      await streamed(reply, chat, null);
    });

    app.post(r('api/chat/:n/say'), async (req, reply) => {
      const chat = chatOf(issueNumber(req));
      const said = text(body(req), 'text', CHAT_LIMITS.text, { required: true });
      const view = await chat.view();
      if (view.busy) throw new ChatRefused('busy', 'The chat is still writing.');
      if (view.messages.length === 0) throw new ChatRefused('order', 'The briefing comes first.');
      if (view.left <= 0) {
        throw new ChatRefused(
          'limit',
          `This chat has had its ${String(CHAT_LIMITS.messages)} messages. Close and record it.`,
          429,
        );
      }
      await streamed(reply, chat, said);
    });

    /** The chat's model, and which commit it reads (main or the newest waiting session). */
    app.post(r('api/chat/:n/settings'), async (req): Promise<ChatView> => {
      const chat = chatOf(issueNumber(req));
      const b = body(req);
      const model = oneOf(b, 'model', ['', ...chats.models], '');
      const ref = oneOf(b, 'ref', ['', 'main', 'session'] as const, '');
      await chat.set({
        ...(model === '' ? {} : { model }),
        ...(ref === '' ? {} : { ref }),
      });
      return chat.view();
    });

    /** Close and record: the model's draft of the record, checked for what may not be public. */
    app.post(r('api/chat/:n/draft'), async (req): Promise<DraftResponse> => {
      const chat = chatOf(issueNumber(req));
      body(req);
      const draft = await chat.draft();
      return { text: draft, problems: publicProblems(draft, publicRules) };
    });

    /** The check alone, as David edits the record. */
    app.post(r('api/chat/check'), (req): Promise<{ problems: Problem[] }> => {
      const record = body(req).text;
      if (typeof record !== 'string' || record.length > CHAT_LIMITS.record) {
        throw new BadRequest('bad_body', 'text must be the record.');
      }
      return Promise.resolve({ problems: publicProblems(record, publicRules) });
    });

    /** Post: the record becomes David's comment on the ticket (or the task). Nothing else posts. */
    app.post(r('api/chat/:n/post'), async (req) => {
      const n = issueNumber(req);
      const chat = chatOf(n);
      const raw = body(req).text;
      // Checked on the text exactly as sent, so the positions are the page's.
      if (typeof raw === 'string') {
        const problems = publicProblems(raw, publicRules);
        if (problems.length > 0) throw new NotPublic(problems);
      }
      const record = text(body(req), 'text', CHAT_LIMITS.record, { required: true });
      await target(n, chat.kind);
      await gh.createComment(n, record);
      chat.recorded();
      return ok();
    });

    const shaOf = (q: Record<string, unknown>): string => {
      const ref = q.ref;
      if (typeof ref !== 'string' || !/^[0-9a-f]{40}$/.test(ref)) {
        throw new BadRequest('bad_ref', 'ref must be a commit.');
      }
      return ref;
    };
    const pathOfQuery = (q: Record<string, unknown>): string => {
      const path = q.path;
      if (typeof path !== 'string' || path.length > 300 || path.includes('..')) {
        throw new BadRequest('bad_path', 'path must be a file of the library.');
      }
      return path;
    };

    /** A picture the chat shows: only the library's picture folders and types, by content. */
    app.get(r('api/chat/picture'), async (req, reply) => {
      const q = req.query as Record<string, unknown>;
      const picture = await chats.picture(shaOf(q), pathOfQuery(q));
      if (picture === null) throw new BadRequest('not_found', 'No such picture.', 404);
      return reply
        .type(picture.type)
        .header('content-disposition', 'inline')
        .send(Buffer.from(picture.bytes));
    });

    /** A source chip's section, rendered: the original, without leaving the chat. */
    app.get(r('api/chat/source'), async (req): Promise<SourceSheet> => {
      const q = req.query as Record<string, unknown>;
      const path = pathOfQuery(q);
      const lib = await chats.library(shaOf(q));
      const doc = lib?.docs.get(path);
      if (lib === null || doc === undefined) {
        throw new BadRequest('not_found', 'The library does not hold that file now.', 404);
      }
      const heading = typeof q.heading === 'string' ? q.heading.slice(0, 400) : '';
      const line = typeof q.line === 'string' && /^\d{1,7}$/.test(q.line) ? Number(q.line) : null;
      const at = line === null ? null : headingAt(doc, line);
      const passage =
        (heading === '' ? null : readSection(lib, path, heading)) ??
        (at === null ? null : readSection(lib, path, at.trail.join(' → '))) ??
        (line === null || doc.headings.length > 0
          ? readFile(lib, path)
          : readFile(lib, path, Math.max(1, line - 20), line + 40));
      if (passage === null) throw new BadRequest('not_found', 'No such section.', 404);
      const code = !path.endsWith('.md');
      return {
        path,
        heading: passage.heading ?? [],
        from: passage.from,
        to: passage.to,
        html: renderFile(code ? `\`\`\`\`json\n${passage.text}\n\`\`\`\`` : passage.text, {
          issueLinks: false,
        }),
        cut: passage.cut,
      };
    });
  }

  // --- the Nights tab: steering/config.json through a PR the app merges ---------------------

  /** Reads fresh, then the cache is cleared whatever happened (the writes went to `fresh`). */
  async function steering<T>(fn: (g: GitHub) => Promise<T>): Promise<T> {
    try {
      return await fn(gh.fresh);
    } finally {
      gh.clear();
      scheduler?.invalidate();
    }
  }

  app.post(r('api/steer/preview'), async (req) => preview(gh, edits(body(req)), now()));

  app.post(r('api/steer/set'), async (req): Promise<SetResponse> => {
    const list = edits(body(req));
    return steering((g) => setChange(g, list, now()));
  });

  /** The `pr` of a write on the pending change. */
  function prOf(req: FastifyRequest): number {
    const n = body(req).pr;
    if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0) {
      throw new BadRequest('bad_body', 'pr must be a pull request number.');
    }
    return n;
  }

  app.post(r('api/steer/withdraw'), async (req) => {
    const n = prOf(req);
    await steering((g) => withdraw(g, n));
    return ok();
  });

  /** Run the check again: the failed jobs of the pending change's checks start again. */
  app.post(r('api/steer/rerun'), async (req) => {
    const n = prOf(req);
    await steering((g) => rerunChecks(g, n));
    return ok();
  });

  /**
   * Run now: a one-off session at the next 15-minute mark at least 10 minutes away (the one
   * after, while that slot is taken). Like every change it lands through the pending change.
   */
  app.post(r('api/steer/run-now'), async (req): Promise<RunNowResponse> => {
    const preset = oneOf<Weight>(body(req), 'preset', WEIGHTS, 'normal');
    const text = await gh.fresh.getFile(CONFIG_PATH, BASE_BRANCH);
    if (text === null) throw new Conflict(`There is no ${CONFIG_PATH} on main.`);
    const zone = zoneOf(parseConfig(text));
    const grid = GRID_MINUTES * 60_000;
    let at = Math.ceil((now().getTime() + RUN_NOW_LEAD_MS) / grid) * grid;
    for (let tries = 0; ; tries++, at += grid) {
      const slot = local(zone, new Date(at));
      // A local time the clock skips or repeats does not name this instant: the next mark.
      if (instant(zone, slot.date, slot.at).getTime() !== at) continue;
      try {
        const set = await steering((g) =>
          setChange(g, [{ kind: 'add-once', date: slot.date, at: slot.at, preset }], now()),
        );
        return { ...set, date: slot.date, at: slot.at, start: new Date(at).toISOString() };
      } catch (err) {
        if (!(err instanceof Conflict) || err.message !== 'That slot is taken.' || tries >= 12) {
          throw err;
        }
      }
    }
  });

  // --- the sessions' work ---------------------------------------------------------------------

  /** An open session PR as GitHub has it now. */
  async function sessionPull(n: number): Promise<PullDetail> {
    let pull: PullDetail;
    try {
      pull = await gh.fresh.getPull(n);
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) {
        throw new BadRequest('not_found', `There is no pull request #${n}.`, 404);
      }
      throw err;
    }
    if (!isSessionPull(pull))
      throw new BadRequest('wrong_kind', `#${n} is not a session's PR.`, 409);
    if (pull.state !== 'open') throw new BadRequest('closed', `#${n} is no longer open.`, 409);
    return pull;
  }

  /** The PR numbers David confirmed with the key, which must be what the pile says now. */
  function confirmed(b: Record<string, unknown>, numbers: readonly number[], what: string): void {
    const also = b.also ?? [];
    if (
      !Array.isArray(also) ||
      also.length > 50 ||
      !also.every((n) => Number.isInteger(n) && (n as number) > 0)
    ) {
      throw new BadRequest('bad_body', 'also must be a list of pull request numbers.');
    }
    const same =
      also.length === numbers.length && numbers.every((n) => (also as number[]).includes(n));
    if (!same) throw new BadRequest('moved', `${what} has changed since you looked: refresh.`, 409);
  }

  /** Taking a session in takes in everything it builds on: its head holds their commits. */
  app.post(r('api/sessions/:n/take-in'), async (req) => {
    const n = issueNumber(req);
    const b = body(req);
    const sha = b.sha;
    if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha)) {
      throw new BadRequest('bad_body', 'sha must be the commit you looked at.');
    }
    const pull = await sessionPull(n);
    if (pull.headSha !== sha) {
      throw new BadRequest('moved', `#${n} has new commits since you looked: refresh.`, 409);
    }
    const pile = pileOf(await gh.fresh.listPulls('open'));
    const stack = await views.stackFor(gh.fresh, pile);
    confirmed(b, stack.get(n) ?? [], `What #${n} builds on`);
    const why = blockedReason(pull, await gh.fresh.listChecks(pull.headSha));
    if (why !== null) throw new BadRequest('not_mergeable', why, 409);
    try {
      await gh.mergePull(n, { method: 'merge', sha });
    } catch (err) {
      if (err instanceof GitHubError && (err.status === 405 || err.status === 409)) {
        throw new BadRequest('not_mergeable', `GitHub refused to merge #${n} just now.`, 409);
      }
      throw err;
    }
    // Nothing else is closed by hand: GitHub marks the earlier PRs merged, and their branches
    // (the claims) are tidied away later.
    await gh.deleteBranch(pull.head);
    gh.clear();
    return ok();
  });

  /**
   * Turning a session away also turns away every session built on it. Each PR is closed, its
   * branch deleted and its issues (its `Fixes #n` lines) put back in the queue.
   */
  app.post(r('api/sessions/:n/turn-away'), async (req) => {
    const n = issueNumber(req);
    const b = body(req);
    const note = text(b, 'note', LIMITS.note, { oneLine: true });
    await sessionPull(n);
    const pile = pileOf(await gh.fresh.listPulls('open'));
    const stack = await views.stackFor(gh.fresh, pile);
    const above = builtOn(stack, n);
    confirmed(b, above, `What is built on #${n}`);
    // The newest first, so nothing is left open on top of work that is gone.
    const away = pile.filter((p) => p.number === n || above.includes(p.number)).reverse();
    const reopened = new Set<number>();
    for (const pull of away) {
      const id = sessionIdOf(pull.head);
      const name = id === null ? `#${String(pull.number)}` : `session ${id}`;
      // A comment first, so the next session's report can read why.
      if (pull.number !== n) {
        await gh.createComment(pull.number, `Turned away with #${n}, which it builds on.`);
      } else if (note !== '') await gh.createComment(n, `Turned away: ${note}`);
      await gh.closePull(pull.number);
      await gh.deleteBranch(pull.head);
      for (const issue of fixesOf(pull.body)) {
        if (reopened.has(issue)) continue;
        reopened.add(issue);
        let task: Issue;
        try {
          task = await gh.fresh.getIssue(issue);
        } catch (err) {
          if (err instanceof GitHubError && err.status === 404) continue;
          throw err;
        }
        if (!isTrusted(task) || kindOf(task) !== 'task' || task.state !== 'open') continue;
        for (const label of [LABEL.done, LABEL.claimed]) {
          if (task.labels.includes(label)) await gh.removeLabel(issue, label);
        }
        if (!task.labels.includes(LABEL.ready)) await gh.addLabels(issue, [LABEL.ready]);
        await gh.createComment(
          issue,
          `The work of ${name} on this was turned away (#${String(pull.number)}): it is open again.`,
        );
      }
    }
    gh.clear();
    return ok();
  });

  // --- the client ----------------------------------------------------------------------------

  if (b !== '/') {
    // `/steer` itself: on to `/steer/`, where the page's relative URLs resolve.
    app.get(b.slice(0, -1), async (_req, reply) => reply.code(301).header('location', b).send());
  }

  app.get(r('*'), async (req: FastifyRequest, reply: FastifyReply) => {
    const path = pathOf(req.url);
    if (path.startsWith(r('api/'))) {
      return reply
        .code(404)
        .send({ error: 'not_found', message: 'No such route.' } satisfies ApiError);
    }
    const rel = `/${path.slice(b.length)}`;
    const file = client?.get(rel === '/' ? '/index.html' : rel);
    if (file === undefined) {
      return reply.code(404).type('text/plain; charset=utf-8').send('Not found.');
    }
    return reply.type(file.type).send(file.data);
  });

  return Object.assign(app, { github: gh, sessions, scheduler });
}
