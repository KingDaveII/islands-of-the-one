/**
 * Plays the ground's motion (the scene's data attributes; src/shared/ground-motion.ts reads
 * them): one timer, woken only when some part's next step is due, which sets that part's
 * `transform` (and `visibility`) attribute. Nothing runs between steps.
 *
 * It stops while the tab is hidden and picks up where it was; under reduced motion it puts every
 * part at its first frame and stays there. The root takes `away` while the tab is hidden, which
 * pauses the page's other (CSS) animations too. The "not configured" page has no script, so its
 * ground keeps still.
 */
import { frameAt, parseTrack, translate, type Track } from '../shared/ground-motion';

interface Part {
  el: Element;
  track: Track;
  shown: number;
}

export function startGround(doc: Document = document, win: Window = window): void {
  const root = doc.documentElement;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const parts: Part[] = [];
  for (const el of doc.querySelectorAll('.ground [data-period]')) {
    const track = parseTrack({
      period: el.getAttribute('data-period'),
      phase: el.getAttribute('data-phase'),
      steps: el.getAttribute('data-steps'),
      frames: el.getAttribute('data-frames'),
    });
    if (track !== null) parts.push({ el, track, shown: 0 });
  }

  const show = (part: Part, index: number): void => {
    const frame = part.track.frames[index];
    if (frame === undefined || index === part.shown) return;
    part.shown = index;
    part.el.setAttribute('transform', translate(frame));
    if (frame.visible !== null)
      part.el.setAttribute('visibility', frame.visible ? 'visible' : 'hidden');
  };

  // The clock: time the ground has been moving, which stands still while it is stopped.
  let origin = win.performance.now();
  let stoppedAt: number | null = origin;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const step = (): void => {
    const t = win.performance.now() - origin;
    let due = Infinity;
    for (const part of parts) {
      const { index, next } = frameAt(part.track, t);
      show(part, index);
      due = Math.min(due, next);
    }
    if (due !== Infinity) timer = win.setTimeout(step, Math.max(0, Math.ceil(due - t)));
  };

  const sync = (): void => {
    const hidden = doc.visibilityState === 'hidden';
    root.classList.toggle('away', hidden);
    const still = hidden || reduced.matches;
    if (still && stoppedAt === null) {
      win.clearTimeout(timer);
      stoppedAt = win.performance.now();
    } else if (!still && stoppedAt !== null) {
      origin += win.performance.now() - stoppedAt;
      stoppedAt = null;
      step();
    }
    if (reduced.matches) {
      for (const part of parts) {
        part.shown = -1;
        show(part, 0);
      }
    }
  };

  // The markup is the first frame of every part.
  for (const part of parts) {
    part.shown = -1;
    show(part, 0);
  }
  sync();
  doc.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
}
