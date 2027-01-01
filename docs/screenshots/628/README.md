# #628: #625's two changes, played in a browser with and without them

What `node tools/screenshots-628.mjs docs/screenshots/628 [baseUrl] [with|without]` did and saw, once on each build,
on 2027-01-01. Until this, both changes of #625 rested on tests under the Phaser stand-in.

- **with**: this commit's working tree, on a dev stack the script started and stopped itself (`pnpm dev`, the server
  on the local Postgres). The script checks #625's rules there and stops at the first that fails: 24 held.
- **without**: the client as it was before #625's two commits (the tree of `be17f007`, unpacked beside the repo and
  served by its own Vite on another port), against the same server code (no server or shared file differs between
  the two). The script checks nothing of the rules there; it writes down what the old build did.

Headless Chromium. Everything each run read is in [`with-seen.json`](with-seen.json) and
[`without-seen.json`](without-seen.json), in order; the tables below are those files, shortened.

## The start screen while LOG OUT waits

A desktop page, 960 × 540, a new account with its Kindled and a named island. `POST /api/logout` was **held in the
browser on its way to the server** (Playwright's `page.route`): the request is real, the server just never saw it
while held. LOG OUT was clicked with the mouse, and then one other way off the screen was pressed, each on a start
screen opened anew (so one way never hides the next), 0.9 s after it opened (past the arrival guard). 0.7 s after
the press the scenes running were read. Then the held request was dropped unanswered and the page opened again.

| Pressed under the waiting LOG OUT | with #625: scenes running | without #625: scenes running |
| --- | --- | --- |
| HOLDING clicked | `start` | `holding`, `toasts` |
| START RUN clicked | `start` | `game` |
| INVENTORY clicked | `start` | `inventory` |
| CONTROLS clicked | `start` | `controls` |
| Enter | `start` | `holding`, `toasts` |
| Shift+Enter | `start` | `game` |
| C (the controls key) | `start` | `controls` |
| I (the inventory key) | `start` | `inventory` |
| pad: Cross | `start` | `holding`, `toasts` |
| pad: Options | `start` | `game` |
| pad: Triangle | `start` | `controls` |
| pad: Square | `start` | `inventory` |
| pad: the Touchpad (button 17, the inventory binding) | `start` | `inventory` |
| pad: View (button 8, the inventory binding) | `start` | `inventory` |

| Picture | What it shows |
| --- | --- |
| `with-01-log-out-waits-holding-clicked` | LOG OUT waits, HOLDING clicked: the start screen, unchanged |
| `without-01-log-out-waits-holding-clicked` | The same presses on the old build: the holding is up, the Kindled standing where he arrives with an `E USE` prompt over what is in his reach, under a log-out that is on its way |

**The waiting line** (`B` in the script). LOG OUT clicked; on the build with #625 HOLDING, INVENTORY and CONTROLS
clicked a second later and START RUN 3.04 s after LOG OUT (3037 ms) (the second review's case: a START RUN under the held
LOG OUT must not take the wait over). The note line under the weapon's name was read every 20 ms.

| | with #625 | without #625 |
| --- | --- | --- |
| The note line 3.3 s after LOG OUT | "Taken from your weapon rack." (`with-02-`) | not read (nothing else was clicked: it would leave the screen) |
| "Still waiting for the server." first read | **5013 ms** after the LOG OUT click (`with-03-`) | never, in 9.5 s (`without-03-`: LORE's rack line still there) |
| The held request let through to the server | answered 204; the sign-in form alone (`with-04-`) | answered 204; the sign-in form alone (`without-04-`) |

**START RUN first** (`C`). `POST /api/run/start` held too. START RUN clicked, LOG OUT clicked 3.03 s later, then the
run's start was let through (the server started the run and answered 200) while the log-out was still held.

| | with #625 | without #625 |
| --- | --- | --- |
| 5.6 s after START RUN, 2.6 s after LOG OUT: the waiting line | not shown (the start's wait ended at the LOG OUT press) | shown (the start's own line, 5 s after START RUN) |
| The run's start answered | the start screen stays, no run plays (`with-05-`) | the run plays: `game` is running, ROOM 1/3 (`without-05-`) |
| "Still waiting for the server." | **5010 ms** after the LOG OUT click (`with-06-`) | the screen was gone |
| The log-out let through | the sign-in form alone | `game` still up: the run goes on, signed out |

## The waiting line across a pause under the portrait line (the point "not examined")

An emulated phone (touch, 844 × 390 at 2), the same account. LOG OUT tapped with the log-out held, the phone turned
upright about 1.5 s later and turned back at 7 s. The start screen's own clock (`time.now`) and its line were read.

| When | Since the tap | The scene's clock since the tap | Paused | The note line |
| --- | --- | --- | --- | --- |
| before the turn | 1426 ms | 1667 ms | no | Taken from your weapon rack. |
| upright, just paused | 1624 ms | 1683 ms | yes | Taken from your weapon rack. |
| upright, 4 s | 4037 ms | 1683 ms | yes | Taken from your weapon rack. |
| upright, 7 s | 7044 ms | 1683 ms | yes | Taken from your weapon rack. (`with-07-`: only "Turn your phone sideways." is drawn) |
| turned back, two frames on | 7740 ms | 7983 ms | no | **Still waiting for the server.** (`with-08-`, taken half a second later) |
| turned back, half a second on | 8265 ms | 8500 ms | no | Still waiting for the server. |

(On the rows where the scene runs, the first and the last two, its clock reads about 240 ms more than "since the
tap": it was read just before the tap was sent, and the tap takes that long. On the three paused rows it stands at
1683 ms while the time since the tap goes on. The with build's numbers; the old build's clock did the same, with no
line.)

**The answer: the count neither stalls nor restarts; it jumps.** Under the portrait line the scene is not updated,
so its clock stands (1683 ms for five and a half seconds) and the line cannot come, which nobody sees: the portrait
line covers the screen. On the first frames after the turn the clock is the game's again, the whole pause included,
so a wait that passed 5 s under the line shows its line at once. The wait is counted in real time since the press,
as the request's own give-up (`requestTimeoutMs`) is. Nothing was changed for it.

## The away card under a pad walking on a light tilt

A desktop page, 1280 × 720, a new account working the stone outcrop. A scripted pad (`navigator.getGamepads`
replaced in the page; the scene read it as it reads a real one). The left stick at (0.35, 0), holding.md's own
example: the Kindled walked (6 sim px, gait `walk`). The card was raised as in #617 (`holding:away <username> 2` and
the scene's next heartbeat). The stick then went to (0.9, 0).

| | with #625 | without #625 |
| --- | --- | --- |
| The card up under the 0.35 tilt | up, the Kindled stands (`with-09-`) | up, the Kindled stands (`without-09-`) |
| Pushed from 0.35 to 0.9 | **the card stays** (`with-10-`) | **the card closed** (`without-10-`: no card, the Kindled running on) |
| Stick to rest (0, 0) | the card stays | (a new card was raised with the stick at rest: up) |
| Then pushed to 0.9 | the card closed (`with-11-`) | the card closed |

## What was real and what was not

- **The clicks were the browser's real mouse, the keys its real keyboard, the tap a real touch** (CDP). **The pad
  was not a pad**: an object the page's `navigator.getGamepads()` returned, with the buttons and axes the script
  set. No physical controller was used, on either build.
- **The server that "does not answer" was the browser holding the request**, not a slow server. For the 14 ways the
  held request was then dropped (the client read no answer); in `B` and `C` it was let through and the server's own
  answer was read.
- **No mouse cursor is in the pictures**: a button under it is drawn in its lighter hover face (`START RUN` on
  `with-02-` and `with-03-`, `LOG OUT` on `with-06-`). The held buttons still show that face and their press; the
  ruling has nothing redrawn for the hold, so that is as built, and it is the one thing seen here that a player
  might read as "this button works".
- **The phone was an emulated one** (a touch viewport resized from 844 × 390 to 390 × 844 and back), not a device
  turned in a hand.
- `with-seen.json` and `without-seen.json` hold no account's name and nothing about the machine (`account` in them
  is the sign-in scene's name). The start screen's pictures do show one: the throwaway account's Kindled and
  username under LOG OUT, made for the run by `tools/lib/account.mjs`.
- No page error on either run.
