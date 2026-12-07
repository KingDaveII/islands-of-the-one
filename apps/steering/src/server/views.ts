/**
 * What each tab shows, read from GitHub on request (through the cache): only issues opened by
 * the trusted account, every text rendered by markdown.ts.
 */
// The night's settings come from the producer's own resolver, never a copy of it.
import { resolve as resolveNight } from '../../../../scripts/steer-resolve.mjs';
import type {
  Build,
  CardView,
  CommentView,
  IssueDetail,
  NightSettings,
  NightsResponse,
  RemarkView,
  TicketView,
} from '../shared/types.js';
import { parseRemark, parseTicket } from './bodies.js';
import type { Comment, GitHub, Issue } from './github.js';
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

/** The newest nightly PR that is open (`claude/nightly-…`), if any. */
async function nightlyPull(gh: GitHub): Promise<NightsResponse['pr']> {
  const pulls = (await gh.listOpenPulls())
    .filter((p) => p.head.startsWith('claude/nightly-'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pr = pulls[0];
  if (pr === undefined) return null;
  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    draft: pr.draft,
    checks: await gh.checksState(pr.headSha),
  };
}

export async function nights(gh: GitHub, now: Date): Promise<NightsResponse> {
  const [configText, names, pr] = await Promise.all([
    gh.getFile('steering/config.json', MAIN),
    gh.listDirectory('docs/reports', MAIN),
    nightlyPull(gh),
  ]);
  let settings: NightSettings | null = null;
  let settingsError: string | null = null;
  try {
    // The cloud environment's hard ceilings are not known here: resolve without them.
    settings = resolveNight(configText, { now, env: {} }) as NightSettings;
  } catch (err) {
    settingsError = err instanceof Error ? err.message : 'the settings could not be resolved';
  }
  let report: NightsResponse['report'] = null;
  const name = newestReport(names);
  if (name !== null) {
    const text = await gh.getFile(`docs/reports/${name}`, MAIN);
    const folder = `https://github.com/${gh.repo}/blob/${MAIN}/docs/reports/`;
    if (text !== null) {
      report = { name, url: `${folder}${name}`, html: renderFile(text, { linkBase: folder }) };
    }
  }
  return { settings, settingsError, report, pr };
}
