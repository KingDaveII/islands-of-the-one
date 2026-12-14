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
| 2026-12-10-1545 | create_character_state | 10 | kindled-clay-sheathed: Clay sit, from the sheathed state (sit) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-tide-sheathed: Tide sit, from the sheathed state (sit) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-wing-sheathed: Wing sit, from the sheathed state (sit) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-clay-sheathed: Clay lie, from sit (lie_down frame 2) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-tide-sheathed: Tide lie, from sit (lie_down frame 2) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-wing-sheathed: Wing lie, from sit (lie_down frame 2) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-clay-sheathed: Clay lean, from sit (lie_down frame 0) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-tide-sheathed: Tide lean, from sit (lie_down frame 0) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-wing-sheathed: Wing lean, from sit (lie_down frame 0) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-clay-sheathed: Clay prop2, from lie (lie_down frame 1) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-tide-sheathed: Tide prop2, from lie (lie_down frame 1) (#276) | #297 |
| 2026-12-10-1545 | create_character_state | 10 | kindled-wing-sheathed: Wing prop2, from lie (lie_down frame 1) (#276) | #297 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: Malkhut's harbour, 640×360 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixflux | 1 | book pilot: Malkhut's harbour, 400×224 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: Old Kesh portrait, 128×128 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixflux | 1 | book pilot: Old Kesh portrait, 128×128 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: Scratcher, 64×64 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixflux | 1 | book pilot: Scratcher, 64×64 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: Writ tablet, 64×64 (#388) | #421 |
| 2026-12-14-0645 | create_map_object | 1 | book pilot: Writ tablet, 64×64 (#388) | #421 |
| 2026-12-14-0645 | create_image_pro_flash | 6 | book pilot: Old Kesh portrait, 128×128, 28-colour palette (#388) | #421 |
| 2026-12-14-0645 | create_image_pro | 10 | book pilot: Malkhut's harbour, 344×192, 28-colour palette (#388) | #421 |
| 2026-12-14-0645 | create_character | 2 | book pilot: Scratcher, 8 rotations, mode v3 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: scene at the harbour board, 384×216 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: story panel, Kesh fishing, 256×256 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixflux | 1 | book pilot: story panel, Kesh fishing, 256×256 (#388) | #421 |
| 2026-12-14-0645 | create_image_pixen | 1 | book pilot: Malkhut's harbour reworded, 640×360 (#388) | #421 |
