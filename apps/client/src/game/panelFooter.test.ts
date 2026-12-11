import { describe, expect, it } from 'vitest';
import { footerPanelTop } from './panelFooter.js';

/** The holding panels' refusal row (holding.md §6, #295, #301): the top stays put while the row comes and goes. */
describe('footerPanelTop', () => {
  const frame = { y: 0, h: 270 };

  it('centres the panel without the row, so the row grows it downward from a fixed top', () => {
    expect(footerPanelTop(frame, 100, 15)).toBe(85);
    expect(footerPanelTop(frame, 101, 15)).toBe(Math.round(135 - 50.5));
    // The frame's offset carries over.
    expect(footerPanelTop({ y: 20, h: 270 }, 100, 15)).toBe(105);
  });

  it('moves up only as far as the row needs to stay inside the frame', () => {
    // 250 tall: centred at 10, the row would end at 275; it moves up to 5.
    expect(footerPanelTop(frame, 250, 15)).toBe(5);
    expect(footerPanelTop(frame, 250, 15) + 250 + 15).toBe(270);
  });

  it('never above the frame top', () => {
    expect(footerPanelTop({ y: 7, h: 200 }, 260, 15)).toBe(7);
  });
});
