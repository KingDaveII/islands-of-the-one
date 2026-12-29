import { controlsData, defaultTuning, roomTemplates } from '@iot/shared';
import { createRun, SUB, TURN, type Run } from '@iot/sim';
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { Palette } from '../palette.js';
import { pixelLine } from './pixels.js';
import { worldPx } from './scale.js';
import { drawAimLines, GUIDE_START } from './world.js';

/**
 * The hookup of `aimLineShows` (#594), through what the renderer draws (#601): `drawAimLines` is the one place the
 * world's frame draws the Haul guide and the touch aim line, here on a Graphics that only records its fills.
 */

/** A Graphics that records each 1 px fill as `x,y` with its colour. */
function recorder(): { g: Phaser.GameObjects.Graphics; dots: () => string[]; colors: () => Set<number> } {
  const drawn: { x: number; y: number; color: number }[] = [];
  let color = -1;
  const g = {
    fillStyle(c: number) {
      color = c;
      return g;
    },
    fillRect(x: number, y: number, w: number, h: number) {
      expect([w, h]).toEqual([1, 1]);
      drawn.push({ x, y, color });
      return g;
    },
  };
  return {
    g: g as unknown as Phaser.GameObjects.Graphics,
    dots: () => drawn.map((d) => `${d.x},${d.y}`).sort(),
    colors: () => new Set(drawn.map((d) => d.color)),
  };
}

/**
 * Seed 591's first room from the Kindled's start (the room of tools/screenshots-594.mjs): 187 degrees (0 east,
 * clockwise on screen) is open floor for the Haul's whole range, and an aim where the two lines round apart.
 */
const SEED = 591;
const AIM = Math.round((187 / 360) * TURN);
const LINE = controlsData.touch.aimLinePx;
const START = worldPx(GUIDE_START);

function fresh(): { run: Run; player: { x: number; y: number }; range: number } {
  const run = createRun({ seed: SEED, tuning: defaultTuning, rooms: [...roomTemplates], weapon: 'hookblade' });
  const p = run.state.player;
  const haul = run.params.weapon.abilities[0]?.haul;
  expect(haul).toBeDefined();
  return { run, player: { x: Math.round(worldPx(p.x / SUB)), y: Math.round(worldPx(p.y / SUB)) }, range: worldPx((haul?.range ?? 0) / SUB) };
}

/** The dots of a dotted line along the aim from the lines' start to `end` world px from the Kindled, as the renderer walks it. */
function lineTo(player: { x: number; y: number }, end: number): string[] {
  const rec = recorder();
  const a = (AIM / TURN) * Math.PI * 2;
  const y = player.y - worldPx(3);
  pixelLine(rec.g, player.x + Math.cos(a) * START, y + Math.sin(a) * START, player.x + Math.cos(a) * end, y + Math.sin(a) * end, Palette.guide, 4);
  return rec.dots();
}

describe("the frame's aim lines: the Haul guide and the touch aim line (readability.md §2, #594, #601)", () => {
  it('at this aim the aim line alone would put dots beside the guide (else the cases below show nothing)', () => {
    const { player, range } = fresh();
    const guide = new Set(lineTo(player, range));
    const stray = lineTo(player, START + LINE).filter((d) => !guide.has(d));
    expect(range).toBeGreaterThan(START + LINE);
    expect(stray.length).toBeGreaterThan(0);
  });

  it('the Haul ready on open floor, a button dragged: the whole guide and not one dot of the aim line beside it', () => {
    const { run, player, range } = fresh();
    const rec = recorder();
    drawAimLines(rec.g, run, player, AIM, LINE);
    expect(rec.dots()).toEqual(lineTo(player, range));
    expect(rec.colors()).toEqual(new Set([Palette.guide]));
  });

  it('the Haul ready, no button dragged: the guide alone', () => {
    const { run, player, range } = fresh();
    const rec = recorder();
    drawAimLines(rec.g, run, player, AIM, 0);
    expect(rec.dots()).toEqual(lineTo(player, range));
  });

  it('the Haul cooling down, a button dragged: the aim line alone, touch.aimLinePx long', () => {
    const { run, player } = fresh();
    run.state.player.cooldowns[0] = 30;
    const rec = recorder();
    drawAimLines(rec.g, run, player, AIM, LINE);
    expect(rec.dots()).toEqual(lineTo(player, START + LINE));
    expect(rec.colors()).toEqual(new Set([Palette.guide]));
  });

  it('the Haul cooling down, no button dragged: nothing', () => {
    const { run, player } = fresh();
    run.state.player.cooldowns[0] = 30;
    const rec = recorder();
    drawAimLines(rec.g, run, player, AIM, 0);
    expect(rec.dots()).toEqual([]);
  });
});
