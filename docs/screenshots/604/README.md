# #604 Touch: an item slot's square shows only while the slot holds something

Made by `tools/screenshots-604.mjs` against the dev stack (server and client in dev mode, on Postgres so `inv:grant`
reaches it), session 2026-12-29-0207. GAME DESIGN's ruling on #602 (`docs/design-book/game-design.md` → Controls →
"An empty item slot on touch"; as built, `docs/design/controls.md` §6): in a run, touch draws an item slot's square
at the top right only while the slot holds at least one item.

An emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3; the shots are 2532 x 1170). One new account per
stage, a run of seed 591 held on tick 60 (tick 61 for the third frame).

The `after-…` shots are the change. The `before-…` shots were taken with `STAGE=before` and the same script, seed
and ticks, with `apps/client/src/ui/touchControls.ts` as it was before #604 put back for the run (not a commit).

Each frame comes whole and as two crops in shot px (4 to a UI px): `-topright` (the gear and the two slots' places)
and `-health` (the health panel, top left).

| Shot | What it shows |
|---|---|
| `01-both-empty` | The account holds no Ration: both slots were never filled. **Before:** two empty squares under the room counter, left of the gear (slot 1 over the pale floor, covering most of a Husk's spawn mark; slot 2 over the Hollow margin). **After:** neither square; the spawn mark and the margin are bare. The gear is where it was. |
| `02-one-held` | One Ration granted and given to the first slot, the same run again. **Before:** slot 1 with the Ration and its count 1, slot 2 an empty square. **After:** slot 1 the same, in the same place; no square for slot 2. The health panel shows the Ration and its 1 in its first slot in both. |
| `03-last-used` | A finger taps slot 1's square, the run is let go until the Ration is used (one tick) and held again. **Before:** slot 1's square is still there, empty. **After:** no square at all, as in `01`. |

## What the script checked (all passing, both stages)

Each frame is shot as played, with the touch layer hidden, and as played again (no pixel on the three squares' places
differed between the first and the last, so the frame was at rest).

- The sim's slots held 0 and 0, 1 and 0, 0 and 0 in the three frames.
- A slot's place is its rectangle with the shadow's row (30272 shot px). **After:** on a slot that holds nothing, 0
  of them differ from the shot without the layer, and the layer's `drawnRect` for it is null; slot 1 holding one:
  18578 are the layer's. **Before:** every slot's square is drawn in every frame (slot 1 empty: 17138, slot 2 empty:
  5784, over the margin whose colour is the face's).
- The gear is drawn in every frame (8544 shot px), and the gear and both slots have the same places in all three
  frames and in both stages: gear 582,9, slot 1 486,42, slot 2 534,42 (UI px, each 42 x 42).
- A finger put down on each slot's place (the run held, the press dropped afterwards): **after**, on a place with no
  square the finger is on no control, and on slot 1's square while it holds one it holds the square; **before**, it
  holds the square every time. The sim's slots and tick were the same after each.
- **After**, in the third frame's making: with the finger still down as the Ration was used, the square was already
  gone and the finger was still that control's (it lifted before the shot).
- The health panel differs between `01` and `02` and between `02` and `03` (5312 shot px each).

## What was seen, looking at them

- With both slots empty the top right is the room counter and the gear, and nothing covers the Husk's spawn mark
  that slot 1's empty square covered before.
- With one held, the lone square under the room counter sits apart from the gear, a square's width of bare margin
  between them (slot 2's reserved place).
- **The health panel after the last one is used is drawn exactly as with a slot never filled** (0 shot px differ
  between `01-…-health` and `03-…-health`, before and after alike): a sunken empty slot, no icon. The sim clears a
  used-up slot's item id, so the panel has no icon to keep. The ruling's text says the panel's used-up stack keeps
  its icon; that is not what the game does today, and #604 did not change it (no sim change). For the same reason
  the square before #604 was empty after the last use, not "its icon and no number".
  Since then #607 has corrected the book to what the game draws (`docs/design-book/game-design.md` → Controls → "An
  empty item slot on touch": a used-up slot looks like one never filled, sunken, no icon, no count), so the ruling's
  text and these shots now agree.

## What the pictures do not show

- A real phone: the phone is emulated, and the finger is a CDP touch.
- A chest's find bringing a square back mid-run, a slot refilled under a finger, and both slots held: these are in
  the unit test (`apps/client/src/ui/touchControls.test.ts`), not in a picture.
- The frame with the finger still down as the last item goes (checked by the script, not shot).
- Keyboard and pad (unchanged: the item squares are touch's only), the holding (it has no item squares), and any
  screen size but this one.
- A stack of more than one going down by one (the square stays, its count changes, as before).
