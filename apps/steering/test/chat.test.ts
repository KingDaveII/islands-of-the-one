import { readFileSync } from 'node:fs';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { ChatEvent, ChatView } from '../src/shared/chat.js';
import { CHAT_LIMITS, RECORD_HEADINGS } from '../src/shared/chat.js';
import type { IssueDetail, MetaResponse, TicketsResponse } from '../src/shared/types.js';
import { buildApp } from '../src/server/app.js';
import { ChatRefused, createChats } from '../src/server/chat.js';
import { DEMO_PICTURE_PATH } from '../src/server/chat-fixtures.js';
import { loadConfig } from '../src/server/config.js';
import {
  createMemoryGitHub,
  demoSeed,
  STACKED_SHA,
  type MemoryGitHub,
} from '../src/server/fixtures.js';
import type { Issue } from '../src/server/github.js';
import { buildLibrary, findPictures, listDir, readSection, search } from '../src/server/library.js';
import { leavesOpen, parseRecord, publicProblems, RECORD_TEMPLATE } from '../src/server/record.js';
import {
  DEMO_RECORD,
  demoScript,
  lastAsk,
  startFakeClaude,
  type FakeClaude,
  type FakeRequest,
  type FakeTurn,
} from './fake-claude-server.js';

const NOW = new Date('2026-12-07T15:00:00Z');
const HOST = 'localhost:5180';
const ORIGIN = 'http://localhost:5180';
const KEY = 'sk-ant-api03-TESTKEY_doNotLeak_CLAUDE_0123456789';

let app: FastifyInstance | null = null;
let claude: FakeClaude | null = null;
afterEach(async () => {
  await app?.close();
  await claude?.close();
  app = null;
  claude = null;
});

const MODELS = ['claude-sonnet-5-5', 'claude-opus-5-5'];
const GAME = 'docs/design-book/game-design.md';

async function setup(
  respond: (r: FakeRequest, n: number) => FakeTurn = demoScript,
  more: { monthlyTokens?: number; allowedHosts?: string[] } = {},
) {
  claude = await startFakeClaude(KEY, respond);
  const gh: MemoryGitHub = createMemoryGitHub(demoSeed(NOW), () => NOW);
  app = buildApp({
    github: gh,
    demo: true,
    now: () => NOW,
    cacheMs: 0,
    ...(more.allowedHosts === undefined ? {} : { allowedHosts: more.allowedHosts }),
    chat: {
      apiKey: KEY,
      baseUrl: claude.url,
      models: MODELS,
      ...(more.monthlyTokens === undefined ? {} : { monthlyTokens: more.monthlyTokens }),
    },
  });
  return { app, gh, claude };
}

async function get(a: FastifyInstance, path: string) {
  return a.inject({ method: 'GET', url: path, headers: { host: HOST } });
}

function doneOf(payload: string): ChatView {
  const done = events(payload).find((e) => e.kind === 'done');
  if (done?.kind !== 'done') throw new Error(payload.slice(0, 600));
  return done.chat;
}

function events(payload: string): ChatEvent[] {
  return payload
    .split('\n\n')
    .map((block) => /^data: (.*)$/m.exec(block)?.[1])
    .filter((d): d is string => d !== undefined)
    .map((d) => JSON.parse(d) as ChatEvent);
}

async function post(a: FastifyInstance, path: string, payload: unknown = {}) {
  const res = await a.inject({
    method: 'POST',
    url: path,
    headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json' },
    payload: JSON.stringify(payload),
  });
  return res;
}

describe('the chat: the briefing', () => {
  it('reads at the newest open session branch, runs the tools and answers with sources and a picture', async () => {
    const { app, claude } = await setup();
    const res = await post(app, '/api/chat/186/start');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const all = events(res.payload);
    const done = all.find((e) => e.kind === 'done');
    if (done?.kind !== 'done') throw new Error(res.payload.slice(0, 500));
    const chat: ChatView = done.chat;
    expect(chat.reading.key).toBe('session');
    expect(chat.sha).toBe(STACKED_SHA);
    expect(chat.messages).toHaveLength(1);
    const m = chat.messages[0];
    expect(m?.parts.map((p) => p.kind)).toEqual(['picture', 'text']);
    expect(m?.sources.map((s) => s.label)).toContain(
      'game-design.md → Game design → Combat → Enemies → Husk',
    );
    expect(m?.sources.every((s) => s.read)).toBe(true);
    expect(all.filter((e) => e.kind === 'status').map((e) => e.text)).toContain(
      'Searched for “room banner”',
    );
    expect(claude.requests).toHaveLength(4);
    expect(chat.cost).toBeGreaterThan(0);
  });
});

