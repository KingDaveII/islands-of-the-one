/**
 * A fake of Claude's Messages API on a local port, for testing the chat end to end through the
 * real SDK: it answers `POST /v1/messages` with a server-sent stream built from a script, and
 * records every request. On purpose it echoes the key in its error bodies, so a leak would show.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEMO_PICTURE_PATH } from '../src/server/chat-fixtures.js';

export interface FakeTurn {
  text?: string;
  tools?: { name: string; input: unknown }[];
  stop?: 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal';
  usage?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
  /** Instead of a reply: an HTTP error. */
  status?: number;
}

interface Block {
  type: string;
  text?: string;
  content?: unknown;
  tool_use_id?: string;
  is_error?: boolean;
  name?: string;
  input?: unknown;
  cache_control?: unknown;
}

export interface FakeRequest {
  key: string | undefined;
  beta: string | undefined;
  body: {
    model: string;
    system?: unknown;
    tools?: { name: string }[];
    messages: { role: string; content: string | Block[] }[];
    [k: string]: unknown;
  };
}

export interface FakeClaude {
  url: string;
  requests: FakeRequest[];
  close: () => Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

export async function startFakeClaude(
  key: string,
  respond: (req: FakeRequest, n: number) => FakeTurn,
): Promise<FakeClaude> {
  const requests: FakeRequest[] = [];
  let ids = 0;
  const server: Server = createServer((req, res) => {
    void (async () => {
      const text = await readBody(req);
      // The SDK sends the key as a bearer token (older releases: `x-api-key`).
      const given = req.headers['x-api-key'];
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
      const sent = (Array.isArray(given) ? given[0] : given) ?? bearer;
      const json = (status: number, data: unknown): void => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (req.method !== 'POST' || !(req.url ?? '').startsWith('/v1/messages')) {
        json(404, { type: 'error', error: { type: 'not_found_error', message: 'no route' } });
        return;
      }
      if (sent !== key) {
        json(401, {
          type: 'error',
          error: { type: 'authentication_error', message: `invalid x-api-key: ${sent ?? ''}` },
        });
        return;
      }
      const beta = req.headers['anthropic-beta'];
      const request: FakeRequest = {
        key: sent,
        beta: Array.isArray(beta) ? beta.join(',') : beta,
        body: JSON.parse(text) as FakeRequest['body'],
      };
      requests.push(request);
      const turn = respond(request, requests.length);
      if (turn.status !== undefined) {
        // On purpose: an error that quotes the credentials.
        json(turn.status, {
          type: 'error',
          error: { type: 'api_error', message: `failed for key ${sent}` },
        });
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      const send = (type: string, data: Record<string, unknown>): void => {
        res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      };
      const usage = {
        input_tokens: turn.usage?.input ?? 1000,
        output_tokens: 0,
        cache_creation_input_tokens: turn.usage?.cacheWrite ?? 0,
        cache_read_input_tokens: turn.usage?.cacheRead ?? 0,
      };
      send('message_start', {
        message: {
          id: `msg_${String(++ids)}`,
          type: 'message',
          role: 'assistant',
          model: request.body.model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage,
        },
      });
      let index = 0;
      if (turn.text !== undefined) {
        send('content_block_start', { index, content_block: { type: 'text', text: '' } });
        for (const word of turn.text.match(/\S+\s*|\s+/g) ?? []) {
          send('content_block_delta', { index, delta: { type: 'text_delta', text: word } });
        }
        send('content_block_stop', { index });
        index += 1;
      }
      for (const tool of turn.tools ?? []) {
        send('content_block_start', {
          index,
          content_block: {
            type: 'tool_use',
            id: `toolu_${String(++ids)}`,
            name: tool.name,
            input: {},
          },
        });
        send('content_block_delta', {
          index,
          delta: { type: 'input_json_delta', partial_json: JSON.stringify(tool.input) },
        });
        send('content_block_stop', { index });
        index += 1;
      }
      send('message_delta', {
        delta: {
          stop_reason: turn.stop ?? ((turn.tools ?? []).length > 0 ? 'tool_use' : 'end_turn'),
          stop_sequence: null,
        },
        usage: { output_tokens: turn.usage?.output ?? 200 },
      });
      send('message_stop', {});
      res.end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}

/** The text of a request's last message from David (or the app), and the tool rounds since. */
export function lastAsk(req: FakeRequest): { text: string; rounds: number } {
  let rounds = 0;
  for (let i = req.body.messages.length - 1; i >= 0; i--) {
    const m = req.body.messages[i];
    if (m === undefined || m.role !== 'user') continue;
    if (typeof m.content === 'string') return { text: m.content, rounds };
    if (m.content.some((b) => b.type === 'tool_result')) rounds += 1;
    else return { text: m.content.map((b) => b.text ?? '').join('\n'), rounds };
  }
  return { text: '', rounds };
}

const GAME = 'docs/design-book/game-design.md';

export const DEMO_BRIEFING = `## The question

Whether the room's name should stay on screen until the first Husk is hit, or go after 2 s as it does now. Task #166 waits for the answer. [[${GAME} → Combat → The room banner]]

## The terms

- **The room banner**: the room's name, shown over the play field when a room starts. It never covers a telegraph. [[${GAME} → The room banner]]
- **Husk**: the first enemy of every run, a slow shell that swings once; its telegraph lasts 30 ticks. [[${GAME} → Enemies → Husk]]

## How it works today

The banner goes after 2 s. That is built: the game data holds \`roomBannerTicks\` 120. [[packages/shared/data/tuning.json:2]]

## The options

- **Yes**: the banner waits for the first hit.
- **No**: nothing changes.

I would keep it short either way: a banner over a telegraph is the thing to avoid.

## What the documents do not say

The documents do not say whether the banner may overlap the Husk itself.`;

export const DEMO_RECORD = `### What David decided

- The room banner goes after 2 s, as now; it does not wait for the first hit.

### What David did

- Nothing.

### Still open

- Nothing.
`;

/** A model that reads before it speaks: the script the browser test and the screenshots use. */
export function demoScript(req: FakeRequest): FakeTurn {
  const { text, rounds } = lastAsk(req);
  if (text.includes('Write the record now')) return { text: DEMO_RECORD };
  if (text.includes('Write the briefing')) {
    if (rounds === 0) {
      return {
        tools: [
          { name: 'read_issue', input: { number: 166 } },
          { name: 'search', input: { query: 'room banner' } },
          { name: 'search', input: { query: 'Husk', in: 'docs/design-book/' } },
          { name: 'find_pictures', input: { words: 'husk' } },
        ],
      };
    }
    if (rounds === 1) {
      return {
        tools: [
          { name: 'read_section', input: { path: GAME, heading: 'The room banner' } },
          { name: 'read_section', input: { path: GAME, heading: 'Enemies → Husk' } },
          { name: 'read_file', input: { path: 'packages/shared/data/tuning.json' } },
          { name: 'look_at_picture', input: { path: DEMO_PICTURE_PATH } },
        ],
      };
    }
    if (rounds === 2) {
      return {
        tools: [
          {
            name: 'show_picture',
            input: {
              path: DEMO_PICTURE_PATH,
              caption: 'The Husk, concept sheet (not a shipped sprite).',
            },
          },
        ],
      };
    }
    return { text: DEMO_BRIEFING, usage: { input: 400, cacheRead: 9000, output: 600 } };
  }
  if (rounds === 0) {
    return {
      tools: [{ name: 'read_section', input: { path: 'docs/design/combat.md', heading: 'Rooms' } }],
    };
  }
  return {
    text: `Yes, the banner is in the game: a room starts with it. [[docs/design/combat.md → Rooms]]\n\nWhether it should wait for the first hit is only an open question in the book. [[${GAME} → Open questions]]`,
    usage: { input: 300, cacheRead: 12000, output: 150 },
  };
}
