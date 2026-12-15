import { existsSync } from 'node:fs';
import { spriteSheetSpec } from '@iot/shared';
import { SUB } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { DEPTH } from './depth.js';
import { bodyDepth } from './feet.js';
import { pickupFrameAt } from './pickupSprites.js';
import { placedDepth, placedHasShadow, placedSheetName } from './placedPickups.js';
import { optionalSheet } from './spriteSheets.js';

const onDisk = (name: string): boolean => existsSync(new URL(`../../../../packages/shared/assets/sprites/${name}.json`, import.meta.url));

describe('a placed Pickup and its bare cell (readability.md §2f, #377)', () => {
  it('draws the standing thing from prop-<id> and the bare cell from prop-<id>-bare', () => {
    expect(placedSheetName('glowing-shell', 'standing')).toBe('prop-glowing-shell');
    expect(placedSheetName('glowing-shell', 'bare')).toBe('prop-glowing-shell-bare');
    expect(spriteSheetSpec('prop-glowing-shell').kind).toBe('prop');
    expect(spriteSheetSpec('prop-glowing-shell-bare').kind).toBe('prop');
  });

  it('y-sorts the standing thing with the bodies by its base, like a chest; the bare cell lies in the floor, under the shadows and every body', () => {
    const y = 200 * SUB;
    expect(placedDepth('standing', y)).toBe(bodyDepth({ kind: 'prop' }, 200));
    // A Kindled whose feet are below the thing's base draws over it; one above it, under it.
    expect(bodyDepth({ kind: 'kindled' }, 200)).toBeGreaterThan(placedDepth('standing', y));
    expect(bodyDepth({ kind: 'kindled' }, 190)).toBeLessThan(placedDepth('standing', y));
    expect(placedDepth('bare', y)).toBe(DEPTH.bareCell);
    expect(DEPTH.bareCell).toBeGreaterThan(DEPTH.roomDoors);
    expect(DEPTH.bareCell).toBeLessThan(DEPTH.floor);
    expect(bodyDepth({ kind: 'kindled' }, 0)).toBeGreaterThan(DEPTH.bareCell);
  });

  it('gives the standing thing the grounding shadow and the bare cell none', () => {
    expect(placedHasShadow('standing')).toBe(true);
    expect(placedHasShadow('bare')).toBe(false);
  });

  it.runIf(onDisk('prop-glowing-shell') && onDisk('prop-glowing-shell-bare'))(
    "loads the Glowing Shell's sheets: idle of 6 frames at 3 fps looping on the clock, and a bare cell of one held frame",
    () => {
      const shell = optionalSheet('prop-glowing-shell');
      const bare = optionalSheet('prop-glowing-shell-bare');
      if (!shell || !bare) throw new Error('the Glowing Shell sheets are on disk but did not load');
      expect(shell.anims.idle?.frames).toHaveLength(6);
      expect(shell.anims.idle?.frameRate).toBe(3);
      expect([0, 333, 334, 1999, 2000].map((t) => pickupFrameAt(shell, t))).toEqual(['idle_0', 'idle_0', 'idle_1', 'idle_5', 'idle_0']);
      expect(bare.anims.idle?.frames).toEqual(['idle_0']);
      expect([0, 5000].map((t) => pickupFrameAt(bare, t))).toEqual(['idle_0', 'idle_0']);
    },
  );
});
