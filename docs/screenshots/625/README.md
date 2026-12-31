# #625: the plot's hover tip at the view's top edge and over the PACK button (for ART, #624)

What `node tools/screenshots-625.mjs docs/screenshots/625` opened and saw, once, on the dev stack (`pnpm dev`, the
server on in-memory PGlite): headless Chrome, a 960 × 540 window (the world view is the whole window, so there is no
margin above it; the UI at 2 device px per UI px), one new account with its Kindled made and the island named
through the API, no plot named. The build is the one of this commit; the tip's placing was not changed by #625
(`updatePlotTip` in `HoldingScene.ts`: a box 15 UI px high, its top 16 above the point, its left 6 right of it,
clamped only at the view's right edge).

| Picture | What was done | What was seen |
| --- | --- | --- |
| `01-tip-pointer-in-the-top-16px-no-margin` | The Kindled walked south of the north-east plot, so the camera puts that plot's ground across the view's top edge. The mouse moved to page 352, 8 (UI 176, 4), on `plot-2`, off every HUD element | The tip shows (the scene says so), its box 195 × 15 at UI 182, -12: 12 of its 15 rows are above the window's top. What is on screen is its last 3 rows, a dark strip along the top edge from x 364 to 754 device px; the line cannot be read |
| `02-tip-pointer-on-the-first-row-no-margin` | The same, the mouse on the view's first row (page 352, 0) | The scene still shows the tip, its box at UI 182, -16: none of it is inside the window. Nothing is on screen |
| `03-tip-over-the-pack-button` | The Kindled walked to the path north-west of the south-east plot (232, 168 sim px), so that plot's ground crosses the view's bottom edge right of the middle. The mouse moved to page 752, 524 (UI 376, 262: 8 UI px from the bottom, right of the middle), on `plot-4`, 37 UI px left of the PACK button and off every HUD element | The tip, clamped at the view's right edge: its box 195 × 15 at UI 283, 246. PACK is 59 × 16 at UI 413, 246: the box covers 59 × 15 of it, all but its bottom row, and the words `PACK 0/20` are not to be seen |

What was real and what was not:

- **The pointer was the browser's real mouse** (`page.mouse.move`), and the tip is what the scene drew for it. The
  script set nothing on the scene's tip, camera or pointer; it read the box back (`plotTipAt`) and the HUD's
  rectangles (`hudDrawnRects()`, `hud.packRect`) and failed if the picture was not the one asked for.
- **The script chose the point, not a hand**: it looked over the band (the top 16 UI px; the bottom 23, right of the
  middle) for page points that the real cameras put on a plot and off every drawn HUD rectangle, and took one.
- **The walk was not keys**: the Kindled was walked to each spot by a scripted roam input
  (`session.inputSource`, as `tools/screenshots-572.mjs`), then the input was given back.
- **No mouse cursor is in the pictures**: a headless browser's screenshot does not draw it. Where it stood is in
  the table.
- No real window: 960 × 540 is a viewport's size. Any window whose world view starts at its top edge has the same
  top row; in a window with a margin above the view (1366 × 650, `docs/screenshots/572/12-`) the box reaches into the
  margin and is drawn there.
