# Art job glowing-shell: the Glowing Shell's look as the first Pickup (#359)

Header as the earlier jobs (CLAUDE.md, `art/anchors/style-sheet.md`, `art/clean/item-icons/icons.py`, `art/jobs/station-icons.md`, `art/jobs/plot-looks.md`).

**No generations (0 charged).** Everything is drawn by hand in code, after the script-drawn concept `docs/design-book/media/husks-glowing-shell.png` (`art/clean/concepts/husks.py`): a barrel of pearl, lamp-sized, `husk-core` through its whole body under a `husk-shell` rim. A generator would not hold that drawing at 16 and 24 px, and three small pixel maps cost less to draw than to clean.

- **Item icon** `glowing-shell`, 16 x 16, in `art/clean/item-icons/icons.py` (`ICONS`, listed in `PENDING`). It is not in `item-icons-16px.png` yet: the content check refuses a cell no item has, and an item with no cell. The script adds the cell (the 14th, x 208, y 0) on the first rerun after `glowing-shell` is in `items.json`: `pnpm art:pin item-icons`, then `pnpm art:build item-icons` (#376). `pnpm art:check` fails until that is done, because `items.json`'s ids are pinned.
- **The pickup in the world** `prop-glowing-shell`: `art/clean/prop-glowing-shell/shell.py` draws `idle/frame-0..5.png`, the recipe is `art/sheets/prop-glowing-shell.json` (`idle`, 6 frames, 3 fps). 22 x 24 px on the 64 x 64 prop cell, columns 21-42, rows 30-53, origin (32, 54). Only the staves move (the slow turn of Lore 14.17).
- **The bare cell** `prop-glowing-shell-bare`: the same script draws `art/clean/prop-glowing-shell-bare/idle/frame-0.png`, recipe `art/sheets/prop-glowing-shell-bare.json` (`idle`, 1 frame). A hollow 14 x 6 px (columns 25-38, rows 48-53) and two flakes of pearl; no outline (34 outline gaps reported, on purpose), no shadow.
- **Review board** `art/review/glowing-shell.png` (also `docs/design-book/media/glowing-shell-pickup.png`): everything at 1x, 2x and 6x on `hollow-lavender` and `hollow-dusk`, beside the Kindled, with the prop shadow.
- **The rule**: `docs/design/readability.md` 2f (how a pickup reads, the bare cell, the float: `spark-amber`, `shadowed`); the sheets' table in `docs/design/sprites.md` 4.
- Build: `python3 art/clean/prop-glowing-shell/shell.py` (or `pnpm art:pin art/clean/prop-glowing-shell/shell.py`), `pnpm art:build prop-glowing-shell`, `pnpm art:build prop-glowing-shell-bare`, `pnpm art:check`.
- For lead-dev (#377): name both sheets in `OPTIONAL_SPRITE_SHEETS` (or bundle them), draw the pickup as a prop with the prop shadow (18 x 6), y-sorted; the bare sheet under the bodies, no shadow.
