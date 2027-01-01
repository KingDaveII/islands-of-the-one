/**
 * A script that uses tools/lib/dev-stack.mjs as a screenshot script does, run by tools/dev-stack.test.mjs with a fake
 * `pnpm` on its PATH (fake-pnpm.mjs) and a free port as the stack's address. `argv[2]` is how it ends:
 *
 * - `stop`: the usual end, `stop()` in a `finally`;
 * - `throw`: an error nobody catches, `stop()` never called;
 * - `exit`: `process.exit()`, `stop()` never called;
 * - `wait`: says READY and stays, for the test to signal it;
 * - `stop-wait`: calls `stop()`, says STOPPING and waits for it, for the test to signal it inside the stop's wait;
 * - `pnpm-dies`: kills the fake `pnpm` alone (the watcher lives on), then `process.exit()`, `stop()` never called.
 *
 * It says `OWNER <owner>` once the stack is there, or `FAILED <message>` and exits 3 when `devStack()` throws.
 */
import { readFileSync } from 'node:fs';
import { devStack } from '../../lib/dev-stack.mjs';

const say = (line) => process.stdout.write(`${line}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let stack;
try {
  stack = await devStack(undefined, {
    base: `http://127.0.0.1:${process.env.FAKE_PORT}`,
    log: () => undefined,
    probeMs: 1000,
    busyMs: 300,
    pollMs: 25,
    stopMs: Number(process.env.STOP_MS ?? 5000),
  });
} catch (err) {
  say(`FAILED ${err instanceof Error ? err.message : String(err)}`);
  process.exit(3);
}
say(`OWNER ${stack.owner}`);

switch (process.argv[2]) {
  case 'stop':
    try {
      await sleep(10);
    } finally {
      await stack.stop();
    }
    break;
  case 'throw':
    throw new Error('the script failed');
  case 'exit':
    process.exit(0);
    break;
  case 'wait':
    say('READY');
    setInterval(() => undefined, 1000);
    break;
  case 'stop-wait': {
    const stopping = stack.stop();
    say('STOPPING');
    await stopping;
    break;
  }
  case 'pnpm-dies': {
    const pnpm = Number(readFileSync(process.env.FAKE_PIDS, 'utf8').split('\n')[0]);
    process.kill(pnpm, 'SIGKILL');
    // Long enough for node to see its child gone.
    await sleep(200);
    process.exit(0);
    break;
  }
  default:
    throw new Error(`driver: no such end: ${process.argv[2]}`);
}
