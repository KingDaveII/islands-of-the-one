# Art job plot-looks: the rest of M2 Task 5's looks (#156)

Header as the earlier jobs (CLAUDE.md, `art/anchors/style-sheet.md`, `docs/design/holding.md` §11).

**No generations (0 charged).** The panel is drawn by code (`docs/design-system/m2-ui-kit.md`, "Plot sentence": the ring with its slots needs no frame art), and the unnamed plot and the clay tile are small, flat shapes better drawn by hand in whitelist colours, the way `art/clean/field-ground/ground.py` draws the field ground.

- Script: `art/clean/plot-looks/looks.py` (deterministic) writes `packages/shared/assets/plot-looks.png` and `plot-looks.json` (cells `clay-tile`, `clay-tile-tilt`, `clay-tile-edge`, `corner`, `dash`, `pebbles`) and the review board `art/review/plot-looks.png`.
- Clay tile: Kesh's word tile, 12x9, fired-clay ramp, hollow-deep outline, half a pressed stroke (no real letter), three frames for the toss's spin.
- Unnamed plot: a grey cairn at each corner (`corner`, flipped by the client), hollow-dusk dashes between (`dash`), and sparse stones lying in the bare ground (`pebbles`, seamless, transparent).
- Hook-up for lead-dev: see the job's hand-back (load `plot-looks` like `field-ground`; draw `corner` x4 flipped and `dash` along the sides in `render/plots.ts` where `plotOutline` is drawn; tile `pebbles` over the plot rect; replace `clayTileTexture()` in `render/holdingWorld.ts`).
