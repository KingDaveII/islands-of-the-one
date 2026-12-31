/**
 * The left stick's deadzone, the pad's and the touch stick's (controls.md §6): a tilt of this length or less walks
 * nobody (`quantizeMove`). Its own file, with nothing imported, so a rule tested in node can read the walk's own
 * number (game/awayClose.ts: rest under the away card is this, #625).
 */
export const STICK_DEADZONE = 0.2;
