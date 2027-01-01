# #631: a plot's tip is drawn above the touch layer, the gear included (for ART, #629's ruling)

What `node tools/screenshots-631.mjs docs/screenshots/631` opened and saw, once, on a dev stack the script started and
stopped itself (`tools/lib/dev-stack.mjs`: `pnpm dev`, the server on in-memory PGlite) serving this commit's working
tree: headless Chrome, a 960 × 540 window (the world view is the whole window, the UI at 2 device px per UI px), two
new accounts (one for the mouse, one for the finger), each with its Kindled made and the island named through the
API, no plot named. The build has the tip's box and line at `DEPTH.cursor - 1` (49) in the scene's HUD layer
(`HoldingScene.ts`), above the touch layer (`DEPTH.touch`, 45) and the E USE / TALK prompt (`DEPTH.prompt`, 40), as
[readability.md](../../design/readability.md) §3 "A button is no exception" rules. The build before it is
[`../627/`](../627/README.md), whose `03-` is case `01-` here.

| Picture | What was done | What was seen |
| --- | --- | --- |
| `01-mouse-tip-over-the-gear-and-the-purse` | `627/03-` again, by the same search: the Kindled walked to 296, 312 sim px, south of the north-east plot; the mouse moved to page 620, 8 (UI 310, 4), on `plot-2`, off every HUD element | The box 195 × 15 at UI 283, 2, both stops holding, lies across the gear (20 × 21 at UI 419, 8) and the purse (29 × 18 at 443, 8). **The whole line reads**: "Ground, but not yet ground for anything. Give it a word." The gear's and the purse's lower rows show under the box's bottom edge; nothing of either is drawn inside the box. The `E USE` prompt over the Kindled is the holding's own, as in `627/03-` |
| `02-finger-tip-over-the-gear` | The touch layout (a first tap on the purse made touch the device; the gear is then 28 × 29 at UI 446, 30, under the purse). The Kindled walked to 360, 280 sim px; a tap at page 542, 118 (UI 271, 59), on `plot-2`, off every HUD element. Shot two frames after the tap | The tip is the tapped ground's: the box 195 × 15 at UI 277, 44 lies across the gear's middle rows. The whole line reads; the gear's top and bottom rows show above and below the box. The Kindled has set off for the plot (the tap is also tap-to-walk), so the box is 1 UI px below where the rule put it for the tapped point before he moved. The `TALK` word and the USE disc are the holding's own, for Kesh in reach |
| `03-finger-tip-over-pack` | The Kindled walked to 280, 40 sim px, north of the plots; a tap at page 542, 526 (UI 271, 263), on `plot-2`, off every HUD element. Shot two frames after the tap | The box 195 × 15 at UI 277, 247 lies across the whole PACK button (59 × 16 at UI 413, 246): `PACK 0/20` is wholly hidden and the whole line reads. PACK is a HUD panel, not a touch-layer control: the tip was over it before #631 too (`../625/03-`); this picture shows it is so under a finger as well |

What was checked, and how strong each check is:

- **From the picture itself** (25 checks in all, these among them): every pixel of the box that lies on a button has
  one of the colours the same box has over bare ground (its fill, its edge, its ink). **On the build before #631
  this check fails on `01-`**: the script was run once against the working tree with the two depths put back to
  `DEPTH.prompt`, and it stopped there with 140 px of the gear's glyph colour (`#a99fc4`) inside the 720 px of the
  box on the gear. That run's pictures were not kept. The check only tells a button from the box where the button
  has a colour the box has not: it catches the gear's glyph; the purse's and PACK's panels are of the box's own
  colours, so for them it proves little and the eye on the picture is the check.
- **From the scene**: the tip and the touch layer are in the same layer and the tip's depth is the higher (49 over
  45 and 40); the box is where `plotTipAt` says and lies across the button's drawn rectangle.
- **In `scenes/HoldingScene.test.ts`**: the scene's own `create()` gives the box and the line `DEPTH.cursor - 1`
  (seen failing on the old depths: "expected 40 to be greater than 45").

What was real and what was not:

- **The mouse and the taps were the browser's** (`page.mouse.move`, `page.touchscreen.tap`), and the tip is what the
  scene drew for them. The script set nothing on the scene's tip, camera, pointer or depths.
- **The script chose the points, not a hand**: for `01-` as in #627; for `02-` and `03-` it looked over the window
  for page points that the real cameras put on a plot and off every drawn HUD rectangle, whose box by the placing
  rule would lie across the button, and took the one with the most of the button under the box.
- **The walks were not keys**: a scripted roam input (`session.inputSource`), then the input was given back.
- **`02-` and `03-` are a held frame.** A tap on a plot is also tap-to-walk: the Kindled sets off, the tapped ground
  moves with the camera and the tip with it, until the plot's panel opens and the tip goes. The browser needs several
  frames to take a picture, so the script put the game's loop to sleep two frames after the tap (`game.loop.sleep()`),
  read the scene, took the picture, read the scene again (the same) and woke the loop. The frame shot is one the
  scene drew; a player sees it for one frame of a moving box, not standing.
- **No mouse cursor is in `01-`**: a headless shot draws none. It stood at UI 310, 4, inside the box.
- No real phone and no real window: 960 × 540 is a viewport's size, the finger a browser's emulated touch. A phone's
  own sizes (a margin round the view, the UI at 1) were not opened.
- Not in any picture: the tip across the touch layer's USE disc or the stick's ring. They are drawn at the gear's
  depth (`DEPTH.touch`), so the same holds for them by the number, not by a picture.
