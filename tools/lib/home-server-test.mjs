/**
 * What the tests of the two home-server scripts share (tools/islands-uptime, tools/islands-backup-pull):
 * a loopback listener that plays staging's /health and the phone's channel, a sandbox of temp
 * folders with an env file and stub commands, and a runner that starts a script with a clean
 * environment. Nothing here knows a real host: loopback and temp folders only.
 */
import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * What keeps the scripts from running here, as a list of words for a message: `Linux`,
 * `bash 4.4+`, `GNU stat` or the name of a missing command. Empty when they can run.
 */
export function missingTools(commands) {
  if (process.platform !== 'linux') return ['Linux'];
  const probe = [
    '[ "${BASH_VERSINFO[0]}${BASH_VERSINFO[1]}" -ge 44 ] || echo "bash 4.4+"',
    'stat -c %a / >/dev/null 2>&1 || echo "GNU stat"',
    'for c in "$@"; do command -v "$c" >/dev/null 2>&1 || echo "$c"; done',
  ].join('\n');
  const r = spawnSync('bash', ['-c', probe, 'probe', ...commands], { encoding: 'utf8' });
  if (r.status !== 0) return ['bash'];
  return r.stdout.split('\n').filter(Boolean);
}

/**
 * What a test file does when something is missing: `run` with nothing missing; otherwise `skip`
 * on a developer's machine and `fail` on CI (`CI` set to anything but an empty string, `0` or
 * `false`), where a skipped file would leave `pnpm check` green with the scripts untested.
 */
export function skipOrFail(missing, env = process.env) {
  if (missing.length === 0) return 'run';
  const ci = (env.CI ?? '').trim().toLowerCase();
  return ci === '' || ci === '0' || ci === 'false' ? 'skip' : 'fail';
}

/** The text of the test that fails on CI when something is missing. */
export const missingMessage = (missing) =>
  `the home-server script tests cannot run on this CI runner; missing: ${missing.join(', ')}`;

/** The full path of a command (so a stub of the same name can still call the real one). */
export function which(command) {
  return spawnSync('bash', ['-c', 'command -v "$1"', 'which', command], {
    encoding: 'utf8',
  }).stdout.trim();
}

/**
 * A listener on loopback. `GET /health` answers by `health` ('ok' | 'http500' | 'wrongbody' |
 * 'redirect' | 'hang'); any POST is a message to the phone, answered with `notifyStatus`.
 * `attempts` holds every message that arrived, `posts` those that were accepted (2xx).
 */
export async function startListener() {
  const state = { health: 'ok', notifyStatus: 200, attempts: [], posts: [], healthHits: 0 };
  const server = createServer((req, res) => {
    if (req.method === 'GET') {
      state.healthHits += 1;
      if (state.health === 'hang') return; // never answers
      if (state.health === 'http500') return void res.writeHead(500).end('{"status":"ok"}');
      if (state.health === 'redirect')
        return void res.writeHead(302, { location: '/elsewhere' }).end();
      const body = state.health === 'ok' ? '{"status":"ok","uptime":12}' : '{"status":"starting"}';
      return void res.writeHead(200, { 'content-type': 'application/json' }).end(body);
    }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const form = Object.fromEntries(new URLSearchParams(raw));
      const message = { path: req.url, headers: req.headers, raw, ...form };
      state.attempts.push(message);
      if (state.notifyStatus >= 200 && state.notifyStatus < 300) state.posts.push(message);
      res.writeHead(state.notifyStatus).end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    state,
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

/** A sandbox: a temp folder with `stubs/` (first on PATH) and an env file of mode 600. */
export function makeSandbox(prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const stubs = join(root, 'stubs');
  mkdirSync(stubs);
  const envFile = join(root, 'env');
  return {
    root,
    stubs,
    envFile,
    path: (...parts) => join(root, ...parts),
    /** Writes the env file (shell `KEY=value` lines) with the given mode. */
    writeEnv(vars, mode = 0o600) {
      const text = Object.entries(vars)
        .map(([k, v]) => `${k}='${String(v).replaceAll("'", "'\\''")}'`)
        .join('\n');
      // Replace the file, never write through it: an earlier copy may be read-only (mode 400),
      // which only root can open for writing.
      rmSync(envFile, { force: true });
      writeFileSync(envFile, `${text}\n`);
      chmodSync(envFile, mode);
    },
    /** Puts an executable stub command first on the scripts' PATH. */
    stub(name, script) {
      writeFileSync(join(stubs, name), script);
      chmodSync(join(stubs, name), 0o755);
    },
    /**
     * A PATH that holds the stubs and nothing but the named commands (links in `bin/`), for a
     * test of "a tool is not installed": the machine's own copy of it cannot be found either.
     */
    pathWithOnly(commands) {
      const bin = join(root, 'bin');
      mkdirSync(bin, { recursive: true });
      for (const c of commands) {
        const real = which(c);
        if (!real.startsWith('/')) throw new Error(`pathWithOnly: ${c} is not a command on PATH`);
        rmSync(join(bin, c), { force: true });
        symlinkSync(real, join(bin, c));
      }
      return `${stubs}:${bin}`;
    },
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

/**
 * Runs a script with only the environment given here (plus PATH with the stubs first, unless `env`
 * names another PATH, TZ=UTC and a HOME inside the sandbox), without blocking the event loop: the listener answers from this
 * process. Resolves to `{ code, stdout, stderr }`.
 */
export function runScript(script, sandbox, args = [], env = {}) {
  return new Promise((resolve) => {
    execFile(
      script,
      args,
      {
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          PATH: `${sandbox.stubs}:${process.env.PATH ?? ''}`,
          HOME: sandbox.root,
          TZ: 'UTC',
          ...Object.fromEntries(Object.entries(env).map(([k, v]) => [k, String(v)])),
        },
      },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : -1) : 0;
        resolve({ code, stdout, stderr });
      },
    );
  });
}

/** Seconds since the epoch of a UTC date. */
export const utc = (y, mo, d, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
