# #493: the spawn-in core diamond early in the spawn, and on the Nutshell

A record for `docs/design/readability.md` §2e rule 5, taken with `node tools/screenshots-493.mjs docs/screenshots/493`
against the dev stack. One real run, nothing forced: encounter `nutshells`, **seed 507**, Hookblade, the sim's
autopilot, room 1 (Core Ring), first wave (one Nutshell, two Peelings). The run cleared at tick 1649, hash 4094163366,
and its record replays to the same hash. The page is 1280 x 720 CSS px at 2 device px per CSS px; the world draws at
3 device px per world px.

| Shot             | Tick | The enemy                                | Sheet frame under the diamond |
| ---------------- | ---- | ---------------------------------------- | ----------------------------- |
| `peeling-early`  | 61   | a Peeling, 19 of 36 ticks of spawn (53%) | `spawn_2`                     |
| `nutshell-early` | 67   | the Nutshell, 25 of 48 ticks (52%)       | `spawn_2`                     |
| `nutshell-late`  | 78   | the Nutshell, 36 of 48 ticks (75%)       | `spawn_3`                     |

Each shot is three files: `<name>.png` (the page), `<name>-crop.png` (200 x 140 CSS px round the enemy, as
`docs/screenshots/476/peeling-spawn-crop.png`) and `<name>-zoom.png` (40 x 28 CSS px round its centre, each device px
drawn 8 x 8 unsmoothed: one world px is a 24 px square).

What they show, measured on the crops' pixels: in all three the diamond is drawn whole, the 5 px `husk-core` plus and
all 8 px of the `hollow-deep` ring (it is drawn over the sprite, so the sheet never covers it).

- **There is no fully bare floor under the diamond in play.** The diamond shows only in the second half of the spawn,
  and by then both Husk sheets' `spawn_2` frame already has pixels beside the centre. `peeling-early` is the nearest
  the Peeling gets: the ring's top, top right, right and bottom right lie on floor; its left and bottom run into the
  dark of the sheet's own core patch. `nutshell-early` is the nearest of all: the diamond stands above the half
  shell's rim, its top, both upper sides and its left on floor, its bottom on the rim's outline.
- **On the Nutshell** (`nutshell-late`): the diamond lies on the pale body. The ring shows on the top, the left and the
  bottom left against the body; its right side and bottom run into the sheet's own dark seam. The sheet's own
  `husk-core` patch sits below and to the right, apart from the plus (the ring and the seam's dark between them).
