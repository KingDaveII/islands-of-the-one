/**
 * The page in a real browser, in demo mode: each tab renders, a remark is typed and sent to the
 * fake, a ticket is answered. The client is built into a temporary folder first. CHROME_PATH
 * picks the browser; else the usual install paths (CI's runner has Google Chrome).
 */
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { hashPassword } from '../src/server/auth.js';
import { createMemoryGitHub, demoSeed, type MemoryGitHub } from '../src/server/fixtures.js';

function chromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/opt/pw-browsers/chromium',
  ];
  for (const p of candidates) if (existsSync(p)) return p;
  const pw = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
  if (existsSync(pw)) {
    for (const dir of readdirSync(pw)) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = join(pw, dir, sub);
        if (dir.startsWith('chromium-') && existsSync(p)) return p;
      }
    }
  }
  throw new Error('no Chrome found: set CHROME_PATH');
}

const NOW = new Date();
let outDir = '';
let browser: Browser | null = null;
let app: ReturnType<typeof buildApp> | null = null;
let gh: MemoryGitHub;
let base = '';
/**
 * A second server, as on staging: its own host name (steer.localhost, which Chrome resolves to
 * loopback and treats as a secure context) at `/`, with the login and the Secure `__Host-` cookie.
 */
let hosted: ReturnType<typeof buildApp> | null = null;
let steer = '';
const PASSWORD = 'a password long enough for the test';

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'steering-client-'));
  await build({
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    build: { outDir, emptyOutDir: true },
    logLevel: 'silent',
  });
  gh = createMemoryGitHub(demoSeed(NOW));
  app = buildApp({ github: gh, demo: true, clientDir: outDir, cacheMs: 0 });
  await app.listen({ host: '127.0.0.1', port: 0 });
  base = `http://localhost:${(app.server.address() as AddressInfo).port}`;
  hosted = buildApp({
    github: createMemoryGitHub(demoSeed(NOW)),
    demo: true,
    clientDir: outDir,
    cacheMs: 0,
    basePath: '/',
    allowedHosts: ['steer.localhost'],
    auth: { passwordHash: await hashPassword(PASSWORD), secureCookie: true },
  });
  await hosted.listen({ host: '127.0.0.1', port: 0 });
  steer = `http://steer.localhost:${(hosted.server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
  await hosted?.close();
  if (outDir !== '') rmSync(outDir, { recursive: true, force: true });
});

/**
 * A fresh page that fails the test on any console error, page error or dialog but a confirm,
 * which it dismisses, or accepts with `confirms: 'accept'`.
 */
async function open(
  path: string,
  problems: string[],
  at = `${base}/`,
  confirms: 'dismiss' | 'accept' = 'dismiss',
): Promise<Page> {
  if (browser === null) throw new Error('no browser');
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('dialog', (d) => {
    if (d.type() !== 'confirm') problems.push(`dialog: ${d.type()} ${d.message()}`);
    void (d.type() === 'confirm' && confirms === 'accept' ? d.accept() : d.dismiss());
  });
  await page.goto(`${at}${path}`);
  return page;
}

describe('the steering page in a browser (demo mode)', () => {
  it('renders each tab', async () => {
    const problems: string[] = [];
    const page = await open('#/comments', problems);
    await page.getByText('Demo mode: no GitHub token').waitFor();
    await page.getByText('Dodging feels late on the second Husk.').waitFor();
    await page.getByText('What the producer made of it').waitFor();
    expect(await page.locator('header select[name="build"] option:checked').textContent()).toMatch(
      /^e4f1a9c /,
    );
    expect(await page.locator('.tab .badge').textContent()).toBe('2');

    await page.click('a.tab[href="#/needs"]');
    await page
      .getByText('Should the room banner stay up while the first Husk is on screen?')
      .first()
      .waitFor();
    await page.getByText('Answered, waiting for the next night').waitFor();

    await page.click('a.tab[href="#/board"]');
    for (const name of ['Needs you', 'Tonight', 'To verify', 'Ready', 'Backlog', 'Closed']) {
      await page.locator('.column h2', { hasText: name }).first().waitFor();
    }
    expect(await page.locator('[data-column="to-verify"] .card').count()).toBe(1);
    await page.click('[data-card="172"]');
    await page.locator('.detail').getByText('Two tooltips draw on top of each other.').waitFor();
    // The hostile text in the body shows as text; nothing runs (a dialog would be a problem).
    await page
      .locator('.detail')
      .getByText('<script>alert("not run")</script>', { exact: false })
      .waitFor();
    expect(await page.locator('.detail script').count()).toBe(0);
    await page.locator('.detail').getByText('1 comment by other accounts not shown').waitFor();

    await page.click('a.tab[href="#/nights"]');
    await page.getByRole('heading', { name: 'Tonight', exact: true }).waitFor();
    await page.getByText('Nightly 2026-12-07', { exact: true }).first().waitFor();
    await page.locator('[data-pr="189"]').getByText('checks passed').waitFor();
    expect(problems).toEqual([]);
    await page.close();
  });

  it('keeps a draft across a reload and sends a remark to the fake', async () => {
    const problems: string[] = [];
    const page = await open('#/comments', problems);
    const box = page.locator('textarea[name="text"]');
    await box.fill('The gulls flicker.\n\nAbout the lore, the harbour sign is misspelled.');
    await page.locator('.remark-form .toggle', { hasText: 'art' }).click();
    await page.fill('input[name="where"]', 'the harbour');
    await page.reload();
    await expect.poll(() => box.inputValue()).toContain('The gulls flicker.');
    expect(
      await page.locator('.remark-form .toggle', { hasText: 'art' }).getAttribute('aria-pressed'),
    ).toBe('true');
    // The last input before the reload is kept too (it was once lost to a deferred save).
    expect(await page.inputValue('input[name="where"]')).toBe('the harbour');

    const before = gh.state.issues.length;
    await page.click('button[type="submit"]:has-text("Send")');
    await page.getByText('Sent as').waitFor();
    expect(gh.state.issues.length).toBe(before + 1);
    const created = gh.state.issues.at(-1);
    expect(created?.labels).toEqual(['steer:remark', 'triage:new']);
    expect(created?.body).toContain('### Build\n\ne4f1a9c\n\n### Remark\n\nThe gulls flicker.');
    expect(created?.body).toContain('### Areas\n\nart\n');
    expect(created?.body).toContain('### Where\n\nthe harbour\n');
    expect(await box.inputValue()).toBe('');
    await page.getByText('The gulls flicker.').waitFor(); // in the list below
    await page.reload();
    expect(await box.inputValue()).toBe('');
    expect(problems).toEqual([]);
    await page.close();
  });

  it('answers a ticket: the comment reaches the fake and the card moves down', async () => {
    const problems: string[] = [];
    const page = await open('#/needs', problems);
    const card = page.locator('[data-ticket="186"]');
    await card.locator('textarea').fill('Yes, until the first hit.');
    await card.getByRole('button', { name: 'Answer' }).click();
    await card.getByText('The next night reads it and lets the work go on.').waitFor();
    expect(gh.state.comments[186]?.at(-1)?.body).toBe('Yes, until the first hit.');
    await expect.poll(() => page.locator('.tab .badge').textContent()).toBe('1');
    // Answered cards come after the unanswered one.
    const order = await page
      .locator('[data-ticket]')
      .evaluateAll((els: { getAttribute(name: string): string | null }[]) =>
        els.map((e) => e.getAttribute('data-ticket')),
      );
    expect(order[0]).toBe('187');
    expect(problems).toEqual([]);
    await page.close();
  });
});

describe('the Nights tab (demo mode, its own fake)', () => {
  // Its own server: these tests change main, which the tests above read.
  let nights: ReturnType<typeof buildApp> | null = null;
  let fake: MemoryGitHub;
  let at = '';
  beforeAll(async () => {
    fake = createMemoryGitHub(demoSeed(NOW));
    nights = buildApp({ github: fake, demo: true, clientDir: outDir, cacheMs: 0 });
    await nights.listen({ host: '127.0.0.1', port: 0 });
    at = `http://localhost:${(nights.server.address() as AddressInfo).port}/`;
  });
  afterAll(async () => {
    await nights?.close();
  });
  const steerPull = () =>
    fake.state.pulls.find((p) => p.head.startsWith('steer/config-') && p.state === 'open');

  it('pauses a role: shown pending with its checks, then applied once the fake merges it', async () => {
    const problems: string[] = [];
    const page = await open('#/nights', problems, at);
    const ops = page.locator('.who [data-role="ops"]');
    await ops.getByRole('button', { name: 'Pause' }).click();
    // Nothing is written before Set: the draft shows old → new and tonight with it.
    await ops.getByText('(not set yet)').waitFor();
    const change = page.getByRole('article', { name: 'The change' });
    await change.getByText('Not set yet').waitFor();
    await change.locator('table.changes').getByText('ops').waitFor();
    expect(steerPull()).toBeUndefined();

    await change.getByRole('button', { name: 'Set', exact: true }).click();
    await change.getByText('Waits for the checks, usually under ten minutes.').waitFor();
    await ops.getByText('(pending)').waitFor();
    const pull = steerPull();
    expect(pull?.autoMerge).toBe(true);
    expect(fake.state.files['steering/config.json']).toContain('"roles_disabled": []');

    // The test hook: the checks pass and auto-merge runs.
    if (pull === undefined) throw new Error('no pending change');
    fake.finishChecks(pull.headSha, 'success');
    expect(fake.settle()).toEqual([pull.number]);
    await page.reload();
    await change.getByText('Set. The settings on main are the new ones').waitFor();
    expect(fake.state.files['steering/config.json']).toContain('"roles_disabled": ["ops"]');
    await ops.getByRole('button', { name: 'Bring back' }).waitFor();
    expect(await ops.locator('.changed').count()).toBe(0);
    // The branch goes once the nights read sees the merge.
    await expect.poll(() => fake.state.branches[pull.head]).toBeUndefined();
    expect(problems).toEqual([]);
    await page.close();
  });

  it('pins a task from the Board: a pin mark on its card, listed on the Nights tab', async () => {
    const problems: string[] = [];
    const page = await open('#/board', problems, at);
    const card = page.locator('[data-card="172"]');
    expect(await card.locator('.pinned').count()).toBe(0);
    await card.click();
    await page.locator('.detail').getByRole('button', { name: 'Pin', exact: true }).click();
    await page.locator('.detail').getByRole('button', { name: 'Unpin' }).waitFor();
    await card.locator('.pinned[data-pin="pinning"]').waitFor();

    await page.click('a.tab[href="#/nights"]');
    await page.locator('.pins [data-pin="172"]').waitFor();
    await page.locator('.pins').getByText('(pending)').first().waitFor();
    const pull = steerPull();
    if (pull === undefined) throw new Error('no pending change');
    fake.finishChecks(pull.headSha, 'success');
    fake.settle();
    await page.click('a.tab[href="#/board"]');
    await page.reload();
    await card.locator('.pinned[data-pin="pinned"]').waitFor();
    expect(problems).toEqual([]);
    await page.close();
  });

  it('takes the night’s work in once it is mergeable', async () => {
    const problems: string[] = [];
    const page = await open('#/nights', problems, at, 'accept');
    const pr = page.locator('[data-pr="189"]');
    await pr.getByText('checks passed').waitFor();
    await pr
      .locator('.pr .md, .md')
      .getByText('The basket sits still now', { exact: false })
      .waitFor();
    await pr.getByRole('link', { name: 'The diff on GitHub' }).waitFor();
    await pr.getByRole('button', { name: 'Take it in' }).click();
    await page.getByText('Taken in. Staging is building it.').first().waitFor();
    const merged = fake.state.pulls.find((p) => p.number === 189);
    expect(merged?.mergedAt).not.toBeNull();
    expect(fake.state.branches['claude/nightly-2026-12-08']).toBeUndefined();
    expect(fake.state.files['docs/reports/2026-12-08.md']).toContain('The basket sits still now');
    expect(problems).toEqual([]);
    await page.close();
  });
});

