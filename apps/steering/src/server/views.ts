/**
 * What each tab shows, read from GitHub on request (through the cache): only issues opened by
 * the trusted account, every text rendered by markdown.ts.
 */
import { allowedModels, sessionById } from '../../../../scripts/steer-resolve.mjs';
import { chosen } from '../shared/models.js';
import { LABEL_MODELS } from '../shared/types.js';
import type {
  AppliedView,
  BlockView,
  BoardPins,
  Build,
  CalendarResponse,
  CardView,
  CommentView,
  DayView,
  IssueDetail,
  NextResponse,
  Outcome,
  PendingView,
  PresetView,
  RanOn,
  RemarkView,
  ReportView,
  Session,
  SessionPrView,
  SteerConfigView,
  TakenView,
  TicketView,
  WorkResponse,
} from '../shared/types.js';
import { parseRemark, parseSections, parseTicket } from './bodies.js';
import { combineRuns, type Comment, type GitHub, type Issue, type Pull } from './github.js';
import { pendingOf } from './pending.js';
import type { PixelLab } from './pixellab.js';
import type { Decision } from './scheduler.js';
import {
  blockedReason,
  BUILDING_MS,
  builtOn,
  folderCounts,
  MISSED_MS,
  NIGHTLY_PREFIX,
  isSessionPull,
  outcomeOf,
  pileOf,
  REPORT_RE,
  reportOf,
  SESSION_PREFIX,
  sessionIdOf,
  stackOf,
  TAKEN_MS,
} from './sessions.js';
import {
  addDays,
  applyEdits,
  BRANCH_PREFIX,
  changesFrom,
  CONFIG_PATH,
  ConfigInvalid,
  dayOf,
  instant,
  KEEP_DAYS,
  local,
  parseChangeBody,
  parseConfig,
  renewal,
  renewsOn,
  sessionsBetween,
  validate,
  zoneOf,
} from './steer.js';
import { renderComment, renderFile } from './markdown.js';
import { leavesOpen } from './record.js';
import {
  boardColumn,
  isProducerComment,
  isTrusted,
  kindOf,
  LABEL,
  modelOf,
  roleOf,
  sizeOf,
  ticketAnswers,
  TRUSTED_AUTHOR,
} from './rules.js';

export const MAIN = 'main';
const CLOSED_DAYS = 14;
const REMARKS_SHOWN = 30;

