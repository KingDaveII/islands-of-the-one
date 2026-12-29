# #608 HUD: a slot's frame is lit while its Ration heals, the last one included, and only the slot eaten from

Made by `tools/screenshots-608.mjs` against the dev stack (server and client in dev mode, on Postgres so `inv:grant`
reaches it), session 2026-12-29-0207. GAME DESIGN's rule (`docs/design-book/game-design.md` → The Ration → "What
the player reads", #607): in the health panel a slot's frame is lit while a Ration heals, after the last one in its
stack too, and only on the slot that was eaten from. As built: `apps/client/src/game/healSlots.ts`.

Keyboard, a 960 x 540 window at 2 device px per CSS px (the shots are 1920 x 1080, 4 shot px to a UI px). One new
account per stage, runs of seed 591 held on tick 60; a Ration is eaten with the slot's own key (Q for slot 1, F for
slot 2) and the frame is held 30 ticks into the heal (270 of its 300 ticks left).

The `before-…` shots were taken first, with `STAGE=before`, on the code as it was before the change (commit
8aea3334); the `after-…` shots with the same script, seed and ticks on the change. The look of a lit frame is not
changed (the frame in the focus colour, `spark-amber`): only which slot gets it, and when.

Each frame comes whole and as a crop of the health panel, top left (`-health`).

| Shot | What it shows |
|---|---|
| `01-last-ration` | One Ration in slot 1, eaten: the slot is used up (sunken, no icon, no count) and its heal runs. **Before:** no frame is lit; nothing in the panel says a heal runs. **After:** slot 1's frame is lit, slot 2's is not. |
| `02-heal-over` | The same run let go until 30 ticks after that heal ended (tick 402). **Before and after:** no frame is lit, both slots sunken. |
| `03-one-of-two` | Five Rations in each slot, one eaten from slot 2 (5 and 4 left). **Before:** both frames are lit. **After:** only slot 2's; slot 1 is drawn as a slot that holds Rations and does nothing. |
| `04-both-eaten` | The same run, one more eaten from slot 1 while slot 2's Ration still heals (4 and 4 left; the sim has one heal, and the second Ration adds to it and restarts its time). **Before and after:** both frames are lit (before by the old rule, after because both were eaten from during this heal). |

## What the script checked (all passing, both stages)

- The sim's slots held 0 and 0, 0 and 0, 5 and 4, 4 and 4 in the four frames; a heal ran in `01`, `03` and `04`
  (270 of 300 ticks left) and none in `02`; the run was still playing in each.
- Per slot, read off the shot: the slot's corner is the outline's colour (`dream-night`), so the slot is where the
  script computes it, and the 34 UI px of its frame's top row and left column are one palette token:

  | Shot | Before: slot 1, slot 2 | After: slot 1, slot 2 |
  |---|---|---|
  | `01-last-ration` | `hollow-below`, `hollow-below` | **`spark-amber`**, `hollow-below` |
  | `02-heal-over` | `hollow-below`, `hollow-below` | `hollow-below`, `hollow-below` |
  | `03-one-of-two` | `spark-amber`, `spark-amber` | **`hollow-dusk`**, `spark-amber` |
  | `04-both-eaten` | `spark-amber`, `spark-amber` | `spark-amber`, `spark-amber` |

  (`spark-amber` is the focus colour, a lit frame; `hollow-dusk` the frame of a slot that holds some; `hollow-below`
  the frame of an empty one.)

## What was seen, looking at them

- `after-01`: an empty sunken slot inside an amber frame. It reads as "this slot is doing something" beside the
  dark slot 2; there is no icon in it, as the book rules for a used-up slot.
- `after-03`: the amber frame is on the slot whose count went down; the other slot is plainly at rest.
- The Kindled is at full health in `01`, `03` and `04` (the run is 60 ticks old and nothing has hit her), so the
  health bar does not rise in these shots: the heal's clock runs all the same, and the frame follows the clock.

## What the pictures do not show

- A hurt Kindled's bar rising during the heal, and the frame going dark on the heal's exact last tick (the unit
  tests step a real run to that tick: `apps/client/src/render/hud.test.ts`, `apps/client/src/game/healSlots.test.ts`).
- The last Ration of slot 2 while slot 1 still holds some (before: slot 1's frame lit and slot 2's not, the wrong
  one; it follows from `01` and `03`, and the unit test has the after).
- A new run started in the middle of a heal (a new HUD, nothing lit; not shot), and a heal whose use the HUD never
  heard of (the game has no such HUD today; the unit test has it: nothing lit).
- Touch, a pad, a phone, or any window size but this one. The health panel is the same on every device; on touch
  the item square at the top right (#604) is another thing and is not changed.
- The inventory screen's slots (not changed).
