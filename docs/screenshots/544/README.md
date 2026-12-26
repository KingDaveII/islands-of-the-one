# #544 "Still waiting for the server."

Made by `tools/screenshots-544.mjs` against the dev stack (`pnpm dev`, on Postgres), session 2026-12-24-0207: one
new account with an Ash Kindled, the island named, two wild slivers in the store and three in the pack; whole-page
shots at 1280 x 720. The script holds a request's answer back (or, for the feed, never lets the request out) and
checks each state through the scenes and the requests the page sent; it fails on the first that is not as described:
no line 3.8 s after the press, the line at 5 s (`waitingLineMs`, `packages/shared/data/api.json`), and gone with the
answer or the give-up. It waits out the real 25 s timeout once and runs for about two and a half minutes.

For ART (readability.md §4, "The waiting line", #546): the ink is `Palette.uiInkMuted` in every shot, a Tiny5 `body`
line, in the refusal's row.

| Shot | What it shows |
|---|---|
| `01-writ-panel-waiting` | FEED ONE was pressed 5 s ago and nobody has answered. The Writ panel's refusal row is there (the panel one row taller) with the waiting line, right-aligned. FEED ONE and FILL are drawn as before; a second FEED ONE sends nothing. |
| `02-writ-panel-gave-up` | 25 s after the press the client gave up: "Can't reach the server. Try again in a moment." took the same row, in `uiInk`. The read that follows is out (the script holds it back 8 s) and FEED is held. |
| `03-writ-panel-read-waiting` | 5 s into that read, its own wait: the waiting line has the row again (the "can't reach" line had gone after its usual 2.3 s; the row was empty in between). |
| `04-writ-panel-cant-reach-returns` | The read landed and shows the Writ unfed (the feed never reached the server): "Can't reach the server…" returns for its usual time, and FEED is given back. |
| `05-rack-panel-waiting` | The weapon rack's panel, TAKE answered 7 s late: the line in the footer row. It goes with the answer. |
| `06-inventory-store-header-waiting` | The inventory opened from the holding; a move from the pack to the store answered 7 s late: the line in the store pane's header, right-aligned beside the pane's title (92 UI px wide). It goes with the answer and the stacks change then. |
| `07-start-screen-waiting` | START RUN (Shift+Enter) answered 7 s late: the line in the weapon note's place, where "Taken from your weapon rack." stood. The run starts with the answer. |
| `08-results-waiting` | That run played to its end by the autopilot; its end answered 7 s late: the line under the panel, where "Not counted: …" goes. |
| `09-results-answered` | The answer: the line is gone and the server's settle is shown (a Rations row only when something moved). |

## The other places (#551) and the build-mode tap (#552)

Shots `10-` to `26-` were added in session 2026-12-25-0207 by the same script, extended: one new account with an Ash
Kindled, the island **not** named at the start, three wild slivers and two Rations in the pack, slivers, 1000 twisted
logs, 40 pale grain and 5000 black stone in the store (the stone gives the store 12 rows, three pages). Shots `01-` to
`09-` above are the earlier session's and were not replaced; the script still plays and checks them on every run. It
now waits out the real timeout three times and runs for about six minutes.

For each place the script fails if anything is said 3.8 s after the request left the page, if the line is not there
about 5 s after it, or if it is still there once the answer (held back 7 s) has landed. The times below are the
script's own, in ms after the request left. **The line took one row in every place** (92 x 8 UI px, ink
`Palette.uiInkMuted`): it does not wrap in the talk box (308 px inside) or in build mode's list (144 px inside).

