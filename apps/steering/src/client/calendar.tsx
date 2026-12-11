/**
 * The Calendar tab: a week of sessions as blocks (24 px an hour), added by dragging a weight
 * onto a day or by tapping a weight and then a time, changed in the panel beside it. Every edit
 * joins the one pending change (a pull request the app merges once the checks pass); the server
 * decides what is allowed, and its clock decides what is past.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { chosen, modelWords } from '../shared/models';
import {
  AGENTS,
  DEFAULT_MODEL,
  MODEL_KEYS,
  WEIGHTS,
  type Agent,
  type BlockView,
  type CalendarResponse,
  type Day,
  type DayView,
  type ModelKey,
  type Models,
  type Outcome,
  type Own,
  type PendingView,
  type SessionPatch,
  type SteerEdit,
  type Weight,
} from '../shared/types';
import { api, ApiFailure } from './api';
import type { Shared } from './app';
import { ChangeTable, Checks, Meter, ModelSelect, PinMark, USAGE_NOTE } from './parts';
import { project, setSaid, type Dial } from './steer';
import { Lamp, toast } from './ui';
import { message, Status, useLoad } from './util';

export const DAY_NAMES: Record<Day, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};
const DAY_LONG: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A minute is 0.4 px: an hour 24 px, a day 576 px. New sessions snap to 15 minutes. */
const PX = 0.4;
const DAY_MINUTES = 24 * 60;
const GRID = 15;
const MIN_BLOCK = 24;
/** A pointer that moved less than this was a tap, not a drag. */
const DRAG_PX = 6;
/** A change to a session that starts sooner than this may not land in time. */
const SOON_MS = 15 * 60_000;

const atOf = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
/** A length for a style (Preact adds no unit to a number). */
const px = (n: number): string => `${String(Math.round(n))}px`;
const idOf = (date: string, at: string): string => `${date}-${at.replace(':', '')}`;
const monthOf = (date: string): string => MONTHS[Number(date.slice(5, 7)) - 1] ?? '';
const dayNumber = (date: string): number => Number(date.slice(8, 10));
const isWeight = (v: string | null): v is Weight => (WEIGHTS as readonly unknown[]).includes(v);

/** The models a session runs on that are not the usual: the producer's and its working roles'. */
function unusual(b: BlockView): Models {
  const s = b.session;
  return s === null ? {} : chosen(s.models, ['producer', ...s.roles]);
}

/** The standing settings as they will be once the pending change lands. */
function standing(c: CalendarResponse): Dial {
  const config = c.config;
  return project(
    {
      rolesDisabled: config?.rolesDisabled ?? [],
      pins: config?.pins ?? [],
      floor: config?.floor ?? 0,
      models: config?.models.roles ?? {},
    },
    c.pending?.edits ?? [],
  );
}

function weekName(days: readonly DayView[]): string {
  const first = days[0]?.date ?? '';
  const last = days[6]?.date ?? '';
  return monthOf(first) === monthOf(last)
    ? `${String(dayNumber(first))} to ${String(dayNumber(last))} ${monthOf(last)}`
    : `${String(dayNumber(first))} ${monthOf(first)} to ${String(dayNumber(last))} ${monthOf(last)}`;
}

/** What is being dragged, where the pointer is, and the slot under it. */
interface Drag {
  what: { kind: 'weight'; weight: Weight } | { kind: 'block'; block: BlockView };
  x: number;
  y: number;
  over: { date: string; minute: number } | null;
}

/** The slot under a point: the day column there and the minute, snapped. */
function slotAt(x: number, y: number, grab: number): Drag['over'] {
  const column = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-date]');
  const date = column?.dataset.date;
  if (column == null || date === undefined) return null;
  const top = column.getBoundingClientRect().top;
  const minute = Math.round((y - top - grab) / PX / GRID) * GRID;
  return { date, minute: Math.min(DAY_MINUTES - GRID, Math.max(0, minute)) };
}

