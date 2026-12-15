/**
 * The page in a real browser, in demo mode: each tab renders, a remark is typed and sent to the
 * fake, a ticket is answered, sessions are added and changed on the calendar and their work is
 * taken in or turned away, and a chat beside a ticket is held against a fake of Claude's API and
 * closed with a record. The client is built into a temporary folder first. CHROME_PATH
 * picks the browser; else the usual install paths (CI's runner has Google Chrome).
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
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
import { DEMO_RECORD, demoScript, startFakeClaude } from './fake-claude-server.js';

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

/** A poll waits on a fetch: under a loaded CI runner a second is not enough. */
const SLOW = { timeout: 10_000 };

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

    // The header says when the next session is, and what the tabs are called.
    expect(await page.locator('header .night').textContent()).toMatch(
      /^Next session (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d:\d\d, (light|normal|heavy)$/,
    );
    await page.getByText('Steering. The sessions read what you leave here.').waitFor();
    expect(await page.locator('nav.tabs a.tab').allTextContents()).toEqual([
      expect.stringMatching(/^Word/),
      expect.stringMatching(/^Needs you/),
      'Board',
      'Calendar',
      'Work',
      'Book',
    ]);

    await page.click('a.tab[href="#/calendar"]');
    await page.getByRole('heading', { name: 'Calendar', exact: true }).waitFor();
    await page.locator('.week-grid .block').first().waitFor();
    await page.click('a.tab[href="#/work"]');
    await page.getByRole('heading', { name: 'Work', exact: true }).waitFor();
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
    await expect.poll(() => box.inputValue(), SLOW).toContain('The gulls flicker.');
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
    await expect.poll(() => page.locator('.tab .badge').textContent(), SLOW).toBe('1');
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

/** A server of its own with its own fake: for tests that change main or the pile. */
async function serve(): Promise<{
  fake: MemoryGitHub;
  at: string;
  close: () => Promise<void>;
}> {
  const fake = createMemoryGitHub(demoSeed(NOW));
  const own = buildApp({ github: fake, demo: true, clientDir: outDir, cacheMs: 0 });
  await own.listen({ host: '127.0.0.1', port: 0 });
  return {
    fake,
    at: `http://localhost:${String((own.server.address() as AddressInfo).port)}/`,
    close: async () => {
      await own.close();
    },
  };
}

interface DemoConfig {
  sessions: {
    repeating: { id: string; day: string; at: string; preset: string }[];
    once: { date: string; at: string; preset: string }[];
    changed: { repeating: string; date: string; preset?: string; skip?: boolean }[];
  };
  roles_disabled: string[];
}

/** An hour is 24 px on the calendar. */
const HOUR = 24;

/** The top left of a day column (0 = Monday) in the week shown. */
async function dayBox(page: Page, index: number): Promise<{ x: number; y: number; date: string }> {
  const day = page.locator('.week-grid .day').nth(index);
  await day.scrollIntoViewIfNeeded();
  const box = await day.boundingBox();
  const date = await day.getAttribute('data-date');
  if (box === null || date === null) throw new Error('no day column');
  return { x: box.x, y: box.y, date };
}

/** Drags a weight from the top onto a day at an hour, with the mouse. */
async function dragWeight(
  page: Page,
  weight: string,
  index: number,
  hour: number,
): Promise<string> {
  const day = await dayBox(page, index);
  const key = await page.locator(`.week-head .weight.w-${weight}`).boundingBox();
  if (key === null) throw new Error('no weight key');
  await page.mouse.move(key.x + key.width / 2, key.y + key.height / 2);
  await page.mouse.down();
  await page.mouse.move(day.x + 30, day.y + hour * HOUR - 40, { steps: 4 });
  await page.mouse.move(day.x + 30, day.y + hour * HOUR, { steps: 4 });
  await page.mouse.up();
  return day.date;
}

/** The week after this one: every slot in it is still to come. */
async function nextWeek(page: Page): Promise<void> {
  const name = page.locator('.week-name');
  const before = await name.textContent();
  await page.getByRole('button', { name: 'Later week' }).click();
  await expect.poll(() => name.textContent(), SLOW).not.toBe(before);
  await page.locator('.week-grid .block').first().waitFor();
}

describe('the Calendar tab (demo mode)', () => {
  it('shows a week, moves between weeks, and says what came of a past session', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems);
    await page.locator('.week-grid .block').first().waitFor();
    expect(await page.locator('.week-grid .day[data-date]').count()).toBe(7);
    expect(await page.locator('.day-name.today').count()).toBe(1);
    expect(await page.locator('.day .now').count()).toBe(1);
    // The one-off light session tomorrow may be in next week; a session every day is not.
    const states = await page
      .locator('.week-grid .block')
      .evaluateAll((els: { getAttribute(name: string): string | null }[]) =>
        els.map(
          (e) => `${e.getAttribute('data-block') ?? ''} ${e.getAttribute('data-state') ?? ''}`,
        ),
      );
    expect(states.length).toBeGreaterThanOrEqual(7);
    for (const s of states)
      expect(s).toMatch(/^(\d{4}-\d\d-\d\d-\d{4}|nightly-\d+) (upcoming|past|running)$/);

    const numbers = await page.locator('.ahead .numbers .n').allTextContents();
    expect(numbers).toHaveLength(3);
    for (const n of numbers) expect(n).toMatch(/^\d+(\.\d)?$/);
    await page
      .locator('[data-scheduler="off"]')
      .getByText('The demo starts no sessions.')
      .waitFor();
    await page.getByText('No session picked').waitFor();

    // Weeks: the keys and the arrow keys; "today" jumps back.
    const name = page.locator('.week-name');
    const thisWeek = await name.textContent();
    expect(await page.getByRole('button', { name: 'today' }).count()).toBe(0);
    let renews = await page.locator('.day-name .tag').count();
    for (let i = 0; i < 6 && renews === 0; i++) {
      const before = await name.textContent();
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => name.textContent(), SLOW).not.toBe(before);
      await page.locator('.week-grid .day').first().waitFor();
      renews = await page.locator('.day-name .tag').count();
    }
    // The demo's plan renews on the 15th: within six weeks a week holds it.
    expect(renews).toBe(1);
    await page.locator('.day-name .tag', { hasText: 'PixelLab renews' }).waitFor();
    if ((await name.textContent()) !== thisWeek) {
      await page.getByRole('button', { name: 'today' }).click();
      // This week's own data, not the renewal week's still on screen: "earlier" is taken from it.
      await expect.poll(() => page.locator('.day-name .tag').count(), SLOW).toBe(0);
    }
    await expect.poll(() => name.textContent(), SLOW).toBe(thisWeek);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => name.textContent(), SLOW).not.toBe(thisWeek);
    await page.getByRole('button', { name: 'today' }).click();
    await expect.poll(() => name.textContent(), SLOW).toBe(thisWeek);

    // History: the session whose work waits as #189, in this week or the one before.
    const id = gh.state.pulls.find((p) => p.number === 189)?.head.replace('claude/session-', '');
    if (id === undefined) throw new Error('no session PR in the demo');
    const block = page.locator(`.block[data-block="${id}"]`);
    await page.locator('.week-grid .block').first().waitFor();
    if ((await block.count()) === 0) {
      await page.getByRole('button', { name: 'Earlier week' }).click();
    }
    await block.waitFor();
    expect(await block.getAttribute('data-state')).toBe('past');
    expect(await block.getAttribute('class')).toContain('past');
    await block.click();
    const panel = page.locator('.session');
    await panel.locator('[data-outcome="waiting"]').getByText('its work waits for you.').waitFor();
    await panel.getByText('#189').waitFor();
    // A past session has no keys that change it.
    expect(await panel.getByRole('button').count()).toBe(0);
    await panel.getByRole('link', { name: 'Its report, under Work' }).click();
    await page.waitForURL((url) => url.hash === `#/work/${id}`);
    await page.locator(`[data-pr="189"][data-session="${id}"]`).waitFor();
    expect(problems).toEqual([]);
    await page.close();
  });

  it('steps from the week on screen with a key pressed the moment it appears', async () => {
    // Once in CI an arrow key right after "today" stepped from the week before (still held by
    // the key handler until Preact's effects ran after the paint) and so stayed on this week.
    const problems: string[] = [];
    const page = await open('#/calendar', problems);
    await page.locator('.week-grid .block').first().waitFor();
    const name = page.locator('.week-name');
    const thisWeek = (await name.textContent()) ?? '';
    await page.getByRole('button', { name: 'Earlier week' }).click();
    await expect.poll(() => name.textContent(), SLOW).not.toBe(thisWeek);
    const lastWeek = await name.textContent();
    await page.getByRole('button', { name: 'today' }).click();
    await expect.poll(() => name.textContent(), SLOW).toBe(thisWeek);
    await nextWeek(page);

    // ArrowLeft in the same task that draws this week again: before any effect can run.
    await page.evaluate(`(() => {
      const el = document.querySelector('.week-name');
      const seen = new MutationObserver(() => {
        if (el.textContent !== ${JSON.stringify(thisWeek)}) return;
        seen.disconnect();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      });
      seen.observe(el, { subtree: true, childList: true, characterData: true });
    })()`);
    await page.getByRole('button', { name: 'today' }).click();
    await expect.poll(() => name.textContent(), SLOW).toBe(lastWeek);
    expect(problems).toEqual([]);
    await page.close();
  });
});

