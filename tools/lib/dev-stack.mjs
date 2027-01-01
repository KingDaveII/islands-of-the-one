/**
 * The dev stack a screenshot script plays on, and who stops it (#628). A `pnpm dev` started by hand for one script
 * stayed up after its task. One rule, for every script that uses this:
 *
 * - a `baseUrl` argument: that stack is the caller's. The script starts nothing and stops nothing;
 * - no argument and a stack already answers on the default address: it is somebody's (a developer's `pnpm dev`).
 *   The script plays on it and leaves it up, and says so;
 * - no argument and nothing listens there: the script starts `pnpm dev` itself, in a process group of its own,
 *   waits for it, and stops that group when it is done;
 * - no argument and something listens there that does not answer `/health` (a stack still starting, or too busy to
 *   answer): the script starts nothing and fails, saying so. A second `pnpm dev` beside it would have the script
 *   play on the other one and call it its own.
 *
 * So a script never stops a stack it did not start. The one it did start is stopped (the whole group killed) when:
 *
 * - `stop()` is called: SIGTERM to the group, up to `stopMs` for `pnpm` to go, then SIGKILL to what is left;
 * - the script ends without calling it: it returns, an error is thrown and not caught, `process.exit()`;
 * - the script gets SIGINT, SIGTERM, SIGHUP or SIGQUIT, at any moment from the start on, the wait inside `stop()`
 *   included;
 * - `pnpm` itself died first and the server's watcher or Vite lived on: the group is killed all the same.
 *
 * What it cannot do, so the stack it started stays up:
 *
 * - the script is killed with SIGKILL, or ends with no chance to run code (`process.abort()`, a crash of node, the
 *   kernel out of memory), or by a signal other than the four above that it does not catch;
 * - a process that left the group (started detached by something under `pnpm dev`) is not reached.
 *
 * In those cases whoever ran the script stops the group by the pid in the script's "starting `pnpm dev` (pid N)"
 * line: `kill -- -N`. One more thing is not checked: that the stack answering after the start is the one started
 * (somebody else's `pnpm dev` coming up in the same seconds would be played on and reported as the script's own; only
 * the script's own group is stopped even then).
 *
 * The only thing ever signalled is the group this call made, by its id, and not once it is known to be gone. The
 * scripts older than #628 still say "needs the dev stack running": there the caller starts `pnpm dev` and the caller
 * stops it, by the pid it got when it started it, before its task is over.
 *
 *   const stack = await devStack(process.argv[3]);
 *   try { … page.goto(stack.base) … } finally { await stack.stop(); }
 */
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repo's root (this file is tools/lib/dev-stack.mjs). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Where `pnpm dev` serves the client (apps/client/vite.config.ts); `/health` there is the server's, through the proxy. */
export const DEV_BASE = 'http://localhost:5173';

/** The signals that end the script and that it can catch to stop its stack first, with the exit code each gives. */
export const STOP_SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143 };

/**
 * Whose stack this run plays on: `caller` (a base URL was named), `found` (none named, one answers already) or `own`
 * (none named, none answers: the script starts and stops it). Pure, so the rule is tested.
 */
export function stackOwner(arg, answers) {
  if (typeof arg === 'string' && arg !== '') return 'caller';
  return answers ? 'found' : 'own';
}

