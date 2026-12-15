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
  /** The chat beside a ticket: the models it may run on, the default first. Null: no key, no chat. */
  chat: { models: { id: string; name: string }[] } | null;
}

/** `<base>api/health`, the one API route that answers without a session; nothing else in it. */
export interface HealthResponse {
  ok: true;
  /** live: a GitHub token; demo: fixtures; unconfigured: no login set up, the app is not served. */
  mode: 'live' | 'demo' | 'unconfigured';
  /** The commit the image was built from (`dev` outside an image). */
  version: string;
  /** Whether this server starts the sessions on the calendar. */
  scheduler: 'on' | 'off';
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
  /** May be empty when `notes` is not. */
  text: string;
  /** Notes from the Book tab's basket (src/shared/book.ts `BookNote`), sent with the word. */
  notes?: unknown[];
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
  /** His newest answer is a chat's record whose "Still open" is not "Nothing.". */
  inPart: boolean;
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
  /** The model its `model:<name>` label asks for (a task only), or null. */
  model: string | null;
  /** The names the card's Model select offers: those with a label that the config allows. */
  modelChoices: string[];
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
  /** A task that waits on David (`blocked:human`): the open ticket that lists it, if one does. */
  ticket: { number: number; askHtml: string } | null;
}

/** The role agents a session may run (scripts/steer-resolve.mjs `ROLES`, the same order). */
export const AGENTS = [
  'lead-dev',
  'game-designer',
  'lore-writer',
  'art-director',
  'ops',
  'reviewer',
] as const;
export type Agent = (typeof AGENTS)[number];

/** Who a model can be chosen for (scripts/steer-resolve.mjs `MODEL_KEYS`, the same order). */
export const MODEL_KEYS = ['producer', ...AGENTS] as const;
export type ModelKey = (typeof MODEL_KEYS)[number];
/** No choice: what the agent's own file says (the producer: the default scheduled task). */
export const DEFAULT_MODEL = 'default';
/** The models a task's issue can ask for with a label, `model:<name>` (steering/README.md). */
export const LABEL_MODELS = ['opus', 'sonnet', 'fable'] as const;
/** A model for some of the producer and the roles. */
export type Models = Partial<Record<ModelKey, string>>;

/** The weights the calendar adds: the presets of these names. */
export const WEIGHTS = ['light', 'normal', 'heavy'] as const;
export type Weight = (typeof WEIGHTS)[number];

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];

/** Numbers and roles a session has of its own, where they differ from its preset's. */
export interface Own {
  max_tasks?: number;
  wall_minutes?: number;
  pixellab_cap?: number;
  roles?: Agent[];
}

/**
 * What an edit changes on a session: its time, its weight, its own numbers (`{}` clears them),
 * its own models (the whole map: `{}` clears them, `default` for a role makes no choice).
 */
export interface SessionPatch {
  at?: string;
  preset?: string;
  own?: Own;
  models?: Models;
}

/**
 * One session, as scripts/steer-resolve.mjs `occurrences` gives it: `id` is its scheduled start
 * in the config's time zone (`2026-12-10-1400`), `start` and `end` are instants, `date`, `at` and
 * `day` are local.
 */
export interface Session {
  id: string;
  start: string;
  end: string;
  date: string;
  at: string;
  day: Day;
  preset: string;
  repeats: boolean;
  /** The repeating entry it is an occurrence of. */
  repeating?: string;
  /** That one occurrence has a `changed` entry. */
  changed?: boolean;
  /** A `changed` entry skips it (listed only where asked for). */
  skip?: boolean;
  max_tasks: number;
  wall_minutes: number;
  pixellab_cap: number;
  pixellab_floor: number;
  roles: string[];
  pins: number[];
  /** The model for the producer and every role (`default`: its own file's). */
  models: Record<ModelKey, string>;
  /** Only what the session's own entry chooses. */
  models_own: Models;
  models_allowed: string[];
  branch: string;
  report: string;
}

/**
 * One change to steering/config.json, as the Calendar tab and the Board make it. Every change
 * goes through a pull request the app merges once the checks pass (src/server/steer.ts).
 * A one-off session is named by its `date` and `at`, an occurrence of a repeating one by the
 * entry's id (`repeating`) and its `date`.
 */
