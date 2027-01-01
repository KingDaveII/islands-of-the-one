import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DEV_BASE, STOP_SIGNALS, portTaken, stackAnswers, stackOwner } from './lib/dev-stack.mjs';

/**
 * Whose dev stack a screenshot script plays on (#628): a script stops only the stack it started, and never leaves
 * that one up. `stackOwner` is the rule; the rest runs the real `devStack()` in a script of its own
 * (fixtures/dev-stack/driver.mjs) against a stand-in for `pnpm dev` (fixtures/dev-stack/fake-pnpm.mjs, found as
 * `pnpm` on that script's PATH): two processes, one of which only SIGKILL ends, on a free port. No real `pnpm dev`,
 * and neither 5173 nor 2567 is touched.
 */
describe('stackOwner', () => {
  it("a named base URL is the caller's stack, whether it answers yet or not", () => {
    expect(stackOwner('http://localhost:5174', true)).toBe('caller');
    expect(stackOwner('http://localhost:5174', false)).toBe('caller');
  });

  it('none named and one already up: found, so it is left up', () => {
    expect(stackOwner(undefined, true)).toBe('found');
    expect(stackOwner('', true)).toBe('found');
  });

  it("none named and none up: the script's own, to start and to stop", () => {
    expect(stackOwner(undefined, false)).toBe('own');
    expect(stackOwner('', false)).toBe('own');
  });
});

