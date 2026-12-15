/**
 * The chat beside a ticket or a task (docs/tasks/steering-chat.md): a briefing written from the
 * project's documents, follow-up questions, source chips that open the original, pictures, and
 * at the end the record David approves. The conversation lives on the server for a day; this
 * component only shows it.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type {
  ChatEvent,
  ChatMessageView,
  ChatPart,
  ChatView,
  Problem,
  SourceView,
} from '../shared/chat';
import { api, ApiFailure } from './api';
import type { Shared } from './app';
import { pictureUrl, sourceInBook, SourceSheet, wholeScale } from './source';
import { Lamp, toast } from './ui';
import { Html, message } from './util';

/** What a reply shows while it is being written: no source markers, no markdown signs. */
export function liveText(raw: string): string {
  return raw
    .replace(/\[\[[^[\]\n]*\]\]/g, '')
    .replace(/\[\[[^\]\n]*$/, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/[ \t]+([.,;:])/g, '$1');
}

/** The reply appears a few whole words at a step, never letter by letter and never fading. */
const STEP_MS = 60;
function nextStep(text: string, shown: number): number {
  let at = shown;
  // Further behind, larger steps: the text on screen never lags the stream by long.
  const words = Math.max(1, Math.ceil((text.length - shown) / 120));
  for (let w = 0; w < words && at < text.length; w++) {
    const m = /^\s*\S+\s*/.exec(text.slice(at));
    at += m === null ? text.length - at : m[0].length;
  }
  return at;
}

function Picture({
  part,
  onOpen,
  large = false,
}: {
  part: Extract<ChatPart, { kind: 'picture' }>;
  onOpen?: () => void;
  large?: boolean;
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const frame = useRef<HTMLElement>(null);
  const scale =
    size === null
      ? 1
      : large
        ? wholeScale(size.w, size.h, innerWidth - 96, innerHeight - 200)
        : wholeScale(size.w, size.h, (frame.current?.clientWidth ?? 320) - 16, 192);
  const img = (
    <img
      src={pictureUrl(part.ref, part.path)}
      alt={part.caption}
      class="pixel"
      width={size === null ? undefined : size.w * scale}
      height={size === null ? undefined : size.h * scale}
      onLoad={(e) => {
        setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
      }}
    />
  );
  return (
    <figure class="frame" data-picture={part.path} ref={frame}>
      <div class="mat">
        {onOpen === undefined ? (
          img
        ) : (
          <button type="button" class="open" onClick={onOpen} title="Open it large">
            {img}
          </button>
        )}
      </div>
      <figcaption>
        {part.caption}
        {size !== null && (
          <span class="muted"> {`${String(size.w)}×${String(size.h)}, ${String(scale)}×`}</span>
        )}
      </figcaption>
    </figure>
  );
}

function MessageView({
  m,
  onSource,
  onPicture,
}: {
  m: ChatMessageView;
  onSource: (s: SourceView) => void;
  onPicture: (p: Extract<ChatPart, { kind: 'picture' }>) => void;
}) {
  // One listener for every chip in the message's rendered text.
  const onClick = (e: MouseEvent) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('button.src');
    const source = chip === null ? undefined : m.sources[Number(chip.dataset.src)];
    if (source === undefined) return;
    if (source.picture)
      onPicture({
        kind: 'picture',
        path: source.path,
        ref: source.ref,
        caption: source.label,
        source: 0,
      });
    else onSource(source);
  };
  return (
    <div class={`msg ${m.by}`} data-by={m.by} onClick={onClick}>
      <p class="ack-head">{m.by === 'you' ? 'You' : 'The chat'}</p>
      {m.steps.length > 0 && (
        <details class="options steps">
          <summary>
            What it read: {m.steps.length} step{m.steps.length === 1 ? '' : 's'}
          </summary>
          <ul>
            {m.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
      {m.parts.map((p, i) =>
        p.kind === 'text' ? (
          <Html key={i} html={p.html} />
        ) : (
          <div key={i}>
            <Picture
              part={p}
              onOpen={() => {
                onPicture(p);
              }}
            />
            {m.sources[p.source] !== undefined && (
              <button type="button" class="src" data-src={p.source}>
                {p.path}
              </button>
            )}
          </div>
        ),
      )}
    </div>
  );
}

/** The record's text with the parts that may not be posted marked. */
function Marked({ text, problems }: { text: string; problems: Problem[] }) {
  const out: preact.ComponentChildren[] = [];
  let at = 0;
  problems.forEach((p, i) => {
    out.push(text.slice(at, p.start));
    out.push(
      <mark key={i} title={p.what}>
        {text.slice(p.start, p.end)}
      </mark>,
    );
    at = p.end;
  });
  out.push(text.slice(at));
  return <pre class="marked">{out}</pre>;
}

export function ChatPanel({
  issue,
  shared,
  onClose,
}: {
  issue: number;
  shared: Shared;
  onClose: () => void;
}) {
  const [chat, setChat] = useState<ChatView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [shown, setShown] = useState('');
  const [text, setText] = useState('');
  const [sheet, setSheet] = useState<SourceView | null>(null);
  const [large, setLarge] = useState<Extract<ChatPart, { kind: 'picture' }> | null>(null);
  const [record, setRecord] = useState<{ text: string; problems: Problem[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const stream = useRef({ raw: '', at: 0 });
  const log = useRef<HTMLDivElement>(null);
  const models = shared.chat?.models ?? [];

  const scrollDown = () => {
    const el = log.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
  };

  // The reply, a few whole words at a step.
  useEffect(() => {
    if (!writing) return undefined;
    const timer = setInterval(() => {
      const s = stream.current;
      if (s.at >= s.raw.length) return;
      s.at = nextStep(s.raw, s.at);
      setShown(liveText(s.raw.slice(0, s.at)));
      scrollDown();
    }, STEP_MS);
    return () => {
      clearInterval(timer);
    };
  }, [writing]);

  async function run(start: (on: (e: ChatEvent) => void) => Promise<void>): Promise<boolean> {
    setWriting(true);
    setError(null);
    setStatus('Starting');
    setShown('');
    stream.current = { raw: '', at: 0 };
    // An object, so the checker follows what the callback sets.
    const end = { ok: false };
    try {
      await start((e) => {
        if (e.kind === 'status') setStatus(e.text);
        else if (e.kind === 'delta') stream.current.raw += e.text;
        else if (e.kind === 'done') {
          setChat(e.chat);
          end.ok = true;
        } else {
          setError(e.message);
          if (e.chat !== null) setChat(e.chat);
        }
      });
      if (!end.ok) setError((was) => was ?? 'The reply stopped before its end; try again.');
    } catch (e) {
      setError(message(e));
    } finally {
      setWriting(false);
      setStatus(null);
      setShown('');
      // The finished reply takes the place of the words as they came: its start (a picture, the
      // first heading) is brought into view, so a long reply is read from its top.
      setTimeout(() => {
        const last = log.current?.querySelector('.msg:last-of-type');
        if (last instanceof HTMLElement && log.current !== null) {
          log.current.scrollTop = last.offsetTop;
        }
      }, 0);
    }
    return end.ok;
  }

  const begin = () => run((on) => api.chatStart(issue, on));

  // Reopened: what the server remembers. None there: the briefing starts.
  useEffect(() => {
    let live = true;
    let poll: ReturnType<typeof setTimeout> | undefined;
    const load = (): void => {
      api.chat(issue).then(
        (c) => {
          if (!live) return;
          if (c === null) {
            void begin();
            return;
          }
          setChat(c);
          setTimeout(scrollDown, 0);
          // Another page is having a reply written: look again shortly.
          if (c.busy) poll = setTimeout(load, 2000);
        },
        (e: unknown) => {
          if (!live) return;
          setError(message(e));
        },
      );
    };
    load();
    return () => {
      live = false;
      clearTimeout(poll);
    };
  }, [issue]);

  async function send() {
    const said = text.trim();
    if (said === '' || writing) return;
    setText('');
    if (!(await run((on) => api.chatSay(issue, said, on)))) setText(said);
  }

  async function act<T>(action: () => Promise<T>, then: (r: T) => void) {
    setBusy(true);
    setError(null);
    try {
      then(await action());
    } catch (e) {
      if (e instanceof ApiFailure && e.problems.length > 0) {
        setRecord((r) => (r === null ? r : { ...r, problems: e.problems }));
      }
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const waiting = writing || busy || chat?.busy === true;
  const empty = chat !== null && chat.messages.length === 0 && !writing && !chat.busy;

  return (
    <>
      <aside class="tablet rim chat stack" aria-label={`Chat on #${issue}`} data-chat={issue}>
        <div class="detail-head">
          <button type="button" class="key back" onClick={onClose}>
            Back
          </button>
          <h2>
            Chat on #{issue}
            {chat !== null && ` ${chat.title}`}
          </h2>
        </div>
        {chat !== null && (
          <div class="chat-bar">
            <label class="field">
              <span class="label">Reading</span>
              <select
                name="reading"
                value={chat.reading.key}
                disabled={waiting || chat.refs.length < 2}
                onChange={(e) => {
                  const ref = e.currentTarget.value === 'main' ? 'main' : 'session';
                  void act(() => api.chatSet(issue, { ref }), setChat);
                }}
              >
                {chat.refs.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label class="field">
              <span class="label">Model</span>
              <select
                name="chat-model"
                value={chat.model}
                disabled={waiting}
                onChange={(e) => {
                  const model = e.currentTarget.value;
                  void act(() => api.chatSet(issue, { model }), setChat);
                }}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <p class="muted cost" data-cost>
              {chat.cost === null
                ? 'Cost unknown for this model'
                : `About ${chat.cost.toFixed(2)} USD so far`}
              {chat.recorded && '. Recorded.'}
            </p>
          </div>
        )}
        <div class="chat-log" ref={log}>
          {(chat?.messages ?? []).map((m) => (
            <MessageView key={m.id} m={m} onSource={setSheet} onPicture={setLarge} />
          ))}
          {(writing || chat?.busy === true) && (
            <div class="msg chat writing" aria-live="polite">
              <p class="ack-head">
                <Lamp kind="ember" blink />
                {status ?? 'Writing'}
              </p>
              {shown !== '' && <p class="live">{shown}</p>}
            </div>
          )}
          {empty && (
            <div class="actions">
              <button type="button" class="key go" onClick={() => void begin()}>
                Start the briefing again
              </button>
            </div>
          )}
        </div>
        {error !== null && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        {record === null ? (
          <form
            class="answer-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              name="chat-text"
              rows={2}
              value={text}
              maxLength={8000}
              placeholder="Ask what you need to know"
              aria-label={`Message in the chat on #${issue}`}
              disabled={chat === null || chat.messages.length === 0 || chat.left <= 0}
              onInput={(e) => {
                setText(e.currentTarget.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <p class="muted">This chat stays here. Only the record you approve is posted.</p>
            <div class="actions">
              <button type="submit" class="key go" disabled={waiting || text.trim() === ''}>
                Send
              </button>
              <button
                type="button"
                class="key"
                disabled={waiting || chat === null || chat.messages.length === 0}
                onClick={() =>
                  void act(
                    () => api.chatDraft(issue),
                    (d) => {
                      setRecord(d);
                    },
                  )
                }
              >
                {busy ? 'Drafting' : 'Close and record'}
              </button>
              <button type="button" class="key" onClick={onClose}>
                Close without recording
              </button>
              {chat !== null && chat.left <= 5 && (
                <span class="muted">
                  {chat.left} message{chat.left === 1 ? '' : 's'} left
                </span>
              )}
            </div>
          </form>
        ) : (
          <form
            class="answer-form record"
            onSubmit={(e) => {
              e.preventDefault();
              void act(
                () => api.chatPost(issue, record.text),
                () => {
                  toast(`Posted on #${issue}. The next session reads it.`);
                  shared.changed();
                  onClose();
                },
              );
            }}
          >
            <p class="ack-head">The record: your answer on #{issue}. Edit it, then post.</p>
            <textarea
              name="record"
              rows={10}
              value={record.text}
              maxLength={10000}
              aria-label={`The record for #${issue}`}
              onInput={(e) => {
                const value = e.currentTarget.value;
                setRecord({ text: value, problems: [] });
                void api.chatCheck(value).then(
                  ({ problems }) => {
                    setRecord((r) => (r !== null && r.text === value ? { ...r, problems } : r));
                  },
                  () => undefined,
                );
              }}
            />
            {record.problems.length > 0 && (
              <div class="not-public" role="alert">
                <p class="error">
                  The repo is public. Remove what is marked:{' '}
                  {[...new Set(record.problems.map((p) => p.what))].join(', ')}.
                </p>
                <Marked text={record.text} problems={record.problems} />
              </div>
            )}
            <div class="actions">
              <button
                type="submit"
                class="key go"
                disabled={busy || record.text.trim() === '' || record.problems.length > 0}
              >
                Post
              </button>
              <button
                type="button"
                class="key"
                disabled={busy}
                onClick={() => {
                  setRecord(null);
                  setError(null);
                }}
              >
                Back to the chat
              </button>
              <button type="button" class="key" onClick={onClose}>
                Close without recording
              </button>
            </div>
          </form>
        )}
      </aside>
      {/* Beside the panel, not in it: the panel is its own stacking context, under the header. */}
      {sheet !== null && (
        <SourceSheet
          source={sheet}
          onClose={() => {
            setSheet(null);
          }}
        />
      )}
      {large !== null && (
        <div class="tablet rim sheet large stack" data-large>
          <div class="detail-head">
            <h2>{large.path.split('/').pop()}</h2>
            <a
              class="key"
              href={sourceInBook({ path: large.path, heading: [], line: null, picture: true })}
              data-open-in-book
            >
              Open in Book
            </a>
            <button
              type="button"
              class="key"
              onClick={() => {
                setLarge(null);
              }}
            >
              Close
            </button>
          </div>
          <Picture part={large} large />
          <p class="muted sheet-path">{large.path}</p>
        </div>
      )}
    </>
  );
}
