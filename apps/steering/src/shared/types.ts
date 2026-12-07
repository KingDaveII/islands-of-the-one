/**
 * The steering app's JSON API under /api: what the server answers and what the client sends.
 * Used by both sides (type-only). Every text an agent or anyone else wrote reaches the client
 * already rendered and sanitized, in a field whose name ends in `Html`.
 */

export const AREAS = ['dev', 'art', 'design', 'lore', 'ops'] as const;
export type Area = (typeof AREAS)[number];

export const KINDS = ['auto', 'bug', 'feel', 'idea', 'decision', 'direction'] as const;
export type Kind = (typeof KINDS)[number];
export const HOW_BAD = ['auto', 'p1', 'p2', 'p3'] as const;
export type HowBad = (typeof HOW_BAD)[number];
export const SCOPES = ['auto', 'one-off', 'standing'] as const;
export type Scope = (typeof SCOPES)[number];

export const ROLES = ['dev', 'art', 'design', 'lore', 'ops', 'producer'] as const;
export type Role = (typeof ROLES)[number];

export const COLUMNS = ['needs-you', 'tonight', 'to-verify', 'ready', 'backlog', 'closed'] as const;
export type Column = (typeof COLUMNS)[number];

export interface ApiError {
  error: string;
  message: string;
}

export interface MetaResponse {
  repo: string;
  demo: boolean;
  /** The server has a login (hosted): the header shows "Log out". */
  login: boolean;
  trustedAuthor: string;
  repoUrl: string;
}

/** `<base>api/health`, the one API route that answers without a session; nothing else in it. */
export interface HealthResponse {
  ok: true;
  /** live: a GitHub token; demo: fixtures; unconfigured: no login set up, the app is not served. */
  mode: 'live' | 'demo' | 'unconfigured';
  /** The commit the image was built from (`dev` outside an image). */
  version: string;
}

export interface Build {
  sha: string;
  short: string;
  date: string;
  title: string;
}

export interface BuildsResponse {
  builds: Build[];
}

export interface RemarkView {
  number: number;
  title: string;
  url: string;
  createdAt: string;
  build: string;
  textHtml: string;
  areas: Area[];
  where: string | null;
  /** From the labels: `triage:new` → new, `triage:ack` → read. */
  read: boolean;
  planned: boolean;
  absorbed: boolean;
  open: boolean;
  /** The producer's acknowledgement comments (the points and what became of each), rendered. */
  acks: { createdAt: string; html: string }[];
}

export interface RemarksResponse {
  remarks: RemarkView[];
}

export interface NewRemark {
  text: string;
  build: string;
  areas?: Area[];
  where?: string;
  kind?: Kind;
  howBad?: HowBad;
  scope?: Scope;
}

export interface CreatedResponse {
  number: number;
  url: string;
}

export interface TicketView {
  number: number;
  title: string;
  url: string;
  createdAt: string;
  needs: 'answer' | 'action';
  askHtml: string;
  contextHtml: string;
  blocks: { number: number; title: string | null }[];
  answered: boolean;
  /** David's comments since the producer last wrote, rendered. */
  answers: { createdAt: string; html: string }[];
  /** The producer's newest comment on the ticket, if any (e.g. what is still missing). */
  producerHtml: string | null;
}

export interface TicketsResponse {
  tickets: TicketView[];
  unanswered: number;
}

export interface CardView {
  number: number;
  title: string;
  url: string;
  role: Role | null;
  size: string | null;
  column: Column;
  labels: string[];
  open: boolean;
  closedAt: string | null;
}

export interface BoardResponse {
  cards: CardView[];
}

export interface CommentView {
  author: string;
  /** `you`: David; `producer`: a comment with the producer's signature line. */
  by: 'you' | 'producer';
  createdAt: string;
  html: string;
}

export interface IssueDetail {
  number: number;
  title: string;
  url: string;
  bodyHtml: string;
  labels: string[];
  open: boolean;
  kind: 'remark' | 'ticket' | 'task';
  column: Column | null;
  comments: CommentView[];
  /** Comments by other accounts: never shown, only counted (they are not trusted input). */
  hiddenComments: number;
}

export interface NightSettings {
  night: string;
  weekday: string;
  source: string;
  preset: string;
  skip: boolean;
  max_tasks: number;
  wall_minutes: number;
  pixellab_night_cap: number;
  pixellab_floor: number;
  roles: string[];
  pins: number[];
  note?: string;
  error?: string;
}

export interface NightsResponse {
  settings: NightSettings | null;
  settingsError: string | null;
  report: { name: string; url: string; html: string } | null;
  pr: {
    number: number;
    title: string;
    url: string;
    draft: boolean;
    checks: 'success' | 'failure' | 'pending' | 'unknown';
  } | null;
}

export interface OkResponse {
  ok: true;
}
