# #618: an answer that comes while the phone is held upright

What `node tools/screenshots-618.mjs` opened and saw, once, on the dev stack: headless Chrome as a phone
(Playwright `hasTouch`, 844 × 390 CSS at 2). In each play the request was held on its way, the viewport was
turned to 390 × 844 (the portrait line, the scene paused), the request was let go and answered under the line,
and the viewport was turned back.

| Pictures | What was done | What was seen |
| --- | --- | --- |
| `01-creation-upright`, `01-creation-turned` | The creation's steps walked with Enter, the Name typed, Enter for CONFIRM; `POST /api/kindled` answered upright | Upright: the portrait line, the scene still on the Name step. Turned: the closing line, then the start screen |
| `02-inventory-upright`, `02-inventory-turned` | The inventory started from the start screen; `GET /api/inventory` answered upright | Upright: the portrait line, the pack read. Turned: the inventory with its cells |
| `03-run-upright`, `03-run-turned` | `startRun()` on the start screen; `POST /api/run/start` answered upright | Upright: the portrait line, the run up and paused, the start screen gone. Turned: the run's first room |
| `04-logout-upright`, `04-logout-turned` | `logOut()` on the start screen; `POST /api/logout` answered upright | Upright: the portrait line. Turned: the account screen |
| `05-sleep-upright`, `05-sleep-turned` | The sleep screen started from the start screen; its `POST /api/logout` answered upright | Upright: the portrait line. Turned: the account screen |

Not a finger: START RUN, LOG OUT, the inventory and the sleep screen were started by the scene's own method from
the page, not tapped, so the page never took touch for its device (the run's HUD in `03-run-turned` shows keyboard
and mouse glyphs and no touch controls). The turn is the viewport's size, not a device's sensor. No real phone.

With `answerLands` put back to `scene.isActive()` alone, the same script stopped at its first play: after the
turn the creation screen was still on the Name step (`never: the closing line after the turn ("name")`). The
other four plays were not run that way.
