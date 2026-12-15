/**
 * The login: sessions, the brute-force limits, the cookie, the start-up modes, the health route
 * and the CLI; and, at both base paths, that no route but the public ones answers without a
 * session (the test walks the server's own route table, so a new route cannot be forgotten).
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import {
  ARGON2_OPTIONS,
  checkPassword,
  clearedCookie,
  cookieSpec,
  decodeHash,
  encodeHash,
  hashPassword,
  LoginLimiter,
  MAX_SESSIONS,
  passwordProblem,
  readCookie,
  SESSION_MS,
  sessionCookie,
  Sessions,
} from '../src/server/auth.js';
import {
  buildApp,
  buildUnconfiguredApp,
  type AppOptions,
  type SteeringApp,
} from '../src/server/app.js';
import { createMemoryGitHub, demoSeed } from '../src/server/fixtures.js';

const PASSWORD = 'correct horse battery staple';
const PHC = await hashPassword(PASSWORD);
const HOST = 'steer.example.test';
const ORIGIN = `https://${HOST}`;
const DAY = 24 * 60 * 60 * 1000;

// --- units -------------------------------------------------------------------------------------

describe('the password hash', () => {
  it('uses the game accounts’ argon2id parameters', () => {
    // apps/server/src/auth/passwords.ts is the reference; the numbers must stay the same.
    const server = readFileSync(
      fileURLToPath(new URL('../../server/src/auth/passwords.ts', import.meta.url)),
      'utf8',
    );
    expect(server).toContain('@node-rs/argon2');
    expect(server).toMatch(/algorithm: 2,/);
    expect(server).toContain(`memoryCost: 19_456,`);
    expect(server).toContain(`timeCost: ${ARGON2_OPTIONS.timeCost},`);
    expect(server).toContain(`parallelism: ${ARGON2_OPTIONS.parallelism},`);
    expect(ARGON2_OPTIONS.memoryCost).toBe(19_456);
    expect(PHC).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('travels base64url (no `$` for compose to expand) and back', async () => {
    const b64 = encodeHash(PHC);
    expect(b64).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeHash(b64)).toBe(PHC);
    expect(decodeHash(`  ${b64}\n`)).toBe(PHC);
    expect(await checkPassword(PHC, PASSWORD)).toBe(true);
    expect(await checkPassword(PHC, `${PASSWORD} `)).toBe(false);
    expect(await checkPassword(PHC, '')).toBe(false);
    expect(await checkPassword('not a hash', PASSWORD)).toBe(false);
  });

  it('refuses short or mismatched passwords', () => {
    expect(passwordProblem('elevenchars', 'elevenchars')).toMatch(/at least 12/);
    expect(passwordProblem('twelve chars', 'twelve chars')).toBeNull();
    expect(passwordProblem('a long password one', 'a long password two')).toMatch(/differ/);
    expect(passwordProblem(' padded password ', ' padded password ')).toMatch(/space/);
    // Characters, not bytes: twelve emoji are twelve characters.
    expect(passwordProblem('🌊'.repeat(11), '🌊'.repeat(11))).toMatch(/at least 12/);
    expect(passwordProblem('🌊'.repeat(12), '🌊'.repeat(12))).toBeNull();
  });
});

describe('the sessions', () => {
  it('are random 256-bit tokens, kept hashed, at most five (the oldest goes)', () => {
    let t = 1_000_000;
    const s = new Sessions(() => t);
    const tokens: string[] = [];
    for (let i = 0; i < MAX_SESSIONS + 1; i++) {
      tokens.push(s.create());
      t += 1000;
    }
    for (const tok of tokens) expect(Buffer.from(tok, 'base64url')).toHaveLength(32);
    expect(new Set(tokens).size).toBe(tokens.length);
    expect(s.size).toBe(MAX_SESSIONS);
    expect(s.check(tokens[0] ?? null).ok).toBe(false);
    for (const tok of tokens.slice(1)) expect(s.check(tok).ok).toBe(true);
    // Nothing in the store is a token.
    const stored = JSON.stringify([...(s as unknown as { live: Map<string, unknown> }).live]);
    for (const tok of tokens) expect(stored).not.toContain(tok);
  });

  it('last 30 days, sliding, renewed at most once a day', () => {
    let t = 0;
    const s = new Sessions(() => t);
    const tok = s.create();
    t += DAY / 2;
    expect(s.check(tok)).toEqual({ ok: true, renewed: false });
    t += DAY;
    expect(s.check(tok)).toEqual({ ok: true, renewed: true });
    t += SESSION_MS - 1000;
    expect(s.check(tok).ok).toBe(true); // slid on
    t += SESSION_MS;
    expect(s.check(tok).ok).toBe(false);
  });

  it('refuse garbage and dropped tokens', () => {
    const s = new Sessions();
    const tok = s.create();
    for (const bad of [null, '', 'x', `${tok}x`, tok.toUpperCase()]) {
      expect(s.check(bad).ok, String(bad)).toBe(false);
    }
    s.drop(tok);
    expect(s.check(tok).ok).toBe(false);
  });
});

describe('the login limits', () => {
  const limits = {
    perAddress: { max: 5, windowMs: 15 * 60 * 1000 },
    global: { max: 30, windowMs: 60 * 60 * 1000 },
  };

  it('allow five failures per address per 15 minutes', () => {
    let t = 0;
    const l = new LoginLimiter(limits, () => t);
    for (let i = 0; i < 5; i++) expect(l.begin('203.0.113.7')).not.toBeNull();
    expect(l.begin('203.0.113.7')).toBeNull();
    expect(l.begin('198.51.100.1')).not.toBeNull();
    t += 15 * 60 * 1000;
    expect(l.begin('203.0.113.7')).not.toBeNull();
  });

  it('allow thirty failures an hour in all', () => {
    let t = 0;
    const l = new LoginLimiter(limits, () => t);
    for (let i = 0; i < 30; i++) expect(l.begin(`10.0.${i}.1`)).not.toBeNull();
    expect(l.begin('10.9.9.9')).toBeNull();
    t += 60 * 60 * 1000;
    expect(l.begin('10.9.9.9')).not.toBeNull();
  });

  it('count an attempt before the check and take it back on success', () => {
    const l = new LoginLimiter(limits, () => 0);
    // Five in flight at once use up the address's allowance before any has finished.
    const inFlight = [1, 2, 3, 4, 5].map(() => l.begin('a'));
    expect(l.begin('a')).toBeNull();
    inFlight[0]?.succeeded();
    expect(l.begin('a')).not.toBeNull();
  });
});

describe('the cookie', () => {
  it('is HttpOnly, SameSite=Strict, 30 days, on the base path, Secure unless loopback', () => {
    // Staging: its own host name at `/`, so the host-only `__Host-` prefix.
    const own = cookieSpec('/', true);
    expect(own).toEqual({ name: '__Host-steering', path: '/', secure: true });
    expect(sessionCookie(own, 'tok')).toBe(
      '__Host-steering=tok; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict; Secure',
    );
    expect(sessionCookie(own, 'tok')).not.toMatch(/Domain=/i);
    const hosted = cookieSpec('/steer/', true);
    expect(hosted).toEqual({ name: '__Secure-steering', path: '/steer', secure: true });
    expect(sessionCookie(hosted, 'tok')).toBe(
      '__Secure-steering=tok; Path=/steer; Max-Age=2592000; HttpOnly; SameSite=Strict; Secure',
    );
    expect(clearedCookie(hosted)).toBe(
      '__Secure-steering=; Path=/steer; Max-Age=0; HttpOnly; SameSite=Strict; Secure',
    );
    const local = cookieSpec('/', false);
    expect(sessionCookie(local, 'tok')).toBe(
      'steering=tok; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict',
    );
  });

  it('is read from the Cookie header by its exact name', () => {
    expect(readCookie('a=1; steering=abc; b=2', 'steering')).toBe('abc');
    expect(readCookie('xsteering=abc', 'steering')).toBeNull();
    expect(readCookie(undefined, 'steering')).toBeNull();
  });
});

// --- the server, at both base paths ------------------------------------------------------------

let clientDir = '';
beforeAll(() => {
  // A stand-in for the built client: the page, the login page, one asset.
  clientDir = mkdtempSync(join(tmpdir(), 'steering-auth-'));
  mkdirSync(join(clientDir, 'assets'));
  writeFileSync(join(clientDir, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(clientDir, 'login.html'), '<!doctype html><title>login</title>');
  writeFileSync(join(clientDir, 'assets', 'index-abc123.js'), 'console.log(1)');
});
afterAll(() => {
  rmSync(clientDir, { recursive: true, force: true });
});

const open: SteeringApp[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((a) => a.close()));
});

function setup(basePath: string, extra: Partial<AppOptions> = {}): SteeringApp {
  const app = buildApp({
    github: createMemoryGitHub(demoSeed(new Date())),
    demo: true,
    basePath,
    allowedHosts: [HOST],
    clientDir,
    auth: { passwordHash: PHC, secureCookie: true },
    // With a key, so the chat's routes are in the table the walk below goes through. No request
    // here reaches Claude's API: every one is refused before that.
    chat: { apiKey: 'sk-ant-api03-TESTKEY_never_sent', models: ['claude-sonnet-5-5'] },
    ...extra,
  });
  open.push(app);
  return app;
}

function send(
  app: SteeringApp,
  method: 'GET' | 'POST' | 'HEAD',
  url: string,
  opts: { cookie?: string; payload?: unknown; headers?: Record<string, string> } = {},
): Promise<LightMyRequestResponse> {
  const req: InjectOptions = {
    method,
    url,
    headers: {
      host: HOST,
      ...(method === 'POST' ? { origin: ORIGIN, 'content-type': 'application/json' } : {}),
      ...(opts.cookie === undefined ? {} : { cookie: opts.cookie }),
      ...opts.headers,
    },
    ...(method === 'POST' ? { payload: JSON.stringify(opts.payload ?? {}) } : {}),
  };
  return app.inject(req);
}

/** Logs in; returns the `name=value` to send back. */
async function login(app: SteeringApp, base: string, password = PASSWORD): Promise<string> {
  const res = await send(app, 'POST', `${base}api/login`, { payload: { password } });
  expect(res.statusCode).toBe(200);
  const set = String(res.headers['set-cookie']);
  return set.split(';')[0] ?? '';
}