| Shot | What it shows | Line at | Gone at |
|---|---|---|---|
| `10-name-screen-waiting` | The Name screen, CONFIRM pressed 5 s ago: the line in the error line's place under the field, left-aligned. The answer flares the Name. | 5020 | 7065 |
| `11-talk-box-tile-waiting` | The talk box on the last of Kesh's lines after the Name, his tile's toss with the server: the line in the note's place under his line. A confirm meanwhile leaves his line up. | 5055 | 7095 |
| `12-plot-panel-waiting` | The plot panel, a first sentence (the Ground word) confirmed: the refusal's row is there, right-aligned, the panel one row taller. The answer closes the panel and plays the seal. | 5060 | 7067 |
| `13-talk-box-seeds-waiting` | The talk box after the seal, Kesh's seeds with the server: the note's place again. | 5004 | 7084 |
| `14-station-panel-sow-waiting` | The new field's panel, SOW: the line in the result's row, the panel one row taller. | 5020 | 7073 |
| `15-station-panel-work-waiting` | The sown field's panel, WORK HERE: the same row. | 5035 | 7089 |
| `16-station-panel-take-all-waiting` | The same panel while working, TAKE ALL: the same row; it goes with the line. | 5031 | 7072 |
| `17-inventory-store-pages-counter-hidden` | The move of `06-`, into a store with pages: the page counter ("1-4 of 12" with its glyphs) is hidden while the line has the store's header, and is back in the frame of the answer. | 4973 | with the answer |
| `18-inventory-pack-header-slot-waiting` | Q on a Ration (a slot): the line in the pack pane's header. **It lies over the pane's title**: the title ends at x 68, the line starts at x 53, 15 UI px of "PACK 2/20" under it. The store keeps its page counter. (The card over the store is the focused Ration's tooltip.) | 5043 | with the answer |
| `19-build-footer-build-waiting` | Build mode with the mouse, a clay channel confirmed on the field's east column: the footer row is there with the line, left-aligned, the list one row taller. | 5032 | 7085 |
| `20-build-footer-move-waiting` | The standing channel selected, MOVE, confirmed on the west side: the line under the selected piece's name and its two buttons. | 5025 | 7067 |
| `21-build-footer-take-down-waiting` | The moved channel selected, TAKE DOWN: the same. **The list is at its tallest here and covers the top 7 UI px of the HUD's pack button** (the list ends at y 298, the button starts at y 291). | 5037 | 7079 |
| `22-touch-build-out-waiting` | #552, touch. Seed jars tapped onto a tile and tapped again there: the build is out, its answer held back 10.8 s, and the waiting line has the footer. | 5036 | |
| `23-touch-tap-again-keeps-the-row` | **#552's rule, replaced by #557 (built in #554): not what the game does now.** Today that tap moves the ghost and writes nothing, and the waiting line keeps the row (`docs/screenshots/554/13-`). As it was then: a tap on another tile while that build is out: the ghost goes there and the footer says "Tap again to build" (`uiError`, blinking in), though the request is over 5 s out. Nothing is sent. | | |
| `24-touch-waiting-line-back` | **Also #552's rule, replaced by #557:** today the waiting line never leaves the row for a tap, so there is nothing to come back. As it was then: 2.4 s after that tap (the line's life is 2.3 s; the script's clock starts before the tap is delivered): the waiting line is back. A second tap on that tile sends nothing. The answer takes the row and the jars stand where the second tap of `22-` confirmed them. | back 2372 after the tap | 10864 |
| `25-results-second-send-still-waiting` | A second run whose end never leaves the page. The line showed 4998 ms after the first send; the first send was given up and the second left at 24983 ms; here, 26.5 s in, the line still stands and nothing else is under the panel. | 4998 | |
| `26-results-not-counted` | 50014 ms after the first send the second was given up: "Not counted: Can't reach the server. Try again in a moment." (`healthLoss`) took the place in the same look, one row. No third send follows. | | 50014 |

For ART, two things these shots show that nobody had ruled on when they were taken (nothing was changed for them then; ruled in #560 and built in #564, see the end):

- `18-`: the pack pane's header cannot hold its title and the line side by side (the pane is five cells wide). A
  refusal there overlaps the same way and wider ("Can't reach the server…" after a slot or a move into the pack).
- `21-`: build mode's list with a standing piece selected and any line in its footer reaches the pack button.

`19-` also shows TURN beside the ghost with the mouse as the device. That was the behaviour when the shot was taken;
since #554 TURN is touch's alone, and the mouse and the keys read the turn hint on the list's count row instead
(`docs/screenshots/554/02-`).

ART ruled both (#560) and they are built (#564, `docs/screenshots/564/`): the pack pane's lines stand on the ITEMS
row, and build mode's list ends above the pack button. `18-` and `21-` show how it was before.
