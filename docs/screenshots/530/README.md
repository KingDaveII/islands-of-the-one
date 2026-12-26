# #530 A request nobody answers, and the holding's RESUME listener

Made by `tools/screenshots-530.mjs` against the dev stack (`pnpm dev`, on Postgres), session 2026-12-22-0207 (remade
for #535, with the held FEED and the line that goes): two new accounts with an Ash Kindled each, the first with two
wild slivers in its store; whole-page shots at 1280 x 720. The script checks every state through the scene's
snapshot and the requests the page sent, and fails on the first that is not as described. It lets a request reach the
server (which applies it) and never hands the page the answer, so the client's own timeout (`requestTimeoutMs`, 25 s,
`packages/shared/data/api.json`) is what answers; it waits that out twice.

Before the fix it failed at its first check, "the third opening has as many resume listeners as the first" (5, not
3: one more with every start of the scene), and without the timeout the two waits below never end.

| Shot | What it shows |
|---|---|
| `01-feed-out` | FEED ONE reached the server 21 s ago and was applied; the page has no answer. The panel still shows the Writ unfed, and a second FEED sends nothing (a request is out). |
| `01b-feed-given-up-read-out` | 25 s after the feed the client gave up: the panel's line says it can't reach the server, and the read that follows is out (the script holds it back 3 s). The Writ still reads unfed (about two days) with FEED ONE lit; the inventory's read has already taken one sliver off the store. FEED ONE was pressed here: nothing was sent (#535). |
| `02-feed-read-again-talk` | The read landed and shows the Writ fed (about four days). The "can't reach the server" line went in that frame, with its row (#534, #535: beside a fed Writ its "Try again" would have the player feed twice), FEED is given back, and Kesh's first-feeding line is told, as the feed's own answer would have told it. The feed was sent once. |
| `03-name-out-sleep-dropped` | On the second account CONFIRM reached the server and the Name was accepted; the page has no answer. SLEEP was clicked: dropped, the screen still open. |
| `04-name-read-again-flare` | 25 s after the Name was sent the client gave up, read the holding again, found the island named, and the Name screen flares the letters (the HUD already shows the Name). The Name was sent once. |
| `05-after-naming-talk` | The flare over: Kesh's lines after the naming, as after an answered CONFIRM. |

Between the checks of the listener and the first shot the script opens and closes the inventory and counts the
`GET /api/holding` the resume sends: one.

With the FEED hold of #535 switched off the script fails at "FEED pressed before the read lands sends nothing"
(2 feeds reached the server, not 1).