export function CalendarTab({ shared }: { shared: Shared }) {
  const [week, setWeek] = useState<string | null>(null);
  const cal = useLoad(() => api.calendar(week), `${String(shared.version)}:${week ?? ''}`);
  const [sel, setSel] = useState<string | null>(null);
  const [held, setHeld] = useState<Weight | null>(null);
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** A drag just ended on the element it began on: the click that follows is not a tap. */
  const dragged = useRef(false);
  const c = cal.data;

  // The server's clock moves the "now" line; a pending change lands within minutes.
  const waiting = c?.pending != null;
  useEffect(() => {
    const timer = setInterval(cal.reload, waiting ? 10_000 : 60_000);
    return () => {
      clearInterval(timer);
    };
  }, [waiting, cal.reload]);

  // Earlier and later weeks with the arrow keys, from the week on screen. The handler reads it
  // from a ref set while rendering: an effect runs after the paint, so a handler bound to the
  // data in an effect still held the week before for a moment, and a key pressed as a new week
  // appeared stepped from the old one (and could land back on the week it left).
  const shown = useRef(c);
  shown.current = c;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = shown.current;
      if (c === null || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && t.closest('input, select, textarea, [contenteditable]')) {
        return;
      }
      if (e.key === 'ArrowLeft') setWeek(c.earlier);
      else if (e.key === 'ArrowRight') setWeek(c.later);
      else return;
      setSel(null);
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  }, []);

  /** One write: a refusal (the time has passed, the slot is taken) is a toast, the rest stays. */
  async function act<T>(action: () => Promise<T>, said: string | ((r: T) => string)) {
    setBusy(true);
    setError(null);
    try {
      const r = await action();
      toast(typeof said === 'string' ? said : said(r));
      shared.changed();
      return true;
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 409) toast(e.message);
      else setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const change = async (edit: SteerEdit, then?: string | null): Promise<void> => {
    if ((await act(() => api.set([edit]), setSaid)) && then !== undefined) setSel(then);
  };

  function drop(what: Drag['what'], over: NonNullable<Drag['over']>) {
    const at = atOf(over.minute);
    if (what.kind === 'weight') {
      void change({ kind: 'add-once', date: over.date, at, preset: what.weight }, null);
      return;
    }
    const b = what.block;
    if (b.date === over.date && b.at === at) return;
    void change(
      {
        kind: 'change-once',
        date: b.date,
        at: b.at,
        to: { at },
        ...(over.date === b.date ? {} : { toDate: over.date }),
      },
      idOf(over.date, at),
    );
  }

  /** A pointer went down on something that can be dragged: it is a drag once it has moved. */
  function grab(e: PointerEvent, what: Drag['what']) {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const from = { x: e.clientX, y: e.clientY };
    // A block is held where it was taken; a weight by its top edge.
    const offset =
      what.kind === 'block' && e.currentTarget instanceof HTMLElement
        ? e.clientY - e.currentTarget.getBoundingClientRect().top
        : 0;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_PX) return;
      moved = true;
      setDrag({ what, x: ev.clientX, y: ev.clientY, over: slotAt(ev.clientX, ev.clientY, offset) });
    };
    const end = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', end);
      setDrag(null);
    };
    const up = (ev: PointerEvent) => {
      end();
      if (!moved) return;
      dragged.current = true;
      setTimeout(() => {
        dragged.current = false;
      }, 0);
      const over = slotAt(ev.clientX, ev.clientY, offset);
      if (over !== null) drop(what, over);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', end);
  }

  /** A tap on a day: with a weight held, a new session there; else nothing is picked. */
  function tapDay(e: MouseEvent, date: string) {
    if (dragged.current) return;
    if (held === null) {
      setSel(null);
      return;
    }
    const over = slotAt(e.clientX, e.clientY, 0);
    setHeld(null);
    if (over !== null) void change({ kind: 'add-once', date, at: atOf(over.minute), preset: held });
  }

  async function runNow() {
    await act(
      () => api.runNow(held ?? 'normal'),
      (r) =>
        r.autoMerge === 'not_allowed' || r.autoMerge === 'failed'
          ? setSaid(r)
          : `A session starts at ${r.at}, once the change has landed.`,
    );
  }

  const blocks = c?.days.flatMap((d) => d.blocks) ?? [];
  const picked = blocks.find((b) => b.key === sel) ?? null;
  const pickedDay = picked === null ? null : (c?.days.find((d) => d.date === picked.date) ?? null);

  return (
    <section class="stack calendar">
      <Status loaded={cal} />
      {c !== null && (
        <div class="split">
          <div class="tablet rim wide stack week">
            <div class="week-head">
              <h1>Calendar</h1>
              <button
                type="button"
                class="key"
                aria-label="Earlier week"
                onClick={() => {
                  setWeek(c.earlier);
                  setSel(null);
                }}
              >
                &lt;
              </button>
              <span class="week-name">{weekName(c.days)}</span>
              <button
                type="button"
                class="key"
                aria-label="Later week"
                onClick={() => {
                  setWeek(c.later);
                  setSel(null);
                }}
              >
                &gt;
              </button>
              {!c.current && (
                <button
                  type="button"
                  class="key"
                  onClick={() => {
                    setWeek(null);
                    setSel(null);
                  }}
                >
                  today
                </button>
              )}
              <span class="grow" />
              <span class="label muted hint">Drag onto a day</span>
              {WEIGHTS.map((w) => (
                <button
                  key={w}
                  type="button"
                  class={`key weight w-${w}`}
                  aria-pressed={held === w}
                  disabled={c.config === null}
                  onPointerDown={(e) => {
                    grab(e, { kind: 'weight', weight: w });
                  }}
                  onClick={() => {
                    if (dragged.current) return;
                    setHeld(held === w ? null : w);
                    if (held !== w) toast('Now tap a time on a day.');
                  }}
                >
                  {w}
                </button>
              ))}
              <button
                type="button"
                class="key go"
                disabled={busy || c.config === null}
                title="A one-off session at the next quarter hour that is at least 10 minutes away"
                onClick={() => void runNow()}
              >
                Run now
              </button>
            </div>
            {c.error !== null && (
              <p class="error" role="alert">
                steering/config.json on main is broken, so no session runs: {c.error}
              </p>
            )}
            {error !== null && (
              <p class="error" role="alert">
                {error}
              </p>
            )}
            <div class="week-scroll">
              <div class={held === null && drag === null ? 'week-grid' : 'week-grid placing'}>
                <span />
                {c.days.map((d) => (
                  <div key={d.date} class={d.today ? 'day-name today' : 'day-name'}>
                    {DAY_NAMES[d.day]} {d.number}
                    {d.renews && <span class="tag">PixelLab renews</span>}
                  </div>
                ))}
                <div class="hours" aria-hidden="true">
                  {Array.from({ length: 8 }, (_, i) => (
                    <span key={i} style={{ top: px(i * 3 * 60 * PX) }}>
                      {String(i * 3).padStart(2, '0')}
                    </span>
                  ))}
                </div>
                {c.days.map((d) => (
                  <DayColumn
                    key={d.date}
                    day={d}
                    sel={sel}
                    drag={drag}
                    onTap={(e) => {
                      tapDay(e, d.date);
                    }}
                    onPick={(b) => {
                      if (dragged.current) return;
                      setSel(b.key);
                      setScope('one');
                    }}
                    onGrab={grab}
                  />
                ))}
              </div>
            </div>
            <div class="legend">
              <span>Hollow mark: repeats every week.</span>
              <span>Full mark: this once.</span>
              <span>Outlined: already run.</span>
              <span>Striped: pending. Changes land in a few minutes.</span>
              <span>Two bars: not on the usual model.</span>
            </div>
          </div>
          <div class="side">
            {picked !== null && pickedDay !== null ? (
              <SessionPanel
                key={picked.key}
                b={picked}
                day={pickedDay}
                c={c}
                scope={scope}
                setScope={setScope}
                busy={busy}
                change={change}
              />
            ) : (
              <article class="tablet">
                <h2>No session picked</h2>
                <p class="muted">
                  Tap a session to change it. Drag light, normal or heavy onto a day to add one, or
                  tap a weight and then a time. Times snap to 15 minutes, and two sessions never
                  overlap.
                </p>
              </article>
            )}
            <article class="tablet stack ahead">
              <h2>Still to come this week</h2>
              <div class="numbers">
                <div>
                  <div class="n">{c.ahead.sessions}</div>
                  <div class="muted">sessions</div>
                </div>
                <div>
                  <div class="n">{Math.round(c.ahead.minutes / 6) / 10}</div>
                  <div class="muted">hours at most</div>
                </div>
                <div>
                  <div class="n">{c.ahead.pixellab}</div>
                  <div class="muted">PixelLab at most</div>
                </div>
              </div>
              <p
                class={c.scheduler.on ? 'muted' : 'meta'}
                data-scheduler={c.scheduler.on ? 'on' : 'off'}
              >
                {!c.scheduler.on && <Lamp kind="ember" />}
                <span>
                  {c.scheduler.on
                    ? 'The app starts each session at its time. A slot missed while the app was down is skipped.'
                    : c.scheduler.why}
                </span>
              </p>
            </article>
            <ChangeCard c={c} busy={busy} act={act} />
            <Standing c={c} busy={busy} change={change} />
          </div>
        </div>
      )}
      {drag !== null && (
        <div
          class={`ghost block w-${drag.what.kind === 'weight' ? drag.what.weight : (drag.what.block.preset ?? 'other')}`}
          style={{ left: px(drag.x + 8), top: px(drag.y + 8) }}
          aria-hidden="true"
        >
          {drag.over === null ? 'onto a day' : atOf(drag.over.minute)}
        </div>
      )}
    </section>
  );
}

