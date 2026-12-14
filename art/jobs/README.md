# Art jobs

ART DIRECTION's art jobs as they were run. Each one is a prompt David pastes into a Claude Code session, which generates with the PixelLab MCP, pushes `art/<job-name>` and opens a draft PR "Asset: <job-name>". The raw outputs sit in `art/raw/<job-name>/`; the results, the boards and the verdicts are in the Game Design Book's Art tab.

| Job | What | PR |
|---|---|---|
| [g13b-job0](g13b-job0.md) | PixelLab plumbing and costs | #23 |
| [g13b-job1](g13b-job1.md) | 15 assets twice: (b) text only vs (c) anchors + palette | #25 |
| [g13b-job2](g13b-job2.md) | Size control; the player's walk, attack, outfit transfer, portrait | #26 |
| [g13b-job3](g13b-job3.md) | Option B at true size: Kesh, Tally, the clerk | #27 |
| [g13b-job4](g13b-job4.md) | The player at 45 px; Tally re-run | #29 |
| [ss01-kindled-ash](ss01-kindled-ash.md) | SS-01: the player's M1 sheet at B, every M1 animation, as a draft recipe | #37 |
| [kindled-ash-finish](kindled-ash-finish.md) | SS-01 part 2: the finished kindled-ash sheet (remaps, gaps, skin), no generations | #39 |
| [run-kindled-ash](run-kindled-ash.md) | The player's run (8 frames, 8 facings) into the finished kindled-ash recipe, and the measured stride of walk and run | #46 |
| [husks-m1](husks-m1.md) | The Peeling and the Nutshell at B: bases, east-only animations, draft recipes | #55 |
| [tiles-cave](tiles-cave.md) | Raw material for the cave tiles (floor texture, wall, north door) and the chest; ART composes the pieces after G1.5e | #56 |
| [run-back-kindled-ash](run-back-kindled-ash.md) | The player's backpedal (`run_back`, 4 frames, 8 facings) into the kindled-ash recipe, and its stride | #74 |
| [holding](holding.md) | Raw material for the starting holding: the ground texture and five props (Writ post, twisted tree, stone outcrop, holding store, Kesh's rock); ART composes the shore and cleans the props | #82 |
| [kesh](kesh.md) | Raw material for Old Kesh fishing on his rock: a seated Fishing state and the `fish`, `talk` and `toss` animations (south-east); ART composes `npc-kesh` after Task 4b's contract | #90 |
| [field-pieces](field-pieces.md) | Raw material for the field's upgrade pieces: Seed jars (two facings), Threshing floor, Clay channel; ART draws the channel's turned facing and the chaff spiral and writes the recipes after Task 6's contract | #103 |
| [weapon-rack](weapon-rack.md) | Raw material for the holding's weapon rack (Task 8): one empty rack of lashed twisted logs; ART places it and adds its peg points | #112 |
| [remembrance-sheathed](remembrance-sheathed.md) | Raw material for one Remembrance's sheathed Kindled (clay, tide, wing; run once each): its outfit state on SS-01's character, hands empty, idle, walk and run in 8 facings; ART makes the transitions and the recipe. Run three times: Clay #116, Tide #118, Wing #120 (the raw states, idle, walk, run); the sheets are built as kindled-clay-sheathed #117, kindled-tide-sheathed #119, kindled-wing-sheathed #121; the prompt itself is #114 | #114, #116, #118, #120 |
| [sit-lie-down-kindled-ash](sit-lie-down-kindled-ash.md) | The `sit` and `lie_down` rows of kindled-ash-sheathed (S and E): six `create_character_state` pose states of SS-01's Ash, cleaned by `sit_lie.py`; Clay, Tide and Wing still without | #168 |
| [sit-lie-down-kindled-remembrances](sit-lie-down-kindled-remembrances.md) | The `sit` and `lie_down` rows of kindled-{clay,tide,wing}-sheathed: 12 `create_character_state` pose states (120 generations), cleaned through the sheathed material pass by `_shared/pose_frames.py` | #276 |
| [plot-looks](plot-looks.md) | The unnamed plot (corner cairns, dashes, pebbles) and Kesh's clay tile, hand-drawn in code, no generations; the panel stays code-drawn | #156 |
| [hung-weapons](hung-weapons.md) | The three rack weapons as hung from the pegs (16 x 24 cells with a `hang` point), hand-drawn in code, no generations | #158 |
| [station-icons](station-icons.md) | The chip's 16 px station icons (field, trees, outcrop, forge), hand-drawn in code, no generations | #243 |
| [book-art-costs](book-art-costs.md) | The cost pilot for the book art (#388): what each PixelLab picture tool costs, 15 trial pictures of Old Kesh, Malkhut's harbour, a Scratcher and a Writ tablet in `art/raw/book/pilot/` (30 generations), and what to call for each kind of shot | session 2026-12-14-0645 |
| [book-peoples](book-peoples.md) | Book pictures of the peoples and factions (#390): a figure and a group scene for the Scattered, the Kindled, the Concord, the Scriptorium, the Unwritten and the Choir Remnant, and a line-up of all six; raw in `art/raw/book/peoples/` (47 generations) | session 2026-12-14-0645 |
| [book-daily-life-malkhut](book-daily-life-malkhut.md) | Book art (#391): daily life in Malkhut, ten scenes (the lighting, the Weighing's balance, work on the quay, the queue at the Board of Works, the Eel Market, children and shell-chaff, a courtyard meal, a house hearth, a quarrel at the counter, the ebb on the Lamp Stair); 19 raw pictures in `art/raw/book/daily-life-malkhut/` (46 generations), nothing cleaned | session 2026-12-14-0645 |
| [book-core-cast](book-core-cast.md) | Book art (#389): the core cast, a portrait and a full figure in their usual place each (Old Kesh, Tally, the Waymark Herald, Sukkal Iltani, Archivist Tabita, Lector Kallistos, Puzur-Amurri, the minor voices of Malkhut); 33 raw pictures in `art/raw/book/core-cast/` (48 generations), nothing cleaned | session 2026-12-14-0645 |
| [book-daily-life-holding-and-sea](book-daily-life-holding-and-sea.md) | Book art (#392): daily life on a holding and at sea, nine scenes (a holding as the light swells, coming home to a faded holding, mending a Veil, work on a patch-skiff, tending a field, the twisted trees, a neighbour's visit, haze-diving, a watch at the ebb); raw in `art/raw/book/daily-life-holding-and-sea/`, nothing cleaned | session 2026-12-14-0645 |
| [book-hollow-and-rings](book-hollow-and-rings.md) | Book art (#394): the Hollow and the rings of the map, thirteen landscapes (the Hollow calm and in storm, a haze-bank from outside and inside, the starting waters, a waymark with its Herald, the five rings, a Shard from a ship, the road to Yesod); raw in `art/raw/book/hollow-and-rings/`, nothing cleaned | session 2026-12-14-0645 |
| [glowing-shell](glowing-shell.md) | The Glowing Shell as the first Pickup (#359): the 16 px item icon (waits in `icons.py` for its item), the pickup `prop-glowing-shell` (6-frame slow turn) and the bare cell `prop-glowing-shell-bare`, hand-drawn in code, no generations | session 2026-12-14-0645 |
| [book-cities](book-cities.md) | Book art (#393): the ten Cities, one wide landscape each with its Pillar where the text places one, and a second view of Malkhut (the Lamp Stair) and Yesod (the Sunk Quay); 22 raw pictures in `art/raw/book/cities/` (49 generations), nothing cleaned | session 2026-12-14-0645 |
| [book-husks](book-husks.md) | Book art (#395): the Husks, each alone and in the place it is met beside a Kindled (Peeling, Nutshell, Storm-Husk, Cloud-Husk, Fire-Husk, Glowing Shell; the Rind-Eel and the Mourning Husk from the Lore only, no spec yet), a line-up for size and a shell-reef; raw in `art/raw/book/husks/`, nothing cleaned | session 2026-12-14-0645 |
| [book-choirs](book-choirs.md) | Book art (#397): the four Choirs, each alone and at its post with a Kindled for scale, a line-up and an Ophan formation; 17 raw pictures in `art/raw/book/choirs/` (35 generations), nothing cleaned | session 2026-12-14-1145 |

The current rules (heights, canvas sizes, colours) are in `art/anchors/style-sheet.md`, not in these prompts. New jobs start from the shared header in these prompts and the style sheet.
