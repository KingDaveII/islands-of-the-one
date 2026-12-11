/**
 * The chats beside tickets and tasks (docs/tasks/steering-chat.md): one per issue, held only in
 * this process's memory for at most 24 hours, never written to GitHub or to disk. A reply is a
 * loop against Claude's Messages API (the official SDK, streaming): the model asks for the
 * read-only tools of chat-tools.ts, this server runs them, until it answers. The key stays in
 * this module's client; it never goes into an error, a log line or anything sent to the page.
 */
import Anthropic from '@anthropic-ai/sdk';
import {
  CHAT_LIMITS,
  CHAT_MODELS,
  costOf,
  type ChatEvent,
  type ChatMessageView,
  type ChatPart,
  type ChatRefView,
  type ChatView,
  type SourceView,
  type TokenUse,
} from '../shared/chat.js';
import { hasSignature } from './bodies.js';
import { CHAT_SYSTEM_PROMPT, DRAFT_REQUEST } from './chat-prompt.js';
import { renderReply, stripSources } from './chat-render.js';
import { CHAT_TOOLS, runTool, type ToolContext } from './chat-tools.js';
import type { Comment, GitHub, Issue } from './github.js';
import { buildLibrary, pictureBytes, type Library } from './library.js';
import { renderComment } from './markdown.js';
import { TRUSTED_AUTHOR } from './rules.js';
import { pileOf, sessionIdOf } from './sessions.js';

type Message = Anthropic.Beta.BetaMessageParam;

export interface ChatOptions {
  /** STEERING_ANTHROPIC_KEY. */
  apiKey: string;
  /** The ids David may pick (STEERING_CHAT_MODELS), the first the default; all in CHAT_MODELS. */
  models: readonly string[];
  /** STEERING_CHAT_MONTHLY_TOKENS. */
  monthlyTokens?: number;
  /** https://api.anthropic.com unless a test points it at a fake. */
  baseUrl?: string;
}

/** A chat that cannot go on, with words for David (never a key, never the API's own text). */
export class ChatRefused extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409,
  ) {
    super(message);
    this.name = 'ChatRefused';
  }
}

/**
 * How hard the model works on a reply: `medium`, the documented starting point for multi-step
 * tool use on the current Sonnet and the current Opus's default. The careful reading is asked
 * for in the prompt; raise this if replies skip sections.
 */
const EFFORT = 'medium';
const MAX_TOKENS = 32_000;
/** One reply never loops longer than this, whatever the model asks for. */
const MAX_TURNS = 40;
/** Declined requests are retried on the model's server-side default fallback, where it has one. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** Libraries held at once: main's, a session's, and one being replaced. */
const HELD = 3;

interface Reading {
  key: 'main' | 'session';
  sha: string;
  label: string;
}

interface Chat {
  issue: number;
  kind: 'ticket' | 'task';
  title: string;
  model: string;
  refKey: 'main' | 'session';
  /** What the library was read at for the last reply. */
  reading: Reading | null;
  /** The conversation as the API has it: only ever appended to. */
  api: Message[];
  view: ChatMessageView[];
  read: Set<string>;
  looked: Set<string>;
  use: TokenUse;
  cost: number | null;
  said: number;
  busy: boolean;
  recorded: boolean;
  startedAt: number;
  /** The ticket as first given, for a briefing that failed and is asked for again. */
  opening: string;
}

export interface Subject {
  issue: Issue;
  kind: 'ticket' | 'task';
  comments: readonly Comment[];
}

export interface Chats {
  readonly models: readonly string[];
  /** The chat on an issue, or null (none, or it is older than 24 hours). */
  get(issue: number): ChatHandle | null;
  /** Starts the chat on an issue; refused when one is there or a limit is reached. */
  start(subject: Subject, model: string | null): Promise<ChatHandle>;
  /** A picture at a commit this server has read, or null. */
  picture(sha: string, path: string): Promise<{ type: string; bytes: Uint8Array } | null>;
  /** The library at a commit this server has read, or null. */
  library(sha: string): Promise<Library | null>;
  /** Tokens used this month, of the budget. */
  budget(): { used: number; of: number };
}

