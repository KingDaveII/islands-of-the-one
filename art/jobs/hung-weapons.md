# Art job hung-weapons: the weapons as they hang from the rack's pegs (#158)

Header as the earlier jobs (CLAUDE.md, `art/anchors/style-sheet.md`, `docs/design/sprites.md` "The pegs").

**No generations (0 charged).** Three small, narrow shapes (the pegs are 8-10 px apart, so a hung weapon is at most 9 px wide), better drawn by hand in whitelist colours, as plot-looks and the item icons were.

- Script: `art/clean/hung-weapons/hung.py` (deterministic) writes `packages/shared/assets/hung-weapons.png` and `.json` and the review board `art/review/hung-weapons.png` (the three cells, the rack with all three hung, the rack with the Sling taken).
- One 16 x 24 cell per weapon, roster order: `hookblade` (cord loop, wrapped hilt, curved steel blade with the hook on its back), `sling` (strap over the peg, two cords, a leather pouch with a clay pellet), `keelmaul` (cord loop, handle, a 9 px head of keel wood banded in iron).
- Contract (in the JSON): each cell has the point `hang` = (7, 1), the cord loop's top pixel, which sits on the peg tip. Weapon i (roster order, owned only) hangs from `peg_i` of `prop-weapon-rack`; draw its cell at `(rack x + peg.x - 7, rack y + peg.y - 1)` after the rack. A peg whose weapon is taken stays bare.
- Hook-up (done by lead-dev, 7b6875f): the file is a cell sheet (named rectangles and points, no frames or animations), so it is not in `SPRITE_SHEET_NAMES` (the sprite-sheet test would reject it). It is registered like `plot-looks`: `hungWeaponsSheet` in `packages/shared/src/sheets.ts`, covered by its own tests in `packages/shared/test/sheets.test.ts`. The renderer draws, for each of `rackWeapons(owned)` not equal to the taken one, its cell at its peg per the JSON. The Sling and Keelmaul cannot be owned in M2, so they show only once they can be.
- Close-up review (2026-12-09): a hung head overlapping the rack's top bar is intended. The weapons hang from pegs on that bar and are drawn after the rack, so every cell sits over it. Not redrawn; `hang` unchanged.