const HERE = dirname(fileURLToPath(import.meta.url));
const DRIVER = join(HERE, 'fixtures', 'dev-stack', 'driver.mjs');
const FAKE_PNPM = join(HERE, 'fixtures', 'dev-stack', 'fake-pnpm.mjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A port nothing listens on: one the system just gave out, closed again. */
async function freePort() {
  const server = createTcpServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

/** Whether `pid` is a running process (a zombie nobody has reaped yet is not). */
function alive(pid) {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z';
  } catch {
    // No /proc (not Linux), or gone between the two reads: the signal's answer stands.
    return true;
  }
}

/** The pids of `pids` still running once `ms` have passed, checked as they go. */
async function stillAlive(pids, ms = 3000) {
  const until = Date.now() + ms;
  for (;;) {
    const left = pids.filter(alive);
    if (left.length === 0 || Date.now() > until) return left;
    await sleep(20);
  }
}

/** What each test started, ended by pid after it whatever happened: the driver and the fake stack's processes. */
const cleanups = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/**
 * Run the driver to its end `mode` on a free port. `onLine(line, driver)` sees each line it says (to signal it);
 * `port` names an address that is taken already. Answers with how it ended, what it said, and the fake stack's pids
 * (empty when no `pnpm` was started).
 */
async function run(mode, { env = {}, onLine = () => undefined, port } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'iot-dev-stack-'));
  const pidsFile = join(dir, 'pids');
  // The `pnpm` the driver finds first: the stand-in, in the group `devStack()` made for it (`exec` keeps the pid).
  writeFileSync(join(dir, 'pnpm'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_PNPM}" "$@"\n`);
  chmodSync(join(dir, 'pnpm'), 0o755);
  const pids = () => (existsSync(pidsFile) ? readFileSync(pidsFile, 'utf8').split('\n').filter(Boolean).map(Number) : []);
  const driver = spawn(process.execPath, [DRIVER, mode], {
    env: { ...process.env, ...env, PATH: `${dir}${delimiter}${process.env.PATH}`, FAKE_PORT: String(port ?? (await freePort())), FAKE_PIDS: pidsFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  cleanups.push(async () => {
    for (const pid of [driver.pid, ...pids()]) {
      if (!alive(pid)) continue;
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Gone since the check.
      }
    }
    await stillAlive(pids());
    rmSync(dir, { recursive: true, force: true });
  });
  const lines = [];
  let rest = '';
  driver.stdout.on('data', (chunk) => {
    rest += String(chunk);
    const parts = rest.split('\n');
    rest = parts.pop();
    for (const line of parts) {
      lines.push(line);
      onLine(line, driver);
    }
  });
  let stderr = '';
  driver.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  const started = Date.now();
  const [code, signal] = await new Promise((done) => driver.once('close', (c, s) => done([c, s])));
  return { code, signal, lines, stderr, ms: Date.now() - started, pids: pids() };
}

/** The fake stack was started (both its processes) and none of it is left. */
async function expectStartedAndGone(ended) {
  expect(ended.lines).toContain('OWNER own');
  expect(ended.pids).toHaveLength(2);
  expect(await stillAlive(ended.pids)).toEqual([]);
}

describe('devStack: the stack it started never outlives the script', { timeout: 15_000 }, () => {
  it('the usual end: stop() ends the whole group, the member that ignores SIGTERM too', async () => {
    const ended = await run('stop');
    expect(ended.code).toBe(0);
    // And the script is over with it: the stop's own wait (five seconds here) does not hold it up.
    expect(ended.ms).toBeLessThan(4000);
    await expectStartedAndGone(ended);
  });

  it('stop() waits no longer than stopMs for a pnpm that ignores SIGTERM, then kills', async () => {
    const ended = await run('stop', { env: { FAKE_TERM: 'ignore', STOP_MS: '200' } });
    expect(ended.code).toBe(0);
    await expectStartedAndGone(ended);
  });

  it('an error nobody catches, stop() never called', async () => {
    const ended = await run('throw');
    expect(ended.code).toBe(1);
    expect(ended.stderr).toContain('the script failed');
    await expectStartedAndGone(ended);
  });

  it('process.exit() without stop()', async () => {
    const ended = await run('exit');
    expect(ended.code).toBe(0);
    await expectStartedAndGone(ended);
  });

  it.each(Object.entries(STOP_SIGNALS))('%s while the script plays: the group is killed, exit code %i', async (signal, code) => {
    const ended = await run('wait', { onLine: (line, driver) => line === 'READY' && driver.kill(signal) });
    expect(ended.code).toBe(code);
    await expectStartedAndGone(ended);
  });

  it("an interrupt inside stop()'s wait (pnpm ignores SIGTERM): the group is killed at once", async () => {
    const ended = await run('stop-wait', {
      env: { FAKE_TERM: 'ignore', STOP_MS: '5000' },
      onLine: (line, driver) => line === 'STOPPING' && driver.kill('SIGINT'),
    });
    expect(ended.code).toBe(STOP_SIGNALS.SIGINT);
    // Not the stop's own five seconds: the interrupt ended it.
    expect(ended.ms).toBeLessThan(4000);
    await expectStartedAndGone(ended);
  });

  it('pnpm itself died and the watcher lived on: the exit kills the group all the same', async () => {
    const ended = await run('pnpm-dies');
    expect(ended.code).toBe(0);
    await expectStartedAndGone(ended);
  });
});

describe('devStack: a stack it did not start', { timeout: 15_000 }, () => {
  /** A server of the test's own on a free port; `answer(req, res)` is what it does with a request. */
  async function listening(answer) {
    const server = createServer(answer);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    cleanups.push(() => {
      server.closeAllConnections();
      return new Promise((done) => server.close(done));
    });
    return server.address().port;
  }

  it('one already answers: found, no pnpm started, and it is still up after stop()', async () => {
    const port = await listening((_req, res) => res.end('ok'));
    const ended = await run('stop', { port });
    expect(ended.code).toBe(0);
    expect(ended.lines).toContain('OWNER found');
    expect(ended.pids).toEqual([]);
    expect(await stackAnswers(`http://127.0.0.1:${port}`)).toBe(true);
  });

  it('something listens and does not answer /health: it fails and starts no second stack', async () => {
    // Takes the request and never answers, as a stack too busy to.
    const port = await listening(() => undefined);
    const ended = await run('stop', { port });
    expect(ended.code).toBe(3);
    expect(ended.lines.join('\n')).toMatch(/^FAILED dev stack: something listens .* does not answer \/health/);
    expect(ended.pids).toEqual([]);
  });
});

describe('stackAnswers, portTaken', () => {
  it('an address nothing listens on does not answer (no throw), and its port is not taken', async () => {
    const base = `http://127.0.0.1:${await freePort()}`;
    expect(await stackAnswers(base, 500)).toBe(false);
    expect(await portTaken(base)).toBe(false);
  });

  it('a port something listens on is taken', async () => {
    const server = createTcpServer();
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    cleanups.push(() => new Promise((done) => server.close(done)));
    expect(await portTaken(`http://127.0.0.1:${server.address().port}`)).toBe(true);
  });

  it("the default is the client's dev address", () => {
    expect(DEV_BASE).toBe('http://localhost:5173');
  });
});
