import { useState } from 'preact/hooks';
import {
  COLUMNS,
  ROLES,
  type CardView,
  type Column,
  type IssueDetail,
  type Role,
} from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
import { Html, message, Status, useLoad, when } from './util';

const COLUMN_NAMES: Record<Column, string> = {
  'needs-you': 'Needs you',
  tonight: 'Tonight',
  'to-verify': 'To verify',
  ready: 'Ready',
  backlog: 'Backlog',
  closed: 'Closed',
};

type Filter = Role | 'all' | 'none';

export function BoardTab({ shared, card }: { shared: Shared; card: number | null }) {
  const board = useLoad(api.board, shared.version);
  const [filter, setFilter] = useState<Filter>('all');
  const cards = (board.data?.cards ?? []).filter(
    (c) => filter === 'all' || (filter === 'none' ? c.role === null : c.role === filter),
  );
  return (
    <section class="board">
      {card !== null && (
        <CardDetail key={`${card}:${shared.version}`} number={card} shared={shared} />
      )}
      <div class="chips" role="group" aria-label="Filter by role">
        <span class="muted">Role</span>
        {(['all', ...ROLES, 'none'] as Filter[]).map((r) => (
          <button
            key={r}
            type="button"
            class={`chip role-${r}`}
            aria-pressed={filter === r}
            onClick={() => {
              setFilter(r);
            }}
          >
            {r}
          </button>
        ))}
      </div>
      <Status loaded={board} />
      <div class="columns">
        {COLUMNS.map((col) => {
          const inCol = cards.filter((c) => c.column === col);
          return (
            <div key={col} class={`column col-${col}`} data-column={col}>
              <h2>
                {COLUMN_NAMES[col]} <span class="count">{inCol.length}</span>
              </h2>
              {inCol.map((c) => (
                <CardTile key={c.number} card={c} />
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CardTile({ card: c }: { card: CardView }) {
  return (
    <a class="card" href={`#/board/${c.number}`} data-card={c.number}>
      <span class="num">#{c.number}</span> <span class="title">{c.title}</span>
      <span class="tags">
        {c.role !== null && <span class={`chip small role-${c.role}`}>{c.role}</span>}
        {c.size !== null && <span class="size">{c.size}</span>}
        {c.closedAt !== null && <span class="muted">closed {when(c.closedAt)}</span>}
      </span>
    </a>
  );
}

function CardDetail({ number, shared }: { number: number; shared: Shared }) {
  const issue = useLoad(() => api.issue(number), 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      shared.changed();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const d: IssueDetail | null = issue.data;
  return (
    <article class="panel detail" aria-label={`Issue #${number}`}>
      <div class="detail-head">
        <h2>
          #{number} {d?.title ?? ''}
        </h2>
        <a class="close" href="#/board" aria-label="Close">
          ×
        </a>
      </div>
      <Status loaded={issue} />
      {d !== null && (
        <>
          <div class="meta">
            <a href={d.url} target="_blank" rel="noopener noreferrer">
              on GitHub
            </a>
            <span class="state">{d.open ? 'open' : 'closed'}</span>
            {d.column !== null && <span class="state">{COLUMN_NAMES[d.column]}</span>}
            {d.kind !== 'task' && <span class="state">{d.kind}</span>}
            {d.labels.map((l) => (
              <span key={l} class="label">
                {l}
              </span>
            ))}
          </div>
          {d.kind === 'task' && d.open && (
            <div class="actions">
              {d.column === 'to-verify' ? null : d.labels.includes('agent:ready') ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => api.takeBack(number))}
                >
                  Take back
                </button>
              ) : (
                <button
                  type="button"
                  class="primary"
                  disabled={busy}
                  onClick={() => void run(() => api.approve(number))}
                >
                  Approve for the nights
                </button>
              )}
              {d.column === 'to-verify' && (
                <>
                  <button
                    type="button"
                    class="primary"
                    disabled={busy}
                    onClick={() => void run(() => api.verified(number))}
                  >
                    Verified
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setAsking(true);
                    }}
                  >
                    Not fixed
                  </button>
                </>
              )}
            </div>
          )}
          {asking && (
            <form
              class="row not-fixed"
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim() !== '') {
                  void run(() => api.notFixed(number, note, shared.build?.short ?? null));
                }
              }}
            >
              <input
                name="note"
                value={note}
                maxLength={500}
                placeholder="What is still wrong, in one line"
                aria-label="What is still wrong"
                onInput={(e) => {
                  setNote(e.currentTarget.value);
                }}
              />
              <button type="submit" class="primary" disabled={busy || note.trim() === ''}>
                Send back
              </button>
            </form>
          )}
          {error !== null && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <Html html={d.bodyHtml} />
          {d.comments.map((c) => (
            <div key={c.createdAt} class={c.by === 'producer' ? 'ack' : 'answer'}>
              <p class="ack-head">
                {c.by === 'producer' ? 'The producer' : 'You'} · {when(c.createdAt)}
              </p>
              <Html html={c.html} />
            </div>
          ))}
          {d.hiddenComments > 0 && (
            <p class="muted">
              {d.hiddenComments} comment{d.hiddenComments === 1 ? '' : 's'} by other accounts not
              shown (not trusted input); see GitHub.
            </p>
          )}
        </>
      )}
    </article>
  );
}