const OUTCOME: Record<Outcome['kind'], string> = {
  running: 'running now',
  waiting: 'its work waits for you',
  'taken-in': 'its work was taken in',
  'turned-away': 'its work was turned away',
  nothing: 'it found nothing to pick',
  stopped: 'it was started and left no pull request',
  missed: 'missed: the app did not start it',
  skipped: 'skipped',
};

function outcomeWords(o: Outcome): string {
  if (o.kind === 'skipped') return `skipped: ${o.why}`;
  if (o.kind === 'waiting' && o.draft)
    return 'it stopped before it finished; its work waits for you';
  return OUTCOME[o.kind];
}

function blockLabel(b: BlockView, day: DayView): string {
  const parts = [`${DAY_LONG[day.day]} ${b.at}`, b.preset ?? 'a run from before the calendar'];
  if (b.session !== null) parts.push(b.session.repeats ? 'repeats every week' : 'this once');
  if (b.skipped) parts.push('skipped this once');
  const models = modelWords(unusual(b));
  if (models !== '') parts.push(models);
  if (b.noTask) parts.push('no task for this model');
  if (b.pending !== null) parts.push(b.pending === 'removed' ? 'pending: goes' : 'pending');
  if (b.outcome !== null) parts.push(outcomeWords(b.outcome));
  return parts.join(', ');
}

