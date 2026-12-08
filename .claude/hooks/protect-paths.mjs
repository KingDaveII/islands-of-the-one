#!/usr/bin/env node
/**
 * The producer's sessions' path guard: a PreToolUse hook (run by protect-paths.sh) on
 * Edit|Write|NotebookEdit and on Bash. It does nothing unless IOT_NIGHTLY=1.
 *
 * It blocks (exit 2, the reason on stderr):
 *   - an edit to a protected path, with the guard's own list (PROTECTED in
 *     tools/guard-paths.mjs, imported here, never copied);
 *   - a Bash command that writes to a protected path by the obvious routes: a redirection, `tee`,
 *     `sed -i`/`perl -i`, `mv`, `cp` (onto one), `rm`, `touch`, `truncate`, `ln`, `chmod`,
 *     `git checkout`/`restore`/`rm`/`mv` of those paths, also inside `bash -c '…'` and `$(…)`;
 *   - a Bash command that calls api.pixellab.ai for anything but `GET /v2/balance`;
 *   - `git push` to a branch that does not start with `claude/`, and `git push --force` in every
 *     form (`-f`, `--force-with-lease`, `--force-if-includes`, a `+refspec`, `--mirror`).
 *
 * BEST EFFORT. It reads a command the way a shell roughly would and catches drift and accidents,
 * not intent: `node -e`, `python -c`, a script file, an alias or an unusual quoting can still
 * write anywhere. The guard check on every claude/ PR and David's review are the real gates.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isAbsolute, join, normalize, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));

/** The guard's list and match, from tools/guard-paths.mjs in this checkout (itself protected). */
async function loadGuard(projectDir) {
  const mod = await import(pathToFileURL(join(projectDir, 'tools/guard-paths.mjs')).href);
  return { entries: mod.PROTECTED, covers: mod.covers };
}

// ---------------------------------------------------------------------------------------------
// A rough shell lexer: words (quotes removed), separators and redirections.

/**
 * Splits a command into simple commands. Each is `{ words, redirects }`; a redirect is
 * `{ op, target }`. Quotes group words and are removed; `$(…)` and backticks are returned as
 * nested commands in `subs` so they can be checked too.
 * @param {string} src
 */
export function lex(src) {
  const commands = [];
  const subs = [];
  let words = [];
  let redirects = [];
  let word = '';
  let inWord = false;
  let pendingRedirect = null;

  const endWord = () => {
    if (!inWord) return;
    if (pendingRedirect) {
      redirects.push({ op: pendingRedirect, target: word });
      pendingRedirect = null;
    } else {
      words.push(word);
    }
    word = '';
    inWord = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0 || redirects.length > 0) commands.push({ words, redirects });
    words = [];
    redirects = [];
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\' && i + 1 < src.length) {
      if (src[i + 1] !== '\n') word += src[i + 1];
      inWord = inWord || src[i + 1] !== '\n';
      i++;
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1);
      const stop = end < 0 ? src.length : end;
      word += src.slice(i + 1, stop);
      inWord = true;
      i = stop;
    } else if (c === '"') {
      let j = i + 1;
      for (; j < src.length && src[j] !== '"'; j++) {
        if (src[j] === '\\' && j + 1 < src.length) {
          word += src[j + 1];
          j++;
        } else if (src[j] === '$' && src[j + 1] === '(') {
          const close = matchParen(src, j + 1);
          subs.push(src.slice(j + 2, close));
          word += src.slice(j, close + 1);
          j = close;
        } else if (src[j] === '`') {
          const close = src.indexOf('`', j + 1);
          const stop = close < 0 ? src.length : close;
          subs.push(src.slice(j + 1, stop));
          word += src.slice(j, stop + 1);
          j = stop;
        } else {
          word += src[j];
        }
      }
      inWord = true;
      i = j;
    } else if (c === '$' && src[i + 1] === '(') {
      const close = matchParen(src, i + 1);
      subs.push(src.slice(i + 2, close));
      word += src.slice(i, close + 1);
      inWord = true;
      i = close;
    } else if (c === '`') {
      const close = src.indexOf('`', i + 1);
      const stop = close < 0 ? src.length : close;
      subs.push(src.slice(i + 1, stop));
      i = stop;
    } else if (c === '#' && !inWord) {
      const nl = src.indexOf('\n', i);
      i = nl < 0 ? src.length : nl - 1;
    } else if (c === ' ' || c === '\t') {
      endWord();
    } else if (c === '\n' || c === ';' || c === '(' || c === ')' || c === '{' || c === '}') {
      if ((c === '{' || c === '}') && inWord) {
        word += c;
        continue;
      }
      endCommand();
    } else if (c === '|' || c === '&') {
      // `&>` and `&>>` redirect both streams; `|`, `||`, `&`, `&&` end a command.
      if (c === '&' && src[i + 1] === '>') {
        endWord();
        const op = src[i + 2] === '>' ? '&>>' : '&>';
        i += op.length - 1;
        pendingRedirect = op;
        continue;
      }
      if (src[i + 1] === c) i++;
      endCommand();
    } else if (c === '>' || c === '<') {
      // A fd number right before (`2>`) belongs to the operator, not a word.
      if (inWord && /^\d+$/.test(word)) {
        word = '';
        inWord = false;
      } else {
        endWord();
      }
      let op = c;
      if (src[i + 1] === '>' && c === '>') op = '>>';
      else if (src[i + 1] === '|' && c === '>') op = '>|';
      else if (src[i + 1] === '&') op = c + '&';
      else if (c === '<' && src[i + 1] === '<') op = '<<';
      i += op.length - 1;
      pendingRedirect = op;
    } else {
      word += c;
      inWord = true;
    }
  }
  endCommand();
  return { commands, subs };
}

