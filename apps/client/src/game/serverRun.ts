import {
  ApiErrorCode,
  RUN_MAX_TICKS,
  type RunEndResponse,
  type RunSettledItem,
  type RunStartRequest,
  type RunStartResponse,
} from '@iot/shared';
import { accountStore, api } from '../api.js';
import { encounterPicker } from './encounter.js';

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
 * `USED 2  FOUND 1  LOST 2  TO STORE 1`, each part left out when 0, null when nothing moved. FOUND is what the
 * settle credited (a left run's finds from cleared rooms, under the per-tide cap; none on a death, so
 * a death never shows FOUND); LOST the finds it did not credit (all of them on a death, a left run's from
 * fighting rooms, the surplus over the cap), so a death that cost 3 reads `USED 1  LOST 3`; TO STORE the
 * finds that went to the store. A server from before `lost` (staging rolled back) sends none: no LOST part.
 */
export function rationLine(items: readonly RunSettledItem[]): string | null {
  const r = items.find((i) => i.itemId === 'ration');
  if (!r) return null;
  const parts: string[] = [];
  if (r.used > 0) parts.push(`USED ${r.used}`);
  if (r.found > 0) parts.push(`FOUND ${r.found}`);
  if (r.lost !== undefined && r.lost > 0) parts.push(`LOST ${r.lost}`);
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

/**
 * A run's start refused for any other reason (the encounter picker turned off under an open page, the rate limit, the
 * server away; #333): the run plays on its own and settles nothing, and the results screen says why ("Not counted: …"),
 * as it does for a refused end. Never only in the console.
 */
export interface Uncounted {
  uncounted: string;
}

/** The codes of a run start's refusal that keep the player on the start screen; any other plays the run on its own. */
const RACK_REFUSALS: ReadonlySet<string> = new Set([ApiErrorCode.NotOwned, ApiErrorCode.NotTaken]);

/** What a run start's answer means for the client: the server's run, a rack refusal, or a run played on its own with the reason. */
export function beginOutcome(res: { ok: true; value: RunStartResponse } | { ok: false; error: string; message: string }): RunStartResponse | RackRefusal | Uncounted {
  if (res.ok) return res.value;
  return RACK_REFUSALS.has(res.error) ? { refused: res.message } : { uncounted: res.message };
}

/**
 * Whether a refused start means the client's idea of the encounter picker is stale: it named an encounter and the
 * server answered `bad-request` (the picker is off there, or it no longer knows the name; docs/design/combat.md §9).
 * The client then asks the server again before the next start.
 */
export function pickerStale(req: Pick<RunStartRequest, 'encounter'>, res: { ok: boolean; error?: string }): boolean {
  return !res.ok && req.encounter !== undefined && res.error === ApiErrorCode.BadRequest;
}

/** The results screen's line for a run the server did not count: its start or its end refused, with the server's reason. */
export function notCountedLine(reason: string): string {
  return `Not counted: ${reason}`;
}

export function isRackRefusal(value: RunStartResponse | RackRefusal | Uncounted | null): value is RackRefusal {
  return value !== null && 'refused' in value;
}

export function isUncounted(value: RunStartResponse | RackRefusal | Uncounted | null): value is Uncounted {
  return value !== null && 'uncounted' in value;
}

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

export const serverRuns = {
  /**
   * Start a run on the server; null when signed out (the run plays on its own, as the M1 run always did); an
   * Uncounted when the server refused it for a reason that still lets it play (on its own, the results screen
   * saying why); a RackRefusal when the weapon isn't the one taken from the rack (the run must not play).
   */
  begin(req: RunStartRequest): Promise<RunStartResponse | RackRefusal | Uncounted | null> {
    if (!accountStore.current?.kindled) return Promise.resolve(null);
    return inTurn(async () => {
      const res = await api.runStart(req);
      if (!res.ok) console.warn(`run start: ${res.message}`);
      if (pickerStale(req, res)) encounterPicker.forget();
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
