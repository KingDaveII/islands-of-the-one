# #506 A session that ended under an open holding

Three shots of one page, made by `tools/screenshots-506.mjs` against the dev stack on Postgres (`pnpm dev`), a new
account and Kindled made for the run. The page is 960 x 540 CSS px at 2 device px per CSS px (one UI px is 4 device
px). Nothing is pressed between the shots.

| Shot | When | What it shows |
|---|---|---|
| `holding-signed-in.png` | on the holding, signed in | the holding as opened from the start screen |
| `holding-session-ended.png` | after the session was ended behind the page (a plain `POST /api/logout`, as a log-out in another tab) and before the holding's next request | the same holding: the client cannot know yet |
| `holding-sign-in-not-signed-in.png` | after the holding's next request, its own 30 s heartbeat (`GET /api/holding`, answered `401` `not-signed-in`) | the sign-in form alone, "Not signed in." where the server's refusals show, both fields empty |

The first two are the same picture on purpose: until a request is answered, nothing on the client has changed.

The script checks more than it shoots, and fails unless each holds: signing in from that form lands on the start
screen and LOG OUT then opens the form with no line; a Work the server refuses for another reason keeps the holding;
a station's Work, the inventory's load, a move in the inventory over the paused holding, a slot, a run whose session
ended while it played (its end is its next request) and the creation screen's CONFIRM (with a Name typed) each lead
to the same form, with only the account scene left up (nothing running, paused, asleep, loading or creating beside
it). The three shots are from the script's first run and were not made again when the run's case was added.

    pnpm dev   # in another shell, with DATABASE_URL set
    node tools/screenshots-506.mjs docs/screenshots/506