/** Runs `fn` over `items`, at most `limit` at a time, keeping the order. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (t: T, i: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function builds(gh: GitHub): Promise<Build[]> {
  const commits = await gh.listCommits(MAIN, 30);
  return commits.map((c) => ({
    sha: c.sha,
    short: c.sha.slice(0, 7),
    date: c.date,
    title: c.message.split('\n')[0] ?? '',
  }));
}

async function trustedIssues(
  gh: GitHub,
  query: Parameters<GitHub['listIssues']>[0],
): Promise<Issue[]> {
  const list = await gh.listIssues({ ...query, creator: TRUSTED_AUTHOR });
  return list.filter((i) => isTrusted(i));
}

export async function remarks(gh: GitHub): Promise<RemarkView[]> {
  const list = await trustedIssues(gh, {
    state: 'all',
    labels: [LABEL.remark],
    sort: 'created',
    direction: 'desc',
    limit: REMARKS_SHOWN,
  });
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return mapLimit(list, 6, async (issue) => {
    const r = parseRemark(issue.body);
    const read = issue.labels.includes(LABEL.triageAck);
    let acks: RemarkView['acks'] = [];
    if (read && issue.comments > 0) {
      const comments = await gh.listComments(issue.number);
      acks = comments
        .filter((c) => isProducerComment(c))
        .map((c) => ({ createdAt: c.createdAt, html: renderComment(c.body) }));
    }
    return {
      number: issue.number,
      title: issue.title,
      url: issue.url,
      createdAt: issue.createdAt,
      build: r.build,
      textHtml: renderComment(parseSections(issue.body).get('Remark') || issue.body),
      areas: r.areas,
      where: r.where,
      read,
      planned: issue.labels.includes(LABEL.planned),
      absorbed: issue.labels.includes(LABEL.absorbed),
      open: issue.state === 'open',
      acks,
    };
  });
}

export async function tickets(gh: GitHub): Promise<{ tickets: TicketView[]; unanswered: number }> {
  const list = await trustedIssues(gh, { state: 'open', labels: [LABEL.ticket] });
  // Titles for the blocked issues: the open ones and the recently closed, in one or two lists.
  const titles = new Map<number, string>();
  const wanted = new Set(list.flatMap((i) => parseTicket(i.body).blocks));
  if (wanted.size > 0) {
    for (const i of await trustedIssues(gh, { state: 'open' })) titles.set(i.number, i.title);
  }
  const views = await mapLimit(list, 6, async (issue): Promise<TicketView> => {
    const t = parseTicket(issue.body);
    const comments = issue.comments > 0 ? await gh.listComments(issue.number) : [];
    const state = ticketAnswers(comments);
    return {
      number: issue.number,
      title: issue.title,
      url: issue.url,
      createdAt: issue.createdAt,
      needs: t.needs,
      askHtml: renderComment(t.ask === '' ? issue.title : t.ask),
      contextHtml: renderComment(t.context),
      blocks: t.blocks.map((n) => ({ number: n, title: titles.get(n) ?? null })),
      answered: state.answered,
      answers: state.answers.map((c) => ({ createdAt: c.createdAt, html: renderComment(c.body) })),
      producerHtml: state.producer === null ? null : renderComment(state.producer.body),
      inPart: leavesOpen(state.answers[state.answers.length - 1]?.body ?? ''),
    };
  });
  // Unanswered first, oldest first within each group.
  views.sort(
    (a, b) => Number(a.answered) - Number(b.answered) || a.createdAt.localeCompare(b.createdAt),
  );
  return { tickets: views, unanswered: views.filter((t) => !t.answered).length };
}

function card(issue: Issue): CardView {
  return {
    number: issue.number,
    title: issue.title,
    url: issue.url,
    role: roleOf(issue.labels),
    size: sizeOf(issue.labels),
    column: boardColumn(issue.labels, issue.state),
    labels: issue.labels,
    open: issue.state === 'open',
    closedAt: issue.closedAt,
  };
}

export async function board(gh: GitHub, now: Date): Promise<CardView[]> {
  const since = new Date(now.getTime() - CLOSED_DAYS * 86_400_000).toISOString();
  const [open, closed] = await Promise.all([
    trustedIssues(gh, { state: 'open' }),
    trustedIssues(gh, { state: 'closed', since }),
  ]);
  const recent = closed.filter((i) => i.closedAt !== null && i.closedAt >= since);
  return [...open, ...recent]
    .filter((i) => kindOf(i) === 'task')
    .map(card)
    .sort((a, b) => a.number - b.number);
}

function commentView(c: Comment): CommentView {
  return {
    author: c.author,
    by: isProducerComment(c) ? 'producer' : 'you',
    createdAt: c.createdAt,
    html: renderComment(c.body),
  };
}

/** The models a card's select offers: those with a label that main's config allows. */
export async function modelChoices(gh: GitHub): Promise<string[]> {
  const allowed = allowedModels(configOf(await gh.getFile(CONFIG_PATH, MAIN))) as string[];
  return LABEL_MODELS.filter((m) => allowed.includes(m));
}

/** One trusted issue with its body and its trusted comments, or null if it is not listed. */
export async function issueDetail(gh: GitHub, number: number): Promise<IssueDetail | null> {
  const issue = await gh.getIssue(number);
  if (!isTrusted(issue)) return null;
  const choices = await modelChoices(gh);
  const comments = issue.comments > 0 ? await gh.listComments(number) : [];
  const trusted = comments.filter((c) => c.author === TRUSTED_AUTHOR);
  const kind = kindOf(issue);
  const column = kind === 'task' ? boardColumn(issue.labels, issue.state) : null;
  // A task that waits on David: the open ticket that lists it under Blocks, if one does.
  let ticket: IssueDetail['ticket'] = null;
  if (column === 'needs-you') {
    for (const t of await trustedIssues(gh, { state: 'open', labels: [LABEL.ticket] })) {
      const parsed = parseTicket(t.body);
      if (!parsed.blocks.includes(number)) continue;
      ticket = {
        number: t.number,
        askHtml: renderComment(parsed.ask === '' ? t.title : parsed.ask),
      };
      break;
    }
  }
  return {
    ticket,
    model: kind === 'task' ? modelOf(issue.labels) : null,
    modelChoices: kind === 'task' ? choices : [],
    number,
    title: issue.title,
    url: issue.url,
    bodyHtml: renderComment(issue.body),
    labels: issue.labels,
    open: issue.state === 'open',
    kind,
    column,
    comments: trusted.map(commentView),
    hiddenComments: comments.length - trusted.length,
  };
}

