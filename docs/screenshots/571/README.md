# #571 Build mode: the pad's Cross presses only the focus; a ghost picked with Enter starts inside the plot

Made by `tools/screenshots-571.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-27-0207: an
account with an Ash Kindled, the island named, Kesh's first word, the north-west plot a sown field (tiles 7 to 12
each way, the signpost on 9,9, the Kindled on 9,10) and the materials for two pieces in the store (`inv:grant`);
whole-page shots at 960 x 540. The keys and the mouse are Playwright's; the pad is a fake standard-mapping one on
`navigator.getGamepads`, as in `tools/screenshots-554.mjs`. The script checks every state through the scenes and
fails on the first that is not as described (47 checks, all passing on that tree). The rules are GAME DESIGN's
rulings on #568 (`docs/design-book/game-design.md`, Controls, "A piece picked with Enter starts inside the plot"
and "Cross in build mode with no ghost up presses what has the focus"), as built: `docs/design/holding.md` §12. A
headless shot draws no mouse pointer and no pad cursor (the game draws none without a ghost); where each is, is
said below. Tiles are `col,row`; the plot's start tile is 8,8.

| Shot | What it shows |
|---|---|
| `00-keys-pick-untouched-mouse-the-ghost-inside-the-plot` | 1. Keys only, the mouse never touched (the game's pointer is still the page's top-left corner, ground outside the plot). The walk to the field, E, Tab to BUILD HERE, Enter, Enter on the Clay channel's row: its ghost is on the start tile 8,8, inside the plot and green, and is still there forty frames later. Before #571 it stood red in the screen's corner (`docs/screenshots/566/00-`). |
| `01-keys-only-the-channel-built-from-the-start-tile` | Down stepped it one tile from the start tile; W and Left put it on the west column; Enter built it there (piece A: column 7, rows 7 to 10), one request. The game had seen no pointer move and no press (checked). |
| `02-keys-pick-pointer-resting-in-the-plot-the-ghost-on-the-start-tile` | 2. The pointer rests on tile 11,11, inside the plot. Enter on the Seed jars' row: the ghost is on the start tile 8,8, not under the pointer, thirty frames on. |
| `03-the-mouse-moved-the-ghost-under-the-pointer` | The mouse moves 2 px: the ghost is under the pointer, on 11,11. (Then, checked without shots: with the pointer resting outside the plot on 5,11, Enter starts the ghost on 8,8 again; the mouse onto the list's header leaves it there; back on the world it follows; a right click drops it; a row clicked with the mouse starts on 8,8 while the pointer is on the list and follows it onto the world, as before. Nothing was sent.) |
| `04-pad-no-ghost-cursor-on-the-channel-focus-on-the-jars-row` | 3. The pad, no ghost up. The pad's cursor is on piece A (7,8: MOVE on A by its row, then Circle, leaves it there) and is not drawn; the focus is on the Seed jars' unbuilt row. Left twice and Right three times changed nothing: the cursor, the focus, no selection, no ghost (checked). |
| `05-pad-cross-picked-the-focused-rows-ghost-not-the-piece-under-the-cursor` | Cross: the jars' ghost is up (on the cursor, so on A: red) and A is not selected. Before #571 this Cross selected A and the row's press was lost. The D-pad then stepped the ghost to 11,12 and Cross built it (piece B), one request (checked). |
| `06-pad-jars-selected-from-their-row-the-cursor-on-the-channel` | The cursor on A again (MOVE on A, Circle); Cross on the Seed jars' row selected B: its outline, MOVE and TAKE DOWN, the focus on MOVE. |
| `07-pad-cross-started-move-on-the-jars` | Cross: MOVE's ghost stands on B. Before #571 this Cross selected A, the piece under the cursor, instead. A third Cross confirmed the move where the piece stands: nothing moved (checked). Cross on a standing row puts the focus on MOVE, never on TAKE DOWN (checked). |

The dev server takes ten new accounts an hour from one address; `ACCOUNT=<username>` runs the script on an account
an earlier run made (it logs in and takes down what stands in the field). These shots were made that way; a run on
a new account passes the same 47 checks. `tools/screenshots-566.mjs` still passes its 77 checks on this tree with
two of them changed: its keys pick now starts on the start tile, where its shot `00-` here shows the corner.
