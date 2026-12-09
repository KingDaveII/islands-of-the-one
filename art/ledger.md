# PixelLab ledger

Every paid PixelLab call made by a producer's session, one row each, appended by the nightly producer
from `.claude/state/pixellab-session.json` (written by the budget hook, `.claude/hooks/pixellab-budget.sh`).
Generations are the balance before the call minus the balance before the next one.

| Night | Tool | Generations | Asset | PR |
| --- | --- | --- | --- | --- |
| 2026-12-09-0500 | create_character_state | 10 | kindled-ash-sheathed: Ash sit (sit, used) (#168) | #242 |
| 2026-12-09-0500 | create_character_state | 10 | kindled-ash-sheathed: Ash lie, from sit (lie_down frame 2) (#168) | #242 |
| 2026-12-09-0500 | create_character_state | 10 | kindled-ash-sheathed: Ash prop, from sit (not used) (#168) | #242 |
| 2026-12-09-0500 | create_character_state | 10 | kindled-ash-sheathed: Ash lean, from sit (not used) (#168) | #242 |
| 2026-12-09-0500 | create_character_state | 10 | kindled-ash-sheathed: Ash prop2, from lie (lie_down frame 1) (#168) | #242 |
| 2026-12-09-0500 | create_character_state | 10 | kindled-ash-sheathed: Ash lean2, from sit (lie_down frame 0) (#168) | #242 |
