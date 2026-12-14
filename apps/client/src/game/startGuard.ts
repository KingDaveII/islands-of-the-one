import { controlsData } from '@iot/shared';

/**
 * The start screen's guard on START RUN by press (GAME DESIGN, Controls → Menu, decided 2026-12-11; #299, #310): for
 * `ui.startGuardMs` after arriving, Shift+Enter and the pad's Start / Options do nothing, so a double-tap of the
 * Options that left the holding (or a run) never starts a run. A press inside the guard is dropped, never queued: it
 * starts nothing when the guard ends. A click or tap on the START RUN button is never guarded (it is aimed), and
 * nothing else on the screen is. The rule that a button held on arrival counts only after its release stays the
 * edge tracker's (`padEdgeState`), beside this one. Pure, with the clock passed in, so it is tested in node.
 */

/** The guard's length, ms (controls.json `ui.startGuardMs`). */
export const START_GUARD_MS: number = controlsData.ui.startGuardMs;

export class StartGuard {
  private arrivedAt = Number.NEGATIVE_INFINITY;

  constructor(readonly guardMs: number = START_GUARD_MS) {}

  /** The screen opened at `now` (ms): the guard runs from here. */
  arrive(now: number): void {
    this.arrivedAt = now;
  }

  /** Whether a START RUN press at `now` (ms) counts: only once the guard has passed. */
  allows(now: number): boolean {
    return now - this.arrivedAt >= this.guardMs;
  }
}
