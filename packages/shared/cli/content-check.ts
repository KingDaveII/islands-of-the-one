import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as ContentModule from '../src/content.js';
import { listDataFiles, loadFailureLines, readDataFiles, runContentCheck } from './content-run.js';

/**
 * pnpm content:check [--dir <data directory>] [file…]
 *
 * Validates the content files of packages/shared/data against the registry
 * (src/content.ts) and prints one line per problem,
 * `<file> <path> (<id>): <what is wrong>; <what to do>`, naming the owner
 * when the fix is another role's. Exits 1 on any problem. With file names,
 * prints only those files' problems. docs/design/content.md has the rest.
 */
const SHIPPED_DIR = fileURLToPath(new URL('../data', import.meta.url));

async function main(argv: readonly string[]): Promise<number> {
  const args = [...argv];
  let dir = SHIPPED_DIR;
  const only: string[] = [];
  while (args.length > 0) {
    const arg = args.shift() ?? '';
    if (arg === '--') continue;
    if (arg === '--help' || arg === '-h') {
      console.log('usage: pnpm content:check [--dir <data directory>] [file...]');
      return 0;
    }
    if (arg === '--dir') {
      const value = args.shift();
      if (value === undefined) {
        console.error('usage: pnpm content:check [--dir <data directory>] [file...]');
        return 2;
      }
      // pnpm runs the script from packages/shared; a relative path is the caller's, from where they typed it.
      dir = resolve(process.env.INIT_CWD ?? process.cwd(), value);
    } else if (arg.startsWith('-')) {
      console.error(`content:check: unknown option ${arg}`);
      return 2;
    } else only.push(arg);
  }

  // The game's data modules import the shipped files as modules, so a shipped file that is not JSON
  // would stop the registry loading with a bundler's error: say it in the command's own words first.
  if (dir === SHIPPED_DIR) {
    const syntax = readDataFiles(dir, listDataFiles(dir)).problems;
    if (syntax.length > 0) {
      for (const line of syntax) console.error(line);
      console.error(`content:check: ${syntax.length} file(s) are not valid JSON; nothing else was checked`);
      return 1;
    }
  }
  let content: typeof ContentModule;
  try {
    content = await import('../src/content.js');
  } catch (error) {
    // A shipped file with a problem throws when its module loads (the same check, at import).
    for (const line of loadFailureLines(error)) console.error(line);
    console.error('content:check: the shipped data has problems; fix these and run it again for the rest');
    return 1;
  }
  const result = runContentCheck({ dir, only, registry: content.CONTENT_FILES, check: content.checkContent });
  for (const line of result.problems) console.error(line);
  (result.code === 0 ? console.log : console.error)(result.summary);
  return result.code;
}

process.exitCode = await main(process.argv.slice(2));