/** What the Calendar and Work tabs need besides GitHub. */
export interface SessionsContext {
  pixellab: PixelLab | null;
  /** Whether this server starts the sessions, and why not. */
  scheduler: { on: boolean; why: string | null; models: string[] };
  /** What the scheduler decided since this process started (a skipped or missed session). */
  decisions: () => ReadonlyMap<string, Decision>;
  /** The merged or closed branches already deleted (or tried) by this process. */
  tidied: Set<number>;
}

/** A merged change is shown as applied for this long. */
const APPLIED_MS = 60 * 60_000;
/** A closed session PR's branch is deleted once it has been closed this long. */
const TIDY_AFTER_MS = 60 * 60_000;
const DAY_MS = 86_400_000;
const REPORTS_RENDERED = 3;
const REPORTS_LISTED = 30;

type Config = Record<string, unknown>;

function configOf(text: string | null): Config | null {
  if (text === null) return null;
  try {
    return parseConfig(text);
  } catch (err) {
    if (err instanceof ConfigInvalid) return null;
    throw err;
  }
}

const isObject = (v: unknown): v is Config =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const numbers = (v: unknown): number[] =>
  Array.isArray(v) ? (v as unknown[]).filter((n): n is number => typeof n === 'number') : [];
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? (v as unknown[]).filter((n): n is string => typeof n === 'string') : [];
const numberOr = <T>(v: unknown, or: T): number | T => (typeof v === 'number' ? v : or);
const minuteOf = (at: string): number => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));

function configView(main: Config): SteerConfigView {
  const presets: Record<string, PresetView> = {};
  for (const [name, p] of Object.entries(isObject(main.presets) ? main.presets : {})) {
    if (!isObject(p)) continue;
    presets[name] = {
      max_tasks: numberOr(p.max_tasks, 0),
      wall_minutes: numberOr(p.wall_minutes, 0),
      pixellab_cap: numberOr(p.pixellab_cap, 0),
      roles: strings(p.roles),
    };
  }
  const pixellab = isObject(main.pixellab) ? main.pixellab : {};
  const sessions = isObject(main.sessions) ? main.sessions : {};
  return {
    timezone: zoneOf(main),
    presets,
    rolesDisabled: strings(main.roles_disabled),
    pins: numbers(main.pins),
    floor: numberOr(pixellab.floor, 0),
    billingAnchorDay: numberOr(pixellab.billing_anchor_day, null),
    maxUnreviewed: numberOr(sessions.max_unreviewed, 7),
    models: {
      allowed: allowedModels(main) as string[],
      roles: chosen(isObject(main.models) && isObject(main.models.roles) ? main.models.roles : {}),
    },
  };
}

/** The pins on main and, when a change is pending, the pins once it lands (for the Board). */
export async function boardPins(gh: GitHub, now: Date): Promise<BoardPins> {
  const [text, pulls] = await Promise.all([gh.getFile(CONFIG_PATH, MAIN), gh.listPulls('open')]);
  const config = configOf(text);
  if (config === null) return { pins: [], pendingPins: null };
  const pending = pendingOf(pulls);
  const edits = pending === null ? null : parseChangeBody(pending.body);
  return {
    pins: numbers(config.pins),
    pendingPins: edits === null ? null : numbers(applyEdits(config, edits, now).pins),
  };
}

async function pendingView(
  gh: GitHub,
  pull: Pull,
  main: Config | null,
  after: Config | null,
  now: Date,
): Promise<PendingView> {
  const [detail, runs] = await Promise.all([gh.getPull(pull.number), gh.listChecks(pull.headSha)]);
  const checks = combineRuns(runs);
  const state: PendingView['state'] =
    detail.mergeable === false || detail.mergeableState === 'dirty'
      ? 'conflict'
      : checks === 'failure'
        ? 'failed'
        : detail.autoMerge
          ? 'waiting'
          : 'manual';
  return {
    number: pull.number,
    url: pull.url,
    title: pull.title,
    edits: parseChangeBody(pull.body),
    rows: main !== null && after !== null ? changesFrom(main, after, now) : [],
    state,
    checks,
    checkRuns: runs,
  };
}

