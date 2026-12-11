import { useState } from 'preact/hooks';
import {
  COLUMNS,
  ROLES,
  type CardView,
  type Column,
  type IssueDetail,
  DEFAULT_MODEL,
  type Role,
} from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
import { ChatPanel } from './chat';
import { ModelSelect, PinMark } from './parts';
import { setSaid } from './steer';
import { Lamp, toast, type LampKind } from './ui';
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
  tonight: 'Nothing claimed. The next session picks from Ready.',
  'to-verify': 'Nothing waits on your eyes.',
  ready: 'Nothing approved.',
  backlog: 'Empty.',
  closed: 'Nothing closed lately.',
};

type Filter = Role | 'all' | 'none';

/** A card's pin: on main, or pending (pinned or unpinned once the pending change lands). */
type PinState = 'pinned' | 'pinning' | 'unpinning' | null;

function pinState(n: number, pins: number[], pending: number[] | null): PinState {
  const now = pins.includes(n);
  const next = pending === null ? now : pending.includes(n);
  if (now && next) return 'pinned';
  if (!now && next) return 'pinning';
  if (now && !next) return 'unpinning';
  return null;
}

export function BoardTab({ shared, card }: { shared: Shared; card: number | null }) {
  const board = useLoad(api.board, shared.version);
  const [filter, setFilter] = useState<Filter>('all');
  const pins = board.data?.pins ?? [];
  const pendingPins = board.data?.pendingPins ?? null;
  const cards = (board.data?.cards ?? []).filter(
    (c) => filter === 'all' || (filter === 'none' ? c.role === null : c.role === filter),
  );
  return (
    <section class="stack board">
      <div class="board-head">
        <h1 class="plate">Board</h1>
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
        <CardDetail
          key={`${card}:${shared.version}`}
          number={card}
          shared={shared}
          pin={board.data === null ? undefined : pinState(card, pins, pendingPins)}
        />
      )}
      <Status loaded={board} />
      <div class="columns">
        {COLUMNS.map((col) => {
          const inCol = cards.filter((c) => c.column === col);
          return (
            <section key={col} class={`column col-${col}`} data-column={col}>
              <h2 class="plate">
                <Lamp kind={COLUMN_LAMPS[col]} blink={col === 'needs-you'} ringed />
                {COLUMN_NAMES[col]} <span class="count">{inCol.length}</span>
              </h2>
              {board.data !== null && inCol.length === 0 && (
                <p class="empty plate">{COLUMN_EMPTY[col]}</p>
              )}
              {inCol.map((c) => (
                <CardTile key={c.number} card={c} pin={pinState(c.number, pins, pendingPins)} />
              ))}
            </section>
          );
        })}
      </div>
    </section>
  );
}

const PIN_WORDS: Record<NonNullable<PinState>, string> = {
  pinned: 'pinned',
  pinning: 'pin pending',
  unpinning: 'unpin pending',
};

function CardTile({ card: c, pin }: { card: CardView; pin: PinState }) {
  return (
    <a class="tablet in card" href={`#/board/${c.number}`} data-card={c.number}>
      <span class="top-row">
        {pin !== null && (
          <span class="pinned" title={PIN_WORDS[pin]} data-pin={pin}>
            <PinMark pending={pin !== 'pinned'} />
            <span class="sr">{PIN_WORDS[pin]}</span>
          </span>
        )}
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

function CardDetail({
  number,
  shared,
  pin,
}: {
  number: number;
  shared: Shared;
  pin: PinState | undefined;
}) {
  const issue = useLoad(() => api.issue(number), 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [chat, setChat] = useState(false);
  const [word, setWord] = useState('');

  async function run<T>(action: () => Promise<T>, said: string | ((r: T) => string)) {
    setBusy(true);
    setError(null);
    try {
      const r = await action();
      toast(typeof said === 'string' ? said : said(r));
      shared.changed();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const d: IssueDetail | null = issue.data;
  return (
    <div class={chat ? 'needs-wrap with-chat' : 'needs-wrap'}>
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
            {d.column === 'needs-you' && d.open && (
              <div class="ack waits" data-waits>
                {d.ticket !== null ? (
                  <>
                    <p class="ack-head">It waits on your answer to #{d.ticket.number}</p>
                    <Html class="ask" html={d.ticket.askHtml} />
                    <div class="actions">
                      <a class="key go" href={`#/needs/${d.ticket.number}`}>
                        Go to the ticket
                      </a>
                    </div>
                  </>
                ) : (
                  <form
                    class="answer-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (word.trim() !== '') {
                        void run(() => api.say(number, word), 'Kept. The next session reads it.');
                      }
                    }}
                  >
                    <p class="ack-head">No ticket yet; the next session files one.</p>
                    <textarea
                      name="say"
                      rows={2}
                      value={word}
                      maxLength={10000}
                      placeholder="Say something about it now, if you like"
                      aria-label={`Say something on #${number}`}
                      onInput={(e) => {
                        setWord(e.currentTarget.value);
                      }}
                    />
                    <div class="actions">
                      <button type="submit" class="key" disabled={busy || word.trim() === ''}>
                        Say something
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {d.kind !== 'remark' && d.open && shared.chat !== null && !chat && (
              <div class="actions">
                <button
                  type="button"
                  class="key"
                  data-start-chat
                  onClick={() => {
                    setChat(true);
                  }}
                >
                  Start chat
                </button>
              </div>
            )}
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
                {pin !== undefined && (
                  <button
                    type="button"
                    class="key"
                    disabled={busy}
                    onClick={() => {
                      const pinned = pin === 'pinned' || pin === 'pinning';
                      void run(
                        () => api.set([{ kind: pinned ? 'unpin' : 'pin', issue: number }]),
                        (r) =>
                          r.outcome === 'withdrawn'
                            ? setSaid(r)
                            : `${pinned ? 'Unpin' : 'Pin'}: ${setSaid(r)}`,
                      );
                    }}
                  >
                    {pin === 'pinned' || pin === 'pinning' ? 'Unpin' : 'Pin'}
                  </button>
                )}
                {pin != null && pin !== 'pinned' && <span class="muted">{PIN_WORDS[pin]}</span>}
                <label class="field card-model">
                  <span class="label">Model</span>
                  <ModelSelect
                    name="model"
                    label="Model for this task"
                    value={d.model ?? DEFAULT_MODEL}
                    choices={d.modelChoices}
                    disabled={busy}
                    onPick={(model) =>
                      void run(
                        () => api.setModel(number, model),
                        model === DEFAULT_MODEL
                          ? 'Its model is as usual again.'
                          : `This task runs on ${model}.`,
                      )
                    }
                  />
                </label>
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
      {chat && (
        <ChatPanel
          issue={number}
          shared={shared}
          onClose={() => {
            setChat(false);
          }}
        />
      )}
    </div>
  );
}
