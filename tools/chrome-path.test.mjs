import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chromePath } from './lib/chrome-path.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** A made-up machine: `files` are the paths that exist, `dirs` maps a folder to its entries. */
const machine = (env, files, dirs = {}) => ({
  env,
  exists: (p) => files.includes(p) || p in dirs,
  list: (p) => dirs[p] ?? [],
});

describe('chromePath', () => {
  it('takes CHROME_PATH first, without checking it', () => {
    const m = machine({ CHROME_PATH: '/somewhere/chrome' }, ['/usr/bin/google-chrome']);
    expect(chromePath(m)).toBe('/somewhere/chrome');
  });

  it('still takes CHROMIUM_PATH, the screenshot scripts’ older name, after CHROME_PATH', () => {
    expect(chromePath(machine({ CHROMIUM_PATH: '/old/chromium' }, []))).toBe('/old/chromium');
    expect(chromePath(machine({ CHROME_PATH: '/new', CHROMIUM_PATH: '/old' }, []))).toBe('/new');
  });

  it('finds an installed Chrome', () => {
    expect(chromePath(machine({}, ['/usr/bin/chromium']))).toBe('/usr/bin/chromium');
  });

  it('finds Playwright’s Chromium in chrome-linux64 (the cloud sessions’ build)', () => {
    const p = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
    const m = machine({}, [p], {
      '/opt/pw-browsers': ['.links', 'chromium', 'chromium-1243', 'chromium_headless_shell-1243', 'ffmpeg-1011'],
    });
    expect(chromePath(m)).toBe(p);
  });

  it('finds an older Playwright build in chrome-linux, under PLAYWRIGHT_BROWSERS_PATH', () => {
    const p = '/pw/chromium-1100/chrome-linux/chrome';
    const m = machine({ PLAYWRIGHT_BROWSERS_PATH: '/pw' }, [p], { '/pw': ['chromium-1100'] });
    expect(chromePath(m)).toBe(p);
  });

  it('takes the newest Playwright revision, whatever order the folder lists them in', () => {
    const files = ['/pw/chromium-999/chrome-linux/chrome', '/pw/chromium-1243/chrome-linux64/chrome'];
    const m = machine({ PLAYWRIGHT_BROWSERS_PATH: '/pw' }, files, { '/pw': ['chromium-999', 'chromium-1243'] });
    expect(chromePath(m)).toBe('/pw/chromium-1243/chrome-linux64/chrome');
  });

  it('says what to set when there is no browser', () => {
    expect(() => chromePath(machine({}, []))).toThrow('set CHROME_PATH');
  });
});

describe('the browser scripts in tools/', () => {
  const scripts = readdirSync(HERE).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));
  const launching = scripts.filter((f) => readFileSync(join(HERE, f), 'utf8').includes('chromium.launch('));

  it('are found', () => {
    expect(launching).toContain('e2e-smoke.mjs');
    expect(launching).toContain('screenshots-m2-3a.mjs');
  });

  it.each(launching)('%s resolves the browser through lib/chrome-path.mjs', (file) => {
    const text = readFileSync(join(HERE, file), 'utf8');
    expect(text).toContain("import { chromePath } from './lib/chrome-path.mjs';");
    expect(text).toContain('executablePath: chromePath()');
    // No private copy of the lookup, which is how the scripts drifted apart.
    expect(text).not.toMatch(/function chrom(e|ium)Path/);
    expect(text).not.toMatch(/chrome-linux/);
  });
});
