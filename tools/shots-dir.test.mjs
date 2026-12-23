import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { shotsDir } from './lib/shots-dir.mjs';

/**
 * The screenshot scripts' one default (#483, #503): without an `outDir` a script saves under
 * `test-results/`, never over a record under `docs/`; and every `tools/screenshots*.mjs` takes its
 * folder from that one function.
 */
const TOOLS = dirname(fileURLToPath(import.meta.url));
const machine = { root: '/repo', cwd: '/somewhere' };
const script = pathToFileURL('/repo/tools/screenshots-340.mjs').href;

describe('shotsDir', () => {
  it("defaults to test-results/<the script's name>, with a mode's folder under it", () => {
    expect(shotsDir(undefined, script, '', machine)).toBe(join('/repo', 'test-results', 'screenshots-340'));
    expect(shotsDir('', script, '', machine)).toBe(join('/repo', 'test-results', 'screenshots-340'));
    expect(shotsDir(undefined, script, 'g15h', machine)).toBe(join('/repo', 'test-results', 'screenshots-340', 'g15h'));
  });

  it('takes a named folder as it is, relative to where the script was started', () => {
    expect(shotsDir('docs/screenshots/340', script, '', machine)).toBe(join('/somewhere', 'docs/screenshots/340'));
    expect(shotsDir('/tmp/shots', script, 'g15h', machine)).toBe('/tmp/shots');
  });

  it('on this machine lands in the repo, git-ignored', () => {
    expect(shotsDir(undefined, pathToFileURL(join(TOOLS, 'screenshots-340.mjs')).href)).toBe(join(TOOLS, '..', 'test-results', 'screenshots-340'));
    expect(readFileSync(join(TOOLS, '..', '.gitignore'), 'utf8').split('\n')).toContain('test-results/');
  });
});

describe('every screenshot script', () => {
  const scripts = readdirSync(TOOLS).filter((name) => /^screenshots.*\.mjs$/.test(name));

  it('takes its folder from shotsDir and has no default of its own under docs/', () => {
    expect(scripts.length).toBeGreaterThan(30);
    for (const name of scripts) {
      const source = readFileSync(join(TOOLS, name), 'utf8');
      const out = /^const OUT = ([^;]*);/ms.exec(source)?.[1] ?? '';
      expect(out, name).toMatch(/^shotsDir\((process\.argv\[2\]|\s*args\[0\]), ?\s*import\.meta\.url\b/);
      expect(out, name).not.toContain('docs/');
    }
  });
});
