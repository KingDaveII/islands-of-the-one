import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkHandDrawn,
  fileHash,
  formatLock,
  HAND_DRAWN_LOCK,
  type HandDrawnLock,
  readLock,
  resolveTargets,
  runOrder,
  scriptPaths,
  sha256,
  withDependents,
} from '../src/handDrawn.js';
import { REPO_ROOT } from '../src/sheets.js';

/**
 * The hand-drawn sheets (#255): ART's Python scripts under art/clean/ are pinned by hash in
 * packages/art-pipeline/hand-drawn.lock.json (`pnpm art:pin`), and art:check fails when a script, a file
 * it read or a file it drew no longer has its pinned hash, or when a script is not pinned at all.
 */
let root: string;

function put(path: string, text: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}
const hashOf = (path: string) => sha256(readFileSync(join(root, path)));

function pinAll(skip: Record<string, string> = {}) {
  const lock: HandDrawnLock = {
    skip,
    scripts: {
      'art/clean/ground/ground.py': {
        reads: {
          'art/clean/ground/ground.py': hashOf('art/clean/ground/ground.py'),
          'art/clean/_lib/lib.py': hashOf('art/clean/_lib/lib.py'),
        },
        writes: {
          'packages/shared/assets/ground.png': hashOf('packages/shared/assets/ground.png'),
        },
      },
      'art/clean/seal/kit.py': {
        reads: {
          'art/clean/seal/kit.py': hashOf('art/clean/seal/kit.py'),
          'packages/shared/assets/ground.png': hashOf('packages/shared/assets/ground.png'),
        },
        writes: {
          'art/clean/prop-seal/idle/frame-0.png': hashOf('art/clean/prop-seal/idle/frame-0.png'),
        },
      },
    },
  };
  put(HAND_DRAWN_LOCK, formatLock(lock));
  return lock;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hand-drawn-'));
  put('art/clean/_lib/lib.py', 'INK = 1\n');
  put('art/clean/ground/ground.py', 'from lib import INK\n');
  put('packages/shared/assets/ground.png', 'ground bytes');
  put('art/clean/seal/kit.py', 'print("seal")\n');
  put('art/clean/prop-seal/idle/frame-0.png', 'seal bytes');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('checkHandDrawn', () => {
  it('passes when every script is pinned or imported and every hash matches', () => {
    pinAll();
    expect(checkHandDrawn(root)).toEqual([]);
  });

  it('passes on a root with no scripts and no lock', () => {
    rmSync(join(root, 'art'), { recursive: true });
    expect(checkHandDrawn(root)).toEqual([]);
  });

  it('fails when a script changed without rerunning it', () => {
    pinAll();
    put('art/clean/seal/kit.py', 'print("seal, redrawn")\n');
    expect(checkHandDrawn(root)).toEqual([
      'art/clean/seal/kit.py changed since it was pinned: run pnpm art:pin art/clean/seal/kit.py and commit what it writes',
    ]);
  });

  it('fails a script whose imported library changed', () => {
    pinAll();
    put('art/clean/_lib/lib.py', 'INK = 2\n');
    expect(checkHandDrawn(root)).toEqual([
      'art/clean/_lib/lib.py, read by art/clean/ground/ground.py, changed since the script was pinned: run pnpm art:pin art/clean/ground/ground.py and commit what it writes',
    ]);
  });

  it('fails a stale drawn sheet, and the script downstream that reads it', () => {
    pinAll();
    put('packages/shared/assets/ground.png', 'edited by hand');
    expect(checkHandDrawn(root)).toEqual([
      'packages/shared/assets/ground.png differs from what art/clean/ground/ground.py draws: run pnpm art:pin art/clean/ground/ground.py and commit what it writes (never edit a drawn file by hand)',
      'packages/shared/assets/ground.png, read by art/clean/seal/kit.py, changed since the script was pinned: run pnpm art:pin art/clean/seal/kit.py and commit what it writes',
    ]);
  });

  it('fails a missing drawn file', () => {
    pinAll();
    unlinkSync(join(root, 'art/clean/prop-seal/idle/frame-0.png'));
    expect(checkHandDrawn(root)).toEqual([
      'art/clean/prop-seal/idle/frame-0.png is missing: run pnpm art:pin art/clean/seal/kit.py and commit what it writes',
    ]);
  });

  it('fails a script that is neither pinned, skipped nor imported, and passes it once skipped', () => {
    pinAll();
    put('art/clean/seal/one_off.py', 'import sys; print(sys.argv[1])\n');
    expect(checkHandDrawn(root)).toEqual([
      `art/clean/seal/one_off.py is not pinned: run pnpm art:pin art/clean/seal/one_off.py and commit ${HAND_DRAWN_LOCK}, or add it to its skip list with the reason`,
    ]);
    pinAll({ 'art/clean/seal/one_off.py': 'takes arguments' });
    expect(checkHandDrawn(root)).toEqual([]);
  });

  it('fails pins and skips of scripts that no longer exist', () => {
    pinAll({ 'art/clean/gone.py': 'gone' });
    unlinkSync(join(root, 'art/clean/seal/kit.py'));
    expect(checkHandDrawn(root)).toEqual([
      `art/clean/gone.py is in the skip list of ${HAND_DRAWN_LOCK} but no longer exists: remove it`,
      `art/clean/seal/kit.py is pinned in ${HAND_DRAWN_LOCK} but no longer exists: run pnpm art:pin --all`,
    ]);
  });

  it('reads a text input checked out with CRLF line endings as the LF file it pinned', () => {
    put('art/clean/_lib/palette.json', '{\n  "ink": 1\n}\n');
    const lock = pinAll();
    const ground = lock.scripts['art/clean/ground/ground.py'];
    if (!ground) throw new Error('fixture lost ground.py');
    ground.reads['art/clean/_lib/palette.json'] = hashOf('art/clean/_lib/palette.json');
    put(HAND_DRAWN_LOCK, formatLock(lock));
    put('art/clean/ground/ground.py', 'from lib import INK\r\n');
    put('art/clean/_lib/lib.py', 'INK = 1\r\n');
    put('art/clean/_lib/palette.json', '{\r\n  "ink": 1\r\n}\r\n');
    expect(checkHandDrawn(root)).toEqual([]);
    // a real change is still a change
    put('art/clean/_lib/lib.py', 'INK = 2\r\n');
    expect(checkHandDrawn(root)).toHaveLength(1);
  });

  it('hashes a drawn PNG byte for byte, CR bytes included', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const lf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0a, 0x1a, 0x0a]);
    expect(fileHash('a/sheet.png', png)).toBe(sha256(png));
    expect(fileHash('a/sheet.png', png)).not.toBe(fileHash('a/sheet.png', lf));
    expect(fileHash('a/script.py', Buffer.from('x = 1\r\n'))).toBe(sha256(Buffer.from('x = 1\n')));
  });

  it('reports a malformed lock instead of throwing', () => {
    put(HAND_DRAWN_LOCK, '{ "scripts": [1] ');
    expect(checkHandDrawn(root)[0]).toMatch(/is not valid JSON/);
    put(HAND_DRAWN_LOCK, '{ "skip": {}, "scripts": { "a.py": { "reads": {} } } }');
    expect(checkHandDrawn(root)).toEqual([
      `${HAND_DRAWN_LOCK} is malformed: rerun pnpm art:pin --all`,
    ]);
  });
});

