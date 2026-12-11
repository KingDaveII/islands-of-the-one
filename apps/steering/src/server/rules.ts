/**
 * The rules the tabs are built on, kept free of I/O so the tests can pin them: which issues are
 * trusted, what kind an issue is, the board's column, and when a ticket counts as answered.
 */
import type { Column, Role } from '../shared/types.js';
import { hasSignature } from './bodies.js';
import type { Comment, Issue } from './github.js';

/** Only issues and comments by this account are input (the producer's trust rule). */
export const TRUSTED_AUTHOR = 'KingDaveII';

export const LABEL = {
  remark: 'steer:remark',
  triageNew: 'triage:new',
  triageAck: 'triage:ack',
  planned: 'planned',
  absorbed: 'absorbed',
  ticket: 'ask:david',
  ready: 'agent:ready',
  claimed: 'agent:claimed',
  blocked: 'blocked:human',
  done: 'done',
} as const;

/** A task asks for a model with `model:<name>` (scripts/steer-resolve.mjs `taskModel`). */
export const MODEL_LABEL = 'model:';

/** The model a task's labels ask for: exactly one `model:<name>` label, or null. */
export function modelOf(labels: readonly string[]): string | null {
  const asked = labels.filter((l) => l.startsWith(MODEL_LABEL));
  return asked.length === 1 ? (asked[0] ?? '').slice(MODEL_LABEL.length) : null;
}

export function isTrusted(issue: Issue, author = TRUSTED_AUTHOR): boolean {
  return !issue.isPull && issue.author === author;
}

export type IssueKind = 'remark' | 'ticket' | 'task';

export function kindOf(issue: Issue): IssueKind {
  if (issue.labels.includes(LABEL.remark)) return 'remark';
  if (issue.labels.includes(LABEL.ticket)) return 'ticket';
  return 'task';
}

/**
 * The board's column, first match wins: closed → Closed; `blocked:human` → Needs you;
 * `agent:claimed` → Tonight; `done` → To verify; `agent:ready` → Ready; else Backlog.
 */
export function boardColumn(labels: readonly string[], state: 'open' | 'closed'): Column {
  if (state === 'closed') return 'closed';
  if (labels.includes(LABEL.blocked)) return 'needs-you';
  if (labels.includes(LABEL.claimed)) return 'tonight';
  if (labels.includes(LABEL.done)) return 'to-verify';
  if (labels.includes(LABEL.ready)) return 'ready';
  return 'backlog';
}

export function roleOf(labels: readonly string[]): Role | null {
  for (const role of ['dev', 'art', 'design', 'lore', 'ops', 'producer'] as const) {
    if (labels.includes(`role:${role}`)) return role;
  }
  return null;
}

export function sizeOf(labels: readonly string[]): string | null {
  const size = labels.find((l) => l.startsWith('size:'));
  return size === undefined ? null : size.slice('size:'.length);
}

/** A comment by the producer: the trusted account, with its signature line. */
export function isProducerComment(c: Comment, author = TRUSTED_AUTHOR): boolean {
  return c.author === author && hasSignature(c.body);
}

/** David's answer: a comment by the trusted account without the producer's signature line. */
export function isAnswer(c: Comment, author = TRUSTED_AUTHOR): boolean {
  return c.author === author && !hasSignature(c.body);
}

const byTime = (a: Comment, b: Comment): number => a.createdAt.localeCompare(b.createdAt);

/**
 * A ticket's state from its comments: answered when David has written since the producer last
 * did (a producer comment after his answer, saying what is still missing, makes it his turn
 * again). `answers` are his comments since the producer's newest one.
 */
export function ticketAnswers(
  comments: readonly Comment[],
  author = TRUSTED_AUTHOR,
): { answered: boolean; answers: Comment[]; producer: Comment | null } {
  const sorted = [...comments].sort(byTime);
  let lastProducer = -1;
  sorted.forEach((c, i) => {
    if (isProducerComment(c, author)) lastProducer = i;
  });
  const answers = sorted.slice(lastProducer + 1).filter((c) => isAnswer(c, author));
  return {
    answered: answers.length > 0,
    answers,
    producer: lastProducer >= 0 ? (sorted[lastProducer] ?? null) : null,
  };
}

/** The newest report's file name in docs/reports/: `<night>.md`, then `<night>-2.md`, … */
export function newestReport(names: readonly string[]): string | null {
  const key = (name: string): [string, number] | null => {
    const m = /^(\d{4}-\d{2}-\d{2})(?:-(\d+))?\.md$/.exec(name);
    if (m?.[1] === undefined) return null;
    return [m[1], m[2] === undefined ? 1 : Number(m[2])];
  };
  let best: { name: string; k: [string, number] } | null = null;
  for (const name of names) {
    const k = key(name);
    if (k === null) continue;
    if (best === null || k[0] > best.k[0] || (k[0] === best.k[0] && k[1] > best.k[1])) {
      best = { name, k };
    }
  }
  return best?.name ?? null;
}
