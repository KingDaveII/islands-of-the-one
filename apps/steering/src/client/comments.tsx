import { useRef, useState } from 'preact/hooks';
import {
  AREAS,
  HOW_BAD,
  KINDS,
  SCOPES,
  type Area,
  type CreatedResponse,
  type HowBad,
  type Kind,
  type Scope,
} from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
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
  const [sent, setSent] = useState<CreatedResponse | null>(null);
  const remarks = useLoad(api.remarks, shared.version);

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
    if (shared.build === null || draft.text.trim() === '') return;
    setSending(true);
    setError(null);
    setSent(null);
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
      });
      setSent(res);
      keep(EMPTY);
      shared.changed();
    } catch (err) {
      setError(message(err));
    } finally {
      setSending(false);
    }
  }

  const builds = shared.builds;
  return (
    <section class="comments">
      <form class="panel remark-form" onSubmit={(e) => void send(e)}>
        <label class="field">
          <span>Build</span>
          <select
            name="build"
            value={shared.build?.sha ?? ''}
            disabled={builds === null}
            onChange={(e) => {
              shared.pickBuild(e.currentTarget.value);
            }}
          >
            {(builds ?? []).map((b) => (
              <option key={b.sha} value={b.sha}>
                {b.short} · {when(b.date)} · {b.title}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span>Your remarks</span>
          <textarea
            name="text"
            rows={9}
            value={draft.text}
            placeholder="Write freely, as many things as you like."
            onInput={(e) => {
              set({ text: e.currentTarget.value });
            }}
          />
        </label>
        <p class="hint">
          You can route in the text: “About the art, …”, “lore: …”. The producer splits it into
          points.
        </p>
        <div class="chips" role="group" aria-label="Areas (optional)">
          <span class="muted">Areas</span>
          {AREAS.map((a) => (
            <button
              type="button"
              key={a}
              class={`chip role-${a}`}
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
          <span>Where (optional)</span>
          <input
            name="where"
            value={draft.where}
            maxLength={200}
            placeholder="holding, the field's basket"
            onInput={(e) => {
              set({ where: e.currentTarget.value });
            }}
          />
        </label>
        <details class="options">
          <summary>Options</summary>
          <div class="row">
            <label class="field">
              <span>Kind</span>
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
              <span>How bad</span>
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
              <span>Scope</span>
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
          <button
            type="submit"
            class="primary"
            disabled={sending || shared.build === null || draft.text.trim() === ''}
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
          {sent !== null && (
            <span class="ok" role="status">
              Sent as{' '}
              <a href={sent.url} target="_blank" rel="noopener noreferrer">
                #{sent.number}
              </a>
              .
            </span>
          )}
          {error !== null && (
            <span class="error" role="alert">
              {error} Your text is kept.
            </span>
          )}
        </div>
      </form>

      <h2>Your remarks</h2>
      <Status loaded={remarks} />
      {remarks.data?.remarks.length === 0 && <p class="muted">None yet.</p>}
      <ul class="list">
        {remarks.data?.remarks.map((r) => (
          <li key={r.number} class="panel remark">
            <div class="meta">
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                #{r.number}
              </a>
              <span>{when(r.createdAt)}</span>
              <span>
                build <code>{r.build || '?'}</code>
              </span>
              <span class={r.read ? 'state read' : 'state new'}>
                {r.read ? 'read' : 'not read yet'}
              </span>
              {r.planned && <span class="state">planned</span>}
              {r.absorbed && <span class="state">absorbed</span>}
              {r.areas.map((a) => (
                <span key={a} class={`chip small role-${a}`}>
                  {a}
                </span>
              ))}
            </div>
            <Html html={r.textHtml} />
            {r.where !== null && <p class="muted">Where: {r.where}</p>}
            {r.acks.map((a) => (
              <div key={a.createdAt} class="ack">
                <p class="ack-head">What the producer made of it · {when(a.createdAt)}</p>
                <Html html={a.html} />
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
