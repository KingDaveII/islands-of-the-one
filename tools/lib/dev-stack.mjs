/**
 * The dev stack a screenshot script plays on, and who stops it (#628). A `pnpm dev` started by hand for one script
 * stayed up after its task. One rule, for every script that uses this:
 *
 * - a `baseUrl` argument: that stack is the caller's. The script starts nothing and stops nothing;
 * - no argument and a stack already answers on the default address: it is somebody's (a developer's `pnpm dev`).
 *   The script plays on it and leaves it up, and says so;
 * - no argument and nothing answers: the script starts `pnpm dev` itself, waits for it, and stops it when it is
 *   done, also when it fails or is interrupted. Nothing it started outlives it.
 *
 * So a script never stops a stack it did not start, and never leaves one it did. The scripts older than #628 still
 * say "needs the dev stack running": there the caller starts `pnpm dev` and the caller stops it, by the pid it got
 * when it started it, before its task is over.
 *
 *   const stack = await devStack(process.argv[3]);
 *   try { … page.goto(stack.base) … } finally { await stack.stop(); }
 */
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repo's root (this file is tools/lib/dev-stack.mjs). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Where `pnpm dev` serves the client (apps/client/vite.config.ts); `/health` there is the server's, through the proxy. */
export const DEV_BASE = 'http://localhost:5173';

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
 * it also runs if the script exits or is interrupted without calling it.
 */
export async function devStack(arg, { log = console.log, startMs = 120_000, stopMs = 5000 } = {}) {
  const base = typeof arg === 'string' && arg !== '' ? arg : DEV_BASE;
  const owner = stackOwner(arg, await stackAnswers(base));
  if (owner === 'caller') {
    log(`dev stack: the one named (the caller's; not stopped here)`);
    return { base, owner, stop: async () => undefined };
  }
  if (owner === 'found') {
    log(`dev stack: one is already up on the default address; playing on it and leaving it up`);
    return { base, owner, stop: async () => undefined };
  }
  // Its own process group (`detached`), so the stop reaches everything `pnpm dev` started.
  const child = spawn('pnpm', ['dev'], { cwd: ROOT, detached: true, stdio: 'ignore' });
  const pid = child.pid;
  if (pid === undefined) throw new Error('dev stack: `pnpm dev` did not start');
  let exited = false;
  const gone = new Promise((done) => {
    child.once('exit', () => {
      exited = true;
      done();
    });
  });
  const atExit = () => {
    if (!exited) signalGroup(pid, 'SIGKILL');
  };
  const interrupted = (signal) => {
    atExit();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.once('exit', atExit);
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    process.off('SIGINT', interrupted);
    process.off('SIGTERM', interrupted);
    if (signalGroup(pid, 'SIGTERM')) {
      await Promise.race([gone, sleep(stopMs)]);
      // Anything of the group still there (a watcher that ignored the first signal) goes now.
      signalGroup(pid, 'SIGKILL');
    }
    process.off('exit', atExit);
    log(`dev stack: stopped (pid ${pid}, the one this script started)`);
  };
  log(`dev stack: none up, starting \`pnpm dev\` (pid ${pid}); it is stopped when the script ends`);
  const until = Date.now() + startMs;
  while (!(await stackAnswers(base))) {
    if (exited || Date.now() > until) {
      await stop();
      throw new Error(exited ? 'dev stack: `pnpm dev` exited before it answered' : `dev stack: \`pnpm dev\` did not answer in ${startMs / 1000} s`);
    }
    await sleep(500);
  }
  return { base, owner, stop };
}