/** Whether the stack at `base` is up: the client serves and the server answers `/health` through it. */
export async function stackAnswers(base, timeoutMs = 2000) {
  try {
    const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Whether anything listens on `base`'s port: a TCP connection is taken. No answer to the connection in `timeoutMs`
 * counts as taken too (the careful side: nothing is started beside it).
 */
export function portTaken(base, timeoutMs = 1000) {
  const url = new URL(base);
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return new Promise((done) => {
    const socket = connect({ host, port });
    const end = (taken) => {
      socket.destroy();
      done(taken);
    };
    socket.setTimeout(timeoutMs, () => end(true));
    socket.once('connect', () => end(true));
    socket.once('error', () => end(false));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Signal a process group; false when it is gone already. */
function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

/**
 * The stack for a script: `{ base, owner, stop }`. `arg` is the script's `baseUrl` argument. `stop()` stops only a
 * stack this call started (its whole process group: pnpm, the server's watcher, Vite), and is safe to call twice;
 * the group is also killed if the script ends or is interrupted without calling it (the header says when, and when
 * not). `base` is the address a stack of its own answers on; the waits are options so a test can be quick.
 */
export async function devStack(
  arg,
  { log = console.log, base: ownBase = DEV_BASE, probeMs = 2000, busyMs = 15_000, startMs = 120_000, pollMs = 500, stopMs = 5000 } = {},
) {
  if (stackOwner(arg, false) === 'caller') {
    log(`dev stack: the one named (the caller's; not stopped here)`);
    return { base: arg, owner: 'caller', stop: async () => undefined };
  }
  const base = ownBase;
  let answers = await stackAnswers(base, probeMs);
  if (!answers && (await portTaken(base))) {
    // Something is there and slow: give it longer, and never start a second stack beside it.
    answers = await stackAnswers(base, busyMs);
    if (!answers) {
      throw new Error(
        'dev stack: something listens on the default address but does not answer /health; nothing started beside it. ' +
          'Wait for it or stop it, or name its baseUrl',
      );
    }
  }
  const owner = stackOwner(arg, answers);
  if (owner === 'found') {
    log(`dev stack: one is already up on the default address; playing on it and leaving it up`);
    return { base, owner, stop: async () => undefined };
  }
  // Its own process group (`detached`), so the stop reaches everything `pnpm dev` started.
  const child = spawn('pnpm', ['dev'], { cwd: ROOT, detached: true, stdio: 'ignore' });
  const pid = child.pid;
  if (pid === undefined) throw new Error('dev stack: `pnpm dev` did not start');
  let exited = false;
  // True once the group is known to be gone: its id may be another group's later, so it is never signalled again.
  let groupGone = false;
  const gone = new Promise((done) => {
    child.once('exit', () => {
      exited = true;
      // `pnpm` is gone; the group lives on while the watcher or Vite does. Signal 0 only asks.
      if (!signalGroup(pid, 0)) groupGone = true;
      done();
    });
  });
  /** Kill the whole group now, whether `pnpm` itself is still there or not. */
  const killGroup = () => {
    if (groupGone) return;
    signalGroup(pid, 'SIGKILL');
    groupGone = true;
  };
  const handlers = Object.entries(STOP_SIGNALS).map(([signal, code]) => [
    signal,
    () => {
      killGroup();
      process.exit(code);
    },
  ]);
  process.once('exit', killGroup);
  for (const [signal, handler] of handlers) process.once(signal, handler);
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    // The handlers stay through the wait: an interrupt in it kills the group before the script goes.
    if (!groupGone && signalGroup(pid, 'SIGTERM')) {
      // The timer is cleared once `pnpm` is gone: left pending, it would keep the script from ending for `stopMs`.
      let timer;
      await Promise.race([gone, new Promise((r) => (timer = setTimeout(r, stopMs)))]);
      clearTimeout(timer);
    }
    // Anything of the group still there (a watcher that ignored the first signal) goes now.
    killGroup();
    process.off('exit', killGroup);
    for (const [signal, handler] of handlers) process.off(signal, handler);
    log(`dev stack: stopped (pid ${pid}, the one this script started)`);
  };
  log(`dev stack: none up, starting \`pnpm dev\` (pid ${pid}); it is stopped when the script ends`);
  const until = Date.now() + startMs;
  while (!(await stackAnswers(base, probeMs))) {
    if (exited || Date.now() > until) {
      await stop();
      throw new Error(exited ? 'dev stack: `pnpm dev` exited before it answered' : `dev stack: \`pnpm dev\` did not answer in ${startMs / 1000} s`);
    }
    await sleep(pollMs);
  }
  return { base, owner, stop };
}