describe('the look', () => {
  it('loads both pixel faces from the page’s own origin', async () => {
    const problems: string[] = [];
    const page = await open('#/comments', problems);
    const outside: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith(base) && !r.url().startsWith('data:')) outside.push(r.url());
    });
    await page.getByText('Leave word').waitFor();
    // No DOM types in the tests' tsconfig: the little this needs, typed by hand.
    interface FontFaces extends Iterable<{ family: string; status: string }> {
      ready: Promise<unknown>;
    }
    const loaded = await page.evaluate(async () => {
      const fonts = (globalThis as unknown as { document: { fonts: FontFaces } }).document.fonts;
      await fonts.ready;
      return [...fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
    });
    expect(new Set(loaded)).toEqual(new Set(['Silkscreen', 'Tiny5']));
    expect(outside).toEqual([]);
    expect(problems).toEqual([]);
    await page.close();
  });

  it('works at 360 px wide: nothing scrolls sideways, every key is at least 44 px tall', async () => {
    if (browser === null) throw new Error('no browser');
    const problems: string[] = [];
    const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    for (const [tab, text] of [
      ['comments', 'Leave word'],
      ['needs', 'Should the room banner stay up'],
      ['board', 'To verify'],
      ['nights', 'Nightly 2026-12-07'],
    ] as const) {
      await page.goto(`${base}/#/${tab}`);
      await page
        .getByText(text, { exact: tab === 'nights' })
        .first()
        .waitFor();
      const width = await page.evaluate(
        () =>
          (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
            .document.documentElement.scrollWidth,
      );
      expect(width, tab).toBeLessThanOrEqual(360);
      const short = await page
        .locator('button, select, input, textarea, a.key')
        .evaluateAll((els: { getBoundingClientRect(): { height: number }; outerHTML: string }[]) =>
          els
            .filter((e) => e.getBoundingClientRect().height > 0)
            .filter((e) => e.getBoundingClientRect().height < 44)
            .map((e) => e.outerHTML.slice(0, 80)),
        );
      expect(short, tab).toEqual([]);
    }
    expect(problems).toEqual([]);
    await page.close();
  });
});

