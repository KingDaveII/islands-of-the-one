/**
 * The Haul guide and the touch aim line share a start, a colour and a dot step but end at different points, so
 * drawn together the line rounding puts some of the aim line's dots 1 px beside the guide's
 * (docs/design/readability.md §2, ART on #593). The rule: where the guide reaches at least as far as the aim
 * line's end, the aim line is not drawn.
 *
 * All three lengths are world px along the aim from the Kindled: `guideEnd` is where the drawn guide ends (0 when
 * no guide is drawn: the Haul cooling down or locked, or a wall at its very start), `lineStart` where both lines
 * start, and `lineLength` the aim line's length from there (`touch.aimLinePx`; 0 when no button is dragged).
 */
export function aimLineShows(guideEnd: number, lineStart: number, lineLength: number): boolean {
  if (lineLength <= 0) return false;
  return guideEnd < lineStart + lineLength;
}
