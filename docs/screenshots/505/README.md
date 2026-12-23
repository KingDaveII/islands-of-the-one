# #505: the KEPT row's name on a clear and on a death

A record for the row wording GAME DESIGN ruled in #492 (`docs/design-book/game-design.md`, the Scratcher's rules,
"The results screen"; `docs/design/combat.md` §8), built in #505: on a clear the row reads `SPARKGLASS KEPT`, with no
"(100%)"; on a death `SPARKGLASS KEPT (50%)`, the 50 being the run's own `run.sparkglassKeptOnDeath` and not a literal.

Taken with `node tools/screenshots-491.mjs docs/screenshots/505` against the dev stack (`pnpm dev`), on 2026-12-20.
The script and its three cases are #491's (the same seeds, encounters and plans as `docs/screenshots/491/`); since #505
it also fails when the KEPT row's name is not the one the run's death rule gives. Three real runs, Hookblade, the sim's
autopilot with the scripted standing the script describes, nothing forced; each record replays to its hash. The page is
960 x 540 CSS px at 2 device px per CSS px, so one UI px is 4 device px.

| Shot           | Seed | Encounter        | Ended at           | Hash       | FOUND | STOLEN | KEPT row                  |
| -------------- | ---- | ---------------- | ------------------ | ---------- | ----- | ------ | ------------------------- |
| `clear-stolen` | 266  | `unwritten-test` | cleared, tick 1746 | 4103551969 | 15    | -2     | `SPARKGLASS KEPT` 13      |
| `death-stolen` | 266  | `unwritten-test` | dead, tick 2553    | 3422276088 | 8     | -2     | `SPARKGLASS KEPT (50%)` 3 |
| `death-plain`  | 491  | `unwritten-test` | dead, tick 3355    | 2967645795 | 6     | no row | `SPARKGLASS KEPT (50%)` 3 |

Each shot is two files: `<name>.png` (the page) and `<name>-rows.png` (the panel alone).

Not shown here: a clear with no STOLEN row. The script got that case in #511 and its picture is
`docs/screenshots/511/clear-plain-rows.png`.

Corrected in #511: `death-plain` was listed as a run of the default encounter. It played `unwritten-test` (the case
named no encounter, and a start without one plays the picker's last choice); nothing was stolen in that run.
