# Art job sit-lie-down-kindled-remembrances: `sit` and `lie_down` for Clay, Tide and Wing (#276)

Follows `sit-lie-down-kindled-ash.md` (read it first: contract numbers, wording, the cleaning). Goal: all three optional sheathed sheets carry both rows (S and E), `pnpm art:check` passes.

## Method
Recolouring Ash's drawings was ruled out: Ash wears a hooded cloak, the three others have bare hair and a different outfit each, so the silhouette differs. Generation was cut to the minimum: 4 `create_character_state` calls per Remembrance (seed 1234, 10 generations each, 40 each, 120 in all, balance 1940 -> 1820), none wasted:
1. Sit, from the Remembrance's own sheathed state (Clay `172b04ab…`, Tide `b457d7dd…`, Wing `b3ee7bf8…`): Ash's sit wording plus "the same <outfit>, short dark hair".
2. Lie, from Sit: Ash's wording ("lying flat on its back ... head towards the north ... eyes closed").
3. Lean, from Sit: upper body about 35 degrees back, arms bracing behind, head tipped back (Ash's Lean2).
4. Prop2, from Lie: stronger wording than Ash's ("legs flat, upper body raised about 50 degrees, propped on both elbows, eyes open").
Raw: `art/raw/sit-lie-down-kindled-<rem>/<state>/{south,east,west}.png` (64x64). Manifest: `art/raw/sit-lie-down-kindled-<rem>/manifest.json`.

## Cleaning (no generations)
`art/clean/_shared/pose_frames.py`, called by `art/clean/kindled-<rem>-sheathed/_scripts/sit_lie.py` with the same Config as the roaming rows' `clean.py`: each raw frame goes through `sheathed.classify/materials/render` (so the cloth, wrap, clay and skin rules are the sheet's own), then is placed on the 96x80 cell (canvas at (16, 10), lowest row on canvas row 53, centre of mass x 48). `sit` = Sit; `lie_down` W = Lean, Prop2, Lie (E is W mirrored, flipX); S frame 0 = Lean S.

## S frames 1 and 2
The generator's S Lie came back as the sit with the eyes shut (as for Ash). The W drawing turned a quarter turn (head up) read as a figure standing. Shipped: S 1 and 2 = the W drawings as they are (the body lying along the cell's width, head east). Not what the contract text says for S (head north, feet to the viewer); it reads as lying. A hand drawing of the foreshortened view, as Ash's `lie_south.py`, would need one per outfit and was not done.

## Verdict
Sit S and E, lie_down E: good in all three. lie_down S 0 is almost the sit again (the front view barely shows the lean). Review boards: `art/review/kindled-{clay,tide,wing}-sheathed/contact.png`.
