# #595 A banner stands over floor

Made by `tools/screenshots-595.mjs` against the dev stack (`pnpm dev`), session 2026-12-28-0207.
`docs/design/readability.md` §4 (ART on #593): a banner is dark ink with nothing under it, so it needs the pale
floor. When a banner starts and anything but floor lies under its word or its sub line on the usual line (84 UI px
below the top of the view), it takes the nearest line where floor lies under both; with none in the view it keeps
84. The line is chosen once per banner. Built as `bannerLine` (`apps/client/src/render/bannerLine.ts`), asked by
`GameScene.chooseBannerLine`.

Two runs on a 960 x 540 canvas (2 shot px per UI px, 1 per world px), seed 591, played signed out, a pad aiming at
200 degrees as in `tools/screenshots-591.mjs` (whose `before-01-pad-guide` first showed the banner on a wall face),
held on tick 30 and shot once the camera is at rest. A room banner lives 1.4 s, less than that wait, so the script
sets the scene's `bannerLife` high once the banner is up: it stays as it started, on the line it chose.

The `after-…` shots are the change. The `before-…` shots were taken with `STAGE=before` and the same script and
seed, with `GameScene.ts` as it was at c4954fd5 (the commit before this task) for the run.

| Shot | What it shows |
|---|---|
| `before-01-core-ring-room-banner` (+ `-4x`) | Core Ring, the seed's first room. ROOM 1/3 on line 84: on the face of the wall block in the middle of the room, dark ink on dark stone; the letters cannot be read, only their feet show under the wall. |
| `after-01-core-ring-room-banner` (+ `-4x`) | The same frame after: ROOM 1/3 on line 99, 15 UI px lower, on the floor right under the wall's foot (the nearest line; the nearest line above the block is 81 away). Plainly legible. Its box starts on the floor cell's first row, so the ink starts 3 UI px under the wall. |
| `before-02-…` / `after-02-shell-gallery-room-banner` (+ `-4x`) | Shell Gallery (the run's only template): open floor under line 84, between the pillars. ROOM 1/3 on line 84, the same before and after: nothing changes here. |

## What the script read off the shots

The banner's box is read from the scene (UI px), and every shot px inside the word's box is counted by colour. The
cave floor is `hollow-lavender` with specks of `hollow-dusk` and `hollow-light`; wall faces are `hollow-below`,
`hollow-dusk` and `hollow-deep`; the ink is `hollow-deep`.

| | Line | Colours in the word's box (90 x 16 UI px) |
|---|---|---|
| shot 1, before | 84 | `hollow-deep` 51.1 %, `hollow-below` 33.7 %, `hollow-dusk` 15.2 %; no `hollow-lavender` at all |
| shot 1, after | 99 | `hollow-lavender` 67.2 %, `hollow-deep` 18.9 % (the ink), `hollow-dusk` 13.8 % (the wall's shade on the floor), `hollow-light` 0.1 %, a trace of `hollow-below` (under 0.05 %: the floor pieces hold two such px) |
| shot 2, before and after | 84 | `hollow-lavender` 76.6 %, `hollow-deep` 18.9 % (the ink), `hollow-dusk` 4.1 %, `hollow-light` 0.3 % |

In shot 1 after, the top rows of the box lie on the wall's shade (`shade_n`, a `hollow-dusk` dither on the floor
cell): that is floor by the rule as built, and the ink starts below it.

## What the pictures do not show

- A banner with a sub line (CLEARED / THE DOOR IS OPEN, TIME), SHARD CLEARED or YOU FELL: the same code path, the
  sub line's box asked the same way; only the unit tests cover a sub line.
- A banner that moves up, a tie between an upper and a lower line (the upper is taken), a view with no line over
  floor (it keeps 84), or a line refused because a HUD panel or a touch control is there: unit tests only.
- The banner while the Kindled moves. The line is chosen once, from where the camera is going when the banner
  starts; the room then scrolls under a banner that stays put, so a wall can still pass under it during its 1.4 s.
- Touch, a phone's canvas, or any other canvas size; a door, a chest or a body under the word.
- A banner at its normal 1.4 s: the script holds it up to take the shot.
