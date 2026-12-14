/**
 * What the tests of the two home-server scripts share (tools/islands-uptime, tools/islands-backup-pull):
 * a loopback listener that plays staging's /health and the phone's channel, a sandbox of temp
 * folders with an env file and stub commands, and a runner that starts a script with a clean
 * environment. Nothing here knows a real host: loopback and temp folders only.
 */
import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Whether the scripts can run here: bash 4.4+, GNU stat and the named commands. */
export function canRun(commands) {
  if (process.platform !== 'linux') return false;
  const probe = [
    '[ "${BASH_VERSINFO[0]}${BASH_VERSINFO[1]}" -ge 44 ] || exit 1',
    'stat -c %a / >/dev/null 2>&1 || exit 1',
    'for c in "$@"; do command -v "$c" >/dev/null 2>&1 || exit 1; done',
  ].join('\n');
  return spawnSync('bash', ['-c', probe, 'probe', ...commands]).status === 0;
}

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
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

/**
 * Runs a script with only the environment given here (plus PATH with the stubs first, TZ=UTC and
 * a HOME inside the sandbox), without blocking the event loop: the listener answers from this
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
