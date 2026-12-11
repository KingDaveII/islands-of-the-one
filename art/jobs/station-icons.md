# Art job station-icons: the active-action chip's 16 px icons (#243)

Header as the earlier jobs (CLAUDE.md, `art/anchors/style-sheet.md`, `art/clean/item-icons/icons.py`).

**No generations (0 charged).** Small 16 px pixel maps in whitelist colours, drawn by hand like the item icons.

- Script: `art/clean/station-icons/icons.py` writes `packages/shared/assets/station-icons-16px.png` and `station-icons.json`; `pnpm art:build station-icons` writes the review board `art/review/station-icons.png` (lit and sunken slot, 6x).
- Cells, in order, named by kind: `field` (grain heads over furrows), `trees` (twisted tree, dusk crown), `outcrop` (black stone, ember fleck), `forge` (anvil, hot bar, sparks; for the later forge plot kind). No icon for the post, store or rack (no action, no chip).
- Contract (JSON): `cells[].name/x/y/w/h`, `meta.tinted` false (colour, never tinted), same shape as `item-icons.json`.
- For lead-dev: add a `StationIconsSheet` export to `packages/shared/src/sheets.ts` and to `sheets.test.ts` (SHEETS list), load the PNG as an atlas, `chipState` returns the cell name from the station's kind (plot kind for a plot, else the station kind), the chip draws it 1:1 in place of the initials. A kind with no cell (a later station) falls back to the initials.
