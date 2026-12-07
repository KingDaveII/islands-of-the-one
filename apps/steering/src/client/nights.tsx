import { api } from './api';
import type { Shared } from './app';
import { Html, Status, useLoad } from './util';

const CHECKS: Record<string, string> = {
  success: 'checks passed',
  failure: 'checks failed',
  pending: 'checks running',
  unknown: 'checks unknown',
};

export function NightsTab({ shared }: { shared: Shared }) {
  const nights = useLoad(api.nights, shared.version);
  const n = nights.data;
  const s = n?.settings ?? null;
  return (
    <section class="nights">
      <Status loaded={nights} />
      {n !== null && (
        <>
          <div class="panel">
            <h2>Tonight’s settings</h2>
            {s === null ? (
              <p class="error">{n.settingsError ?? 'No settings.'}</p>
            ) : (
              <>
                {s.error !== undefined && (
                  <p class="error" role="alert">
                    steering/config.json is broken, so the night runs the safe fallback: {s.error}
                  </p>
                )}
                <dl class="settings">
                  <dt>Night</dt>
                  <dd>
                    {s.night} ({s.weekday})
                  </dd>
                  <dt>Preset</dt>
                  <dd>
                    {s.skip ? 'skipped' : s.preset}{' '}
                    <span class="muted">from {s.source.replace('_', ' ')}</span>
                  </dd>
                  <dt>Tasks</dt>
                  <dd>{s.max_tasks}</dd>
                  <dt>Minutes</dt>
                  <dd>{s.wall_minutes}</dd>
                  <dt>Roles</dt>
                  <dd>{s.roles.length > 0 ? s.roles.join(', ') : 'none'}</dd>
                  <dt>PixelLab cap</dt>
                  <dd>
                    {s.pixellab_night_cap} <span class="muted">(floor {s.pixellab_floor})</span>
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
                <p class="hint">
                  From <code>steering/config.json</code> on main, read with{' '}
                  <code>scripts/steer-resolve.mjs</code>. The cloud environment’s hard ceilings may
                  lower these further.
                </p>
              </>
            )}
          </div>
          <div class="panel">
            <h2>The nightly PR</h2>
            {n.pr === null ? (
              <p class="muted">No nightly PR is open.</p>
            ) : (
              <p>
                <a href={n.pr.url} target="_blank" rel="noopener noreferrer">
                  #{n.pr.number} {n.pr.title}
                </a>{' '}
                {n.pr.draft && <span class="state">draft</span>}{' '}
                <span class={`state checks-${n.pr.checks}`}>{CHECKS[n.pr.checks]}</span>
              </p>
            )}
          </div>
          <div class="panel report">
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
          </div>
        </>
      )}
    </section>
  );
}
