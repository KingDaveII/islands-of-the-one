/**
 * The ground's motion, as the scene's markup carries it (apps/steering/tools/scene.py writes it,
 * src/client/ground.ts plays it). Every moving part has `data-period` (ms) and may have
 * `data-phase` (ms ahead of the clock), and then either
 *
 * - `data-steps="N dx dy"`: N even steps over the period, the i-th at translate(i*dx, i*dy)
 *   (a fog layer: 480 steps of two units left, so a period slides it one width and loops), or
 * - `data-frames="at dx dy [v|h];…"`: frames at `at` ms, each held until the next, with `v` or
 *   `h` setting visibility (a shard's bob, the falling grain, the glint).
 *
 * Every offset is a whole number of units: the motion is stepped, pixel by pixel.
 */

export interface Frame {
  at: number;
  dx: number;
  dy: number;
  /** true for `v`, false for `h`, null to leave visibility as it is. */
  visible: boolean | null;
}

export interface Track {
  period: number;
  phase: number;
  frames: Frame[];
}

export interface TrackAttributes {
  period: string | null;
  phase: string | null;
  steps: string | null;
  frames: string | null;
}

const int = (s: string | undefined): number | null =>
  s !== undefined && /^-?\d+$/.test(s) ? Number(s) : null;

/** The track a part's attributes describe, or null if they do not describe one. */
export function parseTrack(a: TrackAttributes): Track | null {
  const period = int(a.period ?? undefined);
  const phase = a.phase === null ? 0 : int(a.phase);
  if (period === null || period <= 0 || phase === null) return null;
  const frames: Frame[] = [];
  if (a.steps !== null && a.frames === null) {
    const [n, dx, dy] = a.steps.trim().split(/\s+/).map(int);
    if (n == null || dx == null || dy == null || n <= 0 || n > period) return null;
    for (let i = 0; i < n; i++) {
      // (+ 0 keeps the first frame at 0, not -0.)
      frames.push({
        at: Math.round((i * period) / n),
        dx: i * dx + 0,
        dy: i * dy + 0,
        visible: null,
      });
    }
  } else if (a.frames !== null && a.steps === null) {
    for (const part of a.frames.split(';')) {
      const [at, dx, dy, vis, ...rest] = part.trim().split(/\s+/);
      const f = { at: int(at), dx: int(dx), dy: int(dy) };
      if (f.at === null || f.dx === null || f.dy === null || rest.length > 0) return null;
      if (vis !== undefined && vis !== 'v' && vis !== 'h') return null;
      frames.push({
        at: f.at,
        dx: f.dx,
        dy: f.dy,
        visible: vis === undefined ? null : vis === 'v',
      });
    }
  } else return null;
  // The first frame at 0, the rest in order and within the period.
  if (frames[0]?.at !== 0) return null;
  for (let i = 1; i < frames.length; i++) {
    const at = frames[i]?.at ?? 0;
    if (at <= (frames[i - 1]?.at ?? 0) || at >= period) return null;
  }
  return { period, phase, frames };
}

/**
 * Which frame shows at `t` ms on the clock, and when (on the same clock) the next one is due.
 */
export function frameAt(track: Track, t: number): { index: number; next: number } {
  const { period, phase, frames } = track;
  const start = t + phase;
  const into = ((start % period) + period) % period;
  let index = 0;
  while (index + 1 < frames.length && (frames[index + 1]?.at ?? period) <= into) index++;
  const nextAt = frames[index + 1]?.at ?? period;
  return { index, next: t + (nextAt - into) };
}

/** The SVG `transform` attribute for a frame. */
export function translate(f: Frame): string {
  return `translate(${f.dx} ${f.dy})`;
}
