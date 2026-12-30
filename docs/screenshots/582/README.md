# #582 The HUD slots' cooldown sweep is solid `ui-panel`

Made by `tools/screenshots-582.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-27-0207: a new
account and Kindled, then one run the sim's autopilot plays (seed 582, the hookblade, the default encounter), stopped
by the run's hold on two exact ticks: tick 342, where ability slot 1 has 240 of its 480 ticks left, and tick 1242,
where the dodge slot has 11 of its 23 left. Shots are whole-page at 960 x 540 (2 device px per UI px); the `-4x` ones
are a crop of the shot before them, each device px drawn 4 x 4. The rule is ART's (`docs/design/readability.md` §3,
"The sweep is solid `ui-panel`", #581).

The `before-` shots are the same script on the tree before the change (`PREFIX=before-`): the same run, so the same
two frames, with the sweep at alpha 0.8.

| Shot | What it shows |
|---|---|
| `before-01-`, `before-02-ability-slots-4x` | Before: the left half of slot 1 is under the sweep at 0.8, and the covered part of the icon shows through as `#342e4b`, a colour off the palette (8 device px inside the slot). |
| `01-ability-slot-mid-cooldown` | After, the whole page: bottom left, slot 1 cooling with 4 s left. |
| `02-ability-slots-4x` | The weapon's slots of `01-`, enlarged: the covered half is bare `ui-panel` under the seconds; the uncovered half of the icon is in `hollow-below`. Inside the slot only `#2a2540`, `#1c2147`, `#f4efe6` and `#5b5478` are left. |
| `before-03-`, `before-04-dodge-slot-4x` | Before, the dodge slot (14 x 14): the left chevron under the sweep is the off-palette `#342e4b` (20 device px). |
| `03-dodge-slot-mid-cooldown` | After, the whole page: top left, the dodge slot half-way through its cooldown. |
| `04-dodge-slot-4x` | The top-left panel of `03-`, enlarged: the left chevron is gone under solid `ui-panel`, the right one stands in `hollow-below`; inside the slot only `#2a2540` and `#5b5478`. |

The colour counts are printed by the script (the pixels inside the cooling slot, read off the shot). The points, the
order of drawing and the seconds chip did not change. `apps/client/src/render/abilitySlot.test.ts` holds the rule
(the sweep is `ui-panel` at alpha 1, drawn last, on both sizes; no fill of a slot has an alpha), and ESLint now
refuses a `fillStyle` or `lineStyle` alpha that is not the literal 1 in the client.
