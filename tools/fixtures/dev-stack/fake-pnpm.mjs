/**
 * A stand-in for `pnpm dev` (tools/dev-stack.test.mjs): the test puts a `pnpm` on the PATH of the script it runs
 * that execs this file. Two processes in the caller's process group, as `pnpm dev` has several:
 *
 * - `dev` (what `pnpm dev` runs): starts the watcher and stays. It goes on SIGTERM, or ignores it with
 *   `FAKE_TERM=ignore` (a `pnpm` that is slow to go, so `stop()` waits);
 * - `watcher`: answers `/health` on `FAKE_PORT` and ignores SIGTERM, SIGINT, SIGHUP and SIGQUIT (the member that only
 *   SIGKILL ends).
 *
 * Each writes its pid on a line of `FAKE_PIDS` before it does anything else, so the test can see whether it is gone
 * and end it by pid if not.
 */
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

appendFileSync(process.env.FAKE_PIDS, `${process.pid}\n`);

if (process.argv[2] === 'watcher') {
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGQUIT']) process.on(signal, () => undefined);
  createServer((req, res) => {
    res.statusCode = req.url === '/health' ? 200 : 404;
    res.end('ok');
  }).listen(Number(process.env.FAKE_PORT), '127.0.0.1');
} else {
  if (process.env.FAKE_TERM === 'ignore') process.on('SIGTERM', () => undefined);
  spawn(process.execPath, [fileURLToPath(import.meta.url), 'watcher'], { stdio: 'ignore' });
  // Stay, as `pnpm dev` does while its scripts run.
  setInterval(() => undefined, 1000);
}