function DayColumn(props: {
  day: DayView;
  sel: string | null;
  drag: Drag | null;
  onTap: (e: MouseEvent) => void;
  onPick: (b: BlockView) => void;
  onGrab: (e: PointerEvent, what: Drag['what']) => void;
}) {
  const { day: d, drag } = props;
  const over = drag?.over?.date === d.date ? drag.over : null;
  return (
    // A tap places the held weight: the keys above and the panel do the same by keyboard.
    <div class={d.today ? 'day today' : 'day'} data-date={d.date} onClick={props.onTap}>
      {d.resetAt !== null && (
        <div class="reset" style={{ top: px(d.resetAt * PX) }}>
          Usage resets
        </div>
      )}
      {d.nowAt !== null && <div class="now" aria-hidden="true" style={{ top: px(d.nowAt * PX) }} />}
      {d.blocks.map((b) => {
        const top = b.minute * PX;
        const height = Math.min(Math.max(MIN_BLOCK, b.minutes * PX), DAY_MINUTES * PX - top);
        // A one-off that has not started can be dragged to another slot.
        const movable =
          b.state === 'upcoming' && b.session?.repeats === false && b.pending !== 'removed';
        const cls = [
          'block',
          `w-${b.preset !== null && isWeight(b.preset) ? b.preset : 'other'}`,
          b.state === 'upcoming' ? '' : 'past',
          b.pending === 'added' || b.pending === 'changed' ? 'hatched' : '',
          b.pending === 'removed' || b.skipped ? 'gone' : '',
          movable ? 'movable' : '',
          b.noTask ? 'notask' : '',
          props.sel === b.key ? 'sel' : '',
        ]
          .filter((x) => x !== '')
          .join(' ');
        const mark = [
          'mark',
          b.session?.repeats === true ? 'hollow' : 'full',
          b.state === 'running' ? 'blink' : '',
        ]
          .filter((x) => x !== '')
          .join(' ');
        return (
          <button
            key={b.key}
            type="button"
            class={cls}
            style={{ top: px(top), height: px(Math.max(MIN_BLOCK, height)) }}
            data-block={b.key}
            data-state={b.state}
            data-pending={b.pending ?? undefined}
            aria-label={blockLabel(b, d)}
            aria-pressed={props.sel === b.key}
            onPointerDown={
              movable
                ? (e) => {
                    props.onGrab(e, { kind: 'block', block: b });
                  }
                : undefined
            }
            onClick={(e) => {
              e.stopPropagation();
              props.onPick(b);
            }}
          >
            <span class="at">
              <span class={mark} aria-hidden="true" />
              {b.at}
            </span>
            {Object.keys(unusual(b)).length > 0 && !b.skipped && (
              <span class="model" data-models={modelWords(unusual(b))} aria-hidden="true" />
            )}
          </button>
        );
      })}
      {over !== null && drag !== null && (
        <div
          class="block preview"
          aria-hidden="true"
          style={{ top: px(over.minute * PX), height: px(MIN_BLOCK) }}
        />
      )}
    </div>
  );
}