describe('the ground', () => {
  // No DOM types in the tests' tsconfig: the little these need, typed by hand.
  interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
  }
  interface El {
    getBoundingClientRect(): Box;
    getAttribute(name: string): string | null;
    getAnimations(options?: { subtree: boolean }): { playState: string }[];
    classList: { contains(name: string): boolean };
    closest(sel: string): El | null;
    parentElement: El | null;
    tagName: string;
  }
  interface Doc {
    querySelector(sel: string): El | null;
    querySelectorAll(sel: string): Iterable<El>;
    elementFromPoint(x: number, y: number): El | null;
    documentElement: El;
    body: El;
  }
  interface Win {
    document: Doc;
    innerWidth: number;
    innerHeight: number;
    getComputedStyle(el: El): Record<string, string>;
  }
  /** Where the ground is and how it is drawn, as the page has it. */
  const ground = (page: Page) =>
    page.evaluate(() => {
      const w = (globalThis as unknown as { window: Win }).window;
      const div = w.document.querySelector('div.ground');
      if (div === null) return null;
      const style = w.getComputedStyle(div);
      const r = div.getBoundingClientRect();
      const layers = [...w.document.querySelectorAll('div.ground > svg')].map((svg) => {
        const b = svg.getBoundingClientRect();
        return {
          kind: svg.getAttribute('class'),
          box: [b.x, b.y, b.width, b.height],
          aspect: svg.getAttribute('preserveAspectRatio'),
          shapes: svg.getAttribute('shape-rendering'),
        };
      });
      // A point on the ground with nothing over it: the bottom right corner.
      const hit = w.document.elementFromPoint(w.innerWidth - 1, w.innerHeight - 1);
      return {
        box: [r.x, r.y, r.width, r.height],
        window: [w.innerWidth, w.innerHeight],
        position: style.position,
        zIndex: style.zIndex,
        pointerEvents: style.pointerEvents,
        ariaHidden: div.getAttribute('aria-hidden'),
        layers,
        hitsGround: hit === null || hit.closest('div.ground') !== null,
        // The ground moves by script, never by a CSS animation.
        animations: div.getAnimations({ subtree: true }).length,
      };
    });
  /** Where each moving part of the ground stands now: its transform and visibility. */
  const pose = (page: Page) =>
    page.evaluate(() =>
      [...(globalThis as unknown as Win).document.querySelectorAll('.ground [data-period]')].map(
        (el) => `${el.getAttribute('transform') ?? ''} ${el.getAttribute('visibility') ?? ''}`,
      ),
    );
  // The nearest fog steps every 167 ms, so in a second something has moved.
  const settle = (page: Page) => page.waitForTimeout(1000);

  it('is behind the app and the login, fixed and covering the window, with nothing fetched for it', async () => {
    if (browser === null) throw new Error('no browser');
    const problems: string[] = [];
    for (const [width, height] of [
      [1200, 900],
      [360, 780],
      [1920, 600],
    ] as const) {
      for (const at of [`${base}/#/board`, `${steer}login`]) {
        const page = await browser.newPage({ viewport: { width, height } });
        page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
        const requests: string[] = [];
        page.on('request', (r) => requests.push(`${r.resourceType()} ${r.url()}`));
        await page.goto(at);
        await page.waitForLoadState('networkidle');
        const g = await ground(page);
        const layer = (kind: string) => ({
          kind,
          box: [0, 0, width, height],
          aspect: 'xMidYMax slice',
          shapes: 'crispEdges',
        });
        expect(g, at).toEqual({
          box: [0, 0, width, height],
          window: [width, height],
          position: 'fixed',
          zIndex: '-1',
          pointerEvents: 'none',
          ariaHidden: 'true',
          layers: [layer('still'), layer('moving'), layer('still'), layer('moving')],
          // Nothing on the ground takes a click: the point falls through to the page.
          hitsGround: false,
          animations: 0,
        });
        const origin = new URL(at).origin;
        expect(
          requests.filter((r) => !r.split(' ')[1]?.startsWith(origin)),
          at,
        ).toEqual([]);
        expect(
          requests.filter((r) => r.startsWith('image ')),
          at,
        ).toEqual([]);
        await page.close();
      }
    }
    expect(problems).toEqual([]);
  });

  it('steps in whole units, stops while the tab is hidden, and keeps still under reduced motion', async () => {
    if (browser === null) throw new Error('no browser');
    const problems: string[] = [];
    const page = await open('#/comments', problems);
    await page.getByText('Leave word').waitFor();

    // It moves, a whole number of units at a time.
    const first = await pose(page);
    expect(first).toHaveLength(9);
    await settle(page);
    const later = await pose(page);
    expect(later).not.toEqual(first);
    for (const p of [...first, ...later])
      expect(p).toMatch(/^translate\(-?\d+ -?\d+\) ?(visible|hidden)?$/);

    // The tab goes to the background and comes back.
    const hide = (hidden: boolean) =>
      page.evaluate((hidden) => {
        const doc = (globalThis as unknown as { document: Doc & EventTarget }).document;
        Object.defineProperty(doc, 'visibilityState', {
          configurable: true,
          get: () => (hidden ? 'hidden' : 'visible'),
        });
        doc.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    const away = () =>
      page.evaluate(() =>
        (globalThis as unknown as Win).document.documentElement.classList.contains('away'),
      );
    await hide(true);
    expect(await away()).toBe(true);
    const stopped = await pose(page);
    await settle(page);
    expect(await pose(page)).toEqual(stopped);
    await hide(false);
    expect(await away()).toBe(false);
    await settle(page);
    expect(await pose(page)).not.toEqual(stopped);

    // Under reduced motion nothing in the page moves: every part at its first frame, and still
    // there.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const first9 = Array(9).fill('translate(0 0)');
    await expect
      .poll(async () => (await pose(page)).map((p) => p.split(' ').slice(0, 2).join(' ')))
      .toEqual(first9);
    const still = await pose(page);
    await settle(page);
    expect(await pose(page)).toEqual(still);
    expect((await ground(page))?.position).toBe('fixed');
    const anyMoving = await page.evaluate(
      () =>
        (
          globalThis as unknown as { document: { getAnimations(): unknown[] } }
        ).document.getAnimations().length,
    );
    expect(anyMoving).toBe(0);
    expect(problems).toEqual([]);
    await page.close();
  });

  it('carries no text bare: what sits on it is hollow-deep on a hollow-light plate', async () => {
    if (browser === null) throw new Error('no browser');
    const problems: string[] = [];
    for (const [width, height] of [
      [1440, 900],
      [360, 780],
    ] as const) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      for (const [path, text] of [
        ['#/comments', 'Your word so far'],
        ['#/needs', 'Answered, waiting for the next night'],
        ['#/board', 'To verify'],
        ['#/board/172', 'Two tooltips draw on top of each other.'],
        ['#/nights', 'Nightly 2026-12-07'],
      ] as const) {
        await page.goto(`${base}/${path}`);
        await page
          .getByText(text, { exact: path === '#/nights' })
          .first()
          .waitFor();
        const found = await page.evaluate(() => {
          const w = (
            globalThis as unknown as { window: Win & { NodeFilter: { SHOW_TEXT: number } } }
          ).window;
          const doc = w.document as Doc & {
            createTreeWalker(
              root: El,
              what: number,
            ): { nextNode(): unknown; currentNode: { textContent: string; parentElement: El } };
          };
          const bare: string[] = [];
          const plated: string[] = [];
          const walk = doc.createTreeWalker(doc.body, w.NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const node = walk.currentNode;
            const el = node.parentElement;
            if (node.textContent.trim() === '') continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            // The nearest box behind the text that paints a background.
            let behind: El | null = el;
            while (behind !== null && behind !== doc.body) {
              const bg = w.getComputedStyle(behind).backgroundColor;
              if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') break;
              behind = behind.parentElement;
            }
            const what = `${el.tagName.toLowerCase()} "${node.textContent.trim().slice(0, 32)}"`;
            if (behind === null || behind === doc.body) bare.push(what);
            else if (behind.classList.contains('plate')) {
              const bg = w.getComputedStyle(behind).backgroundColor;
              const ink = w.getComputedStyle(el).color;
              plated.push(`${bg} ${ink}`);
            }
          }
          return { bare, plated };
        });
        expect(found.bare, `${path} at ${width}`).toEqual([]);
        expect(found.plated.length, `${path} at ${width}`).toBeGreaterThan(0);
        // hollow-light behind, hollow-deep ink.
        for (const p of found.plated) expect(p).toBe('rgb(244, 239, 230) rgb(42, 37, 64)');
      }
      await page.close();
    }
    expect(problems).toEqual([]);
  });
});

