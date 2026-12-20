# #511: a clear with no STOLEN row

The one results screen `docs/screenshots/491` and `505` had no picture of: a clear in which nothing was taken. Taken
with `node tools/screenshots-491.mjs` against the dev stack (`pnpm dev`, the encounter picker on) on 2026-12-20; only
the new case's two files are kept here (the script's other three cases came out as in `docs/screenshots/505`, their
`-rows` crops byte for byte).

| Shot          | Seed | Encounter            | Ended at           | Hash      | FOUND | STOLEN | KEPT row             |
| ------------- | ---- | -------------------- | ------------------ | --------- | ----- | ------ | -------------------- |
| `clear-plain` | 491  | `cave` (the default) | cleared, tick 2739 | 772880572 | 33    | no row | `SPARKGLASS KEPT` 33 |

One real run, Hookblade, the sim's autopilot from the first tick to the last, nothing forced; its record replays to
its hash. `clear-plain.png` is the page (960 x 540 CSS px at 2 device px per CSS px, so one UI px is 4 device px) and
`clear-plain-rows.png` the panel alone: six rows, no minus, no rule, and KEPT with no percentage.

Since #511 the script also measures the rule of the sum on each page's own pixels (`docs/design/readability.md` §4,
point 2). On this run it found nothing drawn between FOUND's ink and KEPT's capitals; on the two cases with a STOLEN
row it found the rule as a 40 x 1 UI px box at (314, 162) in `hollow-dusk`, ending where the values end (x 354), with
2 clear UI px above KEPT's capitals.

A correction to the two older records: their `death-plain` case is not a run of the default encounter, as the script's
header and `docs/screenshots/505/README.md` said. The case named no encounter, and a start without one plays the
picker's last choice, so it played `unwritten-test` like the two cases before it (a run in which nothing happened to
be stolen). The pictures are right for what they show; only the encounter's name was wrong.