/** The picked session: what it is, and, while it has not started, the keys that change it. */
function SessionPanel(props: {
  b: BlockView;
  day: DayView;
  c: CalendarResponse;
  scope: 'one' | 'all';
  setScope: (s: 'one' | 'all') => void;
  busy: boolean;
  change: (edit: SteerEdit, then?: string | null) => Promise<void>;
}) {
  const { b, day, c, busy, change } = props;
  const s = b.session;
  const dayName = DAY_LONG[day.day];
  const title = `${DAY_NAMES[day.day]} ${String(day.number)} ${monthOf(day.date)}, ${b.at}`;
  const open = s !== null && b.state === 'upcoming' && b.pending !== 'removed' && !b.skipped;
  const soon = s !== null && Date.parse(s.start) - Date.parse(c.now) < SOON_MS;
  const repeating = s?.repeating;
  const all = repeating !== undefined && props.scope === 'all';

  /** One patch as the edit it is for this session and scope; `at`: where the block goes. */
  function patch(to: SessionPatch) {
    if (s === null) return;
    const then = to.at === undefined ? b.key : idOf(b.date, to.at);
    if (repeating === undefined) {
      void change({ kind: 'change-once', date: s.date, at: s.at, to }, then);
    } else if (all) {
      void change({ kind: 'change-repeating', id: repeating, to, date: s.date }, then);
    } else {
      void change({ kind: 'change-one', repeating, date: s.date, to }, then);
    }
  }
  const shift = (by: number) => {
    const minute = b.minute + by;
    if (minute < 0 || minute > DAY_MINUTES - GRID) {
      toast('It would run past the day.');
      return;
    }
    patch({ at: atOf(minute) });
  };

  return (
    <article class="tablet stack in session" aria-label="The session picked">
      <h2>{title}</h2>
      <p class="muted">
        {s === null
          ? b.preset === null
            ? 'A run from before the calendar.'
            : `${b.preset}. It is no longer on the calendar.`
          : `${s.preset}, ${s.repeats ? `every ${dayName}` : 'this once'}${s.changed === true ? ' (this one changed)' : ''}. ${String(s.max_tasks)} tasks at most, ${String(s.wall_minutes)} minutes, PixelLab cap ${String(s.pixellab_cap)}.`}
      </p>
      {s !== null && !b.skipped && Object.keys(unusual(b)).length > 0 && (
        <p class="meta models-line">
          <span class="model" aria-hidden="true" />
          <span>{modelWords(unusual(b))}.</span>
        </p>
      )}
      {b.noTask && s !== null && (
        <p class="error no-task" role="alert">
          No task for this model: the app has no scheduled task with a {s.models.producer} producer,
          so it will not start this session. Choose another model for the producer, or add the task
          (docs/DEPLOY.md).
        </p>
      )}
      {b.outcome !== null && (
        <p class="meta outcome" data-outcome={b.outcome.kind}>
          <Lamp
            kind={b.outcome.kind === 'taken-in' ? 'glow' : 'ember'}
            blink={b.outcome.kind === 'running' || b.outcome.kind === 'waiting'}
          />
          <span>{outcomeWords(b.outcome)}.</span>
          {'pr' in b.outcome && <span>#{b.outcome.pr}</span>}
        </p>
      )}
      {b.state !== 'upcoming' && (b.work !== null || b.outcome?.kind === 'waiting') && (
        <p>
          <a href={b.work === null ? '#/work' : `#/work/${b.work}`}>Its report, under Work</a>
        </p>
      )}
      {b.pending === 'removed' && <p class="changed">It goes once the pending change lands.</p>}
      {(b.pending === 'added' || b.pending === 'changed') && (
        <p class="changed">Pending: not on main until the change lands.</p>
      )}
      {b.skipped && s !== null && repeating !== undefined && b.state === 'upcoming' && (
        <>
          <p>Skipped this once.</p>
          <div class="actions">
            <button
              type="button"
              class="key"
              disabled={busy}
              onClick={() => void change({ kind: 'restore-one', repeating, date: s.date }, b.key)}
            >
              Bring it back
            </button>
          </div>
        </>
      )}
      {open && (
        <>
          {soon && (
            <p class="meta soon">
              <Lamp kind="ember" />
              <span>It starts in less than 15 minutes: a change may not land in time.</span>
            </p>
          )}
          {repeating !== undefined && (
            <div class="actions scope">
              <span class="label muted">Change</span>
              <button
                type="button"
                class="key"
                aria-pressed={!all}
                onClick={() => {
                  props.setScope('one');
                }}
              >
                Only this one
              </button>
              <button
                type="button"
                class="key"
                aria-pressed={all}
                onClick={() => {
                  props.setScope('all');
                }}
              >
                Every {dayName}
              </button>
            </div>
          )}
          <div class="actions weights">
            {WEIGHTS.map((w) => (
              <button
                key={w}
                type="button"
                class={`key weight w-${w}`}
                aria-pressed={s.preset === w}
                disabled={busy || s.preset === w}
                onClick={() => {
                  patch({ preset: w });
                }}
              >
                {w}
              </button>
            ))}
          </div>
          <div class="actions">
            <button
              type="button"
              class="key"
              disabled={busy}
              onClick={() => {
                shift(-GRID);
              }}
            >
              15 earlier
            </button>
            <button
              type="button"
              class="key"
              disabled={busy}
              onClick={() => {
                shift(GRID);
              }}
            >
              15 later
            </button>
          </div>
          <Options
            b={b}
            c={c}
            busy={busy}
            onSet={(own) => {
              patch({ own });
            }}
          />
          <SessionModels
            b={b}
            c={c}
            busy={busy}
            onSet={(models) => {
              patch({ models });
            }}
          />
          <div class="actions remove">
            {repeating === undefined ? (
              <>
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() => void change({ kind: 'remove-once', date: s.date, at: s.at }, null)}
                >
                  Remove
                </button>
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() =>
                    void change({ kind: 'repeat-once', date: s.date, at: s.at }, b.key)
                  }
                >
                  Repeat every {dayName}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() => void change({ kind: 'skip-one', repeating, date: s.date }, b.key)}
                >
                  Skip this one
                </button>
                {s.changed === true && (
                  <button
                    type="button"
                    class="key"
                    disabled={busy}
                    onClick={() =>
                      void change({ kind: 'restore-one', repeating, date: s.date }, null)
                    }
                  >
                    As every week
                  </button>
                )}
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        `Stop repeating on ${dayName}? Every ${dayName} session at this time goes.`,
                      )
                    ) {
                      void change({ kind: 'stop-repeating', id: repeating }, null);
                    }
                  }}
                >
                  Stop repeating on {dayName}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </article>
  );
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((x) => b.includes(x));

