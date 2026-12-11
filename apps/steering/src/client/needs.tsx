import { useEffect, useRef, useState } from 'preact/hooks';
import type { TicketView } from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
import { ChatPanel } from './chat';
import { Lamp, toast } from './ui';
import { Html, message, Status, useLoad, when } from './util';

export function NeedsTab({ shared, ticket }: { shared: Shared; ticket: number | null }) {
  const tickets = useLoad(api.tickets, shared.version);
  const [chat, setChat] = useState<number | null>(null);
  const list = tickets.data?.tickets ?? [];
  const open = list.filter((t) => !t.answered);
  const waiting = list.filter((t) => t.answered);
  const card = (t: TicketView) => (
    <TicketCard
      key={t.number}
      ticket={t}
      shared={shared}
      picked={t.number === (chat ?? ticket)}
      onChat={
        shared.chat === null
          ? null
          : () => {
              setChat(t.number);
            }
      }
    />
  );
  return (
    <div class={chat === null ? 'needs-wrap' : 'needs-wrap with-chat'}>
      <section class="narrow needs">
        <h1 class="plate">Needs you</h1>
        <Status loaded={tickets} />
        {tickets.data !== null && list.length === 0 && (
          <p class="tablet note">
            <Lamp kind="glow" />
            Nothing waits on you.
          </p>
        )}
        {open.map(card)}
        {waiting.length > 0 && <h2 class="plate">Answered, waiting for the next night</h2>}
        {waiting.map(card)}
      </section>
      {chat !== null && (
        <ChatPanel
          key={chat}
          issue={chat}
          shared={shared}
          onClose={() => {
            setChat(null);
          }}
        />
      )}
    </div>
  );
}

function TicketCard({
  ticket: t,
  shared,
  picked,
  onChat,
}: {
  ticket: TicketView;
  shared: Shared;
  /** The ticket the chat is about, or the one a Board card pointed to. */
  picked: boolean;
  /** Start chat; null when the server has no key for the chat. */
  onChat: (() => void) | null;
}) {
  const [text, setText] = useState('');
  const el = useRef<HTMLElement>(null);
  useEffect(() => {
    if (picked) el.current?.scrollIntoView({ block: 'nearest' });
  }, [picked]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, said: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setText('');
      toast(said);
      shared.changed();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const drop = () => {
    if (confirm(`Drop #${t.number} without an answer? What it blocks stays blocked.`)) {
      void run(() => api.drop(t.number), `Dropped #${t.number}.`);
    }
  };

  const kept = 'Kept. It waits for the night.';
  const answer = () => {
    if (text.trim() !== '') void run(() => api.answer(t.number, text), kept);
  };
  const done = () => void run(() => api.done(t.number, text), kept);
  const action = t.needs === 'action';

  return (
    <article
      ref={el}
      class={`tablet in card-body ticket ${t.answered ? 'answered' : 'rim'}${picked ? ' picked' : ''}`}
      data-ticket={t.number}
    >
      <div class="meta">
        <Lamp kind={t.answered ? 'glow' : 'ember'} blink={!t.answered} />
        <span class="kind">{action ? 'Action' : 'Answer'}</span>
        <span class="grow" />
        <a href={t.url} target="_blank" rel="noopener noreferrer">
          #{t.number}
        </a>
        <span>{when(t.createdAt)}</span>
      </div>
      <Html class="ask" html={t.askHtml} />
      {t.contextHtml !== '' && <Html class="context" html={t.contextHtml} />}
      <p class="muted">
        {t.blocks.length === 0
          ? 'Blocks nothing.'
          : t.blocks.map((b, i) => (
              <span key={b.number}>
                {i === 0 ? 'Blocks ' : ', '}
                <a href={`#/board/${b.number}`}>
                  #{b.number}
                  {b.title !== null && ` ${b.title}`}
                </a>
              </span>
            ))}
      </p>
      {t.producerHtml !== null && !t.answered && (
        <div class="ack">
          <p class="ack-head">The producer’s last word</p>
          <Html html={t.producerHtml} />
        </div>
      )}
      {t.answers.map((a) => (
        <div key={a.createdAt} class="answer">
          <p class="ack-head">You said, {when(a.createdAt)}</p>
          <Html html={a.html} />
        </div>
      ))}
      {t.answered && (
        <p class="after">
          {t.inPart
            ? 'Answered in part: the next night does what you decided, and the ticket stays open for the rest.'
            : 'The next night reads it and lets the work go on.'}
        </p>
      )}
      <form
        class="answer-form"
        onSubmit={(e) => {
          e.preventDefault();
          answer();
        }}
      >
        <textarea
          name="answer"
          rows={t.answered ? 2 : 3}
          value={text}
          placeholder={
            action
              ? 'Add a note, or leave it empty'
              : t.answered
                ? 'Add to what you said'
                : 'A line is enough'
          }
          aria-label={`Answer to #${t.number}`}
          onInput={(e) => {
            setText(e.currentTarget.value);
          }}
        />
        <div class="actions">
          {action ? (
            <>
              <button type="button" class="key go" disabled={busy} onClick={done}>
                Done
              </button>
              <button
                type="button"
                class="key"
                disabled={busy || text.trim() === ''}
                onClick={answer}
              >
                Send note
              </button>
            </>
          ) : (
            <button type="submit" class="key go" disabled={busy || text.trim() === ''}>
              Answer
            </button>
          )}
          {onChat !== null && (
            <button type="button" class="key" onClick={onChat} data-start-chat>
              Start chat
            </button>
          )}
          <button type="button" class="key" disabled={busy} onClick={drop}>
            Drop
          </button>
          {error !== null && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </form>
    </article>
  );
}
