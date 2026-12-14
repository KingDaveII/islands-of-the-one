import {
  ApiErrorCode,
  RUN_MAX_TICKS,
  type RunEndResponse,
  type RunSettledItem,
  type RunStartRequest,
  type RunStartResponse,
} from '@iot/shared';
import { accountStore, api } from '../api.js';

/**
 * A run as the server knows it (docs/design/inventory.md "Runs"): before a
 * run the client asks the server to start it (the server fills the
 * consumable slots from the pack and answers their counts, the run config's
 * `items`); when it ends, or the player leaves it, the client sends the
 * input log and the server replays it and settles the consumables. The
 * client decides nothing: it shows what the server answers.
 *
 * Starts and ends go one after another, so a run left for a new one is
 * settled before the new one starts (the server would otherwise close it
 * as abandoned). Signed out, there is no server run: the run plays with
 * empty slots and settles nothing (screenshots, the M1 run).
 */

let queue: Promise<unknown> = Promise.resolve();
let last: RunEndResponse | null = null;
/** The server's refusal of a run's end, by run id: the results screen shows it. */
const refusals = new Map<string, string>();
/** The server's settle of a run, by run id: the results screen's Rations line. */
const settles = new Map<string, RunEndResponse>();

/**
 * The results screen's Rations line (GAME DESIGN, The Ration, "What the results screen says"):
 * `USED 2  FOUND 1  TO STORE 1`, each part left out when 0, null when nothing moved. FOUND is what the
 * settle credited (a left run's finds from cleared rooms, under the per-tide cap; none on a death, so
 * a death never shows FOUND); TO STORE the finds that went to the store.
 */
export function rationLine(items: readonly RunSettledItem[]): string | null {
  const r = items.find((i) => i.itemId === 'ration');
  if (!r) return null;
  const parts: string[] = [];
  if (r.used > 0) parts.push(`USED ${r.used}`);
  if (r.found > 0) parts.push(`FOUND ${r.found}`);
  if (r.store > 0) parts.push(`TO STORE ${r.store}`);
  return parts.length > 0 ? parts.join('  ') : null;
}

/**
 * The log a run sends: all of it up to RUN_MAX_TICKS (20 minutes), which the
 * server refuses past. A run that reaches the cap sends it then, and settles
 * as left at the cap (the sim has no clean mid-run end); `cut` says so.
 */
export function logToSend(inputs: readonly number[]): { inputs: number[]; cut: boolean } {
  return { inputs: inputs.slice(0, RUN_MAX_TICKS), cut: inputs.length >= RUN_MAX_TICKS };
}

/**
 * A run's start the rack refused (#272): the weapon sent isn't on the rack (`not-owned`) or isn't the one taken
 * (`not-taken`). The run does not play: the start screen shows the line and stays.
 */
export interface RackRefusal {
  refused: string;
}

/** The codes of a run start's refusal that keep the player on the start screen; any other plays the run on its own. */
const RACK_REFUSALS: ReadonlySet<string> = new Set([ApiErrorCode.NotOwned, ApiErrorCode.NotTaken]);

/** What a run start's answer means for the client: the server's run, a rack refusal, or null (play on its own). */
export function beginOutcome(res: { ok: true; value: RunStartResponse } | { ok: false; error: string; message: string }): RunStartResponse | RackRefusal | null {
  if (res.ok) return res.value;
  return RACK_REFUSALS.has(res.error) ? { refused: res.message } : null;
}

export function isRackRefusal(value: RunStartResponse | RackRefusal | null): value is RackRefusal {
  return value !== null && 'refused' in value;
}

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

export const serverRuns = {
  /**
   * Start a run on the server; null when signed out or refused for another reason (the run then plays on its own);
   * a RackRefusal when the weapon isn't the one taken from the rack (the run must not play).
   */
  begin(req: RunStartRequest): Promise<RunStartResponse | RackRefusal | null> {
    if (!accountStore.current?.kindled) return Promise.resolve(null);
    return inTurn(async () => {
      const res = await api.runStart(req);
      if (!res.ok) console.warn(`run start: ${res.message}`);
      return beginOutcome(res);
    });
  },
  /** Send a run's input log; the server's answer (also kept as `last`), or null. */
  end(runId: string, inputs: readonly number[]): Promise<RunEndResponse | null> {
    const log = logToSend(inputs).inputs;
    return inTurn(async () => {
      const res = await api.runEnd({ runId, inputs: log });
      if (!res.ok) {
        refusals.set(runId, res.message);
        return null;
      }
      last = res.value;
      settles.set(runId, res.value);
      return res.value;
    });
  },
  /** The server's settle of a run, or null before it answered (or when it refused). */
  settle(runId: string): RunEndResponse | null {
    return settles.get(runId) ?? null;
  },
  /** Why the server refused a run's end (its message), or null. */
  refusal(runId: string): string | null {
    return refusals.get(runId) ?? null;
  },
  /** The latest settled run's answer (playtests compare its hash with the client's). */
  last(): RunEndResponse | null {
    return last;
  },
};
