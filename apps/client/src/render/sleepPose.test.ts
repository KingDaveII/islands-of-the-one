import { SLEEP_LIE_MS, SLEEP_SIT_MS, spriteSheets, type SpriteSheet } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { PLAYER_SHEATHED_SHEET } from './characters.js';
import { sitPose, sleepCutMs, sleepLiesDown, sleepPose } from './sleepPose.js';

/**
 * Sleep at the Writ post (M2 Task 7, #275): sit for `sleepSitMs`, then, where
 * the sheathed sheet has the row, `lie_down` in the same facing (3 frames at
 * 6 fps, once, the last held) for `sleepLieMs`, then the cut.
 */
const ASH = spriteSheets[PLAYER_SHEATHED_SHEET];
const NORTH = 3072; // The post due north of the Kindled, in the sim's 1/4096 turn (0 east, screen y down).
const WEST = 2048;
const EAST = 0;
const without = (sheet: SpriteSheet, prefix: string): SpriteSheet => ({
  ...sheet,
  anims: Object.fromEntries(Object.entries(sheet.anims).filter(([k]) => !k.startsWith(prefix))),
});
const at = (sheet: SpriteSheet, angle: number, ms: number): string => {
  const p = sleepPose(sheet, angle, ms, SLEEP_SIT_MS);
  return `${p.anim}/${p.frame}`;
};

describe('sleep: sit, then lie_down (#275)', () => {
  it("plays Ash's sit, then lie_down in the same facing, frame by frame at 6 fps, the last frame held to the cut", () => {
    expect(ASH.anims.lie_down_S?.frameRate).toBe(6);
    const s = SLEEP_SIT_MS;
    const seq = [0, s - 1, s, s + 166, s + 167, s + 333, s + 334, s + SLEEP_LIE_MS - 1].map((ms) => at(ASH, NORTH, ms));
    expect(seq).toEqual([
      'sit_S/0',
      'sit_S/0',
      'lie_down_S/0',
      'lie_down_S/0',
      'lie_down_S/1',
      'lie_down_S/1',
      'lie_down_S/2',
      'lie_down_S/2',
    ]);
    expect(sleepPose(ASH, NORTH, SLEEP_SIT_MS + 600, SLEEP_SIT_MS)).toEqual({ name: 'lie_down', facing: 'S', anim: 'lie_down_S', frame: 2 });
    expect(sleepLiesDown(ASH, NORTH)).toBe(true);
    expect(sleepCutMs(ASH, NORTH, SLEEP_SIT_MS, SLEEP_LIE_MS)).toBe(SLEEP_SIT_MS + SLEEP_LIE_MS);
    // The lie plays out before the cut: 3 frames at 6 fps is 500 ms.
    expect(SLEEP_LIE_MS).toBeGreaterThanOrEqual(500);
  });

  it('lies down in whichever facing it sat in: E for a post to the east or west (W has no row and maps to E, never flipped)', () => {
    for (const angle of [WEST, EAST]) {
      expect(sitPose(ASH, angle).anim).toBe('sit_E');
      expect([0, 600, 800, 1000].map((ms) => sleepPose(ASH, angle, ms, 600)).map((p) => `${p.anim}/${p.frame}`)).toEqual(['sit_E/0', 'lie_down_E/0', 'lie_down_E/1', 'lie_down_E/2']);
    }
  });

  it("keeps today's behaviour on a sheet without lie_down: the sit holds to the cut at sleepSitMs", () => {
    const noLie = without(ASH, 'lie_down_');
    expect(sleepLiesDown(noLie, NORTH)).toBe(false);
    expect([0, SLEEP_SIT_MS, SLEEP_SIT_MS + 900].map((ms) => at(noLie, NORTH, ms))).toEqual(['sit_S/0', 'sit_S/0', 'sit_S/0']);
    expect(sleepCutMs(noLie, NORTH, SLEEP_SIT_MS, SLEEP_LIE_MS)).toBe(SLEEP_SIT_MS);
  });

  it('never lies down from the idle stand-in: without sit, idle_S holds to the cut even where lie_down is there', () => {
    const noSit = without(ASH, 'sit_');
    expect(sleepLiesDown(noSit, NORTH)).toBe(false);
    expect([0, SLEEP_SIT_MS + 600].map((ms) => at(noSit, NORTH, ms))).toEqual(['idle_S/0', 'idle_S/0']);
    expect(sleepCutMs(noSit, WEST, SLEEP_SIT_MS, SLEEP_LIE_MS)).toBe(SLEEP_SIT_MS);
  });
});
