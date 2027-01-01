/**
 * The sticks' numbers that more than one file reads, each under one name (#628): the deadzone (the left stick's walk,
 * the touch stick's, and either stick of a pad as "the pad is in use") and the menus' threshold (the left stick only).
 * The right stick's aim has a third number of its own, `AIM_DEADZONE` in game/controls.ts (0.35), read there alone.
 * This file imports nothing, so a rule tested in node can read them (game/awayClose.ts, #625).
 */

/**
 * The stick's deadzone, the pad's and the touch stick's (controls.md §6): a tilt of this length or less walks nobody
 * (`quantizeMove`), and a pad's stick tilted further than this, either one, is the pad in use (controls.md §5, "a
 * stick leaving its deadzone": `padSnapshot` in game/gamepad.ts). Rest under the away card is this too
 * (game/awayClose.ts).
 */
export const STICK_DEADZONE = 0.2;

/**
 * The menus' threshold: the left stick is a D-pad press once it is past half its travel on an axis (the inventory's
 * focus, the holding's panels, the talk box and build mode, and the push that closes the away card). Not a deadzone:
 * between `STICK_DEADZONE` and this the stick walks the Kindled and steps no menu.
 */
export const MENU_STICK_PUSH = 0.5;
