/**
 * What each tab shows, read from GitHub on request (through the cache): only issues opened by
 * the trusted account, every text rendered by markdown.ts.
 */
import type {
  AppliedView,
  BoardPins,
  Build,
  CardView,
  CommentView,
  IssueDetail,
  NightlyPrView,
  NightSettings,
  NightsResponse,
  PendingView,
  RemarkView,
  SteerConfigView,
  TakenView,
  TicketView,
} from '../shared/types.js';
import { parseRemark, parseTicket } from './bodies.js';
import { FIRE_INTERVAL_MS, type Fire } from './fire.js';
import { combineRuns, type Comment, type GitHub, type Issue, type Pull } from './github.js';
import {
  blockedReason,
  BUILDING_MS,
  folderCounts,
  isNightly,
  REPORT_RE,
  reportOf,
  TAKEN_MS,
} from './nightly.js';
import { pendingOf } from './pending.js';
import type { PixelLab } from './pixellab.js';
import {
  applyEdits,
  BRANCH_PREFIX,
  changeRows,
  CONFIG_PATH,
  ConfigInvalid,
  isLate,
  parseChangeBody,
  parseConfig,
  renewal,
  resolveText,
  rolesBeforeDisabled,
} from './steer.js';
import { renderComment, renderFile } from './markdown.js';
import {
  boardColumn,
  isProducerComment,
  isTrusted,
  kindOf,
  LABEL,
  newestReport,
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
  fn: (t: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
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
      textHtml: renderComment(r.remark === '' ? issue.body : r.remark),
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

/** One trusted issue with its body and its trusted comments, or null if it is not listed. */
export async function issueDetail(gh: GitHub, number: number): Promise<IssueDetail | null> {
  const issue = await gh.getIssue(number);
  if (!isTrusted(issue)) return null;
  const comments = issue.comments > 0 ? await gh.listComments(number) : [];
  const trusted = comments.filter((c) => c.author === TRUSTED_AUTHOR);
  const kind = kindOf(issue);
  return {
    number,
    title: issue.title,
    url: issue.url,
    bodyHtml: renderComment(issue.body),
    labels: issue.labels,
    open: issue.state === 'open',
    kind,
    column: kind === 'task' ? boardColumn(issue.labels, issue.state) : null,
    comments: trusted.map(commentView),
    hiddenComments: comments.length - trusted.length,
  };
}

/** What the Nights tab needs besides GitHub: the PixelLab balance, run once more, the tidy-up. */
export interface NightsContext {
  pixellab: PixelLab | null;
  fire: Fire | null;
  /** The app's merged or closed branches already deleted (or tried) by this process. */
  tidied: Set<number>;
}

/** A merged change is shown as applied for this long. */
const APPLIED_MS = 60 * 60_000;

type Config = Record<string, unknown>;

function configOf(text: string | null, now: Date): Config | null {
  if (text === null) return null;
  try {
    return parseConfig(text, now);
  } catch (err) {
    if (err instanceof ConfigInvalid) return null;
    throw err;
  }
}

const numbers = (v: unknown): number[] =>
  Array.isArray(v) ? (v as unknown[]).filter((n): n is number => typeof n === 'number') : [];
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? (v as unknown[]).filter((n): n is string => typeof n === 'string') : [];
const pixellabOf = (c: Config): Record<string, unknown> =>
  typeof c.pixellab === 'object' && c.pixellab !== null
    ? (c.pixellab as Record<string, unknown>)
    : {};

/** The pins on main and, when a change is pending, the pins once it lands (for the Board). */
export async function boardPins(gh: GitHub, now: Date): Promise<BoardPins> {
  const [text, pulls] = await Promise.all([gh.getFile(CONFIG_PATH, MAIN), gh.listPulls('open')]);
  const config = configOf(text, now);
  if (config === null) return { pins: [], pendingPins: null };
  const pending = pendingOf(pulls);
  const edits = pending === null ? null : parseChangeBody(pending.body);
  return {
    pins: numbers(config.pins),
    pendingPins: edits === null ? null : numbers(applyEdits(config, edits, now).pins),
  };
}

async function nightlyView(gh: GitHub, pull: Pull): Promise<NightlyPrView> {
  const [detail, runs, files] = await Promise.all([
    gh.getPull(pull.number),
    gh.listChecks(pull.headSha),
    gh.listPullFiles(pull.number),
  ]);
  let report: NightlyPrView['report'] = null;
  const path = reportOf(files);
  const name = path === null ? undefined : REPORT_RE.exec(path)?.[1];
  if (path !== null && name !== undefined) {
    const text = await gh.getFile(path, detail.headSha);
    const folder = `https://github.com/${gh.repo}/blob/${detail.headSha}/docs/reports/`;
    if (text !== null) {
      report = { name, url: `${folder}${name}`, html: renderFile(text, { linkBase: folder }) };
    }
  }
  const blocked = blockedReason(detail, runs);
  return {
    number: detail.number,
    title: detail.title,
    url: detail.url,
    diffUrl: `${detail.url}/files`,
    headSha: detail.headSha,
    draft: detail.draft,
    checks: combineRuns(runs),
    checkRuns: runs,
    mergeable: blocked === null,
    blocked,
    folders: folderCounts(files),
    files: files.length,
    report,
  };
}

async function pendingView(
  gh: GitHub,
  pull: Pull,
  main: Config | null,
  now: Date,
): Promise<PendingView> {
  const [detail, runs, text] = await Promise.all([
    gh.getPull(pull.number),
    gh.listChecks(pull.headSha),
    gh.getFile(CONFIG_PATH, pull.headSha),
  ]);
  const after = configOf(text, now);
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
    rows: main !== null && after !== null ? changeRows(main, after) : [],
    state,
    checks,
    checkRuns: runs,
    settings: text === null ? null : resolveText(text, now),
    late: isLate(now),
  };
}

/** Deletes the branches of the app's changes that were merged or withdrawn on GitHub. */
async function tidy(gh: GitHub, closed: readonly Pull[], ctx: NightsContext): Promise<void> {
  for (const p of closed) {
    if (!p.head.startsWith(BRANCH_PREFIX) || ctx.tidied.has(p.number)) continue;
    ctx.tidied.add(p.number);
    try {
      if ((await gh.branchSha(p.head)) !== null) await gh.deleteBranch(p.head);
    } catch {
      // Tried once; the Nights tab never fails for it.
    }
  }
}

export async function nights(gh: GitHub, now: Date, ctx: NightsContext): Promise<NightsResponse> {
  const [configText, names, open, closed, balance] = await Promise.all([
    gh.getFile(CONFIG_PATH, MAIN),
    gh.listDirectory('docs/reports', MAIN),
    gh.listPulls('open'),
    gh.listPulls('closed'),
    ctx.pixellab === null ? Promise.resolve(null) : ctx.pixellab.balance(),
  ]);
  let settings: NightSettings | null = null;
  let settingsError: string | null = null;
  try {
    // The cloud environment's hard ceilings are not known here: resolve without them.
    settings = resolveText(configText, now);
  } catch (err) {
    settingsError = err instanceof Error ? err.message : 'the settings could not be resolved';
  }
  const main = configOf(configText, now);
  const config: SteerConfigView | null =
    main === null
      ? null
      : {
          rolesDisabled: strings(main.roles_disabled),
          pins: numbers(main.pins),
          floor:
            typeof pixellabOf(main).floor === 'number' ? (pixellabOf(main).floor as number) : 0,
          billingAnchorDay:
            typeof pixellabOf(main).billing_anchor_day === 'number'
              ? (pixellabOf(main).billing_anchor_day as number)
              : null,
          tonightRoles: rolesBeforeDisabled(main, now),
        };

  const nightly = open.filter(isNightly).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pendingPull = pendingOf(open);
  const [prs, pending] = await Promise.all([
    Promise.all(nightly.map((p) => nightlyView(gh, p))),
    pendingPull === null ? Promise.resolve(null) : pendingView(gh, pendingPull, main, now),
  ]);

  const recent = (p: Pull, ms: number): boolean =>
    p.mergedAt !== null && now.getTime() - Date.parse(p.mergedAt) < ms;
  const taken: TakenView[] = closed
    .filter((p) => isNightly(p) && recent(p, TAKEN_MS))
    .map((p) => ({
      number: p.number,
      title: p.title,
      url: p.url,
      mergedAt: p.mergedAt ?? '',
      building: recent(p, BUILDING_MS),
    }));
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
  await tidy(gh, closed, ctx);

  let report: NightsResponse['report'] = null;
  const name = newestReport(names);
  if (name !== null) {
    const text = await gh.getFile(`docs/reports/${name}`, MAIN);
    const folder = `https://github.com/${gh.repo}/blob/${MAIN}/docs/reports/`;
    if (text !== null) {
      report = { name, url: `${folder}${name}`, html: renderFile(text, { linkBase: folder }) };
    }
  }

  const floor = config?.floor ?? settings?.pixellab_floor ?? 0;
  const anchorDay = config?.billingAnchorDay ?? null;
  const last = ctx.fire?.last() ?? null;
  return {
    settings,
    settingsError,
    report,
    prs,
    taken,
    config,
    pending,
    applied,
    pixellab: { floor, anchorDay, ...renewal(anchorDay, now), balance },
    fire: {
      available: ctx.fire !== null,
      lastAt: last?.toISOString() ?? null,
      nextAt: last === null ? null : new Date(last.getTime() + FIRE_INTERVAL_MS).toISOString(),
    },
  };
}