/**
 * Deletes the branches the app is done with: its own changes' once merged or withdrawn, and a
 * session's once its PR has been closed for an hour (taken in, turned away on GitHub, or
 * nothing to pick). Not sooner: the branch is the claim that keeps a session from starting twice.
 */
async function tidy(
  gh: GitHub,
  closed: readonly Pull[],
  now: Date,
  tidied: Set<number>,
): Promise<void> {
  for (const p of closed) {
    if (tidied.has(p.number)) continue;
    const session = sessionIdOf(p.head) !== null && p.base === MAIN;
    if (!p.head.startsWith(BRANCH_PREFIX) && !session) continue;
    if (session && now.getTime() - Date.parse(p.closedAt ?? '') < TIDY_AFTER_MS) continue;
    tidied.add(p.number);
    try {
      if ((await gh.branchSha(p.head)) !== null) await gh.deleteBranch(p.head);
    } catch {
      // Tried once; a tab never fails for it.
    }
  }
}

/** The Monday of the week a date is in. */
const mondayOf = (date: string): string =>
  addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

const WORDS: Record<Outcome['kind'], string> = {
  running: 'running',
  waiting: 'waits for you',
  'taken-in': 'taken in',
  'turned-away': 'turned away',
  nothing: 'nothing to pick',
  stopped: 'stopped without a PR',
  missed: 'missed',
  skipped: 'skipped',
};

/** What makes two sessions the same block on the calendar. */
const slotOf = (s: Session): string =>
  s.repeating === undefined ? `once@${s.date}@${s.at}` : `${s.repeating}@${s.date}`;
const shapeOf = (s: Session): string =>
  JSON.stringify([
    s.at,
    s.preset,
    s.max_tasks,
    s.wall_minutes,
    s.pixellab_cap,
    s.skip === true,
    s.models,
  ]);

/**
 * One week of the calendar: the sessions as steering/config.json has them once the pending
 * change lands (what it adds, changes and removes marked), and what came of the ones that have
 * started, from their branches and pull requests.
 */
