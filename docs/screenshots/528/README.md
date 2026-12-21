# #528 The hand under a still mouse, the HUD's hand across a pause, SLEEP after a feed that is not answered

Made by `tools/screenshots-528.mjs` against the dev stack (`pnpm dev`, on Postgres), session 2026-12-21-0207: a new
account, an Ash Kindled, the island named, Kesh's first word, one wild sliver granted into the store (`inv:grant`);
whole-page shots at 1280 x 720. The script checks every state through the scene's snapshot, the canvas's CSS cursor
and the requests the page sent, and fails on the first that is not as described. Before the fix it failed at "the
hand is back over the chip, the mouse not moved" (the cursor was the arrow): the review's second point, reproduced.

| Shot | What it shows |
|---|---|
| `01-chip-gone-arrow` | The mouse was put on the chip (the hand) and not moved again; the action was stopped from the keyboard (E, Enter on STOP), the chip went, and the cursor where it was is the arrow. |
| `02-chip-back-hand` | The action started again from the keyboard: the chip is back under the still mouse and the cursor is the hand. A click there, the mouse still not moved, stops the action. |
| `03-feed-out-sleep-dropped` | The first feed is with the server and not answered (the script holds the request); SLEEP was pressed at once and again 3.8 s in: both presses dropped, the Writ panel still open. |
| `04-answer-during-the-sit-no-talk` | After `feedSleepWaitMs` (5 s) SLEEP was taken with the feed still out; the answer was then let through during the sit (the scene's clock slowed): the Writ block shows the fed charge, and Kesh's first-feeding talk did not open. |

Between the second and third shots the script checks the HUD's hand across a pause: the hand up over the chip, the I
key opens the inventory and the HUD has put its hand down; Esc closes it and the hand is back, the mouse not moved.
After the sit it checks that the sleep screen and the log-out follow, and, logged in again, that the Writ is fed and
that no talk opens on the next visit (the first-feeding line is not told later).
