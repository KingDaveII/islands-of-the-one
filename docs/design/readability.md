# Visual readability

How the fight is drawn so that everything that matters reads at 1× in a busy room. Two pixel grids
(G1.5): the **world** renders at 2× (one sim pixel is two world px, a tile 32), in a view of up to
960 × 432–540 world px that flexes with the window; the **UI** keeps M1's 480 × 270 design in UI
px. Every sheet (ART's sprites, the chest, the room tiles, hookblade-fx) and the engine's own world
drawings (shadows, decals, the slash arc and thrust line, particles, rings, poise bars, the pad
reticle, the Haul guide) are at 1 world px per pixel, on the world camera; sim lengths (reach, radii,
`*Px` tuning) are ×2 there.
Text, the HUD, the menus and the mouse reticle (the cursor in a run) are UI px on the UI camera.
Combat rules are in [`combat.md`](combat.md). Colors are the design-system tokens in
[`apps/client/src/palette.ts`](../../apps/client/src/palette.ts); never use a color that is not a
token.

Characters, enemies, the chest and the room are ART's B sprite sheets ([`sprites.md`](sprites.md));
the palettes and outlines below are the rules they and the engine's own drawings follow.

## 1. Reserved signal colors

These colors mean one thing each and are used **for nothing else anywhere** (world, HUD, menus,
particles, text, dev panels):

| Signal                   | Color                                   | Use                                                                                                                    |
| ------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Hit flash                | `#FFFFFF` (signal-hit)                  | The struck target turns white for 1–2 frames during hitstop (`juice.hitFlashFrames`). The only pure white in the game. |
| Telegraph                | `#E0457B`, dark `#8E2550`               | Enemies flash and wind up in it before attacking; area attacks show a ground decal in it (dark edge) before they land. |
| Perfect-dodge afterimage | `#FFE7A3` with a 1 px `#2A2540` outline | The short trail of afterimages left by a perfect dodge. Without the outline it disappears on pale floors (1.2:1).      |

- Anything bright that is not a hit uses `hollow-light` (`#F4EFE6`), never white: the Hookblade, the
  reticle, text, health.
- The design system also lights a few UI states in spark-glow (`#FFE7A3`): the ready frame of an
  ability slot, a full heavy charge, a broken poise bar. Because that color is reserved for the
  trail here, those use `spark-amber` (ready, broken poise) and `hollow-light` (full charge)
  instead.

## 2. In the world

- **Silhouette first.** The player, enemies and pickups read as flat shapes.
- **Outlines.** Every character and enemy has a 1 px dark colored outline, never black. **The
  player always has the highest-contrast outline in the room**: `dream-night` (`#1C2147`), the
  darkest value. Husks use `hollow-deep` (`#2A2540`).
- **Grounding shadow.** Every character, enemy and prop sits on a small dithered `hollow-deep`
  ellipse, soft and directly underneath (never cast sideways), so position reads on pale floors:
  20 × 6 world px under a Kindled, a Husk's scaled by its radius against the player's (17 × 5 and
  33 × 10). A prop's (the chest, the Sparkglass chip once it is a sheet) follows ART's rule (answer
  on #69): as wide as the widest of the lowest 3 opaque rows of its frame plus 4, and 6 high, or 3
  high when the shadow is narrower than 16 px, computed once per sheet frame at load
  (`propShadow.ts`): the chest's comes out 32 × 6, the Sparkglass chip's 9 × 3. The rule is for
  props only; the Husks keep their scaled shadows.
- **Husk cores.** The bright `husk-core` gets a 1 px `hollow-deep` ring wherever it shows, so it
  never merges with the pale floor.
- **Telegraphs.** During a wind-up the whole Husk turns telegraph pink (dark pink shade and
  outline) and pulls back from its target. It blinks while the attack still tracks the player and
  holds solid once the aim locks. Ground decals in the same colors: the Peeling's dotted lunge
  line, the Nutshell's slam circle: a dark-pink 1 px pixel circle with a telegraph-pink ordered
  dither inside it, filling in as the wind-up runs from every 4th pixel to every other pixel
  (Bayer level 4 to 8, `slamDitherLevel`). Dither only, no translucent disc (ART 2026-10-17).
- **Invulnerability.** The player flickers on alternate frames while invulnerable (dodge
  i-frames and the post-hit grace).
- **Whole-pixel effects** (ART's answers to #61, 2026-10-17). The engine's own effects are built
  from whole pixels in palette tokens at B density, with no anti-aliasing and no alpha anywhere;
  the shapes come from one pure helper, `apps/client/src/render/pixelShapes.ts` (pixel circles,
  arcs, checkers, dashes, ordered dithers, the 5 px plus), drawn by `plot` in `pixels.ts`:
  - **The slash arc** (a light's hitbox flash) is a pixel arc in the blade colour, 3 px thick
    (4 for the third hit), with a 2 px `dream-night` outline. Over the recovery's tail ticks
    (`ARC_TAIL_TICKS`) it shows as a 50 % checker of itself, on the world's checkerboard; then it
    is gone.
  - **The fx rings** (spawn-in, held, perfect dodge, regrow, Ration, the slam, the core flare) are
    1 px pixel circles; the hit ring, the shell-crack ring on a hit, is 2 px. As a ring fades it
    breaks into dashes: the circle is cut into 8 arcs and each keeps a share of its angle that
    falls with the ring's life (`dashed`), a fixed pattern by angle, never a lower alpha.
  - **Particles** are 1 px everywhere, solid for their whole life, except the perfect dodge's
    burst and the core flare, which use the 5 px plus (`plusPixels`) instead of a 2 × 2 square.
- **Poise.** A poise bar (16 × 2 inside a 1 px outline) appears over an enemy **only once it has
  taken damage**, **one bar per shell layer**, outermost on top (the Nutshell shows both of its
  layers; a broken layer is an empty track, and the inner one refills when it regrows). A crack
  notch below 30%; broken (staggered, held, or no shell left) lights the outline to mark the
  player's opening. The shell on the sprite shows the same state: one crack below 100%, three
  below 30%, fragments once broken.
- **Hook-thrust (heavy).** The charge is a drawn-back stance (the sprite steps 2 px away from the
  aim) with the **charge spark** from `hookblade-fx` at the hook tip, following the charge meter's
  three stages: `spark_0` from the start through the first stage, `spark_1` in the second,
  `spark_2` held at full charge; `spark-amber`, the full charge in `husk-core` (never spark-glow). The thrust is a **straight line** hitbox
  flash along the aim, as wide as the hitbox, in `hollow-light` with the player outline, where the
  light attack is an arc. A held Husk shows **pinned on the line**: the line runs out to it for the
  hold, and a `hollow-light` ring snaps shut on it.
- **Haul.** The chain and hook are the `hookblade-fx` sheet (`packages/shared/assets`), white on
  transparent and tinted at draw time: one `chain_link` per 16 px from the hand to the hook, the
  `hook` cell rotated to the throw angle around its shank end, all in `hollow-light` with a 1 px
  player outline. On a hit every link swaps to `chain_link_taut` in `spark-amber`, the hook to
  `hook_set`, over a straight `spark-amber` line while the target, or the player, slides along it.
  No new signal color: the chain is the player's weapon, so it uses the weapon's tokens.
- **Chests.** ART's `prop-chest` sheet ([`sprites.md`](sprites.md) §4): closed with the clasp glint,
  the lid rising once when it opens, then open and held; the engine adds only the grounding shadow
  under it. A chest is solid (`combat.md` §2), so the Kindled and the Husks circle it.
- **Sparkglass pickups.** ART's `prop-sparkglass` sheet (on disk, `packages/shared/assets/sprites/prop-sparkglass.png`;
  [`sprites.md`](sprites.md) §4): the 9 × 11 chip with its 2-frame glint at each pickup's position, keeping the sim's fly-out
  and magnet motion, with a grounding shadow by the prop rule above. The engine's 7 × 9 chip in
  `spark-amber` and `spark-ember` on a `hollow-deep` outline is only the fallback while the sheet is missing.
- **Aim.** The reticle marks the exact 360° aim: four broken rims on the diagonals around a spark,
  `hollow-light` with a `ui-outline` outline (never a cross or plus). With the mouse it sits on the
  pointer, as the cursor (UI camera, UI px); on the gamepad (Playtest 2) it is drawn in the world
  `juice.padReticleDistPx` (32 sim px, 64 world px) out along the aim, and snaps onto the
  soft-locked Husk while there is one, so the stick's aim is always visible.
  Sprites turn to the nearest of 8 facings, in sheet order **S, SE, E, NE, N, NW, W, SW**
  (`apps/client/src/render/facing.ts`).
- **Haul guide** (gamepad only). While the Haul is ready, a dotted line runs from the player along
  the aim to the Haul's range: 1 px `hollow-below` dots every 4 px (the wall-face colour, 4.8:1 on
  the floor; `hollow-dusk` was 1.7:1 and vanished at couch distance), never a signal color. It
  stops at the first wall along the aim (the hook projectile's own wall test), so it never runs
  into the Hollow. Hidden during the cooldown (so also while the hook is out) and when the slot
  is locked.
- **Room.** Drawn from ART's tile sheet (`tiles-cave`, [`sprites.md`](sprites.md) §10), light from the
  top left. Floors are quiet pale `hollow-lavender` grit with a few `hollow-light` flecks, so the pale
  Husks and the Kindled read on them. A `hollow-dusk` dither shades the floor at the foot of a wall face
  and east of a wall. Wall faces (a wall above floor) are rough `hollow-below` stones with `hollow-dusk`
  light on their top left and `hollow-deep` joints, under a lit `hollow-dusk` lip. Wall tops are dark,
  `hollow-deep` with `hollow-below` pits, so solid ground reads as the Hollow's dark and the walkable
  floor is the only pale shape; an open side of a top gets a `hollow-deep` outline and a lit rim. Outside
  the room is `hollow-deep`.
- Pixel rules: whole pixels only, flat shading in 2–3 steps, dithering instead of gradients. The
  canvas runs at device resolution and each grid is drawn at **whole device pixels** per pixel:
  the world camera at `zW` per world px (2 in a 1080p browser window, a 960 × 456 view), the UI
  camera at `zU` per UI px (3 there; 4 fullscreen, as in M1). Both are chosen in device pixels,
  not CSS pixels (`apps/client/src/game/view.ts`): on a display scaled to 125 % a CSS zoom of 3
  would be 3.75 device pixels and 1 px strokes would come out 3 or 4 wide at random, which is
  what made the start screen's text look wrong in Playtest 2.

## 2a. Which grid draws what (ART's answers to #32, 2026-12-08)

One rule: **anything that is a thing in the world is on the world grid, anything the player operates is
on the UI grid.** Each of the five calls MAIN raised on the G1.5 engine PR follows from it.

1. **Engine drawings at half M1's size beside v1 sprites: moot.** The v1 sheets are retired (G1.5g);
   every sheet and every engine world drawing is at 1 world px per pixel, so there is no mixed density
   to judge. Keep it that way: a new engine drawing is made in world px at the sheet's density, never
   scaled.
2. **Chests as room art, pickups as engine drawings: moot.** Both are ART's sheets now (`prop-chest`,
   `prop-sparkglass`, [`sprites.md`](sprites.md) §4) drawn as sprites with the prop shadow. The
   Sparkglass chip's engine drawing is only the fallback while its sheet is missing; the engine keeps
   the fly-out, the magnet motion and the shadow, and the glint is the sheet's.
3. **Reticles: keep.** The mouse reticle is the cursor, so it sits on the UI grid (UI px, UI camera)
   and stays one size at any zoom. The pad reticle is a mark in the world (out along the aim,
   snapping to the soft-locked Husk), so it is on the world grid at 1 world px per pixel. Same
   four-broken-rims-around-a-spark drawing in both; do not merge the grids.
4. **Hit flash follows the sheet's density: keep.** It is a fill tint of the sprite (`setTintFill`
   with `signal-hit`), so it is exactly the sprite's own pixels at whatever density the sheet has;
   the engine adds no flash shape. It stays `juice.hitFlashFrames` during hitstop (section 1).
5. **Interact prompt on the UI grid: keep.** The prompt is text and a controller glyph, and text is
   UI-grid BitmapText. It is placed over the target by converting the target's world position once
   (`toUi`), so it is crisp and the same size at any zoom and never scales with the world camera.

## 3. HUD

HUD elements sit in the **four corners of the world view** (its rectangle in UI px, rounded
inwards), 8 UI px in from its edge, and never over the center where the fight happens:

| Corner       | Contents                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Top left     | HP bar (64 px, ticks every 10 HP, recent loss in ember, all ember below 25%), the dodge slot and the two consumable slots (icon, count; sunken when empty, lit while a Ration heals) |
| Bottom left  | The weapon: name and tier pips, light combo pips, heavy charge meter (3 stages of the charge window), 3 ability slots                                                                |
| Top right    | Room counter, "ROOM 2/3"                                                                                                                                                             |
| Bottom right | Sparkglass counter                                                                                                                                                                   |

- **Ability slots** (20 × 20; the dodge slot is 14 × 14): the cooldown sweep darkens the remaining
  time clockwise from 12 o'clock, with whole seconds on top. Locked slots show a lock in
  `hollow-dusk` in a sunken frame, with no key hint. A slot's frame lights briefly when it comes
  back.
- **The HUD never hides the room** (Playtest 2). The camera may scroll past the room's edges by
  the panels' extents (their safe margins, read from the panels the HUD drew), so a player
  standing in a room corner is always drawn in the clear area between them; a room that fits the
  area the HUD leaves free is centered in it (`apps/client/src/render/camera.ts`; the margins go
  from UI px to world px through the two zooms). And while the player or a hostile is behind a
  panel (its body projected from the world onto the UI grid), or on the holding the Kindled or Kesh (while he
  can be talked to; ART on #95; props never count, his rock included, `panelsBehind`), the panel's fill and frame turn
  into a **50 % checkerboard
  dither** of `ui-panel` (every other pixel shows the room) and its ink, bars, icons and glyphs
  stay solid: the readout keeps its contrast and the colours stay in the palette, where an alpha
  fade would blend off-palette and drop the ink to 2.4:1.
- **Party portraits** are hidden in solo.
- **Key hints** are controller glyphs from the glyph sheet, for the active device
  ([`controls.md`](controls.md) §5): the gamepad preset's buttons in pad mode, the keyboard keys
  and mouse buttons otherwise. A binding the sheet has no cell for falls back to its text label.

## 4. Panels and type

- **Panels** are dark fired clay: `hollow-deep` face, a raised 1 px `hollow-below` bevel on the top
  and left, a 1 px `dream-night` outline with chamfered corners and a hard 1 px drop shadow. Menu
  panels add a thin glowing `spark-amber` rim, cracked open at the corners; HUD clusters use the
  plain variant so the rim doesn't compete with the fight.
- **Fonts** (both SIL OFL): **Silkscreen** for labels and numbers, **Tiny5** for sentences (stats,
  descriptions, lore), 11 px line pitch. The game never draws text with the browser's font
  rasterizer: both faces are converted by `tools/bitmap-fonts.py` into 8 px pixel atlases
  (`packages/shared/assets/fonts`, white on transparent, no partial pixels, the same on every OS
  and browser), and every piece of text is a BitmapText from those atlases, tinted by color token
  (`label`, `body` in `apps/client/src/render/text.ts`; nothing else creates text, which ESLint
  enforces). The one exception is typed text: usernames, passwords and Kindled names are real HTML
  inputs over the canvas, in Tiny5 at 8 game px ([`accounts.md`](accounts.md)). Labels and numbers are 8 px, titles 16 px, the title screen 24 px: the 8 px glyphs
  scaled by a whole number, so every font pixel stays a crisp 2×2 / 3×3 block. Line pitches are
  10 / 18 / 24 (body 11). Every text sits on whole pixels (`place`, `label`, `body` round) and both
  faces have whole-pixel advances, so a line never drifts onto half pixels. The Old Letters have
  their own sheet (`letters.md`).

- **Lore and flavor text** is muted `hollow-dusk` (`#A99FC4`), always below a divider, never italic.
- **Pale ink needs a panel under it.** `hollow-light` and `hollow-dusk` are meant for `ui-panel`
  (12.8:1 and 5.9:1); on the pale floor they are 1.3:1 and 1.7:1. So every word and glyph in the
  UI sits on a panel, where it is never below 4.5:1 against what is directly under it.
- **Words over the world are dark ink.** Text drawn straight over the world without a panel (the
  floaters BREAK and CRACK, the room banner and its sub line, YOU FELL, SHARD CLEARED) is
  `hollow-deep` (`worldWord` in `text.ts`): 10:1 on `hollow-lavender` and 11:1 on `husk-shell`,
  the pale floor and shells it lands on. Like all text it is UI px, on the UI camera, placed at
  its world position projected onto the UI grid and rounded to whole UI pixels. Nothing under it: no panel, no shadow, no box, and no rim
  (a rim fills the 1 px counters of a letter with its own color and E reads as B). `dream-night`
  would read 10.6:1, but it stays the Kindled's outline, the darkest value in the room.
- **Coloured numbers and pickups over the world carry a 1 px `dream-night` drop shadow.** The
  damage numbers (`choir-flame`: 1.9:1 on the floor, where `spark-amber` is 1.2:1) and the
  pickups (`+1 RATION`, Sparkglass, `PERFECT +N` in `spark-amber`) are `shadowed` in `text.ts`:
  the text drawn twice, the shadow copy 1 game px below (also at 16 px), then the ink on top. They
  are legible by the dark edge under every stroke, not by the ink-on-ground ratio. Never a signal
  colour.
- **No alpha fades on text.** An alpha fade blends the ink off-palette. Floaters and banners
  stay solid and leave in whole steps: a 2-blink pop over the last 200 ms of a floater's life
  and the last 300 ms of a banner's (`blinkOut` in `text.ts`), the same timing the fades had.
- **Toasts and the away card** ([`holding.md`](holding.md) §13, M2 Task 7). A toast is one body
  line on a plain panel bottom left of the view, ART's 12 px glyph for its kind before it (the
  toast glyph sheet, drawn untinted at 1 UI px per px, vertically centred on a line as tall as
  the glyph, one HUD gap before the text), the newest at the bottom, two at most; it holds 3 s
  and then goes in one frame: no blink pattern and no alpha (the decision log, 2026-10-15). The
  strip draws over everything on the UI camera and takes no input; a body behind it dithers it
  like any HUD panel. The While you were away card is a menu panel centred on the view: a
  Silkscreen title, the lines in Tiny5 (the skills line with the "→" glyph, in both atlases since
  #109), and under a divider the muted "Press anything to wake." (the one "press X" line allowed,
  since any input closes it); it appears and goes in one frame. מת in the Writ-dark toast is
  drawn from the letter sheet, as on the HUD chip, never from the fonts.
- **The Narrator** (creation, M2 Task 9; ART: "That's the Narrator's voice everywhere, and the UI kit will keep
  it"): one Tiny5 line at the foot of the screen, centred, in muted ink (`hollow-dusk`), with no speaker label and
  no panel (the menu background, or the black screen of creation's opening and closing, `dream-night`, is under
  it). A line longer than the width wraps centred to two rows (16 UI px margins), never to a smaller font; a test
  holds every Narrator line in `creation.json` to two rows. It shows only the line the moment calls for
  ([`accounts.md`](accounts.md), Creation) and changes in one frame.
- **Rarity** also shows as tier pips, never by color alone.

## 5. Start screen

One weapon per run: the start screen shows the weapon roster as cards. The Hookblade card has its
tier pips, a Tiny5 stat line and its lore below a divider; the other weapons show as locked
("???", a lock, no stats). Only an unlocked weapon can be picked, and it can't be swapped mid-run.
The key hints at the bottom sit on a plain panel sized to them over the shore strip, with the
Kindled standing beside it on the floor (the ink would be under 2:1 on the floor itself).
