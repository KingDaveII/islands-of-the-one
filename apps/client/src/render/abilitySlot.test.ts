import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { Palette } from '../palette.js';
import { squareSweep } from './pixels.js';
import { abilitySlot } from './ui.js';

interface Fill {
  shape: 'rect' | 'points';
  color: number;
  alpha: number | undefined;
  points?: { x: number; y: number }[];
}

/** A Graphics that records every fill with the colour and the alpha in effect (as given: undefined when left out). */
function recorder(): { g: Phaser.GameObjects.Graphics; fills: Fill[] } {
  const fills: Fill[] = [];
  let color = -1;
  let alpha: number | undefined;
  const g = {
    fillStyle(c: number, a?: number) {
      color = c;
      alpha = a;
      return g;
    },
    fillRect() {
      fills.push({ shape: 'rect', color, alpha });
      return g;
    },
    fillPoints(points: { x: number; y: number }[]) {
      fills.push({ shape: 'points', color, alpha, points });
      return g;
    },
  };
  return { g: g as unknown as Phaser.GameObjects.Graphics, fills };
}

describe("the ability slot's cooldown sweep (readability.md §3, #582)", () => {
  for (const [what, small, inner] of [
    ['an ability slot (20 x 20, inside 16)', false, 16],
    ['the dodge slot (14 x 14, inside 10)', true, 10],
  ] as const) {
    it(`${what}: the sweep is solid ui-panel over the remaining time, drawn last`, () => {
      const { g, fills } = recorder();
      abilitySlot(g, 40, 60, { icon: 'dodge', cooldown: 0.5, locked: false, ready: false, small });
      const sweeps = fills.filter((f) => f.shape === 'points');
      expect(sweeps).toHaveLength(1);
      expect(fills.at(-1)).toBe(sweeps[0]);
      expect(sweeps[0]?.color).toBe(Palette.uiPanel);
      expect(sweeps[0]?.alpha).toBe(1);
      const half = inner / 2;
      expect(sweeps[0]?.points).toEqual(squareSweep(42 + half, 62 + half, half, 0.5, 1));
    });

    it(`${what}: nothing in it is filled with an alpha, cooling, ready or locked`, () => {
      for (const s of [
        { cooldown: 1, locked: false },
        { cooldown: 0.5, locked: false },
        { cooldown: 0, locked: false },
        { cooldown: 0, locked: true },
      ]) {
        const { g, fills } = recorder();
        abilitySlot(g, 0, 0, { icon: 'haul', ready: false, small, ...s });
        expect(fills.length).toBeGreaterThan(3);
        expect(fills.filter((f) => f.alpha !== 1)).toEqual([]);
      }
    });
  }

  it('a slot that is not cooling, and a locked one, draw no sweep', () => {
    for (const s of [
      { cooldown: 0, locked: false },
      { cooldown: 0.5, locked: true },
    ]) {
      const { g, fills } = recorder();
      abilitySlot(g, 0, 0, { icon: 'haul', ready: false, ...s });
      expect(fills.filter((f) => f.shape === 'points')).toEqual([]);
    }
  });
});