/** The numbers a session has of its own: tasks, minutes, PixelLab cap, roles. */
function Options(props: {
  b: BlockView;
  c: CalendarResponse;
  busy: boolean;
  onSet: (own: Own) => void;
}) {
  const s = props.b.session;
  const config = props.c.config;
  const [tasks, setTasks] = useState(String(s?.max_tasks ?? 0));
  const [minutes, setMinutes] = useState(String(s?.wall_minutes ?? 0));
  const [cap, setCap] = useState(String(s?.pixellab_cap ?? 0));
  const [roles, setRoles] = useState<string[]>(s?.roles ?? []);
  if (s === null || config === null) return null;
  const preset = config.presets[s.preset];
  const usual = (preset?.roles ?? []).filter((r) => !config.rolesDisabled.includes(r));
  const whole = (v: string, max: number): boolean => /^\d{1,5}$/.test(v.trim()) && Number(v) <= max;
  const ok = whole(tasks, 50) && whole(minutes, 1440) && whole(cap, 10_000);
  // Only what differs from the weight's numbers is written as the session's own.
  const own: Own = {
    ...(Number(tasks) === preset?.max_tasks ? {} : { max_tasks: Number(tasks) }),
    ...(Number(minutes) === preset?.wall_minutes ? {} : { wall_minutes: Number(minutes) }),
    ...(Number(cap) === preset?.pixellab_cap ? {} : { pixellab_cap: Number(cap) }),
    ...(sameList(roles, usual) ? {} : { roles: AGENTS.filter((r) => roles.includes(r)) }),
  };
  const field = (label: string, name: string, value: string, set: (v: string) => void) => (
    <label class="field">
      <span>{label}</span>
      <input
        name={name}
        inputMode="numeric"
        value={value}
        onInput={(e) => {
          set(e.currentTarget.value);
        }}
      />
    </label>
  );
  return (
    <details class="options own">
      <summary>Options</summary>
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) props.onSet(own);
        }}
      >
        <div class="row">
          {field('Tasks at most', 'max_tasks', tasks, setTasks)}
          {field('Minutes', 'wall_minutes', minutes, setMinutes)}
          {field('PixelLab cap', 'pixellab_cap', cap, setCap)}
        </div>
        <div class="chips">
          {AGENTS.map((role: Agent) => {
            const paused = config.rolesDisabled.includes(role);
            return (
              <button
                key={role}
                type="button"
                class="key toggle"
                aria-pressed={roles.includes(role)}
                disabled={paused}
                title={paused ? 'Paused for every session, under Who works' : undefined}
                onClick={() => {
                  setRoles(
                    roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role],
                  );
                }}
              >
                {role}
              </button>
            );
          })}
        </div>
        <div class="actions">
          <button type="submit" class="key" disabled={props.busy || !ok}>
            Set these
          </button>
          <button
            type="button"
            class="key"
            disabled={props.busy}
            onClick={() => {
              props.onSet({});
            }}
          >
            The weight’s numbers
          </button>
        </div>
      </form>
    </details>
  );
}