describe('the library', () => {
  it('is built at the newest open session branch and at main, and they differ', async () => {
    const gh = createMemoryGitHub(demoSeed(NOW), () => NOW);
    const mainSha = await gh.branchSha('main');
    if (mainSha === null) throw new Error('no main');
    const main = await buildLibrary(gh, mainSha, null);
    const session = await buildLibrary(gh, STACKED_SHA, main);
    const lore = 'docs/design-book/lore-and-setting.md';
    expect(main.sha).toBe(mainSha);
    expect(session.sha).toBe(STACKED_SHA);
    expect(search(main, 'haze-bank').hits).toHaveLength(0);
    expect(search(session, 'haze-bank').hits[0]?.path).toBe(lore);
    // Only project text and the picture folders: no code.
    for (const path of [...main.docs.keys(), ...session.docs.keys()]) {
      expect(path).toMatch(
        /^(docs\/|steering\/README\.md$|CLAUDE\.md$|packages\/shared\/data\/|art\/)/,
      );
    }
    expect(session.docs.has('apps/client/src/holding/basket.ts')).toBe(false);
    expect([...main.pictures.keys()]).toContain(DEMO_PICTURE_PATH);
  });

  it('search finds headings first, then lines, with the heading each hit stands under', async () => {
    const gh = createMemoryGitHub(demoSeed(NOW), () => NOW);
    const lib = await buildLibrary(gh, STACKED_SHA, null);
    const found = search(lib, 'room banner');
    expect(found.hits[0]).toMatchObject({
      path: GAME,
      heading: ['Game design', 'Combat', 'The room banner'],
    });
    expect(found.hits.length).toBeGreaterThan(1);
    expect(found.hits.every((h) => h.line >= 1)).toBe(true);
    // Narrowed to a folder, and to a file.
    expect(
      search(lib, 'Husk', 'docs/design/').hits.every((h) => h.path.startsWith('docs/design/')),
    ).toBe(true);
    expect(search(lib, 'roomBannerTicks', 'packages/').hits[0]?.path).toBe(
      'packages/shared/data/tuning.json',
    );
    expect(search(lib, 'no such words anywhere xyzzy').hits).toHaveLength(0);
  });

  it('read_section returns one section whole, by its name or by its trail', async () => {
    const gh = createMemoryGitHub(demoSeed(NOW), () => NOW);
    const lib = await buildLibrary(gh, STACKED_SHA, null);
    const husk = readSection(lib, GAME, 'Enemies → Husk');
    expect(husk?.heading).toEqual(['Game design', 'Combat', 'Enemies', 'Husk']);
    expect(husk?.text).toContain('30 ticks');
    expect(husk?.text).not.toContain('Scratcher');
    expect(readSection(lib, GAME, 'the room banner')?.heading?.at(-1)).toBe('The room banner');
    // A parent section holds its children.
    expect(readSection(lib, GAME, 'Enemies')?.text).toContain('Scratcher');
    expect(readSection(lib, GAME, 'No such heading')).toBeNull();
    expect(readSection(lib, 'apps/steering/package.json', 'x')).toBeNull();
    expect(listDir(lib, 'docs/design')).toEqual(['combat.md', 'glossary.md']);
    // The placed picture (it has a caption) first, then the candidates under art/raw/book/.
    const husks = findPictures(lib, 'husk').map((p) => p.path);
    expect(husks[0]).toBe(DEMO_PICTURE_PATH);
    expect(husks.slice(1).every((p) => p.startsWith('art/raw/book/husks/'))).toBe(true);
  });
});