describe('the Calendar tab’s changes (demo mode, its own fake)', () => {
  // Its own server: these tests change main, which the tests above read.
  let own: Awaited<ReturnType<typeof serve>> | null = null;
  let fake: MemoryGitHub;
  let at = '';
  beforeAll(async () => {
    own = await serve();
    ({ fake, at } = own);
  });
  afterAll(async () => {
    await own?.close();
  });
  const steerPull = () =>
    fake.state.pulls.find((p) => p.head.startsWith('steer/config-') && p.state === 'open');
  const configOf = (text: string | undefined): DemoConfig => JSON.parse(text ?? '{}') as DemoConfig;
  const mainConfig = () => configOf(fake.state.files['steering/config.json']);
  /** steering/config.json as the pending change has it. */
  const pendingConfig = (): DemoConfig => {
    const pull = steerPull();
    if (pull === undefined) throw new Error('no pending change');
    return configOf(fake.state.snapshots[pull.headSha]?.files['steering/config.json']);
  };
  /** The test hook: the pending change's checks pass and auto-merge runs. */
  const land = (): void => {
    const pull = steerPull();
    if (pull === undefined) throw new Error('no pending change');
    fake.finishChecks(pull.headSha, 'success');
    expect(fake.settle()).toEqual([pull.number]);
  };

  it('adds a session by dragging a weight onto a day, and by tapping a weight and then a time', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems, at);
    await page.locator('.week-grid .block').first().waitFor();
    await nextWeek(page);
    expect(steerPull()).toBeUndefined();

    // Heavy onto Wednesday at noon.
    const wed = await dragWeight(page, 'heavy', 2, 12);
    const added = page.locator(`.block.hatched[data-pending="added"][data-block="${wed}-1200"]`);
    await added.waitFor();
    await page.getByText('Set. It lands in a few minutes.').first().waitFor();
    expect(await added.getAttribute('class')).toContain('w-heavy');
    const pull = steerPull();
    expect(pull?.autoMerge).toBe(true);
    expect(pendingConfig().sessions.once).toContainEqual({
      date: wed,
      at: '12:00',
      preset: 'heavy',
    });
    // Not on main until it lands.
    expect(mainConfig().sessions.once).not.toContainEqual({
      date: wed,
      at: '12:00',
      preset: 'heavy',
    });
    await page
      .getByRole('article', { name: 'The change' })
      .getByText('Pending', { exact: true })
      .waitFor();

    // The tap way: light, then a time on Thursday (18:00).
    await page.locator('.week-head .weight.w-light').click();
    await page.getByText('Now tap a time on a day.').waitFor();
    expect(await page.locator('.week-head .weight.w-light').getAttribute('aria-pressed')).toBe(
      'true',
    );
    const thu = await dayBox(page, 3);
    await page.mouse.click(thu.x + 30, thu.y + 18 * HOUR);
    await page.locator(`.block.hatched[data-block="${thu.date}-1800"]`).waitFor();
    expect(pendingConfig().sessions.once).toContainEqual({
      date: thu.date,
      at: '18:00',
      preset: 'light',
    });
    // One pending change at a time: the same pull request.
    expect(steerPull()?.number).toBe(pull?.number);

    // The new one-off is picked by a tap; its panel has the keys.
    await added.click();
    const panel = page.locator('.session');
    await panel.getByText('heavy, this once.', { exact: false }).waitFor();
    await panel.getByText('Pending: not on main until the change lands.').waitFor();
    await panel.getByRole('button', { name: '15 later' }).click();
    await page.locator(`.block[data-block="${wed}-1215"]`).waitFor();
    expect(pendingConfig().sessions.once).toContainEqual({
      date: wed,
      at: '12:15',
      preset: 'heavy',
    });
    expect(problems).toEqual([]);
    await page.close();
  });

  it('changes one occurrence, skips one, and changes every one of a repeating session', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems, at);
    await page.locator('.week-grid .block').first().waitFor();
    await nextWeek(page);
    const panel = page.locator('.session');
    const repeatingBlock = async (index: number) => {
      const day = await dayBox(page, index);
      return { date: day.date, block: page.locator(`.block[data-block="${day.date}-0207"]`) };
    };

    // Only this one: Tuesday's becomes light.
    const tue = await repeatingBlock(1);
    await tue.block.click();
    await panel.getByText('normal, every Tuesday.', { exact: false }).waitFor();
    expect(
      await panel.getByRole('button', { name: 'Only this one' }).getAttribute('aria-pressed'),
    ).toBe('true');
    await panel.locator('.weights .w-light').click();
    await page
      .locator(`.block.hatched.w-light[data-pending="changed"][data-block="${tue.date}-0207"]`)
      .waitFor();
    expect(pendingConfig().sessions.changed).toContainEqual({
      repeating: 'tue-0207',
      date: tue.date,
      preset: 'light',
    });
    expect(pendingConfig().sessions.repeating.find((r) => r.id === 'tue-0207')?.preset).toBe(
      'normal',
    );

    // Skip this one: Saturday's is an empty slot that can be brought back.
    const sat = await repeatingBlock(5);
    await sat.block.click();
    await panel.getByRole('button', { name: 'Skip this one' }).click();
    await page.locator(`.block.gone[data-block="${sat.date}-0207"]`).waitFor();
    expect(pendingConfig().sessions.changed).toContainEqual({
      repeating: 'sat-0207',
      date: sat.date,
      skip: true,
    });
    await panel.getByText('Skipped this once.').waitFor();
    await panel.getByRole('button', { name: 'Bring it back' }).waitFor();

    // Every Friday: the repeating entry itself.
    const fri = await repeatingBlock(4);
    await fri.block.click();
    await panel.getByRole('button', { name: 'Every Friday' }).click();
    await panel.locator('.weights .w-heavy').click();
    await page.locator(`.block.hatched.w-heavy[data-block="${fri.date}-0207"]`).waitFor();
    const pending = pendingConfig();
    expect(pending.sessions.repeating.find((r) => r.id === 'fri-0207')?.preset).toBe('heavy');
    expect(pending.sessions.changed.some((c) => c.repeating === 'fri-0207')).toBe(false);
    // Stop repeating asks first; the confirm is dismissed, so nothing goes.
    await panel.getByRole('button', { name: 'Stop repeating on Friday' }).click();
    expect(pendingConfig().sessions.repeating.some((r) => r.id === 'fri-0207')).toBe(true);
    expect(problems).toEqual([]);
    await page.close();
  });

  it('a pending change lands: the stripes go and main has it', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems, at);
    await page.locator('.week-grid .block').first().waitFor();
    await nextWeek(page);
    await page.locator('.block.hatched').first().waitFor();
    const change = page.getByRole('article', { name: 'The change' });
    await change.getByText('Waits for the checks, usually under ten minutes.').waitFor();
    const pull = steerPull();
    if (pull === undefined) throw new Error('no pending change');
    const expected = pendingConfig();

    land();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await change.getByText('Set. The calendar on main is the new one').waitFor();
    await expect.poll(() => page.locator('.block.hatched').count(), SLOW).toBe(0);
    expect(await page.locator('.block[data-pending]').count()).toBe(0);
    expect(mainConfig().sessions).toEqual(expected.sessions);
    expect(mainConfig().sessions.repeating.find((r) => r.id === 'fri-0207')?.preset).toBe('heavy');
    // Still there, solid now; the skipped one stays an empty slot.
    expect(await page.locator('.block.w-heavy:not(.hatched)').count()).toBeGreaterThan(0);
    expect(await page.locator('.block.gone').count()).toBe(1);
    // The branch goes once a read sees the merge.
    await expect.poll(() => fake.state.branches[pull.head], SLOW).toBeUndefined();
    expect(problems).toEqual([]);
    await page.close();
  });

  it('refuses a time that has passed and a slot that is taken, in one line', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems, at);
    await page.locator('.week-grid .block').first().waitFor();
    const pulls = fake.state.pulls.length;

    // Last week has passed, whatever today is.
    const name = page.locator('.week-name');
    const thisWeek = await name.textContent();
    await page.getByRole('button', { name: 'Earlier week' }).click();
    await expect.poll(() => name.textContent(), SLOW).not.toBe(thisWeek);
    await page.locator('.week-grid .day').first().waitFor();
    await dragWeight(page, 'normal', 3, 12);
    await page.locator('.toast').getByText('That time has passed.').waitFor();

    // Next week, onto the session that is there at 02:07.
    await page.getByRole('button', { name: 'today' }).click();
    await expect.poll(() => name.textContent(), SLOW).toBe(thisWeek);
    await nextWeek(page);
    await dragWeight(page, 'normal', 1, 2);
    await page.locator('.toast').getByText('That slot is taken.').waitFor();

    expect(fake.state.pulls.length).toBe(pulls);
    expect(steerPull()).toBeUndefined();
    expect(await page.locator('.block.hatched').count()).toBe(0);
    // A refusal is a toast, not an error left in the panel.
    expect(await page.locator('.week [role="alert"]').count()).toBe(0);
    expect(
      problems.filter((p) => !p.includes('409')),
      'only the two refused writes',
    ).toEqual([]);
    await page.close();
  });

  it('pauses a role: pending with its checks, then applied once the fake merges it', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems, at);
    const ops = page.locator('.who [data-role="ops"]');
    await ops.getByRole('button', { name: 'Pause' }).click();
    const change = page.getByRole('article', { name: 'The change' });
    await change.getByText('Waits for the checks, usually under ten minutes.').waitFor();
    await change.locator('table.changes').getByText('ops').first().waitFor();
    await ops.getByText('(pending)').waitFor();
    expect(steerPull()?.autoMerge).toBe(true);
    expect(mainConfig().roles_disabled).toEqual([]);

    land();
    await page.reload();
    await change.getByText('Set. The calendar on main is the new one').waitFor();
    expect(mainConfig().roles_disabled).toEqual(['ops']);
    await ops.getByRole('button', { name: 'Bring back' }).waitFor();
    await ops.getByText('paused for every session').waitFor();
    expect(await ops.locator('.changed').count()).toBe(0);
    expect(problems).toEqual([]);
    await page.close();
  });

  it('a failed check: "Run the check again" starts it again, and the change waits once more', async () => {
    const problems: string[] = [];
    const page = await open('#/calendar', problems, at, 'accept');
    const reviewer = page.locator('.who [data-role="reviewer"]');
    await reviewer.getByRole('button', { name: 'Pause' }).click();
    const change = page.getByRole('article', { name: 'The change' });
    await change.getByText('Waits for the checks, usually under ten minutes.').waitFor();
    const again = change.getByRole('button', { name: 'Run the check again' });
    expect(await again.count()).toBe(0);

    const pull = steerPull();
    if (pull === undefined) throw new Error('no pending change');
    fake.finishChecks(pull.headSha, 'failure');
    await page.reload();
    await change.getByText('A check failed, so it does not land.').waitFor();
    await again.click();
    await page.getByText('The failed checks run again. It lands once they pass.').waitFor();
    await change.getByText('Waits for the checks, usually under ten minutes.').waitFor();
    expect(await again.count()).toBe(0);
    expect(fake.state.checks[pull.headSha]?.map((r) => r.state)).toEqual([
      'pending',
      'success',
      'success',
    ]);
    expect(steerPull()?.headSha).toBe(pull.headSha);

    // Leave main as it was for the tests after this one.
    await change.getByRole('button', { name: 'Withdraw' }).click();
    await expect.poll(() => steerPull(), SLOW).toBeUndefined();
    expect(problems).toEqual([]);
    await page.close();
  });

  it('pins a task from the Board: a pin mark on its card, listed on the Calendar tab', async () => {
    const problems: string[] = [];
    const page = await open('#/board', problems, at);
    const card = page.locator('[data-card="172"]');
    expect(await card.locator('.pinned').count()).toBe(0);
    await card.click();
    await page.locator('.detail').getByRole('button', { name: 'Pin', exact: true }).click();
    await page.locator('.detail').getByRole('button', { name: 'Unpin' }).waitFor();
    await card.locator('.pinned[data-pin="pinning"]').waitFor();

    await page.click('a.tab[href="#/calendar"]');
    await page.locator('.pins [data-pin="172"]').waitFor();
    await page.locator('.pins').getByText('(pending)').first().waitFor();
    land();
    await page.click('a.tab[href="#/board"]');
    await page.reload();
    await card.locator('.pinned[data-pin="pinned"]').waitFor();
    expect(problems).toEqual([]);
    await page.close();
  });
});

