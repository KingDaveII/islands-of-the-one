import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { PipelineError } from './errors.js';

/**
 * ART's hand-drawn sheets: the Python scripts under art/clean/ that draw a sheet, frames or a review
 * image themselves (field-ground's ground.py, the icon sheets' icons.py, …). CI has no Pillow, so
 * `pnpm art:check` cannot rerun them; instead `pnpm art:pin` reruns them where Python is (traced by
 * py/trace.py) and pins, per script, the hash of every repo file it read (itself and every module it
 * imported, taken from Python's loaded modules, so a cached .pyc cannot hide one; #430) and wrote. The check compares those hashes with the files: a script changed without
 * rerunning it, an input changed under it, or a drawn file edited by hand all fail `pnpm check`.
 *
 * A JSON input the scripts use only part of (items.json for its ids, palette.json for its tokens) is
 * pinned by that part alone: the lock's `jsonFields` names the part, the pinned hash is the hash of the
 * part, and art:pin runs the scripts against the part and nothing else, so what lies outside it cannot
 * have reached a drawn pixel (#288). A price change then needs no re-pin; a new item id does.
 *
 * The scripts are every .py under art/clean/ and under the lock's `roots`: the other places a Python
 * generator with committed outputs lives (art/raw/, tools/, the test fixtures, docs/tasks/; #289).
 */
export const HAND_DRAWN_LOCK = 'packages/art-pipeline/hand-drawn.lock.json';
export const SCRIPT_DIR = 'art/clean';
const TRACER = 'packages/art-pipeline/py/trace.py';

export interface PinnedScript {
  /** repo path → sha256 of every repo file the script read and did not write */
  reads: Record<string, string>;
  /** repo path → sha256 of every repo file the script wrote */
  writes: Record<string, string>;
}

export interface HandDrawnLock {
  /**
   * Where scripts live besides art/clean/: repo-relative folders (every .py under them) or single .py
   * files. Edited by hand, kept by art:pin.
   */
  roots: string[];
  /** scripts not pinned, each with the reason (a one-off pass that takes arguments, a report-only tool) */
  skip: Record<string, string>;
  /**
   * JSON inputs pinned by a part: repo path → the fields that count (`pinnedPart`). Edited by hand,
   * kept by art:pin; a file not listed is pinned whole.
   */
  jsonFields: Record<string, string[]>;
  scripts: Record<string, PinnedScript>;
}

export function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

const toPosix = (p: string) => p.split(sep).join('/');

/** Text inputs, hashed with CRLF turned into LF so a checkout that converts line endings still matches. */
const TEXT_EXTENSIONS = ['.py', '.json', '.txt', '.md', '.csv', '.svg', '.yaml', '.yml', '.toml'];

export const isTextPath = (path: string) =>
  TEXT_EXTENSIONS.some((ext) => path.toLowerCase().endsWith(ext));

/**
 * The hash pinned for a repo file: sha256 of its bytes, with CRLF read as LF in a text file (by
 * extension; a PNG is hashed byte for byte). An LF file hashes the same either way.
 */
