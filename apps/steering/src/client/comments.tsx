import { useRef, useState } from 'preact/hooks';
import {
  AREAS,
  HOW_BAD,
  KINDS,
  SCOPES,
  type Area,
  type HowBad,
  type Kind,
  type Scope,
} from '../shared/types';
import { KIND_WORDS } from '../shared/book';
import { api } from './api';
import { removeNotes, sourceLabel, useBasket, writeBasket } from './basket';
import type { Shared } from './app';
import { Lamp, toast, WritingLamps } from './ui';
import { Html, message, readStore, Status, useLoad, when, writeStore } from './util';

interface Draft {
  text: string;
  areas: Area[];
  where: string;
  kind: Kind;
  howBad: HowBad;
  scope: Scope;
}

const DRAFT_KEY = 'steering.draft';
const EMPTY: Draft = {
  text: '',
  areas: [],
  where: '',
  kind: 'auto',
  howBad: 'auto',
  scope: 'auto',
};

function loadDraft(): Draft {
  const raw = readStore(DRAFT_KEY);
  if (raw === null) return EMPTY;
  try {
    const d = JSON.parse(raw) as Partial<Draft>;
    return {
      text: typeof d.text === 'string' ? d.text : '',
      areas: Array.isArray(d.areas)
        ? d.areas.filter((a): a is Area => (AREAS as readonly unknown[]).includes(a))
        : [],
      where: typeof d.where === 'string' ? d.where : '',
      kind: (KINDS as readonly unknown[]).includes(d.kind) ? (d.kind as Kind) : 'auto',
      howBad: (HOW_BAD as readonly unknown[]).includes(d.howBad) ? (d.howBad as HowBad) : 'auto',
      scope: (SCOPES as readonly unknown[]).includes(d.scope) ? (d.scope as Scope) : 'auto',
    };
  } catch {
    return EMPTY;
  }
}

const HOW_BAD_TEXT: Record<HowBad, string> = {
  auto: 'auto',
  p1: 'p1 blocks play',
  p2: 'p2 noticeable',
  p3: 'p3 polish',
};
const SCOPE_TEXT: Record<Scope, string> = {
  auto: 'auto',
  'one-off': 'one-off',
  standing: 'standing (a rule from now on)',
};

