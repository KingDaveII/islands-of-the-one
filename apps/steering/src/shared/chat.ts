/**
 * The chat beside a ticket (docs/tasks/steering-chat.md): what the server and the page exchange,
 * and the models a chat may run on.
 */

/**
 * The models a chat can use, with what a million tokens cost in USD (input, output, a cache
 * read; a cache write is 1.25 × input). Ids and prices as Anthropic's model table listed them
 * when this was written (README → The chat names the date). A model not listed here is refused
 * at start: its request shape and price are not known.
 */
export const CHAT_MODELS: Readonly<
  Record<string, { name: string; input: number; output: number; cacheRead: number }>
> = {
  'claude-sonnet-5-5': { name: 'Sonnet 5.5', input: 2, output: 10, cacheRead: 0.1 },
  'claude-opus-5-5': { name: 'Opus 5.5', input: 4, output: 20, cacheRead: 0.2 },
  'claude-fable-5-2': { name: 'Fable 5.2', input: 8, output: 40, cacheRead: 0.2 },
};

/** STEERING_CHAT_MODELS' default: the current Sonnet first, then the current Opus. */
export const DEFAULT_CHAT_MODELS: readonly string[] = ['claude-sonnet-5-5', 'claude-opus-5-5'];

export const CHAT_LIMITS = {
  /** David's messages in one chat. */
  messages: 60,
  /** Chats started in 24 hours. */
  chatsPerDay: 30,
  /** STEERING_CHAT_MONTHLY_TOKENS' default. */
  monthlyTokens: 20_000_000,
  /** Tool calls in one reply. */
  toolCalls: 24,
  /** A chat is kept this long after it was started. */
  keepMs: 24 * 3_600_000,
  /** One message of David's. */
  text: 8_000,
  /** The record he posts. */
  record: 10_000,
} as const;

export interface TokenUse {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** What a use costs on a model, in USD; null for a model with no price here. */
export function costOf(model: string, use: TokenUse): number | null {
  const price = CHAT_MODELS[model];
  if (price === undefined) return null;
  return (
    (use.input * price.input +
      use.cacheWrite * price.input * 1.25 +
      use.cacheRead * price.cacheRead +
      use.output * price.output) /
    1_000_000
  );
}

/** Where a statement comes from: a file, the section and the line. */
export interface SourceView {
  /** The commit the library was read at. */
  ref: string;
  path: string;
  /** The section's trail, top heading first; [] for a file without one (JSON). */
  heading: string[];
  line: number | null;
  /** `game-design.md → The Unwritten → Scratcher`. */
  label: string;
  /** The chat read this file in this chat; a source it never read is shown as unchecked. */
  read: boolean;
  /** A picture's path: the chip opens the picture, not a section. */
  picture: boolean;
}

export type ChatPart =
  | { kind: 'text'; html: string }
  | { kind: 'picture'; path: string; ref: string; caption: string; source: number };

export interface ChatMessageView {
  id: number;
  by: 'you' | 'chat';
  parts: ChatPart[];
  /** The chips in `parts` point into this list (`data-src="<index>"`). */
  sources: SourceView[];
  /** What the chat did to write it ("Searched for Husk", "Read game-design.md → Combat"). */
  steps: string[];
}

export interface ChatRefView {
  /** `main`, or `session` (the newest open session's branch). */
  key: 'main' | 'session';
  /** "main", or "session 2026-12-11-0207, not yet taken in". */
  label: string;
}

export interface ChatView {
  issue: number;
  kind: 'ticket' | 'task';
  title: string;
  model: string;
  reading: ChatRefView;
  /** What David can switch between. */
  refs: ChatRefView[];
  /** The commit being read. */
  sha: string;
  messages: ChatMessageView[];
  /** A reply is being written (by this page or another). */
  busy: boolean;
  /** USD so far, or null when the model has no price here. */
  cost: number | null;
  /** David's messages left in this chat. */
  left: number;
  /** A record was posted from this chat. */
  recorded: boolean;
  startedAt: string;
}

/** A part of a record that may not be posted to the public repo. */
export interface Problem {
  /** What it is, in words: "an IP address", "the staging domain", … */
  what: string;
  start: number;
  end: number;
}

export interface DraftResponse {
  text: string;
  problems: Problem[];
}

export interface SourceSheet {
  path: string;
  heading: string[];
  from: number;
  to: number;
  html: string;
  /** The section was cut for its length. */
  cut: boolean;
}

/** The events of a reply's stream (server-sent events; `event:` is the kind). */
export type ChatEvent =
  | { kind: 'status'; text: string }
  | { kind: 'delta'; text: string }
  | { kind: 'done'; chat: ChatView }
  | { kind: 'error'; message: string; chat: ChatView | null };

export const RECORD_HEADINGS = ['What David decided', 'What David did', 'Still open'] as const;
