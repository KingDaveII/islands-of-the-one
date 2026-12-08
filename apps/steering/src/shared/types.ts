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

export interface BoardResponse extends BoardPins {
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

/** The role agents a night may run (scripts/steer-resolve.mjs `ROLES`, the same order). */
export const AGENTS = [
  'lead-dev',
  'game-designer',
  'lore-writer',
  'art-director',
  'ops',
  'reviewer',
] as const;
export type Agent = (typeof AGENTS)[number];

/**
 * One change to steering/config.json, as the Nights tab and the Board make it. Every change
 * goes through a pull request the app merges once the checks pass (src/server/steer.ts).
 */
export type SteerEdit =
  | { kind: 'pause-role'; role: Agent }
  | { kind: 'resume-role'; role: Agent }
  | { kind: 'pin'; issue: number }
  | { kind: 'unpin'; issue: number }
  | { kind: 'floor'; value: number };

/** A line of "what would change": a field, its value on main and with the change. */
export interface ChangeRow {
  field: string;
  old: string;
  new: string;
}

export type ChecksState = 'success' | 'failure' | 'pending' | 'unknown';

export interface CheckView {
  name: string;
  state: 'success' | 'failure' | 'pending' | 'skipped';
  url: string;
}

/** steering/config.json on main, the parts the Nights tab sets. */
export interface SteerConfigView {
  rolesDisabled: string[];
  pins: number[];
  floor: number;
  billingAnchorDay: number | null;
  /** Tonight's roles before `roles_disabled` is taken out (the preset's or the override's). */
  tonightRoles: string[];
}

/**
 * The one change waiting to land: an open PR from a `steer/config-…` branch.
 * - waiting: auto-merge is on, the checks run;
 * - failed: a check failed (Withdraw, or fix it on GitHub);
 * - manual: auto-merge is off (the repository does not allow it): merge it by hand;
 * - conflict: steering/config.json changed on main since; Rebuild makes it again from main.
 */
export interface PendingView {
  number: number;
  url: string;
  title: string;
  /** The edits it carries; null when its description cannot be read (Withdraw still works). */
  edits: SteerEdit[] | null;
  rows: ChangeRow[];
  state: 'waiting' | 'failed' | 'manual' | 'conflict';
  checks: ChecksState;
  checkRuns: CheckView[] | null;
  /** What tonight resolves to once it lands. */
  settings: NightSettings | null;
  /** After 01:30 Berlin time: it may not land before tonight's run reads main. */
  late: boolean;
}

/** A change that landed lately (merged within the last hour). */
export interface AppliedView {
  number: number;
  url: string;
  title: string;
  mergedAt: string;
}

export interface NightlyPrView {
  number: number;
  title: string;
  url: string;
  diffUrl: string;
  headSha: string;
  draft: boolean;
  checks: ChecksState;
  checkRuns: CheckView[] | null;
  /** Take it in is allowed (GitHub says mergeable, the required checks passed). */
  mergeable: boolean;
  /** Why Take it in is disabled, or null. */
  blocked: string | null;
  /** The changed files, counted by top-level folder (a file at the root counts as itself). */
  folders: { folder: string; files: number }[];
  files: number;
  report: { name: string; url: string; html: string } | null;
}

/** A nightly PR merged lately: "Taken in. Staging is building it." for the first 30 minutes. */
export interface TakenView {
  number: number;
  title: string;
  url: string;
  mergedAt: string;
  building: boolean;
}

export interface PixelLabView {
  floor: number;
  /** The plan renews on this day of the month (`pixellab.billing_anchor_day`). */
  anchorDay: number | null;
  /** The next renewal, YYYY-MM-DD, and the days until it (Berlin dates). */
  renewsOn: string | null;
  daysLeft: number | null;
  /** From PixelLab, cached five minutes; null without the token or when the call failed. */
  balance: { generations: number; total: number; usd: number | null } | null;
}

export interface FireView {
  /** Run once more is set up (the two variables): the key is drawn. */
  available: boolean;
  /** The last start, if one was made in the last 30 minutes, and when the next may be. */
  lastAt: string | null;
  nextAt: string | null;
}

export interface NightsResponse {
  settings: NightSettings | null;
  settingsError: string | null;
  report: { name: string; url: string; html: string } | null;
  /** Every open nightly PR (`claude/nightly-…`), newest first. */
  prs: NightlyPrView[];
  taken: TakenView[];
  config: SteerConfigView | null;
  pending: PendingView | null;
  applied: AppliedView | null;
  pixellab: PixelLabView;
  fire: FireView;
}

export interface PreviewRequest {
  edits: SteerEdit[];
}

/** What a Set would do: main → main with the pending change and these edits. */
export interface PreviewResponse {
  edits: SteerEdit[];
  rows: ChangeRow[];
  settings: NightSettings | null;
  /** The resolver refuses the result (it is never written). */
  error: string | null;
}

export interface SetResponse {
  /** opened a PR; updated the pending one; withdrew it (nothing left to change); unchanged. */
  outcome: 'opened' | 'updated' | 'withdrawn' | 'unchanged';
  /** On, merged at once (nothing to wait for), or refused (`not_allowed`: the repo setting). */
  autoMerge: 'enabled' | 'merged' | 'not_allowed' | 'failed' | null;
  pending: { number: number; url: string } | null;
}

export interface BoardPins {
  /** Pinned on main, in order. */
  pins: number[];
  /** Pinned once the pending change lands; null when nothing is pending. */
  pendingPins: number[] | null;
}

export interface OkResponse {
  ok: true;
}