describe('the chat: sources', () => {
  it('turns each source into a chip, and marks what has none as the chat’s own', async () => {
    const { app } = await setup();
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    const html =
      chat.messages[0]?.parts.map((p) => (p.kind === 'text' ? p.html : '')).join('') ?? '';
    expect(html).not.toContain('[[');
    expect(html).toMatch(/<button[^>]* class="src"[^>]* data-src="\d+"/);
    expect(html).toContain('class="said"');
    // "I would keep it short either way": no source, so it is styled as a suggestion.
    expect(html).toMatch(/<p class="own">I would keep it short/);
    const husk = chat.messages[0]?.sources.find((s) => s.label.endsWith('Husk'));
    if (husk === undefined) throw new Error('no Husk source');
    const sheet = await get(
      app,
      `/api/chat/source?ref=${chat.sha}&path=${encodeURIComponent(husk.path)}&heading=${encodeURIComponent(husk.heading.join(' → '))}`,
    );
    expect(sheet.statusCode).toBe(200);
    expect(sheet.json()).toMatchObject({
      path: GAME,
      heading: ['Game design', 'Combat', 'Enemies', 'Husk'],
    });
    expect(sheet.json<{ html: string }>().html).toContain('30 ticks');
    // The data file by its line: shown as text, never run.
    const data = chat.messages[0]?.sources.find((s) => s.path.endsWith('tuning.json'));
    const json = await get(app, `/api/chat/source?ref=${chat.sha}&path=${data?.path ?? ''}&line=2`);
    expect(json.json<{ html: string }>().html).toContain('<code');
    // Only the library, only a commit the chat has read.
    expect(
      (await get(app, `/api/chat/source?ref=${chat.sha}&path=apps/steering/package.json`))
        .statusCode,
    ).toBe(404);
    expect((await get(app, `/api/chat/source?ref=${'0'.repeat(40)}&path=${GAME}`)).statusCode).toBe(
      404,
    );
    expect((await get(app, `/api/chat/source?ref=main&path=${GAME}`)).statusCode).toBe(400);
  });

  it('a source the chat did not read in this chat is marked so; one that does not exist is dropped', async () => {
    const { app } = await setup((req) => {
      const { text } = lastAsk(req);
      return text.includes('Write the briefing')
        ? {
            text: `The Husk is slow. [[${GAME} → Enemies → Husk]]\n\nA made-up one. [[docs/nope.md → Nothing]]`,
          }
        : { text: 'ok' };
    });
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    expect(chat.messages[0]?.sources).toHaveLength(1);
    expect(chat.messages[0]?.sources[0]?.read).toBe(false);
    const html =
      chat.messages[0]?.parts.map((p) => (p.kind === 'text' ? p.html : '')).join('') ?? '';
    expect(html).toContain('unread');
    // No chip for what the library does not hold: the words stay, as the chat's own.
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('<p class="own">A made-up one.');
  });

  it('reads at main when David switches, and tells the model the reading changed', async () => {
    const { app, gh, claude } = await setup();
    const first = doneOf((await post(app, '/api/chat/186/start')).payload);
    expect(first.refs.map((r) => r.key)).toEqual(['session', 'main']);
    const set = await post(app, '/api/chat/186/settings', {
      ref: 'main',
      model: 'claude-opus-5-5',
    });
    expect(set.statusCode).toBe(200);
    const chat = doneOf(
      (await post(app, '/api/chat/186/say', { text: 'Is the banner built?' })).payload,
    );
    expect(chat.reading.key).toBe('main');
    expect(chat.sha).toBe(await gh.branchSha('main'));
    expect(chat.model).toBe('claude-opus-5-5');
    expect(claude.requests.at(-1)?.body.model).toBe('claude-opus-5-5');
    const asked = claude.requests
      .at(-1)
      ?.body.messages.findLast((m) => typeof m.content === 'string');
    expect(asked?.content).toContain('main');
    expect(
      (await post(app, '/api/chat/186/settings', { model: 'claude-haiku-5-5' })).statusCode,
    ).toBe(400);
  });

  it('with no session waiting, the library is main’s', async () => {
    claude = await startFakeClaude(KEY, demoScript);
    const seed = demoSeed(NOW);
    const gh = createMemoryGitHub(
      { ...seed, pulls: seed.pulls.filter((p) => !p.head.startsWith('claude/session-')) },
      () => NOW,
    );
    app = buildApp({
      github: gh,
      demo: true,
      now: () => NOW,
      cacheMs: 0,
      chat: { apiKey: KEY, baseUrl: claude.url, models: MODELS },
    });
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    expect(chat.reading.key).toBe('main');
    expect(chat.refs.map((r) => r.key)).toEqual(['main']);
    expect(chat.sha).toBe(await gh.branchSha('main'));
  });
});

describe('the chat: what the requests carry', () => {
  it('caches the prompt, streams, offers only the reading tools, and keeps the history append-only', async () => {
    const { app, claude } = await setup();
    await post(app, '/api/chat/186/start');
    await post(app, '/api/chat/186/say', { text: 'Is the banner in the game?' });
    const tools = [
      'search',
      'read_section',
      'read_file',
      'list_dir',
      'read_issue',
      'find_pictures',
      'look_at_picture',
      'show_picture',
    ];
    let before = '';
    for (const r of claude.requests) {
      expect(r.key).toBe(KEY);
      expect(r.body.stream).toBe(true);
      expect(r.body.tools?.map((t) => t.name)).toEqual(tools);
      expect(JSON.stringify(r.body.system)).toContain('"cache_control":{"type":"ephemeral"}');
      expect(r.body.cache_control).toEqual({ type: 'ephemeral' });
      expect(r.body.thinking).toEqual({ type: 'adaptive' });
      // Each request repeats the one before it and adds to it: the cache's prefix holds.
      const now = JSON.stringify(r.body.messages);
      expect(now.startsWith(before.slice(0, -1))).toBe(true);
      before = now;
    }
    // The picture went to the model as a picture, inside the tool's result.
    expect(JSON.stringify(claude.requests[2]?.body.messages)).toContain('"type":"image"');
    // The ticket is given as material, in a tag.
    expect(JSON.stringify(claude.requests[0]?.body.messages)).toContain('<ticket number=\\"186\\"');
  });

  it('show_picture is refused for a picture the model has not looked at', async () => {
    const { app, claude } = await setup((req) => {
      const { text, rounds } = lastAsk(req);
      if (!text.includes('Write the briefing')) return { text: 'ok' };
      return rounds === 0
        ? {
            tools: [
              { name: 'show_picture', input: { path: DEMO_PICTURE_PATH, caption: 'A Husk.' } },
            ],
          }
        : { text: 'No picture.' };
    });
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    expect(chat.messages[0]?.parts.map((p) => p.kind)).toEqual(['text']);
    expect(JSON.stringify(claude.requests[1]?.body.messages.at(-1))).toContain('"is_error":true');
  });
});