export type SteerEdit =
  | { kind: 'pause-role'; role: Agent }
  | { kind: 'resume-role'; role: Agent }
  | { kind: 'pin'; issue: number }
  | { kind: 'unpin'; issue: number }
  | { kind: 'floor'; value: number }
  /** The standing model of the producer or a role (`default`: as its file says). */
  | { kind: 'role-model'; role: ModelKey; model: string }
  /** A new one-off session (its time on the 15-minute grid). */
  | { kind: 'add-once'; date: string; at: string; preset: string }
  | { kind: 'remove-once'; date: string; at: string }
  /** A one-off session's weight, numbers or slot (`toDate` moves it to another day). */
  | { kind: 'change-once'; date: string; at: string; to: SessionPatch; toDate?: string }
  /** A one-off session, from now on every week on its day. */
  | { kind: 'repeat-once'; date: string; at: string }
  /** "Only this one": one occurrence of a repeating session. */
  | { kind: 'change-one'; repeating: string; date: string; to: SessionPatch }
  | { kind: 'skip-one'; repeating: string; date: string }
  /** That occurrence as every week again (not skipped, not changed). */
  | { kind: 'restore-one'; repeating: string; date: string }
  /** "Every <day>": the repeating entry; `date` is the occurrence it was changed from. */
  | { kind: 'change-repeating'; id: string; to: SessionPatch; date?: string }
  | { kind: 'stop-repeating'; id: string };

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

/** One preset's numbers, before `roles_disabled` and any hard ceiling. */
export interface PresetView {
  max_tasks: number;
  wall_minutes: number;
  pixellab_cap: number;
  roles: string[];
}

/** steering/config.json on main, the parts the Calendar tab sets or needs. */
export interface SteerConfigView {
  timezone: string;
  presets: Record<string, PresetView>;
  rolesDisabled: string[];
  pins: number[];
  floor: number;
  billingAnchorDay: number | null;
  /** Open session PRs at which the next session is skipped. */
  maxUnreviewed: number;
  /** The model names that can be chosen, and the standing choice per role (non-default only). */
  models: { allowed: string[]; roles: Models };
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
}

/** A change that landed lately (merged within the last hour). */
export interface AppliedView {
  number: number;
  url: string;
  title: string;
  mergedAt: string;
}

export interface PixelLabView {
  floor: number;
  /** The plan renews on this day of the month (`pixellab.billing_anchor_day`). */
  anchorDay: number | null;
  /** The next renewal, YYYY-MM-DD, and the days until it (dates in the config's time zone). */
  renewsOn: string | null;
  daysLeft: number | null;
  /** From PixelLab, cached five minutes; null without the token or when the call failed. */
  balance: { generations: number; total: number; usd: number | null } | null;
}

// --- the calendar ----------------------------------------------------------------------------

/**
 * What came of a session that has started:
 * - running: its branch is claimed and its work is not finished;
 * - waiting: its PR is open and waits for David (`draft`: it stopped before it finished);
 * - taken-in / turned-away: its PR was merged / closed;
 * - nothing: it ran and found nothing to pick;
 * - stopped: it was started and left no PR;
 * - missed: more than 10 minutes past its start and never started;
 * - skipped: the app did not start it, and why.
 */
export type Outcome =
  | { kind: 'running' }
  | { kind: 'waiting'; pr: number; draft: boolean }
  | { kind: 'taken-in'; pr: number }
  | { kind: 'turned-away'; pr: number }
  | { kind: 'nothing'; pr: number }
  | { kind: 'stopped' }
  | { kind: 'missed' }
  | { kind: 'skipped'; why: string };

