# #627: the plot's hover tip stopped inside the window's top (for ART, #624's ruling)

What `node tools/screenshots-627.mjs docs/screenshots/627` opened and saw, once, on a dev stack (`pnpm dev`, the
server on in-memory PGlite) serving this commit's working tree: headless Chrome, a 960 × 540 window (the world view
is the whole window, so there is no margin above it; the UI at 2 device px per UI px), one new account with its
Kindled made and the island named through the API, no plot named. The build has the stop of
[readability.md](../../design/readability.md) §3 "Where the box stands": `plotTipPlace` in `game/holdingView.ts`,
called by `updatePlotTip` in `HoldingScene.ts` (`y = max(2, point − 16)`, `x` as it was). The build before it is
[`../625/`](../625/README.md), which stays as it is; `01-` and `02-` here are its cases `01-` and `02-`, the same walk
and the same mouse points.

| Picture | What was done | What was seen |
| --- | --- | --- |
| `01-tip-pointer-in-the-top-16px-no-margin` | The Kindled walked south of the north-east plot, so the camera puts that plot's ground across the view's top edge. The mouse moved to page 352, 8 (UI 176, 4), on `plot-2`, off every HUD element | The tip shows, its box 195 × 15 at UI 182, 2 (in #625: 182, -12): the whole box is inside the window, 2 UI px under its top, and the line reads. The pointer is 6 UI px left of the box, level with its first rows, and hides none of it |
| `02-tip-pointer-on-the-first-row-no-margin` | The same, the mouse on the window's first row (page 352, 0) | The box at UI 182, 2 (in #625: 182, -16, nothing on screen): the same place as in `01-` |
| `03-tip-top-right-both-stops-pointer-over-the-line` | The Kindled walked two tiles further west (296, 312 sim px), so the plot's ground reaches further right along the top edge. The mouse moved to page 620, 8 (UI 310, 4), on `plot-2`, off every HUD element | Both stops hold: the box 195 × 15 at UI 283, 2, its right edge 2 inside the view's (480). The pointer is inside the box, 27 UI px right of its left edge and 2 below its top: the mouse arrow would lie over the line's first words (the line starts 4 right and 2 below the box's corner) |

Seen on `03-` and not asked for: **the gear is drawn over the tip's box**, and hides the letters under it (`Give` is
nearly all hidden: the line reads "Ground, but not yet ground for anything." then the gear, then "it a word.", with
only slivers of the hidden word's letters at the gear's edges; corrected in #628, this file said "half covered");
the purse beside it is under the box, as the PACK button is in `../625/03-`. The picture also has an `E USE` prompt
over the Kindled: the holding's own prompt for what is in his reach where he stands, not part of the tip, and not
named here before #628. The box lies across both
rectangles (the gear's 20 × 21 at UI 419, 8; the purse's 29 × 19 at 443, 8). The gear is the touch layer's; it and the
tip are in the same layer (the scene's `hudLayer`), and the gear was drawn over the tip by its depth (`DEPTH.touch`,
45, over the tip's `DEPTH.prompt`, 40; corrected in #631, this file said the gear was "drawn above the HUD layer the
tip is in"). ART ruled the tip goes on top (#629), built in #631: [`../631/`](../631/README.md) has this case retaken.
Nothing was changed for it in #627; it is ART's to rule on
(readability.md §3 "A button is no exception" has the tip standing over the gear).

What was real and what was not:

- **The pointer was the browser's real mouse** (`page.mouse.move`), and the tip is what the scene drew for it. The
  script set nothing on the scene's tip, camera or pointer; it read the box back (`plotTipAt`) and the HUD's
  rectangles (`hudDrawnRects()`) and failed if the picture was not the one asked for (12 checks).
- **The script chose the point, not a hand**: for `01-` and `02-` as in #625; for `03-` it looked over the top 18 UI
  px right of the middle for page points that the real cameras put on a plot and off every drawn HUD rectangle,
  nearest UI 400, 4 first, and took the first whose box the right stop had moved under the pointer. UI 400, 4 itself
  (the ruling's example) is not on a plot's ground from any spot tried: UI 310, 4 is what the ground gave.
- **The walk was not keys**: the Kindled was walked to each spot by a scripted roam input
  (`session.inputSource`, as `tools/screenshots-572.mjs`), then the input was given back.
- **No mouse cursor is in the pictures**: a headless browser's screenshot does not draw it, and none was drawn in.
  Where it stood is in the table. So `03-` shows the line whole where a player sees an arrow over a few letters; how
  much the arrow hides was not seen.
- No real window: 960 × 540 is a viewport's size. **A window with a margin above the view was not opened**: there
  the stop is still the window's row 0 (tested: `plotTipPlace` in `holdingView.test.ts`), so in 1366 × 650
  (`docs/screenshots/572/12-`, the view 27.5 UI px down) the box reaches into the margin as before and the stop
  never holds.
- A finger's tip (the tapped ground's) goes through the same placing; no touch picture was taken.