describe('the chat: pictures', () => {
  it('serves a picture of the library with its type, and nothing else', async () => {
    const { app } = await setup();
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    const part = chat.messages[0]?.parts.find((p) => p.kind === 'picture');
    if (part?.kind !== 'picture') throw new Error('no picture');
    expect(part).toMatchObject({
      path: DEMO_PICTURE_PATH,
      ref: chat.sha,
      caption: 'The Husk, concept sheet (not a shipped sprite).',
    });
    const url = (path: string, ref = chat.sha): string =>
      `/api/chat/picture?ref=${ref}&path=${encodeURIComponent(path)}`;
    const ok = await get(app, url(DEMO_PICTURE_PATH));
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toBe('image/png');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['content-security-policy']).toContain("img-src 'self' data:");
    expect(ok.rawPayload.subarray(1, 4).toString('latin1')).toBe('PNG');
    for (const path of [
      'docs/design-book/game-design.md', // text, not a picture
      'apps/steering/src/client/style.css', // not a picture folder
      'docs/design-book/media/../../../.env',
      'docs/design-book/media/nope.png',
      'docs/design-book/media/evil.svg',
      '.env',
      '',
    ]) {
      expect((await get(app, url(path))).statusCode, path).toBeGreaterThanOrEqual(400);
    }
    expect((await get(app, url(DEMO_PICTURE_PATH, 'main'))).statusCode).toBe(400);
    expect((await get(app, url(DEMO_PICTURE_PATH, 'f'.repeat(40)))).statusCode).toBe(404);
  });

  it('refuses a file in a picture folder whose bytes are not the picture its name says', async () => {
    claude = await startFakeClaude(KEY, demoScript);
    const seed = demoSeed(NOW);
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const gh = createMemoryGitHub(
      {
        ...seed,
        files: { ...seed.files, 'art/review/not-a.png': html, 'art/review/page.html': '<p>x</p>' },
        pulls: seed.pulls.filter((p) => !p.head.startsWith('claude/session-')),
      },
      () => NOW,
    );
    app = buildApp({
      github: gh,
      demo: true,
      now: () => NOW,
      cacheMs: 0,
      chat: { apiKey: KEY, baseUrl: claude.url, models: MODELS },
    });
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    for (const path of ['art/review/not-a.png', 'art/review/page.html']) {
      const res = await get(app, `/api/chat/picture?ref=${chat.sha}&path=${path}`);
      expect(res.statusCode, path).toBe(404);
    }
  });
});

