import { describe, expect, it } from 'vitest';
import {
  frameAt,
  parseTrack,
  translate,
  type TrackAttributes,
} from '../src/shared/ground-motion.js';

const attrs = (a: Partial<TrackAttributes>): TrackAttributes => ({
  period: null,
  phase: null,
  steps: null,
  frames: null,
  ...a,
});

describe('the ground’s motion', () => {
  it('reads even steps: a fog layer slides one width a period, two units a step', () => {
    const t = parseTrack(attrs({ period: '80000', steps: '480 -2 0' }));
    expect(t?.period).toBe(80_000);
    expect(t?.phase).toBe(0);
    expect(t?.frames).toHaveLength(480);
    expect(t?.frames[0]).toEqual({ at: 0, dx: 0, dy: 0, visible: null });
    expect(t?.frames[1]).toEqual({ at: 167, dx: -2, dy: 0, visible: null });
    expect(t?.frames.at(-1)).toMatchObject({ dx: -958, dy: 0 });
  });

  it('reads frames, with visibility where they set it', () => {
    const t = parseTrack(attrs({ period: '5600', phase: '2600', frames: '0 0 0;2800 0 2' }));
    expect(t).toEqual({
      period: 5600,
      phase: 2600,
      frames: [
        { at: 0, dx: 0, dy: 0, visible: null },
        { at: 2800, dx: 0, dy: 2, visible: null },
      ],
    });
    const glint = parseTrack(attrs({ period: '13000', frames: '0 0 0 h; 3900 0 0 v;4290 0 0 h' }));
    expect(glint?.frames.map((f) => f.visible)).toEqual([false, true, false]);
  });

  it('turns down anything else', () => {
    for (const bad of [
      attrs({ steps: '4 1 0' }),
      attrs({ period: '0', steps: '4 1 0' }),
      attrs({ period: '1.5', steps: '4 1 0' }),
      attrs({ period: '100', phase: 'soon', steps: '4 1 0' }),
      attrs({ period: '100', steps: '4 1 0', frames: '0 0 0' }),
      attrs({ period: '100' }),
      attrs({ period: '100', steps: '4 0.5 0' }),
      attrs({ period: '100', steps: '0 1 0' }),
      attrs({ period: '100', steps: '200 1 0' }),
      attrs({ period: '100', frames: '10 0 0' }),
      attrs({ period: '100', frames: '0 0 0;50 1 1;50 2 2' }),
      attrs({ period: '100', frames: '0 0 0;100 1 1' }),
      attrs({ period: '100', frames: '0 0 0 x' }),
      attrs({ period: '100', frames: '0 0 0 v extra' }),
      attrs({ period: '100', frames: '0 0' }),
      attrs({ period: '100', frames: '0 0 1.5' }),
    ]) {
      expect(parseTrack(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('says which frame shows and when the next is due, looping and honouring the phase', () => {
    const t = parseTrack(attrs({ period: '1000', frames: '0 0 0;400 1 0;700 2 0' }));
    if (t === null) throw new Error('no track');
    expect(frameAt(t, 0)).toEqual({ index: 0, next: 400 });
    expect(frameAt(t, 399)).toEqual({ index: 0, next: 400 });
    expect(frameAt(t, 400)).toEqual({ index: 1, next: 700 });
    expect(frameAt(t, 950)).toEqual({ index: 2, next: 1000 });
    expect(frameAt(t, 2450)).toEqual({ index: 1, next: 2700 });
    const ahead = { ...t, phase: 500 };
    expect(frameAt(ahead, 0)).toEqual({ index: 1, next: 200 });
    expect(frameAt(ahead, 300)).toEqual({ index: 2, next: 500 });
    expect(frameAt(ahead, 500)).toEqual({ index: 0, next: 900 });
  });

  it('writes a frame as an SVG translate of whole units', () => {
    expect(translate({ at: 0, dx: -958, dy: 2, visible: null })).toBe('translate(-958 2)');
  });
});
