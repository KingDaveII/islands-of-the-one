# #514 Hookblade cord cells

`before-cells-and-strips.png` and `after-cells-and-strips.png`: each row is one cell (`chain_link` slack, then
`chain_link_taut`) at 16x, and to its right seven copies laid straight along the line every `chain.spacing` (14
sheet px) at 4x, the way the client tiles them. The engine rotates each cell to the line's angle.

The cell is 7 px wide and the spacing 14, so a length of cord is followed by a 7 px gap; the contract (sizes,
spacing) was kept, so the line reads as a dashed cord. In-play before/after pictures: lead-dev's screenshot scripts.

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

- **after**: the tree at the commits of #514's dev half: `chain.spacing` 7, the cell's length, so the lengths lie
  end to end; one more length laid with its far end on the hook; no straight amber line under the taut cord.
  The `after-taut-*` pictures were made again after ART's recolour of `chain_link_taut` (commit 5fbe837: the taut
  cell itself in `spark-amber` with `spark-ember` twist pixels), on a freshly started dev server; the same run,
  ticks and hash. The `after-fly-*` pictures are from before that commit: the flying cell did not change.

      node tools/screenshots-514.mjs docs/screenshots/514 "" after-

- **before**: the same script with five files as they were before ART's redraw (the old sheet with its chain
  links, `chain.spacing` 14, sixteen links, the amber line under the taut links), put back afterwards; nothing of
  it was committed. The dev server was restarted before the "after" set (Vite went on serving the old JSON).

      F="apps/client/src/render/hookblade.ts apps/client/src/render/hookbladePoints.ts apps/client/src/render/world.ts packages/shared/assets/hookblade-fx.json packages/shared/assets/hookblade-fx.png"
      git checkout a1a5e70^ -- $F
      node tools/screenshots-514.mjs docs/screenshots/514 "" before-
      git checkout HEAD -- $F

What they show: after, the line is unbroken from the hand to the hook in all four. On a line off the axes each
length is turned to the line and set on a whole world px, so the cord steps sideways by a px every few lengths and
shows a small notch where two lengths meet (the zooms); at the page's size it reads as a thin, slightly knotted
cord. Flying, the cord is steel; set, it is amber in the sheet's own colours (the engine tints nothing on an
untinted sheet). The game draws the line straight at every moment: there is no slack or curved line to show.

## ART's rulings (second half)

- `chain.spacing` 7 confirmed. `chain_link_taut` is now `spark-amber` with `spark-ember` twist pixels inside the
  dark outline (the cell was pale; the in-play "after-taut-*" shots predate this and show the pale cord, lead-dev
  reshoots them). `after-cells-and-strips.png` is redrawn on a pale floor: slack steel, taut amber, end to end.
- The 1 px sideways steps and joint notches on diagonals are accepted.
