import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkHandDrawn,
  fileHash,
  formatLock,
  HAND_DRAWN_LOCK,
  type HandDrawnLock,
  pin,
  pinnedHash,
  pinnedPart,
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

function pinAll(skip: Record<string, string> = {}, roots: string[] = []) {
  const lock: HandDrawnLock = {
    roots,
    skip,
    jsonFields: {},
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

/**
 * #288: a JSON input pinned by a part (the lock's jsonFields). The fixture is the item icons' case: a
 * script that draws one cell per item id and reads nothing else of items.json.
 */
const ITEMS = 'packages/shared/data/items.json';
const ICONS = 'art/clean/icons/icons.py';
const ICONS_SHEET = 'packages/shared/assets/icons.txt';
const itemsJson = (items: object[], comment = 'the items') =>
  `${JSON.stringify({ $comment: comment, items }, null, 2)}\n`;
const GIN = { id: 'sealed-gin', name: 'Sealed gin', price: 1 };
const LOG = { id: 'twisted-log', name: 'Twisted log', price: 4 };

function pinIcons(fields: string[] | null) {
  put(ITEMS, itemsJson([GIN, LOG]));
  put(ICONS, 'draw one cell per item id\n');
  put(ICONS_SHEET, 'sealed-gin twisted-log');
  const lock = pinAll();
  if (fields) lock.jsonFields[ITEMS] = fields;
  lock.scripts[ICONS] = {
    reads: {
      [ICONS]: hashOf(ICONS),
      [ITEMS]: pinnedHash(ITEMS, readFileSync(join(root, ITEMS)), lock),
    },
    writes: { [ICONS_SHEET]: hashOf(ICONS_SHEET) },
  };
  put(HAND_DRAWN_LOCK, formatLock(lock));
  return lock;
}
const partChanged = `the pinned part of ${ITEMS} (items/*/id), read by ${ICONS}, changed since the script was pinned: run pnpm art:pin ${ICONS} and commit what it writes`;

describe('a JSON input pinned by a part (jsonFields)', () => {
  it('cuts the named fields out of a file, keeping its shape and order', () => {
    const file = { $comment: 'c', items: [GIN, LOG], tokens: { ink: '#000', bone: '#fff' } };
    expect(pinnedPart(file, ['items/*/id'])).toEqual({
      items: [{ id: 'sealed-gin' }, { id: 'twisted-log' }],
    });
    expect(pinnedPart(file, ['tokens', 'items/*/price'])).toEqual({
      items: [{ price: 1 }, { price: 4 }],
      tokens: { ink: '#000', bone: '#fff' },
    });
    expect(pinnedPart(file, ['tokens/*'])).toEqual({ tokens: file.tokens });
    // an element no field reaches keeps its place
    expect(pinnedPart({ items: [GIN, { name: 'no id' }] }, ['items/*/id'])).toEqual({
      items: [{ id: 'sealed-gin' }, null],
    });
    expect(pinnedPart(file, ['nothing/here'])).toBeUndefined();
    expect(pinnedPart(file, ['items/*/id/deeper'])).toBeUndefined();
  });

  it('passes a price, a card text or a comment change in items.json without a re-pin', () => {
    pinIcons(['items/*/id']);
    expect(checkHandDrawn(root)).toEqual([]);
    put(
      ITEMS,
      itemsJson(
        [
          { ...GIN, price: 3 },
          { ...LOG, name: 'Twisted log, dried', from: 'trees' },
        ],
        'new',
      ),
    );
    expect(checkHandDrawn(root)).toEqual([]);
    // and however the file is laid out
    put(ITEMS, JSON.stringify({ items: [GIN, LOG] }));
    expect(checkHandDrawn(root)).toEqual([]);
  });

  it('fails the same price change when the file is pinned whole', () => {
    pinIcons(null);
    put(ITEMS, itemsJson([{ ...GIN, price: 3 }, LOG]));
    expect(checkHandDrawn(root)).toEqual([
      `${ITEMS}, read by ${ICONS}, changed since the script was pinned: run pnpm art:pin ${ICONS} and commit what it writes`,
    ]);
  });

  it('fails a new item, a renamed id, a removed item and a new order until re-pinned', () => {
    pinIcons(['items/*/id']);
    for (const items of [
      [GIN, LOG, { id: 'ration', name: 'Ration', price: 2 }],
      [GIN, { ...LOG, id: 'bent-log' }],
      [GIN],
      [LOG, GIN],
    ]) {
      put(ITEMS, itemsJson(items));
      expect(checkHandDrawn(root)).toEqual([partChanged]);
    }
  });

  it('fails a palette colour change inside the pinned part, and passes one outside it', () => {
    const PALETTE = 'packages/shared/data/palette.json';
    const palette = (ink: string, clay: string) =>
      JSON.stringify({ source: 'note', tokens: { ink }, clay: { skin: clay } });
    put(PALETTE, palette('#141021', '#8c7f6e'));
    const lock = pinAll();
    lock.jsonFields[PALETTE] = ['tokens'];
    const ground = lock.scripts['art/clean/ground/ground.py'];
    if (!ground) throw new Error('fixture lost ground.py');
    ground.reads[PALETTE] = pinnedHash(PALETTE, readFileSync(join(root, PALETTE)), lock);
    put(HAND_DRAWN_LOCK, formatLock(lock));
    put(PALETTE, palette('#141021', '#e8e2d6'));
    expect(checkHandDrawn(root)).toEqual([]);
    put(PALETTE, palette('#141022', '#8c7f6e'));
    expect(checkHandDrawn(root)).toEqual([
      `the pinned part of ${PALETTE} (tokens), read by art/clean/ground/ground.py, changed since the script was pinned: run pnpm art:pin art/clean/ground/ground.py and commit what it writes`,
    ]);
  });

  it('still fails a changed script and a hand-edited drawn file', () => {
    pinIcons(['items/*/id']);
    put(ICONS, 'draw one cell per item id, bigger\n');
    put(ICONS_SHEET, 'edited by hand');
    expect(checkHandDrawn(root)).toEqual([
      `${ICONS} changed since it was pinned: run pnpm art:pin ${ICONS} and commit what it writes`,
      `${ICONS_SHEET} differs from what ${ICONS} draws: run pnpm art:pin ${ICONS} and commit what it writes (never edit a drawn file by hand)`,
    ]);
  });

  it('fails when the fields are edited without a re-pin, or the file stops being JSON or goes missing', () => {
    const lock = pinIcons(['items/*/id']);
    put(HAND_DRAWN_LOCK, formatLock({ ...lock, jsonFields: { [ITEMS]: ['items/*/name'] } }));
    expect(checkHandDrawn(root)).toEqual([partChanged.replace('items/*/id', 'items/*/name')]);
    put(HAND_DRAWN_LOCK, formatLock({ ...lock, jsonFields: {} }));
    expect(checkHandDrawn(root)).toHaveLength(1);
    put(HAND_DRAWN_LOCK, formatLock(lock));
    expect(checkHandDrawn(root)).toEqual([]);
    put(ITEMS, '{ "items": [');
    expect(checkHandDrawn(root)).toEqual([partChanged]);
    unlinkSync(join(root, ITEMS));
    expect(checkHandDrawn(root)[0]).toMatch(/items\.json, read by .* is missing/);
  });

  it('fails fields for a file no pinned script reads, and a malformed jsonFields', () => {
    const lock = pinIcons(['items/*/id']);
    put(
      HAND_DRAWN_LOCK,
      formatLock({ ...lock, jsonFields: { ...lock.jsonFields, 'a/unread.json': ['x'] } }),
    );
    expect(checkHandDrawn(root)).toEqual([
      `a/unread.json is in jsonFields of ${HAND_DRAWN_LOCK} but no pinned script reads it: remove it`,
    ]);
    for (const bad of [
      { [ITEMS]: [] },
      { [ITEMS]: 'items' },
      { [ITEMS]: ['items//id'] },
      { 'a.py': ['x'] },
    ]) {
      put(HAND_DRAWN_LOCK, JSON.stringify({ skip: {}, jsonFields: bad, scripts: {} }));
      expect(checkHandDrawn(root)[0]).toMatch(
        /jsonFields must map a \.json path to a list of fields/,
      );
    }
  });
});

/**
 * art:pin itself, with scripts that need no Pillow. It is what makes a part sound: the script runs
 * against the part alone, so a field outside it cannot have reached what the script drew.
 */
const python = process.env.PYTHON ?? 'python3';
const hasPython = spawnSync(python, ['--version']).status === 0;

describe.runIf(hasPython)('art:pin with jsonFields (runs python3)', () => {
  const DRAW = `import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
data = json.loads((ROOT / "${ITEMS}").read_text())
FIELD = "id"
(ROOT / "${ICONS_SHEET}").write_text(" ".join(str(it[FIELD]) for it in data["items"]) + "|" + ",".join(data))
`;
  function lockWith(fields: string[] | null) {
    rmSync(join(root, 'art/clean'), { recursive: true });
    cpSync(join(REPO_ROOT, 'packages/art-pipeline/py'), join(root, 'packages/art-pipeline/py'), {
      recursive: true,
    });
    put(ITEMS, itemsJson([GIN, LOG]));
    put(ICONS, DRAW);
    put(
      HAND_DRAWN_LOCK,
      formatLock({
        roots: [],
        skip: {},
        jsonFields: fields ? { [ITEMS]: fields } : {},
        scripts: {},
      }),
    );
  }
  const drawn = () => readFileSync(join(root, ICONS_SHEET), 'utf8');

  it('gives the script only the pinned part, and pins the hash of that part', () => {
    lockWith(['items/*/id']);
    expect(pin(root, [ICONS], python).pinned).toEqual([ICONS]);
    // the script saw no $comment, no name and no price
    expect(drawn()).toBe('sealed-gin twisted-log|items');
    const lock = readLock(root);
    expect(lock.jsonFields).toEqual({ [ITEMS]: ['items/*/id'] });
    expect(lock.scripts[ICONS]?.reads[ITEMS]).toBe(
      sha256(Buffer.from('{"items":[{"id":"sealed-gin"},{"id":"twisted-log"}]}')),
    );
    expect(checkHandDrawn(root)).toEqual([]);
    put(ITEMS, itemsJson([{ ...GIN, price: 9 }, LOG]));
    expect(checkHandDrawn(root)).toEqual([]);
    put(ITEMS, itemsJson([GIN, LOG, { id: 'ration' }]));
    expect(checkHandDrawn(root)).toEqual([partChanged]);
  });

  it('pins the whole file, and the script sees all of it, without jsonFields', () => {
    lockWith(null);
    pin(root, [ICONS], python);
    expect(drawn()).toBe('sealed-gin twisted-log|$comment,items');
    expect(readLock(root).scripts[ICONS]?.reads[ITEMS]).toBe(hashOf(ITEMS));
  });

  it('refuses to pin a script that uses a field outside the part', () => {
    lockWith(['items/*/id']);
    put(ICONS, DRAW.replace('FIELD = "id"', 'FIELD = "price"'));
    expect(() => pin(root, [ICONS], python)).toThrow(/failed \(exit 1\)[^]*KeyError[^]*jsonFields/);
  });

  it('refuses to pin a script that reads the whole file around open()', () => {
    lockWith(['items/*/id']);
    put(
      ICONS,
      DRAW.replace(
        `json.loads((ROOT / "${ITEMS}").read_text())`,
        `json.loads(__import__("io").FileIO(ROOT / "${ITEMS}").read())`,
      ),
    );
    expect(() => pin(root, [ICONS], python)).toThrow(/without open\(\) or read_text\(\)/);
  });

  it('refuses fields that name nothing in the file', () => {
    lockWith(['items/*/id', 'tokens']);
    expect(() => pin(root, [ICONS], python)).toThrow(/has nothing at tokens/);
  });
});

/**
 * Imports (#430). Python does not open a module's source when a fresh .pyc is cached beside it, so the
 * tracer's open() hook alone missed an imported helper on a machine that had run the script before: the
 * Glowing Shell's board was pinned without husk_lib.py and icons.py. The tracer now also reports the
 * source of every loaded module.
 */
describe.runIf(hasPython)('art:pin and imported helper scripts (runs python3)', () => {
  const LIB = 'art/clean/_lib/helper.py';
  const OTHER = 'art/clean/other/other.py';
  const DRAWING = 'art/clean/board/board.py';
  const OUT = 'art/review/board.txt';
  const VENV = '.venv/lib/python3/site-packages/vendored.py';
  function scripts() {
    rmSync(join(root, 'art/clean'), { recursive: true });
    cpSync(join(REPO_ROOT, 'packages/art-pipeline/py'), join(root, 'packages/art-pipeline/py'), {
      recursive: true,
    });
    put(LIB, 'WORD = "shell"\n');
    // a pinned script that another imports, as shell.py imports icons.py
    put(
      OTHER,
      `from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
ICON = "lit"
if __name__ == "__main__":
    (ROOT / "art/review/other.txt").write_text(ICON)
`,
    );
    put(
      DRAWING,
      `import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent / "_lib"))
sys.path.insert(0, str(HERE.parent / "other"))
sys.path.insert(0, str(ROOT / "${VENV}").rsplit("/", 1)[0])
import helper
import other
import vendored
(ROOT / "${OUT}").write_text(helper.WORD + " " + other.ICON + vendored.NOTHING)
`,
    );
    // an installed package in a virtualenv inside the repo, as Pillow would be: loaded, never pinned
    put(VENV, 'NOTHING = ""\n');
    put(OUT, '');
    put('art/review/other.txt', '');
    put(HAND_DRAWN_LOCK, formatLock({ roots: [], skip: {}, jsonFields: {}, scripts: {} }));
  }
  /** Leaves a fresh .pyc beside each helper, as a plain `python3 board.py` run does. */
  function cacheBytecode() {
    for (const path of [LIB, OTHER]) {
      const r = spawnSync(python, ['-m', 'py_compile', join(root, path)]);
      expect(r.status).toBe(0);
      const cache = join(root, dirname(path), '__pycache__');
      expect(readdirSync(cache).some((name) => name.endsWith('.pyc'))).toBe(true);
    }
  }

  it('pins the helpers a script imports, with or without their bytecode cached', () => {
    scripts();
    const reads = () => Object.keys(readLock(root).scripts[DRAWING]?.reads ?? {}).sort();
    pin(root, [DRAWING, OTHER], python);
    expect(reads()).toEqual([LIB, DRAWING, OTHER].sort());
    cacheBytecode();
    pin(root, [DRAWING, OTHER], python);
    expect(reads()).toEqual([LIB, DRAWING, OTHER].sort());
    // the tracer is not an input of the script, and no cache file or installed package is
    expect(readFileSync(join(root, OUT), 'utf8')).toBe('shell lit');
    expect(checkHandDrawn(root)).toEqual([]);
  });

  it('fails the check when an imported helper changes, and re-pinning the helper reruns its importers', () => {
    scripts();
    cacheBytecode();
    pin(root, [DRAWING, OTHER], python);
    put(LIB, 'WORD = "husk"\n');
    expect(checkHandDrawn(root)).toEqual([
      `${LIB}, read by ${DRAWING}, changed since the script was pinned: run pnpm art:pin ${DRAWING} and commit what it writes`,
    ]);
    put(OTHER, readFileSync(join(root, OTHER), 'utf8').replace('"lit"', '"dim"'));
    // a pinned script that is imported: pinning it alone reruns the script that imports it
    expect(pin(root, [OTHER], python).pinned).toEqual([DRAWING, OTHER]);
    expect(readFileSync(join(root, OUT), 'utf8')).toBe('husk dim');
    expect(checkHandDrawn(root)).toEqual([]);
  });
});

describe('art:pin planning', () => {
  it('reruns the pinned scripts that import a re-pinned script (#430)', () => {
    const lock = pinAll();
    const kit = lock.scripts['art/clean/seal/kit.py'];
    if (!kit) throw new Error('fixture: kit.py is pinned');
    kit.reads['art/clean/other/other.py'] = 'x';
    lock.scripts['art/clean/other/other.py'] = {
      reads: { 'art/clean/other/other.py': 'x' },
      writes: { 'art/review/other.png': 'y' },
    };
    expect(withDependents(['art/clean/other/other.py'], lock)).toEqual([
      'art/clean/other/other.py',
      'art/clean/seal/kit.py',
    ]);
  });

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
    const sheet = {
      'packages/shared/assets/glyphs.png': hashOf('packages/shared/assets/glyphs.png'),
    };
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

describe("scripts outside art/clean/ (the lock's roots, #289)", () => {
  beforeEach(() => {
    put('tools/fonts.py', 'print("fonts")\n');
    put('tools/node_modules/pkg/setup.py', '');
    put('tools/.venv/lib/python3/site-packages/PIL/Image.py', '');
    put('tools/vendor/site-packages/pkg/mod.py', '');
    put('tools/dist/built.py', '');
    put('art/raw/job1/reduce.py', 'print("reduce")\n');
    put('art/raw/job1/pick.png', 'pick bytes');
    put('art/raw/job1/pick-16.png', 'reduced bytes');
    put('docs/notes/sketch.py', '');
  });
  const pinReduce = (lock: HandDrawnLock) => {
    lock.scripts['art/raw/job1/reduce.py'] = {
      reads: {
        'art/raw/job1/reduce.py': hashOf('art/raw/job1/reduce.py'),
        'art/raw/job1/pick.png': hashOf('art/raw/job1/pick.png'),
      },
      writes: { 'art/raw/job1/pick-16.png': hashOf('art/raw/job1/pick-16.png') },
    };
    put(HAND_DRAWN_LOCK, formatLock(lock));
    return lock;
  };

  it('walks a folder root and takes a single script as a root, each script once', () => {
    expect(scriptPaths(root)).toEqual([
      'art/clean/_lib/lib.py',
      'art/clean/ground/ground.py',
      'art/clean/seal/kit.py',
    ]);
    expect(scriptPaths(root, ['tools', 'art/raw/job1/reduce.py', 'art/raw', 'gone'])).toEqual([
      'art/clean/_lib/lib.py',
      'art/clean/ground/ground.py',
      'art/clean/seal/kit.py',
      'art/raw/job1/reduce.py',
      'tools/fonts.py',
    ]);
  });

  it('ignores a script outside every root, and fails one under a root until it is pinned or skipped', () => {
    pinAll();
    expect(checkHandDrawn(root)).toEqual([]);
    const lock = pinAll({}, ['art/raw', 'tools']);
    expect(checkHandDrawn(root)).toEqual([
      `art/raw/job1/reduce.py is not pinned: run pnpm art:pin art/raw/job1/reduce.py and commit ${HAND_DRAWN_LOCK}, or add it to its skip list with the reason`,
      `tools/fonts.py is not pinned: run pnpm art:pin tools/fonts.py and commit ${HAND_DRAWN_LOCK}, or add it to its skip list with the reason`,
    ]);
    lock.skip['tools/fonts.py'] = 'needs a font library';
    pinReduce(lock);
    expect(checkHandDrawn(root)).toEqual([]);
  });

  it('fails a script under a root that changed, and its output edited by hand', () => {
    pinReduce(pinAll({ 'tools/fonts.py': 'needs a font library' }, ['art/raw', 'tools']));
    put('art/raw/job1/reduce.py', 'print("reduce, changed")\n');
    put('art/raw/job1/pick-16.png', 'edited');
    expect(checkHandDrawn(root)).toEqual([
      'art/raw/job1/reduce.py changed since it was pinned: run pnpm art:pin art/raw/job1/reduce.py and commit what it writes',
      'art/raw/job1/pick-16.png differs from what art/raw/job1/reduce.py draws: run pnpm art:pin art/raw/job1/reduce.py and commit what it writes (never edit a drawn file by hand)',
    ]);
  });

  it('fails a root that no longer exists or is neither a folder nor a script', () => {
    pinAll({}, ['art/raw/job1/pick.png', 'gone']);
    expect(checkHandDrawn(root)).toEqual([
      `art/raw/job1/pick.png is in roots of ${HAND_DRAWN_LOCK} but is neither a folder nor a .py file: remove it`,
      `gone is in roots of ${HAND_DRAWN_LOCK} but no longer exists: remove it`,
    ]);
  });

  it('reports malformed roots: a path out of the repo, a trailing slash, a root listed twice', () => {
    for (const bad of [
      ['../elsewhere'],
      ['/tools'],
      ['tools/'],
      ['tools', 'tools'],
      'tools',
      [7],
    ]) {
      put(HAND_DRAWN_LOCK, JSON.stringify({ roots: bad, skip: {}, scripts: {} }));
      expect(checkHandDrawn(root)).toEqual([
        `${HAND_DRAWN_LOCK}: roots must list repo-relative folders or .py files such as "tools", each once, without a trailing slash`,
      ]);
    }
  });

  it('keeps the roots when art:pin rewrites the lock, sorted, and reads a lock without them', () => {
    const lock = pinAll({}, ['tools', 'art/raw']);
    expect(readLock(root).roots).toEqual(['art/raw', 'tools']);
    expect(formatLock(lock).startsWith('{\n  "roots": [\n    "art/raw",\n    "tools"\n  ],')).toBe(
      true,
    );
    put(HAND_DRAWN_LOCK, JSON.stringify({ skip: {}, scripts: {} }));
    expect(readLock(root).roots).toEqual([]);
  });

  it('names a script under a root by its path or its folder, and --all takes the roots in', () => {
    const lock = pinAll({ 'tools/fonts.py': 'needs a font library' }, ['art/raw', 'tools']);
    expect(resolveTargets(['art/raw/job1/reduce.py'], root, lock)).toEqual([
      'art/raw/job1/reduce.py',
    ]);
    expect(resolveTargets(['art/raw/job1/'], root, lock)).toEqual(['art/raw/job1/reduce.py']);
    expect(resolveTargets(['--all'], root, lock)).toEqual([
      'art/clean/_lib/lib.py',
      'art/clean/ground/ground.py',
      'art/clean/seal/kit.py',
      'art/raw/job1/reduce.py',
    ]);
    expect(() => resolveTargets(['docs/notes/sketch.py'], root, lock)).toThrow(
      /names no script under art\/clean\/ or the roots of/,
    );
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

  it('pins items.json by its item ids and palette.json by its colours, not by the whole file (#288)', () => {
    const lock = readLock(REPO_ROOT);
    expect(lock.jsonFields).toEqual({
      'packages/shared/data/items.json': ['items/*/id'],
      'packages/shared/data/palette.json': ['clay', 'elements', 'tokens'],
    });
    // a price and a card text are outside the part, an id and a colour inside it
    interface Data {
      items: Record<string, unknown>[];
      tokens: Record<string, string>;
      signals: unknown;
    }
    const hash = (path: string, edit: (json: Data) => void) => {
      const json = JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8')) as Data;
      edit(json);
      return pinnedHash(path, Buffer.from(JSON.stringify(json)), lock);
    };
    const items = 'packages/shared/data/items.json';
    const palette = 'packages/shared/data/palette.json';
    const pinned = lock.scripts['art/clean/item-icons/icons.py']?.reads ?? {};
    expect(pinned[items]).toBeDefined();
    expect(pinned[palette]).toBeDefined();
    expect(
      hash(items, (j) => {
        j.items[0] = { ...j.items[0], price: 99, description: 'another card text' };
      }),
    ).toBe(pinned[items]);
    expect(hash(items, (j) => void j.items.push({ id: 'new-item' }))).not.toBe(pinned[items]);
    expect(hash(palette, (j) => void (j.signals = {}))).toBe(pinned[palette]);
    expect(hash(palette, (j) => void (j.tokens['hollow-light'] = '#000000'))).not.toBe(
      pinned[palette],
    );
  });

  it('covers the Python generators outside art/clean/ (#289)', () => {
    const lock = readLock(REPO_ROOT);
    expect(lock.roots).toEqual(['art/raw', 'docs/tasks', 'packages/shared/test/fixtures', 'tools']);
    // pinned: they rerun with python3 + Pillow alone and draw exactly the committed files
    expect(lock.scripts['art/raw/g13b-job1/reduce_icons.py']?.writes).toHaveProperty([
      'art/raw/g13b-job1/b/icon-ration/icon-ration-16.png',
    ]);
    for (const name of [
      'hookblade-fixture',
      'kindled-fixture',
      'prop-chest',
      'prop-sparkglass',
      'tiles-fixture',
    ])
      expect(lock.scripts[`packages/shared/test/fixtures/${name}.py`]?.writes).toHaveProperty([
        `packages/shared/test/fixtures/${name}.png`,
      ]);
    // skipped, each with its reason
    for (const s of ['tools/bitmap-fonts.py', 'docs/tasks/steering-ground/scene.py'])
      expect(lock.skip[s]).toMatch(/\S/);
  });

  it('leaves no Python file in the repo outside the lock but the ones listed here (#289)', () => {
    // A new .py anywhere else fails here: put its folder in the lock's roots (then pin or skip it), or
    // add it to this list with the reason it is no generator.
    const outside: Record<string, string> = {
      'packages/art-pipeline/py/trace.py': "art:pin's own tracer",
      'docs/design/reference/old-letters-transliteration.py':
        'a reference for the TypeScript transliteration; takes its input as arguments and writes no file',
      'apps/steering/tools/scene.py':
        "the steering app's scene script: under a protected path, so a session can neither pin nor rerun it",
    };
    const tops = readdirSync(REPO_ROOT).filter(
      (name) => !name.startsWith('.') && statSync(join(REPO_ROOT, name)).isDirectory(),
    );
    const covered = new Set(scriptPaths(REPO_ROOT, readLock(REPO_ROOT).roots));
    const loose = scriptPaths(REPO_ROOT, tops).filter((p) => !covered.has(p));
    expect(loose).toEqual(Object.keys(outside).sort());
  });

  it('pins, for every script, the scripts it imports by name (#430)', () => {
    // Needs no Python, so CI runs it: an `import x` or `from x import` at the start of a line whose
    // x.py is a script the lock covers must be in the importer's reads. A lock entry written by a
    // tracer that missed an import (the Glowing Shell's board, before #430) fails here.
    const lock = readLock(REPO_ROOT);
    const byName = new Map<string, string[]>();
    for (const path of scriptPaths(REPO_ROOT, lock.roots)) {
      const name = path.slice(path.lastIndexOf('/') + 1, -'.py'.length);
      byName.set(name, [...(byName.get(name) ?? []), path]);
    }
    const missing: string[] = [];
    let imports = 0;
    for (const [script, entry] of Object.entries(lock.scripts)) {
      const text = readFileSync(join(REPO_ROOT, script), 'utf8');
      for (const m of text.matchAll(/^(?:import|from)[ \t]+([A-Za-z_]\w*)\b/gm)) {
        const candidates = (byName.get(m[1] ?? '') ?? []).filter((p) => p !== script);
        if (!candidates.length) continue;
        imports++;
        if (!candidates.some((p) => p in entry.reads)) missing.push(`${script} imports ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
    expect(imports).toBeGreaterThan(10);
    expect(lock.scripts['art/clean/prop-glowing-shell/shell.py']?.reads).toHaveProperty([
      'art/clean/item-icons/icons.py',
    ]);
    expect(lock.scripts['art/clean/concepts/husks.py']?.reads).toHaveProperty([
      'art/clean/concepts/unwritten.py',
    ]);
  });

  it('is written in the format art:pin writes', () => {
    const text = readFileSync(join(REPO_ROOT, HAND_DRAWN_LOCK), 'utf8');
    expect(formatLock(readLock(REPO_ROOT))).toBe(text);
  });
});
