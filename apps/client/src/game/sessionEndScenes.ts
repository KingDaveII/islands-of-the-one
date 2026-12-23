/**
 * Which scenes a session's end stops (api.ts `watched`, main.ts; #488, #506). No Phaser here: main.ts hands in the
 * scenes with their status numbers and Phaser's own bounds, so the rule is tested without a canvas.
 */

/** A scene now: its key and Phaser's status number (`scene.sys.getStatus()`). */
export interface SceneNow {
  key: string;
  status: number;
}

/**
 * Phaser's status numbers that bound a scene that is up (`Phaser.Scenes.START` and `Phaser.Scenes.SLEEPING`):
 * between them, in Phaser's order, lie starting, loading (its `preload`), creating, running, paused and asleep.
 * Below is a scene never started, above one shut down or destroyed.
 */
export interface UpBounds {
  START: number;
  SLEEPING: number;
}

/** The scene over every screen: it stays when the session ends. */
export const STAYS = 'portrait';

/** Whether a scene is up: started and not shut down, whatever it is doing (still loading or creating counts). */
export function isUp(scene: SceneNow, bounds: UpBounds): boolean {
  return scene.status >= bounds.START && scene.status <= bounds.SLEEPING;
}

/** The scenes that are up, by key, in the order given; the portrait notice too. */
export function scenesUp(scenes: readonly SceneNow[], bounds: UpBounds): string[] {
  return scenes.filter((s) => isUp(s, bounds)).map((s) => s.key);
}

/**
 * The scenes a session's end stops: every one that is up but the portrait notice. A scene still in its `preload`
 * or `create` (the first opening of the run, the holding or the inventory) is none of active, paused or asleep to
 * Phaser, and left alone it would finish and run beside the sign-in form.
 */
export function scenesToStop(scenes: readonly SceneNow[], bounds: UpBounds): string[] {
  return scenesUp(scenes, bounds).filter((key) => key !== STAYS);
}

/** What main.ts gives of Phaser's scene manager. */
export interface SceneBook {
  scenes(): SceneNow[];
  stop(key: string): void;
  start(key: string): void;
  /**
   * Run `fn` once at the end of the next frame's step (Phaser's `poststep`): after the scene manager played the
   * starts it had queued, before anything is drawn.
   */
  afterStep(fn: () => void): void;
}

/** The sign-in form's scene: what a session's end starts, and the one screen left up. */
export const FORM = 'account';

/**
 * The session ended: stop every scene that is up (a run in play is no exception: its timers, its polls and the
 * text typed and not sent go with it), then start the account scene, which shows the server's line.
 *
 * And once more after the next frame's step (#517). A scene's own `this.scene.start(x)` (or `launch`) is not done
 * at once: Phaser queues it for the next frame and has no public way to take it back. When the session's end lands
 * before that frame, `x` is not up yet, so the pass above cannot stop it, and it would start beside the form. So
 * whatever is up after that step but the form (and the portrait notice) is stopped too, before it is drawn. One
 * pass is enough: Phaser plays in the same step what a scene queues while it is created there, and a scene still
 * loading is stopped before its `create` can queue anything. Nobody can have signed in within that frame.
 */
export function leaveForAccount(book: SceneBook, bounds: UpBounds): void {
  for (const key of scenesToStop(book.scenes(), bounds)) book.stop(key);
  book.start(FORM);
  book.afterStep(() => {
    for (const key of scenesToStop(book.scenes(), bounds)) if (key !== FORM) book.stop(key);
  });
}
