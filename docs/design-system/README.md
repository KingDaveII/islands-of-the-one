Islands of the One is top-down 2D pixel art: quiet, luminous, eerie and holy rather than cute. The world is island-shards floating in the Hollow, a pale sea of light with no source. Light comes from **below and around**, never from a sun. Everything here is drawn at 480 × 270 and scaled ×4 to 1920 × 1080, so **1 game pixel = 4px** in every mockup.

## Content fundamentals

- Write the way the Hollow feels: short, plain, a little wrong. "It hums a lullaby." not "This shard emits a soothing melody!"
- Address the player as "you". Labels are verbs or nouns, two words at most: "Set sail", "Relight", "Room 2/3".
- Use the Lore tab's glossary terms exactly: the Hollow (scholars: the Tehiru), Shard, holding, Pillar, Writ, Writ lines, Sparkglass, Veil, Husks, the Kindled, Works. "Tether" is fine as a verb: "Your Writ tethers 12 plots."
- In-world the deity is only ever "the One"; titles and epithets are fine. The Tetragrammaton and the title read in its place never appear anywhere, including item IDs, file names and inscriptions.
- Lore lines grow more personal with rarity: "Warm." → "It hums a lullaby." → "It knows your name."
- No emoji and no exclamation marks in UI copy. Quoted verse is welcome (Genesis 1:2, Job 41:1, "Holy, holy, holy").

## Color