function matchParen(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return src.length;
}

// ---------------------------------------------------------------------------------------------
// The rules.

const WRAPPERS = new Set([
  'sudo',
  'env',
  'command',
  'nohup',
  'time',
  'exec',
  'nice',
  'xargs',
  'builtin',
]);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash']);
/** Commands that change every path they are given. */
const CHANGES_ALL = new Set([
  'rm',
  'rmdir',
  'unlink',
  'mv',
  'touch',
  'truncate',
  'chmod',
  'chown',
  'shred',
]);
/** Commands that write only their last path (the destination). */
const CHANGES_LAST = new Set(['cp', 'ln', 'install', 'rsync']);

/**
 * @typedef {{ projectDir: string, cwd: string, entries: string[],
 *   covers: (entry: string, path: string) => boolean, currentBranch: () => string | null }} Ctx
 */

/** The protected entry a path falls under, or null. Paths outside the project are never protected. */
export function protectedEntry(path, ctx) {
  if (typeof path !== 'string' || path === '') return null;
  let p = path.replace(/^~(?=\/|$)/, process.env.HOME ?? '~');
  // `$CLAUDE_PROJECT_DIR/…` and friends: the project root.
  p = p.replace(/^\$\{?(CLAUDE_PROJECT_DIR|PWD)\}?(?=\/|$)/, ctx.projectDir);
  const abs = isAbsolute(p) ? normalize(p) : normalize(join(ctx.cwd, p));
  const rel = relative(ctx.projectDir, abs);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  const posix = rel.split('\\').join('/');
  for (const entry of ctx.entries) {
    if (ctx.covers(entry, posix)) return entry;
    // The folder itself (`rm -rf steering`) is the folder's entry too.
    if (entry.endsWith('/') && (posix === entry.slice(0, -1) || `${posix}/` === entry))
      return entry;
  }
  return null;
}

/** Why an edit tool's call is blocked, or null. */
export function checkEdit(input, ctx) {
  const path = input?.file_path ?? input?.notebook_path ?? input?.path;
  const entry = protectedEntry(path, ctx);
  return entry
    ? `protect-paths: ${path} is a protected path (${entry}). The producer's sessions never change it; ` +
        'write what should change in the report for David instead.'
    : null;
}

