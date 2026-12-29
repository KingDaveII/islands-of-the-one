import { describe, expect, it } from 'vitest';
import { controlsData, defaultTuning } from '@iot/shared';
import { aimLineShows } from './aimGuide.js';
import { worldPx } from './scale.js';
import { GUIDE_START } from './world.js';

/** Both lines start `GUIDE_START` sim px out, in world px; the aim line is `touch.aimLinePx` long from there. */
const START = worldPx(GUIDE_START);
const LINE = controlsData.touch.aimLinePx;

describe('the touch aim line under the Haul guide (readability.md §2, #594)', () => {
  it('is drawn when no guide is (the Haul cooling down or locked)', () => {
    expect(aimLineShows(0, START, LINE)).toBe(true);
  });

  it('is not drawn where the guide reaches at least as far as its end', () => {
    expect(aimLineShows(START + LINE, START, LINE)).toBe(false);
    expect(aimLineShows(START + LINE + 1, START, LINE)).toBe(false);
    expect(aimLineShows(224, START, LINE)).toBe(false);
  });

  it('is drawn where a wall cuts the guide short of its end', () => {
    expect(aimLineShows(START + LINE - 1, START, LINE)).toBe(true);
    expect(aimLineShows(START + 4, START, LINE)).toBe(true);
  });

  it('is never drawn while no button is dragged', () => {
    expect(aimLineShows(0, START, 0)).toBe(false);
    expect(aimLineShows(224, START, 0)).toBe(false);
  });

  it('the whole guide of the shipped Haul outreaches the shipped aim line', () => {
    const haul = defaultTuning.weapons.hookblade.abilities[0]?.haul;
    expect(haul).toBeDefined();
    // The guide on open floor ends at the Haul's range (sim px), drawn in world px.
    expect(aimLineShows(worldPx(haul?.rangePx ?? 0), START, LINE)).toBe(false);
  });
});
