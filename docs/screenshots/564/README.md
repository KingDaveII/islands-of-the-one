# #564 ART's rulings on #560: the pack pane's lines, build mode's list, TURN and the gear

Made by `tools/screenshots-564.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-26-0207: a new
account, an Ash Kindled, the island named, Kesh's first word, the north-west plot a sown field, the materials for two
pieces in the store (`inv:grant`), two Rations and three wild slivers in the pack; whole-page shots at 480 x 270, the
smallest frame, where ART's numbers are whole UI px. The keys and the mouse are Playwright's, touch its `hasTouch`
taps. A late answer is the server's own, given to the page 7 s after the request left; a cut-off request never
reaches the server (the browser reports a network error, as with the network down). The script checks every state
through the scenes and fails on the first that is not as described (72 checks, all passing on that tree). The rules
are ART's (`docs/design/readability.md` §3: "TURN never stands on the gear either", "Build mode's list stays clear of
the pack button"; §4: "The pack pane's lines stand on the ITEMS row").

| Shot | What it shows |
|---|---|
| `01-pack-waiting-line-on-the-items-row` | A. The inventory, Q on a Ration (a slot) answered 7 s late: the waiting line on the ITEMS row, left-aligned at UI x 130, y 197 (to x 222), muted, level with the word ITEMS and 12 px right of the second item slot. "PACK 3/20" is not covered. (The card is the focused Ration's tooltip.) |
| `02-pack-cant-reach-the-server-on-the-items-row` | The same key with the request cut off: "Can't reach the server. Try again in a moment." (156 px, x 130 to 286) in the same place, whole, one row, in the refusal's ink after its blinks. |
| `03-store-waiting-line-in-its-header-unchanged` | A move into the store answered late: the line in the store's header, right-aligned, as before. A move into the pack answered late puts the line on the ITEMS row again (checked, no shot). |
| `04-build-list-selected-no-line` | B. Build mode with the mouse, the standing clay channel selected: its name over MOVE and TAKE DOWN, the list 222 UI px (y 8 to 230), the pack button from y 246. |
| `05-build-list-selected-waiting-line-in-the-name-row` | TAKE DOWN, unanswered for 5 s: the waiting line stands in the name's row, the name away; the list is still 222 px and MOVE and TAKE DOWN have not moved. |
| `06-build-list-selected-cant-reach-two-rows` | The same request cut off: "Can't reach the server…" takes the row in two rows; the list is 233 px (to y 241, 5 px above the pack button) and the buttons 11 px lower. When the line goes the name is back, the list 222 and the buttons where they were; the piece still stands (checked). |
| `07-build-list-no-selection-refusal-two-rows` | No selection: the jars confirmed on the standing channel, refused by the server ("That doesn't fit there. It's on top of the signpost.", two rows): the two rows under the divider, the divider 4 px under the last row, the list's 6 px padding under the second row. |
| `08-touch-turn-left-of-the-ghost-clear-of-the-gear` | C. Touch: the jars' ghost tapped onto the tile of `docs/screenshots/554/13-`, where the gear lay over TURN. TURN stands left of the ghost (x 135 to 173, 3 px off the footprint); right of it, it would be on the gear (x 254 to 310, y 81 to 138). |
| `09-touch-two-taps-on-turn-it-holds-its-place` | Two taps on TURN there: 180 degrees, TURN where it was. |
| `10-touch-turn-4px-left-of-the-gear` | The ghost under the gear and the list (footprint x 272 to 336): the place left of it would meet the gear too, so TURN's right edge is 4 px left of the gear (x 212 to 250). The ghost was put there as a tap would put it, through the scene (the tile is under the gear and cannot be tapped). |
| `11-touch-tap-again-to-build-in-the-name-row` | Touch, the channel selected, MOVE, a first tap: "Tap again to build" stands in the name's row above MOVE and TAKE DOWN, the list 222 px, clear of the pack button; TURN clear of the list and the gear. |

For C the script also puts the jars' ghost on every one of the field's 36 tiles in turn, as placed and turned once,
and fails if TURN's right edge is within 4 px of the list or TURN's rectangle meets the gear's drawn one. On that
run: 10 tiles right of the ghost, 22 left of it, 4 left of the gear; TURN's row met the gear's on 12. Those tiles are
set through the scene's tapped tile, not tapped: a tile under the gear or the list cannot be.

The pure parts are tested in `apps/client/src/game/buildView.test.ts` (`buildListHeight` with wrapped rows,
`buildFooterRows`, `gearInTurnRow`, `turnSide` and `turnX` against a gear) and `inventoryView.test.ts` (`refusalRow`).
