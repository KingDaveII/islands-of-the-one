import { controlsData } from '@iot/shared';
import type { StartPadPress } from './gamepad.js';

/**
 * The start screen's guard on its two guarded presses (GAME DESIGN, Controls → Menu, decided 2026-12-11 and widened
 * 2026-12-12; #299, #310, #343): for `ui.startGuardMs` after arriving, START RUN by press (Shift+Enter, the pad's
 * Start / Options) and LOG OUT by press (Esc, Circle) do nothing. Options, Esc and Circle all leave the holding, so
 * a double-tap of any of them never starts a run or ends the session. A press inside the guard is dropped, never
 * queued: it does nothing when the guard ends. A click or tap on either button is never guarded (it is aimed), and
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

  /** Whether a guarded press (START RUN, LOG OUT) at `now` (ms) counts: only once the guard has passed. */
  allows(now: number): boolean {
    return now - this.arrivedAt >= this.guardMs;
  }
}

/** The start screen's presses the guard covers: START RUN and LOG OUT. Everything else is one press from undone. */
export const GUARDED_START_PRESSES: readonly StartPadPress[] = ['run', 'logout'];

/**
 * One press on the start screen, from a key or the pad, through the guard: a guarded press (`GUARDED_START_PRESSES`)
 * inside the guard is dropped (null), every other press passes at any time. The scene acts on what comes back, so
 * Esc and Circle, Shift+Enter and Options take the same path (#343).
 */
export function guardStartPress(press: StartPadPress, guard: StartGuard, now: number): StartPadPress {
  if (press !== null && GUARDED_START_PRESSES.includes(press) && !guard.allows(now)) return null;
  return press;
}
