# #559 Controls screen: the TURN PIECE row

Made by `tools/screenshots-559.mjs` against the dev stack (`pnpm dev`), session 2026-12-26-0207: a new account and
Kindled, the start screen, then the controls screen with the keys (C), a pad of each family and touch. Whole-page
shots at 960 x 540 (2 device px per UI px), `02-` at 480 x 270. The keys are Playwright's and touch its `hasTouch`
taps; a headless browser has no pad, so the script puts a fake standard-mapping one on `navigator.getGamepads` (the
one place the client reads a pad from) with a DualSense's id, then an Xbox pad's. The script reads every state off the
scene's own objects (texts, glyph frames, their places in UI px) and fails on the first that is not as described:
135 checks, all passing on that tree. The rules are GAME DESIGN's (`docs/design-book/game-design.md`, Controls →
"Turning a piece on the controls screen") and ART's (`docs/design/readability.md` §6).

In every shot: TURN PIECE at (250, 118) with "build mode" under it, third in the right group, under INTERACT; the R
key at (338, 116); the two pad glyphs at x 374 and 402; the word TURN at (432, 124); the TOUCH headers at x 202 and
432; no TUNING row; MENU, the last row, ends at y 244, 2 px above the divider (246), the footer at 254.

| Shot | What it shows |
|---|---|
| `01-keys-triggers-turn-piece-under-interact` | The keys, the Triggers preset: the KEYS header lit, the row with R, L1 R1 and TURN. |
| `02-keys-triggers-480x270` | The same at 480 x 270, one device px per UI px. |
| `03-keys-faces-same-pad-cell` | Right: the Faces preset. The other rows' pad cells change; TURN PIECE's is L1 R1 still. |
| `04-keys-left-stick-aim-same-pad-cell` | Right again: Left-stick aim, the same cell. A third Right wraps to Triggers (checked, no shot). |
| `05-dualsense-faces-l1-r1` | A DualSense, the D-pad's Right (which also makes the pad the device: the PAD header lit, the footer in pad glyphs): Faces, L1 R1. |
| `06-dualsense-left-stick-aim-l1-r1` | Left-stick aim, L1 R1. |
| `07-dualsense-triggers-l1-r1` | Triggers, L1 R1. |
| `08-xbox-faces-lb-rb` | The pad's id is now an Xbox pad's: Faces, LB RB in the Xbox family, in the same place. |
| `09-xbox-left-stick-aim-lb-rb` | Left-stick aim, LB RB. |
| `10-xbox-triggers-lb-rb` | Triggers, LB RB. |
| `11-touch-turn-under-touch` | Touch: a tap lit the TOUCH header and showed BACK; BACK left for the start screen and a tap on its CONTROLS button came back (so the screen is reached with a finger). The row as before, the footer "tap < > to switch". |

Two things the shots show that are not this task's (the script prints them as notes and does not fail on them):

- **HAUL's keys run under its pad cell**, on every preset and device: its two keys (the middle button, then 1) end
  at x 160 and the pad cell starts at x 144, so the 1 key and the first pad glyph are drawn over each other.
- **INVENTORY on an Xbox pad** (`08-` to `10-`): the sheet has no Xbox cell for the Touchpad, so the binding is drawn
  as the word TOUCHPAD at 2x, from x 374 to 468, over the touch word PACK at x 432.
