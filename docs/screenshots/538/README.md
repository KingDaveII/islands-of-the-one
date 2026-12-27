# #538 A press on the HUD never reaches the ground; a finger's tip; build mode's ghost under the HUD

Made by `tools/screenshots-538.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-24-0207: a new
account, an Ash Kindled, the island named, Kesh's first word, the north-west plot a sown field, the materials for two
pieces granted (`inv:grant`); whole-page shots at 1280 x 720, and at 480 x 270 where the plot's east column lies under
build mode's side list (shots 03 to 08 and 15). The mouse is Playwright's, touch is its `hasTouch` taps and, for the
stick's drag, touch events through the browser's debugging protocol. The toasts are LORE's Writ line posted through
the dev server's own toast module, as the game posts it. The script checks every state through the scene's snapshot
(`ghost`, `build`, `walking`, `plotTip`, `plotTipAt`) and the build and move requests the page sends, and fails on
the first that is not as described (75 checks, all passing on this commit).

Before the fix (the same script with `SOFT=1` on the code as it was) the checks failed as the issue said, and in two
places it had only been read from the code: the ghost followed the mouse onto the list, the purse and the gear; a
click on the purse and on the list's header sent a build request for the tile under it; a click on the list's
padding over a tile where the ghost fits built the piece there; with touch the ghost jumped under the tapped row and
TURN's tap was taken for a ground tap; outside build mode a tap on the purse and on the toast strip walked the
Kindled (GAME DESIGN's reading, #537); the stick lifted over a plot left a tip (ART's reading, #536).

| Shot | What it shows |
|---|---|
| `01-picked-on-the-list-ghost-on-the-start-tile` | Build mode, the mouse, 1280 x 720. The Clay channel's row clicked, the mouse still on the list: the ghost stands on the plot's start tile, not under the list. |
| `02-mouse-on-the-purse-ghost-stays` | The ghost was put on the plot's east column (green); the mouse is on the purse: the ghost stays there, drawn as ever. The same holds on the list's header and the gear; clicks on the purse and the header sent nothing, and a right click on the purse dropped the ghost (checked, no shot). |
| `03-click-on-the-padding-over-a-fitting-tile-ghost-stays` | 480 x 270. The list's left padding lies over the east column, where the ghost had just been green; the ghost was moved to the west side and the padding clicked: no request, the ghost not moved. |
| `04-click-on-the-toast-strip-ghost-stays` | The same for a click on the toast strip. |
| `05-enter-on-the-purse-built-where-the-ghost-stayed` | The ghost back on the east column, the mouse on the purse, Enter: one request, and the channel stands exactly where the ghost stayed. |
| `06-click-on-the-padding-over-a-piece-selects-nothing` | A click on the list's padding over the standing channel selects nothing (no MOVE and TAKE DOWN). |
| `07-touch-turn-before-the-first-ground-tap` | Touch. The Seed jars' row tapped: the ghost on the plot's start tile; TURN tapped before any ground tap: the ghost turned in place, no "Tap again to build", no request. |
| `08-touch-taps-on-the-hud-ghost-and-first-tap-stay` | A tap on the ground placed the ghost ("Tap again to build"); taps on the purse, the header, the padding (twice) and the toast strip (twice) sent nothing and left the ghost. The next tap on the same tile then built the jars: the first tap still counted. |
| `09-tap-on-the-purse-no-walk` | Touch outside build mode, 1280 x 720, the north-east plot under the purse: a tap on the purse starts no walk, opens nothing, leaves no tip. |
| `10-tap-on-the-toast-strip-no-walk` | The south-west plot under the toast strip: the same for a tap on the strip. A later tap on the strip during a walk left the walk alone, and it ended where it was going (checked, no shot). |
| `11-chip-gone-tap-where-it-was-walks` | Working the outcrop; a tap on the chip stopped the action and walked nowhere; with the chip gone a tap on the same place is on the world again. |
| `12-tap-on-a-plot-tip` | A tap on the field, in the left half of the screen (where a touch also anchors the stick): its tip shows and the Kindled sets off. |
| `13-the-camera-scrolled-the-tip-on-the-same-ground` | The walk has scrolled the camera: the same line, asked at the same world point, drawn where that ground now is. |
| `14-stick-lifted-over-a-plot-no-tip` | The stick dragged and lifted over the field: no tip. |
| `15-tapped-ground-out-of-view-no-tip` | 480 x 270. The field tapped, then the Kindled walked to the south-east so the tapped ground left the view: no tip. Walked back, the tip is on the same ground again (checked, no shot). |

Not in the browser run:

- A fitting tile under the purse itself or under the toast strip. In build mode the side list lies over the purse and
  the camera keeps the plot in the middle, so no plot tile comes under either in the windows tried (480 x 270 up to
  1920 x 1080); those clicks are over ground outside the plot (before the fix they still sent the request, which the
  server refused). The fitting tile is the one under the list's padding (shot 03).
- The pad's Cross (headless Chrome has no pad; its path, `buildPad`, was not changed).
- A tapped ground that comes under a HUD element, and the mouse clicking TURN (unit-tested in
  `game/holdingView.test.ts` and `game/buildView.test.ts`).
