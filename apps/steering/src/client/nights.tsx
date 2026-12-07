import { api } from './api';
import type { NightsResponse } from '../shared/types';
import type { Shared } from './app';
import { Lamp, type LampKind } from './ui';
import { Html, Status, useLoad } from './util';

const CHECKS: Record<NonNullable<NightsResponse['pr']>['checks'], [string, LampKind]> = {
  success: ['checks passed', 'glow'],
  failure: ['checks failed', 'ember'],
  pending: ['checks running', 'ember'],
  unknown: ['checks unknown', 'dim'],
};

export function NightsTab({ shared }: { shared: Shared }) {
  const nights = useLoad(api.nights, shared.version);
  const n = nights.data;
  const s = n?.settings ?? null;
  const checks = n?.pr ? CHECKS[n.pr.checks] : undefined;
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
                  <div class="stack">
                    <h2 class="muted">Who works</h2>
                    <div class="chips">
                      {s.roles.length === 0 ? (
                        <span class="muted">Nobody.</span>
                      ) : (
                        s.roles.map((r) => (
                          <span key={r} class="chip lit">
                            {r}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <dl class="settings">
                    <dt>Floor</dt>
                    <dd class="night">
                      <Lamp kind="ember" />
                      {s.pixellab_floor} PixelLab generations kept back
                    </dd>
                    {s.pins.length > 0 && (
                      <>
                        <dt>Pins</dt>
                        <dd>
                          {s.pins.map((p, i) => (
                            <span key={p}>
                              {i > 0 && ', '}
                              <a href={`#/board/${p}`}>#{p}</a>
                            </span>
                          ))}
                        </dd>
                      </>
                    )}
                    {s.note !== undefined && (
                      <>
                        <dt>Note</dt>
                        <dd>{s.note}</dd>
                      </>
                    )}
                  </dl>
                  <p class="foot">
                    From <code>steering/config.json</code> on main, read with{' '}
                    <code>scripts/steer-resolve.mjs</code>. The cloud environment’s hard ceilings
                    may lower these further.
                  </p>
                </>
              )}
            </div>
            <article class="tablet side stack pr">
              <h2>The night’s work{n.pr !== null && `, #${n.pr.number}`}</h2>
              {n.pr === null || checks === undefined ? (
                <p class="muted">No nightly PR is open.</p>
              ) : (
                <>
                  <p>
                    <a href={n.pr.url} target="_blank" rel="noopener noreferrer">
                      {n.pr.title}
                    </a>
                  </p>
                  <p class="meta">
                    <Lamp kind={checks[1]} blink={n.pr.checks === 'pending'} />
                    <span class={n.pr.checks === 'success' ? 'state lit' : 'state'}>
                      {checks[0]}
                    </span>
                    {n.pr.draft && <span class="state">draft</span>}
                  </p>
                </>
              )}
            </article>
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
