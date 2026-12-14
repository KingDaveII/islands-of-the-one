import { controlsData } from '@iot/shared';

/**
 * A control that acts only on a second press within a window (GAME DESIGN,
 * 2026-10-21; Esc and Options joined 2026-12-10, #281 and #284): leaving a run,
 * so a stray thumb or key never ends one. The gear (tapped or clicked), Esc and
 * the pad's Options all feed the same rule. The first press arms it and shows
 * the line for the kind of input that armed it (`LEAVE_RUN_LINES`); a second
 * press of the same kind within `windowMs` confirms; a press of another kind
 * arms it again with its own line; after the window it lapses. Pure, so it is
 * tested in node.
 */

/**
 * The kind of input that pressed: a finger on the gear, the mouse on the gear, or a key or pad button (Esc, Options).
 * The line follows the input that armed the rule, not the device last seen (GAME DESIGN, #281).
 */
export type LeaveInput = 'touch' | 'mouse' | 'press';

/** The line shown while leaving is armed by a tap on the gear (GAME DESIGN's, final: it names the run, so nobody reads it as quitting the game). */
export const LEAVE_RUN_AGAIN = 'Tap again to leave the run.';

/** The armed line per kind of input (GAME DESIGN, 2026-12-10, #281; Controls → Menu in game-design.md). */
export const LEAVE_RUN_LINES: Readonly<Record<LeaveInput, string>> = {
  touch: LEAVE_RUN_AGAIN,
  mouse: 'Click again to leave the run.',
  press: 'Press again to leave the run.',
};

/** The window for leaving a run, ms (controls.json `ui.leaveConfirmMs`; a client number, never the sim's). */
export const LEAVE_CONFIRM_MS: number = controlsData.ui.leaveConfirmMs;

export class TapAgain {
  private armedAt = Number.NEGATIVE_INFINITY;
  private armedBy: LeaveInput = 'touch';

  constructor(readonly windowMs: number) {}

  /**
   * A press at `now` (ms) from `input`: true when it confirms (a second press of the same kind within the window);
   * otherwise it arms, with this input's line (a press of another kind re-arms rather than confirms).
   */
  tap(now: number, input: LeaveInput = 'touch'): boolean {
    if (this.armed(now) && this.armedBy === input) {
      this.reset();
      return true;
    }
    this.armedAt = now;
    this.armedBy = input;
    return false;
  }

  /** Whether a first press is waiting for its second at `now`. */
  armed(now: number): boolean {
    return now - this.armedAt <= this.windowMs;
  }

  /** The kind of input that armed it, while armed at `now`; else null. */
  armedInput(now: number): LeaveInput | null {
    return this.armed(now) ? this.armedBy : null;
  }

  reset(): void {
    this.armedAt = Number.NEGATIVE_INFINITY;
  }
}

/** What the leave rule shows on one frame: the gear's note, and whether the room counter hides. */
export interface LeaveRunView {
  note: string | null;
  roomHidden: boolean;
}

/**
 * The gear's line and the room counter from one decision (ART on #136, decided by David 2026-12-07). The gear shows
 * on every device (#244), so the line shows from a first press to the end of the window whatever the device, worded
 * for the input that armed it (#281). On touch the line sits on the room counter's row and covers it, so the counter
 * hides exactly while it shows; with a mouse or a pad the gear sits left of the counter's panel and the line left of
 * the gear, so the counter stays. `touch` is whether the touch layer draws this frame. Both switch in one frame,
 * never a fade.
 */
export function leaveRunView(gear: TapAgain, now: number, touch: boolean): LeaveRunView {
  const by = gear.armedInput(now);
  return { note: by === null ? null : LEAVE_RUN_LINES[by], roomHidden: touch && by !== null };
}
