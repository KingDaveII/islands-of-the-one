# Task: the steering app's ground becomes a scene

The app's background is a set of drifting pale bands. David wants something more beautiful in the
same language: an abstract landscape, the edge of an island with sand, and the foggy Hollow
beyond it, animated. The scene is drawn: `docs/tasks/steering-ground/scene.svg` (960 × 540 units, so one
unit is about 1.5 to 2 CSS px on a desktop window; rectangles and five two-pixel dither patterns
only, palette colours only; each fog layer is drawn once and repeated with `<use>`). The design's
prototype (`docs/tasks/steering-look/reference.dc.html`) shows it behind the app with its motion;
the classes and keyframes are in that file's `<helmet>` block (`fogA` to `fogD`, `sb`, `sb2`,
`fall`, `glint`). `docs/tasks/steering-ground/scene.py` is the script that drew it
(`python3 scene.py out.svg out.inline`); change and rerun it rather than editing eighteen hundred
rectangles by hand.

This branch (`steering-ground`) is not `claude/…`: `apps/steering/` is protected.

## What to build

- Replace the banded ground on every page (the app, the login, "not configured") with the scene,
  fixed behind the content, covering the viewport: `preserveAspectRatio="xMidYMax slice"`, so the
  island's edge stays at the bottom and the sky is what gets cut on wide or short windows;
  `shape-rendering="crispEdges"`; hidden from screen readers; no pointer events.
- Ship it as markup or as a file the app serves itself. The Content-Security-Policy does not
  change (no outside host, and prefer no `data:` image either).
- **What it shows, back to front:** the pale Hollow with lavender bands (dithered edges) and two
  thin dusk lines; far fog banks; five small shards hanging in the distance; nearer fog; one
  nearer shard in dusk with a sand cap, at the right; the island, a sand plain that takes a
  little over half the picture, its shore one curve from the upper left to the lower right, with
  a rim of rock, a shadow, and a face dithered into the fog all following that curve; low dunes
  with dithered shade, ripples, specks, a few stones and pieces of sparkglass on the sand; fog
  creeping over the shore in front. Fog banks have dithered undersides.
- **Motion** (pixel motion only: `steps()`, whole units, blinking by visibility or by swapping
  fill; never opacity, blur or easing; all of it off under `prefers-reduced-motion`):
  - four fog layers slide left at different speeds and loop without a seam (each layer is drawn
    twice, 960 units apart): about 300 s, 190 s, 120 s and 80 s per loop, the nearest fastest;
  - the shards bob by two units, out of step with each other;
  - five grains of sand fall from the edge into the fog, one after another;
  - two pieces of sparkglass glint now and then.
- **Performance:** it must cost nothing noticeable. Animate only `transform` (and the two fill
  swaps), promote the moving groups to their own layers only if a profile shows it helps, and
  pause every animation while the tab is hidden. Check CPU use with the page idle for a minute on
  a phone-class throttle and say what you measured in the PR.
- **Readability comes first.** Text that sits directly on the ground (the header, the Board's
  column heads, "Your word so far") is `hollow-deep`. It passes on the sky, the fog, the sand
  (`sleeper-soil`) and the dusk shards, but not on the rock rim, which now crosses the middle of
  the page diagonally, so expect ground text to meet it. Where such text can cross the rim or
  anything darker than the sand at any window size or scroll position, give it a `hollow-light`
  backing plate two pixels larger than the text. Test contrast for each ground-text style against
  every colour in the scene it can meet, and add the scene's colours to the look test's palette
  check (they are all palette colours already: the Hollow set, `sleeper-soil`, `sleeper-flesh`,
  `spark-amber`, `spark-glow`).
- The scene uses one region's colours (the Sleeper's soil and flesh) beside the Hollow's, which
  the design system allows; do not add a second region's.
- You may redraw details where the scaling shows a flaw (a seam, a stray pixel), and you may make
  the scene a little richer if it stays calm behind text. Do not add characters, buildings, the
  Old Letters or anything that reads as a logo.

## Checks and the PR

- `pnpm check` green, the app's browser tests green (add: the scene is present, nothing loads
  from outside, the animations are off under reduced motion), `pnpm test:e2e:smoke` once.
- New screenshots of each tab and the login at desktop and phone width, replacing the old ones.
- One decision-log row; a line in the app's README under "The look".

Done on 2026-12-08: the live script is `apps/steering/tools/scene.py` (it now draws the dithers
as dashed lines and the scene as four layers, with the motion in data attributes); the files in
`docs/tasks/steering-ground/` stay as the task's input, as drawn.