export interface ChatHandle {
  view(): Promise<ChatView>;
  /** The briefing (no text) or the answer to David's message. Events go to `emit`. */
  reply(text: string | null, emit: (e: ChatEvent) => void): Promise<void>;
  /** The record's draft, from the conversation so far. Nothing is added to the chat. */
  draft(): Promise<string>;
  set(change: { model?: string; ref?: 'main' | 'session' }): Promise<void>;
  recorded(): void;
  readonly kind: 'ticket' | 'task';
  readonly issue: number;
}

const ZERO: TokenUse = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function openingOf(subject: Subject): string {
  const { issue, kind, comments } = subject;
  const said = comments
    .filter((c) => c.author === TRUSTED_AUTHOR)
    .map(
      (c) =>
        `<comment by="${hasSignature(c.body) ? 'the producer' : 'David'}" date="${c.createdAt.slice(0, 10)}">\n${c.body.slice(0, 6_000)}\n</comment>`,
    );
  return [
    `<${kind} number="${String(issue.number)}" state="${issue.state}" labels="${issue.labels.join(', ')}">`,
    `<title>${issue.title}</title>`,
    issue.body.slice(0, 20_000),
    ...said,
    `</${kind}>`,
  ].join('\n');
}

export function createChats(deps: {
  github: GitHub;
  options: ChatOptions;
  now: () => Date;
  log?: (line: string) => void;
}): Chats {
  const { github: gh, options, now } = deps;
  const models = options.models.filter((m) => CHAT_MODELS[m] !== undefined);
  const monthly = options.monthlyTokens ?? CHAT_LIMITS.monthlyTokens;
  const client = new Anthropic({
    apiKey: options.apiKey,
    ...(options.baseUrl === undefined ? {} : { baseURL: options.baseUrl }),
    maxRetries: 2,
  });

  const chats = new Map<number, Chat>();
  /** When each chat of the last 24 hours was started. */
  let started: number[] = [];
  let month = { key: '', used: 0 };
  const libraries = new Map<string, Promise<Library>>();
  let newest: Library | null = null;
  const known = new Set<string>();

  const monthKey = (): string => now().toISOString().slice(0, 7);
  const budget = (): { used: number; of: number } => {
    if (month.key !== monthKey()) month = { key: monthKey(), used: 0 };
    return { used: month.used, of: monthly };
  };

  /** What a failed call may say: the status and a short kind, with the key scrubbed anyway. */
  function failure(err: unknown): ChatRefused {
    if (err instanceof ChatRefused) return err;
    let message = 'The chat failed; try again.';
    let status = 0;
    if (err instanceof Anthropic.APIError) {
      status = typeof err.status === 'number' ? err.status : 0;
      if (err instanceof Anthropic.AuthenticationError) {
        message = 'Claude’s API refused the key (STEERING_ANTHROPIC_KEY).';
      } else if (err instanceof Anthropic.PermissionDeniedError) {
        message = 'Claude’s API says this key may not do that (the model, or the workspace).';
      } else if (err instanceof Anthropic.RateLimitError) {
        message = 'Claude’s API is limiting this key right now; try again in a minute.';
      } else if (err instanceof Anthropic.APIConnectionError) {
        message = 'Claude’s API did not answer; try again.';
      } else if (status === 400 || status === 404) {
        message =
          'Claude’s API refused the request. If the key has no credit left, or the model is not available to it, that is why.';
      } else {
        message = `Claude’s API answered ${String(status)}; try again.`;
      }
    }
    deps.log?.(
      `chat: a call to Claude’s API failed (${status === 0 ? 'no answer' : String(status)})`,
    );
    return new ChatRefused('claude', message.replaceAll(options.apiKey, '[key]'), 502);
  }

  async function libraryAt(sha: string): Promise<Library> {
    const held = libraries.get(sha);
    if (held !== undefined) {
      // The most recently used last.
      libraries.delete(sha);
      libraries.set(sha, held);
      return held;
    }
    const building = buildLibrary(gh, sha, newest).then((lib) => {
      newest = lib;
      return lib;
    });
    libraries.set(sha, building);
    building.catch(() => {
      if (libraries.get(sha) === building) libraries.delete(sha);
    });
    while (libraries.size > HELD) {
      const oldest = libraries.keys().next().value;
      if (oldest === undefined) break;
      libraries.delete(oldest);
    }
    known.add(sha);
    return building;
  }

  /** What can be read now: main, and the newest open session's branch when one waits. */
  async function readings(): Promise<{ main: Reading; session: Reading | null }> {
    const [mainSha, open] = await Promise.all([gh.branchSha('main'), gh.listPulls('open')]);
    if (mainSha === null) throw new ChatRefused('no_main', 'GitHub shows no main branch.', 502);
    const top = pileOf(open).pop();
    const id = top === undefined ? null : sessionIdOf(top.head);
    return {
      main: { key: 'main', sha: mainSha, label: 'main' },
      session:
        top === undefined
          ? null
          : {
              key: 'session',
              sha: top.headSha,
              label: `${id === null ? `#${String(top.number)}` : `session ${id}`}, not yet taken in`,
            },
    };
  }

  async function readingFor(chat: Chat): Promise<{ reading: Reading; refs: ChatRefView[] }> {
    const all = await readings();
    const reading = chat.refKey === 'session' && all.session !== null ? all.session : all.main;
    return {
      reading,
      refs: [all.session, all.main]
        .filter((r): r is Reading => r !== null)
        .map((r) => ({ key: r.key, label: r.label })),
    };
  }

  const readingNote = (r: Reading): string =>
    r.key === 'main'
      ? `The library is read at main (commit ${r.sha.slice(0, 7)}): what David has taken in.`
      : `The library is read at ${r.label} (commit ${r.sha.slice(0, 7)}): a session's branch. It holds everything on main plus that session's work and the work of earlier sessions that still wait; what differs from main is proposed, not taken in.`;

  function account(chat: Chat, usage: Anthropic.Beta.BetaUsage): void {
    const use: TokenUse = {
      input: usage.input_tokens,
      output: usage.output_tokens,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
    };
    chat.use = {
      input: chat.use.input + use.input,
      output: chat.use.output + use.output,
      cacheRead: chat.use.cacheRead + use.cacheRead,
      cacheWrite: chat.use.cacheWrite + use.cacheWrite,
    };
    // A chat's model can change: each call is priced on the model it ran on.
    const cost = costOf(chat.model, use);
    chat.cost = cost === null || chat.cost === null ? null : chat.cost + cost;
    budget();
    month.used += use.input + use.output + use.cacheRead + use.cacheWrite;
  }

  interface Written {
    api: Message[];
    parts: ({ text: string } | { picture: string; caption: string })[];
    steps: string[];
  }

  /** One reply: the loop of model turns and tool calls. Commits nothing. */
  async function write(
    chat: Chat,
    lib: Library,
    history: readonly Message[],
    emit: (e: ChatEvent) => void,
  ): Promise<Written> {
    const api = [...history];
    const parts: Written['parts'] = [];
    const steps: string[] = [];
    const ctx: ToolContext = {
      lib,
      gh,
      read: chat.read,
      looked: chat.looked,
      show: (path, caption) => parts.push({ picture: path, caption }),
    };
    let calls = 0;
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      if (budget().used >= monthly) {
        throw new ChatRefused(
          'budget',
          'This month’s token budget for the chat is used up (STEERING_CHAT_MONTHLY_TOKENS).',
          429,
        );
      }
      const stream = client.beta.messages.stream({
        model: chat.model,
        max_tokens: MAX_TOKENS,
        // The same for every chat and placed first: cached with the tools.
        system: [{ type: 'text', text: CHAT_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        tools: CHAT_TOOLS,
        // The growing conversation: the last block of each request is a cache breakpoint.
        cache_control: { type: 'ephemeral' },
        thinking: { type: 'adaptive' },
        output_config: { effort: EFFORT },
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        messages: api,
      });
      stream.on('text', (delta) => {
        emit({ kind: 'delta', text: delta });
      });
      const message = await stream.finalMessage();
      account(chat, message.usage);
      if (message.stop_reason === 'refusal') {
        throw new ChatRefused('declined', 'The model declined to answer that.', 502);
      }
      const uses = message.content.filter(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use',
      );
      if (message.stop_reason === 'max_tokens' && uses.length > 0) {
        // A tool call cut off mid-input is never run.
        throw new ChatRefused('cut', 'The reply was cut off before it finished; ask again.', 502);
      }
      for (const block of message.content) {
        if (block.type === 'text' && block.text.trim() !== '') parts.push({ text: block.text });
      }
      // Everything the model sent goes back unchanged (thinking blocks included).
      api.push({ role: 'assistant', content: message.content });
      if (uses.length === 0 || message.stop_reason !== 'tool_use') {
        if (message.stop_reason === 'max_tokens') {
          parts.push({ text: '*(The reply was cut off here for its length.)*' });
        }
        return { api, parts, steps };
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const use of uses) {
        calls += 1;
        if (calls > CHAT_LIMITS.toolCalls) {
          results.push({
            type: 'tool_result',
            tool_use_id: use.id,
            content: `This reply has used its ${String(CHAT_LIMITS.toolCalls)} tool calls. Answer now with what you have read, and say what you could not check.`,
            is_error: true,
          });
          continue;
        }
        const outcome = await runTool(ctx, use.name, use.input);
        steps.push(outcome.step);
        emit({ kind: 'status', text: outcome.step });
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          content: outcome.content,
          ...(outcome.isError ? { is_error: true } : {}),
        });
      }
      // All of a turn's results in one message.
      api.push({ role: 'user', content: results });
    }
    throw new ChatRefused('loop', 'The reply took too many steps; ask again, more narrowly.', 502);
  }

  function viewOf(written: Written, lib: Library, chat: Chat, id: number): ChatMessageView {
    const sources: SourceView[] = [];
    const parts: ChatPart[] = [];
    for (const p of written.parts) {
      if ('text' in p) {
        parts.push({ kind: 'text', html: renderReply(p.text, lib, chat.read, sources) });
      } else {
        const index =
          sources.push({
            ref: lib.sha,
            path: p.picture,
            heading: [],
            line: null,
            label: p.picture.split('/').pop() ?? p.picture,
            read: true,
            picture: true,
          }) - 1;
        parts.push({
          kind: 'picture',
          path: p.picture,
          ref: lib.sha,
          caption: p.caption,
          source: index,
        });
      }
    }
    return { id, by: 'chat', parts, sources, steps: written.steps };
  }

  function handle(chat: Chat): ChatHandle {
    const view = async (): Promise<ChatView> => {
      const { reading, refs } = await readingFor(chat);
      return {
        issue: chat.issue,
        kind: chat.kind,
        title: chat.title,
        model: chat.model,
        reading: { key: reading.key, label: reading.label },
        refs,
        sha: reading.sha,
        messages: chat.view,
        busy: chat.busy,
        cost: chat.cost,
        left: Math.max(0, CHAT_LIMITS.messages - chat.said),
        recorded: chat.recorded,
        startedAt: new Date(chat.startedAt).toISOString(),
      };
    };

    /** The reading for this reply and its library; a note for the model when either changed. */
    async function open(): Promise<{ reading: Reading; lib: Library; note: string | null }> {
      const { reading } = await readingFor(chat);
      const lib = await libraryAt(reading.sha);
      const before = chat.reading;
      const note =
        before === null || before.sha === reading.sha
          ? null
          : `[The steering app, not David: ${readingNote(reading)} What you read before was at ${before.label}; read again what you rely on.]`;
      return { reading, lib, note };
    }

    return {
      issue: chat.issue,
      kind: chat.kind,
      view,
      recorded: () => {
        chat.recorded = true;
      },
      async set(change) {
        if (chat.busy) throw new ChatRefused('busy', 'The chat is still writing.');
        if (change.model !== undefined) {
          if (!models.includes(change.model)) {
            throw new ChatRefused('bad_model', 'That model is not one the chat may use.', 400);
          }
          chat.model = change.model;
        }
        if (change.ref !== undefined) chat.refKey = change.ref;
        return Promise.resolve();
      },
      async reply(text, emit) {
        if (chat.busy) throw new ChatRefused('busy', 'The chat is still writing.');
        const briefing = chat.api.length === 0;
        if (briefing === (text !== null)) {
          throw new ChatRefused(
            'order',
            briefing ? 'The chat starts with its briefing.' : 'Say something first.',
          );
        }
        if (text !== null && chat.said >= CHAT_LIMITS.messages) {
          throw new ChatRefused(
            'limit',
            `This chat has had its ${String(CHAT_LIMITS.messages)} messages. Close and record it; a new one can start tomorrow.`,
            429,
          );
        }
        chat.busy = true;
        try {
          emit({ kind: 'status', text: 'Opening the library' });
          const { reading, lib, note } = await open();
          const asked =
            text === null
              ? `${readingNote(reading)}\n\n${chat.opening}\n\nWrite the briefing.`
              : note === null
                ? text
                : `${note}\n\n${text}`;
          const written = await write(
            chat,
            lib,
            [...chat.api, { role: 'user', content: asked }],
            emit,
          );
          // Only a finished reply joins the conversation.
          chat.api = written.api;
          chat.reading = reading;
          if (text !== null) {
            chat.said += 1;
            chat.view.push({
              id: chat.view.length + 1,
              by: 'you',
              parts: [{ kind: 'text', html: renderComment(text, { issueLinks: false }) }],
              sources: [],
              steps: [],
            });
          }
          chat.view.push(viewOf(written, lib, chat, chat.view.length + 1));
        } catch (err) {
          throw failure(err);
        } finally {
          chat.busy = false;
        }
      },
      async draft() {
        if (chat.busy) throw new ChatRefused('busy', 'The chat is still writing.');
        if (chat.api.length === 0) {
          throw new ChatRefused('empty', 'There is nothing to record yet.');
        }
        chat.busy = true;
        try {
          const { lib } = await open();
          const written = await write(
            chat,
            lib,
            [...chat.api, { role: 'user', content: DRAFT_REQUEST }],
            () => undefined,
          );
          const text = written.parts.map((p) => ('text' in p ? p.text : '')).join('\n\n');
          // From the first heading on: a preface, if the model wrote one, is not the record.
          const from = text.search(/^#{2,4}\s/m);
          return stripSources(from === -1 ? text : text.slice(from));
        } catch (err) {
          throw failure(err);
        } finally {
          chat.busy = false;
        }
      },
    };
  }

  function live(issue: number): Chat | null {
    const chat = chats.get(issue);
    if (chat === undefined) return null;
    if (now().getTime() - chat.startedAt >= CHAT_LIMITS.keepMs && !chat.busy) {
      chats.delete(issue);
      return null;
    }
    return chat;
  }

  return {
    models,
    budget,
    get(issue) {
      const chat = live(issue);
      return chat === null ? null : handle(chat);
    },
    start(subject, model) {
      const n = subject.issue.number;
      if (live(n) !== null) {
        return Promise.reject(
          new ChatRefused('exists', `There is a chat on #${String(n)} already.`),
        );
      }
      const picked = model ?? models[0];
      if (picked === undefined || !models.includes(picked)) {
        return Promise.reject(
          new ChatRefused('bad_model', 'That model is not one the chat may use.', 400),
        );
      }
      const t = now().getTime();
      for (const [key, chat] of chats) {
        if (t - chat.startedAt >= CHAT_LIMITS.keepMs && !chat.busy) chats.delete(key);
      }
      started = started.filter((s) => t - s < 24 * 3_600_000);
      if (started.length >= CHAT_LIMITS.chatsPerDay) {
        return Promise.reject(
          new ChatRefused(
            'limit',
            `${String(CHAT_LIMITS.chatsPerDay)} chats were started in the last 24 hours; that is the limit.`,
            429,
          ),
        );
      }
      if (budget().used >= monthly) {
        return Promise.reject(
          new ChatRefused(
            'budget',
            'This month’s token budget for the chat is used up (STEERING_CHAT_MONTHLY_TOKENS).',
            429,
          ),
        );
      }
      started.push(t);
      const chat: Chat = {
        issue: n,
        kind: subject.kind,
        title: subject.issue.title,
        model: picked,
        refKey: 'session',
        reading: null,
        api: [],
        view: [],
        read: new Set(),
        looked: new Set(),
        use: { ...ZERO },
        cost: 0,
        said: 0,
        busy: false,
        recorded: false,
        startedAt: t,
        opening: openingOf(subject),
      };
      chats.set(n, chat);
      return Promise.resolve(handle(chat));
    },
    async library(sha) {
      return known.has(sha) ? libraryAt(sha) : null;
    },
    async picture(sha, path) {
      if (!known.has(sha)) return null;
      return pictureBytes(gh, await libraryAt(sha), path);
    },
  };
}