describe('the chat: limits', () => {
  const issueOf = (number: number): Issue => ({
    number,
    title: `Ticket ${String(number)}`,
    body: 'x',
    state: 'open',
    labels: ['ask:david'],
    author: 'kingdaveii',
    createdAt: NOW.toISOString(),
    closedAt: null,
    comments: 0,
    url: '',
    isPull: false,
  });

  it('a chat takes 60 messages from David and no more', async () => {
    const { app } = await setup(() => ({ text: 'Noted.', usage: { input: 10, output: 5 } }));
    await post(app, '/api/chat/186/start');
    for (let i = 0; i < CHAT_LIMITS.messages; i++) {
      const res = await post(app, '/api/chat/186/say', { text: `Message ${String(i)}` });
      expect(res.statusCode).toBe(200);
    }
    const view = (await get(app, '/api/chat/186')).json<{ chat: ChatView }>().chat;
    expect(view.left).toBe(0);
    expect(view.messages).toHaveLength(1 + 2 * CHAT_LIMITS.messages);
    const over = await post(app, '/api/chat/186/say', { text: 'One more' });
    expect(over.statusCode).toBe(429);
    expect(over.json()).toMatchObject({ error: 'limit' });
    expect(
      (await post(app, '/api/chat/186/say', { text: 'x'.repeat(CHAT_LIMITS.text + 1) })).statusCode,
    ).toBe(400);
  });

  it('30 chats a day, one per ticket, each kept 24 hours', async () => {
    claude = await startFakeClaude(KEY, () => ({ text: 'Noted.' }));
    let t = NOW.getTime();
    const chats = createChats({
      github: createMemoryGitHub(demoSeed(NOW), () => NOW),
      options: { apiKey: KEY, baseUrl: claude.url, models: MODELS },
      now: () => new Date(t),
    });
    for (let n = 1; n <= CHAT_LIMITS.chatsPerDay; n++) {
      await chats.start({ issue: issueOf(n), kind: 'ticket', comments: [] }, null);
    }
    await expect(
      chats.start({ issue: issueOf(1), kind: 'ticket', comments: [] }, null),
    ).rejects.toMatchObject({ code: 'exists' });
    await expect(
      chats.start({ issue: issueOf(99), kind: 'ticket', comments: [] }, null),
    ).rejects.toMatchObject({ code: 'limit', status: 429 });
    await expect(
      chats.start({ issue: issueOf(99), kind: 'ticket', comments: [] }, 'gpt-x'),
    ).rejects.toBeInstanceOf(ChatRefused);
    expect(chats.get(1)).not.toBeNull();
    t += CHAT_LIMITS.keepMs;
    // A day on: the chats are gone and the count is free again.
    expect(chats.get(1)).toBeNull();
    await chats.start({ issue: issueOf(99), kind: 'ticket', comments: [] }, null);
  });

  it('the month’s token budget stops replies and new chats, and a new month frees it', async () => {
    claude = await startFakeClaude(KEY, () => ({
      text: 'Noted.',
      usage: { input: 900, output: 200 },
    }));
    let t = NOW.getTime();
    const gh = createMemoryGitHub(demoSeed(NOW), () => NOW);
    const chats = createChats({
      github: gh,
      options: { apiKey: KEY, baseUrl: claude.url, models: MODELS, monthlyTokens: 1000 },
      now: () => new Date(t),
    });
    const chat = await chats.start({ issue: issueOf(1), kind: 'ticket', comments: [] }, null);
    await chat.reply(null, () => undefined);
    expect(chats.budget()).toEqual({ used: 1100, of: 1000 });
    await expect(chat.reply('More?', () => undefined)).rejects.toMatchObject({
      code: 'budget',
      status: 429,
    });
    await expect(
      chats.start({ issue: issueOf(2), kind: 'ticket', comments: [] }, null),
    ).rejects.toMatchObject({ code: 'budget' });
    expect(claude.requests).toHaveLength(1);
    t = new Date('2027-01-01T00:00:01Z').getTime();
    expect(chats.budget().used).toBe(0);
  });

  it('a reply runs 24 tool calls at most; the rest are answered with an error', async () => {
    const { app, claude } = await setup((req) => {
      const { text, rounds } = lastAsk(req);
      if (!text.includes('Write the briefing') || rounds > 0) return { text: 'Done.' };
      return {
        tools: Array.from({ length: 26 }, () => ({ name: 'list_dir', input: { path: 'docs' } })),
      };
    });
    const chat = doneOf((await post(app, '/api/chat/186/start')).payload);
    expect(chat.messages[0]?.steps).toHaveLength(CHAT_LIMITS.toolCalls);
    const results = claude.requests[1]?.body.messages.at(-1)?.content;
    if (!Array.isArray(results)) throw new Error('no results');
    expect(results).toHaveLength(26);
    expect(results.filter((b) => b.is_error === true)).toHaveLength(2);
  });

  it('a reply that fails leaves the chat as it was, and the briefing can be asked for again', async () => {
    let fail = true;
    const { app, claude } = await setup((req) => (fail ? { status: 500 } : demoScript(req)));
    const res = await post(app, '/api/chat/186/start');
    const error = events(res.payload).find((e) => e.kind === 'error');
    expect(error).toMatchObject({ kind: 'error' });
    expect(res.payload).not.toContain(KEY);
    expect((await get(app, '/api/chat/186')).json<{ chat: ChatView }>().chat.messages).toHaveLength(
      0,
    );
    fail = false;
    const before = claude.requests.length;
    const again = doneOf((await post(app, '/api/chat/186/start')).payload);
    expect(again.messages).toHaveLength(1);
    expect(claude.requests[before]?.body.messages).toHaveLength(1);
    // A second briefing on a chat that has one is refused.
    expect((await post(app, '/api/chat/186/start')).statusCode).toBe(409);
  });

  it('a declined reply and one cut off mid-tool are said plainly', async () => {
    const { app } = await setup((req) => {
      const { text } = lastAsk(req);
      if (text.includes('Write the briefing')) return { text: 'Briefing.' };
      return text.includes('cut')
        ? { tools: [{ name: 'list_dir', input: { path: '' } }], stop: 'max_tokens' }
        : { stop: 'refusal' };
    });
    await post(app, '/api/chat/186/start');
    const declined = events((await post(app, '/api/chat/186/say', { text: 'no' })).payload).find(
      (e) => e.kind === 'error',
    );
    expect(declined).toMatchObject({ message: 'The model declined to answer that.' });
    const cut = events((await post(app, '/api/chat/186/say', { text: 'cut' })).payload).find(
      (e) => e.kind === 'error',
    );
    expect(cut?.kind === 'error' ? cut.message : '').toMatch(/cut off/);
    expect((await get(app, '/api/chat/186')).json<{ chat: ChatView }>().chat.messages).toHaveLength(
      1,
    );
  });
});

