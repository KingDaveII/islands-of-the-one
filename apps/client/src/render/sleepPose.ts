import { SPRITE_FACINGS, type SpriteSheet } from '@iot/shared';
import { TURN } from '@iot/sim';
import { sheetFacing, type KindledPose } from './animState.js';

/**
 * The sit pose (M2 Task 7): `sit` when the sheet has the row (2 facings, S
 * or E, by the angle to the post), frame 0, held. Without the row the
 * stand-in is `idle_S`: the Kindled sits with its back to the post (ART,
 * 2026-10-19), so it faces the player, never the post, and nothing turns
 * round when the row lands.
 */
export function sitPose(sheet: SpriteSheet, angle: number): KindledPose {
  const FACING_S_ANGLE = TURN / 4; // The sim's angle: clockwise from east, screen y down, so a quarter turn faces south.
  if (SPRITE_FACINGS.some((f) => `sit_${f}` in sheet.anims)) {
    const facing = sheetFacing(sheet, 'sit', angle);
    return { name: 'sit', facing, anim: `sit_${facing}`, frame: 0 };
  }
  const facing = sheetFacing(sheet, 'idle', FACING_S_ANGLE);
  return { name: 'idle', facing, anim: `idle_${facing}`, frame: 0 };
}

/**
 * Whether sleep lies the Kindled down after it sits (#275): the sheet has
 * `sit` and `lie_down` in the facing the Kindled sits in. `lie_down` plays in
 * the sit's own facing, never a facing of its own, so nothing turns round.
 */
export function sleepLiesDown(sheet: SpriteSheet, angle: number): boolean {
  const sit = sitPose(sheet, angle);
  return sit.name === 'sit' && `lie_down_${sit.facing}` in sheet.anims;
}

/**
 * The sleep pose `elapsedMs` after SLEEP was pressed (#275): `sitPose` for
 * `sitMs`, then, where the sheet lies down (`sleepLiesDown`), `lie_down` in
 * the same facing at its own frame rate, once, its last frame held until the
 * cut. Without the row, the sit (or its `idle_S` stand-in) holds to the cut,
 * as before.
 */
export function sleepPose(sheet: SpriteSheet, angle: number, elapsedMs: number, sitMs: number): KindledPose {
  const sit = sitPose(sheet, angle);
  if (elapsedMs < sitMs || !sleepLiesDown(sheet, angle)) return sit;
  const anim = `lie_down_${sit.facing}`;
  const row = sheet.anims[anim];
  const n = row?.frames.length ?? 1;
  const rate = row?.frameRate ?? 0;
  const frame = rate > 0 ? Math.min(n - 1, Math.floor(((elapsedMs - sitMs) * rate) / 1000)) : n - 1;
  return { name: 'lie_down', facing: sit.facing, anim, frame };
}

/** How long after SLEEP the scene cuts to the sleep screen: `sitMs`, plus `lieMs` where the Kindled lies down. */
export function sleepCutMs(sheet: SpriteSheet, angle: number, sitMs: number, lieMs: number): number {
  return sitMs + (sleepLiesDown(sheet, angle) ? lieMs : 0);
}
