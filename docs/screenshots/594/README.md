# #594 No aim line where the Haul guide covers it

Made by `tools/screenshots-594.mjs` against the dev stack (`pnpm dev`), session 2026-12-28-0207.
`docs/design/readability.md` §2 (ART on #593): the Haul guide and the touch aim line share a start, a colour and a
dot step but end at different points, so drawn together the line rounding puts some of the aim line's dots 1 px
beside the guide's. The rule: where the guide reaches at least as far as the aim line's end, the aim line is not
drawn. Built as `aimLineShows` (`apps/client/src/render/aimGuide.ts`), asked where `render/world.ts` draws the two.

One run on an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3; touch events built in the page), seed
591, played signed out and held on a tick. LIGHT is held and dragged off its button at 215 degrees (west and up),
where the Haul's whole range is open floor and five of the aim line's twelve dots would not fall on the guide's (at
200 degrees none would: the two lines round alike there, so a shot at that aim shows nothing).

The `after-…` shots are the change. The `before-…` shots were taken with `STAGE=before` and the same script, seed
and input, with the renderer's one call changed back for the run so both lines are always drawn (not a commit).

Shots are 2532 x 1170 (two shot px per world px). Each `-4x` is a crop round the line, each shot px drawn 4 x 4.

| Shot | What it shows |
|---|---|
| `before-01-touch-haul-ready-light-dragged` (+ `-4x`) | Tick 42, the Haul ready, LIGHT dragged: the guide and the aim line both drawn. Between the Kindled and the reticle one of the dots is doubled (a second dot touching it, 1 px off); another stray dot sits by the reticle. Small: at 1x it reads as a slightly uneven first stretch. |
| `after-01-touch-haul-ready-light-dragged` (+ `-4x`) | The same frame after: the guide alone, evenly dotted from the Kindled through the reticle to the Haul's range. |
| `before-02-…` / `after-02-touch-haul-cooling-light-dragged` (+ `-4x`) | Tick 142, the Haul thrown (cooling down, its guide hidden), LIGHT dragged the same way: the aim line alone, 56 world px, ending just past the reticle. The same before and after: nothing changes here. |

## What the script read off the shots

Both lines' dots are worked out from the held frame (where it draws the Kindled, the aim, the world camera) with
the renderer's own line walk, and the colour in the middle of each dot is read off the shot. "Stray" dots are the
aim line's dots that are not also the guide's.

| | Before | After |
|---|---|---|
| shot 1, the guide (43 dots) | `#5b5478` (hollow-below) x40, `#1c2147` (dream-night, the reticle) x3 | the same |
| shot 1, the 5 stray dots | `#5b5478` (hollow-below) x2, `#1c2147` x2, `#f4efe6` (hollow-light) x1 | `#d9d2e9` (hollow-lavender, bare floor) x2, `#1c2147` x2, `#f4efe6` x1 |
| shot 2, the aim line (12 dots) | `#5b5478` x9, `#1c2147` x2, `#f4efe6` x1 | the same |

Of the five stray places, two are under the reticle's outline and one under a pale pixel both before and after, so
two are where the difference can be read: drawn before, bare floor after.

## What the pictures do not show

- A real phone: the phone is emulated. Whether the 1 px unevenness was visible on glass is not judged here.
- The guide cut short by a wall before the aim line's end (76 world px from the Kindled). There the rule's words
  draw the aim line, so the two overlap along the short guide as before; only the unit test covers that case.
- An ability button or HEAVY dragged (the same code path as LIGHT), a soft-locked Husk, or the slow-mo dim.
- Other aims: how many dots strayed before depends on the angle (none at 200 degrees, five at 215).
- The pad: it has no aim line, and nothing changes on it.
