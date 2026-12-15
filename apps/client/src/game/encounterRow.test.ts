import { defaultTuning } from '@iot/shared';
import { encounterNames } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { GLYPH_SIZE } from '../render/glyphCells.js';
import { ENCOUNTER_GLYPH_GAP, ENCOUNTER_NAME_CLEARANCE, encounterRowLayout, widestEncounterName, hintPanelCentre } from './encounterRow.js';
import { UI_W } from './view.js';

describe("the start screen's ENCOUNTER row (#350)", () => {
  const NEXT_W = 40;
  const row = encounterRowLayout(UI_W / 2, NEXT_W, GLYPH_SIZE);

  it('flanks NEXT with the D-pad glyphs: the left one on its left, the right one on its right, 6 px each side', () => {
    expect(ENCOUNTER_GLYPH_GAP).toBe(6);
    expect(row.leftGlyphX + GLYPH_SIZE).toBe(row.nextX - 6);
    expect(row.rightGlyphX).toBe(row.nextX + NEXT_W + 6);
    expect(row.leftGlyphX).toBeLessThan(row.nextX);
    expect(row.rightGlyphX).toBeGreaterThan(row.nextX);
  });

  it('keeps the name and NEXT where the row had them (the seed row columns)', () => {
    expect(row.nameX).toBe(UI_W / 2 - 79);
    expect(row.nextX).toBe(UI_W / 2 + 50);
    // NEXT's width moves only the right glyph.
    expect(encounterRowLayout(UI_W / 2, 99, GLYPH_SIZE)).toEqual({ ...row, rightGlyphX: row.nextX + 99 + 6 });
  });

  it('the left glyph clears the name of every encounter in the data', () => {
    // A name too long for this fails here, and the fix is ART's, not a nudge of the row: ART's fallback (#344) is one
    // row with the word BACK before the pair of glyphs, right of NEXT.
    const names = encounterNames(defaultTuning);
    const widest = widestEncounterName(names);
    expect(names).toContain(widest.name);
    expect(widest.width).toBeGreaterThan(0);
    for (const name of names) {
      const width = widestEncounterName([name]).width;
      expect(width).toBeLessThanOrEqual(widest.width);
      expect(row.nameX + width + ENCOUNTER_NAME_CLEARANCE, `${name} runs into the left glyph`).toBeLessThanOrEqual(row.leftGlyphX);
    }
  });

  it('measures the widest name as the row writes it', () => {
    expect(widestEncounterName(['a', 'a-much-longer-one', 'ab']).name).toBe('a-much-longer-one');
    expect(widestEncounterName(['a-b']).width).toBe(widestEncounterName(['A B']).width);
    expect(widestEncounterName([])).toEqual({ name: '', width: 0 });
  });

  it("the hint panel stays centred right of the Kindled, and moves left only as far as the screen's right edge asks (#351)", () => {
    // Narrow enough: where it always was.
    expect(hintPanelCentre(282, 373, UI_W)).toBe(282);
    expect(hintPanelCentre(282, 392, UI_W)).toBe(282);
    expect(hintPanelCentre(282, 0, UI_W)).toBe(282);
    // The key line with the arrows' part (391 px and 6 px of padding each side): 2 px from the right edge.
    const cx = hintPanelCentre(282, 403, UI_W);
    expect(cx).toBe(276);
    expect(Math.round(cx - 403 / 2) + 403).toBeLessThanOrEqual(UI_W - 2);
    // Its left edge; the room it keeps from the Kindled on the shore is render/startHints.test.ts (#375).
    expect(Math.round(cx - 403 / 2)).toBe(75);
  });
});
