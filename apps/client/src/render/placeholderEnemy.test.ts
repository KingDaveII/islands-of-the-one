import { ENEMY_KINDS } from '@iot/sim';
import { spriteSheets } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { Palette, Tokens } from '../palette.js';
import { hasPlaceholder, placeholderLift, placeholderRects, type PlaceholderLook } from './placeholderEnemy.js';

/**
 * The engine's stand-in for an enemy without a sheet (UN-1: the Scratcher,
 * docs/tasks/enemy-families-plan.md §2 rule 8): palette tokens, whole pixels,
 * the reserved signal colours only where every enemy shows them.
 */

const REST: PlaceholderLook = { flip: false, telegraph: false, flash: false, carrying: false };
const SIGNALS = [Palette.hit, Palette.telegraph, Palette.telegraphDark, Palette.trail];
const colors = (look: PlaceholderLook) => new Set(placeholderRects('scratcher', look).map((r) => r.color));

describe('the stand-in for an enemy without a sheet', () => {
  it('every enemy kind has a sheet or a stand-in', () => {
    const sheets = Object.keys(spriteSheets);
    for (const kind of ENEMY_KINDS) {
      expect(sheets.includes(`husk-${kind}`) || hasPlaceholder(kind), kind).toBe(true);
    }
    expect(hasPlaceholder('scratcher')).toBe(true);
    expect(hasPlaceholder('peeling')).toBe(false);
    expect(placeholderRects('peeling', REST)).toEqual([]);
  });

  it('is whole pixels in palette tokens, and at rest uses no signal colour', () => {
    const tokens = new Set<number>(Object.values(Tokens));
    for (const look of [REST, { ...REST, carrying: true }, { ...REST, telegraph: true }, { ...REST, flash: true }]) {
      for (const r of placeholderRects('scratcher', look)) {
        expect([r.x, r.y, r.w, r.h].every(Number.isInteger)).toBe(true);
        expect(r.w > 0 && r.h > 0).toBe(true);
        expect(tokens.has(r.color)).toBe(true);
      }
    }
    for (const c of colors(REST)) expect(SIGNALS).not.toContain(c);
    for (const c of colors({ ...REST, carrying: true })) expect(SIGNALS).not.toContain(c);
  });

  it('stands on its feet: nothing below the ground line, about a light enemy tall', () => {
    const rects = placeholderRects('scratcher', REST);
    expect(Math.max(...rects.map((r) => r.y + r.h))).toBe(0);
    expect(placeholderLift('scratcher')).toBe(27);
  });

  it('lights its pouch only while it carries Sparkglass', () => {
    expect(colors(REST).has(Palette.spark)).toBe(false);
    expect(colors({ ...REST, carrying: true }).has(Palette.spark)).toBe(true);
  });

  it('winds up in the telegraph pink with an arm out, and flashes signal-hit white', () => {
    const windup = placeholderRects('scratcher', { ...REST, telegraph: true });
    expect(windup.some((r) => r.color === Palette.telegraph)).toBe(true);
    expect(windup.length).toBeGreaterThan(placeholderRects('scratcher', REST).length);
    expect(Math.max(...windup.map((r) => r.x + r.w))).toBeGreaterThan(Math.max(...placeholderRects('scratcher', REST).map((r) => r.x + r.w)));
    expect([...colors({ ...REST, flash: true })]).toEqual([Palette.hit]);
    expect([...colors({ ...REST, flash: true, telegraph: true, carrying: true })]).toEqual([Palette.hit]);
  });

  it('has a hollow-below face in normal ink, and no dream-night anywhere (readability.md §2e rule 1)', () => {
    // The face is the 6 x 4 rect in the hood; the same rect in every ink.
    const face = (look: PlaceholderLook) => placeholderRects('scratcher', look).find((r) => r.x === -1 && r.y === -23 && r.w === 6 && r.h === 4);
    expect(face(REST)?.color).toBe(Tokens.hollowBelow);
    expect(face({ ...REST, carrying: true })?.color).toBe(Tokens.hollowBelow);
    expect(face({ ...REST, telegraph: true })?.color).toBe(Palette.telegraphDark);
    expect(face({ ...REST, flash: true })?.color).toBe(Palette.hit);
    for (const look of [REST, { ...REST, carrying: true }, { ...REST, telegraph: true }, { ...REST, flash: true }]) {
      expect(colors(look).has(Tokens.dreamNight)).toBe(false);
    }
  });

  it('mirrors about its feet when it faces west', () => {
    const east = placeholderRects('scratcher', { ...REST, telegraph: true });
    const west = placeholderRects('scratcher', { ...REST, telegraph: true, flip: true });
    expect(west.map((r) => ({ ...r, x: -r.x - r.w }))).toEqual(east);
    expect(Math.min(...west.map((r) => r.x))).toBe(-Math.max(...east.map((r) => r.x + r.w)));
  });
});
