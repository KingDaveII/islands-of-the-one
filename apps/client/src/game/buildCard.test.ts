import { controlsData } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { buildCardRow, buildFocusAway, CARD_HOLD_MS } from './buildView.js';

/** Nothing on the list: no finger, no mouse, no focus ring, no ghost. */
const none = {
  touch: false,
  fingerRow: null,
  fingerMs: 0,
  hoverRow: null,
  focusRow: null,
  ghost: false,
  focusAway: false,
};

describe("a row's card in build mode (ART, readability.md §3; #555)", () => {
  it('reads the hold from controls.json', () => {
    expect(CARD_HOLD_MS).toBe(controlsData.ui.cardHoldMs);
    expect(Number.isInteger(CARD_HOLD_MS)).toBe(true);
    expect(CARD_HOLD_MS).toBeGreaterThan(0);
  });

  it('shows no card with nothing on the list', () => {
    expect(buildCardRow(none)).toBeNull();
  });

  describe('touch', () => {
    const finger = { ...none, touch: true, fingerRow: 1, ghost: true };

    it('shows the row only once the finger has rested on it for the hold', () => {
      expect(buildCardRow({ ...finger, fingerMs: 0 })).toBeNull();
      expect(buildCardRow({ ...finger, fingerMs: CARD_HOLD_MS - 1 })).toBeNull();
      expect(buildCardRow({ ...finger, fingerMs: CARD_HOLD_MS })).toBe(1);
      expect(buildCardRow({ ...finger, fingerMs: 5000 })).toBe(1);
    });

    it('takes the hold it is given', () => {
      expect(buildCardRow({ ...finger, fingerMs: 120, holdMs: 100 })).toBe(1);
      expect(buildCardRow({ ...finger, fingerMs: 99, holdMs: 100 })).toBeNull();
    });

    it('is gone in the frame the finger lifts or slides off (the screen drops the finger)', () => {
      expect(buildCardRow({ ...finger, fingerMs: 5000 })).toBe(1);
      expect(buildCardRow({ ...finger, fingerRow: null, fingerMs: 0 })).toBeNull();
    });

    it('a locked or standing row reads the same way, with no ghost up', () => {
      expect(buildCardRow({ ...finger, ghost: false, fingerMs: CARD_HOLD_MS })).toBe(1);
      expect(buildCardRow({ ...finger, ghost: false, fingerMs: CARD_HOLD_MS - 1 })).toBeNull();
    });

    it('shows no focused row, even if the keys were used earlier, ghost or not', () => {
      expect(buildCardRow({ ...none, touch: true, focusRow: 0 })).toBeNull();
      expect(buildCardRow({ ...none, touch: true, focusRow: 0, ghost: true })).toBeNull();
    });

    it("shows no card from a mouse left on a row while the device is touch: a finger's is the only one", () => {
      expect(buildCardRow({ ...none, touch: true, hoverRow: 2 })).toBeNull();
      expect(buildCardRow({ ...none, touch: true, hoverRow: 2, fingerRow: 0, fingerMs: CARD_HOLD_MS })).toBe(0);
    });
  });

  describe('the mouse', () => {
    it('shows the row the pointer is on, with a ghost up too', () => {
      expect(buildCardRow({ ...none, hoverRow: 2 })).toBe(2);
      expect(buildCardRow({ ...none, hoverRow: 2, ghost: true })).toBe(2);
    });

    it('goes when the pointer leaves the row', () => {
      expect(buildCardRow({ ...none, hoverRow: null, ghost: true })).toBeNull();
    });

    it('wins over the focused row, and shows while the focused row is away', () => {
      expect(buildCardRow({ ...none, hoverRow: 2, focusRow: 0 })).toBe(2);
      expect(buildCardRow({ ...none, hoverRow: 2, focusRow: 0, ghost: true })).toBe(2);
      expect(buildCardRow({ ...none, hoverRow: 2, focusRow: 0, focusAway: true })).toBe(2);
    });
  });

  describe('keys and pad', () => {
    it('shows the focused row with no ghost up', () => {
      expect(buildCardRow({ ...none, focusRow: 1 })).toBe(1);
    });

    it('shows none with a ghost up', () => {
      expect(buildCardRow({ ...none, focusRow: 1, ghost: true })).toBeNull();
    });

    it('shows none while the focus ring is not shown or the focus is on a button', () => {
      expect(buildCardRow({ ...none, focusRow: null })).toBeNull();
    });

    it('stays away after the ghost is placed or dropped, until the focus moves', () => {
      // The screen's frames: `hadGhost` is last frame's ghost.
      let away = false;
      let hadGhost = false;
      const frame = (ghost: boolean, moved = false): number | null => {
        away = buildFocusAway({ away, hadGhost, ghost, moved });
        hadGhost = ghost;
        return buildCardRow({ ...none, focusRow: 1, ghost, focusAway: away });
      };
      // Build mode opens with the keys: the focused row's card is there.
      expect(frame(false)).toBe(1);
      // Enter picks: the ghost is up, the card is away.
      expect(frame(true)).toBeNull();
      expect(frame(true)).toBeNull();
      // Placed (or dropped): the ghost is gone, the card stays away, frame after frame.
      expect(frame(false)).toBeNull();
      expect(frame(false)).toBeNull();
      // The focus moves: it is back.
      expect(frame(false, true)).toBe(1);
      expect(frame(false)).toBe(1);
    });

    it('a focus move while the ghost is up does not bring the card back, and the drop after it still hides it', () => {
      let away = buildFocusAway({ away: false, hadGhost: true, ghost: true, moved: true });
      expect(away).toBe(false);
      expect(buildCardRow({ ...none, focusRow: 0, ghost: true, focusAway: away })).toBeNull();
      away = buildFocusAway({ away, hadGhost: true, ghost: false, moved: false });
      expect(away).toBe(true);
      expect(buildCardRow({ ...none, focusRow: 0, focusAway: away })).toBeNull();
    });

    it('a move in the frame the ghost went brings the card back: the move came after', () => {
      expect(buildFocusAway({ away: false, hadGhost: true, ghost: false, moved: true })).toBe(false);
    });

    it('with no ghost before, nothing goes away', () => {
      expect(buildFocusAway({ away: false, hadGhost: false, ghost: false, moved: false })).toBe(false);
      expect(buildFocusAway({ away: false, hadGhost: false, ghost: true, moved: false })).toBe(false);
    });
  });
});