export async function calendar(
  gh: GitHub,
  now: Date,
  ctx: SessionsContext,
  weekOf: string | null,
): Promise<CalendarResponse> {
  const [configText, open, closed, branches, balance] = await Promise.all([
    gh.getFile(CONFIG_PATH, MAIN),
    gh.listPulls('open'),
    gh.listPulls('closed'),
    gh.listBranches(SESSION_PREFIX),
    ctx.pixellab === null ? Promise.resolve(null) : ctx.pixellab.balance(),
  ]);
  const error = validate(configText);
  const main = configOf(configText);
  const pendingPull = pendingOf(open);
  const afterText =
    pendingPull === null ? null : await gh.getFile(CONFIG_PATH, pendingPull.headSha);
  const after = configOf(afterText) ?? main;
  const pending =
    pendingPull === null
      ? null
      : await pendingView(gh, pendingPull, main, configOf(afterText), now);

  const zone = zoneOf(main ?? {});
  const today = local(zone, now);
  const week = mondayOf(weekOf ?? today.date);
  const from = instant(zone, week, '00:00');
  const to = instant(zone, addDays(week, 7), '00:00');
  const onMain = main === null ? [] : sessionsBetween(main, from, to, true);
  const landed = after === null ? [] : sessionsBetween(after, from, to, true);
  const mainBySlot = new Map(onMain.map((s) => [slotOf(s), s]));
  const landedSlots = new Set(landed.map(slotOf));

  // Every session a branch or a pull request is the trace of, by its id.
  const pulls = [...open, ...closed].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const traces = new Map<string, Pull | null>();
  for (const b of branches) {
    const id = sessionIdOf(b.name);
    if (id !== null) traces.set(id, null);
  }
  for (const p of [...pulls].reverse()) {
    const id = p.base === MAIN ? sessionIdOf(p.head) : null;
    if (id !== null) traces.set(id, p);
  }
  const decisions = ctx.decisions();
  const oldest = now.getTime() - KEEP_DAYS * DAY_MS;

  const blocks: BlockView[] = [];
  const add = (session: Session, pendingMark: BlockView['pending'], hasTrace: boolean): void => {
    const start = Date.parse(session.start);
    const started = start <= now.getTime();
    let outcome: Outcome | null = null;
    if (hasTrace) {
      outcome = outcomeOf(traces.get(session.id) ?? null, start, session.wall_minutes, now);
    } else if (started && session.skip !== true) {
      const decision = decisions.get(session.id);
      if (decision?.kind === 'skipped') outcome = { kind: 'skipped', why: decision.why };
      else if (decision?.kind === 'failed') {
        outcome = { kind: 'skipped', why: 'the start kept failing' };
      } else if (now.getTime() - start > MISSED_MS) outcome = { kind: 'missed' };
    }
    const state: BlockView['state'] =
      outcome?.kind === 'running' ? 'running' : started ? 'past' : 'upcoming';
    blocks.push({
      key: session.id,
      date: session.date,
      minute: minuteOf(session.at),
      minutes: session.wall_minutes,
      at: session.at,
      preset: session.preset,
      state,
      session,
      pending: started ? null : pendingMark,
      skipped: session.skip === true,
      outcome,
      noTask:
        !started &&
        session.skip !== true &&
        ctx.scheduler.on &&
        !ctx.scheduler.models.includes(session.models.producer),
      work: hasTrace ? session.id : null,
      title: `${session.at} ${session.preset}${outcome === null ? '' : `, ${WORDS[outcome.kind]}`}`,
    });
  };

  const seen = new Set<string>();
  for (const s of landed) {
    const before = mainBySlot.get(slotOf(s));
    const mark: BlockView['pending'] =
      pending === null
        ? null
        : before === undefined
          ? 'added'
          : shapeOf(before) === shapeOf(s)
            ? null
            : 'changed';
    seen.add(s.id);
    add(s, mark, traces.has(s.id));
  }
  for (const s of onMain) {
    if (landedSlots.has(slotOf(s)) || seen.has(s.id)) continue;
    seen.add(s.id);
    // Still on main until the change lands; once started, it ran as main had it.
    add(s, 'removed', traces.has(s.id));
  }

  // Sessions the config no longer has (or never had: Run now from weeks ago), from their traces.
  for (const [id, pull] of traces) {
    if (seen.has(id)) continue;
    const date = id.slice(0, 10);
    if (date < week || date >= addDays(week, 7)) continue;
    const at = `${id.slice(11, 13)}:${id.slice(13, 15)}`;
    const start = instant(zone, date, at).getTime();
    const known = sessionById(configText, id, { env: {} }) as Session | null;
    const minutes = known?.wall_minutes ?? 60;
    const outcome = outcomeOf(pull, start, minutes, now);
    blocks.push({
      key: id,
      date,
      minute: minuteOf(at),
      minutes,
      at,
      preset: known?.preset ?? null,
      state: outcome.kind === 'running' ? 'running' : 'past',
      session: null,
      pending: null,
      skipped: false,
      outcome,
      noTask: false,
      work: id,
      title: `${at}, ${WORDS[outcome.kind]}`,
    });
  }
  // Runs from before the calendar, at their real start times (their PR's opening is the trace).
  for (const p of pulls) {
    if (p.base !== MAIN || !p.head.startsWith(NIGHTLY_PREFIX)) continue;
    const opened = local(zone, new Date(p.createdAt));
    if (opened.date < week || opened.date >= addDays(week, 7)) continue;
    const outcome = outcomeOf(p, Date.parse(p.createdAt), 0, new Date(8.64e15));
    blocks.push({
      key: `nightly-${String(p.number)}`,
      date: opened.date,
      minute: minuteOf(opened.at),
      minutes: 60,
      at: opened.at,
      preset: null,
      state: 'past',
      session: null,
      pending: null,
      skipped: false,
      outcome,
      noTask: false,
      work: null,
      title: `${opened.at}, ${WORDS[outcome.kind]}`,
    });
  }

  // A past slot with nothing to show for it is "missed" only where that says something: within
  // the last two weeks, and not on a day a run from before the calendar covers.
  const nightlyDays = new Set(
    blocks.filter((b) => b.key.startsWith('nightly-')).map((b) => b.date),
  );
  const shown = blocks.filter((b) => {
    if (b.state !== 'past' || b.work !== null || b.session === null) return true;
    if (b.outcome === null) return true;
    if (b.outcome.kind !== 'missed') return true;
    return Date.parse(b.session.start) >= oldest && !nightlyDays.has(b.date);
  });

  const config = main === null ? null : configView(main);
  const anchorDay = config?.billingAnchorDay ?? null;
  const usage = isObject(main?.usage_week) ? main.usage_week : null;
  const days: DayView[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(week, i);
    const day = dayOf(date);
    return {
      date,
      day,
      number: Number(date.slice(8, 10)),
      today: date === today.date,
      renews: renewsOn(anchorDay, date),
      resetAt:
        usage !== null && usage.resets_day === day && typeof usage.resets_at === 'string'
          ? minuteOf(usage.resets_at)
          : null,
      nowAt: date === today.date ? minuteOf(today.at) : null,
      blocks: shown
        .filter((b) => b.date === date)
        .sort((a, b) => a.minute - b.minute || a.key.localeCompare(b.key)),
    };
  });

  const coming = shown.filter(
    (b) => b.state === 'upcoming' && b.session !== null && !b.skipped && b.pending !== 'removed',
  );
  const sum = (pick: (s: Session) => number): number =>
    coming.reduce((n, b) => n + (b.session === null ? 0 : pick(b.session)), 0);

  const recent = (p: Pull, ms: number): boolean =>
    p.mergedAt !== null && now.getTime() - Date.parse(p.mergedAt) < ms;
  const merged = closed
    .filter((p) => p.head.startsWith(BRANCH_PREFIX) && recent(p, APPLIED_MS))
    .sort((a, b) => (b.mergedAt ?? '').localeCompare(a.mergedAt ?? ''))[0];
  const applied: AppliedView | null =
    merged === undefined || pending !== null
      ? null
      : {
          number: merged.number,
          url: merged.url,
          title: merged.title,
          mergedAt: merged.mergedAt ?? '',
        };
  await tidy(gh, closed, now, ctx.tidied);

  return {
    now: now.toISOString(),
    error,
    week,
    earlier: addDays(week, -7),
    later: addDays(week, 7),
    current: week === mondayOf(today.date),
    days,
    ahead: {
      sessions: coming.length,
      minutes: sum((s) => s.wall_minutes),
      pixellab: sum((s) => s.pixellab_cap),
    },
    config,
    pending,
    applied,
    pixellab: {
      floor: config?.floor ?? 0,
      anchorDay,
      ...renewal(anchorDay, today.date),
      balance,
    },
    scheduler: ctx.scheduler,
  };
}