/** Why a Bash command is blocked, or null. */
export function checkBash(command, ctx) {
  if (typeof command !== 'string') return null;
  return checkPixellab(command) ?? checkShell(command, ctx, 0);
}

function checkShell(command, ctx, depth) {
  if (depth > 4) return null;
  const { commands, subs } = lex(command);
  for (const cmd of commands) {
    const why = checkCommand(cmd, ctx, depth);
    if (why) return why;
  }
  for (const sub of subs) {
    const why = checkShell(sub, ctx, depth + 1);
    if (why) return why;
  }
  return null;
}

const blocked = (what, path, entry) =>
  `protect-paths: ${what} writes to ${path}, a protected path (${entry}). The producer's sessions never ` +
  'change it; write what should change in the report for David instead.';

function checkCommand({ words, redirects }, ctx, depth) {
  for (const { op, target } of redirects) {
    if (op.startsWith('>') || op.startsWith('&>')) {
      const entry = protectedEntry(target, ctx);
      if (entry) return blocked(`a redirection (${op})`, target, entry);
    }
  }

  // Skip variable assignments and wrappers to reach the program.
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) i++;
    else if (WRAPPERS.has(w)) {
      i++;
      while (i < words.length && words[i].startsWith('-')) i++;
    } else break;
  }
  const args = words.slice(i + 1);
  const prog = (words[i] ?? '').split('/').pop() ?? '';
  const paths = args.filter((a) => !a.startsWith('-'));
  const first = (list) => {
    for (const p of list) {
      const entry = protectedEntry(p, ctx);
      if (entry) return { p, entry };
    }
    return null;
  };

  if (SHELLS.has(prog) || prog === 'eval') {
    const c = prog === 'eval' ? args.join(' ') : args[args.indexOf('-c') + 1];
    if (prog === 'eval' || args.includes('-c')) {
      if (c !== undefined) return checkShell(c, ctx, depth + 1);
    }
    return null;
  }
  if (prog === 'tee') {
    const hit = first(paths);
    return hit ? blocked('tee', hit.p, hit.entry) : null;
  }
  if (prog === 'sed' || prog === 'perl') {
    const inPlace = args.some((a) => /^-[a-zA-Z]*i/.test(a) || a.startsWith('--in-place'));
    const hit = inPlace ? first(paths) : null;
    return hit ? blocked(`${prog} -i`, hit.p, hit.entry) : null;
  }
  if (CHANGES_ALL.has(prog)) {
    const hit = first(paths);
    return hit ? blocked(prog, hit.p, hit.entry) : null;
  }
  if (CHANGES_LAST.has(prog)) {
    const t = args.indexOf('-t');
    const dest =
      t >= 0
        ? args[t + 1]
        : (args.find((a) => a.startsWith('--target-directory='))?.split('=')[1] ?? paths.at(-1));
    const entry = protectedEntry(dest, ctx);
    return entry ? blocked(prog, dest, entry) : null;
  }
  if (prog === 'git') return checkGit(args, ctx);
  return null;
}

/** Git's own options before the subcommand, and those that take a value. */
function gitSubcommand(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(args[i])) i += 2;
    else i++;
  }
  return { sub: args[i], rest: args.slice(i + 1) };
}

function checkGit(args, ctx) {
  const { sub, rest } = gitSubcommand(args);
  if (sub === 'push') return checkPush(rest, ctx);
  if (['checkout', 'restore', 'rm', 'mv'].includes(sub)) {
    // `git checkout <branch>` names no path; `git checkout <ref> -- <path>` and `git restore
    // <path>` do. Any word that is a protected path counts.
    for (const a of rest) {
      if (a.startsWith('-')) continue;
      const entry = protectedEntry(a, ctx);
      if (entry) return blocked(`git ${sub}`, a, entry);
    }
  }
  return null;
}

const PUSH_VALUE_OPTS = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);

