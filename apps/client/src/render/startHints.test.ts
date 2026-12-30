import { glyphOf, silkscreenFont, tiny5Font } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import type { Device } from '../game/activeDevice.js';
import { DEFAULT_PRESET_ID, presetById, PRESETS, type PadFamily } from '../game/gamepad.js';
import { UI_W } from '../game/view.js';
import { hintItemGap, hintRowWidth, WRITTEN_KEY_CLEAR, type HintItem } from './hintItems.js';
import {
  bladeClearance,
  HINT_PANEL_CX,
  hintPanelLeft,
  KINDLED_BLADE_REACH_EAST,
  START_BLADE_CLEARANCE,
  START_KINDLED_X,
  startHintLines,
  startHintPanelWidth,
} from './startHints.js';
import { drawKindled } from './world.js';

/** Every hint panel the start screen can show: each device, the picker on and off, each pad preset in each family. */
function everyPanel(): { what: string; lines: HintItem[][]; width: number | null }[] {
  const out: { what: string; lines: HintItem[][]; width: number | null }[] = [];
  const devices: Device[] = ['keyboard', 'gamepad', 'touch'];
  const families: PadFamily[] = ['ps', 'xb'];
  for (const device of devices) {
    for (const picker of [true, false]) {
      for (const preset of device === 'gamepad' ? PRESETS : PRESETS.slice(0, 1)) {
        for (const family of device === 'gamepad' ? families : families.slice(0, 1)) {
          const lines = startHintLines(device, picker, preset, family);
          const pad = device === 'gamepad' ? ` (${preset.id}, ${family})` : '';
          out.push({ what: `${device}${pad}, picker ${picker ? 'on' : 'off'}`, lines, width: startHintPanelWidth(lines) });
        }
      }
    }
  }
  return out;
}

