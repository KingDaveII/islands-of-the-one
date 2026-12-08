/**
 * Pieces the Calendar and Work tabs share: a write with its busy state and error, the checks of
 * a pull request, the table of a change, the pin mark and the PixelLab meter.
 */
import { useState } from 'preact/hooks';
import {
  DEFAULT_MODEL,
  type ChangeRow,
  type CheckView,
  type ChecksState,
  type PixelLabView,
} from '../shared/types';
import type { Shared } from './app';
import { Lamp, toast, type LampKind } from './ui';
import { message } from './util';

export const CHECKS: Record<ChecksState, [string, LampKind]> = {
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
export function useAction(shared: Shared) {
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

/** The one thing to know about choosing a model, under every set of Models selects. */
export const USAGE_NOTE =
  'The app cannot see how much usage of a model is left. A session on a model with none left fails or stalls: its report, or its absence, tells you.';

/**
 * One model choice: the names the config allows, `default` shown as "as usual" (with what the
 * usual is, where something stands behind it).
 */
export function ModelSelect(props: {
  name: string;
  label: string;
  value: string;
  choices: readonly string[];
  /** What "as usual" comes to, when that is a model of its own. */
  usual?: string | undefined;
  disabled: boolean;
  onPick: (model: string) => void;
}) {
  const { value, usual } = props;
  // A name no longer offered (set by hand) stays visible while it is the value.
  const choices = [DEFAULT_MODEL, ...props.choices.filter((m) => m !== DEFAULT_MODEL)];
  if (!choices.includes(value)) choices.push(value);
  return (
    <select
      name={props.name}
      aria-label={props.label}
      value={value}
      disabled={props.disabled}
      onChange={(e) => {
        const picked = e.currentTarget.value;
        if (picked !== value) props.onPick(picked);
      }}
    >
      {choices.map((m) => (
        <option key={m} value={m}>
          {m !== DEFAULT_MODEL
            ? m
            : usual === undefined || usual === DEFAULT_MODEL
              ? 'as usual'
              : `as usual (${usual})`}
        </option>
      ))}
    </select>
  );
}

const ordinal = (n: number): string => {
  const ends: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };
  return `${String(n)}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (ends[n % 10] ?? 'th')}`;
};

export function ChangeTable({ rows }: { rows: ChangeRow[] }) {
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

export function Checks({ runs }: { runs: CheckView[] | null }) {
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
export function Meter({ p, floor }: { p: PixelLabView; floor: number }) {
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
