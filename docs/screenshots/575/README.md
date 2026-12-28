# #575 Pad: the inventory opens on the Touchpad or View / Create (button 8); each family draws its own

Made by `tools/screenshots-575.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-27-0207: a new
account and Kindled with the island named, the start screen, the controls screen (C), then the start screen, the
inventory and the holding with a pad. Shots are whole-page at 960 x 540 (2 device px per UI px). A headless browser
has no pad, so the script puts a fake standard-mapping one on `navigator.getGamepads` (the one place the client reads
a pad from): a DualSense's id with 18 buttons, an Xbox pad's id with 17 (it has no button 17, the Touchpad). The
script reads every state off the scenes' own objects (glyph frames and words in each hint row, which scenes are up)
and fails on the first that is not as described: 41 checks, all passing on that tree. The rule is GAME DESIGN's on
#573 (`docs/design-book/game-design.md` → Controls, "The inventory's button on a pad"; `docs/design/controls.md` §2).

Not shown here, because a fake pad cannot show it: that a real DualSense's Create button reports as button 8. The
script presses button 8 on the fake DualSense and the inventory opens and closes; what a real pad reports is the
browser's standard mapping, not checked on hardware.

| Shot | What it shows |
|---|---|
| `01-controls-dualsense-touchpad` | The controls screen, a DualSense, Triggers: INVENTORY's pad cell is the Touchpad glyph alone (checked on all three presets: one 24 px glyph at x 382; Create is bound too and is not drawn). |
| `02-controls-xbox-view` | The same with an Xbox pad: INVENTORY's pad cell is the View glyph (`xb_view`, two overlapping windows), one 24 px glyph at x 382, on all three presets. No text on the screen says TOUCHPAD (in `572/08-` to `10-` the cell was that word). |
| `03-start-xbox-hint-x-and-view` | The start screen with the Xbox pad: the second hint line draws X and View before "inventory". |
| `04-start-xbox-view-opened-the-inventory` | View (button 8) pressed on the start screen: the inventory is up. Its footer draws B and View before "back". |
| `05-start-xbox-view-closed-it` | View pressed again: back on the start screen, and that press did not open the inventory again. |
| `06-holding-xbox-before` | Cross (A) entered the holding; nothing is open. |
| `07-holding-xbox-view-opened-the-inventory` | View pressed on the holding: the inventory is up over the paused holding, the footer as in `04-`. |
| `08-holding-xbox-view-closed-it` | View pressed again: the holding, running, nothing open; the press did not reopen it. |
| `09-holding-dualsense-footer-touchpad` | The pad is now a DualSense: the Touchpad (button 17) opened the inventory, and the footer draws Circle and the Touchpad before "back". Then button 8 closed it, opened it again, and the Touchpad closed it (checked, no shot). |

The rule itself (which of the two a family draws, both buttons pressing, neither read for anything else) is held by
`apps/client/src/game/gamepad.test.ts`, `apps/client/src/render/glyphCells.test.ts`,
`apps/client/src/render/controlsScreen.test.ts` and `packages/shared/test/controls.test.ts`.
