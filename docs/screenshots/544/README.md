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

Not in these shots: the station panel, the plot panel, build mode's footer, the Name screen and the talk box. The
line is built there on the same code (`setWaiting` on each, `docs/design/holding.md` §5) and has not been played in
a browser; in build mode's footer and the talk box it may wrap.
