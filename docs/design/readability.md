# Visual readability

How the fight is drawn so that everything that matters reads at 1× in a busy room. Two pixel grids
(G1.5): the **world** renders at 2× (one sim pixel is two world px, a tile 32), in a view of up to
960 × 432–540 world px that flexes with the window; the **UI** keeps M1's 480 × 270 design in UI
px. Every sheet (ART's sprites, the chest, the room tiles, hookblade-fx) and the engine's own world
drawings (shadows, decals, the slash arc and thrust line, particles, rings, poise bars, the pad's
and touch's reticle, the Haul guide, the touch aim line) are at 1 world px per pixel, on the world camera; sim lengths
(reach, radii, `*Px` tuning) are ×2 there.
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
  **`dream-night` is the Kindled's alone as a sprite colour** (outline and inside the figure, Kesh included as a Kindled-kin); no
  enemy, prop or pickup sheet carries it. The one world use besides is the Dream-Spawn's two doubled shadows, drawn by the engine
  on the ground as flat dither under the figure (never on a sprite, never an outline), so the Kindled still has the only
  `dream-night` outline in a room.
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
  holds solid once the aim locks. Ground decals in the same colors: the Peeling's lunge
  line, the Nutshell's slam circle: a dark-pink 1 px pixel circle with a telegraph-pink ordered
  dither inside it, filling in as the wind-up runs from every 4th pixel to every other pixel
  (Bayer level 4 to 8, `slamDitherLevel`). Dither only, no translucent disc (ART 2026-10-17).
- **The client has two alphas** (ART on #583, 2026-12-28). Nothing else blends: everything is solid, a dither,
  hidden or blinked.
  1. **The perfect dodge's slow-mo dim**, the only one a player sees. While the slow-mo runs (`slowmoMs`, 300 ms of
     real time) one rectangle of `hollow-deep` (`Palette.hollow`) at **0.28** (`SLOWMO_DIM_ALPHA` in `GameScene.ts`)
     lies over the world view and **under the whole UI layer**. The line is the two grids' (section 2a). **Above the
     dim**, on the UI layer: the HUD, the words over the world (floaters and banners), prompts, hover tips, the mouse
     reticle (the cursor) and the touch controls. **Under it**, on the world layer: the room, the bodies, the
     telegraphs and the effects, and also every mark the engine draws in the world, which are the poise bars, the
     stand-down mark, the charge meter, the pad's and touch's reticle, the Haul guide and the touch aim line. No word
     is darkened. **Kept as built** (ART, #590): those marks belong to things in the room and move with them, so they
     darken with the room; lifting them above the dim would split the world's picture in two for 300 ms. The mouse
     reticle stays undimmed because it is the cursor. The dim comes and goes in one frame, with no fade, and it is
     part of the perfect dodge's feel (`combat.md` §7; the tint is named in its §11). No dither: a checker over the
     whole view would hide half the room's pixels in the moment the player is reading them. No removal: without it the
     slow-mo has no mark of its own on the room. It is allowed to blend off-palette because it is a treatment of the
     room's picture and not a thing in it, it lasts 300 ms and it says no state by itself. Words stay above it on
     purpose: they are UI, and under it the amber of `PERFECT +N`, born on the slow-mo's first frame, would be dimmed
     with the room.
     **Seen and confirmed** (#587, `docs/screenshots/587/`: `01-` and `02-`, the slam telegraph without and with the
     dim; `04-` and `05-`, a hit flash). The dim reads at once as a mark on the room. `BREAK` is in plain
     `hollow-deep` and `PERFECT +1` in plain `spark-amber` with its shadow. The ground darkens behind them, so dark
     ink on the floor goes from 10:1 to 5.9:1 (the ink is the dim's own colour and would look the same under it). The
     telegraph is still plainly pink (drawn about `#ad3c6b`, its outline `#72254c`; on the floor 2.7:1 to 2.4:1, the
     outline 5.7:1 to 4.1:1), and the slam's dark-pink ring still bounds it. A hit flash on the slow-mo's first frame
     is a pale grey (about `#c4c2ca`), not pure white: it still reads as a pale body inside its outline. The perfect
     dodge's own afterimage is under the dim too (`spark-glow` comes out a tan, about `#c4b187`, inside its solid
     `hollow-deep` outline): it still stands out as a warm, pale shape on the grey. The poise bars are under it on
     `02-` and `05-` and still read by their outline. Not seen: a hurt flash, a lunge line or a banner under the dim;
     the charge meter, the pad's reticle, the Haul guide or the aim line under it; and the 300 ms in motion. This is
     accepted for 300 ms. Nothing else takes its alpha or its shape as a precedent: not a pause, a menu, a disabled
     slot or a second effect.
  2. **F3's hitbox shapes** (`world.ts`), a developer's overlay that must show the sprite under it.
- **Invulnerability.** The player flickers on alternate frames while invulnerable (dodge
  i-frames and the post-hit grace).
- **Whole-pixel effects** (ART's answers to #61, 2026-10-17). The engine's own effects are built
  from whole pixels in palette tokens at B density, with no anti-aliasing and no alpha anywhere (the slow-mo dim
  above is a treatment of the view, not an effect of this list);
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
- **Haul.** The cord and hook are the `hookblade-fx` sheet (`packages/shared/assets`), drawn in its own
  colours (`tinted` false). The line is **one thin cord** from the hand to the hook: `chain_link` (the
  sheet's name) is a 7 px length of twisted strand (a 1 px `dream-night` outline above and below a body row
  of `watcher-stone`, `husk-shell` and `watcher-iron` pixels), `chain.spacing` 7 so the lengths lie end to
  end, the last one on the hook; the `hook` cell is rotated to the throw angle around its shank end. Two
  reads, by colour: **flying**, the cord is steel and the hook steel; **set** (a hit, while the target or
  the player slides along the line), every length swaps to `chain_link_taut`, the same cord in
  `spark-amber` with `spark-ember` twist pixels inside the same outline, and the hook to `hook_set`. The
  taut cord carries the amber itself; the engine draws no straight line under it (a line under tiling
  lengths showed only as slivers). Amber inside a dark outline is readable on the pale floor (the
  outline carries it, as it does for the Sparkglass pickup) and means what it always means for the Haul:
  the pull. The lengths lie end to end with no floor between them at any angle; on a line off the axes
  neighbours overlap by up to 1.4 px at a joint (nothing overlaps on a screen axis), which shortens or
  doubles a twist pixel there, and the cord steps 1 px sideways every few lengths, a line within a px of
  straight wobbling by up to a px every length or two. At play size that reads as one slightly kinked,
  hand-laid cord, and it is accepted (#514, judged on `docs/screenshots/514/`; the fix if it is ever
  refused is a one-pixel overlap rule in the engine, not the cell). No new signal color
  and none of the reserved ones: the cord is the player's weapon, so it uses the weapon's tokens.
- **Chests.** ART's `prop-chest` sheet ([`sprites.md`](sprites.md) §4): closed with the clasp glint,
  the lid rising once when it opens, then open and held; the engine adds only the grounding shadow
  under it. A chest is solid (`combat.md` §2), so the Kindled and the Husks circle it.
- **Sparkglass pickups.** ART's `prop-sparkglass` sheet (on disk, `packages/shared/assets/sprites/prop-sparkglass.png`;
  [`sprites.md`](sprites.md) §4): the 9 × 11 chip with its 2-frame glint at each pickup's position, keeping the sim's fly-out
  and magnet motion, with a grounding shadow by the prop rule above. The engine's 7 × 9 chip in
  `spark-amber` and `spark-ember` on a `hollow-deep` outline is only the fallback while the sheet is missing.
- **Aim.** The reticle marks the exact 360° aim: four broken rims on the diagonals around a spark,
  `hollow-light` with a `ui-outline` outline (never a cross or plus). With the mouse it sits on the
  pointer, as the cursor (UI camera, UI px); on the pad and on touch it is drawn in the world
  `juice.padReticleDistPx` (32 sim px, 64 world px) out along the aim, and snaps onto the
  soft-locked Husk while there is one, so the stick's aim is always visible.
  Sprites turn to the nearest of 8 facings, in sheet order **S, SE, E, NE, N, NW, W, SW**
  (`apps/client/src/render/facing.ts`).
- **Haul guide** (pad and touch, never the mouse: `game-design.md` → Controls → "Seeing the aim", GAME DESIGN on
  #592). While the Haul is ready, a dotted line runs from the player along the aim to the Haul's range: 1 px
  `hollow-below` dots every 4 px (the wall-face colour, 4.8:1 on the floor; `hollow-dusk` was 1.7:1 and vanished at
  couch distance), never a signal color. It stops at the first wall along the aim (the hook projectile's own wall
  test), so it never runs into the Hollow. Hidden during the cooldown (so also while the hook is out) and when the
  slot is locked.
  **Built and seen** (#591, `Palette.guide`; `docs/screenshots/591/`, the pad and touch before and after): in
  `hollow-dusk` the line was all but gone at 1x; in `hollow-below` it can be followed from the Kindled through the
  reticle to its far end. It is a thin, quiet line at 1x, and on plain floor that is enough: a guide is not a thing in
  the room, and it stays quieter than a body or a telegraph. Not judged: a real phone or couch screen, and the line
  among Husks or under the slow-mo dim. If it proves too faint in play, the one change is heavier dots (2 × 2 every
  6 px, the same colour), never a brighter colour or a solid line.
- **Touch aim line.** While an attack or ability button is dragged, the same dots (colour, start and step) run
  `touch.aimLinePx` (56 world px) along the aim. It shows direction, not reach, so **it has no wall test** (#593), like
  the reticle: past a wall face its dots are the face's own colour and all but vanish. While the Haul is ready the
  guide lies along it and says the same direction. **As built** the two are drawn separately to different ends, so at
  many angles some of the line's dots land 1 px beside the guide's and the shared stretch looks thicker or ragged.
  **The rule:** where the guide reaches at least as far as the aim line's end, the aim line is not drawn. **Built**
  (#594, `aimLineShows`) and seen (ART, #599; `docs/screenshots/594/`): at 215 degrees the guide alone is evenly dotted
  and the doubled dot beside the reticle is gone; cooling, the aim line stands alone as before. **Where a wall cuts the
  guide short of the aim line's end, the aim line is still drawn over it, as built (confirmed, #599):** the aim line has
  no wall test and there it is what still says the direction; the ragged stretch is at most the aim line's own dots, and only those before the wall.
  That case was not on a shot.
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

## 2b. The new telegraph shapes and enemy marks (ART's answers to #225, 2026-12-09)

The shapes the enemy specs of #159 ask for (`game-design.md`, Enemy mechanics per family). They add **no color and no signal**: everything is the Peeling's and the Nutshell's drawing (section 2, Telegraphs) in other shapes, and every size is the spec's sim length ×2 in world px. They are whole pixels from `pixelShapes.ts`, no alpha. A shape that is not in `pixelShapes.ts` yet is a proposal for `lead-dev` (below).

**The rules every decal keeps.**

1. **Pink means a wind-up before something that hurts.** Telegraph pink and its dark shade are used only for a decal or a wind-up pose that ends in damage. A ring or line that only moves or marks (the Storm-Husk's Draw, a bed still growing) is drawn in a non-signal token, below.
2. **Projectiles and live attacks are never pink.** The decal is the warning; what flies or sweeps is drawn in its maker's own colours with a `hollow-deep` outline: the Cast-off in `unwritten-tar` and `unwritten-sail`, the Tablet-Wraith's tablets in `sleeper-soil` with a `sleeper-ochre` drip, the Choirs' beams, rings, columns and blades in `choir-flame` with a `choir-gold` leading edge and `choir-flame-deep` shade, the Cloud-Husk's core and the Mahaway's tablets in their sprites' own ramps.
3. **Fill, then lock.** Every decal fills in as the wind-up runs, exactly as the slam circle does (the `slamDitherLevel` ramp, Bayer level 4 to 8, by the share of startup elapsed). While the attack still tracks, the decal turns with the target; at the lock it stops turning. What **blinks** while the attack tracks is the enemy's own body (the sheet's telegraph frames, or the stand-in: `blink` in `characters.ts`, `telegraphBlinkHz`), solid once it locks; a ground decal never blinks, so the tracking-versus-locked read is the body's blink and the decal's turning, not the decal's. (ART, #429, 2026-12-14: the rule is changed to the built behaviour; `world.ts` `drawTelegraphDecal` draws the Peeling's and the Scratcher's lunge line growing from 35% to full length over the startup and turning with `attackDir`, with no blink and no change at the lock except the end mark's centre pixel, which arrives when the startup is out. A blinking decal was the alternative and is not requested: the body already blinks, and a blinking 2 px line over a pale floor would read as the invulnerability flicker. The new decals of this section follow the same split.) A decal of an attack that never tracks (`trackMs` 0) is solid from the first frame. The fill's colour never changes between the two.
4. **Edge first, fill inside.** The outline is a dark-pink 1 px line (a pixel circle, arc or line) at the attack's **full reach from the first tick**, so the player sees where it will land before it fills; the telegraph-pink dither is the fill.
5. **Under the sprites, over the fog.** Decals draw above the floor and the Cloud-Husk's fog and below every sprite (as the slam circle does), so nothing that can hurt is hidden. At most one decal per attacker shows at a time.
6. **A hit leaves no pink behind.** On the first active tick the decal is replaced by the attack's own drawing (above) or by nothing; a decal never stays for the recovery.

**The shapes.**

| Shape                     | Used by                                                                                                                                                                                 | Drawing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Ring, filling**         | Storm-Husk's Whirl (36), Fire-Husk's Burst (60), Seraph's chant pulse (72) and stomp (36), the Dream-lord's Reach (36), the Mahaway's tablet marks (14), Cherub's Ox ring at its centre, the Glowing Shell's Flare (40, centred on itself, never turns) | The Nutshell's slam circle: dark-pink 1 px pixel circle at the full radius, telegraph-pink ordered dither inside, Bayer 4 to 8 over the wind-up. Radius is the hitbox's, not the sprite's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Ring, expanding**       | Seraph's Ring of fire (to 120 px), Cherub's Ox shockwave (to 130 px), a Choir pulse                                                                                                     | The wind-up is a filling ring at the centre; at the active frames the decal goes and the **ring band** itself runs out at the spec's speed: `choir-flame` body of the spec's thickness (2 world px per sim px), a 2 world px `choir-gold` leading edge, a 2 world px `choir-flame-deep` trailing edge, 1 px `hollow-deep` outline on both sides. During the wind-up a **1 px dark-pink dashed circle** (4 on, 4 off) at the final radius shows how far it will run. The band breaks into dashes as it thins, as the fx rings do.                                                                                                                                                                                                     |
| **Beam**                  | Ophan's eyes (10 × 160 px), later Choir lines                                                                                                                                           | A dithered strip along the eye's compass line, 20 world px wide: dark-pink 1 px edges (6 on, 2 off), telegraph-pink dither inside from Bayer 2 at the moment the eye opens (700 ms before the beam; the line is drawn at once, the spec's rule) to Bayer 8 at the shot. The active beam is a solid `choir-flame` strip with a 4 world px `choir-gold` core line and `hollow-deep` edges, 150 ms, then gone. The beams of a formation are all on the floor together, so the safe cells read as the undithered squares.                                                                                                                                                                                                                |
| **Line**                  | Peeling's lunge (as built), Cloud-Husk's Strike (90), Figurehead's Grab (56), Rind-Eel's Lash (56 long, 10 wide = 20 world px, #513), Seraph's dive (140), Cherub's lion (140) and eagle (112 out)                                      | The Peeling's lunge line (a solid 2 px line, as built), widened to the hitbox: a dark-pink outline with a telegraph-pink dither inside once the hitbox is wider than 6 world px. Length is the spec's, drawn from the attacker's centre; it turns with the aim while tracking and holds at the lock (the decal itself does not blink; see rule 3). A dive's landing blast (28 px) is a filling ring at the line's end.                                                                                                                                                                                                                                                                                                                                                                                    |
| **Cleave**                | Fire-Husk's Scorch (90°, 40 px), Veil-Cutter's Cut (100°, 32), Blank Captain's strokes (110°, 36), Felled Gardener's Prune (**180°**, 36), Yawn (90° cone, 100)                         | A pixel **sector**: the arc at the full reach and the two bounding radii in dark-pink 1 px, the dither inside, Bayer 4 to 8. A 180° cleave is the half disc in front of the attacker, its flat edge across the attacker's centre; it never wraps behind it. It turns with the aim while tracking and holds at the lock. The Veil-Cutter's X is two crossed 2 px dotted pink lines inside its 100° arc outline, instead of a fill, so it reads as two strokes. The Captain shows only the stroke coming: stroke 2's decal appears when stroke 1's recovery ends, never earlier.                                                                                                                                                       |
| **Rope line**             | Figurehead's Grab                                                                                                                                                                       | A **line** of 56 px, as above. On a hit the decal goes and the rope is drawn in `watcher-bronze` and `wheel-brass-dark` with a `hollow-deep` outline, one link per 8 world px, from the Figurehead to the held Kindled (24 px behind it); the held Kindled gets no pink and no flicker (the flicker means invulnerable). The rope snaps (a perfect dodge or a stagger) as 3 dashes flying apart for 4 ticks.                                                                                                                                                                                                                                                                                                                         |
| **Bed ring**              | Felled Gardener's Sow (20 px)                                                                                                                                                           | The bed is a prop (thorns in `wheel-patina`, `sleeper-ochre` and `hollow-deep`, one sprite per growth stage), and its ring decal is **not pink while it grows**: a `sleeper-ochre` 1 px circle with a `sleeper-ochre` dither that gains one Bayer level every 500 ms over the 3 s, so waiting players read it as a clock. For the last 1,000 ms the ring turns telegraph pink (dark-pink outline, pink dither, Bayer 4 to 8), which is the wind-up the 400 ms floor asks for. The bloom is the thorn sprite for 200 ms; a wilted bed is the ring breaking into dashes.                                                                                                                                                               |
| **Draw ring** (no damage) | Storm-Husk's Draw (72 px), Chorister's chant (96 px)                                                                                                                                    | Not pink: a `hollow-below` 1 px dashed circle (4 on, 4 off) at 72 px with a `hollow-dusk` dither inside from Bayer 2 to 6 over the 1,000 ms, and **inward chevrons** (3 px, `hollow-below`) at 8 compass points that march one world px inward every 2 ticks during the 700 ms pull. `hollow-below` is the flake tone on the pale floor (4.8:1) and no signal. The gamepad's Haul guide uses the same token as a dotted line along the aim only, and does not look like a ring. No new token is needed. The Chorister's chant uses the same dashed circle and dither at 96 px, Bayer 2 to 6 over its 1,200 ms, with no chevrons (it pulls nothing). Her wind-up pose is not pink; the pulse is a one-tick `hollow-below` ring flash. |

**Marks on the enemies.**

- **Cloud-Husk glint.** The pale spark is `husk-core` (`#FFF4C7`) as a **5 px plus** (`plusPixels`, the core flare's shape) with its 1 px `hollow-deep` ring, drawn on the core's position inside the fog, for the glint's 600 ms, blinking at 4 ticks on, 4 off, and solid for the last 200 ms. It is not white (`signal-hit`) and not `spark-glow` (the dodge trail), and the pink line on the ground only appears for the last 400 ms of the wind-up, so the glint never has to share a frame with pink for more than that. No new token.
- **Ophan's open eye.** Closed, an eye is a `hollow-deep` slit in the ring; open, it is `wheel-eye` with a `husk-core` pupil. As it **widens** (the 700 ms before the beam) the eye turns telegraph pink, as the Husks' wind-up does, two stages of 350 ms; the beam's line on the floor starts at once. A shut eye (hit while open) is a `hollow-below` scar for 9 s. Open eyes are the only pink on an Ophan, and only while the beam is coming.
- **Seraph.** The chant is three beats, each a `choir-gold` pulse ring of 2 px at the beat (0, 600, 1,200 ms) and a wisp of three Greek letters (ΑΓΙΟΣ) rising in `choir-paper` with a `hollow-deep` 1 px outline, one per beat; the pulse's own filling ring is pink from 1,200 ms. Phase 1 is the two wings over the face (plating shows as a `choir-paper` mask), phase 2 the two wings over the feet, phase 3 the wings spread and the shadow gone from under it (it is hovering: its grounding shadow shrinks and stays on the floor). It cannot be hurt during the chant: it holds the pose and shows no poise bar.
- **Cherub's four faces.** One face shows toward the viewer at a time in the body's front frame; the four plates sit on the plate row, each a 24 poise bar in the usual style. The face that is about to act turns telegraph pink for its wind-up (the lion's paw, the ox's brow, the eagle's brow), the human face never pink. A broken plate shows as a cracked mask, the face's pattern gone for the fight. The sword is `choir-flame` and `choir-gold` and never pink; a faster turn after each lost face is shown by more afterimage dashes behind the blade, whole pixels, no alpha.
- **Rind-Eel, submerged and stranded** (#466). Submerged it is not drawn: only a **ripple at its crack**, two broken `hollow-below` and `hollow-dusk` ellipse rings (about 9 and 15 world px across the crack) and three `husk-core` pixels, no pink, no outline, and nothing the Hookblade can target. Surfaced it is a flat ribbon of mottled `husk-shell` and `hollow-lavender` with `hollow-dusk` cross-creases, a frilled edge and a dim `husk-core` and `hollow-light` dashed line down its middle (a few light pixels, not one bright point), `hollow-deep` outline; no joints, no plates. Its wind-up body is all telegraph pink like the Peeling's. Hooked out of its crack (more than 24 px) it lies flat on the floor with no crack under it and no ripple: that is the read that it cannot sink. Concept picture: `media/husks-rind-eel.png`.
- **Glowing Shell, awake** (#466). Asleep it wears the stand-down mark (section 2d); awake (struck, or its carrier over 20 glass) the mark is gone and a poise bar shows, the body unchanged; the Flare's wind-up turns the whole body telegraph pink while the 40 px ring fills under it. Concept picture: `media/husks-glowing-shell.png`.
- **Fire-Husk's 14 s clock ring** (ART's answer to #466, 2026-12-20; what it must say is in `game-design.md`, the Fire-Husk paragraph). It is a **clock, not a hit**: no telegraph pink (the Burst's own 120 world px ring is the only pink the Fire-Husk shows besides the Scorch), no `signal-hit` white, no `spark-glow`. Whole pixels from `pixelShapes.ts`, no alpha, no digits, in world px.
  - **Shape and place.** A ring of **14 slots, one per second**, clockwise from 12 o'clock, each separated from the next by a 2 px gap. Its centre is a point **22 world px above the Husk's feet** and it does **not shrink** with the shell (the Husk shrinks inside it); the band is 28 world px out (radius 27 to 29 for the first 11 slots), so it is 56 world px across, under a quarter of the Burst's 240 and always inside it. It is drawn on the **overhead layer with the poise bars, above every sprite**, never on the ground decal layer (rule 5), so another enemy, the Husk's own shell and the fog do not hide it; it moves with the Husk.
  - **How much is left.** The ring **fills** over the 14 s from the wake (the spec's "fills slowly"): filled length is the time spent, the empty arc the time left, readable as a share of a circle with no counting. Filled slots are `spark-ember`; unfilled slots are `hollow-below` (the flake tone, 4.8:1 on the pale floor); a 1 px `hollow-deep` outline on both sides of the band keeps it readable on any floor. The fill advances smoothly by pixel, not slot by slot.
  - **The last 3 s.** The last three slots (slots 12 to 14) are **4 px thick** (radius 26 to 30) from the first frame, so a still frame already shows where the end is; as they fill they turn **`spark-amber`**, not ember. The change is of thickness and colour, so it reads in a screenshot and with no blinking; the ring never blinks. At 14 s the ring is full and stays full while a Scorch finishes and the Burst winds up (it never turns pink); it goes with the Burst's active frames.
  - **It stops with the shell.** On the tick the shell breaks (a hit, a perfect dodge on the Burst) the ring is **removed in one frame** with no fade, flash or ember left behind, and it does not come back, so the defuse is the ring vanishing; the Husk then fights on as a bare core with no ring. A shell that regrows does not apply (the Fire-Husk's does not).
  - **Not a sheet.** Engine-drawn like the Cloud-Husk glint; no new token (`spark-ember`, `spark-amber`, `hollow-below`, `hollow-deep` are all tokens). Concept picture: `docs/design-book/media/husks-fire-husk.png` (`art/clean/concepts/husks.py`, `clock_ring`).
- **Frayed on the player** (conditional on David allowing it, #216; nothing here is decided). If it is allowed: the Kindled's outline flickers between `dream-night` and `unwritten-sail` on alternate 6-tick frames, and 3 `hollow-dusk` 1 px dashes sit on the torso as torn cloth. It is not the invulnerability flicker (alternate frames of the whole sprite) and uses no signal color. A perfect dodge that clears it shows the dashes snapping back in 2 ticks.

## 2c. The rail on a boarding room (#225)

A boarding room is a ship's deck; its rail is the room's wall, and it is where the Figurehead is dragging you. It must read as **a rail, not a wall**, and as the place the drag ends.

- **Drawn as a tile**, ART's, as part of the boarding set (not the cave's walls): a low timber rail on the deck's edge, its posts `watcher-bronze` every 16 world px, a `wheel-brass-dark` top rail with a `hollow-dusk` lit top, a rope `hollow-below` between the posts, and a 1 px `hollow-deep` outline. The Hollow beyond it (`hollow-deep`) shows through the gaps between the posts, so the edge reads as an edge, not a block. Light from the top left, as everything.
- **Solid, as every wall.** The collision is the room's, not the art's: the rail is where a wall is, and the player and Husks stop at it (`combat.md` §2).
- **The slam point.** While the Figurehead holds a Kindled, the rail tile the drag is heading to carries a **dark-pink 1 px outline** around its 32 px cell and a pink dither that fills over the last 400 ms of the walk, so the slam's wall is read ahead (the player cannot move, but the party can hit the rope and the Figurehead). It is pink because the slam hurts. **Signed off (game-design.md, Figurehead):** the slam has a 400 ms startup; the cell is marked from the moment the Figurehead is within 20 px of the wall, or at once if it began there.
- **Never a signal on the rail itself.** Only the slam's cell is ever pink; the rest of the rail stays in the bronze, brass and rope tokens.
- **Sprite needs:** `tiles-ship-deck` (deck planks, the rail straight, its corners, an open gap for a gangway, a rail post as a prop), listed in the tracker as ENV-09.

**Engine proposals for `lead-dev`** (none changes a rule or a token): `pixelShapes.ts` gets the sector (arc plus two radii, 90° to 180°), the dashed circle (4 on, 4 off), the dithered strip (a line of any width with an edge pattern), and the chevron; `plusPixels` is reused for the glint. All world-grid, all whole pixels.

## 2d. A non-hostile enemy (ART's answer to #318, 2026-12-12)

An enemy with `hostile: false` (`setHostile`, EF-5: a kneeling Scratcher, a delivering Malakh, later an unstruck Glowing Shell) must read at a glance as **"this will not attack"**. The look is the same for every family and holds whatever a family decides it does when struck, and whatever the soft lock does with it (#317 is decided, see "Soft lock and aim"; #217 and #218 are open and nothing here depends on them). It uses no new sheet, no new token and no signal colour.

**What changes**

1. **The stand-down mark.** A small solid mark floats over the enemy: a **5 × 3 px downward chevron** (the V of five pixels: the two arms on the top row, then two, then the point), centred over the sprite's centre line, on the poise bar's slot. Whole pixels, drawn from `pixelShapes.ts` by `plot` on the world grid, under the damage numbers and above the sprites. It never moves relative to its enemy, and never blinks or fades: a hostile's marks all blink or flash when they mean danger (section 2), so a steady mark is the quiet one. No signal colour.
   - **Colours (ART, #353, after the first pictures).** Fill **`hollow-deep`**, outline **`hollow-dusk`** (the palette names `standDown` and `standDownOutline` swap to `T.hollowDeep` and `T.hollowDusk`). The first version (`hollow-below` fill in a `hollow-deep` outline) was two near-black tones, and the 1 px outline also filled the V's notch, so the mark read as one dark blob, a small heart (`docs/screenshots/340/stand-down-crop.png`). Now the V is the darkest thing on it (about 11:1 on the pale floor), and the outline is the light halo that keeps it readable where the backing is dark (wall tops, `hollow-deep`), where a dark V alone would vanish.
   - **The notch stays open.** The outline is drawn on the outside of the V only: no outline pixel inside the notch, that is none at x = -1, 0, 1 on the V's top row or the row above it, and none at x = 0 on its middle row (6 of the 23 outline pixels go; 17 remain: the position x = 0 on the row above the V was never an outline pixel, counted and checked against `stand_down()` in `art/clean/concepts/husks.py` on 2026-12-16). The floor or wall shows through the notch, which is what makes it a V and not a lump. The overall footprint is unchanged (7 × 5 with the outline, the V 5 × 3).
   - **Where it sits.** "Bottom row" is the **outline's** bottom row, 3 world px above the sprite's top opaque row. "Top opaque row" is that of the enemy's **resting animation** (`idle`, or its chipped frame once a shell layer is gone), taken once for the whole animation and not read from the current frame: the mark holds still while the body flinches, kneels or walks. It follows the enemy's position (a pushed enemy carries its mark), never its frame.
   - **When it shows.** Not while the enemy spawns in (`action: 'spawn'`): the mark arrives on the first tick after, as one frame. A non-hostile enemy shows **no stagger marks** either (no poise bar, no lit broken-bar outline), also when its shell is gone or it is `stagger`/`held`.
   - **Backing.** Over the floor, a wall top or another enemy's pale shell the mark reads (deep V over a light halo or deep wall; the halo carries it on dark, the V on light). The gap of 3 px means the mark does not normally overlap its own sprite; over a **Husk shell** (another enemy standing behind it) the deep V on the pale shell is the best contrast the palette has, so no special case.
   - **Over a brick wall face (ART, #461, 2026-12-16; judged on `docs/screenshots/369/`).** The three crops: over the floor and over a wall top the mark reads (deep V on the pale floor; a dusk halo on `hollow-deep`). Over a wall face it does **not** hold: the face is `hollow-below` bricks with `hollow-dusk` mortar, so the `hollow-dusk` outline is the brick's own mortar tone and the deep V on mid-dark bricks is about 2:1, and the mark is lost in the course of bricks. The wall face is also the case that happens (an enemy standing at a wall's foot has its mark 3 px above its head, on the face), more than a `hollow-deep` top. **Ruling: the shape stays (the sign itself is #348's, not decided here); where the mark's backing is a wall face, its outline is `hollow-lavender` instead of `hollow-dusk`.** The deep V on a lavender halo then reads on the bricks the way the dusk halo reads on a wall top, and nothing else changes (notch open, 7 × 5, steady, no signal colour; `hollow-lavender` is the floor's colour, not the player's `hollow-light`). The backing is read once per frame from the tile under the mark's centre pixel (the V's middle), so the halo never changes colour half-way across a mark; on the floor and on a wall top it is `hollow-dusk` as before. A mark that straddles a face and the floor takes the face's rule while its centre is over the face. It is a client change (a follow-up for `lead-dev`, #477, not approved yet: it waits on David's ticket #348), and no sheet changes.
   - **If it still reads as a heart.** The two top-row arms with a notch are what a heart's lobes look like. If David sees a heart on staging after this change, the fallback is a **filled triangle on the same 7 × 5 footprint** (rows of 5, 3 and 1 px), not a bigger mark; it is a new shape, so it waits for his answer on #348.
2. **No poise bar.** A non-hostile enemy shows no poise bar even if it has taken damage (the bar's "opening for the player" meaning is about a fight it is not in).
3. **No pink, ever.** A non-hostile enemy never shows the wind-up flash, a ground decal or the Cloud-Husk glint; it has no attack to warn of. Its sprite is the family's own sheet frame (the kneeling or carrying pose is the family sheet's job, [`sprites.md`](sprites.md)); the engine holds its facing and does not turn it toward the player.
   **A pushed non-hostile enemy** (a struck Nutshell slides) keeps playing its family's `walk` frames while it slides, and that stays: the mark, which follows it, is what says it is not coming for the player, and a separate sliding frame is not worth a sheet row. If playtests read the slide as an approach, the answer is a sprite row for a family (`sprites.md`), not a change to the mark.
4. **Everything else stays as drawn.** The 1 px `hollow-deep` outline, the grounding shadow, the husk core ring and the hit flash are unchanged: it can still be hit, and a hit must still read as a hit (`signal-hit` white for the usual frames; the mark stays under the flash and does not flash). A non-hostile enemy is not dimmed, tinted or made see-through.

**Forbidden**

- Any reserved signal colour on the mark or the enemy (`signal-hit` white, telegraph pink and its dark shade, `spark-glow`), and `spark-amber` (it means a Sparkglass pickup, a ready slot or a taut cord, and, on a hostile Fire-Husk only, the last three slots of its clock ring in section 2b: a thick `hollow-deep`-outlined ring round the enemy on the overhead layer, which no pickup, slot or cord resembles, and a mark on a non-hostile enemy never uses it; a pickup that is not Sparkglass carries none, section 2f).
- A tint, desaturation or alpha on the sprite (it blends off-palette, and a see-through enemy reads as dying or spawning), a recoloured outline, or a text label such as "CALM" or "FRIENDLY" (a word over a pale body fails the 4.5:1 rule and says too much; a surrender line is the family's own speech bubble, not this mark).
- A ring or dashed circle (the Draw ring and Chorister's chant own them) and any colour that reads as a friend on the party's side: the mark is not `hollow-light`, the player's and the weapon's colour.

**Turning hostile again** (`setHostile(e, true)`, or a delivering Malakh struck): the mark goes in **one frame**, with no fade and no flash, on the first tick `hostile` is absent. From then on the enemy is drawn as any hostile: the poise bar returns if it has taken damage, and the next thing it shows is its own pink wind-up, which is the only warning the player needs. The mark returns the same way, in one frame, if it is made non-hostile again. A kill or a leave removes it with the body.

**Soft lock and aim.** Decided (#317, 2026-12-12, `game-design.md` → Combat → Movement and aim): the soft lock skips non-hostile enemies, so the pad reticle never snaps onto one and nothing about the mark depends on a lock. Free aim at it still works and a hit on it reads as any hit (point 4). The reticle snaps back to it, mark unchanged, the frame it is hostile again.

**Engine proposal for `lead-dev`:** a `standDownMark` shape in `pixelShapes.ts` (the 5 × 3 chevron with its outline) and a read of `EnemyState.hostile` in `world.ts` (see the dev issue). No contract change: `hostile` is already on `EnemyState`.

## 2e. An enemy with no sheet yet, and the Scratcher's stand-in (ART's answer to #380, 2026-12-14)

Until a kind has its sheet the engine draws a **stand-in** (`apps/client/src/render/placeholderEnemy.ts`): a few filled rectangles in palette tokens on whole world px. It is not art and is never polished into art; it is replaced by the sheet, whole, the day the sheet lands. Judged on the shots in `docs/screenshots/266/` (the wind-up, the flight, the escape; there is no shot of the spawn-in, which is ruled from the code). Nothing here says how the Unwritten's missing pixels look (#370) or how a kneeling Scratcher is posed (#218): the stand-in shows neither.

**The rules for every stand-in.**

1. **It obeys every rule a sheet does.** Tokens only, a 1 px `hollow-deep` outline (never black, never `dream-night`), the grounding shadow, whole world px, no alpha, light from the top left (the shade on its right side). `dream-night` is the Kindled's alone in the world (section 2, Outlines), so a stand-in uses it nowhere, not as a face or an eye either.
2. **The wind-up is the whole body in pink: yes, that is the rule.** A sheet's `telegraph` frames are tinted whole (section 2, Telegraphs: "the whole Husk turns telegraph pink"), so a stand-in's are too: body, face and limbs in `signal-telegraph`, outline and shade in its dark shade, blinking with the resting look while the attack tracks and solid from the lock. A part-pink body (only the arm, only the outline) is forbidden: at 16 px wide it reads as a costume colour, and pink may never be that. The pose change that goes with it (the Scratcher's arm out, on the side it faces) is kept; pink alone must never be the only difference, the silhouette changes too.
3. **What it carries is not its body.** A mark that tells the player something other than "an attack is coming" keeps its own tokens through the wind-up: the Scratcher's lit pouch stays `spark-amber` and `spark-ember` on pink, so the player still sees which one holds the glass. The hit flash is the one thing that covers everything (it is a fill of the whole figure in `signal-hit`, as a sheet's is; section 2a, point 4).
4. **Never pink without a hit to come.** Not while it flees, not while it is staggered, not while non-hostile (section 2d).
5. **The spawn-in is the ring alone.** The engine's shrinking `hollow-dusk` ring is every enemy's spawn-in. The `husk-core` dot at its centre in the second half is **the Husks' only** (it is their core showing before the shell closes; `sprites.md` §4, `spawn`): a kind of another family gets no dot and nothing in its place. **The dot must read (ART, #461, 2026-12-16; re-ruled 2026-12-17 after #476 was built).** The dot is the Husk core of section 1, so it wears that rule's ring (a `husk-core` gets a `hollow-deep` ring wherever it shows). **The premise of the first ruling was wrong:** the dot was never 1 px; it was `disc(r=1)`, a plus of 5 `husk-core` px (`docs/screenshots/422/peeling-spawn-crop.png`), about 1.3:1 on `hollow-lavender` and nearly invisible for want of a ring. The first ruling ("one `husk-core` px, `hollow-deep` on its four edge neighbours") was built exactly (#476, c299321) and shrank the bright area from 5 px to 1 px while the left and bottom arms fell on the sheet's own `hollow-deep` inner outline, so only two arms showed as new (`docs/screenshots/476/peeling-spawn-crop.png`): a ring around a speck. **The rule that stands:** the 5 px `husk-core` plus kept as it was, offsets (0,0), (+-1,0), (0,+-1), and ringed all round in `hollow-deep` on its 8 outside neighbours, offsets (0,+-2), (+-2,0) and (+-1,+-1): 13 px, a diamond 5 px across, 5 `Palette.core` and 8 `Palette.coreRing` and no other pixel. Measured: the ring is about 13:1 against the `husk-core` it touches and about 9:1 against the floor, so the dot is a lit plus inside a closed dark edge (the same relation as a sheet's core and its ring), where the built version is one pale px with arms. Whole world px, solid, only in the second half of the spawn and only for the Husks. **Status:** built (#476, b4f11e0; the shot `docs/screenshots/476/peeling-spawn-crop.png` retaken in bed8170, seed 422, tick 69). `SPAWN_CORE_RING` in `enemyMarks.ts` is the 8 offsets in `Palette.coreRing`, and the centre is the 5 px plus (`SPAWN_CORE`, `plusPixels(3)`, not `disc(r=1)`, whose middle row draws as one 3x1 rect) in `Palette.core`, drawn after the ring; the test asserts the 13 px and that other families get none. The shot shows the lit plus back at full size with a new dark edge on its top and right; its left and bottom fall on the sheet's own `hollow-deep` inner outline of the Peeling's curl, so it is not a diamond dark all round there, and at 1x it is a small sparkle beside the sheet's own `husk-core` patch. It does not show the full diamond on bare floor (before the frame covers the centre); no shot covers that. Accepted as built. **The other cases (ruled 2026-12-18, #489 by the geometry; corrected 2026-12-20, #508, against the shots in `docs/screenshots/493/`, seed 507, ticks 61, 67, 78: crops and 8x zooms, README there).** A fully bare-floor case does not exist in play: the diamond draws only in the spawn's second half, and by then both Husk sheets' `spawn_2` frame already has pixels beside the centre. The nearest is `nutshell-early` (tick 67): the diamond stands above the half shell's rim, top, upper sides and left on floor, bottom on the rim's outline; the 5 `husk-core` px inside 8 `hollow-deep` px read as a lit plus in a closed dark edge. Wherever the sheet's own frame has `hollow-deep` outline under a ring pixel, the ring merges with it and the plus stays inside dark on every side that matters. On the Nutshell (`nutshell-late`, tick 78) the diamond lies on the pale body, the ring showing on the top and left against it and running into the sheet's own dark seam on the right and bottom. **The sheet's own `husk-core` patch and the plus stay apart** (below and right of the plus, a dark gap between them), in this shot and in `peeling-early`; they do not read as one larger core, they read as two lights: the sheet's patch and the engine's spark. That is accepted: the plus is the smaller, ringed one, and the Peeling shot is no worse than the Nutshell. The rule needs no second variant and no change to the diamond; the three shots are the record. The sheet's own `spawn` frames are not touched. The ring stays `hollow-dusk`. Its stand-in stays hidden for the spawn (it is not awake, and a solid body would read as awake) and appears in one frame on the first tick after, as now. What a family's own spawn-in looks like is its sheet's `spawn` row, decided with the sheet.
6. **What it may leave out.** A stand-in needs no lunge, hit, stagger or death pose: the engine's own marks carry those (the decal, the white flash and the shake, the stagger sparks, the Sparkglass flying out), and it goes in one frame when the sim removes it. It mirrors east and west and has no other facing.

**The Scratcher's stand-in: acceptable until the sheet, with one change.** A hooded block of 16 × 27 world px in `unwritten-sail` with an `unwritten-tar` shade, a `sleeper-ochre` belt, `hollow-light` eyes and a pouch behind the hip reads at 1× as "a small raider, not a Husk" beside the 45 px Kindled, and its size is the concept's (`docs/design-book/media/unwritten-scratcher.png`, 28 px). The change: the face in the hood is **`hollow-below`**, as in the concept, not `dream-night` (rule 1). The pouch is right as built: a 6 × 6 box, dark (`unwritten-tar`) while empty, `spark-amber` with a `spark-ember` centre while it carries stolen Sparkglass; it sits behind the figure, so it trails toward the player while the Scratcher runs away, which is where the player is looking. `spark-amber` is allowed here because it means what it always means in the world, Sparkglass to pick up (the Haul or a shell break makes it drop). No other mark over a fleeing Scratcher: no arrow, no text, no ring, no counter.

**The Snatch's ground shape: the Peeling's lunge line, kept.** It is the **Line** of section 2b in its narrow form: the 2 px telegraph-pink line from the Scratcher's centre along the locked aim, growing over the wind-up, with the 3 × 3 dark-pink end mark at the lunge's full reach (`lungeSpeed` × the active time, the Scratcher's own numbers) from the first tick. Reasons: the sim's pattern is the same and so is the player's answer (leave the line or dodge through it), so a second shape would teach a difference that does not exist; and which enemy is lunging is read from the body (a hooded figure with an arm out, not a curl), not from the floor. The steal gets **no ground shape and no colour of its own**: nothing in `spark-amber` on the floor, no pouch icon at the line's end. The decal says where it hurts; the pouch lighting up says what was taken. The six decal rules of section 2b hold as for the Peeling.

**Dev issue for `lead-dev`:** the two items it named are built and the line is closed: the core dot for the Husk kinds only (`spawnShowsCore`, #422, 109e1f7) and `raiderFace` as `T.hollowBelow` (`palette.ts`). Nothing is open: the dot's 13 px diamond in rule 5 is built (#476, b4f11e0). No contract change.

## 2f. A pickup standing in a room (ART's answer to #359, 2026-12-14)

A **Pickup** (`interactables.json`, type `pickup`: the Glowing Shell first) is a thing that stands in a cell until the Kindled chooses to Take it (`game-design.md` → Places and interactables). It is not loot: Sparkglass flies out, is drawn to the player and is taken on contact; a pickup stands still and waits for a press. The floor is pale and so are most things worth taking, so a pickup reads by five things, in this order, and by nothing else.

1. **A closed dark outline.** Its sheet has a 1 px `hollow-deep` outline all round with no gaps (`sprites.md` §4, the pipeline reports gaps: 0 for a pickup's sheet). A pale body on the pale floor is about 1.3:1 (`husk-core` on `hollow-lavender`); the ring is 10:1 (5.9:1 on the shaded floor), and the ring is the silhouette. A light that shows (the Glowing Shell's `husk-core` body) is therefore always inside a ring, as a Husk's core is (section 2, Husk cores).
2. **The prop shadow.** The engine's grounding shadow by the prop rule (section 2), computed from the frame: under the Glowing Shell it comes out 18 × 6. The shadow is what says "this stands on the floor and can be lifted"; a mark that is part of the floor has none (point 6).
3. **One slow motion of its own, on the client clock.** A pickup's `idle` loops at 2 to 4 fps and moves only inside its silhouette (the Shell's staves turn at 3 fps; its edge, its highlight and its foot hold still). It never bobs, hops, spins as a whole or pulses in size: a bobbing thing reads as loot that will come to you, and a thing changing size reads as a wind-up.
4. **Its own colours, no pickup colour.** A pickup is drawn in the materials of what it is. There is no "takeable" tint, no rim light, no sparkle over it, no arrow and no ring on the floor. `spark-amber` stays what it is in the world, Sparkglass, so a pickup that is not Sparkglass carries none of it; the reserved signal colours are forbidden as everywhere. An unstruck Glowing Shell that is the enemy (later) wears the stand-down mark (section 2d); the pickup is not an enemy and wears no mark.
5. **The prompt is what says "Take".** Within reach in Calm the interact prompt shows over it (UI grid, section 2a point 5) with the tooltip; out of reach, or in Combat, the thing looks exactly the same. The look never changes with reach: no highlight on approach, no outline swap. **Over the room banner (ruled 2026-12-18, #489, judged on `docs/reports/media/2026-12-17-0207/05-take-prompt.png`).** It can happen in play: the room turns Calm on the clear, the banner (CLEARED, THE DOOR IS OPEN) holds 1400 ms, and a pickup in reach in that window puts the prompt and tooltip over it (the picture shows the tooltip and TAKE chip covering the banner's "CLE" and part of the sub line). It needs no rule beyond the order that is built: **the prompt and its tooltip are on a panel and draw over the banner, never the other way; the banner is not moved, shortened or hidden for them.** Reasons: the prompt is the answer to a press, the banner is a notice that also shows at the door (open, with the door's gold posts); the window is at most 1.4 s and only for a pickup within reach at that moment; the banner ends by itself, and the prompt goes when the Kindled steps out of reach. If David finds it ugly, the one change is to draw the prompt only after the banner's last blink, which delays an action by up to 1.4 s and is not recommended.
6. **The bare cell.** After a Take the thing is gone in one frame (no fade, no shrink, no puff) and its bare sheet stands in the same cell, same origin: for the Shell, `prop-glowing-shell-bare`, a shallow hollow of 14 × 6 px in the floor's own ramp (`hollow-dusk`, a `hollow-below` lip top left, a `hollow-light` edge bottom right) with two flakes of pearl. It is part of the floor: **no outline, no shadow, no motion, no prompt, no tooltip**, never `husk-core` (the light left with the Shell), and it draws under every body (it is not y-sorted with them; a Kindled walks over it). It must read as "something stood here" on a second look and never as something to take. **Ruling of 2026-12-16 (#462): the faintness is kept.** On `04-bare-cell.png` the hollow is a pale grey ellipse of about 1.7:1 on the floor and its two flakes are nearly gone at 1×; that is the brief, not a defect: the Take is announced by the Shell leaving in one frame and by the float, so the cell does not have to be found again, and any stronger hollow (a darker lip, a flake in `hollow-below`) starts to read as a hole or a dropped thing. The sheet is not redrawn; the rule for any change is that it must still have no outline, never use `husk-core` or `spark-amber`, and stay under the pickup's prompt-free reading above. Seen at 2× and 6× on the review board it reads as a hollow; at 1× it is a hint, by design.
7. **The float (ruling of 2026-12-16, #462: replaced).** A successful Take shows `+1 <ITEM NAME>` (`+1 GLOWING SHELL`) rising from the cell for 900 ms and leaving by `blinkOut`, in **dark ink** (`worldWord()`: `Palette.worldInk`, `hollow-deep`, the ink of every other word over the world), with no drop shadow and nothing under it. It was `spark-amber` (`Palette.spark`) with a `dream-night` shadow (#377); on the pale floor that is about 1.2:1 (`spark-amber` on `hollow-lavender`, the shadow adds an edge but not a reading), against about 10:1 for dark ink, and the picture (`docs/screenshots/377/03-taken-float-crop.png`) shows it. The reasons for amber also fail on their own terms: `spark-amber` means Sparkglass (point 4), and a Shell float in it says "a Sparkglass thing". One ink for every pickup float, whatever the thing: the float says "into your pack". The words are a name, not a coloured number, so the shadow rule does not apply. **Built (#475, 2026-12-17, 39c3174 and 52dd4b5):** `TAKE_FLOAT_DRAW` (`pickupView.ts`) is passed to `fx.float` with no colour, so it is a `worldWord`: dark ink, no shadow. The retaken `docs/screenshots/377/03-taken-float-crop.png` shows it as ruled: `+1 GLOWING SHELL` in `hollow-deep` on the pale floor, every stroke solid and legible, no amber and no striping. A refused Take (`pack-full`) shows no float and no flash on the thing; the answer line is point 9.
8. **The tooltip (ruling of 2026-12-16, #462: confirmed).** Over the prompt, a plain panel (the HUD's `panel` with `plain`, no key glyph, no icon) holding the thing's line in the **body font** (Tiny5, `Palette.uiInk`), wrapped at **168 UI px** with 4 px padding, 2 px above the prompt, centred on the thing and kept inside the view; the Shell's line wraps to three rows. Confirmed on `01-shell-prompt.png`: the panel reads cleanly on the pale floor (it is UI, so a panel is right; the "never a chip" rule is for words drawn straight on the world). It shows only while the prompt does (in reach, in Calm). Limits that hold for every pickup's line (LORE's): at most **three rows** at 168 px (about 130 characters), so the panel stays under half the Kindled's height beside the prompt and never grows into a text block; a longer line is cut by LORE, never by a smaller font.
9. **The answer to a refused Take (ruling of 2026-12-16, #462: confirmed).** "Your pack is full." (LORE's line) is drawn in the tooltip's place: the same plain panel, the same body font, wrapped the same, in `Palette.talkHint` (`spark-amber`) on the panel's dark ground (about 8:1, so unlike the float it reads), for the toast's hold (`toastMs`), then gone in one frame; a new refusal replaces it and restarts the hold, and it never stacks. It stays at the thing's place if the player steps away (it belongs to the thing, not to the prompt), and the thing itself shows nothing (point 7). `spark-amber` is allowed here because it is a UI line on a panel, as `talkHint` is in the talk box; it is never drawn on the world.
10. **Checks on a pickup's look.** The standing sheet is checked at 1×, 2× and 6× on the floor and the shaded floor (`art/review/glowing-shell.png`); a new pickup's float, tooltip and answer follow points 7 to 9 with no variant.

**Where it may stand** (for whoever places one): on plain floor, its foot at least one tile from a wall face, so the shadow and the whole ring lie on floor; on the wall-foot dither (`hollow-dusk`) the ring still carries it (checked on the board), but a wall top hides its foot. Nothing here decides which room or cell (ticket #360).

Review: `art/review/glowing-shell.png` (the Shell's six frames and the bare cell at 1×, 2× and 6× on the floor and on the shaded floor, beside the Kindled, with the shadow; the item icon on a lit and a sunken slot).

**As built (#377, `apps/client/src/render/placedPickups.ts`; the engine proposal of #359 is done).** A placed pickup draws from the optional sheet `prop-<definition id>` (`pickupSheetName`), its origin on the centre of the placement's cell in whole world px, `idle` on the client clock, y-sorted with the bodies like a chest (`bodyDepth`) and with the prop shadow. Once in the Kindled's `gone` list it draws from `prop-<definition id>-bare` (`pickupBareSheetName`) on the same point, in the floor at `DEPTH.bareCell` (under the decals, the shadows and every body), and without a shadow (`placedHasShadow('bare')` is false; the prop rule would give one and this skips it). The swap is one frame. A sheet that is not on disk draws nothing. No contract change: both sheets are props with `idle` alone.

## 3. HUD

HUD elements sit in the **four corners of the world view** (its rectangle in UI px, rounded
inwards), 8 UI px in from its edge, and never over the center where the fight happens:

| Corner       | Contents                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Top left     | HP bar (64 px, ticks every 10 HP, recent loss in ember, all ember below 25%), the dodge slot and the two consumable slots (icon, count; sunken when empty; a frame lit: below) |
| Bottom left  | The weapon: name and tier pips, light combo pips, heavy charge meter (3 stages of the charge window), 3 ability slots                                                          |
| Top right    | Room counter, "ROOM 2/3"                                                                                                                                                       |
| Bottom right | Sparkglass counter                                                                                                                                                             |

- **Consumable slots** (Q and F, and the inventory's item slots) are 20 × 20 with a 16 px item icon
  drawn 1:1 inside, in full colour: lit `hollow-below` (frame `hollow-dusk`) while holding some,
  sunken `hollow-deep` (frame `hollow-below`) when empty. On the inventory screen the focus colour marks the slot
  pointed at, never a heal.
- **A lit frame in the health panel** (GAME DESIGN's rule, `game-design.md`, The Ration, "What the player reads";
  built, #608; confirmed by ART, #610). While a Ration heals, the frame of the slot it was eaten from is the focus
  colour (`spark-amber`), and the other slot's is not, whatever that slot holds. The last Ration of a stack counts:
  the emptied slot stays sunken, with no icon and no count, inside a lit frame until the heal ends. With Rations
  eaten from both slots during one heal, both frames are lit until it ends. The frame lights and goes dark in one
  frame, with no pulse or fade, and stays solid when the panel dithers.
  - **The empty lit slot reads, and takes no other mark:** `spark-amber` on `hollow-deep` is 8.1:1 beside the other
    slot's `hollow-below` (2.1:1). Seen on `docs/screenshots/608/`: `after-01-last-ration-health` (the lit empty
    slot), `after-02-heal-over-health` (both dark), `after-03-one-of-two-health` (one lit beside a resting
    `hollow-dusk` frame, told apart by hue) and `after-04-both-eaten-health` (both lit, the panel dithered). No
    picture has the health bar rising under a lit frame.
- **Ability slots** (20 × 20; the dodge slot is 14 × 14, bottom-aligned): the cooldown sweep covers the remaining
  time clockwise from 12 o'clock, with whole seconds on top. Locked slots show a lock in
  `hollow-dusk` in a sunken frame, with no key hint. A slot's frame lights briefly when it comes
  back.
- **The sweep is solid `ui-panel`** (ART on #581, 2026-12-27; built, #582). The wedge is filled at alpha 1 over the
  cooling icon, so the icon comes back clockwise, in `hollow-below`, as the time runs out; at the start of a cooldown
  the slot's inside is bare under its seconds. Nothing else in the slot changes. Before #582 it was the same colour
  at 0.8, which blended the covered icon off-palette to about 1.14:1 on the panel (all but gone already). No dither:
  a 50 % checker over 1 px strokes breaks the icons, and on the dodge chevrons, whose diagonals share one phase, it
  can erase the covered half altogether. The touch discs' sweep is a solid `dream-night` and stays: their face is
  a dither over the world, the HUD slot's is solid. **Seen and confirmed** on `docs/screenshots/582/02-` (slot 1,
  half cooled: the covered half is bare `ui-panel` under the seconds, the rest of the icon in `hollow-below`) and
  `04-` (the dodge slot: the left chevron is gone under solid `ui-panel`, the right one stands). ESLint now refuses
  a `fillStyle` or `lineStyle` alpha other than 1 in the client.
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
- **The menu gear is already see-through, so it is not in `panelsBehind`** (ART on #282). On every
  device (touch, mouse, pad; `pointerLayout` and the touch layout alike) the gear is drawn by
  `touchControls.ts` as a touch button: its face is always the 50 % checkerboard of `ui-panel`
  (`ditherRect(g, x + 2, y + 2, w - 4, h - 4, Palette.uiPanel)`, the phase `(x + py) & 1`, the same
  pattern `panel(..., { dither: true })` draws), with the 1 px `dream-night` chamfered outline, the
  bevel, the hard drop shadow and the solid glyph. A Kindled, Kesh or hostile walking behind it
  therefore already shows through every other pixel at all times. Nothing is added: no
  `HudPanel` key for the gear, no behind-test, no `BEHIND_HOLD_MS` hold, no second or denser
  pattern (a 25 % or 75 % step would be a new look; a solid gear would hide the body, and a
  solid-then-dither flip would flicker for no gain). The rule for HUD panels stays: solid at rest,
  dithered while a body is behind; the touch layer's buttons (gear, discs, slots, stick) are
  dithered always and so are outside it. If the gear is ever drawn solid (a future skin), it
  joins the panels that dither, with the same trigger and hold as the purse.
- **An item square that holds nothing is not drawn on touch** (GAME DESIGN's rule, `game-design.md`, Controls, "An empty
  item slot on touch", #602; built, #604; confirmed by ART, #606). In a run, a slot never filled and a used-up stack
  alike have no square: no face, outline, bevel, shadow, icon or count, and it counts as no drawn element (the hover
  tips below, the room banner's behind-test).
  - **It comes and goes in one frame**, with no fade, shrink or flash (no alpha in the client, section 2, "The client has
    two alphas"): gone the frame the slot holds nothing, under a finger too, and back the frame it holds something.
  - **Each slot keeps its own place.** With slot 1 alone held, its square stands under the room counter with slot 2's
    place bare between it and the gear. That is right as built: it does not slide to the gear.
  - **A finger on the square as its last item goes** stays that control's until it lifts and presses nothing; a slot
    refilled under it comes back drawn pressed, the look of any held control (`controls.md` §6).
  - This is the touch square alone: the health panel's two slots (top left) are drawn on every device, sunken when
    empty.
  - Seen on `docs/screenshots/604/`: `after-01-both-empty` (the Husk's spawn mark and the margin are bare, the gear
    where it was), `after-02-one-held` (the lone square, the gap) and `after-03-last-used` (no square after the last
    Ration is used). A chest's find, a refill under a finger and both slots held are in no picture.
- **The touch layer's squares show the world too** (ART, #596; built, #598; seen, #599, `docs/screenshots/598/`). The
  gear, every item square that is drawn (one that holds something), the discs and the stick base have a face that shows
  the world through every other pixel, at all times, so none joins `panelsBehind` (the run HUD's corners or the holding's
  panels). The rule for the squares: an unpressed one draws only the drop shadow's pixels that stick out below the
  button, all in `Palette.uiOutline` (the row `fill(x + 1, y + h, w - 2, 1)` and the two pixels `(x, y + h - 1)` and
  `(x + w - 1, y + h - 1)`; `squareShadow`), because a shadow under the whole button closes the dither. A dithered button
  over a body is enough, as for the HUD's panels: no behind-test, no hold, nothing moves.
  - **The cost, accepted:** over pale floor an item square is a light 1 UI px checker, the face the LIGHT and HAUL discs
    wear, and the floor and whatever stands on it show. No shot has a Husk squarely behind a square; an offline composite
    (a Husk frame laid under the open pixels of `docs/screenshots/598/after-01-touch-run.png`, not a game shot) keeps its
    dome and seam readable. The item count's `dream-night` box shows (as in the HUD's own slot, and it holds the digit off
    the checker), the face is flat over the Hollow margin (nothing is there to show) and the pointer gear is almost all
    glyph. Not judged: a real phone.
  - **The fallback,** for a square that holds something: if play finds the item squares too busy, give them the HUD
    panels' rule (solid at rest, dithered while a body is behind), not a new pattern.
- **HUD controls during the sleep's sit and a plot's seal scene** (ART's answer to #524, 2026-12-21; looked at on
  `docs/screenshots/522/01-seal-playing-after-the-presses.png`; the sit, `03-`, was not opened). For the sit (about 1.6 s)
  and the seal (about 1 s) the gear, the pack button and the activity chip **stay as drawn**: no dim, no tint, no new
  "disabled" look. The reasons: the moment is one to two seconds and ends in a cut or a scene the player is watching, so
  a state that appears and goes inside it would flicker more than it tells; there is no disabled look in the kit to
  reuse (the checkerboard dither means "a body is behind this panel" and the sunken frame means "empty", so either
  would say the wrong thing); and an alpha dim is banned (it blends off-palette; the slow-mo's in section 2, "The client has two alphas",
  is a 300 ms moment of the fight and no precedent for a state). **The hand cursor is the cue, and it
  follows the action** (the general rule, #527, 2026-12-21): a HUD control of the holding shows the hand only where a
  press on it would act; where a press would be dropped it shows the default arrow, and nothing is drawn differently.
  The hover cursor is the one cue that says "press me", so it must not promise what a press will not do. Its cases: while
  the sit or the seal runs, the arrow on the gear, the pack button, the chip and any other HUD control; while the away
  card is up, the arrow on the gear, the pack button and the chip (a press on the gear there only closes the card); while the Name screen is up, the arrow on the pack button, but
  the hand stays on the gear and the chip (a press acts there). That is the browser cursor, not drawing: no art, no
  token. A press is still dropped, never queued ([`holding.md`](holding.md) §6). Build mode's own rules (above) are
  untouched.
- **The HUD covers the world's hover tips** (#531, 2026-12-22, amended by #536; seen on
  `docs/screenshots/525/02-chip-working.png`, where an unsealed plot's line lies across the activity chip under the
  mouse). What is drawn on top is what the player points at: while the mouse is inside a drawn HUD element, no tip of a
  thing in the world (today a plot's and its signpost's lines) shows.
  - **Every element counts**, pressable or not (the Writ block, the purse, the activity chip, the pack button, the toast
    strip, the gear, the touch layer's controls, the stick's ring while it is held), solid or dithered. Its rectangle is
    the drawn one, the 1 px drop shadow's row included; a disc counts by its bounding square. The corners are a few UI px
    and nobody reads a tip through them.
  - **One frame**, no fade, nothing drawn differently; a mouse that does not move loses or gets the tip when an element
    comes or goes under it. A HUD element's own tip (the Writ block's exact time) is the HUD's and is untouched. With the
    pointer off every element, a tip that reaches across one draws over it, not moved or cut (as the pickup's prompt does
    over the banner, section 2f).
  - **Where the box stands** (#624; `updatePlotTip` in `HoldingScene.ts`). The box is 15 UI px high, its left 6 right
    of the point and its top 16 above it. **It slides along an edge that would cut it and never flips below the point:**
    at the right it stops 2 UI px inside the world view's edge, and at the top 2 UI px inside **the window's** top
    (`y = max(2, point − 16)` on the UI grid, whose row 0 is the window's). The top stop is the window's and not the
    view's, so a margin above the view still takes the box, as it does now. The left and bottom edges never cut it.
    Under the top stop the box stands level with the pointer, 6 right of it; where the right stop holds too (the top
    18 UI px, right of the middle) the mouse arrow lies over a few letters of the line, and a move of the mouse clears
    them. Built (#627; `plotTipPlace` in `game/holdingView.ts`; seen and confirmed on `docs/screenshots/627/`: in `01-`
    and `02-`, the mouse in the window's top 16 UI px and on its first row, the whole box is inside the window and the
    line reads; `03-` has both stops. Before it, `625/01-` showed only the box's bottom edge and `02-` nothing). The
    arrow over the letters is in no picture: a headless shot draws no cursor. It is accepted from the geometry (the
    arrow hangs down and right of the point over the line, and a move of the mouse left or down takes it off) and needs
    no picture.
  - **A button is no exception** (#621, confirmed on #624; seen across the activity chip on
    `docs/screenshots/533/01-` and over the pack button on `docs/screenshots/625/03-`, where `PACK 0/20` is wholly
    hidden). The tip stands where it would anyway, over the pack button, the chip or the gear; it never flips, lifts or
    shrinks to clear one. **The gear too, and every control of the touch layer** (ART, #629): the tip is drawn **above
    the touch layer**, whose buttons otherwise draw over the HUD's panels. The gear is not an exception: a line with a
    button through it cannot be read, and at the right stop the box keeps its place under the gear while the mouse moves
    along the top. Built (#631; `DEPTH.cursor - 1` in `HoldingScene.ts`; seen and confirmed on `docs/screenshots/631/`:
    in `01-`, the mouse, the box lies across the gear and the purse and the whole line reads; in `02-` and `03-`, a
    finger, it lies across the gear and across the pack button and the whole line reads. Those two are held frames: a
    tap on a plot also walks the Kindled, so the box is moving as the player sees it). **It can hide a button's words,
    also while the mouse is on its way to the button** (from the left or above): the button is back the frame the pointer
    is inside its drawn rectangle. That is accepted: the button keeps its place, takes its press as ever, and its words
    return as soon as the mouse leaves the ground or reaches it, while a tip that stepped aside would jump under a moving
    mouse. A finger's tip may lie over a button until the next touch; a tap there is the button's and takes the tip
    away.
  - **A finger** has no hover: a tip comes only from a tap on the world ([`controls.md`](controls.md) §6's still, short
    touch), and is that spot's. It stays on the ground tapped, moving with the camera, until the next touch; it does not
    read whatever scrolls under the finger's old place on screen. It hides while the spot is outside the view or inside a
    drawn element, and comes back with it. A touch on an element leaves none, even if the element then goes (a tap on the
    chip stops the action); nor does the stick, a drag, or a tap that did something else (closed the away card or a
    panel, advanced the talk box). Built (#533, #538; `docs/screenshots/538/`, `12-` and `13-`).
  - **The view is the world view**, the rectangle the world is drawn in (the one the HUD's corners are of, above), not
    the whole screen: in a window larger than the world view the margin around it is the Hollow, and a tip over it would
    speak of ground that is not drawn there (re-ruled, #547; in `12-` the world is cut 160 px in from the left of a
    1280 × 720 window). The same for a mouse in the margin: no tip. Built (#548; `docs/screenshots/548/`).
  - **The tip takes the world view as drawn, as a press does** (#567; #561 gave the press and the ghost's pointer the
    unrounded rectangle, `viewInUiExact`). Where the view's edge falls inside a UI px, the strip under one UI px wide is
    ground: the mouse there shows the plot's tip, and a finger's tip spot there does not hide it. The rectangle rounded
    inwards is for laying things out only (the HUD's corners, the tip panel's own clamp at the right edge). Built (#572;
    seen and confirmed on `docs/screenshots/572/12-`: the tip is up with the mouse on the view's first row of device px,
    its box standing in the margin above).
- **Build mode's ghost under the HUD** (#536, amended by #547; the look only, what a press does is `game-design.md`,
  Controls). A ghost that follows the pointer (the mouse, or a finger before its first tap on the ground) does not follow
  it into a drawn HUD element, the side list, TURN or **the margin round the world view** (the dark band a larger window
  leaves, where no ground is drawn; a pointer there is on the HUD, GAME DESIGN, 2026-12-25): it stays drawn, tint and
  outline as ever, on the last tile the pointer had on the world view, so a confirm from a key never builds on ground the
  player cannot see. It follows again the frame the pointer is back over the world. A ghost that has had no such tile
  starts on the plot's cursor start tile (MOVE: where the piece stands). The pad's and a tap's ghost have their own tile
  and are unchanged. Built (#554; seen on `docs/screenshots/554/03-`).
  - **A press that went down on the HUD keeps the pointer "on the HUD"** after the element has left it: a finger until
    its next touch (a lifted finger points at nothing), the mouse until it moves off the place it pressed, so a press on
    a control that then moves or goes never makes the ghost jump to the bare ground under the pointer. Built (#538;
    `ghostPointerOnHud`).
- **The turn hint** (#556; GAME DESIGN ruled that TURN is touch's alone, so mouse, keys and pad read this). It stands on
  the side list's **count row** ("Pieces 1/2"), flush with the right edge of the list's inner width, so **the list never
  grows or shrinks for it** and no row moves under a pointer.
  - Keys and mouse: the `key_r` glyph, then "turn". Pad: the L1 glyph, the R1 glyph, then "turn" (back, then clockwise,
    in the order the buttons sit; `ps_l1` `ps_r1`, or `xb_lb` `xb_rb` on an Xbox pad). All are cells of the glyph sheet.
  - The key hints' style: a 1x `HintRow` without a backdrop, glyphs in `uiInk`, the word in the body font in
    `uiInkMuted`, the word's top level with the count's (the row's top 2 UI px above it). Solid; no blink, no fade.
  - It is there while a ghost is up and the device is not touch: it comes and goes in the frame the ghost does, and its
    glyphs change in the frame the device does. It is not a control: a press on it is a press on the list.
  - Built (#554). Seen and confirmed: keys and mouse on `docs/screenshots/554/02-` and `03-`, the pad on `15-`
    (DualSense, L1 R1) and `16-` (Xbox, LB RB; both #561).
  - **No hint for moving the ghost with keys** (#567; WASD and the arrows step it, `game-design.md`, Controls, "Aiming
    the ghost with keys", #565; GAME DESIGN asked for none). The count row keeps the turn hint alone, and nothing is
    added beside the ghost or under the list. The keys are the ones the player walks with, the ghost steps on the first
    press where the player sees it, and the sheet has no arrow-key cells.
- **TURN and the side list** (#556; touch; seen on `docs/screenshots/538/02-` and `08-`). **TURN never stands on the
  list or its padding.** It stands right of the ghost, at its top, as built; where its right edge would come within
  4 UI px of the list's left edge (or past it), it stands **left of the ghost** instead, at the same height: its right
  edge 3 UI px left of the footprint, or 4 UI px left of the list where that is farther left (a ghost partly under the
  list). The test is the list's left edge alone, whatever the list's height, so a footer line coming or going never moves
  TURN. The side is chosen when the ghost goes to a tile and held through a turn, as GAME DESIGN's rule holds TURN's
  place; a turned footprint may then lie partly under TURN, which is drawn over it. Same button, same ink. Built
  (#554; seen on `docs/screenshots/554/08-` to `11-`: beside the ghost, and left of it clear of the list, as ruled).
- **TURN never stands on the gear either** (#560; `554/13-` shows the touch gear, drawn left of the list, lying over
  TURN so only its "T" shows). The gear's drawn rectangle is avoided as the list is, where it meets TURN's row: if the
  place right of the ghost would meet it, TURN stands left of the ghost; if the place left of the ghost still meets it,
  TURN's right edge goes to 4 UI px left of the gear. The side is chosen with the anchor and held through a turn, as
  above. Neither the gear nor TURN changes its look. Built (#564; seen on `docs/screenshots/564/08-` and `10-`).
  `554/13-` is from before it.
  - **What "meets" means** (#567, confirming #564's three readings). TURN meets the gear when it is on it or within
    4 UI px of either side of it; TURN's row and the gear's (each with its drop shadow's row) must overlap, so rows that
    only touch do not meet; and the side is chosen again when the gear in TURN's row moves against it (the camera or the
    window), never on a turn.
- **Build mode's list stays clear of the pack button** (#560; `docs/screenshots/544/21-`: a standing piece selected
  and a line in the footer make the list 245 UI px, over the button's top 7). Three changes, none to a row's content:
  1. With a piece selected, a footer line (refusal, waiting line, "Tap again to build") **stands in the piece name's
     row**, above MOVE and TAKE DOWN; the name is away while the line is up and back in the frame it goes. So a
     one-row line neither grows the list nor moves a button.
  2. The list's height counts the line's **wrapped rows** (11 UI px each; 144 wide). "Can't reach the server…", the
     plot-limit refusal and the placement refusals are two rows, and a second row pushes what is under it down 11.
  3. Where a divider follows the rows (a selection or a line), the last row's 6 px gap is dropped: the divider is
     4 px under the last row, as the one under the header is over the first.
  The field's tallest list is then 222 UI px with a one-row line and 233 with two, which leaves 5 px above the pack
  button in the smallest (270 high) frame. Built (#564; seen on `docs/screenshots/564/04-` to `06-`).
- **A row's card in build mode** (#550; LORE's text about a piece, beside the side list; seen on
  `docs/screenshots/538/01-`, `07-` and `08-`). It is for reading while the player is on the list, never while they aim.
  It appears and goes in one frame, looks as built, and nothing else about the row changes (a press still picks on the
  way down). Built (#555; seen on `docs/screenshots/555/05-` and `09-`).
  - **Touch: only while the finger rests on the row.** It shows once the finger has been down on that row for 300 ms
    (`ui.cardHoldMs` in `controls.json`) and goes in the frame the finger lifts or slides off the row. A tap
    shorter than that never shows it, so picking a piece flashes nothing; a locked or standing row's card is read the
    same way. So no card is ever up while a finger aims the ghost, taps TURN or reads "Tap again to build". A focused
    row shows no card while the device is touch, and neither does a mouse left on a row (confirmed, #560: on touch a
    card means a finger resting). The hold counts only on the row the finger went down on: a finger that slides onto
    another row, or off and back, without lifting shows no card (confirmed, #560: a sliding finger is not resting on
    anything it chose).
  - **Mouse: while the pointer is on the row**, as built, and there it **may cover** the ghost, TURN and the plot: the
    player is pointing at the list, not at them, the ghost holds its tile, and the card goes the frame the pointer
    leaves the row. It is not moved, shrunk or dithered to make room.
  - **Keys and pad: the focused row's card only with no ghost up.** With a ghost the card is away, whatever is aiming
    it (the D-pad, the stick, WASD or the arrows; the arrows move the ghost, not the list's focus, `game-design.md`,
    Controls). After a ghost is placed or dropped it stays away until the focus moves again, so it does
    not land on the piece as it rises. A mouse on a row still shows that row's card.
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
- **A banner stands over floor** (#593). Dark ink needs pale ground: it is about 2:1 on a wall face (`hollow-below`)
  and gone on a wall top or outside the room (`hollow-deep`). The banner's line is fixed on the screen, so in a room
  with a wall block high up it lands on the wall (`docs/screenshots/591/before-01-pad-guide.png`: ROOM 1/3 on a wall
  face, barely legible). **The rule:** when a banner starts, if anything but floor lies under it (the word or its sub
  line), it takes the nearest line to its usual one where floor lies under both; if the view has none, it keeps the
  usual line. The line is chosen once, so the banner never jumps while it is up. No chip, rim or colour change is
  added. **Built** (#595, `bannerLine`) and seen (ART, #599; `docs/screenshots/595/`): on Core Ring `ROOM 1/3` moves from
  the wall face at line 84, where only the letters' feet showed, to line 99 right under the wall, and reads at once; over
  Shell Gallery's open floor it stays on 84. Confirmed as built (#599):
  - Floor is an open template cell: a wall's shade, a prop or a body on it still counts; a door does not.
  - Of two lines equally near, the upper.
  - A moved banner stays inside the view and off HUD panels and touch controls.
  - The line is read where the camera is going, and a canvas refit (the one exception to "once") chooses again.
  - The box is the text's bounds, so a banner may sit flush against a wall: on the shot the ink still starts a few UI px
    clear of it.
  - The room may scroll a wall under a banner during its 1.4 s. Accepted: it does not follow.

  Not on a shot: a sub line, a banner moved upwards, a touch screen.
- **Coloured numbers and pickups over the world carry a 1 px `dream-night` drop shadow.** The
  damage numbers (`choir-flame`: 1.9:1 on the floor, where `spark-amber` is 1.2:1) and the
  pickups (`+1 RATION`, Sparkglass, `PERFECT +N` in `spark-amber`) are `shadowed` in `text.ts`:
  the text drawn twice, the shadow copy 1 game px below (also at 16 px), then the ink on top. They
  are legible by the dark edge under every stroke, not by the ink-on-ground ratio. Never a signal
  colour. One exception (#462, 2026-12-16; built, #475, 39c3174 and 52dd4b5): the Take float of a placed pickup (`+1 GLOWING SHELL`, section 2f
  point 7) is a name, not a number, and is `worldWord` dark ink, because a long amber name at 1.2:1 does not read
  even with the shadow; the loot floats above (a Ration or Sparkglass that flew to you) stay amber. **Ruled 2026-12-18 (#489): the amber floats stay as built.** The `dream-night` shadow copy sits one font pixel below the ink, so the bars of E, S, G, H alternate amber and dark rows (Silkscreen's counters are 1 px, so any dark edge fills them). Judged on `art/review/amber-floats-4x.png` (made by `art/clean/amber-floats/render.py`: the 8 px Silkscreen atlas, ink plus the shadow copy at (0,1), on `hollow-lavender`, 1x, 3x and 4x): `+1 RATION`, `PERFECT +5`, `-3 SPARKGLASS` and `2 STOLEN` all read at 2x, because the dark rows carry the letter's shape and the amber rows only colour it; the words are short and the number is the point. The two fixes tried are worse: a diagonal copy at (1,1) thickens every stem by a dark column so E, S and G start to read as B, 8 and 6, and a second copy at (1,0) does the same on both sides. A dark outline pass is the rim this section bans ("Words over the world") for the same reason. So the rule: **amber stays on the loot and damage floats (it is what says Sparkglass or Ration), the shadow stays at (0,1), and no float is lengthened past about 14 characters** (a longer amber word loses the shape: that is why the Take float is a name in dark ink). If David finds them hard on the pale floor, the one change is to make them dark ink like the Take float and lose the colour; that is his taste, not a defect. The judgement is on a render, not on a game shot, which differs only by the device scale (whole numbers).
- **A floater is not moved off what is under it** (ART, #590). It is born at its event's own height (`BREAK` and
  `CRACK` 10 sim px above the enemy, `PERFECT +N` 16 above the Kindled), rises, and leaves. So it can cross a body, an
  afterimage or a telegraph: `PERFECT +1` over the slam circle and the pale trail, `BREAK` in dark ink half over the
  Kindled's dark cloak (`docs/screenshots/587/02-`). Accepted: no offset clears a circle that wide or a trail that can
  run any way, the word is up for under a second, and it carries nothing alone (a break also has its ring and chips; a
  perfect dodge has its slow-mo, ring and trail). No rim or chip is added for it.
- **No alpha fades on text.** An alpha fade blends the ink off-palette. Floaters and banners
  stay solid and leave in whole steps: a 2-blink pop over the last 200 ms of a floater's life
  and the last 300 ms of a banner's (`blinkOut` in `text.ts`), the same timing the fades had. Nothing that holds
  text pulses either: the results screen's "continue" hint, the controls footer and the start screen's HOLDING button
  are solid (built, #580; `docs/screenshots/580/`). ESLint refuses in the client the usual ways of giving an object an alpha
  (tweens, setters, writes, style calls, shape factories and constructors, config keys). **The list is the header of
  `tools/lib/alpha-lint.mjs`**, which also names what the rules cannot see; a way it does not see is still banned by
  this section. A shape factory or constructor may also take the literal 0. **A factory's 0
  is confirmed** (ART, #588): a shape made at alpha 0 draws nothing and blends nothing, and whatever alpha it is
  given later goes through a setter, which the rule covers. The two exceptions are section 2's ("The client has two
  alphas"), each with its one `eslint-disable`: the slow-mo dim, which lies over the world and under every word, and
  the F3 overlay. **Built** (#585, no visible change): the two shape-setter rules with the rest above, the dim's 0.28
  as `SLOWMO_DIM_ALPHA` and the comment in `world.ts`.
- **No attention cue replaced the pulses, and solid is right** (ART on #581, 2026-12-27; seen on
  `docs/screenshots/580/`). A way on is found by its place and its key, not by motion:
  - the results hint is the only thing under the table, centred on clear ground, with the Enter or Cross glyph first;
  - the controls footer is the only line under the divider, centred, and names its keys;
  - HOLDING is the one amber-faced button on the start screen, in the middle of the row, and the hint panel reads
    "holding" after the Enter key (section 5).

  No blink, bounce or new colour is added. The blink stays the mark of an answer (a refusal) and of a thing leaving.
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
  - **The card stands over the Kindled, and that is as meant** (#621; seen on `docs/screenshots/617/01-` and `10-`).
    It is centred on the world view and solid, and it covers whatever stands there: the Kindled, a station, Kesh. It
    does not move off a body, dither or shrink, and it is not in `panelsBehind`. §3's "never over the center" is the
    HUD's corners, not a panel that holds the game: under the card the Kindled stands still, the prompt is away, the
    toasts wait, and the first new input closes it with nothing else done, so nothing behind it needs watching. A
    station's panel covers them the same way (`617/03-`).
- **The Narrator** (creation, M2 Task 9; ART: "That's the Narrator's voice everywhere, and the UI kit will keep
  it"): one Tiny5 line at the foot of the screen, centred, in muted ink (`hollow-dusk`), with no speaker label and
  no panel (the menu background, or the black screen of creation's opening and closing, `dream-night`, is under
  it). A line longer than the width wraps centred to two rows (16 UI px margins), never to a smaller font; a test
  holds every Narrator line in `creation.json` to two rows. It shows only the line the moment calls for
  ([`accounts.md`](accounts.md), Creation) and changes in one frame.
- **The results screen's Ration line** (ART's answer to #366, 2026-12-14; seen on a real death, `RATIONS  USED 1  LOST 2`,
  72 UI px beside the 39 px label in the 228 px row, `docs/screenshots/366/`). One row while the line leaves at least
  12 UI px of air after the label: measured width <= 228 - 39 - 12 = 177 px. Past that it goes to two rows, not
  smaller type and never a cut: `RATIONS` stays at the left of its row and the whole line, still in `spark-amber` and
  still right-aligned to the row's right edge, moves to its own row 12 UI px below. The test is the measured width
  of the drawn line, not a count of parts, so a short line never wraps because it has four parts. Today's chests
  (4 Rations a run) never reach it; the widest line (`USED n  FOUND n  LOST n  TO STORE n`) does: **measured
  on 2026-12-16 with the client's own `measureText`, 178 px with every number 1, 182 px with 4s and 202 px with two
  digits**, so even the narrowest one-digit four-part line is 1 px past the 177 px limit and "always" stands, by a
  thin margin. The rule that holds is the width test; if a later font or label change moves 177 or 178, "always" is
  checked again, not assumed. The second row sits above the "or click to continue" hint with room to spare.
- **The results screen's three Sparkglass rows** (ART's look at #460, issue #482, 2026-12-18; first seen on
  `docs/screenshots/460/results.png`, FOUND 16, STOLEN 2, KEPT (100%) 14, the label of that day; looked at again on
  the built sum and the built labels, #491 and #505, in `docs/screenshots/505/`, 2026-12-20, #508). FOUND,
  STOLEN, KEPT add up, and the screen must show that they do. Rulings:
  1. **Order and length.** FOUND, STOLEN, KEPT stays (the sum reads top to bottom, the result last). The labels are
     not a layout problem: the longest drawn one is now `SPARKGLASS KEPT (50%)` on a death (the clear's is
     `SPARKGLASS KEPT`), and the percentage is the run's own `run.sparkglassKeptOnDeath`, so a tuned value can read
     longer (e.g. `(33.3%)`, a tenth shown only when there is one). The old figure of about 113 UI px belonged to
     `(100%)` and is **not re-measured** for the new labels; on `docs/screenshots/505/death-stolen-rows.png` the
     label ends well before the middle of the row, so a tuned percentage still leaves a wide gap before the value.
     Do not shorten the labels for space. If the wording itself should change, that is LORE / GAME DESIGN's.
  2. **The sum is drawn, not left to the reader.** When the STOLEN row is shown, (a) its value carries a leading
     minus (`-2`, the same `-` as the `-N SPARKGLASS` float, so no new glyph), and (b) a 1 px `hollow-dusk` rule
     sits between the STOLEN and KEPT rows, across the value column only (the last 40 UI px of the row), the
     "equals" line of a sum. No `=` sign, no `+`. The rule is drawn in the 14 px row gap, **2 clear UI px between
     the rule and KEPT's capitals** (`SUM_RULE_ABOVE_CAPS` in `resultsRows.ts`; ruled 2026-12-20, #508, on
     `clear-stolen-rows.png` and `death-stolen-rows.png`: the rule sits with its row and apart from STOLEN's digits,
     so it reads as the line of the sum), and the rows keep their 14 px pitch. The rule ends at the row's right
     edge, 1 px past the digits' ink: accepted, it reads as a line under the column and a flush end would look
     clipped. With no STOLEN row (nothing taken) there is no minus and no rule: FOUND and KEPT stand as they do
     today.
  3. **The STOLEN colour stays `healthLoss`** (`spark-ember`), the loss token the `-N SPARKGLASS` and `N STOLEN`
     floats already use, beside `spark-amber` for FOUND and KEPT. Ember against amber is a close pair in hue (the
     screenshot shows it orange-brown beside yellow-amber), so colour does not carry the difference alone: the
     word STOLEN and the minus do. Keep it; do not move STOLEN to `uiInk` or a signal colour.
  4. **The percentage.** On a clear, `(100%)` said nothing the sum does not (KEPT is the whole of FOUND minus
     STOLEN) and invited reading it as a share of FOUND, so it is dropped and the row reads `SPARKGLASS KEPT`
     (ART's proposal, GAME DESIGN's yes in #492, built in #505). On a death `(50%)` stays, and GAME DESIGN ruled
     against a word such as `HALF` (#492): the 50 is the death rule's own number, so the label stays true if it is
     tuned. With a STOLEN row, the minus and the rule make it read as that share of the line above (FOUND 8,
     STOLEN -2, KEPT (50%) 3 is half of 6, rounded down). Without a STOLEN row it is half of FOUND (FOUND 6, KEPT
     (50%) 3). It is not half of FOUND when something was stolen, so the rule in 2 must be there for it to read
     right.
  5. **Seen (2026-12-20, #508), on the built labels in `docs/screenshots/505/`:** `clear-stolen-rows.png` (FOUND
     15, STOLEN -2, KEPT 13, label without a percentage), `death-stolen-rows.png` (FOUND 8, STOLEN -2, KEPT (50%)
     3) and `death-plain-rows.png` (FOUND 6, no STOLEN row, KEPT (50%) 3). All three read: minus and rule appear
     only with a STOLEN row, and ember against amber is told apart by the word and the minus as ruled in 3.
     (`docs/screenshots/491/` shows the same sum with the old `(100%)` clear label, and is the record of the
     sum's first build.) **Everything stolen** (FOUND 4, STOLEN -4, KEPT (50%) 0, on a death) is correct and needs
     nothing: the sum shows 0 under the rule, and half of 0 is 0, no contradiction. Not verified: the contrast of
     `spark-ember` on `hollow-deep` (not measured), and the all-stolen case on a picture (ruled from the rows).
- **Pad glyphs beside a control** (ART's verdict on #344 and #350, 2026-12-14). A glyph says which button reaches a
  control that Cross does not already reach; so a focused default (CONFIRM) carries only its focus frame, and a
  shortcut (SLEEP's Triangle, NEXT's D-pad) carries a glyph, 6 UI px from the control, centred on the control's box
  (a 1 px offset against the text's cap line is fine). Two D-pad glyphs for left and right must differ: the left
  one has its left arm filled, the right one its right arm, otherwise they read as one shape twice (this holds in a
  hint panel too: the "items" and "encounter" pairs). A variable-length name beside a control never moves the glyphs.
- **Kesh's seeds line, "Kesh has seeds for you."** (#545; confirmed #550 on `docs/screenshots/545/01-`): a Tiny5 line
  in `hollow-dusk` (`uiInkMuted`) on its own row under "Not sown yet.", no glyph. The state is the bright line; this is
  a note on where to go, not a refusal, a reward or an effect, so it takes no warning, error or `spark-amber` ink.
- **Rarity** also shows as tier pips, never by color alone.

### The waiting line, "Still waiting for the server." (#546)

When it shows and goes is GAME DESIGN's ([`game-design.md`](../design-book/game-design.md),
"A server that does not answer"). **Its ink is `hollow-dusk` (`Palette.uiInkMuted`) in every place**, whatever ink
the refusal beside it has: nothing has failed, so it is neither the error colour nor the loss colour. It is a Tiny5
`body` line, no glyph, no chip, no rim, no new art. It **appears solid in one frame and goes in one frame**: no
2-blink, no alpha, no animated dots. The blink stays the mark of an answer (a refusal). Built (#544, #551). **Seen and
confirmed, ink and place** (#550, #560), on `docs/screenshots/544/`: the Writ panel (`01-`, `03-`), the rack panel
(`05-`), the store pane's header (`06-`, `17-`), the start screen (`07-`), the results screen (`08-`), the Name screen
(`10-`), the talk box (`11-`, `13-`), the plot panel (`12-`), the station panel (`14-` to `16-`) and build mode's
footer (`19-` to `21-`): one muted row each, no wrap, in the place the table gives. `18-` (the pack pane's header) and
the height of `21-` are ruled below and in section 3. (`23-` and `24-` show #552's "Tap again to build" rule, since
replaced; `554/13-` is the rule that stands.)

| Place                                 | Where the line sits                                                                       | The refusal or "Can't reach the server" that may replace it |
| ------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Writ panel, station panel, rack panel | the refusal's row, right-aligned                                                          | `hollow-light` (`uiInk`), blinks in                         |
| Plot panel, build mode's list         | the refusal's row, aligned as the refusal is (build mode with a selection: section 3)     | `choir-flame` (`uiError`), blinks in                        |
| Name screen, talk box                 | the error line's place, the note's place under Kesh's line                                | `choir-flame` (`uiError`)                                   |
| Inventory (both ways in)              | the store: its header row, right-aligned. The pack: the ITEMS row (below)                 | `hollow-light` (`uiInk`), blinks in                         |
| Start screen                          | the weapon note's place (under the weapon's name), centred                                | a refusal, also `hollow-dusk`: only the words differ        |
| Results screen                        | under the panel where "Not counted: …" goes, centred, on the `hollow-deep` ground (5.9:1) | "Not counted: …", `spark-ember` (`healthLoss`)              |

- **The row is the refusal's.** A panel with a refusal row grows by that one row while the line shows and shrinks in
  the frame it goes (#301); build mode's list with a selection is the exception (section 3, "Build mode's list").
  When the answer is a refusal or "Can't reach the server", that line takes the row in the same frame, so the panel
  does not move twice. A refusal that arrives in the slot takes it for its own life. One case
  moves a panel twice and is accepted (#550): after an unanswered feed, "Can't reach the server" has gone (2.3 s) before
  the read that follows has its own waiting line (5 s), so the Writ panel loses the row and gets it back. It takes a
  server silent for 30 s, and each step goes with a line that left or came; no empty row is held open for it.
- **The pack pane's lines stand on the ITEMS row, not in its header** (#560; `18-`: the line is 92 UI px, the header
  has 69 free beside "PACK 2/20", and "Can't reach the server…" at 156 is wider than the pane). Every line for the pack
  pane (the waiting line, a refusal, "Can't reach the server", after a move into the pack or a slot) is drawn
  left-aligned at UI x 130, 12 px right of the second item slot, level with the word ITEMS (y 197), on the screen's
  `hollow-deep` ground, one row, same inks and blink. The pack's title is never covered or hidden. The store's lines
  stay in its header. One place each, no width test. A tooltip card may lie over the line, as over anything. Built
  (#564; seen on `docs/screenshots/564/01-` and `02-`).
- **What it covers comes back.** In the inventory's store pane the page counter hides while the line is there, as it
  does under a refusal. On the start screen the weapon note returns when the line goes. On the results screen the
  answer puts the Rations row, "Not counted: …" or nothing in its place, in one frame.
- **No place, no line.** A press whose refusal shows nowhere today has no waiting line either.

## 5. Start screen

Pad glyphs beside a control on this screen follow the rule in section 4 ("Pad glyphs beside a control"); #373 and an earlier decision-log row cite it as section 5, and it is not repeated here.

One weapon per run: the start screen shows the weapon roster as cards. The Hookblade card has its
tier pips, a Tiny5 stat line and its lore below a divider; the other weapons show as locked
("???", a lock, no stats). Only an unlocked weapon can be picked, and it can't be swapped mid-run.
The key hints at the bottom sit on a plain panel sized to them over the shore strip, with the
Kindled standing beside it on the floor (the ink would be under 2:1 on the floor itself). The panel keeps at least
4 UI px of floor between its edge and the Kindled's blade, by moving the Kindled left, never by cutting a hint.
(History: on 2026-12-14, with the encounter hint, the panel grew to 1 px from the tip. The widest panel is the pad's
"Left-stick aim" line with the picker on, 409 px wide with its left edge at x 69, which lay over the blade tip; the
Kindled now stands at x 51 and `startHints.test.ts` pins the 4 px, so the rule is held by a test, not by a look.) A refusal line ("No such encounter.") takes the
weapon note's muted ink and its place.

**The main action and the caret** (ART on #581, 2026-12-27; built, #580; `docs/screenshots/580/01-` and `02-`).
HOLDING's `spark-amber` face alone marks it as the main action; it does not pulse or blink. The seed field's caret
(1 × 8 UI px, `spark-amber`) blinks in whole steps, 400 ms on and 400 off, never faded: confirmed as built. It is a
text cursor, so its blink is not the answer's blink and asks for nothing.

## 6. Controls screen

All numbers are UI px on the 480×270 grid.

### The columns (#567; built by #572)

HAUL has two keys (the middle button and 1): 52 px of 2× cells, which in the 36 px KEYS column of `docs/screenshots/559/`
put the 1 key under the first pad glyph. **Every column holds its widest entry, and no cell, glyph or
word ever runs into the next.** Nothing shrinks, no binding is dropped, and the rows keep their pitch.

| From the group's x | was | now | widest entry |
| --- | --- | --- | --- |
| name and note | 0 | 0 | 72 (`TURNING BLADE`, "rolls where you move") |
| KEYS | 88 | **78** | 52, two glyphs (HAUL) |
| PAD | 124 | **136** | 52, two glyphs |
| TOUCH | 182 | **194** | 32 (`SLOT 2`) |

- The groups stand at x **8** and **246** (were 20 and 250), headers with their columns. 6 px between a full column and
  the next (more than the 4 px inside a two-glyph cell, so a key never reads as part of the pad cell); 13 px from
  `SLOT 1` to the right group's names; the left group starts and `SLOT 2` ends 8 px in from the screen's edges. The
  divider spans x 8 to 472.
- **A key or pad binding with no glyph cell is written at 1×** (Silkscreen 8, UI ink), left-aligned in its column,
  on the Touch words' line (row y + 8), never at the glyphs' 2×. No binding in the data needs it today (#575): the rule
  is for a rebinding. Seen on `docs/screenshots/572/08-` to `10-`, when an Xbox pad's inventory read TOUCHPAD (47 wide,
  ending 11 px short of PACK, on its line).
- **INVENTORY's pad cell is one glyph** on all three presets (#573; built by #575): a DualSense's Touchpad, an Xbox
  pad's View (`xb_view`), x 382 to 406. Seen and confirmed on `docs/screenshots/575/01-` and `02-`; View also reads at
  1× beside Menu on the start screen's hint line and in the inventory's footer (`575/03-`, `04-`, `07-`).
- **Seen and confirmed (#578)** on `docs/screenshots/572/01-`, `02-` and `08-` to `10-`: nothing overlaps and every column holds. On
  HAUL's row with a trigger (Triggers, Left-stick aim) the ink between the 1 key and LT is 8 px, less than the 10 px
  between the narrow mouse glyph and the 1 key, so that row alone reads as three in a line. It is accepted: LT stands
  in the pad glyphs' column under the lit or unlit PAD header, and nothing moves.
- **The footer is solid** (section 4, "No alpha fades on text"). Built (#580; `docs/screenshots/580/03-` to `06-`).
  The older shots (`575/01-`, `02-` and `572/08-`, `09-`) catch its former pulse at four different inks.
- **The keyboard footer keeps the words "LEFT RIGHT".** The sheet has no arrow-key cells, and a binding without a cell
  is written out (section 3, "Key hints"). Arrow-key cells would be new cells on the glyph sheet; none are briefed. On
  `572/01-` the gap from RIGHT to "switch" is 3 px, less than the 4 between LEFT and RIGHT: a written key should stand
  the glyph row's 4 px clear of its verb (built, #580; `580/04-`).

### TURN PIECE, the row for `rotate` (ART on #557, #558, 2026-12-26; built by #559)

GAME DESIGN's ruling is in [`game-design.md`](../design-book/game-design.md) → Controls, "Turning a piece on the
controls screen". The x numbers below are the columns above (built by #572).

**The TUNING row makes way, so TURN PIECE is added and the screen still has fourteen rows.** It keeps two
groups of seven at the 26 px pitch from y 64: nothing shrinks, and the divider (y 246) and footer (y 254) do not move.
An eighth row would not fit: at this pitch it stands at y 246 to 270, over both, and a pitch small enough to clear the
divider (under 23) is less than the 24 px glyph. F2 still opens the tuning panel; its binding stays in `controls.json`.

The right group (x 246), top to bottom: ITEM 2, INTERACT, **TURN PIECE**, CHART PEEK, JOURNAL, INVENTORY, MENU. It
stands under INTERACT, with the other thing done on the holding, and MENU stays last. The left group is unchanged.

| TURN PIECE, row y 116 | at | what |
| --- | --- | --- |
| name | (246, 118) | `TURN PIECE`, Silkscreen, UI ink (53 wide) |
| note | (246, 129) | `build mode`, Tiny5, muted ink (36 wide) |
| KEYS | (324, 116) | the `rotate` binding's glyph (R), from the data like every key |
| PAD | (382, 116) | the L1 cell, then the R1 cell at x 410 |
| TOUCH | (440, 124) | the word `TURN`, Silkscreen, UI ink (24 wide): the sheet has no glyph for it |

- **The pad cell** is two glyphs at 2×, L1 then R1 (as they sit on the pad: back on the left, clockwise on the
  right), left-aligned in the PAD column with the glyph row's usual 4 px gap and nothing between them: no slash, no
  dot, no word. It is the same two-glyph cell the Faces preset already draws for heavy, the Haul and the dodge. It
  comes from build mode's fixed buttons (`MENU_BUTTONS.tabPrev` / `tabNext`), not from the preset (`rotate` is empty
  in all three), so it reads the same on every preset; an Xbox pad shows LB and RB. It is drawn in the UI ink like
  the rest: the screen rebinds nothing today, so there is nothing to mark as fixed.
- **Clearances:** the last row (MENU) ends at y 244, 2 px above the divider; TURN PIECE's cells span x 324 to 464.
