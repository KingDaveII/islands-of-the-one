import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ContentFile, ContentReport } from '../src/content.js';

/**
 * The work of `pnpm content:check` (docs/design/content.md), apart from
 * loading the registry: this file imports no game data, so the command can
 * still read a broken data directory and say what is wrong with it. The
 * registry and its check come in as arguments (`content-check.ts` passes
 * `CONTENT_FILES` and `checkContent`; the test passes the same, or fixtures).
 */

/** The sub-directories of `data/` that hold content files, beside `data/` itself. */
export const CONTENT_SUBDIRS = ['script'] as const;

/** Every `.json` file in a data directory and its content sub-directories, as registry names (`items.json`, `script/away.json`), sorted. */
export function listDataFiles(dir: string): string[] {
  const jsonIn = (path: string): string[] =>
    existsSync(path)
      ? readdirSync(path, { withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
          .map((entry) => entry.name)
      : [];
  return [...jsonIn(dir), ...CONTENT_SUBDIRS.flatMap((sub) => jsonIn(join(dir, sub)).map((name) => `${sub}/${name}`))].sort();
}

/** The files parsed, and one line per file that is not valid JSON. */
export function readDataFiles(dir: string, files: readonly string[]): { parsed: Map<string, unknown>; problems: string[] } {
  const parsed = new Map<string, unknown>();
  const problems: string[] = [];
  for (const file of files) {
    try {
      parsed.set(file, JSON.parse(readFileSync(join(dir, ...file.split('/')), 'utf8')) as unknown);
    } catch (error) {
      const why = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ');
      problems.push(`${file}: not valid JSON (${why}); fix the syntax, the content check reads nothing else of the file until then`);
    }
  }
  return { parsed, problems };
}

/** A file argument as a registry name: `packages/shared/data/items.json`, `data/items.json` and `items.json` are all `items.json`. */
export function contentFileName(arg: string): string {
  const path = arg.replaceAll('\\', '/');
  const at = path.lastIndexOf('data/');
  return at >= 0 ? path.slice(at + 'data/'.length) : path;
}

export interface ContentCheckOptions {
  /** The data directory to check. */
  dir: string;
  /** Check only these files (registry names or paths to them); none means all of them. */
  only: readonly string[];
  registry: readonly ContentFile[];
  check: (files: ReadonlyMap<string, unknown>) => ContentReport[];
}

export interface ContentCheckResult {
  /** One line per problem, `<file> <path> (<id>): <what is wrong>; <what to do>`, grouped by file in registry order. */
  problems: string[];
  /** The last line: what was checked and how it went. */
  summary: string;
  /** The exit code: 0 with no problems, 1 with any. */
  code: 0 | 1;
}

const MAIN_REGISTERS = 'MAIN registers it with a validator in packages/shared/src/content.ts (lead-dev)';

/**
 * Check a data directory against the registry. Every registered file with a
 * validator is validated (ids it takes from another file are read from the
 * same directory); a file in the directory the registry doesn't name is a
 * problem, and so is a registered file that is missing. With `only`, the
 * same check runs and only those files' lines are printed.
 */
export function runContentCheck(options: ContentCheckOptions): ContentCheckResult {
  const { dir, registry, check } = options;
  const only = options.only.map(contentFileName);
  const onDisk = listDataFiles(dir);
  const registered = registry.map((entry) => entry.file);
  const wanted = (file: string): boolean => only.length === 0 || only.includes(file);
  const byFile = new Map<string, string[]>();
  const add = (file: string, line: string): void => void byFile.set(file, [...(byFile.get(file) ?? []), line]);

  for (const file of only)
    if (!registered.includes(file) && !onDisk.includes(file)) add(file, `${file}: no such content file; the content files are ${registered.join(', ')}`);
  for (const file of onDisk) if (!registered.includes(file)) add(file, `${file}: not in the content registry; ${MAIN_REGISTERS}`);
  for (const file of registered)
    if (!onDisk.includes(file)) add(file, `${file}: the file is missing; MAIN restores it, or takes it off the registry in packages/shared/src/content.ts (lead-dev)`);

  const read = readDataFiles(dir, onDisk.filter((file) => registered.includes(file)));
  for (const line of read.problems) add(line.slice(0, line.indexOf(':')), line);
  const reports = check(read.parsed);
  for (const report of reports) for (const p of report.problems) add(report.file, `${report.file} ${p}`);

  const order = [...registered, ...[...byFile.keys()].filter((file) => !registered.includes(file)).sort()];
  const problems = order.filter(wanted).flatMap((file) => byFile.get(file) ?? []);
  const checked = reports.filter((report) => wanted(report.file)).length;
  const skipped = registry.filter((entry) => 'outOfScope' in entry && wanted(entry.file) && onDisk.includes(entry.file)).length;
  const files = new Set(order.filter(wanted).filter((file) => byFile.has(file))).size;
  const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
  const summary =
    problems.length === 0
      ? `content:check: ${count(checked, 'file')} checked, ${skipped} out of scope, no problems`
      : `content:check: ${count(problems.length, 'problem')} in ${count(files, 'file')} (${checked} checked, ${skipped} out of scope)`;
  return { problems, summary, code: problems.length === 0 ? 0 : 1 };
}

/**
 * The lines for a registry that would not load: the game's data modules
 * validate the shipped files when they are imported and throw
 * `data/<file>:\n<one problem per line>` on a bad one, before the registry
 * exists. The same problems, in the command's format; only the first bad file
 * is known at that point.
 */
export function loadFailureLines(error: unknown): string[] {
  const message = error instanceof Error ? error.message : String(error);
  const match = /^data\/([^\s:]+):\s*([\s\S]*)$/.exec(message);
  if (!match) return [`content:check: the shipped data would not load: ${message}`];
  const [, file = '', rest = ''] = match;
  return rest
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => `${file} ${line}`);
}
