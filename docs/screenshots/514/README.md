# #514 Hookblade cord cells

`before-cells-and-strips.png` and `after-cells-and-strips.png` are ART's, of the sheet's two line cells
(`chain_link` above, `chain_link_taut` below) laid straight along a screen axis, the way the client tiles them
there. The engine turns each cell to the line's angle.

- **before** (commit a1a5e70): the sheet before the redraw, on a dark ground. Each row is the chain-link cell at
  16x and, to its right, seven copies at 4x, one every `chain.spacing`, then 14 sheet px: a link, then a gap.
- **after** (drawn again in commit 5fbe837): two strips on a pale floor at `chain.spacing` 7, the cell's own
  length: the slack cord in steel above, the taut cord in `spark-amber` with `spark-ember` twist pixels below, the
  lengths end to end with no gap. It shows no single cell enlarged.

## The Haul in play, before and after

`before-*` and `after-*`: one run, made by `tools/screenshots-514.mjs` against the dev stack (`pnpm dev`), the
default encounter with the Hookblade, seed 514, the sim's autopilot playing, held on the first tick of each moment:

| Shot | Tick | The line |
|---|---|---|
| `fly-diagonal` | 110 | the hook in flight, 70 sim px, 28 degrees off the vertical |
| `taut-diagonal` | 112 | the hook set in a Husk, 92 sim px, the same throw |
| `fly-straight` | 1069 | in flight, 70 sim px, 4 degrees off the vertical |
| `taut-straight` | 1071 | set in a Husk, 96 sim px, the same throw |

Each has `<name>.png` (the page, 1280 x 720 CSS px at 2 device px per CSS px; 3 device px a world px),
`<name>-crop.png` (round the hand and the hook) and `<name>-zoom.png` (64 x 44 CSS px round the middle of the
line, each device px 6 x 6). Both sets are the same run: it ends cleared at tick 2923 with hash 1028268554, its
record replaying to the same, before and after (the change is drawing only).

- **after**: all twelve pictures were made together on the tree of the review's repair (session 2026-12-20-0207),
  on a freshly started dev server: `chain.spacing` 7; ART's amber `chain_link_taut` (commit 5fbe837); no straight
  amber line under the taut cord; one more length laid with its far end on the hook; and the placement that lets no
  length's centre lie further than a length from the one before, along the line (`chainLinks`). The script also
  checks the cord on each page picture's pixels and fails if it is broken (its header says how); for these it
  printed 19, 27, 22 and 29 lengths (`fly-diagonal`, `taut-diagonal`, `fly-straight`, `taut-straight`), the cord's
  pixels joined up over 77.2, 107.5, 89.6 and 122.5 world px, 8 device px across at the thinnest.

      node tools/screenshots-514.mjs docs/screenshots/514 "" after-

  The first "after" set (commits 0574663 and c53190c, replaced by this one) was placed by plain rounding and showed
  a strip of floor across the cord at some joints on the diagonal; the same check fails on that placement
  (`fly-diagonal` and `taut-diagonal`).

- **before**: the same script with five files as they were before ART's redraw (the old sheet with its chain
  links, `chain.spacing` 14, sixteen links, the amber line under the taut links), put back afterwards; nothing of
  it was committed. The dev server was restarted before the "after" set (Vite went on serving the old JSON).

      F="apps/client/src/render/hookblade.ts apps/client/src/render/hookbladePoints.ts apps/client/src/render/world.ts packages/shared/assets/hookblade-fx.json packages/shared/assets/hookblade-fx.png"
      git checkout a1a5e70^ -- $F
      node tools/screenshots-514.mjs docs/screenshots/514 "" before-
      git checkout HEAD -- $F

What they show, after: no floor shows through the cord between the Kindled and the hook in any of the four (the
pixel check above, and the zooms). On a line off the axes each length is turned to the line and set on a whole
world px, so where two lengths meet the cord steps sideways by up to a px (one such step is in the middle of
`after-taut-diagonal-zoom.png` and at the bottom of `after-fly-diagonal-zoom.png`), and two lengths can lie over
each other by up to 1.4 px, which shortens or doubles a twist pixel at that joint. The nearly vertical line (4
degrees off) shows the same steps, a third of a px to a px, every length or two (`after-taut-straight-zoom.png`).
Flying, the cord is steel; set, it is amber in the sheet's own colours (the engine tints nothing on an untinted
sheet). The game draws the line straight at every moment: there is no slack or curved line to show.

## ART's rulings (second half)

- `chain.spacing` 7 confirmed, and `chain_link_taut` in `spark-amber` with `spark-ember` twist pixels inside the dark
  outline (commit 5fbe837).
- The 1 px sideways steps and joint notches on diagonals are accepted. Given on the first "after" set; the lengths
  lying over each other at a joint (the doubled or shortened twist pixel) came with the repair and are ART's to
  confirm.
