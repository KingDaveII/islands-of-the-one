# Art job book-malkhut-places: pictures for the book, Malkhut's places and buildings

Issue #405, session 2026-12-14-1145, ART DIRECTION. Book pictures, not game assets: PixelLab, saved raw, nothing cleaned or remapped. Tools and sizes follow `art/jobs/book-art-costs.md`. Raw files, `manifest.json`, `contact.png`: `art/raw/book/malkhut-places/`.

Source for every shot: `docs/design-book/lore-and-setting.md` → 17.1 Malkhut, the Kingdom (the heading named per row). Budget given by the producer: 40 generations (the issue says 55). Not repeated: the lighting, Weighing, quay work, board queue, Eel Market, shell-chaff, courtyard, house hearth, Lamp Stair and whole-city pictures of `book-daily-life-malkhut.md` and `book-cities.md`.

All pixen shots: 384×216, `view="side"`, `detail="highly detailed"`, `no_background=false`, seed 405, 1 generation. The pro shot: 344×192, 28-colour palette, 10 generations. Tablets, boards and tiles are always "blank".

## Shot list (in order of value to a reader)

| # | Shot | Source (17.1) | Tool | Planned |
|---|---|---|---|---|
| 1 | breakwater-tide-bell | The Harbour Ring (breakwater, Tide Bell, Beacon's footing) | pro 344×192 | 10 |
| 2 | thread-lofts | The Thread Lofts | pixen | 1 |
| 3 | wet-house-inside | The Wet House | pixen | 1 |
| 4 | raft-pen | The Raft Pen | pixen | 1 |
| 5 | harbour-board-clerk | The Common Quay (the harbour board) | pixen | 1 |
| 6 | tithe-bowl-registry | Hearth Square (the Concord hearth, tithe-bowl, registry) | pixen | 1 |
| 7 | reading-boat | The Harbour Ring (Kallistos's reading-boat) | pixen | 1 |
| 8 | seal-quay | The Seal Quay | pixen | 1 |
| 9 | ekalamma-hearth-square | Hearth Square; The É-kalamma and the Wheel | pro or pixen | see Results |
| 10 | puzur-amurri-stall | The Weighing (Puzur-Amurri's stall) | pixen | 1 |

Prompts, job ids, seeds and verdicts: `art/raw/book/malkhut-places/manifest.json`. Results follow below once collected.

## Results

10 shots planned, 10 made, 10 pictures, 10 paid calls, **19 generations** (one `create_image_pro` at 10, nine `create_image_pixen` at 1). 21 of the 40 left unspent: the queue (8 slots shared) and time were the limit. Nothing cleaned or remapped. Board: `art/raw/book/malkhut-places/contact.png`; verdicts per picture in `manifest.json`. Two pictures are **do not place** because they carry script-like marks: `puzur-amurri-stall-pixen-384x216-a` (the sheet on the counter is covered with rows of small marks and reads as a written document) and `seal-quay-pixen-384x216-a` (columns of glyph-like strokes on the cylinder's bands, an L-shaped mark on the lamp). All others "ok"; none of those reads as an Old Letter.

Best: `wet-house-inside`, `reading-boat`, `breakwater-tide-bell` (pro), `thread-lofts`, `raft-pen`.
Fair: `ekalamma-hearth-square` (one ring not two, loose basins not a mosaic), `harbour-board-clerk` (a narrow tile wall), `tithe-bowl-registry` (fire does not lean).
Check at 4x before placing: dark woven bands on the shrouds (`thread-lofts`), bell and reflection (`breakwater-tide-bell`).

Not shot (no budget of time): Hearth Square mosaic from above, the Board of Works with a crier (done earlier), kilns, the Governor's audience hall, the stele at the harbour mouth, the Wheel's ornament.

What the text did not say enough to draw (for LORE): how big the harbour board is and how its tide-marks look; what the tithe-bowl stands on; what Concord weavers wear; what the Beacon's footing looks like beyond "knee-high ring"; what the registry table and the kilns look like; what Puzur-Amurri looks like.


## Retakes (#428, session 2026-12-14-1415)

Wording changed, not the seed. Raw files in `art/raw/book/malkhut-places/`, entries under `retakes_428` in its manifest; board `art/raw/book/retakes/contact.png`.

### Round 2 (#428)

| File | Tool, generations | Prompt (changed part) | Verdict | Placement |
|---|---|---|---|---|
| `kilns-pixen-384x216-a-retake.png` | create_image_pixen, 1 | low brick hall of domed kilns glowing orange, potters in leather aprons with paddles sliding racks of fresh grey clay slabs, rows of cooling slabs, bronze grille | Good: domed brick kilns with glowing mouths, potters with paddles, grey slabs cooling on racks, orange light. Slabs are blank. Potters have ordinary skin. | kilns (good) |
| `governor-hall-pixen-384x216-a-retake.png` | create_image_pixen, 1 | wide audience hall of dark glazed brick: a calm governor in fringed robe on a raised platform with a high chair, officials in two rows, bronze lamp stands, woven carpet, narrow high windows | Good: one seated governor, officials in fringed robes in two rows, lamp stands, patterned carpet, dark brick. The windows are plain; the hall is stern, not rich. No marks. | Governor's hall (good) |
| `hearth-mosaic-above-pixen-256-a-retake.png` | create_image_pixen, 1 | flat round mural seen from above, many small gold basins in tiers pouring into the next in a descending spiral, a gold thread through all, dark brick border | Fair: seen straight from above, gold basins with spouts in rings round a centre, dark brick border. It is radial like a flower and the basins have spouts, not a descending spiral; no gold thread seen. No marks. | do not place (radial basins with spouts, not a descending spiral) |
| `tav-stele-pixen-384x216-a-retake.png` | create_image_pixen, 1 | one tall narrow plain standing stone at a harbour mouth, face flat smooth and blank, thin gold line round its top; dark brick stepped city behind | Half right: one tall stone, a gold line at the top, a brick city behind. Fails: the face is cracked like a paving mosaic, there is a small carved mark at its foot that may read as a glyph, and the water is blue, not glowing haze. | do not place (a carved mark at the foot that may read as a glyph; blue water) |
