/**
 * `pnpm --filter @iot/steering hash-password`: asks for the password twice without echoing it
 * and prints the line for the server's env file, `STEERING_PASSWORD_HASH_B64=…` (the argon2id
 * hash, base64url so compose does not expand its `$`). The password goes nowhere else.
 *
 * On a terminal it reads keystrokes with echo off; piped, it reads two lines (for tests).
 */
import { envLine, passwordProblem } from './auth.js';

/** One line from a terminal with echo off (Ctrl-C aborts), or the next line of piped input. */
function readSecret(prompt: string, lines: AsyncIterator<string> | null): Promise<string> {
  process.stderr.write(prompt);
  if (lines !== null) {
    return lines.next().then((r) => {
      process.stderr.write('\n');
      return r.done === true ? '' : r.value;
    });
  }
  const stdin = process.stdin;
  return new Promise((resolve) => {
    let text = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          process.stderr.write('\n');
          stdin.setRawMode(false);
          process.exit(130);
        } else if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stderr.write('\n');
          resolve(text);
          return;
        } else if (ch === '\u007f' || ch === '\b') {
          text = Array.from(text).slice(0, -1).join('');
        } else if (ch >= ' ') {
          text += ch;
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function* stdinLines(): AsyncGenerator<string> {
  let buffer = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    buffer += String(chunk);
    let i: number;
    while ((i = buffer.indexOf('\n')) >= 0) {
      yield buffer.slice(0, i).replace(/\r$/, '');
      buffer = buffer.slice(i + 1);
    }
  }
  if (buffer !== '') yield buffer;
}

async function main(): Promise<void> {
  const lines = process.stdin.isTTY ? null : stdinLines();
  const password = await readSecret('Steering password: ', lines);
  const again = await readSecret('Again: ', lines);
  const problem = passwordProblem(password, again);
  if (problem !== null) {
    process.stderr.write(`${problem} Nothing printed.\n`);
    process.exit(1);
  }
  const line = await envLine(password);
  process.stderr.write('Add this line to /opt/islands/.env on the VPS (docs/DEPLOY.md):\n');
  process.stdout.write(`${line}\n`);
}

await main();
