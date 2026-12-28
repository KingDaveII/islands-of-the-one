# #591 The Haul guide and the touch aim line are `hollow-below`

Made by `tools/screenshots-591.mjs` against the dev stack (`pnpm dev`), session 2026-12-28-0207.
`docs/design/readability.md` §2 rules both lines `hollow-below` (#5B5478, 4.8:1 on the floor) and rejects
`hollow-dusk` (#A99FC4, 1.7:1). As built before #591, `drawHaulGuide` and `drawAimLine` drew with
`Palette.uiInkMuted`, which is `hollow-dusk`; now both draw with `Palette.guide`, which is `hollow-below`.

The `before-…` shots were taken with `STAGE=before` on the commit before the change, the `after-…` shots after it,
with the same script, seed (591) and input. Each run is played signed out and held on a tick (`startRun`'s
`playtest: { speed, hold }`). The pad is a fake standard-mapping one put on `navigator.getGamepads` in the page (a
headless browser has none); touch is an emulated phone (Playwright `hasTouch`, 844 x 390 CSS px at 3) with touch
events built in the page. The aim is 200 degrees (west and a little up), where the Haul's whole range is open floor.

Pad shots are whole-page at 960 x 540 (one shot px per world px); touch shots are 2532 x 1170 (two shot px per world
px). Each `-4x` is a crop round the line, each shot px drawn 4 x 4.

| Shot | What it shows |
|---|---|
| `before-01-pad-guide` (+ `-4x`) | The pad, tick 30: the Haul guide in `hollow-dusk`. At 1x it is all but gone on the floor: only the reticle shows where the aim is. |
| `after-01-pad-guide` (+ `-4x`) | The same frame after: the guide in `hollow-below`, a dotted line that can be followed from the Kindled through the reticle to the Haul's range. |
| `before-02-touch-guide` (+ `-4x`) | Touch, tick 60 (the stick pushed for 6 ticks and let go): the Haul guide and the reticle show as on the pad (#592), the guide in `hollow-dusk`. |
| `after-02-touch-guide` (+ `-4x`) | The same after: `hollow-below`. |
| `before-03-touch-aim-line` (+ `-4x`) | Touch, the Haul thrown first (its guide hidden for the cooldown: the HUD's fourth slot counts), LIGHT held and dragged: the aim line alone, 56 world px, in `hollow-dusk`. |
| `after-03-touch-aim-line` (+ `-4x`) | The same after: `hollow-below`. |

## What the script read off the shots

The dots of each line are worked out from the scene (where the frame draws the Kindled, the aim, the world camera)
with the renderer's own line walk, and the colour in the middle of each dot is read off the shot. Two dots of each
line lie under the reticle's `dream-night` outline.

| Shot | Before | After |
|---|---|---|
| pad, the Haul guide (48 dots) | `#a99fc4` (hollow-dusk) x46, `#1c2147` (dream-night) x2 | `#5b5478` (hollow-below) x46, `#1c2147` x2 |
| touch, the Haul guide (48 dots) | `#a99fc4` x46, `#1c2147` x2 | `#5b5478` x46, `#1c2147` x2 |
| touch, the aim line (14 dots) | `#a99fc4` x12, `#1c2147` x2 | `#5b5478` x12, `#1c2147` x2 |

## What the pictures do not show

- A real pad or a real phone: the pad is faked in the page and the phone is emulated. What a couch or a phone's
  glass does to a 1 px dotted line is not judged here.
- The lines anywhere but on plain floor in the first room: not over the wall-foot dither, a wall face, a Husk, or
  under the slow-mo dim (#590).
- The guide cut short by a wall, or snapped to a soft-locked Husk (no Husk is awake at tick 30 or 60).
- The before and after frames of the touch aim line are not the same tick (164 before, 158 after: the fingers are
  timed by the script, not by the run), so the swing and the Husks differ between them; the line and its colour are
  what compare.
- The mouse: it has neither line, and no shot of it was taken.