/** Why a `git push` is blocked, or null. `args` follow the word `push`. */
export function checkPush(args, ctx) {
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (/^--(force|force-with-lease|force-if-includes)(=|$)/.test(a)) {
      return `protect-paths: git push ${a} is a force-push; the producer's sessions never force-push.`;
    }
    if (/^-[a-zA-Z]*f/.test(a) && !a.startsWith('--')) {
      return `protect-paths: git push ${a} is a force-push; the producer's sessions never force-push.`;
    }
    if (a === '--mirror' || a === '--all' || a === '--tags' || a === '--branches') {
      return `protect-paths: git push ${a} pushes more than one claude/ branch; push only claude/… branches.`;
    }
    if (PUSH_VALUE_OPTS.has(a)) {
      i++;
      continue;
    }
    if (a.startsWith('-')) continue;
    positional.push(a);
  }
  const refspecs = positional.slice(1);
  if (refspecs.length === 0) refspecs.push('HEAD');
  for (const spec of refspecs) {
    if (spec.startsWith('+')) {
      return `protect-paths: git push ${spec} is a force-push (a + refspec); the producer's sessions never force-push.`;
    }
    // `src:dst` pushes to dst, `name` to name, `HEAD` (or nothing) to the current branch, and
    // `:dst` deletes dst: each must be a claude/ branch.
    const colon = spec.indexOf(':');
    const src = colon >= 0 ? spec.slice(0, colon) : spec;
    let dest = colon >= 0 && spec.slice(colon + 1) !== '' ? spec.slice(colon + 1) : src;
    if (dest === 'HEAD' || dest === '@') dest = ctx.currentBranch() ?? '';
    dest = dest.replace(/^refs\/heads\//, '');
    if (!dest.startsWith('claude/')) {
      return (
        `protect-paths: git push to "${dest || 'an unknown branch'}" is blocked: the producer's sessions push ` +
        'only to branches that start with claude/.'
      );
    }
  }
  return null;
}

/**
 * Why a command's call to the PixelLab API is blocked, or null. Only `GET /v2/balance` (what the
 * budget hook itself reads) may be called from Bash; generation goes through the MCP and its hook.
 */
export function checkPixellab(command) {
  const urls = [...command.matchAll(/api\.pixellab\.ai(\/[^\s'"`)]*)?/gi)];
  if (urls.length === 0) return null;
  const why =
    'protect-paths: calling api.pixellab.ai from Bash is blocked except GET /v2/balance; ' +
    'generate only through the PixelLab MCP tools, which the budget hook meters.';
  for (const m of urls) {
    const path = (m[1] ?? '').replace(/\?.*$/, '').replace(/\/$/, '');
    if (path !== '/v2/balance') return why;
  }
  const writes =
    /(^|\s)(-X|--request|--method)(\s*|=)(?!GET\b)\S|(^|\s)(-d|--data[\w-]*|-F|--form[\w-]*|--json|-T|--upload-file|--post-data|--post-file)(\s|=|$)|\b(POST|PUT|PATCH|DELETE)\b/;
  return writes.test(command) ? why : null;
}

// ---------------------------------------------------------------------------------------------

/** Why a hook call is blocked, or null. */
export function check(input, ctx) {
  const tool = input?.tool_name;
  if (tool === 'Bash') return checkBash(input?.tool_input?.command, ctx);
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit' || tool === 'MultiEdit') {
    return checkEdit(input?.tool_input, ctx);
  }
  return null;
}

async function main() {
  if (process.env.IOT_NIGHTLY !== '1') return;
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    console.error('protect-paths: the hook input is not JSON, so the call is blocked.');
    process.exit(2);
  }
  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? join(HERE, '../..');
  const cwd = typeof input.cwd === 'string' && input.cwd !== '' ? input.cwd : projectDir;
  const guard = await loadGuard(projectDir);
  const ctx = {
    projectDir,
    cwd,
    ...guard,
    currentBranch: () => {
      try {
        return execFileSync('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], {
          encoding: 'utf8',
          timeout: 5000,
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
      } catch {
        return null;
      }
    },
  };
  const why = check(input, ctx);
  if (why) {
    console.error(why);
    process.exit(2);
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(
      `protect-paths: the hook failed (${err instanceof Error ? err.message : err}), so the call is blocked.`,
    );
    process.exit(2);
  });
}