describe('the chat: the key', () => {
  it('never reaches a response, an event or a log line, whatever Claude’s API answers', async () => {
    const lines: string[] = [];
    let status: number | undefined;
    claude = await startFakeClaude(KEY, (req) =>
      status === undefined ? demoScript(req) : { status },
    );
    app = buildApp({
      github: createMemoryGitHub(demoSeed(NOW), () => NOW),
      demo: true,
      now: () => NOW,
      cacheMs: 0,
      logger: {
        level: 'info',
        stream: new Writable({
          write(chunk: Buffer, _enc, done) {
            lines.push(chunk.toString('utf8'));
            done();
          },
        }),
      },
      chat: { apiKey: KEY, baseUrl: claude.url, models: MODELS },
    });
    const seen: string[] = [];
    seen.push((await post(app, '/api/chat/186/start')).payload);
    for (const s of [400, 401, 403, 404, 429, 500, 529]) {
      status = s;
      seen.push((await post(app, '/api/chat/186/say', { text: 'again' })).payload);
      seen.push((await post(app, '/api/chat/186/draft')).payload);
    }
    seen.push((await get(app, '/api/meta')).payload);
    seen.push((await get(app, '/api/chat/186')).payload);
    seen.push((await get(app, '/api/health')).payload);
    seen.push((await get(app, '/')).payload);
    for (const s of [...seen, ...lines]) expect(s).not.toContain(KEY);
    expect(lines.some((l) => l.includes('failed (500)'))).toBe(true);
  }, 60_000);

  it('a wrong key is said to be the key, without it', async () => {
    claude = await startFakeClaude('another-key', demoScript);
    app = buildApp({
      github: createMemoryGitHub(demoSeed(NOW), () => NOW),
      demo: true,
      now: () => NOW,
      cacheMs: 0,
      chat: { apiKey: KEY, baseUrl: claude.url, models: MODELS },
    });
    const res = await post(app, '/api/chat/186/start');
    expect(res.payload).toContain('refused the key');
    expect(res.payload).not.toContain(KEY);
  });

  it('the config reads the key, the models and the budget, and says what it left out', () => {
    const none = loadConfig({});
    expect(none.chat).toBeNull();
    const c = loadConfig({
      STEERING_ANTHROPIC_KEY: ` ${KEY} `,
      STEERING_CHAT_MODELS: 'claude-opus-5-5, gpt-9 ,claude-sonnet-5-5',
      STEERING_CHAT_MONTHLY_TOKENS: '5000000',
    });
    expect(c.chat).toEqual({
      apiKey: KEY,
      models: ['claude-opus-5-5', 'claude-sonnet-5-5'],
      monthlyTokens: 5_000_000,
    });
    expect(c.warnings.join('\n')).toContain('gpt-9');
    expect(c.warnings.join('\n')).not.toContain(KEY);
    const d = loadConfig({ STEERING_ANTHROPIC_KEY: KEY, STEERING_CHAT_MONTHLY_TOKENS: 'lots' });
    expect(d.chat).toMatchObject({
      models: ['claude-sonnet-5-5', 'claude-opus-5-5'],
      monthlyTokens: CHAT_LIMITS.monthlyTokens,
    });
    expect(d.warnings.join('\n')).toContain('STEERING_CHAT_MONTHLY_TOKENS');
  });
});

