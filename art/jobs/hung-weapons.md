# Art job hung-weapons: the weapons as they hang from the rack's pegs (#158)

Header as the earlier jobs (CLAUDE.md, `art/anchors/style-sheet.md`, `docs/design/sprites.md` "The pegs").

**No generations (0 charged).** Three small, narrow shapes (the pegs are 8-10 px apart, so a hung weapon is at most 9 px wide), better drawn by hand in whitelist colours, as plot-looks and the item icons were.

- Script: `art/clean/hung-weapons/hung.py` (deterministic) writes `packages/shared/assets/hung-weapons.png` and `.json` and the review board `art/review/hung-weapons.png` (the three cells, the rack with all three hung, the rack with the Sling taken).
- One 16 x 24 cell per weapon, roster order: `hookblade` (cord loop, wrapped hilt, curved steel blade with the hook on its back), `sling` (strap over the peg, two cords, a leather pouch with a clay pellet), `keelmaul` (cord loop, handle, a 9 px head of keel wood banded in iron).
- Contract (in the JSON): each cell has the point `hang` = (7, 1), the cord loop's top pixel, which sits on the peg tip. Weapon i (roster order, owned only) hangs from `peg_i` of `prop-weapon-rack`; draw its cell at `(rack x + peg.x - 7, rack y + peg.y - 1)` after the rack. A peg whose weapon is taken stays bare.
- Hook-up for lead-dev: load `hung-weapons` beside the rack (optional sheet pattern); in `render/holdingWorld.ts` where the rack is drawn, for each of `rackWeapons(owned)` not equal to the taken one, draw its cell at its peg per the JSON; the holding answer already says which are owned and which is chosen. The sheet is not in `SPRITE_SHEET_NAMES`, so the sheet test does not cover it yet (extend `sprites.ts` if wanted). The Sling and Keelmaul cannot be owned in M2, so nothing changes in the game until they are.
