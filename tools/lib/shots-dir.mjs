/**
 * Where a screenshot script saves, for every `tools/screenshots*.mjs` (#483, #503). One rule, so no
 * script carries its own default:
 *
 * - with an `outDir` argument: that folder;
 * - without one: `test-results/<the script's name>` (git-ignored), with `sub` under it for a script
 *   that has several modes.
 *
 * Never a folder under `docs/`: the shots committed there (`docs/screenshots/<n>`,
 * `docs/reports/media/<session>`) are that task's record, of the game as it was that day, and a plain
 * rerun must not overwrite them. To replace a record on purpose, name its folder.
 */
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repo's root (this file is tools/lib/shots-dir.mjs). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * The folder to save to. `arg` is the script's `outDir` argument (absent or empty: the default),
 * `scriptUrl` its `import.meta.url`, `sub` an optional folder under the default. `root` and `cwd`
 * are parameters only so the test can give it a made-up machine.
 */
export function shotsDir(arg, scriptUrl, sub = '', { root = ROOT, cwd = process.cwd() } = {}) {
  if (typeof arg === 'string' && arg !== '') return resolve(cwd, arg);
  const name = basename(fileURLToPath(scriptUrl)).replace(/\.mjs$/, '');
  return join(root, 'test-results', name, sub);
}
