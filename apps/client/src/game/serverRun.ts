import { RUN_MAX_TICKS, type RunEndResponse, type RunStartRequest, type RunStartResponse } from '@iot/shared';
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

/**
 * The log a run sends: all of it up to RUN_MAX_TICKS (20 minutes), which the
 * server refuses past. A run that reaches the cap sends it then, and settles
 * as left at the cap (the sim has no clean mid-run end); `cut` says so.
 */
export function logToSend(inputs: readonly number[]): { inputs: number[]; cut: boolean } {
  return { inputs: inputs.slice(0, RUN_MAX_TICKS), cut: inputs.length >= RUN_MAX_TICKS };
}

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

export const serverRuns = {
  /** Start a run on the server; null when signed out or refused (the run then plays on its own). */
  begin(req: RunStartRequest): Promise<RunStartResponse | null> {
    if (!accountStore.current?.kindled) return Promise.resolve(null);
    return inTurn(async () => {
      const res = await api.runStart(req);
      if (!res.ok) console.warn(`run start: ${res.message}`);
      return res.ok ? res.value : null;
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
      return res.value;
    });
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
