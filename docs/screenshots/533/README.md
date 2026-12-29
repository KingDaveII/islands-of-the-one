# #533 The HUD covers the world's hover tips

Made by `tools/screenshots-533.mjs` against the dev stack (`pnpm dev`), session 2026-12-22-0207: a new account, an Ash
Kindled, the island named, Kesh's first word, no plot named until the seal; whole-page shots at 1280 x 720. The script
checks every state through the scene's snapshot (`plotTip`, `writTip`, `sealing`) and fails on the first that is not
as described. Before the fix it failed at eight checks (run with `SOFT=1`): the tip showed with the mouse on the chip
(twice), under the chip that came back, on the Writ block, on the purse, during the seal scene, right after a tap on
the chip and once the tapped chip had gone.

| Shot | What it shows |
|---|---|
| `01-on-the-plot-tip` | Working the outcrop; the mouse on the south-east plot just above the chip: the unnamed plot's tip, drawn across the chip's corner (allowed: the pointer is on the world). |
| `02-on-the-chip-no-tip` | The mouse on the chip, the same plot under it: no tip. |
| `03-chip-gone-tip` | The mouse not moved; the action stopped from the keyboard (E, Enter on STOP, Esc), the chip gone: the tip shows where the chip was. |
| `04-chip-back-no-tip` | The action started again from the keyboard: the chip is back under the still mouse and the tip is gone. |
| `05-on-the-writ-block-its-own-tooltip` | The Kindled walked so that the Writ block lies over the north-west plot; the mouse on the block: no plot tip, and the block's own tooltip (the exact time) shows. |
| `06-below-the-writ-block-tip` | The mouse just below the block, on the plot: the plot's tip, the block's tooltip gone. |
| `07-seal-playing-no-tip` | The north-west plot's seal scene (slowed through the tuning), the mouse on that plot off every HUD element: no tip while it plays. |
| `08-tap-on-the-chip-no-tip` | Touch: a tap on the chip stopped the action and the chip went; no tip is left where the finger was. |

Between the shots the script also checks: the purse and the menu gear over the north-east plot (no tip on them, the
tip just below them); the tip back after the seal and Kesh's talk, the mouse not moved; a tap on the plot beside the
chip shows the tip, before and after the tap on the chip.
