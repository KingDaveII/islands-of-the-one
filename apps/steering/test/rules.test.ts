import { describe, expect, it } from 'vitest';
import { PRODUCER_SIGNATURE } from '../src/server/bodies.js';
import type { Comment, Issue } from '../src/server/github.js';
import {
  boardColumn,
  isAnswer,
  isTrusted,
  kindOf,
  newestReport,
  roleOf,
  sizeOf,
  ticketAnswers,
  TRUSTED_AUTHOR,
} from '../src/server/rules.js';

const issue = (over: Partial<Issue> = {}): Issue => ({
  number: 1,
  title: 't',
  body: '',
  state: 'open',
  labels: [],
  author: TRUSTED_AUTHOR,
  createdAt: '2026-12-01T00:00:00Z',
  closedAt: null,
  url: '',
  comments: 0,
  isPull: false,
  ...over,
});

let id = 0;
const comment = (body: string, createdAt: string, author = TRUSTED_AUTHOR): Comment => ({
  id: ++id,
  author,
  body,
  createdAt,
  url: '',
});
const producer = (text: string, at: string) =>
  comment(`${text}\n\n---\n${PRODUCER_SIGNATURE} (Claude Code)_`, at);

describe('the board column', () => {
  it('takes the first match: blocked, claimed, done, ready, else backlog', () => {
    expect(boardColumn(['blocked:human', 'agent:claimed', 'done', 'agent:ready'], 'open')).toBe(
      'needs-you',
    );
    expect(boardColumn(['agent:claimed', 'done', 'agent:ready'], 'open')).toBe('tonight');
    expect(boardColumn(['done', 'agent:ready'], 'open')).toBe('to-verify');
    expect(boardColumn(['agent:ready', 'role:dev'], 'open')).toBe('ready');
    expect(boardColumn(['role:dev', 'size:s'], 'open')).toBe('backlog');
    expect(boardColumn([], 'open')).toBe('backlog');
  });

  it('puts every closed issue in Closed, whatever its labels', () => {
    expect(boardColumn(['blocked:human'], 'closed')).toBe('closed');
    expect(boardColumn(['done'], 'closed')).toBe('closed');
  });

  it('reads the role and the size from the labels', () => {
    expect(roleOf(['size:s', 'role:art'])).toBe('art');
    expect(roleOf(['role:producer'])).toBe('producer');
    expect(roleOf(['role:other'])).toBeNull();
    expect(sizeOf(['role:art', 'size:m'])).toBe('m');
    expect(sizeOf([])).toBeNull();
  });
});

describe('trust and kinds', () => {
  it('lists only issues opened by the trusted account, and no pull requests', () => {
    expect(isTrusted(issue())).toBe(true);
    expect(isTrusted(issue({ author: 'someone' }))).toBe(false);
    expect(isTrusted(issue({ isPull: true }))).toBe(false);
  });

  it('tells remarks, tickets and tasks apart', () => {
    expect(kindOf(issue({ labels: ['steer:remark', 'triage:new'] }))).toBe('remark');
    expect(kindOf(issue({ labels: ['ask:david'] }))).toBe('ticket');
    expect(kindOf(issue({ labels: ['role:dev', 'agent:ready'] }))).toBe('task');
  });
});

describe('the answered-ticket rule', () => {
  it('no comments: not answered', () => {
    expect(ticketAnswers([]).answered).toBe(false);
  });

  it('a comment by David without the signature is an answer', () => {
    const a = comment('Yes, keep it.', '2026-12-02T10:00:00Z');
    expect(isAnswer(a)).toBe(true);
    const s = ticketAnswers([a]);
    expect(s.answered).toBe(true);
    expect(s.answers).toEqual([a]);
  });

  it('the producer’s own comments (same account, with the signature) are never answers', () => {
    const p = producer('Still open.', '2026-12-02T10:00:00Z');
    expect(isAnswer(p)).toBe(false);
    expect(ticketAnswers([p]).answered).toBe(false);
  });

  it('a comment by another account is never an answer', () => {
    expect(ticketAnswers([comment('Yes!', '2026-12-02T10:00:00Z', 'stranger')]).answered).toBe(
      false,
    );
  });

  it('a producer comment after the answer makes it David’s turn again', () => {
    const a = comment('Maybe.', '2026-12-02T10:00:00Z');
    const p = producer('That leaves the timing open: how long?', '2026-12-03T02:30:00Z');
    const s = ticketAnswers([p, a]); // order of the list does not matter
    expect(s.answered).toBe(false);
    expect(s.producer).toEqual(p);
    const b = comment('Two seconds.', '2026-12-03T09:00:00Z');
    const s2 = ticketAnswers([a, p, b]);
    expect(s2.answered).toBe(true);
    expect(s2.answers).toEqual([b]);
  });
});

describe('the newest report', () => {
  it('takes the newest night, and a numbered run after its first', () => {
    expect(newestReport(['README.md', '2026-12-06.md', '2026-12-07.md'])).toBe('2026-12-07.md');
    expect(newestReport(['2026-12-07.md', '2026-12-07-2.md', '2026-12-06-3.md'])).toBe(
      '2026-12-07-2.md',
    );
    expect(newestReport(['2026-12-07-10.md', '2026-12-07-9.md'])).toBe('2026-12-07-10.md');
    expect(newestReport(['README.md', 'media'])).toBeNull();
  });
});
