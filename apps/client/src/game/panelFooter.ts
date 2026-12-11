/**
 * The holding panels' refusal line (docs/design/holding.md §6, #295, #301): a panel keeps the row for its one
 * refusal line only for the line's life, from its arrival through its blinks until it has gone, so no panel ends in
 * a blank strip. The panel's top stays where the panel without the row is centred, so the row grows it downward and
 * nothing above moves while the line blinks.
 */

/**
 * The panel's top (UI px) from its height without the refusal's row and that row's height: where the panel without
 * the row is centred in the frame; it moves up only when the row would run past the frame's bottom, and never above
 * the frame's top.
 */
export function footerPanelTop(frame: { y: number; h: number }, restH: number, footerH: number): number {
  const centred = Math.round(frame.y + frame.h / 2 - restH / 2);
  return Math.max(frame.y, Math.min(centred, frame.y + frame.h - restH - footerH));
}