describe('art:pin planning', () => {
  it('runs a script after the one whose output it reads, and reruns readers downstream', () => {
    const lock = pinAll();
    expect(runOrder(['art/clean/seal/kit.py', 'art/clean/ground/ground.py'], lock.scripts)).toEqual(
      ['art/clean/ground/ground.py', 'art/clean/seal/kit.py'],
    );
    expect(withDependents(['art/clean/ground/ground.py'], lock)).toEqual([
      'art/clean/ground/ground.py',
      'art/clean/seal/kit.py',
    ]);
    expect(withDependents(['art/clean/seal/kit.py'], lock)).toEqual(['art/clean/seal/kit.py']);
  });

  it('reruns every script that patches the same file in place when one of them is re-pinned', () => {
    put('art/clean/glyphs/key_r.py', 'patch r\n');
    put('art/clean/glyphs/touchpad.py', 'patch pad\n');
    put('packages/shared/assets/glyphs.png', 'glyph bytes');
    put('art/clean/glyphs/reader.py', 'read glyphs\n');
    put('art/clean/glyphs/review.png', 'review bytes');
    const lock = pinAll();
    const sheet = { 'packages/shared/assets/glyphs.png': hashOf('packages/shared/assets/glyphs.png') };
    // each patcher reads and writes the sheet, so its trace keeps it only under writes
    lock.scripts['art/clean/glyphs/key_r.py'] = {
      reads: { 'art/clean/glyphs/key_r.py': hashOf('art/clean/glyphs/key_r.py') },
      writes: sheet,
    };
    lock.scripts['art/clean/glyphs/touchpad.py'] = {
      reads: { 'art/clean/glyphs/touchpad.py': hashOf('art/clean/glyphs/touchpad.py') },
      writes: sheet,
    };
    lock.scripts['art/clean/glyphs/reader.py'] = {
      reads: { 'art/clean/glyphs/reader.py': hashOf('art/clean/glyphs/reader.py'), ...sheet },
      writes: { 'art/clean/glyphs/review.png': hashOf('art/clean/glyphs/review.png') },
    };
    const all = [
      'art/clean/glyphs/key_r.py',
      'art/clean/glyphs/reader.py',
      'art/clean/glyphs/touchpad.py',
    ];
    expect(withDependents(['art/clean/glyphs/key_r.py'], lock)).toEqual(all);
    expect(withDependents(['art/clean/glyphs/touchpad.py'], lock)).toEqual(all);
    expect(withDependents(['art/clean/glyphs/reader.py'], lock)).toEqual([
      'art/clean/glyphs/reader.py',
    ]);
  });

  it('names scripts by path or by their art/clean folder; a library names its importers', () => {
    const lock = pinAll({ 'art/clean/seal/one_off.py': 'takes arguments' });
    put('art/clean/seal/one_off.py', '');
    expect(resolveTargets(['seal'], root, lock)).toEqual(['art/clean/seal/kit.py']);
    expect(resolveTargets(['art/clean/ground/ground.py'], root, lock)).toEqual([
      'art/clean/ground/ground.py',
    ]);
    expect(resolveTargets(['art/clean/_lib/lib.py'], root, lock)).toEqual([
      'art/clean/ground/ground.py',
    ]);
    expect(resolveTargets(['--all'], root, lock)).toEqual([
      'art/clean/_lib/lib.py',
      'art/clean/ground/ground.py',
      'art/clean/seal/kit.py',
    ]);
    expect(() => resolveTargets(['nowhere'], root, lock)).toThrow(/names no script/);
  });
});

describe('the committed lock', () => {
  it('pins every script under art/clean/ and every hash matches (a stale hand-drawn sheet fails here)', () => {
    expect(checkHandDrawn(REPO_ROOT)).toEqual([]);
  });

  it('covers the hand-drawn sheets #255 names and the ones added since', () => {
    const { scripts } = readLock(REPO_ROOT);
    for (const s of [
      'art/clean/field-ground/ground.py',
      'art/clean/plot-looks/looks.py',
      'art/clean/hung-weapons/hung.py',
      'art/clean/item-icons/icons.py',
      'art/clean/station-icons/icons.py',
    ])
      expect(Object.keys(scripts)).toContain(s);
    expect(scripts['art/clean/field-ground/ground.py']?.writes).toHaveProperty([
      'packages/shared/assets/field-ground-64px.png',
    ]);
    expect(scriptPaths(REPO_ROOT).length).toBeGreaterThan(Object.keys(scripts).length);
  });

  it('is written in the format art:pin writes', () => {
    const text = readFileSync(join(REPO_ROOT, HAND_DRAWN_LOCK), 'utf8');
    expect(formatLock(readLock(REPO_ROOT))).toBe(text);
  });
});