- The whole game uses at most 32 colors, and the base palettes already use all 32. Never add a raw color: point a role token (`ui-*`, `writ-*`, `health-*`, `rarity-*`) at an existing palette color, or retire one first through ART DIRECTION.
- Build every scene from **the Hollow** (`hollow-light`, `hollow-lavender`, `hollow-dusk`, `hollow-below`, `hollow-deep`) plus **Sparkglass** (`spark-glow`, `spark-amber`, `spark-ember`), then one regional sub-palette of 8–10: Watcher-Pillar (`watcher-*`), Wheel-Pillar (`wheel-*`) or Sleeper-Pillar (`sleeper-*`). Never mix two regions in one scene.
- Enemy families keep their own colors: Husks (`husk-shell` dithered, `husk-core`), the Unwritten (`unwritten-*`, with missing pixels showing Hollow colors), the Choirs (`choir-*`), Dream-Spawn (Sleeper tones plus `dream-night`, shadows doubled).
- **Combat signals are reserved.** `signal-hit` (#FFFFFF) is the only pure white and appears only as a 1–2 frame hit flash. `signal-telegraph` and `signal-telegraph-dark` mark enemy wind-ups and area decals and nothing else, ever.
- **Glow means the player's advantage.** `spark-glow` marks lit Writ letters, focus, the perfect-dodge trail and a broken poise bar. It is 1.2:1 on pale floors, so in the world it always carries a 1 game px `hollow-deep` outline.
- **Ember means running out.** `spark-ember` marks the draining Writ letter, recent health loss and low health.
- Rarity follows Sparkglass warmth: `rarity-1` (pale, cool) → `rarity-2` → `rarity-3` (amber) → `rarity-4` → `rarity-5` (ember red). Always show tier as pips too; `rarity-5` is 2.6:1 on `ui-panel`.

## Type

- Set labels, buttons, item names and numbers in **Silkscreen** (`label`, `title`, `number`, `display`). Set sentences and lore in **Tiny5** (`body`, `lore`).
- Both faces are pixel-exact only at multiples of 8px at 1×: use only the sizes in the type scale (32, 64, 96px at 4×). Never scale text by a non-integer, never use a bold weight, never synthesize italic.
- `ui-ink` on `ui-panel` for text (12.8:1); `ui-ink-muted` on `ui-panel` for secondary text and lore (5.9:1), never on `ui-bevel` (2.8:1). `ui-ink-on-glow` on Sparkglass faces.
- Lore sits last, below a rim divider, in `lore` style and `ui-ink-muted`. The faces have no italic; placement and color set lore apart.

## Surfaces and shape

- Every panel is a fired dark-clay tablet: `ui-panel` face, 1 game px `ui-outline`, a raised top-left `ui-bevel`, a hard 1 game px drop shadow (`shadow-drop`) and a glowing `ui-rim` cracked open at each corner. Use `Panel` and never rebuild it by hand.
- No smooth corners (`radius-none`): cut one pixel from each corner (`chamfer`). No blur, no gradients, no anti-aliasing, no transparency (dithered Husk shells and panels are whole pixels left out, not alpha). The game has two stated exceptions: the perfect dodge's slow-mo dim (`hollow-deep` at 0.28 over the world, under the HUD and every word, 300 ms) and the developer's F3 hitbox overlay (the repo's `docs/design/readability.md` §2).
- Space in game pixels: `gp-1` through `gp-8`, and `tile` (16 game px). Inset the HUD `gp-8` from the screen edge; keep `gp-6` between HUD clusters.
- Keep the HUD small and at the edges: enemies and the player must stay the focus. Use `plain` panels for HUD clusters.

## Scripts and symbols

- Religious and mythological symbolism is welcome: real scripts, halos, crosses, seals, sigils, the Tree of Life. Each faction's script and marks are set in the Game Design Book (Art direction, Scripts and symbols).
- Inscriptions use **the Old Letters**: the Hebrew alphabet, 22 letters and 5 final forms, as proportional pixel glyphs: 2–6 px wide, 8 px tall (two ascender rows for lamed, a 5-row body, a descender row for qof and the finals), set 1 px apart. The letterforms come from the Block Hebrew Alphabet vectors on Vecteezy (vecteezy.com), one block to one pixel. They read right to left; final forms go on the last letter of each word. Use `Inscription`, or `assets/Script` (`old-letters.svg` for artists, `old-letters-8px.png` and `old-letters.json` for the engine).
- Greek (`ΑΓΙΟΣ ΑΓΙΟΣ ΑΓΙΟΣ`) and Latin (`VIGILATE`) are set in Tiny5 capitals with `Inscription` `script: "greek"` or `"latin"`. The Choir hand (Enochian, Lore §4.5) belongs to the Malakhim: 21 letters with Dee's names in Dee's order plus Gon with a point, 7×8 px with thick strokes and wedge ends, traced by hand from Dee's own table (Sloane MS 3188 f.104, public domain) and checked against Kelley's (Sloane MS 3189); no font file was used. Right to left, a plain space between words, no capitals, numbers or punctuation. In the world it spells our own words letter by letter (first line: "guard the way"); never Angelical words, Calls or Great Table names. Each stroke appears first as a faint pale-gold line, then inks black (`Inscription` states `trace`, `ink`, `reveal`). The name filter reads it folded (J and Y to I, V and W to U, K to C) and also blocks the Angelical word for Lord in Choir text. Engine sheet: `assets/Script/choir-hand-8px.png` + `choir-hand.json`. Cuneiform wedges and cylinder seals belong to the Concord, which never carries Jewish imagery.
- The Writ is the signature use: the seal word אמת (emet, "truth"), then the holding's Name. Letters glow (`writ-lit`), drain from the end of the Name (`writ-draining`) and go dark but stay carved (`writ-dark`). When the Writ is empty, the seal's aleph goes dark and it reads מת (met, "dead") in `writ-dead`. Nothing is ever erased.
- Window titles open with the first letters in alphabet order (אבג), never a word. Tooltips give the tier as a Hebrew numeral (א = 1 to ה = 5) beside the pips.
- Crafted items carry the maker's mark of the Watcher behind their skill: a `Sigil` built by the kamea method (gematria digits traced on the magic square of Saturn) from the Old Letters of the Watcher's name. Spellings (Lore §4.1): Azazel עזאזל (smithing), Shemyaza שמיחזה (alchemy), Armaros חרמני, the name cut on his lock (tinkering), Kokabiel כוכבאל (Veils), Penemue פנמוא (Writs and scribing).
- Larger marks use a `Seal`: a 48 × 48 px working circle in the alchemists' manner, with double rings, the name in Old Letters running round the band, a star of as many points as the name has letters, and the kamea sigil at the center. Use seals for Watcher oath seals, sealed doors, crafting circles and vault floors; never for the Concord.
- **Hard rule:** the Tetragrammaton (any spelling or script) and the title read in its place never appear. Every run of letters passes `IslandsUI.safeLetters`, which reads both directions, ignores spaces, line breaks, vowel points and final forms, and also blocks the name's short form and pixel look-alikes (he for chet, dalet for resh, yod for vav). Latin text is also checked folded the way the Choir hand spells it, so every spelling of the name and the title read in its place built on one Gon, one Van or one Veh is caught. Generated Names (`spellName`) are stricter and never contain yod-he at all. Text that fails renders as static, the same static a mad NPC speaks.

## Iconography

- Icons are 16 × 16 pixel art with a 1 px `ui-outline` outline, drawn only from palette tokens (`assets/Icons`, `IslandsUI.Icon`). Flat shading with 2–3 tone steps.
- Show rarity with the slot frame and pips, never by tinting the icon.
- Draw reticles with diagonal rims so they never hide the target behind a plus.

## Using the components

- These are DOM reference components (`window.IslandsUI`): they define the look the Phaser HUD reproduces and are what Claude Design mockups should match.
- Combat HUD: `HealthBar`, `AbilitySlot` (M1: Haul in slot 1, slots 2–3 locked, small variant for dodge), `ChargeMeter`, `PoiseBar` over damaged enemies, `Reticle` at the aim point.
- Holding and menus: `Panel`, `Button`, `InventorySlot`, `Tooltip`, `WritBar`.
- World and feedback (Game design, Spaces and interaction): `Prompt` (the one interact prompt: key, verb, name; verbs Look, Talk, Use, Work, Board, Sign, Take) and `Toast` (one line bottom left, a small glyph, 3 s, at most two stacked; the client's five kinds: skill-level (the skill's own glyph), writ-low, writ-dark, store-full, pack-full; 12 px glyphs from `packages/shared/assets/toast-glyphs-12px.png`). Herald subtitles are `Inscription` in the Choir hand with `state: "trace"` and `resolved: [indices]` for the letters the player has read.
- Engine sheets in `assets/Icons/` (controller glyphs, Hookblade effects) and `assets/Script/` (Old Letters, Choir hand): 1× PNG + JSON, the contract MAIN commits with a test. The sprite-sheet contract for characters is in the book, Art direction → Sprite-sheet spec.
- Script: `Inscription`, `Sigil`, `Seal`, and the helpers `safeLetters(text)`, `spellName(count, seed, context)`, `letters` (the alphabet) and `seal`.

- The M2 UI kit (screen by screen, with the gaps against the client): `m2-ui-kit.md`.
