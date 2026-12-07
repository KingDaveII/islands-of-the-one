/**
 * The small pieces every tab shares, in the game's look (style.css): lamps, the header's shard,
 * the toast and the row of lamps under the remark box. Tablets, keys and chips are plain
 * elements with a class.
 */
import { useEffect, useState } from 'preact/hooks';

/** When the nightly producer starts (Europe/Berlin): the schedule's, which the app does not read. */
export const NIGHT_AT = '02:07';

export type LampKind = 'glow' | 'ember' | 'amber' | 'pale' | 'dim' | 'deep';

/**
 * An 8 px lamp. Glow: done, lit or yours. Ember: waiting or running out. `blink` for what waits
 * on David; `ringed` on the pale ground. Always decorative: the text beside it says the same.
 */
export function Lamp({
  kind,
  blink = false,
  ringed = false,
}: {
  kind: LampKind;
  blink?: boolean;
  ringed?: boolean;
}) {
  const cls = ['lamp', kind === 'dim' ? '' : kind, blink ? 'blink' : '', ringed ? 'ringed' : '']
    .filter((c) => c !== '')
    .join(' ');
  return <span class={cls} aria-hidden="true" />;
}

/** The small shard beside the title; it bobs. (The same drawing is in login.html.) */
export function Shard() {
  return (
    <svg class="shard" aria-hidden="true" viewBox="0 0 12 12" shape-rendering="crispEdges">
      <rect class="s1" x="2" y="3" width="8" height="1" />
      <rect class="s2" x="1" y="4" width="10" height="1" />
      <rect class="s3" x="2" y="5" width="8" height="2" />
      <rect class="s4" x="3" y="7" width="6" height="1" />
      <rect class="s4" x="4" y="8" width="3" height="1" />
      <rect class="s4" x="5" y="9" width="1" height="2" />
      <rect class="s4" x="5" y="1" width="2" height="2" />
      <rect class="s5" x="5" y="1" width="1" height="1" />
    </svg>
  );
}

const LAMPS = 16;
const CHARS_PER_LAMP = 12;

/** Under the remark box: a lamp lights for every few characters, the newest one ember. */
export function WritingLamps({ length }: { length: number }) {
  const lit = Math.min(LAMPS, Math.ceil(length / CHARS_PER_LAMP));
  return (
    <div class="lamps" aria-hidden="true">
      {Array.from({ length: LAMPS }, (_, i) => (
        <span key={i} class={i < lit - 1 ? 'glow' : i === lit - 1 ? 'ember' : undefined} />
      ))}
    </div>
  );
}

// --- the toast ---------------------------------------------------------------------------

interface ToastState {
  id: number;
  text: string;
}

export const TOAST_MS = 3000;
let show: ((t: ToastState | null) => void) | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** One line at the bottom left for 3 s, the newest replacing the last. Errors stay inline. */
export function toast(text: string): void {
  seq += 1;
  show?.({ id: seq, text });
  clearTimeout(timer);
  timer = setTimeout(() => show?.(null), TOAST_MS);
}

/**
 * Where the toast appears: a live region that is always there, so a screen reader reads each
 * new line. The tablet inside blinks out by CSS; it is removed after 3 s in any case (also when
 * motion is reduced and the blink does not run).
 */
export function Toaster() {
  const [t, setT] = useState<ToastState | null>(null);
  useEffect(() => {
    show = setT;
    return () => {
      show = null;
    };
  }, []);
  return (
    <div role="status" aria-live="polite">
      {t !== null && (
        <div key={t.id} class="tablet toast">
          <Lamp kind="glow" />
          {t.text}
        </div>
      )}
    </div>
  );
}
