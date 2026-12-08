import { useEffect, useState } from 'preact/hooks';
import { api } from './api';
import {
  AGENTS,
  type ChangeRow,
  type CheckView,
  type ChecksState,
  type NightlyPrView,
  type NightSettings,
  type NightsResponse,
  type PendingView,
  type PixelLabView,
  type PreviewResponse,
  type SteerEdit,
  type TakenView,
} from '../shared/types';
import type { Shared } from './app';
import { mergeEdits, project, setSaid, type Dial } from './steer';
import { Lamp, toast, type LampKind } from './ui';
import { Html, message, Status, useLoad, when } from './util';

const CHECKS: Record<ChecksState, [string, LampKind]> = {
  success: ['checks passed', 'glow'],
  failure: ['checks failed', 'ember'],
  pending: ['checks running', 'ember'],
  unknown: ['checks unknown', 'dim'],
};

const RUN_LAMPS: Record<CheckView['state'], LampKind> = {
  success: 'glow',
  failure: 'ember',
  pending: 'ember',
  skipped: 'dim',
};

/** A write from a panel: busy while it runs, its error kept where it happened. */
function useAction(shared: Shared) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>, said: string | ((r: never) => string)) {
    setBusy(true);
    setError(null);
    try {
      const r = await action();
      toast(typeof said === 'string' ? said : said(r as never));
      shared.changed();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

const ordinal = (n: number): string => {
  const ends: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };
  return `${String(n)}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (ends[n % 10] ?? 'th')}`;
};

const hhmm = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

export function NightsTab({ shared }: { shared: Shared }) {
  const nights = useLoad(api.nights, shared.version);
  const [draft, setDraft] = useState<SteerEdit[]>([]);
  const n = nights.data;
  const s = n?.settings ?? null;
  const config = n?.config ?? null;
  const pending = n?.pending ?? null;

  // The dial as it will be once the pending change lands; the draft is made on top of it.
  const base: Dial | null =
    config === null
      ? null
      : project(
          { rolesDisabled: config.rolesDisabled, pins: config.pins, floor: config.floor },
          pending?.edits ?? [],
        );
  const shown = base === null ? null : project(base, draft);

  /** Adds an edit to the draft; one that only undoes the draft leaves it out. */
  function edit(e: SteerEdit) {
    if (base === null) return;
    const next = mergeEdits(draft, [e]).filter(
      (x) => JSON.stringify(project(base, [x])) !== JSON.stringify(base),
    );
    setDraft(next);
  }

  return (
    <section class="stack nights">
      <Status loaded={nights} />
      {n !== null && (
        <>
          <div class="split">
            <div class="tablet rim wide stack tonight">
              <h1>Tonight</h1>
              {s === null ? (
                <p class="error" role="alert">
                  {n.settingsError ?? 'No settings.'}
                </p>
              ) : (
                <Resolved settings={s} />
              )}
              {pending?.settings != null && (
                <p class="meta pending-line">
                  <Lamp kind="ember" />
                  <span>Once #{pending.number} lands:</span>
                  <span class="lit">{summary(pending.settings)}</span>
                </p>
              )}
              {s !== null && s.skip && (
                <p class="meta">
                  <Lamp kind="ember" blink />
                  <span>skip_tonight is on: the night writes one line and stops.</span>
                </p>
              )}
              {config !== null && base !== null && shown !== null && (
                <>
                  <WhoWorks
                    tonight={config.tonightRoles}
                    main={config.rolesDisabled}
                    base={base.rolesDisabled}
                    shown={shown.rolesDisabled}
                    onEdit={edit}
                  />
                  <Pins main={config.pins} base={base.pins} shown={shown.pins} onEdit={edit} />
                </>
              )}
              <Meter p={n.pixellab} floor={shown?.floor ?? n.pixellab.floor} />
              {base !== null && <FloorEditor floor={base.floor} onEdit={edit} />}
              {n.fire.available && <RunOnceMore fire={n.fire} shared={shared} />}
              <p class="foot">
                From <code>steering/config.json</code> on main, read with{' '}
                <code>scripts/steer-resolve.mjs</code>. The cloud environment may clamp these.
              </p>
            </div>
            <div class="side">
              <ChangeCard
                n={n}
                draft={draft}
                shared={shared}
                onSet={() => {
                  setDraft([]);
                }}
                onClear={() => {
                  setDraft([]);
                }}
              />
              {n.prs.map((pr) => (
                <NightlyCard key={`${String(pr.number)}:${pr.headSha}`} pr={pr} shared={shared} />
              ))}
              {n.taken.map((t) => (
                <TakenCard key={t.number} t={t} />
              ))}
              {n.prs.length === 0 && n.taken.length === 0 && (
                <article class="tablet stack pr">
                  <h2>The night’s work</h2>
                  <p class="muted">No nightly PR is open.</p>
                </article>
              )}
            </div>
          </div>
          <article class="tablet stack report">
            {n.report === null ? (
              <p class="muted">No report on main yet.</p>
            ) : (
              <>
                <p class="meta">
                  <a href={n.report.url} target="_blank" rel="noopener noreferrer">
                    docs/reports/{n.report.name}
                  </a>
                </p>
                <Html html={n.report.html} />
              </>
            )}
          </article>
        </>
      )}
    </section>
  );
}

function summary(s: NightSettings): string {
  if (s.skip) return 'skipped';
  return `${s.preset}, ${String(s.max_tasks)} tasks, ${String(s.wall_minutes)} minutes, cap ${String(s.pixellab_night_cap)}, ${s.roles.length === 0 ? 'nobody' : s.roles.join(', ')}`;
}

/** What tonight resolves to on main, read-only. */
function Resolved({ settings: s }: { settings: NightSettings }) {
  return (
    <>
      {s.error !== undefined && (
        <p class="error" role="alert">
          steering/config.json is broken, so the night runs the safe fallback: {s.error}
        </p>
      )}
      <p class="meta">
        <Lamp kind={s.skip ? 'ember' : 'glow'} />
        <span class="lit">{s.skip ? 'skipped' : s.preset}</span>
        <span>
          {s.night}, {s.weekday}
        </span>
        <span>from {s.source.replace('_', ' ')}</span>
      </p>
      <div class="numbers">
        <div>
          <div class="n">{s.max_tasks}</div>
          <div class="muted">tasks at most</div>
        </div>
        <div>
          <div class="n">{s.wall_minutes}</div>
          <div class="muted">minutes</div>
        </div>
        <div>
          <div class="n">{s.pixellab_night_cap}</div>
          <div class="muted">PixelLab cap</div>
        </div>
      </div>
      {s.note !== undefined && (
        <dl class="settings">
          <dt>Note</dt>
          <dd>{s.note}</dd>
        </dl>
      )}
    </>
  );
}

function WhoWorks(props: {
  tonight: string[];
  main: string[];
  base: string[];
  shown: string[];
  onEdit: (e: SteerEdit) => void;
}) {
  return (
    <div class="stack who">
      <h2 class="muted">Who works</h2>
      <ul class="rows">
        {AGENTS.map((role) => {
          const paused = props.shown.includes(role);
          const state = paused
            ? 'paused for every night'
            : props.tonight.includes(role)
              ? 'works tonight'
              : 'not in tonight’s preset';
          const changed =
            paused !== props.base.includes(role)
              ? 'not set yet'
              : paused !== props.main.includes(role)
                ? 'pending'
                : null;
          return (
            <li key={role} data-role={role}>
              <span class={paused ? 'chip' : props.tonight.includes(role) ? 'chip lit' : 'chip'}>
                {role}
              </span>
              <span class="what">
                {state}
                {changed !== null && <span class="changed"> ({changed})</span>}
              </span>
              <button
                type="button"
                class="key"
                onClick={() => {
                  props.onEdit({ kind: paused ? 'resume-role' : 'pause-role', role });
                }}
              >
                {paused ? 'Bring back' : 'Pause'}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Pins(props: {
  main: number[];
  base: number[];
  shown: number[];
  onEdit: (e: SteerEdit) => void;
}) {
  const gone = props.base.filter((p) => !props.shown.includes(p));
  return (
    <div class="stack pins">
      <h2 class="muted">Pins</h2>
      {props.shown.length === 0 && gone.length === 0 ? (
        <p class="muted">Nothing pinned. Pin a task from its card on the Board.</p>
      ) : (
        <ol class="rows">
          {props.shown.map((p) => {
            const changed = !props.base.includes(p)
              ? 'not set yet'
              : !props.main.includes(p)
                ? 'pending'
                : null;
            return (
              <li key={p} data-pin={p}>
                <PinMark />
                <a href={`#/board/${String(p)}`}>#{p}</a>
                <span class="what">
                  {changed !== null && <span class="changed">({changed})</span>}
                </span>
                <button
                  type="button"
                  class="key"
                  onClick={() => {
                    props.onEdit({ kind: 'unpin', issue: p });
                  }}
                >
                  Unpin
                </button>
              </li>
            );
          })}
          {gone.map((p) => (
            <li key={p} data-pin={p} class="gone">
              <a href={`#/board/${String(p)}`}>#{p}</a>
              <span class="what changed">unpinned (not set yet)</span>
              <button
                type="button"
                class="key"
                onClick={() => {
                  props.onEdit({ kind: 'pin', issue: p });
                }}
              >
                Pin again
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The small pin mark, as on the Board's cards. */
export function PinMark({ pending = false }: { pending?: boolean }) {
  return (
    <svg
      class={pending ? 'pin pending' : 'pin'}
      aria-hidden="true"
      viewBox="0 0 6 8"
      shape-rendering="crispEdges"
    >
      <rect class="p1" x="1" y="0" width="4" height="1" />
      <rect class="p2" x="1" y="1" width="4" height="3" />
      <rect class="p1" x="0" y="4" width="6" height="1" />
      <rect class="p3" x="2" y="5" width="2" height="1" />
      <rect class="p3" x="2" y="6" width="1" height="2" />
    </svg>
  );
}

/** One row of cells: the floor as ember, what is left as amber, what is spent dark. */
function Meter({ p, floor }: { p: PixelLabView; floor: number }) {
  const renews =
    p.anchorDay === null || p.daysLeft === null
      ? ''
      : ` Renews on the ${ordinal(p.anchorDay)}, ${p.daysLeft === 0 ? 'today' : `in ${String(p.daysLeft)} day${p.daysLeft === 1 ? '' : 's'}`}.`;
  const b = p.balance;
  const CELLS = 20;
  const per = b === null || b.total <= 0 ? 0 : b.total / CELLS;
  const floorCells =
    per === 0 || floor <= 0 ? 0 : Math.min(CELLS, Math.max(1, Math.round(floor / per)));
  const left = per === 0 || b === null ? 0 : Math.min(CELLS, Math.round(b.generations / per));
  return (
    <div class="pixellab">
      <div class="meter-head">
        <span>PixelLab</span>
        <span>
          {b === null ? 'balance unknown' : `${String(b.generations)} of ${String(b.total)} left`}
        </span>
      </div>
      {b !== null && per > 0 && (
        <div
          class="meter"
          role="img"
          aria-label={`${String(b.generations)} of ${String(b.total)} generations left, ${String(floor)} kept back`}
        >
          {Array.from({ length: CELLS }, (_, i) => (
            <span key={i} class={i < floorCells ? 'ember' : i < left ? 'amber' : undefined} />
          ))}
        </div>
      )}
      <p class="muted">
        {b === null
          ? `${String(floor)} generations are kept back as the floor.`
          : `The ember cell${floorCells > 1 ? 's are' : ' is'} the ${String(floor)} kept for you.`}
        {renews}
      </p>
    </div>
  );
}

function FloorEditor({ floor, onEdit }: { floor: number; onEdit: (e: SteerEdit) => void }) {
  const [value, setValue] = useState(String(floor));
  useEffect(() => {
    setValue(String(floor));
  }, [floor]);
  const v = Number(value);
  const ok = /^\d{1,6}$/.test(value.trim()) && v <= 100_000;
  return (
    <details class="options floor">
      <summary>Change the floor</summary>
      <form
        class="actions"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onEdit({ kind: 'floor', value: v });
        }}
      >
        <label class="field">
          <span>Generations kept back (paid PixelLab calls stop at or below it)</span>
          <input
            name="floor"
            inputMode="numeric"
            value={value}
            onInput={(e) => {
              setValue(e.currentTarget.value);
            }}
          />
        </label>
        <button type="submit" class="key" disabled={!ok || v === floor}>
          Add to the change
        </button>
      </form>
    </details>
  );
}

function RunOnceMore({ fire, shared }: { fire: NightsResponse['fire']; shared: Shared }) {
  const { busy, error, run } = useAction(shared);
  const waiting = fire.nextAt !== null && Date.parse(fire.nextAt) > Date.now();
  return (
    <div class="stack once-more">
      <div class="actions">
        <button
          type="button"
          class="key go"
          disabled={busy || waiting}
          onClick={() => {
            if (
              confirm(
                'Run once more now? A second run uses tonight’s settings again, starts only once the night’s earlier PR is merged or closed, and makes no paid PixelLab call.',
              )
            ) {
              void run(() => api.runOnceMore(), 'A run is starting. Its work lands here.');
            }
          }}
        >
          Run once more now
        </button>
      </div>
      {fire.lastAt !== null && fire.nextAt !== null && (
        <p class="muted">
          Started at {hhmm(fire.lastAt)}. Once more from {hhmm(fire.nextAt)}.
        </p>
      )}
      {error !== null && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ChangeTable({ rows }: { rows: ChangeRow[] }) {
  return (
    <table class="changes">
      <thead>
        <tr>
          <th>Setting</th>
          <th>On main</th>
          <th>With it</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.field}>
            <td>{r.field}</td>
            <td>{r.old}</td>
            <td class="lit">{r.new}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Checks({ runs }: { runs: CheckView[] | null }) {
  if (runs === null || runs.length === 0) return null;
  return (
    <ul class="checks">
      {runs.map((r) => (
        <li key={r.name}>
          <Lamp kind={RUN_LAMPS[r.state]} blink={r.state === 'pending'} />
          {r.url === '' ? (
            r.name
          ) : (
            <a href={r.url} target="_blank" rel="noopener noreferrer">
              {r.name}
            </a>
          )}
          <span class="muted">{r.state === 'success' ? 'passed' : r.state}</span>
        </li>
      ))}
    </ul>
  );
}

/** The change: what is pending, what landed, and the draft with its Set. */
function ChangeCard(props: {
  n: NightsResponse;
  draft: SteerEdit[];
  shared: Shared;
  onSet: () => void;
  onClear: () => void;
}) {
  const { n, draft, shared } = props;
  const { busy, error, run } = useAction(shared);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const key = JSON.stringify(draft);
  useEffect(() => {
    if (draft.length === 0) {
      setPreview(null);
      return;
    }
    let live = true;
    api.preview(draft).then(
      (p) => {
        if (live) {
          setPreview(p);
          setPreviewError(null);
        }
      },
      (e: unknown) => {
        if (live) setPreviewError(message(e));
      },
    );
    return () => {
      live = false;
    };
    // Only when the draft or the data underneath changes.
  }, [key, shared.version]);

  const pending = n.pending;
  async function set(edits: SteerEdit[]) {
    if (
      edits.some((e) => e.kind === 'floor') &&
      !confirm(
        'Change the PixelLab floor? It holds for every night and every session until you change it again.',
      )
    ) {
      return;
    }
    const ok = await run(() => api.set(edits), setSaid);
    if (ok) props.onSet();
  }

  return (
    <article class="tablet stack change" aria-label="The change">
      <h2>The change</h2>
      {n.applied !== null && (
        <p class="meta in">
          <Lamp kind="glow" />
          <span>
            Set. The settings on main are the new ones (
            <a href={n.applied.url} target="_blank" rel="noopener noreferrer">
              #{n.applied.number}
            </a>
            ).
          </span>
        </p>
      )}
      {pending !== null && <PendingBlock p={pending} busy={busy} run={run} />}
      {draft.length > 0 ? (
        <div class="stack draft">
          <p class="label">Not set yet</p>
          {previewError !== null && (
            <p class="error" role="alert">
              {previewError}
            </p>
          )}
          {preview !== null && preview.rows.length > 0 && <ChangeTable rows={preview.rows} />}
          {preview?.settings != null && (
            <p class="muted">Tonight with it: {summary(preview.settings)}.</p>
          )}
          {preview?.error != null && (
            <p class="error" role="alert">
              The resolver would refuse this, so it cannot be set: {preview.error}
            </p>
          )}
          <div class="actions">
            <button
              type="button"
              class="key go"
              disabled={busy || preview === null || preview.error !== null}
              onClick={() => void set(draft)}
            >
              {pending === null ? 'Set' : 'Set, with the pending change'}
            </button>
            <button type="button" class="key" disabled={busy} onClick={props.onClear}>
              Clear
            </button>
          </div>
          <p class="muted">Set opens a pull request; it lands once the checks pass.</p>
        </div>
      ) : (
        pending === null &&
        n.applied === null && (
          <p class="muted">
            Nothing waits. Pause a role, unpin a task or change the floor, then Set.
          </p>
        )
      )}
      {error !== null && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

function PendingBlock({
  p,
  busy,
  run,
}: {
  p: PendingView;
  busy: boolean;
  run: (action: () => Promise<unknown>, said: string) => Promise<boolean>;
}) {
  return (
    <div class="stack pending" data-state={p.state}>
      <p class="meta">
        <Lamp kind="ember" blink={p.state === 'waiting'} />
        <span class="state">Pending</span>
        <a href={p.url} target="_blank" rel="noopener noreferrer">
          #{p.number}
        </a>
      </p>
      {p.rows.length > 0 && <ChangeTable rows={p.rows} />}
      {p.state === 'waiting' && <p>Waits for the checks, usually under ten minutes.</p>}
      {p.state === 'failed' && (
        <p class="error" role="alert">
          <span>
            A check failed, so it does not land.{' '}
            <a href={`${p.url}/checks`} target="_blank" rel="noopener noreferrer">
              See it on GitHub
            </a>
            , or withdraw it.
          </span>
        </p>
      )}
      {p.state === 'manual' && (
        <p class="error" role="alert">
          <span>
            Allow auto-merge is off in the repository settings. The PR stays open:{' '}
            <a href={p.url} target="_blank" rel="noopener noreferrer">
              merge it by hand
            </a>
            .
          </span>
        </p>
      )}
      {p.state === 'conflict' && (
        <p class="error" role="alert">
          steering/config.json changed on main since. Rebuild makes the change again on top of it.
        </p>
      )}
      {p.late && p.state !== 'conflict' && (
        <p class="meta">
          <Lamp kind="ember" />
          <span>May not land before tonight’s run (it reads main at 02:07).</span>
        </p>
      )}
      <Checks runs={p.checkRuns} />
      <div class="actions">
        {p.state === 'conflict' && (
          <button
            type="button"
            class="key"
            disabled={busy}
            onClick={() => void run(() => api.set([]), 'Rebuilt on top of main.')}
          >
            Rebuild
          </button>
        )}
        <button
          type="button"
          class="key"
          disabled={busy}
          onClick={() => {
            if (confirm(`Withdraw the pending change #${String(p.number)}? Nothing of it lands.`)) {
              void run(() => api.withdraw(p.number), 'Withdrawn. Nothing changed.');
            }
          }}
        >
          Withdraw
        </button>
      </div>
    </div>
  );
}

function NightlyCard({ pr, shared }: { pr: NightlyPrView; shared: Shared }) {
  const { busy, error, run } = useAction(shared);
  const [turning, setTurning] = useState(false);
  const [note, setNote] = useState('');
  const checks = CHECKS[pr.checks];
  return (
    <article class="tablet stack pr" data-pr={pr.number}>
      <h2>The night’s work, #{pr.number}</h2>
      <p>
        <a href={pr.url} target="_blank" rel="noopener noreferrer">
          {pr.title}
        </a>
      </p>
      <p class="meta">
        <Lamp kind={checks[1]} blink={pr.checks === 'pending'} />
        <span class={pr.checks === 'success' ? 'state lit' : 'state'}>{checks[0]}</span>
        {pr.draft && <span class="state">draft</span>}
      </p>
      <Checks runs={pr.checkRuns} />
      <p class="files">
        {pr.files} file{pr.files === 1 ? '' : 's'}
        {pr.folders.length > 0 && ': '}
        {pr.folders.map((f, i) => (
          <span key={f.folder}>
            {i > 0 && ', '}
            <code>{f.folder}</code> {f.files}
          </span>
        ))}
        .{' '}
        <a href={pr.diffUrl} target="_blank" rel="noopener noreferrer">
          The diff on GitHub
        </a>
      </p>
      <div class="actions">
        <button
          type="button"
          class="key go"
          disabled={busy || !pr.mergeable}
          onClick={() => {
            if (confirm(`Take #${String(pr.number)} into main? Staging builds and deploys it.`)) {
              void run(
                () => api.takeIn(pr.number, pr.headSha),
                'Taken in. Staging is building it.',
              );
            }
          }}
        >
          Take it in
        </button>
        <button
          type="button"
          class="key"
          disabled={busy}
          aria-expanded={turning}
          onClick={() => {
            setTurning(true);
          }}
        >
          Turn it away
        </button>
      </div>
      {pr.blocked !== null && <p class="muted blocked">{pr.blocked}</p>}
      {turning && (
        <form
          class="stack turn-away"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.turnAway(pr.number, note), 'Turned away. Nothing was taken in.');
          }}
        >
          <label class="field">
            <span>Turn it away? Why, in one line (optional; the next night reads it)</span>
            <input
              name="note"
              value={note}
              maxLength={500}
              onInput={(e) => {
                setNote(e.currentTarget.value);
              }}
            />
          </label>
          <div class="actions">
            <button type="submit" class="key" disabled={busy}>
              Turn it away
            </button>
            <button
              type="button"
              class="key"
              onClick={() => {
                setTurning(false);
              }}
            >
              Keep it
            </button>
          </div>
        </form>
      )}
      {error !== null && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {pr.report !== null && (
        <details class="options report-in-pr" open>
          <summary>The report, docs/reports/{pr.report.name}</summary>
          <Html html={pr.report.html} />
        </details>
      )}
    </article>
  );
}

function TakenCard({ t }: { t: TakenView }) {
  return (
    <article class="tablet stack pr taken" data-taken={t.number}>
      <h2>The night’s work, #{t.number}</h2>
      <p class="meta in">
        <Lamp kind="glow" blink={t.building} />
        <span>
          {t.building ? 'Taken in. Staging is building it.' : `Taken in, ${when(t.mergedAt)}.`}
        </span>
      </p>
      <p>
        <a href={t.url} target="_blank" rel="noopener noreferrer">
          {t.title}
        </a>
      </p>
    </article>
  );
}