export function CommentsTab({ shared }: { shared: Shared }) {
  const [draft, setDraft] = useState<Draft>(loadDraft);
  // The draft as of the last input, saved at once: an effect would run only after the next
  // paint, and a reload or a closed tab right after a keystroke would lose it.
  const latest = useRef(draft);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remarks = useLoad(api.remarks, shared.version);
  // Notes made in the Book tab: sent with this word, in one remark.
  const basket = useBasket();

  // The draft stays in the browser until a send succeeds.
  const keep = (next: Draft) => {
    latest.current = next;
    writeStore(DRAFT_KEY, next === EMPTY ? null : JSON.stringify(next));
    setDraft(next);
  };
  const set = (patch: Partial<Draft>) => {
    keep({ ...latest.current, ...patch });
  };
  const toggle = (a: Area) => {
    const areas = latest.current.areas;
    set({ areas: areas.includes(a) ? areas.filter((x) => x !== a) : [...areas, a] });
  };

  async function send(e: Event) {
    e.preventDefault();
    if (shared.build === null || (draft.text.trim() === '' && basket.length === 0)) return;
    setSending(true);
    setError(null);
    try {
      const where = draft.where.trim();
      const res = await api.sendRemark({
        text: draft.text,
        build: shared.build.short,
        areas: draft.areas,
        kind: draft.kind,
        howBad: draft.howBad,
        scope: draft.scope,
        ...(where === '' ? {} : { where }),
        ...(basket.length === 0 ? {} : { notes: basket }),
      });
      writeBasket([]);
      toast(`Sent as #${res.number}. The next session reads it.`);
      keep(EMPTY);
      shared.changed();
    } catch (err) {
      setError(message(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div class="split">
      <form class="tablet rim wide stack remark-form" onSubmit={(e) => void send(e)}>
        <h1>Leave word</h1>
        {basket.length > 0 && (
          <section class="basket stack" aria-label="From the book" data-basket={basket.length}>
            <h2>From the book ({basket.length})</h2>
            <ul class="list">
              {basket.map((n) => (
                <li key={n.id} class="basket-note" data-note={n.id}>
                  <div class="stack">
                    <p>
                      {n.kind !== 'note' && <span class="state lit">{KIND_WORDS[n.kind]} </span>}
                      {n.text}
                    </p>
                    <blockquote>{n.quote}</blockquote>
                    <p class="muted">{sourceLabel(n)}</p>
                  </div>
                  <button
                    type="button"
                    class="key"
                    aria-label={`Remove the note on ${sourceLabel(n)}`}
                    onClick={() => {
                      removeNotes([n.id]);
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <p class="muted">These go with your word, each with its quote and its source.</p>
          </section>
        )}
        <label for="word" class="muted">
          Write it all in one go. Start a part with “About the art,” and that part goes to art.
        </label>
        <textarea
          id="word"
          name="text"
          value={draft.text}
          placeholder="The jump out of the first cave feels late. About the lore, Kesh should not name the Pillar yet."
          onInput={(e) => {
            set({ text: e.currentTarget.value });
          }}
        />
        <WritingLamps length={draft.text.length} />
        <div class="chips" role="group" aria-label="Tags (optional)">
          <span class="label muted">Tags</span>
          {AREAS.map((a) => (
            <button
              type="button"
              key={a}
              class={`key toggle role-${a}`}
              aria-pressed={draft.areas.includes(a)}
              onClick={() => {
                toggle(a);
              }}
            >
              {a}
            </button>
          ))}
        </div>
        <label class="field">
          <span class="label">Where (optional)</span>
          <input
            name="where"
            value={draft.where}
            maxLength={200}
            placeholder="holding, the field’s basket"
            onInput={(e) => {
              set({ where: e.currentTarget.value });
            }}
          />
        </label>
        <details class="options">
          <summary class="label">Options</summary>
          <div class="row">
            <label class="field">
              <span class="label">Kind</span>
              <select
                value={draft.kind}
                onChange={(e) => {
                  set({ kind: e.currentTarget.value as Kind });
                }}
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label class="field">
              <span class="label">How bad</span>
              <select
                value={draft.howBad}
                onChange={(e) => {
                  set({ howBad: e.currentTarget.value as HowBad });
                }}
              >
                {HOW_BAD.map((k) => (
                  <option key={k} value={k}>
                    {HOW_BAD_TEXT[k]}
                  </option>
                ))}
              </select>
            </label>
            <label class="field">
              <span class="label">Scope</span>
              <select
                value={draft.scope}
                onChange={(e) => {
                  set({ scope: e.currentTarget.value as Scope });
                }}
              >
                {SCOPES.map((k) => (
                  <option key={k} value={k}>
                    {SCOPE_TEXT[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <div class="actions">
          {error !== null && (
            <p class="error" role="alert">
              {error} Your text is kept.
            </p>
          )}
          <span class="grow" />
          <button
            type="submit"
            class="key go"
            disabled={
              sending || shared.build === null || (draft.text.trim() === '' && basket.length === 0)
            }
          >
            {sending ? 'Sending' : 'Send word'}
          </button>
        </div>
        <p class="foot">
          Tags are yours to skip. The producer splits what you wrote and answers with every part.
        </p>
      </form>

      <section class="side">
        <h2 class="plate">Your word so far</h2>
        <Status loaded={remarks} />
        {remarks.data?.remarks.length === 0 && <p class="tablet note">Nothing yet.</p>}
        <ul class="list">
          {remarks.data?.remarks.map((r) => (
            <li key={r.number} class="tablet in card-body remark">
              <div class="meta">
                <Lamp kind={r.read ? 'glow' : 'dim'} />
                <span class={r.read ? 'state lit' : 'state'}>
                  {r.read ? 'Read' : 'Not read yet'}
                </span>
                {r.planned && <span class="state">Planned</span>}
                {r.absorbed && <span class="state">Absorbed</span>}
                <span class="grow" />
                <span>{r.build || '?'}</span>
              </div>
              <div class="meta">
                <a href={r.url} target="_blank" rel="noopener noreferrer">
                  #{r.number}
                </a>
                <span>{when(r.createdAt)}</span>
                {r.areas.map((a) => (
                  <span key={a} class={`chip role-${a}`}>
                    {a}
                  </span>
                ))}
              </div>
              <Html html={r.textHtml} />
              {r.where !== null && <p class="muted">Where: {r.where}</p>}
              {r.acks.map((a) => (
                <div key={a.createdAt} class="ack">
                  <p class="ack-head">What the producer made of it, {when(a.createdAt)}</p>
                  <Html html={a.html} />
                </div>
              ))}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
