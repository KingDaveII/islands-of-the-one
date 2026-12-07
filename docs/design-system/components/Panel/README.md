Every framed surface in the game is a Panel: a fired dark-clay tablet (`ui-panel`) with a 1 game px `ui-outline`, a raised top-left `ui-bevel`, a hard 1 game px drop shadow and a glowing `ui-rim` cracked open at each corner.

**Consumer provides:** `children` (nodes or text), optional `title`, optional `width` in CSS px (a multiple of 4), `plain: true` to drop the rim, `rim` to recolor it (tooltips pass the tier color).

- Use the titled panel for windows (holding, market, guestbook); use `plain` for HUD clusters, where the rim would compete with the fight.
- Put body copy in `body` style and secondary copy in `ui-ink-muted`. Never place `ui-ink-muted` on `ui-bevel` (2.8:1).
- Do not round corners, add blur or stack panels more than two deep.
