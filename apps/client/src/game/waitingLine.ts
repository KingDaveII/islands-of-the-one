import { API_WAITING_LINE_MS } from '@iot/shared';

/**
 * "Still waiting for the server." (GAME DESIGN, "A server that does not answer" → "Saying that it is waiting", #539;
 * built in #544; how it is drawn: docs/design/readability.md §4, "The waiting line"). Something the player did (a
 * press on the holding or in the inventory, START RUN, a run's end) that is still unanswered after `waitingLineMs`
 * (api.json, 5 s) shows the one line where that request's refusal would show, and the line goes when the answer
 * comes or the client gives the request up (`requestTimeoutMs`). Under the wait nothing is said. No button is
 * redrawn or dimmed for it.
 *
 * No Phaser and no clock here: the caller passes its own `now` (a scene's `time.now`, `Date.now()` for a request
 * that outlives a scene), so the rule is tested without waiting.
 */

/**
 * Whether the line shows: something was sent at `sentAt` (null: nothing is out) and has had no answer for `waitMs`.
 * At the wait exactly it shows; a clock that went backwards shows nothing.
 */
export function waitingLineShows(sentAt: number | null, now: number, waitMs: number = API_WAITING_LINE_MS): boolean {
  return sentAt !== null && now - sentAt >= waitMs;
}

/**
 * Where a request's refusal would show, as the thing that puts the waiting line there (`true`) and takes it away
 * (`false`). Called every frame while the request is out, so it must be cheap when nothing changes, and it finds
 * its panel each time (a panel closed and opened again meanwhile is another object).
 */
export type WaitingPlace = (on: boolean) => void;

/**
 * One request's wait, for a screen that has one request out at a time. `begin` when it is sent, `tick` every frame,
 * `end` when it is answered, by the server or by its timeout: the line leaves its place in that call, before the
 * caller puts the refusal there, so the row changes hands in one frame.
 */
export class WaitingLine {
  private sentAt: number | null = null;
  private place: WaitingPlace | null = null;
  private on = false;

  constructor(private readonly waitMs: number = API_WAITING_LINE_MS) {}

  /** A request goes out at `now`; `place` is its refusal's place, null when its refusal shows nowhere (no place, no line). */
  begin(now: number, place: WaitingPlace | null): void {
    this.end();
    this.sentAt = now;
    this.place = place;
  }

  /** Every frame while the screen is up. */
  tick(now: number): void {
    if (this.sentAt === null) return;
    this.on = waitingLineShows(this.sentAt, now, this.waitMs);
    this.place?.(this.on);
  }

  /** The answer came, or the client gave up: the line goes now. Answers whether it was showing (had reached its wait). */
  end(): boolean {
    const shown = this.on;
    if (this.sentAt !== null) this.place?.(false);
    this.sentAt = null;
    this.place = null;
    this.on = false;
    return shown;
  }

  /** Forget the request without touching its place (a new opening of the screen: the place is gone with the old one). */
  drop(): void {
    this.sentAt = null;
    this.place = null;
    this.on = false;
  }

  /** Whether a request is out. */
  get out(): boolean {
    return this.sentAt !== null;
  }

  /** Whether the line shows as of the last `tick`. */
  get showing(): boolean {
    return this.on;
  }
}