for (const base of ['/', '/steer/']) {
  describe(`with a login, at ${base}`, () => {
    it('no route answers without a session but the login page, its POST, the health route and the assets', async () => {
      const app = setup(base);
      await app.ready();
      const publicRoutes = new Set([
        `GET ${base}login`,
        `HEAD ${base}login`,
        `GET ${base}api/health`,
        `HEAD ${base}api/health`,
        `POST ${base}api/login`,
      ]);
      expect(app.routes.length).toBeGreaterThan(20);
      // No route of the Book is on the allow-list.
      expect([...publicRoutes].some((route) => route.includes('api/book'))).toBe(false);
      // The routes this test knows must be in the table it walks.
      for (const known of [
        ...publicRoutes,
        `GET ${base}api/meta`,
        `POST ${base}api/logout`,
        `POST ${base}api/chat/:n/start`,
        `POST ${base}api/chat/:n/post`,
        `GET ${base}api/chat/picture`,
        `GET ${base}api/chat/source`,
        // The Book: every one of its routes is guarded, pictures included.
        `GET ${base}api/book/picture`,
        `GET ${base}api/book/source`,
        `GET ${base}api/book/shelves`,
        `GET ${base}api/book/outline`,
        `GET ${base}api/book/page`,
        `GET ${base}api/book/search`,
        `GET ${base}api/book/pictures`,
        `GET ${base}api/book/batch`,
        `POST ${base}api/book/check`,
        `POST ${base}api/book/task`,
      ]) {
        expect(app.routes.map((r) => `${r.method} ${r.url}`)).toContain(known);
      }
      const walked: string[] = [];
      for (const route of app.routes) {
        const key = `${route.method} ${route.url}`;
        if (publicRoutes.has(key)) continue;
        if (!['GET', 'HEAD', 'POST'].includes(route.method)) {
          throw new Error(`the walk does not know how to send ${key}`);
        }
        const url = route.url.replace(/:n\b/g, '172').replace(/\*$/, 'some/page');
        for (const cookie of [
          undefined,
          'steering=nope',
          `__Secure-steering=${'a'.repeat(43)}`,
          `__Host-steering=${'a'.repeat(43)}`,
        ]) {
          const res = await send(app, route.method as 'GET' | 'HEAD' | 'POST', url, {
            ...(cookie === undefined ? {} : { cookie }),
            payload: { text: 'x', note: 'x', build: 'e4f1a9c', password: PASSWORD },
          });
          if (url.startsWith(`${base}api/`)) {
            expect(res.statusCode, `${key} ${cookie ?? ''}`).toBe(401);
            if (route.method !== 'HEAD')
              expect(res.json()).toEqual({ error: 'login', message: 'Log in first.' });
          } else {
            expect(res.statusCode, key).toBe(303);
            expect(res.headers.location).toBe(`${base}login`);
          }
        }
        walked.push(key);
      }
      expect(walked.length).toBeGreaterThan(15);
      // Nothing reached the fake GitHub's write side.
      expect((await send(app, 'GET', `${base}api/health`)).statusCode).toBe(200);
    });

    it('the assets, the login page and the health route answer without one; the health says only that', async () => {
      const app = setup(base);
      const asset = await send(app, 'GET', `${base}assets/index-abc123.js`);
      expect(asset.statusCode).toBe(200);
      expect(asset.body).toBe('console.log(1)');
      const page = await send(app, 'GET', `${base}login`);
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain('<title>login</title>');
      const health = await send(app, 'GET', `${base}api/health`);
      expect(health.json()).toEqual({
        ok: true,
        mode: 'demo',
        version: 'dev',
        scheduler: 'off',
      });
      // A path that only looks like an asset is not public.
      for (const sneaky of [
        `${base}assets/../api/meta`,
        `${base}assets/%2e%2e/api/meta`,
        `${base}assets/a/b.js`,
        `${base}assets/`,
        `${base}login.html`,
        `${base}login/`,
        `${base}api/health/x`,
        `${base}api/login`,
      ]) {
        const res = await send(app, 'GET', sneaky);
        expect([401, 303], sneaky).toContain(res.statusCode);
      }
    });

    it('logs in with the right password only, the same answer for every failure', async () => {
      const app = setup(base);
      const failures = await Promise.all(
        ['wrong', '', `${PASSWORD}x`, PASSWORD.toUpperCase()].map((password) =>
          send(app, 'POST', `${base}api/login`, { payload: { password } }),
        ),
      );
      for (const f of failures) {
        expect(f.statusCode).toBe(401);
        expect(f.body).toBe(JSON.stringify({ error: 'login', message: 'Wrong password.' }));
        expect(f.headers['set-cookie']).toBeUndefined();
      }
      const res = await send(app, 'POST', `${base}api/login`, { payload: { password: PASSWORD } });
      expect(res.statusCode).toBe(200);
      const set = String(res.headers['set-cookie']);
      expect(set).toMatch(
        new RegExp(
          `^${base === '/' ? '__Host-steering' : '__Secure-steering'}=[A-Za-z0-9_-]{43}; Path=${base === '/' ? '/' : '/steer'}; Max-Age=2592000; HttpOnly; SameSite=Strict; Secure$`,
        ),
      );
      const cookie = set.split(';')[0] ?? '';
      const meta = await send(app, 'GET', `${base}api/meta`, { cookie });
      expect(meta.statusCode).toBe(200);
      expect(meta.json()).toMatchObject({ demo: true, login: true });
      expect((await send(app, 'GET', base, { cookie })).body).toContain('<title>app</title>');
      // Logged in, the login page sends you to the app.
      const again = await send(app, 'GET', `${base}login`, { cookie });
      expect(again.statusCode).toBe(303);
      expect(again.headers.location).toBe(base);
    });

    it('refuses a bad body, a cross-origin login and a missing Origin', async () => {
      const app = setup(base);
      expect(
        (await send(app, 'POST', `${base}api/login`, { payload: { password: 7 } })).statusCode,
      ).toBe(400);
      expect(
        (
          await send(app, 'POST', `${base}api/login`, {
            payload: { password: PASSWORD },
            headers: { origin: 'https://evil.example' },
          })
        ).statusCode,
      ).toBe(403);
      const form = await app.inject({
        method: 'POST',
        url: `${base}api/login`,
        headers: {
          host: HOST,
          origin: ORIGIN,
          'content-type': 'application/x-www-form-urlencoded',
        },
        payload: `password=${encodeURIComponent(PASSWORD)}`,
      });
      expect(form.statusCode).toBe(415);
      expect(
        (
          await send(app, 'POST', `${base}api/login`, {
            payload: { password: PASSWORD },
            headers: { host: 'other.example' },
          })
        ).statusCode,
      ).toBe(421);
    });

    it('logs out: the cookie is cleared and the session ends on the server', async () => {
      const app = setup(base);
      const cookie = await login(app, base);
      const out = await send(app, 'POST', `${base}api/logout`, { cookie });
      expect(out.statusCode).toBe(200);
      expect(String(out.headers['set-cookie'])).toMatch(/^__(Host|Secure)-steering=; .*Max-Age=0/);
      expect((await send(app, 'GET', `${base}api/meta`, { cookie })).statusCode).toBe(401);
    });

    it('keeps five sessions: a sixth login ends the oldest', async () => {
      const app = setup(base);
      const cookies: string[] = [];
      for (let i = 0; i < 6; i++) cookies.push(await login(app, base));
      expect(
        (await send(app, 'GET', `${base}api/meta`, { cookie: cookies[0] ?? '' })).statusCode,
      ).toBe(401);
      for (const c of cookies.slice(1)) {
        expect((await send(app, 'GET', `${base}api/meta`, { cookie: c })).statusCode).toBe(200);
      }
    });

    it('slides: a day on, the cookie is sent again; 30 idle days end it', async () => {
      let t = Date.parse('2026-12-07T12:00:00Z');
      const app = setup(base, { now: () => new Date(t) });
      const cookie = await login(app, base);
      t += 2 * DAY;
      const renewed = await send(app, 'GET', `${base}api/meta`, { cookie });
      expect(renewed.statusCode).toBe(200);
      expect(String(renewed.headers['set-cookie'])).toBe(
        sessionCookie(cookieSpec(base, true), cookie.split('=')[1] ?? ''),
      );
      expect(
        (await send(app, 'GET', `${base}api/meta`, { cookie })).headers['set-cookie'],
      ).toBeUndefined();
      t += SESSION_MS + 1;
      expect((await send(app, 'GET', `${base}api/meta`, { cookie })).statusCode).toBe(401);
    });

    it('sets the security headers, noindex and no-store on everything', async () => {
      const app = setup(base);
      const cookie = await login(app, base);
      for (const [method, url, c] of [
        ['GET', `${base}login`, undefined],
        ['GET', `${base}assets/index-abc123.js`, undefined],
        ['GET', `${base}api/health`, undefined],
        ['GET', `${base}api/meta`, undefined],
        ['GET', base, undefined],
        ['GET', base, cookie],
        ['GET', `${base}api/meta`, cookie],
        ['POST', `${base}api/login`, undefined],
      ] as const) {
        const res = await send(app, method, url, c === undefined ? {} : { cookie: c });
        expect(res.headers['x-robots-tag'], url).toBe('noindex, nofollow');
        expect(res.headers['cache-control'], url).toBe('no-store');
        expect(res.headers['content-security-policy'], url).toContain("script-src 'self'");
        expect(res.headers['cross-origin-resource-policy'], url).toBe('same-origin');
        expect(res.headers['access-control-allow-origin'], url).toBeUndefined();
      }
    });
  });
}