/** One block on the calendar. */
export interface BlockView {
  /** Unique in the week: the session's id, or `nightly-<pr>` for a run from before the calendar. */
  key: string;
  /** The day column (a local date) and where it sits in it: minutes from midnight, and its length. */
  date: string;
  minute: number;
  minutes: number;
  /** `HH:MM`, and the weight (the preset's name; `null` when it is not known any more). */
  at: string;
  preset: string | null;
  /** upcoming: can still be changed; running; past. */
  state: 'upcoming' | 'running' | 'past';
  /** As steering/config.json has it once the pending change lands; null for history alone. */
  session: Session | null;
  /**
   * Not on main yet: `added` or `changed` by the pending change, or `removed` by it (still on
   * main until the change lands). Drawn hatched.
   */
  pending: 'added' | 'changed' | 'removed' | null;
  /** Skipped by a `changed` entry: drawn as an empty slot that can be brought back. */
  skipped: boolean;
  outcome: Outcome | null;
  /**
   * The session asks for a producer model no scheduled task is configured for: the app will not
   * start it (never on another model).
   */
  noTask: boolean;
  /** The session's id where it has one (its report is `docs/reports/<id>.md`), for the Work tab. */
  work: string | null;
  title: string;
}

export interface DayView {
  date: string;
  day: Day;
  /** Day of the month. */
  number: number;
  today: boolean;
  /** PixelLab renews on this day. */
  renews: boolean;
  /** The weekly usage reset falls on this day, at this minute. */
  resetAt: number | null;
  /** Now, as a minute of this day (today only). */
  nowAt: number | null;
  blocks: BlockView[];
}

export interface CalendarResponse {
  /** The server's clock: the page never uses its own for what is past. */
  now: string;
  /** steering/config.json on main does not validate: no session runs, and why. */
  error: string | null;
  /** The week shown: its Monday, the Mondays before and after, and whether it holds today. */
  week: string;
  earlier: string;
  later: string;
  current: boolean;
  days: DayView[];
  /** Still to come in the week shown. */
  ahead: { sessions: number; minutes: number; pixellab: number };
  config: SteerConfigView | null;
  pending: PendingView | null;
  applied: AppliedView | null;
  pixellab: PixelLabView;
  /**
   * Whether this server starts the sessions, and why not; `models`: the producer models it has
   * a scheduled task for (`default` is the usual one).
   */
  scheduler: { on: boolean; why: string | null; models: string[] };
}

/** The next session, for the header. */
export interface NextResponse {
  next: Pick<Session, 'id' | 'start' | 'day' | 'at' | 'preset'> | null;
  error: string | null;
}

// --- the work --------------------------------------------------------------------------------

export interface ReportView {
  name: string;
  url: string;
  /** Rendered; null for the older ones, which are only linked. */
  html: string | null;
  /**
   * The models the session ran on where any differed from the agents' files, from the report's
   * "Models:" line; empty when it has none; null when the report was not read.
   */
  models: RanOn[] | null;
}

/** One entry of a report's "Models:" line: who ran on what (`issue`: for that one task). */
export interface RanOn {
  who: string;
  model: string;
  issue: number | null;
}

/** An open session PR: one of the pile that waits for David. */
export interface SessionPrView {
  number: number;
  /** The session's id, or null for a run from before the calendar (`claude/nightly-…`). */
  session: string | null;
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
  /** The open session PRs it builds on (taking it in takes them in too), oldest first. */
  buildsOn: { number: number; title: string }[];
  /** The open session PRs built on it (turning it away turns them away too), oldest first. */
  builtOn: { number: number; title: string }[];
  /** What it adds on top of what it builds on: files, counted by top-level folder. */
  folders: { folder: string; files: number }[];
  files: number;
  report: ReportView | null;
}

/** A session PR merged lately: "Taken in. Staging is building it." for the first 30 minutes. */
export interface TakenView {
  number: number;
  title: string;
  url: string;
  mergedAt: string;
  building: boolean;
}

export interface WorkResponse {
  /** The pile: every open session PR, oldest first. */
  prs: SessionPrView[];
  taken: TakenView[];
  /** The reports on main, newest first; the newest few rendered. */
  reports: ReportView[];
}

export interface PreviewRequest {
  edits: SteerEdit[];
}

/** What a Set would do: main → main with the pending change and these edits. */
export interface PreviewResponse {
  edits: SteerEdit[];
  rows: ChangeRow[];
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

/** Run now: the one-off session it added, and what became of the change. */
export interface RunNowResponse extends SetResponse {
  date: string;
  at: string;
  start: string;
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
