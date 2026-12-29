# #572 Controls screen: the columns, a binding with no glyph at 1x; the plot's tip on the view as drawn

Made by `tools/screenshots-572.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-27-0207: a new
account and Kindled, the start screen, then the controls screen with the keys (C), a pad of each family and touch;
then the island named and the holding in a 1366 x 650 window. The controls shots are whole-page at 960 x 540
(2 device px per UI px), `02-` at 480 x 270. The keys and the mouse are Playwright's and touch its `hasTouch` taps; a
headless browser has no pad, so the script puts a fake standard-mapping one on `navigator.getGamepads` (the one place
the client reads a pad from) with a DualSense's id, then an Xbox pad's. The script reads every state off the scenes'
own objects (texts, glyph frames, their places and sizes in UI px; the holding's snapshot) and fails on the first
that is not as described: 142 checks, all passing on that tree. The rules are ART's on #567
(`docs/design/readability.md` §6 "The columns", §3 "The tip takes the world view as drawn").

In every controls shot (checked on each): the groups at x 8 and 246; the ACTION, KEYS, PAD and TOUCH headers at
x 8, 86, 144, 202 and 246, 324, 382, 440; every name and note, key cell and pad cell ends at least 6 px before the
next column, the left group's touch entries 6 px before the right group and the right group's 8 px inside the
screen; HAUL's two keys end at x 138 and its pad cell starts at 144; every glyph in a key or pad cell is 24 px (2x)
and every word there is Silkscreen 8 (1x) at the row's y + 8 in the UI ink; the divider runs from x 8 to 472.

| Shot | What it shows |
|---|---|
| `01-keys-triggers-columns` | The keys, the Triggers preset: the KEYS header lit. HAUL's middle button and 1 key stand clear of L2. |
| `02-keys-triggers-480x270` | The same at 480 x 270, one device px per UI px. |
| `03-keys-faces` | Right: the Faces preset, with its two-glyph pad cells (heavy, the dodge, the Haul) clear of the keys and of the Touch column. |
| `04-keys-left-stick-aim` | Right again: Left-stick aim. |
| `05-dualsense-faces` | A DualSense (the D-pad's Right makes the pad the device: the PAD header lit, the footer in pad glyphs): Faces. INVENTORY's pad cell is the Touchpad glyph. |
| `06-dualsense-left-stick-aim` | Left-stick aim. |
| `07-dualsense-triggers` | Triggers. |
| `08-xbox-faces` | The pad's id is now an Xbox pad's: Faces. INVENTORY's pad binding has no Xbox cell, so it is the word TOUCHPAD at 1x, x 382 to 429 on the row's y + 8, the same line as PACK, which starts at 440 (in `559/08-` it was 2x, 94 wide, over PACK). TURN PIECE's cell is LB RB. |
| `09-xbox-left-stick-aim` | Left-stick aim, the same. |
| `10-xbox-triggers` | Triggers, the same. |
| `11-touch` | Touch: a tap lit the TOUCH header and showed BACK; BACK left for the start screen and a tap on its CONTROLS button came back. The footer "tap < > to switch". |
| `12-tip-mouse-on-the-views-first-row` | The holding at 1366 x 650: the UI is at 2 device px per UI px and the world view starts at device px 203, 55, so its top edge is at 27.5 UI px and the HUD's rounded frame starts at 28. The mouse (not drawn in a shot) is on the view's first row of device px, over the north-east plot: the plot's tip is up, its box reaching into the margin. One device px higher, in the margin: no tip (checked, no shot). With the rounded frame, as before this task, the same point showed none (checked by running the script on that code). |

A finger's tip spot goes through the same call as the mouse; the strip for both is held by
`apps/client/src/game/holdingView.test.ts`. The word TOUCHPAD on an Xbox pad is what the bindings are today: which
button an Xbox pad's inventory is, is GAME DESIGN's (#573), and the rule shown here is for any binding with no cell.

`docs/screenshots/559/` is the screen as #559 built it (groups at 20 and 250) and is not remade.
