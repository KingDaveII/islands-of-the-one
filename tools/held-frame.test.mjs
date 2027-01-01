import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { atRest, dots, frozen, guideStart, simSub, sourceConst, worldPerSim } from './lib/held-frame.mjs';

/**
 * The screenshot scripts' shared helper (#605): the constants read from the game's source, the wait for a frame at
 * rest, and the renderer's dotted line. The page functions that need a browser are run by the scripts themselves
 * and by the e2e smoke.
 */
const TOOLS = dirname(fileURLToPath(import.meta.url));

describe('sourceConst: a number of the game, read from its source', () => {
  const repo = mkdtempSync(join(tmpdir(), 'held-frame-'));
  mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'src/a.ts'), ['/** A comment naming export const START = 99; in passing. */', 'export const START = 10;', 'const STEP = 2;', 'export const HALF = 0.5;', "export const NAME = 'ten';", ''].join('\n'));
  afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  it("reads the constant's own line, not a mention of it", () => {
    expect(sourceConst('src/a.ts', 'START', repo)).toBe(10);
  });

  it.each(['STEP', 'HALF', 'NAME', 'GONE'])('throws for %s: not exported, not a whole number, or not there', (name) => {
    expect(() => sourceConst('src/a.ts', name, repo)).toThrow(`no "export const ${name} = <whole number>;" in src/a.ts`);
  });

  it("finds the three the scripts use in today's source, each a whole number above zero", () => {
    for (const value of [guideStart(), worldPerSim(), simSub()]) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });
});

describe('no screenshot script keeps its own copy (#605)', () => {
  it.each(readdirSync(TOOLS).filter((f) => /^screenshots.*\.mjs$/.test(f)))('%s has no GUIDE_START of its own and no rest loop of its own', (file) => {
    const src = readFileSync(join(TOOLS, file), 'utf8');
    expect(src).not.toMatch(/^const GUIDE_START\b/m);
    expect(src).not.toContain('never came to rest');
  });

  // The fingers of an emulated phone and the place of a touch control (#613): tools/lib/touch-fingers.mjs. A script
  // that builds its own TouchEvents, or looks a control up in the layer's layout to press it, has a copy.
  const SCRIPTS = readdirSync(TOOLS).filter((f) => /^screenshots.*\.mjs$/.test(f));
  it.each(SCRIPTS)('%s builds no TouchEvent of its own and has no control lookup of its own', (file) => {
    const src = readFileSync(join(TOOLS, file), 'utf8');
    expect(src).not.toMatch(/new Touch(Event)?\(/);
    expect(src).not.toMatch(/\.touch\.layout\.controls\.find\(/);
  });

  it('the scripts that drive several fingers take them from the helper', () => {
    const users = SCRIPTS.filter((f) => readFileSync(join(TOOLS, f), 'utf8').includes("from './lib/touch-fingers.mjs'"));
    expect(users).toEqual(expect.arrayContaining(['screenshots-591.mjs', 'screenshots-594.mjs', 'screenshots-m2-10.mjs']));
  });
});

describe("dots: the renderer's dotted line", () => {
  it('starts on the rounded start, takes every fourth px of the walk, and stays on the line', () => {
    expect(dots(0.4, 0, 12, 0)).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 8, y: 0 }, { x: 12, y: 0 }]);
    expect(dots(0, 0, -8, -8)).toEqual([{ x: 0, y: 0 }, { x: -4, y: -4 }, { x: -8, y: -8 }]);
    // A walk whose last px is not a fourth one ends before it.
    expect(dots(0, 0, 0, 6)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 4 }]);
    expect(dots(3, 3, 3, 3)).toEqual([{ x: 3, y: 3 }]);
  });
});

describe('atRest: the frame once nothing in it moves', () => {
  /** A page whose frames pass at once, and a reader that gives each of `frames` in turn, then the last for ever. */
  const page = { evaluate: () => Promise.resolve() };
  const reader = (frames) => {
    let i = 0;
    const read = () => Promise.resolve(frames[Math.min(i++, frames.length - 1)]);
    return { read, asked: () => i };
  };
  const key = (n) => JSON.stringify(n.cam);
  const fast = { reads: 3, every: 0 };

  it('returns the first read that is the same as the reads before it, the asked number of times in a row', async () => {
    const r = reader([{ cam: 1 }, { cam: 2 }, { cam: 3, n: 'a' }, { cam: 3, n: 'b' }, { cam: 3, n: 'c' }, { cam: 3, n: 'd' }]);
    // 3 is first read third; three more reads agree with it, and the last of them is returned.
    expect(await atRest(page, r.read, key, fast)).toEqual({ cam: 3, n: 'd' });
    expect(r.asked()).toBe(6);
  });

  it('a frame that moves again starts the count again', async () => {
    const r = reader([{ cam: 1 }, { cam: 1 }, { cam: 1 }, { cam: 2 }, { cam: 2 }, { cam: 2 }, { cam: 2 }]);
    expect(await atRest(page, r.read, key, fast)).toEqual({ cam: 2 });
    expect(r.asked()).toBe(7);
  });

  it('only what the key names has to stand still', async () => {
    let t = 0;
    const read = () => Promise.resolve({ cam: 5, time: t++ });
    expect(await atRest(page, read, key, fast)).toEqual({ cam: 5, time: 3 });
  });

  it('throws when the frame never rests', async () => {
    let t = 0;
    const read = () => Promise.resolve({ cam: t++ });
    await expect(atRest(page, read, key, { ...fast, tries: 20 })).rejects.toThrow('the held frame never came to rest');
  });
});

describe('frozen: a read and a shot of one frame', () => {
  /** A page with a game loop that notes each sleep and wake (the page function is run here, on a stand-in window). */
  const fake = () => {
    const calls = [];
    const window = { __iot: { game: { loop: { sleep: () => calls.push('sleep'), wake: () => calls.push('wake') } } } };
    const page = {
      evaluate: (fn) => {
        const had = globalThis.window;
        globalThis.window = window;
        try {
          return Promise.resolve(fn());
        } finally {
          globalThis.window = had;
        }
      },
    };
    return { page, calls };
  };

  it('puts the loop to sleep before the work and wakes it after, and returns what the work returned', async () => {
    const { page, calls } = fake();
    const out = await frozen(page, async () => {
      calls.push('work');
      return { shot: 1 };
    });
    expect(out).toEqual({ shot: 1 });
    expect(calls).toEqual(['sleep', 'work', 'wake']);
  });

  it('wakes the loop when the work throws, and throws on', async () => {
    const { page, calls } = fake();
    await expect(
      frozen(page, async () => {
        throw new Error('no shot');
      }),
    ).rejects.toThrow('no shot');
    expect(calls).toEqual(['sleep', 'wake']);
  });
});