/** At the login page (a redirect keeps the fragment: `/login#/board`). */
const atLogin = (url: URL): boolean =>
  url.hostname === 'steer.localhost' && url.pathname === '/login';

describe('the login (hosted on its own host name, at /)', () => {
  it('refuses a wrong password, lets the right one in, guards the pages and logs out', async () => {
    const problems: string[] = [];
    // A protected page without a session: on to the login.
    const page = await open('#/board', problems, steer);
    await page.waitForURL(atLogin);
    await page.getByRole('button', { name: 'Log in' }).waitFor();

    await page.fill('input[type="password"]', 'not the password');
    await page.click('button:has-text("Log in")');
    await page.getByRole('alert').getByText('Wrong password.').waitFor();
    expect(atLogin(new URL(page.url()))).toBe(true);
    expect(await page.inputValue('input[type="password"]')).toBe('');

    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button:has-text("Log in")');
    await page.waitForURL(steer);
    await page.getByText('Demo mode: no GitHub token').waitFor();
    await page.getByText('Dodging feels late on the second Husk.').waitFor();
    const cookies = await page.context().cookies();
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatchObject({
      name: '__Host-steering',
      domain: 'steer.localhost',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
    });
    // The tabs work.
    await page.click('a.tab[href="#/board"]');
    await page.locator('.column h2', { hasText: 'To verify' }).first().waitFor();

    // Another browser, no session: the page and the API are shut.
    const stranger = await open('', problems, steer);
    await stranger.waitForURL(atLogin);
    const status = await stranger.evaluate(async () => (await fetch('api/meta')).status);
    expect(status).toBe(401);
    await stranger.close();

    // A script on a game page (another origin, as the game's is on staging), in the same
    // browser with David's session: it can neither read the app nor write to it.
    const game = createServer((_req, res) => {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><title>game</title>');
    });
    await new Promise<void>((done) => game.listen(0, '127.0.0.1', done));
    // The same tab, so the same cookie jar: off to the game page, then back.
    await page.goto(`http://localhost:${(game.address() as AddressInfo).port}/`);
    const attempts = await page.evaluate(async (app) => {
      const tryIt = async (init: RequestInit): Promise<string> => {
        try {
          const res = await fetch(`${app}api/${init.method === 'POST' ? 'refresh' : 'meta'}`, {
            credentials: 'include',
            ...init,
          });
          return `read ${res.status} ${await res.text()}`;
        } catch {
          return 'blocked';
        }
      };
      return [
        await tryIt({ method: 'GET' }),
        await tryIt({
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
      ];
    }, steer);
    expect(attempts).toEqual(['blocked', 'blocked']);
    game.close();
    await page.goto(`${steer}#/board`);
    await page.locator('.column h2', { hasText: 'To verify' }).first().waitFor();

    await page.click('button:has-text("Log out")');
    await page.waitForURL(atLogin);
    expect(await page.context().cookies()).toHaveLength(0);
    await page.goto(`${steer}#/needs`);
    await page.waitForURL(atLogin);
    // The 401 from the stranger's fetch and the refused cross-origin fetch are the expected errors.
    expect(
      problems.filter((p) => !p.includes('401') && !/CORS|Failed to fetch|ERR_FAILED/.test(p)),
    ).toEqual([]);
    await page.close();
  });
});