export function fileHash(path: string, bytes: Buffer): string {
  if (!isTextPath(path) || !bytes.includes(0x0d)) return sha256(bytes);
  return sha256(Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1'));
}

/**
 * The part of a parsed JSON file that `fields` name, or undefined when they name nothing in it. A field
 * is a path of keys joined by `/`, where `*` stands for every key of an object or every element of an
 * array: items, `*`, id (joined by `/`) is the id of every item, `tokens` the whole tokens object. The part keeps the
 * file's shape and order: an object keeps its named keys in file order, an array keeps its length (an
 * element no field reaches becomes null), so a reordered or added element is a change.
 */
export function pinnedPart(value: unknown, fields: string[]): unknown {
  const walk = (v: unknown, paths: string[][]): unknown => {
    if (paths.some((p) => p.length === 0)) return v;
    const under = (key: string | null) =>
      paths.filter((p) => p[0] === '*' || p[0] === key).map((p) => p.slice(1));
    if (Array.isArray(v)) {
      const tails = under(null);
      if (!tails.length) return undefined;
      const kept = v.map((el) => walk(el, tails));
      return kept.some((el) => el !== undefined) ? kept.map((el) => el ?? null) : undefined;
    }
    if (typeof v !== 'object' || v === null) return undefined;
    const kept: [string, unknown][] = [];
    for (const [key, child] of Object.entries(v)) {
      const tails = under(key);
      const part = tails.length ? walk(child, tails) : undefined;
      if (part !== undefined) kept.push([key, part]);
    }
    return kept.length ? Object.fromEntries(kept) : undefined;
  };
  return walk(
    value,
    fields.map((f) => f.split('/')),
  );
}

/** The text of a file's pinned part: what art:pin gives a script in place of the file, and what is hashed. */
export function pinnedPartText(bytes: Buffer, fields: string[]): string {
  return JSON.stringify(pinnedPart(JSON.parse(bytes.toString('utf8')), fields) ?? null);
}

/**
 * The hash pinned for a file a script read: of its `jsonFields` part when it has one, else of the whole
 * file (`fileHash`). A file that should have a part and no longer parses has a hash no pin matches.
 */
export function pinnedHash(path: string, bytes: Buffer, lock: HandDrawnLock): string {
  const fields = lock.jsonFields[path];
  if (!fields) return fileHash(path, bytes);
  try {
    return sha256(Buffer.from(pinnedPartText(bytes, fields)));
  } catch {
    return 'not valid JSON';
  }
}

/** Caches and installed packages (npm's, and Python's in a virtualenv inside the repo): never a script's input. */
const NOT_PINNED = ['__pycache__', 'node_modules', 'site-packages', '.venv', 'venv'];

/** Folders a walk never enters: those, build output, git's own files. */
const NOT_WALKED = new Set([...NOT_PINNED, 'dist', '.git']);

/**
 * Every .py under art/clean/ and under `roots` (a folder, or one .py file), repo-relative, sorted, each
 * once. A root that does not exist adds nothing (`checkHandDrawn` reports it).
 */
export function scriptPaths(root: string, roots: string[] = []): string[] {
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (NOT_WALKED.has(name)) continue;
      const abs = join(dir, name);
      if (statSync(abs).isDirectory()) walk(abs);
      else if (name.endsWith('.py')) out.add(toPosix(relative(root, abs)));
    }
  };
  for (const top of [SCRIPT_DIR, ...roots]) {
    const abs = join(root, top);
    if (!existsSync(abs)) continue;
    if (statSync(abs).isDirectory()) walk(abs);
    else if (top.endsWith('.py')) out.add(top);
  }
  return [...out].sort();
}

/** A root is a repo-relative posix path that stays in the repo: no leading `/`, no `.` or `..` part, no `\`. */
function isRoots(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.every(
      (r) =>
        typeof r === 'string' &&
        !r.includes('\\') &&
        r.split('/').every((part) => part !== '' && part !== '.' && part !== '..'),
    ) &&
    new Set(v).size === v.length
  );
}

function isRecordOfStrings(v: unknown): v is Record<string, string> {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Object.values(v).every((s) => typeof s === 'string')
  );
}

function isJsonFields(v: unknown): v is Record<string, string[]> {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Object.entries(v).every(
      ([path, fields]) =>
        path.toLowerCase().endsWith('.json') &&
        Array.isArray(fields) &&
        fields.length > 0 &&
        fields.every((f) => typeof f === 'string' && f !== '' && f.split('/').every(Boolean)),
    )
  );
}

/** Reads the lock; a root without one (a test fixture without scripts) has an empty lock. */
export function readLock(root: string): HandDrawnLock {
  const abs = join(root, HAND_DRAWN_LOCK);
  if (!existsSync(abs)) return { roots: [], skip: {}, jsonFields: {}, scripts: {} };
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(abs, 'utf8'));
  } catch (e) {
    throw new PipelineError(`${HAND_DRAWN_LOCK} is not valid JSON: ${(e as Error).message}`);
  }
  const bad = () => new PipelineError(`${HAND_DRAWN_LOCK} is malformed: rerun pnpm art:pin --all`);
  if (typeof json !== 'object' || json === null) throw bad();
  const { roots = [], skip = {}, jsonFields = {}, scripts = {} } = json as Record<string, unknown>;
  if (!isRecordOfStrings(skip) || typeof scripts !== 'object' || scripts === null) throw bad();
  if (!isRoots(roots))
    throw new PipelineError(
      `${HAND_DRAWN_LOCK}: roots must list repo-relative folders or .py files such as "tools", each once, without a trailing slash`,
    );
  if (!isJsonFields(jsonFields))
    throw new PipelineError(
      `${HAND_DRAWN_LOCK}: jsonFields must map a .json path to a list of fields such as "items/*/id"`,
    );
  const pinned: Record<string, PinnedScript> = {};
  for (const [path, entry] of Object.entries(scripts)) {
    if (typeof entry !== 'object' || entry === null) throw bad();
    const { reads, writes } = entry as Record<string, unknown>;
    if (!isRecordOfStrings(reads) || !isRecordOfStrings(writes)) throw bad();
    pinned[path] = { reads, writes };
  }
  return { roots, skip, jsonFields, scripts: pinned };
}

