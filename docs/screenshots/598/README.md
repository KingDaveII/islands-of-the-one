# #598 The touch layer's squares show the world

Made by `tools/screenshots-598.mjs` against the dev stack (`pnpm dev`, on Postgres so `inv:grant` reaches it),
session 2026-12-28-0207. `docs/design/readability.md` §3 (ART on #596): the gear and the item slots have a face that
shows the world through every other pixel, but an unpressed square filled its drop shadow in `dream-night` under the
whole button, so the open pixels were `dream-night`. The shadow is now only the pixels that show outside the button
(`squareShadow`, `apps/client/src/game/touchLayout.ts`): the row under it and the two bottom corner pixels.

One throwaway account with three Rations in the pack and the first slot given them, so one item slot has an icon and
a count and the other is empty. A run of seed 591 held on tick 60, and the holding.

The `after-…` shots are the change. The `before-…` shots were taken with `STAGE=before` and the same script, account,
seed and tick, with the two old fills put back in `touchControls.ts` for the run (not a commit).

Each `-<control>-4x` is a crop round that button, each shot px drawn 4 x 4.

| Shot | What it shows |
|---|---|
| `01-touch-run` (+ `-gear-4x`, `-item1-4x`, `-item2-4x`) | An emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3; 2532 x 1170). Item slot 1 (the Ration, count 3) stands over the pale floor, with a Husk's spawn mark at its left edge; item slot 2 and the gear stand over the Hollow margin. **Before:** all three faces are a dark `hollow-deep` / `dream-night` checker, the same over floor and margin; nothing behind shows. **After:** slot 1 is a `hollow-deep` checker with the floor in every other pixel, much lighter and busier; the few pixels of the Husk's mark that lie under its edge show, broken up by the checker. Slot 2 and the gear now read as a flat `hollow-deep` face, because what is behind them (the margin) is `hollow-deep` too. |
| `02-pointer-run` (+ `-gear-4x`) | 1280 x 720 with a mouse, the same run: the 20 px pointer gear left of the room counter, over pale floor. After, the floor shows through the corners of the face; the middle is the glyph, as before. |
| `03-pointer-holding` (+ `-gear-4x`) | The same window on the holding: the pointer gear left of the purse, over the island's soil. The same change. |

## What the script read off the shots

Each frame is shot as played, with the layer's own drawing hidden (the glyph or icon still up), with that picture
filled in one colour (where the picture is), with the picture hidden too (what is behind), and as played again (the
frame is at rest: no pixel on a button differed). The face is the button 2 px in, less the pixels under a count's box;
its open half is `(x + y)` odd on the UI grid.

| Button | Open face pixels, no picture over them | Behind them | Before | After |
|---|---|---|---|---|
| touch, item 1 | 627 | `hollow-lavender` 584, `hollow-dusk` 37, `hollow-deep` 3, `hollow-light` 2, `husk-shell` 1 | `dream-night` 627 | the same as behind, 627 of 627 |
| touch, item 2 | 722 | `hollow-deep` 714, `hollow-below` 8 | `dream-night` 722 | the same as behind |
| touch, gear | 634 | `hollow-deep` 634 | `dream-night` 634 | the same as behind |
| pointer gear, run | 40 | `hollow-lavender` 38, `hollow-dusk` 2 | `dream-night` 40 | the same as behind |
| pointer gear, holding | 40 | `sleeper-soil` 40 | `dream-night` 40 | the same as behind |

Before and after alike: the closed half is `hollow-deep` wherever no picture covers it, the picture is drawn where
one does, and the shadow (the row under the button and the two corner pixels) is `dream-night`.

## What was seen, looking at them

- The content still reads. The Ration's icon and the gear glyph are solid and unchanged. Over the pale floor the
  icon now sits on a lighter, high-contrast checker, so the slot is a louder thing on the screen than it was.
- The count's `dream-night` box, which could not be told from the old dark face, is now a visible dark block in the
  slot's corner.
- The pointer gear is 20 px and its glyph fills most of the face: only 40 of its 128 open pixels have no glyph over
  them, in the four corners. The change there is small.
- Over the Hollow margin the dither can no longer be seen at all (`hollow-deep` on `hollow-deep`): the empty slot is
  an outline and a bevel round a flat face.

## What the pictures do not show

- A Husk squarely behind a slot. At seed 591, tick 60, the spawn mark is at slot 1's edge and only a few of its
  pixels are under the face; 25 seeds were tried at ticks 60 and 120 and none put a hostile's middle behind a slot.
  Whether a whole Husk reads through the checker is not shown here.
- A real phone: the phone is emulated. How the lighter slot looks on glass is not judged.
- A pressed square (unchanged: it never drew a shadow), a cooldown sweep or a locked slot, the lit frame.
- The touch gear on the holding (the same code as the run's), and the gear with a pad.
- The discs and the stick: not changed, and not read.