/** A session's own models: the producer's, then those of the roles working in it. */
function SessionModels(props: {
  b: BlockView;
  c: CalendarResponse;
  busy: boolean;
  onSet: (models: Models) => void;
}) {
  const s = props.b.session;
  const config = props.c.config;
  if (s === null || config === null) return null;
  const usual = standing(props.c).models;
  const keys: ModelKey[] = MODEL_KEYS.filter((k) => k === 'producer' || s.roles.includes(k));
  return (
    <details class="options models" open={Object.keys(s.models_own).length > 0}>
      <summary>Models</summary>
      <div class="stack">
        <ul class="rows">
          {keys.map((key) => (
            <li key={key} data-model-of={key}>
              <span class="chip lit">{key}</span>
              <ModelSelect
                name={`model-${key}`}
                label={`Model for ${key} in this session`}
                value={s.models_own[key] ?? DEFAULT_MODEL}
                choices={config.models.allowed}
                usual={usual[key]}
                disabled={props.busy}
                onPick={(model) => {
                  props.onSet({ ...s.models_own, [key]: model });
                }}
              />
            </li>
          ))}
        </ul>
        <p class="muted usage-note">{USAGE_NOTE}</p>
      </div>
    </details>
  );
}

type Act = <T>(action: () => Promise<T>, said: string | ((r: T) => string)) => Promise<boolean>;

/** The one pending change, or the one that just landed. */
function ChangeCard({ c, busy, act }: { c: CalendarResponse; busy: boolean; act: Act }) {
  if (c.pending === null && c.applied === null) return null;
  return (
    <article class="tablet stack change" aria-label="The change">
      <h2>The change</h2>
      {c.applied !== null && (
        <p class="meta in">
          <Lamp kind="glow" />
          <span>
            Set. The calendar on main is the new one (
            <a href={c.applied.url} target="_blank" rel="noopener noreferrer">
              #{c.applied.number}
            </a>
            ).
          </span>
        </p>
      )}
      {c.pending !== null && <PendingBlock p={c.pending} c={c} busy={busy} act={act} />}
    </article>
  );
}

function PendingBlock(props: { p: PendingView; c: CalendarResponse; busy: boolean; act: Act }) {
  const { p, c, busy, act } = props;
  // A session the change touches that starts within 15 minutes may run as main has it.
  const late = c.days
    .flatMap((d) => d.blocks)
    .some(
      (b) =>
        b.pending !== null &&
        b.session !== null &&
        b.state === 'upcoming' &&
        Date.parse(b.session.start) - Date.parse(c.now) < SOON_MS,
    );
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
            , run it again (a check can fail for no fault of the change), or withdraw it.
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
      {late && p.state !== 'conflict' && (
        <p class="meta late">
          <Lamp kind="ember" />
          <span>A session starts in less than 15 minutes: the change may not land in time.</span>
        </p>
      )}
      <Checks runs={p.checkRuns} />
      <div class="actions">
        {p.state === 'failed' && (
          <button
            type="button"
            class="key"
            disabled={busy}
            onClick={() =>
              void act(
                () => api.rerun(p.number),
                'The failed checks run again. It lands once they pass.',
              )
            }
          >
            Run the check again
          </button>
        )}
        {p.state === 'conflict' && (
          <button
            type="button"
            class="key"
            disabled={busy}
            onClick={() => void act(() => api.set([]), 'Rebuilt on top of main.')}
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
              void act(() => api.withdraw(p.number), 'Withdrawn. Nothing changed.');
            }
          }}
        >
          Withdraw
        </button>
      </div>
    </div>
  );
}