/** The next session on main's calendar, for the header. */
export async function next(gh: GitHub, now: Date): Promise<NextResponse> {
  const text = await gh.getFile(CONFIG_PATH, MAIN);
  const error = validate(text);
  if (error !== null) return { next: null, error };
  const ahead = sessionsBetween(text, now, new Date(now.getTime() + 15 * DAY_MS)).find(
    (s) => Date.parse(s.start) > now.getTime(),
  );
  return {
    next:
      ahead === undefined
        ? null
        : { id: ahead.id, start: ahead.start, day: ahead.day, at: ahead.at, preset: ahead.preset },
    error: null,
  };
}

function reportView(gh: GitHub, name: string, ref: string, text: string | null): ReportView {
  const folder = `https://github.com/${gh.repo}/blob/${ref}/docs/reports/`;
  return {
    name,
    url: `${folder}${name}`,
    html: text === null ? null : renderFile(text, { linkBase: folder }),
    models: text === null ? null : ranOn(text),
  };
}

/**
 * The models a session ran on, from its report's line `Models: producer fable, lore-writer
 * fable, lore-writer opus (#170).` (docs/reports/README.md; the producer writes it only when a
 * model differed from an agent's file). The first such line counts; what does not read as
 * "<who> <model>" is left out.
 */
export function ranOn(report: string): RanOn[] {
  const line = /^(?:[-*]\s+)?\**Models:?\**:?\s*(.+)$/im.exec(report)?.[1];
  if (line === undefined) return [];
  const out: RanOn[] = [];
  for (const part of line.replace(/\.\s*$/, '').split(/[,;]/)) {
    const m =
      /^\s*`?([a-z][a-z-]{1,30})`?\s+(?:on\s+)?`?([a-z0-9][a-z0-9.-]{0,39})`?(?:\s+\(#(\d{1,9})\))?\s*$/.exec(
        part,
      );
    if (m?.[1] === undefined || m[2] === undefined) continue;
    out.push({ who: m[1], model: m[2], issue: m[3] === undefined ? null : Number(m[3]) });
  }
  return out.slice(0, 20);
}

async function sessionPr(
  gh: GitHub,
  pull: Pull,
  pile: readonly Pull[],
  stack: ReadonlyMap<number, number[]>,
): Promise<SessionPrView> {
  const under = stack.get(pull.number) ?? [];
  const below = pile.filter((p) => under.includes(p.number)).at(-1);
  const [detail, runs, files] = await Promise.all([
    gh.getPull(pull.number),
    gh.listChecks(pull.headSha),
    // What it adds on top of what it builds on, not the whole pile's diff again.
    below === undefined
      ? gh.listPullFiles(pull.number)
      : gh.compare(below.headSha, pull.headSha).then((c) => c.files),
  ]);
  let report: ReportView | null = null;
  const path = reportOf(files);
  const name = path === null ? undefined : REPORT_RE.exec(path)?.[1];
  if (path !== null && name !== undefined) {
    const text = await gh.getFile(path, detail.headSha);
    if (text !== null) report = reportView(gh, name, detail.headSha, text);
  }
  const blocked = blockedReason(detail, runs);
  const titled = (numbers: readonly number[]): { number: number; title: string }[] =>
    pile
      .filter((p) => numbers.includes(p.number))
      .map((p) => ({ number: p.number, title: p.title }));
  return {
    number: detail.number,
    session: sessionIdOf(detail.head),
    title: detail.title,
    url: detail.url,
    diffUrl: `${detail.url}/files`,
    headSha: detail.headSha,
    draft: detail.draft,
    checks: combineRuns(runs),
    checkRuns: runs,
    mergeable: blocked === null,
    blocked,
    buildsOn: titled(under),
    builtOn: titled(builtOn(stack, pull.number)),
    folders: folderCounts(files),
    files: files.length,
    report,
  };
}

/** Which open session PRs build on which, by asking GitHub whether one's head holds the other's. */
export function stackFor(gh: GitHub, pile: readonly Pull[]): Promise<Map<number, number[]>> {
  return stackOf(
    pile,
    async (older, newer) => (await gh.compare(older.headSha, newer.headSha)).behind === 0,
  );
}

/** The Work tab: the pile of session PRs (newest first), what was taken in, the reports. */
export async function work(gh: GitHub, now: Date, ctx: SessionsContext): Promise<WorkResponse> {
  const [names, open, closed] = await Promise.all([
    gh.listDirectory('docs/reports', MAIN),
    gh.listPulls('open'),
    gh.listPulls('closed'),
  ]);
  const pile = pileOf(open);
  const stack = await stackFor(gh, pile);
  const prs = await mapLimit([...pile].reverse(), 4, (p) => sessionPr(gh, p, pile, stack));

  const recent = (p: Pull, ms: number): boolean =>
    p.mergedAt !== null && now.getTime() - Date.parse(p.mergedAt) < ms;
  const taken: TakenView[] = closed
    .filter((p) => isSessionPull(p) && recent(p, TAKEN_MS))
    .sort((a, b) => (b.mergedAt ?? '').localeCompare(a.mergedAt ?? ''))
    .map((p) => ({
      number: p.number,
      title: p.title,
      url: p.url,
      mergedAt: p.mergedAt ?? '',
      building: recent(p, BUILDING_MS),
    }));

  const listed = names
    .filter((n) => REPORT_RE.test(`docs/reports/${n}`))
    // By name without `.md`, so a night's `2026-12-06` sorts before its day's sessions.
    .sort((x, y) => y.slice(0, -3).localeCompare(x.slice(0, -3)))
    .slice(0, REPORTS_LISTED);
  const reports = await mapLimit(listed, 4, async (name, i) =>
    reportView(
      gh,
      name,
      MAIN,
      i < REPORTS_RENDERED ? await gh.getFile(`docs/reports/${name}`, MAIN) : null,
    ),
  );
  await tidy(gh, closed, now, ctx.tidied);
  return { prs, taken, reports };
}
