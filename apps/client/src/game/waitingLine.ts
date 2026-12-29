import { API_WAITING_LINE_MS } from '@iot/shared';

/**
 * "Still waiting for the server." (GAME DESIGN, "A server that does not answer" → "Saying that it is waiting", #539;
 * built in #544; how it is drawn: docs/design/readability.md §4, "The waiting line"). Something the player did (a
 * press on the holding or in the inventory, START RUN, a run's end) that is still unanswered after `waitingLineMs`
 * (api.json, 5 s) shows the one line where that request's refusal would show, and the line goes when the answer
 * comes or the client gives the request up (`requestTimeoutMs`). Under the wait nothing is said. No button is
 * redrawn or dimmed for it.
 *
 * The row is shared with the lines the screen says by itself. The request's own answer always takes the row (the
 * wait ends first). A line the screen puts there while the request is still out keeps the row for its own life: the
 * waiting line stands back until that life is over, then returns if the request is still out (`waitingLineHasRow`,
 * `WaitingLine.yieldRow`, #552). No screen writes such a line today: build mode's "Tap again to build" was the one,
 * and it is no longer written while a request is out (GAME DESIGN #557, built in #554). The rule is kept, tested,
 * for the next line that would.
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
 * Whether the waiting line has the row on this frame: it shows (`waitingLineShows`) and no line the screen put there
 * by itself is still in its life. `localUntil` is when that local line's life ends (null: there is none); at that
 * moment exactly the row is the waiting line's again, the frame the local line goes.
 */
export function waitingLineHasRow(
  sentAt: number | null,
  now: number,
  localUntil: number | null,
  waitMs: number = API_WAITING_LINE_MS,
): boolean {
  return waitingLineShows(sentAt, now, waitMs) && (localUntil === null || now >= localUntil);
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
  /** When the local line that took the row goes (`yieldRow`); null with none. */
  private localUntil: number | null = null;

  constructor(private readonly waitMs: number = API_WAITING_LINE_MS) {}

  /** A request goes out at `now`; `place` is its refusal's place, null when its refusal shows nowhere (no place, no line). */
  begin(now: number, place: WaitingPlace | null): void {
    this.end();
    this.sentAt = now;
    this.place = place;
  }

  /**
   * The screen put a line of its own in this request's place at `now`, to live `lifeMs` (a line that is not the
   * request's answer; no caller today, #554). It keeps the row for that life, whether the
   * waiting line was showing yet or not; after it the waiting line is back while the request is still out. The
   * caller has written its line already, so the place is not touched here. Nothing when no request is out: a line
   * shown then is nobody's to take. A later local line replaces the earlier one's life.
   */
  yieldRow(now: number, lifeMs: number): void {
    if (this.sentAt === null) return;
    this.localUntil = now + lifeMs;
  }

  /** Every frame while the screen is up. */
  tick(now: number): void {
    if (this.sentAt === null) return;
    this.on = waitingLineShows(this.sentAt, now, this.waitMs);
    if (this.localUntil !== null && now >= this.localUntil) this.localUntil = null;
    this.place?.(waitingLineHasRow(this.sentAt, now, this.localUntil, this.waitMs));
  }

  /** The answer came, or the client gave up: the line goes now. Answers whether it was showing (had reached its wait). */
  end(): boolean {
    const shown = this.on;
    if (this.sentAt !== null) this.place?.(false);
    this.sentAt = null;
    this.place = null;
    this.on = false;
    this.localUntil = null;
    return shown;
  }

  /** Forget the request without touching its place (a new opening of the screen: the place is gone with the old one). */
  drop(): void {
    this.sentAt = null;
    this.place = null;
    this.on = false;
    this.localUntil = null;
  }

  /** Whether a request is out. */
  get out(): boolean {
    return this.sentAt !== null;
  }

  /** Whether the request had reached its wait as of the last `tick` (the line shows, unless a local line has the row). */
  get showing(): boolean {
    return this.on;
  }
}
