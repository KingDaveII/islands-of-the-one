import { useState } from 'preact/hooks';
import type { TicketView } from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
import { Html, message, Status, useLoad, when } from './util';

export function NeedsTab({ shared }: { shared: Shared }) {
  const tickets = useLoad(api.tickets, shared.version);
  const list = tickets.data?.tickets ?? [];
  const open = list.filter((t) => !t.answered);
  const waiting = list.filter((t) => t.answered);
  return (
    <section class="needs">
      <Status loaded={tickets} />
      {tickets.data !== null && list.length === 0 && <p class="muted">Nothing waits on you.</p>}
      {open.map((t) => (
        <TicketCard key={t.number} ticket={t} shared={shared} />
      ))}
      {waiting.length > 0 && <h2>Answered, waiting for the next night</h2>}
      {waiting.map((t) => (
        <TicketCard key={t.number} ticket={t} shared={shared} />
      ))}
    </section>
  );
}

function TicketCard({ ticket: t, shared }: { ticket: TicketView; shared: Shared }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setText('');
      shared.changed();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const drop = () => {
    if (confirm(`Drop #${t.number} without an answer? What it blocks stays blocked.`)) {
      void run(() => api.drop(t.number));
    }
  };

  return (
    <article class={`panel ticket ${t.answered ? 'answered' : ''}`} data-ticket={t.number}>
      <div class="meta">
        <a href={t.url} target="_blank" rel="noopener noreferrer">
          #{t.number}
        </a>
        <span>{when(t.createdAt)}</span>
        <span class={`state needs-${t.needs}`}>{t.needs === 'action' ? 'action' : 'answer'}</span>
        {t.answered && <span class="state read">waiting for the next night</span>}
      </div>
      <Html class="ask" html={t.askHtml} />
      {t.contextHtml !== '' && <Html class="context" html={t.contextHtml} />}
      {t.blocks.length > 0 && (
        <p class="blocks">
          Blocks:{' '}
          {t.blocks.map((b, i) => (
            <span key={b.number}>
              {i > 0 && ', '}
              <a href={`#/board/${b.number}`}>
                #{b.number}
                {b.title !== null && ` ${b.title}`}
              </a>
            </span>
          ))}
        </p>
      )}
      {t.producerHtml !== null && !t.answered && (
        <div class="ack">
          <p class="ack-head">The producer’s last word</p>
          <Html html={t.producerHtml} />
        </div>
      )}
      {t.answers.map((a) => (
        <div key={a.createdAt} class="answer">
          <p class="ack-head">Your answer · {when(a.createdAt)}</p>
          <Html html={a.html} />
        </div>
      ))}
      <form
        class="answer-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() !== '') void run(() => api.answer(t.number, text));
        }}
      >
        <textarea
          name="answer"
          rows={t.answered ? 2 : 3}
          value={text}
          placeholder={
            t.needs === 'action'
              ? 'A note (optional for Done)'
              : t.answered
                ? 'Add to your answer'
                : 'Your answer'
          }
          aria-label={`Answer to #${t.number}`}
          onInput={(e) => {
            setText(e.currentTarget.value);
          }}
        />
        <div class="actions">
          <button type="submit" class="primary" disabled={busy || text.trim() === ''}>
            Send
          </button>
          {t.needs === 'action' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => api.done(t.number, text))}
            >
              Done
            </button>
          )}
          <button type="button" class="quiet" disabled={busy} onClick={drop}>
            Drop
          </button>
          {error !== null && (
            <span class="error" role="alert">
              {error}
            </span>
          )}
        </div>
      </form>
    </article>
  );
}
