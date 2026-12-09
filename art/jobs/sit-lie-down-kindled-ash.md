# Art job sit-lie-down-kindled-ash: the `sit` and `lie_down` rows of the sheathed Kindled (#168)

David (2026-12-07) wants the Kindled to sit and lie down (later: lying by the Writ to sleep). lead-dev put the rows in the contract (`docs/design/sprites.md` §4, sheathed table: `sit` 1 frame held, `lie_down` 3 frames at 6 fps once, last frame held; facings S and E; M2, optional).

Read first: `art/anchors/style-sheet.md`, `docs/design/sprites.md` §4, `art/jobs/remembrance-sheathed.md` (the same `create_character_state` route), `art/clean/_shared/sheathed.py`.

## Contract numbers: confirmed
3 frames, 6 fps, no loop, hold last, S and E, grounded on frame 0 (`{ "ref": 0 }`): right as written. 0 = leaning back from the sit, 1 = halfway, 2 = lying, head towards the post (S: head north, feet to the viewer; E: head west, feet east). No change for lead-dev. The sit in S sits with the seat on the ground and the legs out in front; E is the sit seen from the side, back upright, legs out to the east.

## Calls (all `create_character_state`, seed 1234, 10 generations each, 60 in all)
Source: Ash SS-01 `507ec529-642d-4b0e-999b-731be937ba15` (hooded cloak, hands empty). The first state is the source of the others.
1. Sit: "Sitting on the ground, legs stretched out forward and slightly apart, back upright and straight, both hands resting empty on the ground at the sides: no blade, no weapon, nothing held. The same hooded cloak, the same small clay figure, face and three amber freckles." Taken as drawn.
2. Lie (from Sit): "Lying flat on its back on the ground ... head towards the north (top of the picture) and the feet towards the south (the viewer), the hood resting back, eyes closed, both arms resting empty at the sides ..." Used: frame 2.
3. Prop and Lean (from Sit): the 45 and 20 degree wordings. Both came back as almost the sit again (about 10 degrees apart): not used, 20 generations.
4. Prop2 (from Lie): torso raised about 50 degrees, propped on both elbows. Came back about 15 degrees off the ground: used as frame 1.
5. Lean2 (from Sit): upper body tilted about 35 degrees back, arms bracing behind, head tipped back. Used as frame 0.
Full wording of every call is in the tool-call record of the session; the pose words above are the load-bearing ones. Total 6 calls, 60 generations, 2000 -> 1940.

## Cleaning (no generations): `art/clean/kindled-ash-sheathed/_scripts/sit_lie.py`
Raw 64×64 → every pixel to the nearest colour the Ash sheathed sheet already uses → the skin rule (a skin-colour region with no light pixel: 3 px or fewer becomes hollow-deep, a larger one gets one unwritten-sail pixel) → placed on the 96×80 cell (canvas at (16, 10)), lowest row on the soles row, body's centre of mass on x 48. E is the west drawing, flipX in the recipe. Recipe: `sit` and `lie_down` in `art/sheets/kindled-ash-sheathed.json`.

## Verdict
E reads well in all four frames. S: the sit is good; the three lying frames are the generator's view from the feet end, foreshortened, so the figure reads as reclined with the cloak spread rather than clearly flat; frame 0 to frame 1 changes little (the face tips up, the cloak opens). Shipped as the best of the tries; a redraw by hand of S frames 1 and 2 would improve it (not done).

## Remains
Clay, Tide and Wing have no `sit` / `lie_down` (their states can be made the same way from `172b04ab…`, `b457d7dd…`, `b3ee7bf8…`, 60 generations each, or the Ash drawings recoloured per outfit); the sheet test allows a finished sheet to leave them out.
