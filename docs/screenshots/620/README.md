# #620: an answer that came to the wrong moment

What `node tools/screenshots-620.mjs docs/screenshots/620` opened and saw, once, on the dev stack (the server on
PGlite): headless Chrome as a phone (Playwright `hasTouch`, 844 × 390 CSS at 2), one new account with its Kindled
made through the API.

| Pictures | What was done | What was seen |
| --- | --- | --- |
| `01-start-reopened-run-start-held` | Seed `111`, `startRun()` on the start screen with `POST /api/run/start` held on its way; the inventory started from the start screen and the start screen started again from it; seed `222` set on the new opening | The start screen, opened again, seed 222, idle; the first opening's start still unanswered |
| `02-start-after-the-late-answer` | The held start let go (answered `200`), then one second | Still the start screen, alone: no run started |
| `03-this-openings-run` | `startRun()` on this opening | Its run starts, with seed 222 |
| `04-inventory-refused-upright` | The inventory open; a slot asked for `twisted-log` (`assign(0, …)`) with `POST /api/inventory/slot` held; the viewport turned to 390 × 844; the request let go (refused) and 3.5 s waited upright, longer than a refusal's line lives | The portrait line, the inventory paused under it |
| `05-inventory-refusal-after-the-turn` | The viewport turned back, 0.9 s | "Only a consumable goes in a slot." beside the item slots; it then went when its own time was up |

Not a finger: START RUN, the inventory, its closing and the slot were started by the scenes' own methods from the
page, not tapped, and the seed was set on the scene, not typed. The turn is the viewport's size, not a device's
sensor. No real phone.

The same script on the code before each repair, once each (pictures not kept):

- with START RUN's answer not bound to its opening (`void begin.then(…)` in `StartScene.startRun`), it stopped at
  the second picture: `scenes up game, a run with seed 111 (the earlier press's)`. The run of the first press
  started in the reopened screen, over seed 222;
- with the inventory's slot answer handled at once instead of at the next frame, it stopped at the fifth:
  `{"refusal":null,"busy":false,"drawn":null}`. The line was over before the screen came back.
