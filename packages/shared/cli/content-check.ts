import * as nodeModule from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type * as ContentModule from '../src/content.js';
import { collectShippedProblems, shippedProblems } from '../src/shipped.js';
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

/**
 * A shipped file that is not JSON at all cannot be imported, so no module that reads it would load. For this run
 * such a file is imported as `{}`: its module notes that as problems and loads with its stand-in like any other bad
 * file, and the check reports the file as not valid JSON from disk.
 */
function standInForBrokenJson(): void {
  const broken = new Set(
    readDataFiles(SHIPPED_DIR, listDataFiles(SHIPPED_DIR)).problems.map((line) => pathToFileURL(join(SHIPPED_DIR, ...line.slice(0, line.indexOf(':')).split('/'))).href),
  );
  if (broken.size === 0) return;
  // registerHooks came with Node 22.15; the root package.json's `engines` allows 22.13 (#361). On an older Node the
  // import below fails on the broken file, and main() reports it as not valid JSON without the other files' problems.
  const registerHooks: typeof nodeModule.registerHooks | undefined = nodeModule.registerHooks;
  if (typeof registerHooks !== 'function') return;
  registerHooks({
    load: (url, context, nextLoad) => (broken.has(url) ? { format: 'json', source: '{}', shortCircuit: true } : nextLoad(url, context)),
  });
}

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

  // The data modules validate the shipped files as they load and throw on a bad one. This command has to load them
  // all to reach the validators, so it turns the throw into a note first (src/shipped.ts): a module whose file has
  // problems loads with an empty stand-in, and the check below reads every file from disk and reports each one.
  collectShippedProblems();
  standInForBrokenJson();
  let content: typeof ContentModule;
  try {
    content = await import('../src/content.js');
  } catch (error) {
    // Not a validator's problem: a shipped file that is not JSON at all, which no module can import.
    const syntax = dir === SHIPPED_DIR ? [] : readDataFiles(SHIPPED_DIR, listDataFiles(SHIPPED_DIR)).problems;
    for (const line of [...readDataFiles(dir, listDataFiles(dir)).problems, ...syntax, ...loadFailureLines(error, shippedProblems())]) console.error(line);
    console.error('content:check: the shipped data would not load, so the validators could not run; fix these and run it again for the rest');
    return 1;
  }
  const result = runContentCheck({ dir, only, registry: content.CONTENT_FILES, check: content.checkContent });
  for (const line of result.problems) console.error(line);
  (result.code === 0 ? console.log : console.error)(result.summary);
  // Another directory was checked against shipped data that has problems of its own: say so, they are not in the lines above.
  if (dir !== SHIPPED_DIR && shippedProblems().size > 0) {
    console.error(`content:check: the shipped data has problems too (${[...shippedProblems().keys()].join(', ')}); run it without --dir for them`);
    return 1;
  }
  return result.code;
}

process.exitCode = await main(process.argv.slice(2));
