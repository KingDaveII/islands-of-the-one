import {
  ApiErrorCode,
  RUN_MAX_TICKS,
  type RunEndResponse,
  type RunSettledItem,
  type RunStartRequest,
  type RunStartResponse,
} from '@iot/shared';
import { accountStore, api, unanswered, type ApiResult } from '../api.js';
import { encounterPicker } from './encounter.js';
import { waitingLineShows } from './waitingLine.js';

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
 * When each run's end was first sent, by run id, on the clock `end` was given; there only while the end is out
 * (both sends, #535). The results screen's waiting line counts from it (`endWaiting`, #544).
 */
const endsOut = new Map<string, number>();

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

/** The widest Rations line that stays on the row of its `RATIONS` label, in UI px: the 228 px row less the 39 px label and 12 px of air. */
export const RATION_LINE_ONE_ROW_MAX = 177;
/** How far below its usual row a wider Rations line is drawn, in UI px. */
export const RATION_LINE_DROP = 12;

/**
 * How far below the `RATIONS` label's row the Rations line goes (docs/design/readability.md §4, #372): 0 while its
 * drawn width leaves the label its air, else its own row below, still whole, the same size and right-aligned. The
 * test is the drawn width, never a count of parts.
 */
export function rationLineDrop(width: number): number {
  return width > RATION_LINE_ONE_ROW_MAX ? RATION_LINE_DROP : 0;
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
 * A run's start the server refused (GAME DESIGN, Controls → Menu screens; #272, #351): it answered with a code and a
 * line (the rack's `not-owned` / `not-taken`, the encounter picker being off, the rate limit, a session that ended).
 * The run does not play. The start screen shows the line and stays, but for one refusal: `signIn` says the session
 * ended under the open page (`not-signed-in`), and the client then goes to the sign-in form with the line on it
 * (#488, `afterStart`; the going is the API client's, for every screen's request: `watched` in api.ts, #506). `rack` says the rack refused the weapon, so the screen reads the rack again and the next
 * START RUN takes the weapon taken. `encounter` says the refusal was of the encounter the start named
 * (`pickerStale`): the ENCOUNTER row then goes (the picker is off) or goes back to the default (the server does not
 * know the name), and never shows the refusal itself (#457).
 */
export interface StartRefusal {
  refused: string;
  rack: boolean;
  encounter: boolean;
  signIn: boolean;
}

/**
 * A run's start the server never answered (`unreachable`: the network down, or no JSON from the API): the run plays
 * on its own and settles nothing, and the results screen says why ("Not counted: …", #333), as it does for a refused
 * end. Never only in the console.
 */
export interface Uncounted {
  uncounted: string;
}

/** The codes of a run start's refusal that come from the rack. */
const RACK_REFUSALS: ReadonlySet<string> = new Set([ApiErrorCode.NotOwned, ApiErrorCode.NotTaken]);

/**
 * What a run start's answer means for the client: the server's run; a refusal (any answer that is not the run: no
 * run plays, one rule whatever the reason, #351); or, only when the server did not answer at all, a run played on
 * its own with the reason. `req` is the start that was sent (what it named).
 */
export function beginOutcome(
  res: { ok: true; value: RunStartResponse } | { ok: false; error: string; message: string },
  req: Pick<RunStartRequest, 'encounter'> = {},
): RunStartResponse | StartRefusal | Uncounted {
  if (res.ok) return res.value;
  if (res.error === 'unreachable') return { uncounted: res.message };
  return {
    refused: res.message,
    rack: RACK_REFUSALS.has(res.error),
    encounter: pickerStale(req, res),
    signIn: res.error === ApiErrorCode.NotSignedIn,
  };
}

/** The run a start plays: the server's, or one on its own, with the reason it is not counted when there is one to give. */
export interface RunToPlay {
  serverRun?: RunStartResponse;
  notCounted?: string;
}

/**
 * Where a start's answer sends the player: into the run (`game`), back to the start screen with the refusal
 * (`start`), or to the sign-in form with the server's line (`account`).
 */
export type AfterStart = { to: 'game'; run: RunToPlay } | { to: 'start'; refusal: StartRefusal } | { to: 'account'; line: string };

/**
 * What the client does with a start's answer (GAME DESIGN, Controls → Menu screens, "A start the server refuses";
 * #351, #457, #488), the one place that says so. A refusal plays no run. "Not signed in." (the session ended under
 * the open page) goes to the sign-in form with that line on it, as LOG OUT would: signing in again is what the
 * player can change, and the start screen's name and LOG OUT would claim a session that has ended. It is the one
 * refusal that leaves the start screen; every other keeps the player on it with the server's line. The start screen
 * does nothing for `account`: the API client has already forgotten the account and gone there (`watched` in
 * api.ts, #506, the one place for every screen). Otherwise the
 * run to play: the server's; one played on its own with the reason it is not counted (the server never answered);
 * or, signed out from the start (`null` in), one on its own with nothing to say.
 */
export function afterStart(answer: RunStartResponse | StartRefusal | Uncounted | null): AfterStart {
  if (isRefusal(answer)) return answer.signIn ? { to: 'account', line: answer.refused } : { to: 'start', refusal: answer };
  if (isUncounted(answer)) return { to: 'game', run: { notCounted: answer.uncounted } };
  return { to: 'game', run: answer ? { serverRun: answer } : {} };
}

/**
 * Whether a refused start means the client's idea of the encounter picker is stale: it named an encounter and the
 * server answered `bad-request` (the picker is off there, or it no longer knows the name; docs/design/combat.md §9).
 * The client then asks the server again before the next start.
 *
 * It is an inference, kept on purpose (#483; combat.md §9 "Why the refusal has no code of its own"): `bad-request`
 * is also the answer to a weapon that cannot fight and to a playtest room list, so such a start that named an
 * encounter also puts the row back on the default and asks the picker again. Neither can be sent from the game's
 * screens (the weapon is the one taken from the rack, `rooms` comes only from `__iot.startRun`), and all it costs is
 * a row on the default and one `GET /health`.
 */
export function pickerStale(req: Pick<RunStartRequest, 'encounter'>, res: { ok: boolean; error?: string }): boolean {
  return !res.ok && req.encounter !== undefined && res.error === ApiErrorCode.BadRequest;
}

/** The results screen's line for a run the server did not count: its start or its end refused, with the server's reason. */
export function notCountedLine(reason: string): string {
  return `Not counted: ${reason}`;
}

export function isRefusal(value: RunStartResponse | StartRefusal | Uncounted | null): value is StartRefusal {
  return value !== null && 'refused' in value;
}

export function isUncounted(value: RunStartResponse | StartRefusal | Uncounted | null): value is Uncounted {
  return value !== null && 'uncounted' in value;
}

/**
 * A run's end, sent a second time when the first is never answered (`unanswered`: a network error, the request's
 * timeout, an answer that is not the API's), and only then; the second answer stands, whatever it is (#535). The
 * server may have settled the run on the first: it settles a run once and answers every later end of it with the
 * stored result, also when both are with it at the same moment (docs/design/inventory.md "Runs";
 * apps/server/test/runs.test.ts and runs.postgres.test.ts hold it), so the second end can only tell the screen what
 * is true. A refusal in the server's words is never sent again: nothing was done, and the same log would be refused
 * the same. One retry, not more: a server that is away stays away, and the next start waits behind this end.
 */
export async function endAnswer<T>(send: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  const first = await send();
  return unanswered(first) ? send() : first;
}

function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

export const serverRuns = {
  /**
   * Start a run on the server; null when signed out (the run plays on its own, as the M1 run always did); an
   * Uncounted when the server did not answer (the run plays on its own, the results screen saying why); a
   * StartRefusal when it answered with a refusal (the run must not play, #351).
   */
  begin(req: RunStartRequest): Promise<RunStartResponse | StartRefusal | Uncounted | null> {
    if (!accountStore.current?.kindled) return Promise.resolve(null);
    return inTurn(async () => {
      const res = await api.runStart(req);
      if (!res.ok) console.warn(`run start: ${res.message}`);
      if (pickerStale(req, res)) encounterPicker.forget();
      return beginOutcome(res, req);
    });
  },
  /**
   * Send a run's input log, once more if nobody answers the first (`endAnswer`); the server's answer (also kept as
   * `last`), or null. Both sends are one turn of the queue, so no start comes between them (a start would close the
   * run as abandoned). `now` is the clock the wait for it is counted on (`endWaiting`; the tests pass their own).
   */
  end(runId: string, inputs: readonly number[], now: () => number = Date.now): Promise<RunEndResponse | null> {
    const log = logToSend(inputs).inputs;
    return inTurn(async () => {
      // The first send: the two sends are one wait, counted from here (GAME DESIGN, "Saying that it is waiting").
      endsOut.set(runId, now());
      const res = await endAnswer(() => api.runEnd({ runId, inputs: log })).finally(() => {
        endsOut.delete(runId);
      });
      if (!res.ok) {
        refusals.set(runId, res.message);
        return null;
      }
      last = res.value;
      settles.set(runId, res.value);
      return res.value;
    });
  },
  /**
   * Whether the results screen says "Still waiting for the server." for this run at `now` (#544): its end was first
   * sent `waitingLineMs` ago or more and neither send has been answered or given up. Never before the first send,
   * and never once the settle or the refusal is there to show instead.
   */
  endWaiting(runId: string, now: number = Date.now()): boolean {
    return waitingLineShows(endsOut.get(runId) ?? null, now);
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
