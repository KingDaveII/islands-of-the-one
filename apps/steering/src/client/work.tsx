/**
 * The Work tab: the sessions' pull requests that wait for David (the pile, newest first), what
 * was taken in lately, and the reports. A session that started while earlier ones waited is
 * built on them: taking it in takes them in too, turning one away turns away what is built on it.
 */
import { useEffect, useState } from 'preact/hooks';
import type { RanOn, ReportView, SessionPrView, TakenView } from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
import { CHECKS, Checks, useAction } from './parts';
import { Lamp } from './ui';
import { bookHash } from '../shared/book';
import { Html, Status, useLoad, when } from './util';

const list = (prs: { number: number }[]): string =>
  prs.map((p) => `#${String(p.number)}`).join(', ');

/** Who ran on what, in words: grouped by model, a single task named by its number. */
function ranOnWords(ran: readonly RanOn[]): string {
  const groups = new Map<string, string[]>();
  for (const r of ran) {
    const key = `on ${r.model}${r.issue === null ? '' : ` for #${String(r.issue)}`}`;
    groups.set(key, [...(groups.get(key) ?? []), r.who]);
  }
  return [...groups]
    .map(([what, who]) =>
      who.length === 1
        ? `${who[0] ?? ''} ${what}`
        : `${who.slice(0, -1).join(', ')} and ${who.at(-1) ?? ''} ${what}`,
    )
    .join(', ');
}

/** The models a session ran on, from its report; nothing while the report was not read. */
function RanOnLine({ report }: { report: ReportView | null }) {
  if (report?.models == null) return null;
  return (
    <p class="meta ran-on" data-ran-on={report.models.length}>
      <span>
        {report.models.length === 0
          ? 'Models: as usual (the report names none).'
          : `Models: ${ranOnWords(report.models)}.`}
      </span>
    </p>
  );
}

export function WorkTab({ shared, session }: { shared: Shared; session: string | null }) {
  const work = useLoad(api.work, shared.version);
  const w = work.data;

  // `#/work/<id>`: that session's work, in view.
  useEffect(() => {
    if (w === null || session === null) return;
    document.querySelector(`[data-session="${session}"]`)?.scrollIntoView({ block: 'start' });
  }, [w, session]);

  return (
    <section class="stack work">
      <Status loaded={work} />
      {w !== null && (
        <>
          <div class="list">
            <h1 class="plate">Work</h1>
            {w.prs.length === 0 && w.taken.length === 0 && (
              <article class="tablet stack pr">
                <p class="muted">No session waits for you.</p>
              </article>
            )}
            {w.prs.length > 1 && (
              <p class="plate pile">
                {w.prs.length} sessions wait for you, the newest first. The oldest is at the bottom.
              </p>
            )}
            {w.prs.map((pr) => (
              <SessionCard
                key={`${String(pr.number)}:${pr.headSha}`}
                pr={pr}
                shared={shared}
                picked={session !== null && pr.session === session}
              />
            ))}
            {w.taken.map((t) => (
              <TakenCard key={t.number} t={t} />
            ))}
          </div>
          <div class="list reports">
            <h2 class="plate">Reports</h2>
            {w.reports.length === 0 && (
              <article class="tablet">
                <p class="muted">No report on main yet.</p>
              </article>
            )}
            {w.reports.map((r, i) => (
              <ReportCard key={r.name} r={r} open={i === 0 || r.name === `${session ?? ''}.md`} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function SessionCard({
  pr,
  shared,
  picked,
}: {
  pr: SessionPrView;
  shared: Shared;
  picked: boolean;
}) {
  const { busy, error, run } = useAction(shared);
  const [turning, setTurning] = useState(false);
  const [note, setNote] = useState('');
  const checks = CHECKS[pr.checks];
  const under = pr.buildsOn.map((p) => p.number);
  const above = pr.builtOn.map((p) => p.number);
  return (
    <article
      class={picked ? 'tablet stack pr rim' : 'tablet stack pr'}
      data-pr={pr.number}
      data-session={pr.session ?? undefined}
    >
      <h2>
        {pr.session === null ? 'A night’s work' : `Session ${pr.session}`}, #{pr.number}
      </h2>
      <p>
        <a href={pr.url} target="_blank" rel="noopener noreferrer">
          {pr.title}
        </a>
      </p>
      {pr.buildsOn.length > 0 && (
        <p class="meta builds-on">
          <Lamp kind="amber" />
          <span>Builds on {list(pr.buildsOn)}, not yet taken in.</span>
        </p>
      )}
      <p class="meta">
        <Lamp kind={checks[1]} blink={pr.checks === 'pending'} />
        <span class={pr.checks === 'success' ? 'state lit' : 'state'}>{checks[0]}</span>
        {pr.draft && <span class="state">draft</span>}
      </p>
      <Checks runs={pr.checkRuns} />
      <RanOnLine report={pr.report} />
      <p class="files">
        {pr.buildsOn.length > 0 ? 'It adds ' : ''}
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
            const also =
              under.length === 0
                ? ''
                : ` This also takes in sessions ${list(pr.buildsOn)}, which it builds on.`;
            if (
              confirm(`Take #${String(pr.number)} into main?${also} Staging builds and deploys it.`)
            ) {
              void run(
                () => api.takeIn(pr.number, pr.headSha, under),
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
            void run(
              () => api.turnAway(pr.number, note, above),
              above.length === 0
                ? 'Turned away. Its tasks are open again.'
                : 'Turned away, with what was built on it. Their tasks are open again.',
            );
          }}
        >
          {above.length > 0 && (
            <p class="changed also">
              This also turns away sessions {list(pr.builtOn)}, which are built on it.
            </p>
          )}
          <label class="field">
            <span>Turn it away? Why, in one line (optional; the next session reads it)</span>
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
      {pr.report?.html != null && (
        <details class="options report-in-pr" open={picked}>
          <summary>The report, docs/reports/{pr.report.name}</summary>
          <p class="meta">
            <a href={bookHash({ path: `docs/reports/${pr.report.name}` })} data-report-in-book>
              Open in Book
            </a>
          </p>
          <Html html={pr.report.html} />
        </details>
      )}
    </article>
  );
}

function TakenCard({ t }: { t: TakenView }) {
  return (
    <article class="tablet stack pr taken" data-taken={t.number}>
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

function ReportCard({ r, open }: { r: ReportView; open: boolean }) {
  const session = r.name.replace(/\.md$/, '');
  return (
    <article class="tablet stack report" data-session={session} data-report={r.name}>
      {r.html === null ? (
        <p class="meta">
          <a href={bookHash({ path: `docs/reports/${r.name}` })} data-report-in-book>
            docs/reports/{r.name}
          </a>
          <a href={r.url} target="_blank" rel="noopener noreferrer">
            On GitHub
          </a>
        </p>
      ) : (
        <details class="options" open={open}>
          <summary>docs/reports/{r.name}</summary>
          <p class="meta">
            <a href={bookHash({ path: `docs/reports/${r.name}` })} data-report-in-book>
              Open in Book
            </a>
            <a href={r.url} target="_blank" rel="noopener noreferrer">
              On GitHub
            </a>
          </p>
          <RanOnLine report={r} />
          <Html html={r.html} />
        </details>
      )}
    </article>
  );
}
