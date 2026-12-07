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
import { Lamp, NIGHT_AT, toast, type LampKind } from './ui';
import { Html, message, Status, useLoad, when } from './util';

const COLUMN_NAMES: Record<Column, string> = {
  'needs-you': 'Needs you',
  tonight: 'Tonight',
  'to-verify': 'To verify',
  ready: 'Ready',
  backlog: 'Backlog',
  closed: 'Closed',
};

/** Each column's lamp; ember blinks on what waits on David. */
const COLUMN_LAMPS: Record<Column, LampKind> = {
  'needs-you': 'ember',
  tonight: 'glow',
  'to-verify': 'amber',
  ready: 'pale',
  backlog: 'dim',
  closed: 'deep',
};

const COLUMN_EMPTY: Record<Column, string> = {
  'needs-you': 'Nothing waits on you.',
  tonight: `Nothing claimed. The night starts at ${NIGHT_AT}.`,
  'to-verify': 'Nothing waits on your eyes.',
  ready: 'Nothing approved.',
  backlog: 'Empty.',
  closed: 'Nothing closed lately.',
};

type Filter = Role | 'all' | 'none';

export function BoardTab({ shared, card }: { shared: Shared; card: number | null }) {
  const board = useLoad(api.board, shared.version);
  const [filter, setFilter] = useState<Filter>('all');
  const cards = (board.data?.cards ?? []).filter(
    (c) => filter === 'all' || (filter === 'none' ? c.role === null : c.role === filter),
  );
  return (
    <section class="stack board">
      <div class="board-head">
        <h1>Board</h1>
        <div class="chips" role="group" aria-label="Filter by role">
          {(['all', ...ROLES, 'none'] as Filter[]).map((r) => (
            <button
              key={r}
              type="button"
              class={`key toggle role-${r}`}
              aria-pressed={filter === r}
              onClick={() => {
                setFilter(r);
              }}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      {card !== null && (
        <CardDetail key={`${card}:${shared.version}`} number={card} shared={shared} />
      )}
      <Status loaded={board} />
      <div class="columns">
        {COLUMNS.map((col) => {
          const inCol = cards.filter((c) => c.column === col);
          return (
            <section key={col} class={`column col-${col}`} data-column={col}>
              <h2>
                <Lamp kind={COLUMN_LAMPS[col]} blink={col === 'needs-you'} ringed />
                {COLUMN_NAMES[col]} <span class="count">{inCol.length}</span>
              </h2>
              {board.data !== null && inCol.length === 0 && (
                <p class="empty">{COLUMN_EMPTY[col]}</p>
              )}
              {inCol.map((c) => (
                <CardTile key={c.number} card={c} />
              ))}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function CardTile({ card: c }: { card: CardView }) {
  return (
    <a class="tablet in card" href={`#/board/${c.number}`} data-card={c.number}>
      <span class="top-row">
        <span>#{c.number}</span>
        {c.role !== null && <span class={`chip role-${c.role}`}>{c.role}</span>}
        <span class="grow" />
        {c.size !== null && <span>{c.size}</span>}
      </span>
      <span class="title">{c.title}</span>
      {c.closedAt !== null && <span class="muted">Closed {when(c.closedAt)}</span>}
    </a>
  );
}

function CardDetail({ number, shared }: { number: number; shared: Shared }) {
  const issue = useLoad(() => api.issue(number), 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');

  async function run(action: () => Promise<unknown>, said: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      toast(said);
      shared.changed();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const d: IssueDetail | null = issue.data;
  return (
    <article class="tablet rim in stack detail" aria-label={`Issue #${number}`}>
      <div class="detail-head">
        <h2>
          #{number} {d?.title ?? ''}
        </h2>
        <a class="key" href="#/board">
          Close
        </a>
      </div>
      <Status loaded={issue} />
      {d !== null && (
        <>
          <div class="meta">
            <a href={d.url} target="_blank" rel="noopener noreferrer">
              on GitHub
            </a>
            <span class="state">{d.open ? 'Open' : 'Closed'}</span>
            {d.column !== null && <span class="kind">{COLUMN_NAMES[d.column]}</span>}
            {d.kind !== 'task' && <span class="state">{d.kind}</span>}
            {d.labels.map((l) => (
              <span key={l} class="chip">
                {l}
              </span>
            ))}
          </div>
          {d.kind === 'task' && d.open && (
            <div class="actions">
              {d.column === 'to-verify' ? null : d.labels.includes('agent:ready') ? (
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() => void run(() => api.takeBack(number), 'Taken back.')}
                >
                  Take back
                </button>
              ) : (
                <button
                  type="button"
                  class="key go"
                  disabled={busy}
                  onClick={() => void run(() => api.approve(number), 'Approved for the nights.')}
                >
                  Approve for the nights
                </button>
              )}
              {d.column === 'to-verify' && (
                <>
                  <button
                    type="button"
                    class="key go"
                    disabled={busy}
                    onClick={() => void run(() => api.verified(number), 'Verified and closed.')}
                  >
                    Verified
                  </button>
                  <button
                    type="button"
                    class="key"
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
              class="actions not-fixed"
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim() !== '') {
                  void run(
                    () => api.notFixed(number, note, shared.build?.short ?? null),
                    'Sent back to the nights.',
                  );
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
              <button type="submit" class="key" disabled={busy || note.trim() === ''}>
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
                {c.by === 'producer' ? 'The producer' : 'You'}, {when(c.createdAt)}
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