describe('models (demo mode, its own fake)', () => {
  interface WithModels {
    models: { allowed: string[]; roles: Record<string, string> };
    sessions: { changed: { repeating: string; date: string; models?: Record<string, string> }[] };
  }
  const NOTE = 'The app cannot see how much usage of a model is left.';

  it('a role’s standing model, a Fable producer for one session, a card’s model label', async () => {
    const own = await serve();
    const { fake } = own;
    const pending = (): WithModels => {
      const pull = fake.state.pulls.find(
        (p) => p.head.startsWith('steer/config-') && p.state === 'open',
      );
      if (pull === undefined) throw new Error('no pending change');
      return JSON.parse(
        fake.state.snapshots[pull.headSha]?.files['steering/config.json'] ?? '{}',
      ) as WithModels;
    };
    const problems: string[] = [];
    const page = await open('#/calendar', problems, own.at);
    await page.locator('.week-grid .block').first().waitFor();
    // Nothing chosen yet: no session carries the mark.
    expect(await page.locator('.block .model').count()).toBe(0);

    // The standing side: the lore writer on fable, for every session.
    const who = page.locator('.who');
    await who.getByText(NOTE, { exact: false }).waitFor();
    const lore = who.locator('[data-role="lore-writer"]');
    expect(await lore.locator('select').inputValue()).toBe('default');
    expect(await lore.locator('select option').allTextContents()).toEqual([
      'as usual',
      'opus',
      'sonnet',
      'haiku',
      'fable',
    ]);
    await lore.locator('select').selectOption('fable');
    await lore.getByText('(pending)').waitFor();
    const change = page.getByRole('article', { name: 'The change' });
    await change.locator('table.changes').getByText('lore-writer on fable').waitFor();
    expect(pending().models.roles).toEqual({ 'lore-writer': 'fable' });
    expect(await lore.locator('select').inputValue()).toBe('fable');
    // The producer has a standing model too, and no Pause key.
    expect(await who.locator('[data-role="producer"] select').inputValue()).toBe('default');
    expect(await who.locator('[data-role="producer"] button').count()).toBe(0);

    // One session: Wednesday's of next week gets a Fable producer, only this one.
    await nextWeek(page);
    const day = await dayBox(page, 2);
    const block = page.locator(`.block[data-block="${day.date}-0207"]`);
    // The lore writer works in it (normal), so it already carries the mark.
    await block.locator('.model').waitFor();
    await block.click();
    const panel = page.locator('.session');
    await panel.locator('.models-line').getByText('lore-writer on fable.').waitFor();
    await panel.locator('summary', { hasText: 'Models' }).click();
    await panel.getByText(NOTE, { exact: false }).waitFor();
    // The producer first, then the roles working in it; ops does not work in a normal session.
    expect(
      await Promise.all(
        (await panel.locator('.models [data-model-of]').all()).map((row) =>
          row.getAttribute('data-model-of'),
        ),
      ),
    ).toEqual(['producer', 'lead-dev', 'game-designer', 'lore-writer', 'art-director', 'reviewer']);
    expect(
      await panel.locator('[data-model-of="lore-writer"] select option').first().textContent(),
    ).toBe('as usual (fable)');
    await panel.locator('[data-model-of="producer"] select').selectOption('fable');
    await panel
      .locator('.models-line')
      .getByText('producer and lore-writer on fable.')
      .waitFor(SLOW);
    expect(pending().sessions.changed).toContainEqual({
      repeating: 'wed-0207',
      date: day.date,
      models: { producer: 'fable' },
    });
    expect(await block.getAttribute('aria-label')).toContain('producer and lore-writer on fable');
    expect(await panel.locator('[data-model-of="producer"] select').inputValue()).toBe('fable');
    // The demo starts no sessions, so nothing is said about a missing task.
    expect(await page.locator('.no-task').count()).toBe(0);
    // Thursday's is as before: only the standing choice.
    const thu = await dayBox(page, 3);
    await page.locator(`.block[data-block="${thu.date}-0207"]`).click();
    await panel.locator('.models-line').getByText('lore-writer on fable.').waitFor();

    // A card's model: the label is set, then cleared.
    await page.click('a.tab[href="#/board"]');
    await page.locator('[data-card="176"]').click();
    const detail = page.locator('.detail');
    const select = detail.locator('select[name="model"]');
    await select.waitFor();
    expect(await select.locator('option').allTextContents()).toEqual([
      'as usual',
      'opus',
      'sonnet',
      'fable',
    ]);
    const labels = () => fake.state.issues.find((i) => i.number === 176)?.labels ?? [];
    await select.selectOption('fable');
    await detail.locator('.chip', { hasText: 'model:fable' }).waitFor(SLOW);
    expect(labels()).toContain('model:fable');
    expect(await select.inputValue()).toBe('fable');
    await select.selectOption('default');
    await expect.poll(labels, SLOW).not.toContain('model:fable');
    await expect.poll(() => detail.locator('.chip', { hasText: 'model:' }).count(), SLOW).toBe(0);

    // The Work tab: the models a session ran on, from its report.
    await page.click('a.tab[href="#/work"]');
    await page
      .locator('[data-pr="189"] .ran-on')
      .getByText('Models: producer and lore-writer on fable, lore-writer on opus for #175.')
      .waitFor();
    await page
      .locator('[data-pr="190"] .ran-on')
      .getByText('Models: as usual (the report names none).')
      .waitFor();
    expect(problems).toEqual([]);
    await page.close();
    await own.close();
  });
});

