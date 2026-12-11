/**
 * Where the browser is, for every script in tools/ that drives the client (the e2e smoke test and
 * the screenshot scripts). One lookup, so they all start the same browser. Nothing is downloaded.
 *
 * Order: CHROME_PATH (CHROMIUM_PATH is the screenshot scripts' older name for it), an installed
 * Chrome or Chromium, then Playwright's own Chromium under PLAYWRIGHT_BROWSERS_PATH (Claude Code
 * cloud sessions carry one in /opt/pw-browsers).
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const INSTALLED = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

/**
 * Inside a Playwright `chromium-<revision>` folder. Newer builds unpack to `chrome-linux64`, older
 * ones to `chrome-linux`; the headless shell is the last resort.
 */
const IN_PLAYWRIGHT_DIR = ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-linux/headless_shell'];

/**
 * The browser's executable path. `env`, `exists` and `list` are parameters only so the test can
 * give it a made-up machine.
 */
export function chromePath({ env = process.env, exists = existsSync, list = readdirSync } = {}) {
  const named = env.CHROME_PATH || env.CHROMIUM_PATH;
  if (named) return named;
  for (const p of INSTALLED) if (exists(p)) return p;
  const pw = env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  if (exists(pw)) {
    // Newest revision first, so the result does not depend on the directory's listing order.
    const revision = (dir) => Number(dir.slice('chromium-'.length)) || 0;
    const dirs = list(pw)
      .filter((dir) => dir.startsWith('chromium-'))
      .sort((a, b) => revision(b) - revision(a));
    for (const dir of dirs) {
      for (const sub of IN_PLAYWRIGHT_DIR) {
        const p = join(pw, dir, sub);
        if (exists(p)) return p;
      }
    }
  }
  throw new Error('no Chrome found: set CHROME_PATH');
}
