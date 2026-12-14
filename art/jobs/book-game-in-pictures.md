# Art job book-game-in-pictures: how the game plays, in pictures

Issue #419, session 2026-12-14-1415, ART DIRECTION. Book pictures, not game assets: raw PixelLab results in `art/raw/book/game-in-pictures/` (`contact.png` board, `manifest.json` every call), nothing cleaned. Tools and wording follow `art/jobs/book-art-costs.md`. Budget for this task: 40 generations (the issue's 55 cut by the session). Sources: `game-design.md` → Core loop, Hollow map (sailing), Combat, Weapons (Hookblade, Sling, Keelmaul), Party play, Visits, The city's counters and boards. Look follows `media/art-03` (clay Kindled) and the Husk concept pictures; telegraph per `readability.md` (pink dithered ring, dark edge).

Parameters: pixen 384x216, `no_background=false`, `view="low top-down"` (board `side`), `detail="highly detailed"`; pro 344x192 with the 28-colour palette. Figures per `book-art-costs.md`: "statue made of grey unfired clay", "two full figures seen from a distance".

## Shot table (by help to a reader)

| # | Shot | Source | Prompt gist | Tool, size | Charged | Files |
|---|---|---|---|---|---|---|
| 1 | loop | Core loop | three panels: holding with plot, hut, rack; ship on the Hollow mist; cave mouth with a figure entering | pro 344x192 | 10 | `loop-holding-voyage-cave-pro-344x192-a` |
| 2 | sailing-map | Hollow map | top-down chart: five rings darker to the rim, stepped city centre, islands, ship with dotted course | pro 344x192 | 10 | `sailing-map-pro-344x192-a` |
| 3 | hookblade-fight | Hookblade | clay figure, hooked blade, chain to a Nutshell, ribcage cave | pixen | 2 | `hookblade-fight-...-a`, `-b` |
| 4 | sling-fight | Sling | whirling sling, pellet, Peeling hit | pixen | 1 | `sling-fight-...-a` |
| 5 | keelmaul-fight | Keelmaul | maul slam, floor ring, Nutshell knocked back | pixen | 1 | `keelmaul-fight-...-a` |
| 6 | telegraph-dodge | Telegraph; readability | pink dithered ground ring with dark edge under a Nutshell, figure rolling out with a light trail | pixen | 4 | `telegraph-dodge-...-a` to `-d` |
| 7 | party-room | Party play | four clay figures with blade, sling, maul in a cave room | pixen | 2 | `party-room-...-a`, `-b` |
| 8 | visit-holding | Visits | stall, plot, jetty; one figure sells, one waters | pixen | 1 | `visit-holding-...-a` |
| 9 | city-board | City's boards | board of five columns of blank tablets, readers from behind | pixen side | 1 | `city-board-...-a` |

Total 14 pictures, 14 paid calls, 32 generations (2 pro = 20, 12 pixen = 12), as in the manifest.

## Results

- **Keep (7):** loop, sailing-map, sling-fight-a, keelmaul-fight-a (figure's ochre skin reads as dry clay), hookblade-fight-b, party-room-b, city-board-a.
- **Check before use (1):** telegraph-dodge-d (best pink dithered ring with a dark edge; the figure sits instead of rolling, a missing detail).
- **Do not place (6), each contradicts the text:** hookblade-fight-a (Nutshell drawn with an arm), telegraph-dodge-a (limbed clay golem, orange-faced onlookers, lightning), telegraph-dodge-b (Nutshell with arms and legs, red ring), telegraph-dodge-c (crimson ring, not pink; kneeling figure), party-room-a (olive-tan figures, not clay), visit-holding-a (dark-hooded figures that do not read as clay).
- No lettering or script in any picture; the board's tablets carry only plain short strokes.
- Weapons: pixen draws the weapon the text gives; the keelmaul head came out as an axe-like iron head.

**What the text did not say enough to draw:** a dodge as a still (roll, i-frames: no picture shows the roll); a Nutshell without limbs (pixen adds arms and legs to "shell", only "boulder" worked); how a party looks in a room beyond the count; what a holding's ground looks like; the Hookblade's chain length. Not drawn: a Hollow party at sea.