describe('the Work tab (demo mode, a fake for each test)', () => {
  const sessionOf = (fake: MemoryGitHub, number: number): string =>
    fake.state.pulls.find((p) => p.number === number)?.head.replace('claude/session-', '') ?? '';

  it('lists the pile newest first; taking one in takes in what it builds on', async () => {
    const own = await serve();
    const problems: string[] = [];
    const page = await open('#/work', problems, own.at, 'accept');
    const asked: string[] = [];
    page.on('dialog', (d) => asked.push(d.message()));
    const top = page.locator('[data-pr="190"]');
    const below = page.locator('[data-pr="189"]');
    await top.getByText('checks passed').waitFor();
    expect(
      await page
        .locator('[data-pr]')
        .evaluateAll((els: { getAttribute(name: string): string | null }[]) =>
          els.map((e) => e.getAttribute('data-pr')),
        ),
    ).toEqual(['190', '189']);
    await page.getByText('2 sessions wait for you', { exact: false }).waitFor();
    await top.getByText('Builds on #189, not yet taken in.').waitFor();
    expect(await below.locator('.builds-on').count()).toBe(0);
    // Each says what it adds, not the pile's whole diff again.
    await top.getByText('It adds 2 files', { exact: false }).waitFor();
    await below.getByText('5 files', { exact: false }).waitFor();
    await below.getByRole('link', { name: 'The diff on GitHub' }).waitFor();
    await below.locator('summary').click();
    await below.locator('.md').getByText('The basket sits still now', { exact: false }).waitFor();
    // The reports on main, the newest open.
    await page.locator('.reports [data-report]').first().waitFor();

    await top.getByRole('button', { name: 'Take it in' }).click();
    await page.getByText('Taken in. Staging is building it.').first().waitFor();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('This also takes in sessions #189');
    for (const n of [189, 190]) {
      const pull = own.fake.state.pulls.find((p) => p.number === n);
      expect(pull?.state, String(n)).toBe('closed');
      expect(pull?.mergedAt, String(n)).not.toBeNull();
    }
    expect(own.fake.state.files[`docs/reports/${sessionOf(own.fake, 189)}.md`]).toContain(
      'The basket sits still now',
    );
    expect(own.fake.state.files[`docs/reports/${sessionOf(own.fake, 190)}.md`]).toBeDefined();
    await expect.poll(() => page.locator('[data-pr]').count(), SLOW).toBe(0);
    expect(await page.locator('[data-taken]').count()).toBe(2);
    expect(problems).toEqual([]);
    await page.close();
    await own.close();
  });

  it('turning one away turns away what is built on it, and says so first', async () => {
    const own = await serve();
    const problems: string[] = [];
    const page = await open('#/work', problems, own.at);
    const below = page.locator('[data-pr="189"]');
    await below.getByText('checks passed').waitFor();
    const main = own.fake.state.commits[0]?.sha;
    await below.getByRole('button', { name: 'Turn it away' }).click();
    const form = below.locator('form.turn-away');
    await form.getByText('This also turns away sessions #190, which are built on it.').waitFor();
    await form.locator('input[name="note"]').fill('The basket still jumps.');
    await form.getByRole('button', { name: 'Turn it away' }).click();
    await page.getByText('Turned away, with what was built on it.', { exact: false }).waitFor();
    for (const n of [189, 190]) {
      const pull = own.fake.state.pulls.find((p) => p.number === n);
      expect(pull?.state, String(n)).toBe('closed');
      expect(pull?.mergedAt, String(n)).toBeNull();
      expect(own.fake.state.branches[pull?.head ?? ''], String(n)).toBeUndefined();
    }
    expect(own.fake.state.comments[189]?.at(-1)?.body).toBe('Turned away: The basket still jumps.');
    // Nothing was taken in.
    expect(own.fake.state.commits[0]?.sha).toBe(main);
    await page.getByText('No session waits for you.').waitFor();
    expect(problems).toEqual([]);
    await page.close();
    await own.close();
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
      ['calendar', 'Still to come this week'],
      ['work', 'Reports'],
    ] as const) {
      await page.goto(`${base}/#/${tab}`);
      await page.getByText(text).first().waitFor();
      const width = await page.evaluate(
        () =>
          (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
            .document.documentElement.scrollWidth,
      );
      expect(width, tab).toBeLessThanOrEqual(360);
      // A session's block is as tall as it is long (24 px at least): it is not a key.
      const short = await page
        .locator('button:not(.block), select, input, textarea, a.key')
        .evaluateAll((els: { getBoundingClientRect(): { height: number }; outerHTML: string }[]) =>
          els
            .filter((e) => e.getBoundingClientRect().height > 0)
            .filter((e) => e.getBoundingClientRect().height < 44)
            .map((e) => e.outerHTML.slice(0, 80)),
        );
      expect(short, tab).toEqual([]);
      if (tab === 'calendar') {
        // The week keeps its width and scrolls sideways inside its panel.
        const week = await page.locator('.week-scroll').evaluate((el) => {
          const e = el as unknown as { scrollWidth: number; clientWidth: number };
          return [e.scrollWidth, e.clientWidth];
        });
        expect(week[0]).toBeGreaterThanOrEqual(720);
        expect(week[1]).toBeLessThan(360);
        expect(await page.locator('.week-grid .day').count()).toBe(7);
      }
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
        ['#/calendar', 'Still to come this week'],
        ['#/work', 'Reports'],
      ] as const) {
        await page.goto(`${base}/${path}`);
        await page.getByText(text).first().waitFor();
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

/**
 * STEERING_SHOTS=<folder> also saves the pictures of the chat that the README shows (desktop
 * split view and phone); unset, the tests take none.
 */
async function shot(page: Page, name: string, wide = false): Promise<void> {
  const dir = process.env.STEERING_SHOTS;
  if (dir === undefined || dir === '') return;
  mkdirSync(dir, { recursive: true });
  const was = page.viewportSize();
  if (wide) await page.setViewportSize({ width: 1600, height: 1000 });
  await page.screenshot({ path: join(dir, `${name}.png`) });
  if (wide && was !== null) await page.setViewportSize(was);
}

describe('the chat beside a ticket (demo mode, a fake of Claude’s API)', () => {
  const KEY = 'sk-ant-api03-TESTKEY_doNotLeak_BROWSER_0123456789';

  async function serveChat() {
    const claude = await startFakeClaude(KEY, demoScript);
    const fake = createMemoryGitHub(demoSeed(NOW));
    const own = buildApp({
      github: fake,
      demo: true,
      clientDir: outDir,
      cacheMs: 0,
      chat: { apiKey: KEY, baseUrl: claude.url, models: ['claude-sonnet-5-5', 'claude-opus-5-5'] },
    });
    await own.listen({ host: '127.0.0.1', port: 0 });
    return {
      fake,
      claude,
      at: `http://localhost:${(own.server.address() as AddressInfo).port}/`,
      close: async () => {
        await own.close();
        await claude.close();
      },
    };
  }

  it('without a key there is no Start chat', async () => {
    const problems: string[] = [];
    const page = await open('#/needs', problems);
    await page.locator('[data-ticket="186"]').waitFor();
    expect(await page.locator('[data-start-chat]').count()).toBe(0);
    await page.goto(`${base}/#/board/166`);
    await page.locator('.detail [data-waits]').waitFor();
    expect(await page.locator('[data-start-chat]').count()).toBe(0);
    expect(problems).toEqual([]);
    await page.close();
  });

  it('briefs with sources and a picture, answers, and posts only the approved record', async () => {
    const s = await serveChat();
    const problems: string[] = [];
    const page = await open('#/needs', problems, s.at);
    page.setDefaultTimeout(8000);
    const card = page.locator('[data-ticket="186"]');
    const before = s.fake.state.comments[186]?.length ?? 0;
    await card.locator('[data-start-chat]').click();
    const chat = page.locator('[data-chat="186"]');
    // The briefing: its parts, chips and the picture, beside the ticket that stays in view.
    await chat.getByRole('heading', { name: 'The question' }).waitFor(SLOW);
    await chat.getByText('This chat stays here. Only the record you approve is posted.').waitFor();
    expect(await card.isVisible()).toBe(true);
    expect(await card.locator('textarea').isVisible()).toBe(true);
    const picture = chat.locator('[data-picture] img');
    await picture.waitFor();
    await expect
      .poll(
        () => picture.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
        SLOW,
      )
      .toBe(16);
    // Pixel art at a whole multiple, never smoothed.
    const drawn = await picture.evaluate((el) => {
      const img = el as unknown as { width: number; naturalWidth: number };
      return { width: img.width, natural: img.naturalWidth };
    });
    const rendering = await page.evaluate<string>(
      `getComputedStyle(document.querySelector('[data-picture] img')).imageRendering`,
    );
    expect(drawn.width % drawn.natural).toBe(0);
    expect(drawn.width).toBeGreaterThan(drawn.natural);
    expect(rendering).toBe('pixelated');
    await chat.locator('[data-picture] figcaption').getByText('The Husk, concept sheet').waitFor();
    expect(await chat.locator('.msg.chat p.own').first().textContent()).toContain(
      'I would keep it short',
    );
    expect(await chat.locator('[data-cost]').textContent()).toMatch(/^About \d+\.\d\d USD so far$/);
    await shot(page, 'chat-desktop', true);
    await chat.locator('button.src', { hasText: 'Enemies → Husk' }).first().click();
    const sheet = page.locator('[data-sheet]');
    await sheet.getByText('30 ticks').waitFor(SLOW);
    await sheet.getByText('docs/design-book/game-design.md').first().waitFor();
    await shot(page, 'chat-source-desktop', true);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await sheet.waitFor({ state: 'detached' });

    // A follow-up.
    await chat.locator('textarea[name="chat-text"]').fill('Is the banner in the game already?');
    await chat.getByRole('button', { name: 'Send' }).click();
    await chat.getByText('Yes, the banner is in the game').waitFor(SLOW);
    expect(await chat.locator('.msg.you').count()).toBe(1);
    // David's messages and the chat's are on different grounds.
    const grounds = await page.evaluate<string[]>(
      `['.msg.you', '.msg.chat'].map((sel) => getComputedStyle(document.querySelector(sel)).backgroundColor)`,
    );
    expect(grounds[0]).not.toBe(grounds[1]);

    // Close and record: the draft, edited, then posted. Nothing was posted before.
    await chat.getByRole('button', { name: 'Close and record' }).click();
    const record = chat.locator('.record textarea');
    await record.waitFor(SLOW);
    expect(await record.inputValue()).toBe(DEMO_RECORD.trim());
    expect(s.fake.state.comments[186]?.length ?? 0).toBe(before);
    // What may not be public is marked, and Post waits for it to go.
    await record.fill(`${DEMO_RECORD.trim()}\n- The server is 203.0.113.7.`);
    await chat.locator('.not-public mark', { hasText: '203.0.113.7' }).waitFor(SLOW);
    expect(await chat.getByRole('button', { name: 'Post', exact: true }).isDisabled()).toBe(true);
    const edited = DEMO_RECORD.trim().replace(
      /- Nothing\.$/,
      '- Whether the banner may cover the Husk.',
    );
    await record.fill(edited);
    await chat.locator('.not-public').waitFor({ state: 'detached' });
    await chat.getByRole('button', { name: 'Post', exact: true }).click();
    await page.getByText('Posted on #186. The next session reads it.').waitFor(SLOW);
    await chat.waitFor({ state: 'detached' });
    expect(s.fake.state.comments[186]?.at(-1)?.body).toBe(edited);
    expect(s.fake.state.comments[186]?.length).toBe(before + 1);
    await card.getByText('Answered in part').waitFor(SLOW);
    // The key went to Claude's API and nowhere else.
    expect(s.claude.requests.every((r) => r.key === KEY)).toBe(true);
    expect(await page.content()).not.toContain(KEY);
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });

  it('on a phone the chat takes the tab, with a back key; a Board card has it too', async () => {
    const s = await serveChat();
    const problems: string[] = [];
    const page = await open('#/board/166', problems, s.at);
    await page.setViewportSize({ width: 390, height: 844 });
    const detail = page.locator('.detail');
    // The blocked task shows its ticket's ask and the way to it.
    await detail.locator('[data-waits]').getByText('room banner').waitFor(SLOW);
    expect(await detail.getByRole('link', { name: 'Go to the ticket' }).getAttribute('href')).toBe(
      '#/needs/186',
    );
    await detail.locator('[data-start-chat]').click();
    const chat = page.locator('[data-chat="166"]');
    await chat.getByRole('heading', { name: 'The question' }).waitFor(SLOW);
    await chat.locator('[data-picture] img').waitFor();
    expect(await detail.isVisible()).toBe(false);
    expect(
      await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth'),
    ).toBe(true);
    await shot(page, 'chat-phone');
    await chat.locator('button.src', { hasText: 'Enemies → Husk' }).first().click();
    await page.locator('[data-sheet]').getByText('30 ticks').waitFor(SLOW);
    await shot(page, 'chat-source-phone');
    await page.locator('[data-sheet]').getByRole('button', { name: 'Close' }).click();
    await chat.locator('.back').click();
    await chat.waitFor({ state: 'detached' });
    expect(await detail.isVisible()).toBe(true);
    // Reopened: the server remembers it, and no second briefing is asked for.
    const asked = s.claude.requests.length;
    await detail.locator('[data-start-chat]').click();
    await page
      .locator('[data-chat="166"]')
      .getByRole('heading', { name: 'The question' })
      .waitFor(SLOW);
    expect(s.claude.requests.length).toBe(asked);
    expect(s.fake.state.comments[166] ?? []).toHaveLength(0);
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });

  it('a blocked task without a ticket says so and takes a word', async () => {
    const s = await serveChat();
    await s.fake.closeIssue(187, 'completed');
    const problems: string[] = [];
    const page = await open('#/board/171', problems, s.at);
    const waits = page.locator('.detail [data-waits]');
    await waits.getByText('No ticket yet; the next session files one.').waitFor(SLOW);
    await waits.locator('textarea').fill('Lighter, like the old tree.');
    await waits.getByRole('button', { name: 'Say something' }).click();
    await page.getByText('Kept. The next session reads it.').waitFor(SLOW);
    expect(s.fake.state.comments[171]?.at(-1)?.body).toBe('Lighter, like the old tree.');
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });
});

describe('the Book tab (demo mode, a fake for each test)', () => {
  const LORE = 'docs/design-book/lore-and-setting.md';

  it('a selection becomes a note, waits in the basket on the Word tab, and goes with the word', async () => {
    const s = await serve();
    const problems: string[] = [];
    const page = await open(`#book/${LORE}/the-unwritten`, problems, s.at);
    const text = page.locator('[data-page="the-unwritten"]');
    await text.getByText('A Husk is a shell that kept walking.', { exact: false }).waitFor(SLOW);
    // What is ahead of main is marked, on the page and on the shelf.
    await page.locator('[data-changed-page]').waitFor();
    await shot(page, 'book-page-desktop', true);
    // Select the sentence, as a drag would.
    await page.evaluate(`(() => {
      const p = [...document.querySelectorAll('[data-page] p')].find((el) =>
        el.textContent.includes('kept walking'));
      const range = document.createRange();
      range.selectNodeContents(p);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    })()`);
    await page.locator('[data-select-key]').click();
    const box = page.locator('[data-note-box]');
    await box
      .locator('blockquote')
      .getByText('A Husk is a shell that kept walking.', { exact: false })
      .waitFor();
    await box.getByText(`${LORE} → The Unwritten → Husk, line`, { exact: false }).waitFor();
    await box.locator('textarea').fill('Too kind. No pity for a Husk.');
    await shot(page, 'book-note-desktop', true);
    await box.getByRole('button', { name: 'Add to my word' }).click();
    await page.getByText('Added to your word.', { exact: false }).waitFor(SLOW);
    await box.waitFor({ state: 'detached' });

    await page.click('a.tab[href="#/comments"]');
    const basket = page.locator('[data-basket="1"]');
    await basket.getByRole('heading', { name: 'From the book (1)' }).waitFor(SLOW);
    await basket.getByText('Too kind. No pity for a Husk.').waitFor();
    await shot(page, 'book-basket-desktop', true);
    // The notes alone are a word.
    await page.locator('.remark-form button[type="submit"]').click();
    await page.getByText(/Sent as #\d+/).waitFor(SLOW);
    await page.locator('[data-basket]').waitFor({ state: 'detached' });
    const sent = s.fake.state.issues.find((i) => i.body.includes('From the book:'));
    expect(sent?.labels).toEqual(expect.arrayContaining(['steer:remark', 'triage:new']));
    expect(sent?.body).toContain(
      'Too kind. No pity for a Husk.\n\n> A Husk is a shell that kept walking.',
    );
    expect(sent?.body).toMatch(
      new RegExp(
        `\\[\\[${LORE} → Lore and setting → The Unwritten → Husk:\\d+\\]\\] at [0-9a-f]{40}`,
      ),
    );
    expect(sent?.body).toContain('### Areas\n\nlore\n');
    // Back in the Book, the open note is listed beside its page.
    await page.click('a.tab[href="#book"]');
    await page.goto(`${s.at}#book/${LORE}/the-unwritten`);
    await page.locator('[data-open-notes="1"]').waitFor(SLOW);
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });

  it('a search hit opens its page at the line, the words marked until a key is pressed', async () => {
    const s = await serve();
    const problems: string[] = [];
    const page = await open('#book', problems, s.at);
    await page.locator('[data-shelf="book"]').getByText('Lore and setting').waitFor(SLOW);
    // "/" puts the cursor in the search field.
    await page.keyboard.press('/');
    expect(await page.evaluate<string>('document.activeElement.id')).toBe('book-search');
    await page.keyboard.type('HAZE-bank "has come back"');
    const results = page.locator('[data-results]');
    const hit = results.locator('[data-hit]');
    await hit.first().waitFor(SLOW);
    expect(await hit.count()).toBe(1);
    expect(await hit.locator('mark').count()).toBeGreaterThan(0);
    await shot(page, 'book-search-desktop', true);
    // A chip narrows the search: the rules do not hold these words.
    await page.locator('[data-chip="book"]').click();
    await results.getByText('Nothing holds every word').waitFor(SLOW);
    await page.locator('[data-chip="book"]').click();
    await hit.first().waitFor(SLOW);
    await hit.first().click();
    const text = page.locator('[data-page="the-unwritten"]');
    await text.locator('mark.hit').first().waitFor(SLOW);
    expect(page.url()).toMatch(
      /#book\/docs\/design-book\/lore-and-setting\.md\/the-unwritten\?l=\d+&q=/,
    );
    expect((await text.locator('mark.hit').allTextContents()).map((t) => t.toLowerCase())).toEqual(
      expect.arrayContaining(['haze-bank', 'has come back']),
    );
    // The block the hit stands in is the one scrolled to.
    expect(await text.locator('[data-at]').textContent()).toContain('haze-bank');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => text.locator('mark.hit').count(), SLOW).toBe(0);
    // Esc in the field clears the search.
    await page.keyboard.press('/');
    await page.keyboard.type('husk');
    await results.waitFor(SLOW);
    await page.keyboard.press('Escape');
    await results.waitFor({ state: 'detached' });
    expect(await page.locator('#book-search').inputValue()).toBe('');
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });

  it('a pick on the Pictures shelf becomes a task for the art director', async () => {
    const s = await serve();
    const problems: string[] = [];
    const page = await open('#book/pictures/husks', problems, s.at);
    const batch = page.locator('[data-batch="husks"]');
    await batch.locator('[data-shot="husk-walking"]').waitFor(SLOW);
    // The one the book shows already says so; the row that did not parse is counted.
    expect(
      await batch
        .locator('[data-candidate$="husk-walking-pixen-64-a.png"]')
        .getAttribute('data-state'),
    ).toBe('placed');
    await batch.getByText('1 row of it could not be read', { exact: false }).waitFor();
    const picture = batch.locator('[data-candidate$="husk-walking-pixen-64-b.png"] img');
    await expect
      .poll(
        () => picture.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
        SLOW,
      )
      .toBe(16);
    // Pixel art at a whole-number scale.
    const size = await picture.evaluate((el) => {
      const img = el as unknown as { width: number; naturalWidth: number };
      return img.width / img.naturalWidth;
    });
    expect(Number.isInteger(size) && size >= 1).toBe(true);
    await shot(page, 'book-batch-desktop', true);
    const before = s.fake.state.issues.length;
    await batch.locator('[data-pick$="husk-walking-pixen-64-b.png"]').click();
    expect(
      await batch
        .locator('[data-pick$="husk-walking-pixen-64-b.png"]')
        .getAttribute('aria-pressed'),
    ).toBe('true');
    await batch.locator('[data-task-from-picks]').click();
    await page.getByText(/Task #\d+ is on the Board/).waitFor(SLOW);
    expect(s.fake.state.issues.length).toBe(before + 1);
    const task = s.fake.state.issues.find((i) => i.title === 'Book pictures: my picks from husks');
    expect(task?.labels).toEqual(['role:art', 'agent:ready']);
    expect(task?.body).toMatch(
      /^Pick this picture\. For husk-walking \([^\n]+\)\.\n\n> art\/raw\/book\/husks\/husk-walking-pixen-64-b\.png\n\n\[\[art\/raw\/book\/husks\/husk-walking-pixen-64-b\.png\]\] at [0-9a-f]{40}\n\nMade from the Book tab\n$/,
    );
    await expect
      .poll(
        () =>
          batch
            .locator('[data-candidate$="husk-walking-pixen-64-b.png"]')
            .getAttribute('data-state'),
        SLOW,
      )
      .toBe('picked');
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });

  it('works on a phone: the shelf and the margin are sheets, nothing scrolls sideways', async () => {
    const s = await serve();
    const problems: string[] = [];
    const page = await open('#book/docs/design-book/game-design.md/combat', problems, s.at);
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .locator('[data-page="combat"]')
      .getByText('Rooms are fought one at a time.')
      .waitFor(SLOW);
    expect(
      await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth'),
    ).toBe(true);
    const picture = page.locator('[data-page="combat"] img.pixel');
    await expect
      .poll(
        () => picture.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth),
        SLOW,
      )
      .toBeGreaterThan(0);
    await shot(page, 'book-phone');
    expect(problems).toEqual([]);
    await page.close();
    await s.close();
  });
});
