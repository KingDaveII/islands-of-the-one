# #554 Build mode: TURN on touch only, the turn hint, the margin, the right click

Made by `tools/screenshots-554.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-25-0207: a new
account, an Ash Kindled, the island named, Kesh's first word, the north-west plot a sown field, the materials for two
pieces granted (`inv:grant`), the outcrop being worked so the activity chip is up; whole-page shots at 1280 x 720
(the margin, the mouse and the keys) and at 480 x 270 (touch). The mouse and the keys are Playwright's, touch its
`hasTouch` taps. The script checks every state through the scene's snapshot and fails on the first that is not as
described (64 checks, all passing on that tree; 84 with the pad's, all passing in session 2026-12-26-0207, when
shots `15-` and `16-` were added by the same script and the other fourteen were left as they were). The rules are GAME DESIGN's (`docs/design-book/game-design.md`,
Controls → "A press on the HUD never reaches the ground", and Holding & village → "Building one") and ART's
(`docs/design/readability.md` §3: the turn hint, the margin, TURN's side).

| Shot | What it shows |
|---|---|
| `01-tap-in-the-margin-no-walk` | 1280 x 720, outside build mode: a tap in the dark band left of the world view. No walk, nothing opens, the Kindled has not moved. A tap there also left a walk under way alone and closed an open panel; a click there did nothing (checked, no shot). |
| `02-keys-turn-hint-on-the-count-row-no-turn-button` | Build mode with the mouse and the keys, the Clay channel's ghost turned by R: no TURN beside the ghost; the turn hint (the R key, "turn") on the count row, flush with the list's inner right edge, 2 px above the count; the list no taller than without it. |
| `03-mouse-in-the-margin-ghost-stays` | The mouse in the margin: the ghost stays, green, on its last tile in the world view. A click there sent nothing and did not move it (checked). |
| `04-right-click-on-a-row-cancels-picks-nothing` | A right click on the Seed jars' row with the channel's ghost up: the ghost is dropped, nothing is picked, build mode stays open. A second one left build mode (checked, no shot). |
| `05-selected-before-a-right-click-on-take-down` | The standing channel selected, the mouse on TAKE DOWN, before the right click. |
| `06-right-click-on-take-down-piece-stands` | After it: the selection is dropped, nothing was sent, the piece stands. The same for MOVE: no ghost, nothing sent (checked, no shot). |
| `07-right-click-on-chip-pack-gear-one-step-each` | After a right click, with the jars' ghost up each time, on the chip, the pack button and the gear: one step each (the ghost dropped, build mode open), nothing sent, the inventory not opened, the outcrop still worked. A left click on the gear is one step too, a second leaves build mode and no more (checked). |
| `08-touch-turn-beside-the-ghost` | Touch, 480 x 270: the jars' ghost by a tap on its row; TURN is up beside it and the hint is away. |
| `09-touch-two-taps-on-turn-180-ghost-not-moved` | Two taps on the same spot: 180 degrees, TURN where it was, the ghost not moved, no "Tap again to build". |
| `10-touch-ghost-on-the-east-column-turn-left-of-it` | The ghost on the east column, partly under the side list (footprint x 304 to 368, the list from x 316): TURN stands left of it, x 263 to 301, 3 px off the footprint and clear of the list. Two more taps on TURN turned it 180 degrees with TURN in place, and the footer line going did not move it (checked). |
| `11-touch-first-tap-tap-again-to-build` | Nothing out: the first tap on a tile writes "Tap again to build". |
| `12-touch-second-tap-sent-line-gone` | The second tap sent the build (its answer is held back 8.5 s by the script): the line was never up in a frame with the build out, and the footer is empty. |
| `13-touch-build-out-tap-moves-ghost-waiting-line-stays` | Past 5 s, the waiting line in the footer; a tap on a new tile moved the ghost and the waiting line stayed in every frame. Under 5 s the same tap moved the ghost and wrote nothing (checked, no shot). A second tap there sent nothing. The shot predates #564: in it the touch gear lies over TURN, so only its "T" shows; since #564 TURN keeps 4 px off the gear (`docs/screenshots/564/`). |
| `14-touch-built-where-confirmed` | The answer: the jars stand where the second tap confirmed them, not where the later taps went. |
| `15-pad-turn-hint-l1-r1-dualsense` | The pad, 1280 x 720 (#561; played between the mouse and touch): the D-pad to the Seed jars' row and Cross picked the ghost. No TURN beside it; the turn hint on the count row is L1 then R1 in the DualSense family, then "turn", flush with the list's inner right edge, 2 px above the count, the list no taller. R1 turned it clockwise, L1 back, R1 again (the shot: turned 90 degrees, not moved). |
| `16-pad-turn-hint-xbox` | The same ghost after the pad's id became an Xbox pad's: LB and RB in the Xbox family, in the same place, within a few frames. Circle then dropped the ghost (the hint went with it) and a second Circle left build mode; nothing was sent (checked). |

The pad is a fake one: a headless browser has none, so the script puts a standard-mapping pad object on
`navigator.getGamepads` in the page and presses its buttons (as `tools/screenshots-task6.mjs` and `-522.mjs` do).
That is the one place the client reads a pad from (`connectedPad()`), so the device, the family and the buttons go
through the client's own code and it needs no hook. Which glyphs each device gets is `turnHintGlyphs`, tested in
`apps/client/src/game/buildView.test.ts` with the cells for both families.

Outside build mode a right click on the pack button still opens the inventory, as before (checked by the script).