/** What holds for every session: who works, the pins, PixelLab's floor. */
function Standing(props: {
  c: CalendarResponse;
  busy: boolean;
  change: (edit: SteerEdit) => Promise<void>;
}) {
  const { c, busy, change } = props;
  const config = c.config;
  const [floor, setFloor] = useState(String(config?.floor ?? 0));
  useEffect(() => {
    setFloor(String(config?.floor ?? 0));
  }, [config?.floor]);
  if (config === null) return null;
  // As it will be once the pending change lands.
  const shown = standing(c);
  const modelRow = (role: ModelKey) => (
    <ModelSelect
      name={`standing-model-${role}`}
      label={`Standing model for ${role}`}
      value={shown.models[role] ?? DEFAULT_MODEL}
      choices={config.models.allowed}
      disabled={busy}
      onPick={(model) => void change({ kind: 'role-model', role, model })}
    />
  );
  const modelPending = (role: ModelKey): boolean =>
    (shown.models[role] ?? DEFAULT_MODEL) !== (config.models.roles[role] ?? DEFAULT_MODEL);
  const v = Number(floor);
  const ok = /^\d{1,6}$/.test(floor.trim()) && v <= 100_000;
  return (
    <article class="tablet stack standing">
      <div class="stack who">
        <h2>Who works</h2>
        <ul class="rows">
          <li data-role="producer">
            <span class="chip lit">producer</span>
            <span class="what">
              runs every session
              {modelPending('producer') && <span class="changed"> (pending)</span>}
            </span>
            {modelRow('producer')}
          </li>
          {AGENTS.map((role) => {
            const paused = shown.rolesDisabled.includes(role);
            const pending = paused !== config.rolesDisabled.includes(role) || modelPending(role);
            return (
              <li key={role} data-role={role}>
                <span class={paused ? 'chip' : 'chip lit'}>{role}</span>
                <span class="what">
                  {paused ? 'paused for every session' : 'works'}
                  {pending && <span class="changed"> (pending)</span>}
                </span>
                {modelRow(role)}
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() => void change({ kind: paused ? 'resume-role' : 'pause-role', role })}
                >
                  {paused ? 'Bring back' : 'Pause'}
                </button>
              </li>
            );
          })}
        </ul>
        <p class="muted usage-note">
          Each one’s model for every session; a session can set its own. {USAGE_NOTE}
        </p>
      </div>
      <div class="stack pins">
        <h2>Pins</h2>
        {shown.pins.length === 0 ? (
          <p class="muted">Nothing pinned. Pin a task from its card on the Board.</p>
        ) : (
          <ol class="rows">
            {shown.pins.map((p) => (
              <li key={p} data-pin={p}>
                <PinMark pending={!config.pins.includes(p)} />
                <a href={`#/board/${String(p)}`}>#{p}</a>
                <span class="what">
                  {!config.pins.includes(p) && <span class="changed">(pending)</span>}
                </span>
                <button
                  type="button"
                  class="key"
                  disabled={busy}
                  onClick={() => void change({ kind: 'unpin', issue: p })}
                >
                  Unpin
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <Meter p={c.pixellab} floor={shown.floor} />
      <details class="options floor">
        <summary>Change the floor</summary>
        <form
          class="actions"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              ok &&
              confirm(
                'Change the PixelLab floor? It holds for every session until you change it again.',
              )
            ) {
              void change({ kind: 'floor', value: v });
            }
          }}
        >
          <label class="field">
            <span>Generations kept back (paid PixelLab calls stop at or below it)</span>
            <input
              name="floor"
              inputMode="numeric"
              value={floor}
              onInput={(e) => {
                setFloor(e.currentTarget.value);
              }}
            />
          </label>
          <button type="submit" class="key" disabled={busy || !ok || v === shown.floor}>
            Set the floor
          </button>
        </form>
      </details>
      <p class="foot">
        In <code>steering/config.json</code> on main, times in {config.timezone}. With{' '}
        {config.maxUnreviewed} sessions waiting for you, the next is skipped.
      </p>
    </article>
  );
}
