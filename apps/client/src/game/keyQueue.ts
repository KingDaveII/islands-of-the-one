/**
 * One key event, handled once (#321). Phaser's keyboard manager queues every DOM key event and, as each one
 * arrives, tells every scene's keyboard plugin to process the whole queue; the queue is emptied only after the
 * game's step. So when more than two key events arrive between two steps (quick presses, a slow frame, a tab
 * that was throttled), the earlier ones are processed again with each new one, and the plugin's guard only skips
 * an event equal to the one just before it: three quick ArrowDowns (six events) ran a menu's listener eleven times. This
 * empties the queue before each key event reaches Phaser, so its handler queues and processes that event alone.
 */

/** The part of Phaser's `KeyboardManager` this needs: its queue of DOM key events (replaced after each step). */
export interface KeyQueue {
  queue: unknown[];
}

/**
 * Empties `keyboard`'s queue as each key event starts down from `target` (the capture phase, so before Phaser's own
 * listener on the same target, whenever each was added). Returns what takes the listeners off again.
 */
export function handleKeyEventsOnce(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>, keyboard: KeyQueue): () => void {
  const clear = (): void => {
    keyboard.queue.length = 0;
  };
  const capture = { capture: true };
  target.addEventListener('keydown', clear, capture);
  target.addEventListener('keyup', clear, capture);
  return () => {
    target.removeEventListener('keydown', clear, capture);
    target.removeEventListener('keyup', clear, capture);
  };
}

/**
 * A keyboard manager's queue, or null when it has none. Phaser's types leave `queue` out, so it is read by its
 * shape; a Phaser that no longer keeps one gives null (and `keyQueue.test.ts`, which runs Phaser's own classes,
 * fails).
 */
export function keyQueueOf(keyboard: unknown): KeyQueue | null {
  if (typeof keyboard !== 'object' || keyboard === null || !('queue' in keyboard)) return null;
  return Array.isArray(keyboard.queue) ? (keyboard as KeyQueue) : null;
}