describe('the chat: without a key', () => {
  it('the page is told there is no chat, and the chat’s routes are not there', async () => {
    app = buildApp({
      github: createMemoryGitHub(demoSeed(NOW), () => NOW),
      demo: true,
      now: () => NOW,
      cacheMs: 0,
    });
    expect((await get(app, '/api/meta')).json<MetaResponse>().chat).toBeNull();
    expect((await post(app, '/api/chat/186/start')).statusCode).toBe(404);
    expect((await get(app, '/api/chat/186')).statusCode).toBe(404);
    expect(
      (await get(app, `/api/chat/picture?ref=${STACKED_SHA}&path=${DEMO_PICTURE_PATH}`)).statusCode,
    ).toBe(404);
  });

  it('with one, the page is told the models, never the key', async () => {
    const { app } = await setup();
    const meta = await get(app, '/api/meta');
    expect(meta.json<MetaResponse>().chat).toEqual({
      models: [
        { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5' },
        { id: 'claude-opus-5-5', name: 'Opus 5.5' },
      ],
    });
  });
});

describe('the record: what may not go to a public repo', () => {
  const rules = { hosts: ['steer.staging.example.org'] };
  const cases: [string, string, string][] = [
    ['the staging domain', 'It runs on staging.example.org now.', 'the staging domain'],
    ['a name under the staging domain', 'See play.staging.example.org/x.', 'the staging domain'],
    ['the app’s host name', 'I used steer.staging.example.org for it.', 'the app’s host name'],
    ['an IPv4 address', 'The server is 203.0.113.7.', 'an IP address'],
    ['an IPv6 address', 'The server is 2001:db8::17.', 'an IP address'],
    ['an sslip name', 'Open 203-0-113-7.sslip.io.', 'a server address'],
    [
      'a private key',
      'Key:\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaA==\n-----END OPENSSH PRIVATE KEY-----',
      'a private key',
    ],
    [
      'a GitHub token',
      'Token ghp_abcdefghijklmnopqrstuvwxyz0123456789.',
      'something shaped like a token',
    ],
    [
      'a fine-grained token',
      'github_pat_11ABCDEFG0123456789_abcdefghijklmnop',
      'something shaped like a token',
    ],
    ['an API key', `I set ${KEY}.`, 'something shaped like a token'],
    [
      'a bearer header',
      'Authorization: Bearer abcdefghijklmnop.qrstuv',
      'something shaped like a token',
    ],
    [
      'a long random run',
      'The secret is a8Kz3Qw9Lm2Xc7Vb5Nn1Pp4Rr6Tt8Yy0Uu2Ii.',
      'something shaped like a token',
    ],
  ];
  it.each(cases)('marks %s', (_name, text, what) => {
    const problems = publicProblems(text, rules);
    expect(problems.map((p) => p.what)).toContain(what);
    for (const p of problems) expect(p.end).toBeGreaterThan(p.start);
  });

  it('marks exactly the part to remove', () => {
    const text = 'The server is 203.0.113.7, I think.';
    const [p] = publicProblems(text, rules);
    expect(text.slice(p?.start, p?.end)).toBe('203.0.113.7');
  });

  it('lets a plain record through: versions, commits, paths, times', () => {
    for (const text of [
      DEMO_RECORD,
      'Decided at 14:30 on 2026-12-07; v1.2.3 of the pipeline; 2× scale; 30 ticks.',
      'Commit def5678abc1234def5678abc1234def5678abc12 has it; see docs/design-book/media/art-09-husk-concept-sheet.png.',
      'Rule a::b is prose, and 1.5 s is a time. example.org is not ours.',
    ]) {
      expect(publicProblems(text, rules), text).toEqual([]);
    }
  });

  it('the record’s shape is the one steering/README.md shows', () => {
    const readme = readFileSync(new URL('../../../steering/README.md', import.meta.url), 'utf8');
    const example = /```markdown\n(### What David decided[\s\S]*?)```/.exec(readme)?.[1];
    if (example === undefined) throw new Error('steering/README.md shows no record');
    expect(example).toBe(DEMO_RECORD);
    expect(parseRecord(example)).not.toBeNull();
    expect([...example.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual([...RECORD_HEADINGS]);
    expect([...RECORD_TEMPLATE.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual([
      ...RECORD_HEADINGS,
    ]);
  });

  it('reads the record’s three parts, and whether it leaves something open', () => {
    expect(parseRecord(DEMO_RECORD)).not.toBeNull();
    expect(leavesOpen(DEMO_RECORD)).toBe(false);
    expect(
      leavesOpen(
        DEMO_RECORD.replace(/- Nothing\.\n$/, '- Whether the banner may cover the Husk.\n'),
      ),
    ).toBe(true);
    expect(leavesOpen('Go ahead with yes.')).toBe(false);
    expect(parseRecord('Go ahead with yes.')).toBeNull();
  });
});

describe('the chat: close and record', () => {
  it('nothing is posted until Post; then the record is David’s comment on the ticket', async () => {
    const { app, gh } = await setup();
    const comments = async (): Promise<number> => (await gh.listComments(186)).length;
    const before = await comments();
    await post(app, '/api/chat/186/start');
    await post(app, '/api/chat/186/say', { text: 'Is the banner in the game?' });
    const draft = await post(app, '/api/chat/186/draft');
    expect(draft.json()).toEqual({ text: DEMO_RECORD.trim(), problems: [] });
    // The draft added nothing to the chat, and nothing went to GitHub.
    expect((await get(app, '/api/chat/186')).json<{ chat: ChatView }>().chat.messages).toHaveLength(
      3,
    );
    expect(await comments()).toBe(before);
    const edited = DEMO_RECORD.replace(
      /- Nothing\.\n$/,
      '- Whether the banner may cover the Husk.\n',
    );
    expect((await post(app, '/api/chat/186/post', { text: edited })).statusCode).toBe(200);
    const all = await gh.listComments(186);
    expect(all).toHaveLength(before + 1);
    expect(all.at(-1)?.body).toBe(edited.trim());
    expect(all.at(-1)?.body).not.toContain('nightly producer');
    expect((await get(app, '/api/chat/186')).json<{ chat: ChatView }>().chat.recorded).toBe(true);
    // "Still open" other than "Nothing.": the ticket shows as answered in part.
    const tickets = (await get(app, '/api/tickets')).json<TicketsResponse>();
    expect(tickets.tickets.find((t) => t.number === 186)).toMatchObject({
      answered: true,
      inPart: true,
    });
  });

  it('a chat on a Board card records on the task issue', async () => {
    const { app, gh } = await setup();
    const chat = doneOf((await post(app, '/api/chat/166/start')).payload);
    expect(chat.kind).toBe('task');
    expect((await post(app, '/api/chat/166/post', { text: DEMO_RECORD })).statusCode).toBe(200);
    expect((await gh.listComments(166)).at(-1)?.body).toBe(DEMO_RECORD.trim());
    // A remark, a closed issue and a pull request have no chat.
    expect((await post(app, '/api/chat/181/start')).statusCode).toBeGreaterThanOrEqual(400);
    expect((await post(app, '/api/chat/189/start')).statusCode).toBeGreaterThanOrEqual(400);
  });

  it('refuses a draft’s and a record’s part that may not be public, and posts nothing', async () => {
    const bad = `${DEMO_RECORD}\n- David restarted 203.0.113.7 and steer.staging.example.org.\n`;
    const { app, gh } = await setup(
      (req) =>
        lastAsk(req).text.includes('Write the record now') ? { text: bad } : { text: 'Briefing.' },
      { allowedHosts: ['steer.staging.example.org', 'localhost:5180'] },
    );
    await post(app, '/api/chat/186/start');
    const draft = (await post(app, '/api/chat/186/draft')).json<{
      text: string;
      problems: { what: string; start: number; end: number }[];
    }>();
    expect(draft.problems.map((p) => draft.text.slice(p.start, p.end))).toEqual([
      '203.0.113.7',
      'steer.staging.example.org',
    ]);
    const before = (await gh.listComments(186)).length;
    for (const text of [
      draft.text,
      'It is on staging.example.org.',
      `The key is ${KEY}.`,
      '-----BEGIN RSA PRIVATE KEY-----\nMIIB\n-----END RSA PRIVATE KEY-----',
    ]) {
      const res = await post(app, '/api/chat/186/post', { text });
      expect(res.statusCode, text).toBe(422);
      expect(res.json()).toMatchObject({ error: 'not_public' });
      expect(res.json<{ problems: unknown[] }>().problems.length).toBeGreaterThan(0);
      expect(res.payload).not.toContain('203.0.113.7');
    }
    expect((await post(app, '/api/chat/check', { text: 'At 203.0.113.7.' })).json()).toEqual({
      problems: [{ what: 'an IP address', start: 3, end: 14 }],
    });
    expect((await gh.listComments(186)).length).toBe(before);
  });

  it('there is no record without a chat', async () => {
    const { app } = await setup();
    expect((await post(app, '/api/chat/186/draft')).statusCode).toBe(404);
    expect((await post(app, '/api/chat/186/post', { text: DEMO_RECORD })).statusCode).toBe(404);
    expect((await post(app, '/api/chat/186/say', { text: 'hello' })).statusCode).toBe(404);
  });
});

describe('a blocked task and its ticket', () => {
  it('a Needs-you card shows its ticket’s ask; one without a ticket takes David’s word', async () => {
    const { app, gh } = await setup();
    const blocked = (await get(app, '/api/issues/166')).json<IssueDetail>();
    expect(blocked.ticket?.number).toBe(186);
    expect(blocked.ticket?.askHtml).toContain('room banner');
    const done = (await get(app, '/api/issues/172')).json<IssueDetail>();
    expect(done.ticket).toBeNull();
    // Close the ticket that blocks #171: it then waits with no ticket.
    await gh.closeIssue(187, 'completed');
    const orphan = (await get(app, '/api/issues/171')).json<IssueDetail>();
    expect(orphan.column).toBe('needs-you');
    expect(orphan.ticket).toBeNull();
    const said = await post(app, '/api/issues/171/say', { text: 'Make the shadow lighter.' });
    expect(said.statusCode).toBe(200);
    expect((await gh.listComments(171)).at(-1)?.body).toBe('Make the shadow lighter.');
    // Only on a task that waits on David.
    expect(
      (await post(app, '/api/issues/170/say', { text: 'x' })).statusCode,
    ).toBeGreaterThanOrEqual(400);
    expect(
      (await post(app, '/api/issues/186/say', { text: 'x' })).statusCode,
    ).toBeGreaterThanOrEqual(400);
  });
});