describe("the start screen's hint panel and the Kindled's blade (#375, readability.md §5)", () => {
  const panels = everyPanel();

  it('covers the keyboard, every pad preset in both families and touch, the picker on and off', () => {
    expect(PRESETS.length).toBeGreaterThan(0);
    expect(panels).toHaveLength(2 + 2 * 2 * PRESETS.length + 2);
    // Touch has no hint lines and so no panel.
    for (const p of panels.filter((x) => x.what.startsWith('touch'))) expect(p.width, p.what).toBeNull();
    for (const p of panels.filter((x) => !x.what.startsWith('touch'))) expect(p.width, p.what).toBeGreaterThan(0);
  });

  it('measures the key lines as the screen draws them (the panel spans x 75..478 with the arrows, 96..469 without)', () => {
    // The spans tools/screenshots-351.mjs reads off the drawn rows (docs/screenshots/351).
    const span = (picker: boolean): [number, number] => {
      const w = startHintPanelWidth(startHintLines('keyboard', picker, presetById(DEFAULT_PRESET_ID), 'ps')) ?? 0;
      const left = hintPanelLeft(w, UI_W);
      return [left, left + w];
    };
    expect(span(true)).toEqual([75, 478]);
    expect(span(false)).toEqual([96, 469]);
  });

  it('a row is its cells and words with 2 px between two items', () => {
    expect(hintRowWidth([])).toBe(0);
    expect(hintRowWidth([{ cell: 'x' }])).toBe(12);
    expect(hintRowWidth([{ cell: 'x' }, { cell: 'y' }])).toBe(26);
    const word = hintRowWidth([{ text: 'run', font: 'body' }]);
    expect(word).toBeGreaterThan(0);
    expect(hintRowWidth([{ cell: 'x' }, { text: 'run', font: 'body' }])).toBe(12 + 2 + word);
  });

  it('a written-out key stands 4 px of ink clear of its verb, as two written keys stand from each other (#580)', () => {
    // Ink to ink: the empty columns each neighbour's advance carries, plus the gap between the two.
    const ink = (font: typeof silkscreenFont, ch: string): { before: number; after: number } => {
      const g = glyphOf(font, ch);
      if (!g) throw new Error(`no glyph ${ch}`);
      return { before: g.xo, after: g.adv - g.xo - g.w };
    };
    // As the footer has them (`glyphs(['Left', 'Right'], 'keyboard')`): Silkscreen draws both cases as capitals.
    const left: HintItem = { text: 'Left' };
    const right: HintItem = { text: 'Right' };
    const verb: HintItem = { text: 'switch  ·', font: 'body' };
    // LEFT to RIGHT, the measure ART read off docs/screenshots/572/01-: the row's 2 px and Silkscreen's 1 px each side.
    expect(hintItemGap(left, right)).toBe(2);
    expect(ink(silkscreenFont, 't').after + hintItemGap(left, right) + ink(silkscreenFont, 'R').before).toBe(4);
    // RIGHT to "switch" was 3 (Tiny5 carries nothing before its ink); now 4.
    expect(ink(silkscreenFont, 't').after + hintItemGap(right, verb) + ink(tiny5Font, 's').before).toBe(WRITTEN_KEY_CLEAR);
    expect(hintItemGap(right, verb)).toBe(3);
    // A word that brings its own space keeps the row's 2 px; so do a glyph cell and a word, either way round.
    expect(hintItemGap(right, { text: ' switch', font: 'body' })).toBe(2);
    expect(hintItemGap({ cell: 'x' }, verb)).toBe(2);
    expect(hintItemGap(verb, { cell: 'x' })).toBe(2);
    expect(hintItemGap(verb, right)).toBe(2);
    expect(hintItemGap(verb, verb)).toBe(2);
    // The controls screen's keyboard footer, one px wider for it.
    const word = (item: HintItem): number => hintRowWidth([item]);
    expect(hintRowWidth([left, right, verb])).toBe(word(left) + 2 + word(right) + 3 + word(verb));
  });

  it('no hint line of the start screen holds a written-out key before a word, so none of its rows moved (#580)', () => {
    for (const device of ['keyboard', 'gamepad'] as const)
      for (const picker of [true, false])
        for (const preset of PRESETS)
          for (const family of ['ps', 'xb'] as const)
            for (const line of startHintLines(device, picker, preset, family))
              line.forEach((item, i) => {
                const prev = line[i - 1];
                if (prev) expect(hintItemGap(prev, item), JSON.stringify([prev, item])).toBe(2);
              });
  });

  it('the blade of a Kindled facing east ends KINDLED_BLADE_REACH_EAST px right of its centre, as drawKindled draws it', () => {
    let right = -Infinity;
    const g = {
      fillStyle() {
        return g;
      },
      fillRect(x: number, _y: number, w: number) {
        right = Math.max(right, x + w);
        return g;
      },
    };
    // Only the two calls drawKindled makes are stood in for.
    drawKindled(g as unknown as Phaser.GameObjects.Graphics, 0, 0, 2);
    expect(right).toBe(KINDLED_BLADE_REACH_EAST);
  });

  it(`keeps at least ${START_BLADE_CLEARANCE} px of floor between the blade and every panel, the widest included`, () => {
    expect(START_BLADE_CLEARANCE).toBe(4);
    let tightest = Infinity;
    for (const p of panels) {
      if (p.width === null) continue;
      const left = hintPanelLeft(p.width, UI_W);
      // On the screen, and never further right than where a panel that fits is centred.
      expect(left + p.width, p.what).toBeLessThanOrEqual(UI_W - 2);
      expect(left, p.what).toBeLessThan(HINT_PANEL_CX);
      const gap = bladeClearance(START_KINDLED_X, left);
      expect(gap, `${p.what}: the panel's left edge is x ${left}, ${gap} px from the blade`).toBeGreaterThanOrEqual(START_BLADE_CLEARANCE);
      tightest = Math.min(tightest, gap);
    }
    // The Kindled stands no further left than the widest panel asks, and stays whole on the screen.
    expect(tightest).toBe(START_BLADE_CLEARANCE);
    expect(START_KINDLED_X - 7).toBeGreaterThanOrEqual(0);
  });
});