function sorted<T>(rec: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(rec).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function formatLock(lock: HandDrawnLock): string {
  const scripts = sorted(
    Object.fromEntries(
      Object.entries(lock.scripts).map(([k, v]) => [
        k,
        { reads: sorted(v.reads), writes: sorted(v.writes) },
      ]),
    ),
  );
  const jsonFields = sorted(lock.jsonFields);
  const roots = [...lock.roots].sort();
  return `${JSON.stringify({ roots, skip: sorted(lock.skip), jsonFields, scripts }, null, 2)}\n`;
}

/** The scripts that only other scripts import (read by a pinned script, not pinned themselves). */
function libraries(lock: HandDrawnLock, all: string[]): Set<string> {
  const read = new Set(Object.values(lock.scripts).flatMap((s) => Object.keys(s.reads)));
  return new Set(all.filter((p) => read.has(p) && !(p in lock.scripts) && !(p in lock.skip)));
}

/**
 * The art:check half: every script under art/clean/ and the lock's `roots` is pinned, skipped or imported by a pinned one, and
 * every file a pinned script read or wrote still has the pinned hash (for a `jsonFields` input, the hash
 * of its pinned part). One message per problem.
 */
export function checkHandDrawn(root: string): string[] {
  let lock: HandDrawnLock;
  try {
    lock = readLock(root);
  } catch (e) {
    if (!(e instanceof PipelineError)) throw e;
    return [...e.problems];
  }
  const problems: string[] = [];
  const all = scriptPaths(root, lock.roots);
  const libs = libraries(lock, all);
  for (const top of lock.roots) {
    const abs = join(root, top);
    if (!existsSync(abs))
      problems.push(`${top} is in roots of ${HAND_DRAWN_LOCK} but no longer exists: remove it`);
    else if (!statSync(abs).isDirectory() && !top.endsWith('.py'))
      problems.push(
        `${top} is in roots of ${HAND_DRAWN_LOCK} but is neither a folder nor a .py file: remove it`,
      );
  }
  for (const path of all) {
    if (!(path in lock.scripts) && !(path in lock.skip) && !libs.has(path))
      problems.push(
        `${path} is not pinned: run pnpm art:pin ${path} and commit ${HAND_DRAWN_LOCK}, or add it to its skip list with the reason`,
      );
  }
  for (const path of Object.keys(lock.skip)) {
    if (!existsSync(join(root, path)))
      problems.push(
        `${path} is in the skip list of ${HAND_DRAWN_LOCK} but no longer exists: remove it`,
      );
  }
  const everyRead = new Set(Object.values(lock.scripts).flatMap((s) => Object.keys(s.reads)));
  for (const path of Object.keys(lock.jsonFields)) {
    if (!everyRead.has(path))
      problems.push(
        `${path} is in jsonFields of ${HAND_DRAWN_LOCK} but no pinned script reads it: remove it`,
      );
  }
  const hashes = new Map<string, string | null>();
  const hashOf = (path: string) => {
    if (!hashes.has(path)) {
      const abs = join(root, path);
      hashes.set(path, existsSync(abs) ? pinnedHash(path, readFileSync(abs), lock) : null);
    }
    return hashes.get(path);
  };
  for (const [script, pin] of Object.entries(lock.scripts)) {
    const rerun = `run pnpm art:pin ${script} and commit what it writes`;
    if (!existsSync(join(root, script))) {
      problems.push(
        `${script} is pinned in ${HAND_DRAWN_LOCK} but no longer exists: run pnpm art:pin --all`,
      );
      continue;
    }
    for (const [path, hash] of Object.entries(pin.reads)) {
      const now = hashOf(path);
      if (now === hash) continue;
      if (path === script) problems.push(`${script} changed since it was pinned: ${rerun}`);
      else if (now === null)
        problems.push(
          `${path}, read by ${script}, is missing: restore it, or change the script and ${rerun}`,
        );
      else if (lock.jsonFields[path])
        problems.push(
          `the pinned part of ${path} (${lock.jsonFields[path].join(', ')}), read by ${script}, changed since the script was pinned: ${rerun}`,
        );
      else
        problems.push(`${path}, read by ${script}, changed since the script was pinned: ${rerun}`);
    }
    for (const [path, hash] of Object.entries(pin.writes)) {
      const now = hashOf(path);
      if (now === hash) continue;
      if (now === null) problems.push(`${path} is missing: ${rerun}`);
      else
        problems.push(
          `${path} differs from what ${script} draws: ${rerun} (never edit a drawn file by hand)`,
        );
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------------
// art:pin: rerun scripts (needs python3 with Pillow) and pin what they read and wrote.

interface Trace {
  reads: string[];
  writes: string[];
  /** `jsonFields` files the script read whole, around the copy art:pin serves (py/trace.py) */
  unserved?: string[];
}

/** Orders scripts so that one reading another's output runs after it (a cycle keeps the given order). */
export function runOrder(scripts: string[], traces: Record<string, PinnedScript>): string[] {
  const writer = new Map<string, string>();
  for (const s of scripts) for (const w of Object.keys(traces[s]?.writes ?? {})) writer.set(w, s);
  const out: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (s: string) => {
    if (state.get(s)) return;
    state.set(s, 'visiting');
    for (const r of Object.keys(traces[s]?.reads ?? {})) {
      const w = writer.get(r);
      if (w && w !== s) visit(w);
    }
    state.set(s, 'done');
    out.push(s);
  };
  for (const s of scripts) visit(s);
  return out;
}

/**
 * `scripts` plus the pinned scripts that read what they write, import one of them (a pinned script can
 * be another's helper: the concept sheets import each other, the Glowing Shell's board imports
 * icons.py; #430) or write a file they also write, transitively. Two scripts that patch the same file in place (the controller glyphs' `key_r.py` and
 * `touchpad.py`) pin its final hash, and a script's trace drops a file it both reads and writes, so
 * without the second rule re-pinning one would leave the other's pin stale.
 */
export function withDependents(scripts: string[], lock: HandDrawnLock): string[] {
  const out = new Set(scripts);
  let grew = true;
  while (grew) {
    grew = false;
    const written = new Set([...out].flatMap((s) => Object.keys(lock.scripts[s]?.writes ?? {})));
    const touches = (pin: PinnedScript) =>
      Object.keys(pin.reads).some((r) => written.has(r) || out.has(r)) ||
      Object.keys(pin.writes).some((w) => written.has(w));
    for (const [s, pin] of Object.entries(lock.scripts)) {
      if (!out.has(s) && touches(pin)) {
        out.add(s);
        grew = true;
      }
    }
  }
  return [...out].sort();
}

function gitIgnored(root: string, paths: string[]): Set<string> {
  if (!paths.length) return new Set();
  const r = spawnSync('git', ['check-ignore', '--stdin'], {
    cwd: root,
    input: paths.join('\n'),
    encoding: 'utf8',
  });
  return new Set(r.stdout.split('\n').filter(Boolean));
}

/**
 * Writes the pinned part of every `jsonFields` file into `dir` and returns the tracer's map of them
 * (`dir/served.json`: absolute path → absolute path of the copy a script gets instead).
 */
function servePinnedParts(root: string, lock: HandDrawnLock, dir: string): string {
  const served: Record<string, string> = {};
  const problems: string[] = [];
  Object.entries(lock.jsonFields).forEach(([path, fields], i) => {
    const abs = join(root, path);
    if (!existsSync(abs)) {
      problems.push(`${path} is in jsonFields of ${HAND_DRAWN_LOCK} but does not exist`);
      return;
    }
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(abs, 'utf8'));
    } catch (e) {
      problems.push(`${path} is not valid JSON: ${(e as Error).message}`);
      return;
    }
    for (const field of fields) {
      if (pinnedPart(json, [field]) === undefined)
        problems.push(
          `${path} has nothing at ${field}, a field of its jsonFields in ${HAND_DRAWN_LOCK}`,
        );
    }
    const copy = join(dir, `part-${i}.json`);
    writeFileSync(copy, JSON.stringify(pinnedPart(json, fields) ?? null));
    served[abs] = copy;
  });
  if (problems.length) throw new PipelineError(problems);
  const map = join(dir, 'served.json');
  writeFileSync(map, JSON.stringify(served));
  return map;
}

function trace(
  root: string,
  script: string,
  python: string,
  lock: HandDrawnLock,
  served: string,
): Trace {
  const dir = mkdtempSync(join(tmpdir(), 'art-pin-'));
  try {
    const out = join(dir, 'trace.json');
    const r = spawnSync(python, [join(root, TRACER), join(root, script), out, served], {
      cwd: root,
      encoding: 'utf8',
    });
    if (r.error) throw new PipelineError(`art:pin needs ${python} with Pillow: ${r.error.message}`);
    const parts = Object.entries(lock.jsonFields).map(([p, f]) => `${p} (${f.join(', ')})`);
    if (r.status !== 0) {
      throw new PipelineError([
        `${script} failed (exit ${r.status}):`,
        ...r.stderr.trimEnd().split('\n').slice(-12),
        ...(parts.length
          ? [
              `(a script sees only the jsonFields part of ${parts.join(' and ')}; if it needs more, add the field in ${HAND_DRAWN_LOCK})`,
            ]
          : []),
      ]);
    }
    const t = JSON.parse(readFileSync(out, 'utf8')) as Trace;
    const whole = inRepo(root, t.unserved ?? []);
    if (whole.length)
      throw new PipelineError(
        whole.map(
          (p) =>
            `${script} read ${p} without open() or read_text(), so it saw more than the file's jsonFields part: read it with open(), or remove ${p} from jsonFields in ${HAND_DRAWN_LOCK}`,
        ),
      );
    return t;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Keeps the repo files of a trace as repo-relative paths: no stdlib, and nothing under a cache or an installed
 * package's folder (the tracer reports every loaded module's source, so a virtualenv inside the repo would
 * otherwise get all of Pillow pinned).
 */
function inRepo(root: string, paths: string[]): string[] {
  return paths
    .map((p) => toPosix(relative(root, p)))
    .filter(
      (p) =>
        !p.startsWith('..') &&
        !p.startsWith('/') &&
        !p
          .split('/')
          .slice(0, -1)
          .some((part) => NOT_PINNED.includes(part)),
    )
    .filter(
      (p) => p !== HAND_DRAWN_LOCK && existsSync(join(root, p)) && statSync(join(root, p)).isFile(),
    );
}

/**
 * The scripts an art:pin argument names: a script's path, or a folder (its repo path, or its path under
 * art/clean/) for all its scripts. `--all` is every script under art/clean/ and the lock's roots.
 */
export function resolveTargets(args: string[], root: string, lock: HandDrawnLock): string[] {
  const all = scriptPaths(root, lock.roots);
  if (args.includes('--all')) return all.filter((p) => !(p in lock.skip));
  const out = new Set<string>();
  const libs = libraries(lock, all);
  for (const arg of args) {
    const a = arg.replace(/\/+$/, '');
    const hits = all.filter(
      (p) => p === a || p.startsWith(`${a}/`) || p.startsWith(`${SCRIPT_DIR}/${a}/`),
    );
    if (!hits.length)
      throw new PipelineError(
        `${arg} names no script under ${SCRIPT_DIR}/ or the roots of ${HAND_DRAWN_LOCK}`,
      );
    for (const h of hits) {
      if (h in lock.skip) continue;
      // a library: rerun the scripts that import it
      if (libs.has(h)) {
        for (const [s, pinned] of Object.entries(lock.scripts)) if (h in pinned.reads) out.add(s);
      } else out.add(h);
    }
  }
  return [...out].sort();
}

export interface PinResult {
  pinned: string[];
  libraries: string[];
  /** files the reruns wrote that now differ from git's index (what to review and commit) */
  changed: string[];
}

/** True when some script read a file that a script after it in `order` wrote. */
function outOfOrder(order: string[], traces: Record<string, Trace>): boolean {
  return order.some((s, i) =>
    order
      .slice(i + 1)
      .some((later) => traces[later]?.writes.some((w) => traces[s]?.reads.includes(w))),
  );
}

const asPins = (traces: Record<string, Trace>): Record<string, PinnedScript> =>
  Object.fromEntries(
    Object.entries(traces).map(([s, t]) => [
      s,
      {
        reads: Object.fromEntries(t.reads.map((r) => [r, ''])),
        writes: Object.fromEntries(t.writes.map((w) => [w, ''])),
      },
    ]),
  );

/**
 * Reruns `targets` and the pinned scripts downstream of them, in dependency order (again in the order the
 * traces give when a script turns out to read what a later one writes), then writes the lock. A script
 * that writes no committed file must be imported by a pinned one (a library) or be in the skip list.
 */
export function pin(
  root: string,
  targets: string[],
  python = process.env.PYTHON ?? 'python3',
): PinResult {
  const lock = readLock(root);
  const scripts = withDependents(targets, lock);
  let traces: Record<string, Trace> = {};
  let order = runOrder(scripts, lock.scripts);
  const partsDir = mkdtempSync(join(tmpdir(), 'art-pin-parts-'));
  try {
    const served = servePinnedParts(root, lock, partsDir);
    for (let pass = 0; pass < 3; pass++) {
      traces = {};
      for (const script of order) {
        const t = trace(root, script, python, lock, served);
        const writes = inRepo(root, t.writes);
        // the parts were cut before the run, so a script may not rewrite a file pinned by its part
        const rewritten = writes.filter((w) => w in lock.jsonFields);
        if (rewritten.length)
          throw new PipelineError(
            `${script} writes ${rewritten.join(', ')}: a file a script writes cannot be in jsonFields of ${HAND_DRAWN_LOCK}`,
          );
        traces[script] = {
          reads: inRepo(root, t.reads).filter((p) => !writes.includes(p)),
          writes,
        };
      }
      if (!outOfOrder(order, traces)) break;
      order = runOrder(scripts, asPins(traces));
    }
  } finally {
    rmSync(partsDir, { recursive: true, force: true });
  }

  const allWrites = [...new Set(Object.values(traces).flatMap((t) => t.writes))];
  const ignored = gitIgnored(root, allWrites);
  const hash = (p: string) => pinnedHash(p, readFileSync(join(root, p)), lock);
  const done = new Set(scripts);
  const next: HandDrawnLock = {
    roots: [...lock.roots],
    skip: { ...lock.skip },
    jsonFields: { ...lock.jsonFields },
    scripts: Object.fromEntries(Object.entries(lock.scripts).filter(([s]) => !done.has(s))),
  };
  const result: PinResult = { pinned: [], libraries: [], changed: [] };
  for (const script of scripts) {
    const t = traces[script];
    const writes = (t?.writes ?? []).filter((w) => !ignored.has(w));
    if (!t || !writes.length) continue;
    next.scripts[script] = {
      reads: Object.fromEntries(t.reads.map((r) => [r, hash(r)])),
      writes: Object.fromEntries(writes.map((w) => [w, hash(w)])),
    };
    result.pinned.push(script);
  }
  // a script that wrote nothing is a library when a pinned script imports it, else a problem
  const libs = libraries(next, scriptPaths(root, lock.roots));
  const problems: string[] = [];
  for (const script of scripts) {
    if (script in next.scripts) continue;
    if (libs.has(script)) result.libraries.push(script);
    else
      problems.push(
        `${script} wrote no committed file: if it takes arguments or only reports, add it to the skip list of ${HAND_DRAWN_LOCK} with the reason`,
      );
  }
  const kept = allWrites.filter((w) => !ignored.has(w));
  if (kept.length) {
    const st = spawnSync('git', ['status', '--porcelain', '--', ...kept], {
      cwd: root,
      encoding: 'utf8',
    });
    result.changed = st.stdout
      .split('\n')
      .filter(Boolean)
      .map((l) => l.slice(3));
  }
  writeFileSync(join(root, HAND_DRAWN_LOCK), formatLock(next));
  if (problems.length) throw new PipelineError(problems);
  return result;
}
