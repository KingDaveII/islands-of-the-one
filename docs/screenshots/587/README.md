# #587 The perfect dodge's slow-mo dim, seen in a run

Made by `tools/screenshots-587.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-28-0207. The dim
is one rectangle of `hollow-deep` at 0.28 over the world view and under the HUD while the slow-mo runs
(`SLOWMO_DIM_ALPHA` in `apps/client/src/scenes/GameScene.ts`; `docs/design/readability.md` §2, "The client has two
alphas"). The game is not changed and nothing is staged: two runs the sim's autopilot plays, signed out, on seeds
picked (out of 1 to 1500, searched with the sim alone) because the bot's perfect dodge there has something else on
screen.

| Run | Seed | The perfect dodge | Picked for |
|---|---|---|---|
| `slam` | 151 | tick 2650, room 3/3 | a Nutshell in its slam wind-up (tinted Husk, slam circle), and a `BREAK` of a shell hit 6 ticks before |
| `flash` | 846 | tick 1515, room 2/3 | a Peeling hit one tick before the dodge, so still in its hit flash; two `BREAK`s on clear floor |

How a frame is caught: the run plays at 8x to 120 ticks before the dodge, where its hold stops it (`startRun`'s
`playtest: { autopilot, speed, hold }`). There the page's clock is paused (Playwright's `page.clock`), the speed goes
back to 1, the hold becomes "the slow-mo is running", and the script draws one 16 ms frame at a time. So the last two
seconds play as a player sees them (floaters, the hit flash and the telegraph's blink run on real time), the hold keeps
the run on the dodge's tick, and a frame stays as drawn while its shot is taken. A hit flash lasts two 60 Hz frames:
it is only on the slow-mo's first frame, and only where the hit was one tick before the dodge.

Shots are whole-page at 960 x 540 (2 device px per UI px); each `-4x` is a 150 x 84 UI px crop round the Kindled of
the shot it is named after, each device px drawn 4 x 4.

| Shot | What it shows |
|---|---|
| `01-slam-before-no-dim` (+ `-4x`) | Tick 2649, the frame before the dodge: no dim. The Nutshell is telegraph pink with its dark-pink outline, the slam circle is the pink dither in its dark-pink ring, `BREAK` in dark ink lies half on the floor and half over the Kindled's dark cloak. |
| `02-slam-dim-first-frame` (+ `-4x`) | Tick 2650, the slow-mo's first frame, held: the dim is up. The same Nutshell, circle and `BREAK`, and `PERFECT +1` (amber, drop shadow) just born. The pale shape behind the Kindled is the perfect dodge's afterimage. |
| `03-slam-dim-6-frames-on` (+ `-4x`) | The same held tick 6 frames (96 ms) on: the dim still up, the floaters risen, the dodge's ring and pluses grown. |
| `04-flash-before-no-dim` (+ `-4x`) | Tick 1514, the frame of the hit, one tick before the dodge: no dim. The Peeling under the lower `BREAK` is in its hit flash, pure `signal-hit` white. Two `BREAK`s in dark ink on clear floor. No telegraph in this run. |
| `05-flash-dim-first-frame` (+ `-4x`) | Tick 1515, the slow-mo's first frame, held: the dim is up, the same Peeling is still in its flash, now the pale grey `#c4c2ca`. Both `BREAK`s and `PERFECT +1`. |

## What the script read off the shots

Colours outside the HUD's panels, counted on each shot (the script prints them and fails on any that is not so). The
colours under "With the dim" are the ones the pictures hold. The script matches a blend within 2 a channel of the
colour it works out (`hollow-deep` at 0.28 over the token): for the pink and the white the pictures are 1 off that in
one channel (worked out `#ad3c6a` and `#c3c2ca`), for the floor and the outline they are equal to it.

| | Without the dim | With the dim |
|---|---|---|
| floor, `hollow-lavender` | `#d9d2e9`, none of the blend | `#a8a2ba`, none plain (the blend is not a palette colour) |
| telegraph pink, `signal-telegraph` (run `slam`) | `#e0457b` | `#ad3c6b`, none plain |
| its outline, `signal-telegraph-dark` (run `slam`) | `#8e2550` | `#72254c`, none plain |
| hit flash, `signal-hit` (run `flash`) | `#ffffff` | `#c4c2ca`, none plain |
| the dim's rectangle, read from the scene | alpha 0 | alpha 0.28 |

- **The HUD is not dimmed.** On every shot each of the four HUD panels (less its four chamfered corner px, where the
  world shows) holds only palette colours, `hollow-light` (the HUD's ink) among them. No panel was dithered on these
  frames; the script leaves a dithered one out and says so.
- **The words over the world are not under the dim either.** Floaters and banners are drawn on the UI layer above the
  dim's rectangle (`GameScene.ts`: the rectangle has the layer's lowest depth; floaters are at `DEPTH.floaters`). On
  the shots with the dim, the box of each `BREAK` holds plain `hollow-deep` `#2a2540` ink, and `PERFECT +1` plain
  `spark-amber` `#f2b65a` with its `#1c2147` shadow. Dark ink is `hollow-deep`, the dim's own colour, so it would be
  the same colour under the dim; the amber would not. Only the ground behind the words darkens. When these shots
  were made `readability.md` §4 said the dim "lies over the words of the world with everything else"; ART corrected
  it on these pictures (#588), and §4 now says the dim "lies over the world and under every word".
- Contrast from the colours measured (WCAG ratio), beside ART's worked-out figures in `readability.md` §2: dark ink on
  the floor 9.98 → 5.94 (ink plain on the dimmed floor); telegraph pink 2.70 → 2.35; its outline 5.67 → 4.10; hit
  white on the floor 1.46 → 1.39 (1.40 from `#c4c2ca`, the colour in the picture; the pink's figure is the same from either). The amber of `PERFECT +1` goes from 1.24 to 1.36 on the dimmed floor (it reads by
  its shadow, §4).

## What the pictures do not show

- **No telegraph and hit flash on one frame.** In seeds 1 to 1500 the bot's perfect dodge comes one tick after a hit
  four times (846, 923, 974, 1345), never with a Husk in its wind-up; and never with a hit or a hurt during the
  slow-mo's ticks. So the flash under the dim is on `05-`, the telegraph under the dim on `02-` and `03-`.
- **No hurt flash of the Kindled** under the dim (the bot is never hurt within two frames of its perfect dodge).
- **No lunge line** (a Peeling's or a Scratcher's telegraph decal): the telegraph shown is the Nutshell's slam circle
  and its tinted body. A telegraph that still tracks blinks; on `02-` and `03-` the Nutshell is drawn pink.
- **No banner** (`ROOM 2/3`, `CLEARED`) under way: none is up within a perfect dodge in these runs. The dark ink
  words shown are floaters (`BREAK`). On `02-`/`03-` half of `BREAK` is over the Kindled; `05-` has both clear.
- **No prompt, hover tip, pickup float or touch layer.**
- The 300 ms as motion: these are stills. The dim comes and goes in one frame (`01-` to `02-` is one frame apart).
- A frame here is 16 ms (the paused clock's animation frame), not 16.67 ms; the run's ticks and state are the same.

## Corrected (#589, the same session)

This file first gave the two blends as the script then printed them, the colours worked out (`#ad3c6a`, `#c3c2ca`),
not the ones in the pictures (`#ad3c6b`, `#c4c2ca`); and it quoted a sentence of `readability.md` §4 that #588 has
since corrected. The words and numbers above are corrected; the pictures are the ones first committed, not made again.
`tools/screenshots-587.mjs` now prints each blend as found on the shot, with its px count, beside the one worked out.
