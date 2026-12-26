# #566 Build mode: the ghost aimed with keys; MOVE's ghost starts on the piece

Made by `tools/screenshots-566.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-26-0207: an
account with an Ash Kindled, the island named, Kesh's first word, the north-west plot a sown field (tiles 7 to 12
each way, the signpost on 9,9, the Kindled on 9,10) and the materials for two pieces in the store (`inv:grant`);
whole-page shots at 960 x 540. The keys and the mouse are Playwright's; the pad is a fake standard-mapping one on
`navigator.getGamepads`, as in `tools/screenshots-554.mjs`. The script checks every state through the scenes and
fails on the first that is not as described (77 checks, all passing on that tree). The rule is GAME DESIGN's ruling
on #565 (`docs/design-book/game-design.md`, Controls, "Aiming the ghost with keys"), as built:
`docs/design/holding.md` §12, "Aiming the ghost with keys". A headless shot draws no mouse pointer; where it rests is
said below. Tiles are `col,row`.

| Shot | What it shows |
|---|---|
| `00-keys-only-the-new-ghost-where-the-pointer-was-left` | 1. Keys only, the mouse never touched. The walk to the field, E, Tab to BUILD HERE, Enter, Enter on the Clay channel's row: its ghost is where the pointer was left (the page's top-left corner: the red tiles at the edge, beside the island's name), outside the plot. The list's focus ring is on the row; no card (a ghost is up). |
| `01-keys-only-the-ghost-stepped-by-wasd-and-arrows` | The first press (Down) brought it in to the plot's nearest tile, 7,7. Then each of W A S D and the four arrows stepped it one tile (checked one by one) with the list's focus where it was, and three more presses put it on 8,9. The R hint is up. |
| `02-clamped-at-the-plots-corner-ghost-red` | To the right edge and two presses more, to the bottom edge and two more: the ghost's tile stays on the corner tile 12,12. The 1 x 4 channel hangs out of the plot there, so it is red; the keys' tile is inside. Before that, a held Left arrow and a held D (five repeats each) stepped one tile each (checked, no shot). |
| `03-keys-only-turned-and-in-place` | R turned it (4 x 1), then D and five Downs: on 8,12 it lies along the bottom row, tiles 7 to 10, green. The focus has not moved. |
| `04-keys-only-the-channel-built` | Enter built it there, turned: one request. The game had seen no pointer move and no press from the start to here (checked). |
| `05-move-by-keys-the-ghost-on-the-piece` | 2. MOVE by keys: Up to the standing channel's row, Enter (selected, the focus on MOVE), Enter. The ghost stands exactly on the piece (top-left 7,12). With the old start tile it stood one tile to the left, on 6,12 (seen in this script before the fix). |
| `06-move-by-keys-stepped-and-turned` | W and Right, R three times (upright again), Right twice, Up twice: the ghost on the east side, top-left 11,8, green. Enter then moved the piece there with one request (checked). |
| `07-the-mouse-moved-the-ghost-under-the-pointer` | 3. The last one used aims. The jars' ghost, stepped by keys to 7,8; then the mouse moves onto tile 7,12 and the ghost is under the pointer. |
| `08-a-key-step-holds-over-the-resting-pointer` | W twice: the ghost on 7,10, two tiles above the pointer, which rests on 7,12; thirty frames later it is still there. (Then, checked without shots: the mouse moves 3 px and the ghost is back under it; W, the mouse onto the list's header and a click there: the ghost stays on the key's tile and nothing is sent.) |
| `09-a-click-builds-under-the-pointer-not-on-the-keys-tile` | The pointer on 11,12, W and A step the ghost to 10,11, then a click with the mouse not moved: the jars are built under the pointer (11,12), not on the key's tile. One request. |
| `10-move-by-keys-pointer-resting-on-the-world` | 4. The pointer rests on 8,8. Enter on the channel's row, Enter on MOVE: the ghost is on the piece (top-left 11,8), not under the pointer. The mouse then moves 2 px and the ghost goes to it; Esc drops it and Down moves the list's focus again (checked). |
| `11-pad-move-the-ghost-on-the-piece` | 5. The pad (DualSense glyphs in the hint): Cross on the channel's row, Cross on MOVE: the ghost exactly on the piece. |
| `12-pad-dpad-steps-clamped-at-the-edge` | D-pad Left, Down, Right, Up each stepped one tile (checked), then four Rights: the ghost's tile stays on the right edge (12,9), the focus on MOVE where it was. Then an arrow key steps from the pad's tile and the D-pad from the key's; Circle drops the ghost, a second leaves; the pad sent nothing (checked). |

The dev server takes ten new accounts an hour from one address; `ACCOUNT=<username>` runs the script on an account
an earlier run made (it logs in and takes down what stands in the field). These shots were made that way; a run on
a new account passes the same 77 checks.
