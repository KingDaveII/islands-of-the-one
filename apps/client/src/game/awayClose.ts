/**
 * What closes the While you were away card (GAME DESIGN, Spaces and interaction → "While you were away", ruled
 * 2026-12-30 on #616; built in #617; holding.md §13 "Dismissing"). The card closes only on a **new** input: a key,
 * mouse button, pad button or finger that goes down while it is up, or the left stick pushed out from rest. What
 * is already down or pushed when the card comes up does not close it, nor does its release. The card can come up
 * under a player who is already walking, and closing it marks it seen, so it never comes back.
 *
 * Pure, so the rule is tested in node; the holding scene only feeds it (scenes/HoldingScene.ts).
 */

/** How far the left stick travels on an axis before it counts as pushed: the menus' threshold, half its travel. */
export const AWAY_STICK_PUSH = 0.5;

/** The left stick under an open card: whether it has been at rest since the card opened. */
export interface AwayStick {
  rested: boolean;
}

/** The stick's state as a card opens: not yet seen at rest, so a stick already pushed closes nothing. */
export function awayStickOpened(): AwayStick {
  return { rested: false };
}

/**
 * One frame's reading of the left stick under the open card. At rest is within `AWAY_STICK_PUSH` on both axes;
 * pushed is past it on either. A push closes the card only once the stick has been at rest since the card opened:
 * a stick held out as the card opens, or swung from one direction to another without coming back, closes nothing.
 * No pad connected reads as a stick at rest (0, 0).
 */
export function awayStickStep(stick: AwayStick, x: number, y: number): { stick: AwayStick; closes: boolean } {
  const pushed = Math.abs(x) > AWAY_STICK_PUSH || Math.abs(y) > AWAY_STICK_PUSH;
  if (!pushed) return { stick: { rested: true }, closes: false };
  return { stick, closes: stick.rested };
}

/**
 * Whether a `keydown` closes the card: only a key going down. A held key's auto-repeat is not a press (the browser
 * marks it `repeat`): a key held as the card opens, or held since before the scene had its keys, closes nothing.
 */
export function awayKeyCloses(e: { repeat?: boolean }): boolean {
  return e.repeat !== true;
}