describe('its own host name (staging: steer.<the game’s domain>, at /)', () => {
  const GAME = 'example.test'; // the game's origin, next door

  it('answers nothing on the game’s host name, not even the health route or the login', async () => {
    const app = setup('/');
    for (const [method, url] of [
      ['GET', '/'],
      ['GET', '/login'],
      ['GET', '/api/health'],
      ['GET', '/assets/index-abc123.js'],
      ['POST', '/api/login'],
    ] as const) {
      const res = await send(app, method, url, {
        payload: { password: PASSWORD },
        headers: { host: GAME, origin: `https://${GAME}` },
      });
      expect(res.statusCode, url).toBe(421);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('refuses a write from a game page even with David’s session, and opens no CORS', async () => {
    const app = setup('/');
    const cookie = await login(app, '/');
    // What a script on a game page could send: its Origin is the game's.
    for (const url of ['/api/refresh', '/api/remarks', '/api/logout', '/api/tickets/186/answer']) {
      const res = await send(app, 'POST', url, {
        cookie,
        payload: { text: 'x', build: 'e4f1a9c' },
        headers: { origin: `https://${GAME}` },
      });
      expect(res.statusCode, url).toBe(403);
    }
    // A read it could send (the browser would attach the cookie) is answered, but nothing lets
    // the game's page read the answer or embed it.
    const read = await send(app, 'GET', '/api/meta', {
      cookie,
      headers: { origin: `https://${GAME}` },
    });
    expect(read.headers['access-control-allow-origin']).toBeUndefined();
    expect(read.headers['access-control-allow-credentials']).toBeUndefined();
    expect(read.headers['cross-origin-resource-policy']).toBe('same-origin');
    // A preflight gets no permission either.
    const pre = await app.inject({
      method: 'OPTIONS',
      url: '/api/remarks',
      headers: {
        host: HOST,
        origin: `https://${GAME}`,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(pre.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('the base path /steer/', () => {
  it('sends /steer on to /steer/ and serves nothing of the app at the root', async () => {
    const app = setup('/steer/');
    const cookie = await login(app, '/steer/');
    const bare = await send(app, 'GET', '/steer', { cookie });
    expect(bare.statusCode).toBe(301);
    expect(bare.headers.location).toBe('/steer/');
    for (const url of ['/api/meta', '/', '/login', '/assets/index-abc123.js']) {
      const res = await send(app, 'GET', url, { cookie });
      expect([401, 303, 404], url).toContain(res.statusCode);
      expect(res.body).not.toContain('KingDaveII');
    }
  });
});

describe('the brute-force limits on the route', () => {
  it('limit per client address (from the trusted proxy’s header) and in all', async () => {
    const app = setup('/steer/', {
      trustProxy: 'loopback',
      auth: {
        passwordHash: PHC,
        secureCookie: true,
        limits: {
          perAddress: { max: 3, windowMs: 60_000 },
          global: { max: 5, windowMs: 60_000 },
        },
      },
    });
    const from = (ip: string, password: string) =>
      send(app, 'POST', '/steer/api/login', {
        payload: { password },
        headers: { 'x-forwarded-for': ip },
      });
    for (let i = 0; i < 3; i++) expect((await from('203.0.113.7', 'wrong')).statusCode).toBe(401);
    // Limited: even the right password is not checked.
    const limited = await from('203.0.113.7', PASSWORD);
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['set-cookie']).toBeUndefined();
    // Another address still may; a success does not count.
    expect((await from('198.51.100.1', PASSWORD)).statusCode).toBe(200);
    expect((await from('198.51.100.2', 'wrong')).statusCode).toBe(401);
    expect((await from('198.51.100.3', 'wrong')).statusCode).toBe(401);
    // Five failures in all: everyone waits.
    expect((await from('198.51.100.4', PASSWORD)).statusCode).toBe(429);
  });

  it('does not take the address from the header without a trusted proxy', async () => {
    const app = setup('/', {
      auth: {
        passwordHash: PHC,
        secureCookie: true,
        limits: {
          perAddress: { max: 2, windowMs: 60_000 },
          global: { max: 30, windowMs: 60_000 },
        },
      },
    });
    for (const ip of ['1.1.1.1', '2.2.2.2']) {
      const res = await send(app, 'POST', '/api/login', {
        payload: { password: 'wrong' },
        headers: { 'x-forwarded-for': ip },
      });
      expect(res.statusCode).toBe(401);
    }
    const third = await send(app, 'POST', '/api/login', {
      payload: { password: 'wrong' },
      headers: { 'x-forwarded-for': '3.3.3.3' },
    });
    expect(third.statusCode).toBe(429);
  });
});

describe('the logs', () => {
  it('never carry the password, the hash, the cookie or the client address', async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _enc, done) {
        lines.push(chunk.toString('utf8'));
        done();
      },
    });
    const ADDRESS = '203.0.113.99';
    const app = setup('/steer/', {
      trustProxy: true,
      logger: { level: 'trace', stream },
    });
    const headers = { 'x-forwarded-for': ADDRESS, 'user-agent': 'test-agent' };
    await send(app, 'POST', '/steer/api/login', { payload: { password: 'wrong guess' }, headers });
    const res = await send(app, 'POST', '/steer/api/login', {
      payload: { password: PASSWORD },
      headers,
    });
    const cookie = String(res.headers['set-cookie']).split(';')[0] ?? '';
    const token = cookie.split('=')[1] ?? '';
    await send(app, 'GET', '/steer/api/meta', { cookie, headers });
    await send(app, 'POST', '/steer/api/logout', { cookie, headers });
    await send(app, 'GET', '/steer/api/meta', { headers });
    const all = lines.join('');
    expect(all).toContain('/steer/api/login'); // the logs work
    for (const secret of [
      PASSWORD,
      'wrong guess',
      PHC,
      encodeHash(PHC),
      token,
      ADDRESS,
      '127.0.0.1',
      HOST,
    ]) {
      expect(all, secret).not.toContain(secret);
    }
    // (pino's own "hostname" is this machine's name, not a visitor's.)
    expect(all).not.toMatch(/remoteAddress|remotePort|"ip"|cookie|user-agent/i);
  });
});

describe('local use (no password hash, loopback)', () => {
  it('needs no login; the login routes are not there', async () => {
    const app = setup('/steer/', { auth: null });
    expect((await send(app, 'GET', '/steer/api/meta')).json()).toMatchObject({ login: false });
    const page = await send(app, 'GET', '/steer/login');
    expect(page.statusCode).toBe(303);
    expect(page.headers.location).toBe('/steer/');
    expect(
      (await send(app, 'POST', '/steer/api/login', { payload: { password: PASSWORD } })).statusCode,
    ).toBe(404);
    expect(app.routes.some((r) => r.url.endsWith('api/logout'))).toBe(false);
  });
});

describe('unconfigured (no password hash, not on loopback)', () => {
  it('serves one page saying so and the health route, never the app or the demo', async () => {
    for (const base of ['/', '/steer/']) {
      const app = buildUnconfiguredApp({
        basePath: base,
        allowedHosts: [HOST],
        version: 'abc1234',
      });
      open.push(app as SteeringApp);
      const health = await send(app as SteeringApp, 'GET', `${base}api/health`);
      expect(health.statusCode).toBe(200);
      expect(health.json()).toEqual({
        ok: true,
        mode: 'unconfigured',
        version: 'abc1234',
        scheduler: 'off',
      });
      const page = await send(app as SteeringApp, 'GET', base);
      expect(page.statusCode).toBe(503);
      expect(page.body).toContain('Steering is not configured');
      expect(page.headers['x-robots-tag']).toBe('noindex, nofollow');
      for (const url of [
        `${base}api/meta`,
        `${base}api/board`,
        `${base}login`,
        `${base}assets/x.js`,
      ]) {
        const res = await send(app as SteeringApp, 'GET', url);
        expect(res.statusCode, url).toBe(503);
        expect(res.body).not.toMatch(/KingDaveII|Husk|demo/i);
      }
      const post = await send(app as SteeringApp, 'POST', `${base}api/login`, {
        payload: { password: PASSWORD },
      });
      expect(post.statusCode).toBe(503);
      expect(post.headers['set-cookie']).toBeUndefined();
      expect(
        (await send(app as SteeringApp, 'GET', base, { headers: { host: 'evil.example' } }))
          .statusCode,
      ).toBe(421);
    }
  });
});

describe('the hash-password CLI', () => {
  const run = (input: string) =>
    new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
      const child = execFile(
        fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url)),
        [fileURLToPath(new URL('../src/server/hash-password.ts', import.meta.url))],
        { env: { ...process.env, NODE_OPTIONS: '' } },
        (err, stdout, stderr) => {
          resolve({ code: err === null ? 0 : Number(err.code ?? 1), stdout, stderr });
        },
      );
      child.stdin?.end(input);
    });

  it('prints the env line for a long enough password typed twice', async () => {
    const { code, stdout, stderr } = await run(`${PASSWORD}\n${PASSWORD}\n`);
    expect(code).toBe(0);
    const line = stdout.trim();
    expect(line).toMatch(/^STEERING_PASSWORD_HASH_B64=[A-Za-z0-9_-]+$/);
    const phc = decodeHash(line.split('=')[1] ?? '');
    expect(phc).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await checkPassword(phc, PASSWORD)).toBe(true);
    expect(stdout + stderr).not.toContain(PASSWORD);
  });

  it('refuses a short password and two different ones, printing nothing', async () => {
    for (const input of ['short pass\nshort pass\n', `${PASSWORD}\n${PASSWORD}!\n`]) {
      const { code, stdout } = await run(input);
      expect(code).toBe(1);
      expect(stdout).toBe('');
    }
  });
});
