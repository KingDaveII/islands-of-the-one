# Art direction & visual briefs

Every brief below is a self-contained prompt for Claude Design: copy the code block, paste it, iterate, then log the result in the prototype tracker at the bottom.

**How to use it:**

1. Create a **design system** in Claude Design first, from the style guide below (copy the "Design system prompt" block). Every later brief then starts from the same palette, type and UI rules.
2. Work through the briefs in tracker order: style tiles and UI screens first, since those are where Claude Design is strongest.
3. For sprites and creatures, treat outputs as **concept mockups** (silhouette, palette, mood). Final animated sprite sheets will likely need a pixel-art tool or a matching asset pack.
4. Paste the prototype link (or upload the image) into the tracker row, and note what to change.

Every brief follows Workstreams rule 7: religious and mythological symbolism is welcome, eclectic and a bit extra. Real scripts, halos, crosses, seals, sigils and the Tree of Life are all in play. The one hard ban is the Hebrew name of God: the Tetragrammaton in any spelling or script, and the title read in its place. Before a prototype is approved, read every run of Hebrew letters in both directions and across line breaks. The Concord and the Menders never carry Jewish imagery; their look is Mesopotamian (Lore §5 and §10).

## Style guide

Top-down 2D pixel art: quiet, luminous, eerie and holy rather than cute. Light comes from *below and around*, never from a sun.

The [Islands of the One design system](https://claude.ai/artifact/RBtKRQ5gmdj76MLCM4fPAt) implements this guide as tokens, type, the inscription script and UI components. Every mockup and HUD spec starts from it.

### Technical specs

The numbers live in the repo now:

- sizes, canvases, colours and drawing rules in `art/anchors/style-sheet.md`;
- resolution, tiles and the sheet contract in `docs/design/sprites.md` (version 2 after G1.5).

In short:

- the world view is 960×540 at 2×, with whole-pixel zoom and a height that fits the window; the UI keeps its own 480×270 grid;
- tiles are 32 px;
- Kindled are 45 px and Scattered 48 px, on 64×64 canvases with the soles on row 53;
- icons are 16 px and portraits 64 px;
- the palette is 32 colours, and sprites use a 28-colour whitelist.

### Palettes

| Palette | Mood | Key colors (hex, starting point) |
| --- | --- | --- |
| **The Hollow** (base) | Luminous absence, pale and churning | `#F4EFE6` light-without-source, `#D9D2E9` pale lavender, `#A99FC4` dusk violet, `#5B5478` deep below the hull, `#2A2540` the Deep |
| **Sparkglass** | Warm fallen light | `#FFE7A3` glow, `#F2B65A` amber, `#C9733A` ember core |
| **Kindled clay** (skin) | Matte, dry, faintly dusty unfired clay with points of light; four tones chosen at creation (Lore §7) | Fill / shade: grey-ochre (default, and every Writ) `#8C7F6E` / `#5E5448`; pale `#E8E2D6` / `#8C7F6E`; red `#C98F78` / `#9C5B4A`; river-dark `#5E5448` / `#2A2540`; light-freckles `#FFE7A3` in every tone. No shine, no gradient: the matte finish and the lights are what set a Kindled apart from the Scattered. |
| **Watcher-Pillar** regions | Iron chain, heavy rain, bells | `#4A4E57` iron, `#7D8794` wet stone, `#3E5C7A` rain blue, `#A8743A` bell bronze |
| **Wheel-Pillar** regions | Brass, eyes, constant motion | `#C79A3E` brass, `#8A6420` dark brass, `#E9E4D4` eye-white, `#2F7F7A` patina teal |
| **Sleeper-Pillar** regions | Warm body-land, night | `#C98F78` warm flesh, `#9C5B4A` ochre-red, `#E3C29E` soil, `#24305A` night blue |
| **Husks** | Translucent shell, bright core | `#E8E2D6` pearl shell (semi-transparent), `#FFF4C7` core flare |
| **The Unwritten** | Faded, missing | `#8C7F6E` sailcloth, `#5E5448` tar, "missing" pixels shown as Hollow colors bleeding through |
| **Choirs** | Paper, gold, flame | `#FBF8F0` paper white, `#D8B24A` gold, `#F07A3A` flame, `#B5402E` deep flame |
| **Dream-Spawn** | Wrong-scale dreams | Sleeper flesh tones + `#1C2147` night blue, shadows doubled |
| Combat signals (reserved) | Read instantly, never decorative | #FFFFFF hit flash (the only pure white), #E0457B telegraph, #8E2550 telegraph dark; perfect-dodge trail reuses Sparkglass #FFE7A3 |

These palettes already total 32 colors, the whole budget. New needs reuse an existing color through a role token; adding a color means retiring one (closest pair: Dream-Spawn `#1C2147` and Sleeper night `#24305A`).

### UI and type

- Panels look like **fired clay tablets** with a thin glowing inscription rim; the clay is dark (#2A2540 face, #5B5478 bevel) so panels read over pale floors. Labels and numbers are set in Silkscreen, sentences in Tiny5 (both OFL, pixel-exact only at multiples of 8px).
- Inscriptions use the **Old Letters** (the Hebrew alphabet) as proportional pixel glyphs 2–6 px wide and 8 tall (2-row ascender, 5-row body, descender row), read right to left, with final forms at word ends. The letterforms come from the Block Hebrew Alphabet vectors on Vecteezy, one block to one pixel. Window titles open with a short run of them, aleph to tav in alphabet order, never a word. The invented rim script is retired.
- The **Writ** is the signature UI element: its Old Letters glow (charged), dim (draining) or go dark (empty). Every Writ opens with the seal word אמת (emet, "truth"). When the Writ is empty its aleph goes dark and the seal reads מת (met, "dead") in ember: the golem's erased letter (Lore §4.2).
- Item rarity follows Sparkglass warmth: cool pale (common) to warm amber to ember red (rare). Tooltips repeat the tier as pips and as a Hebrew numeral, א to ה.
- Crafted items carry the **maker's mark** of the Watcher behind their skill (Lore §4.1), shown in the tooltip header: a sigil built from the Old Letters of that Watcher's name (Azazel for smithing, Shemyaza for alchemy, Armaros for tinkering, Kokabiel for Veils, Penemue for Writs).
- Lore text in tooltips sits below a divider in muted ink (#A99FC4), set apart from stats; the pixel faces have no italic.

### Scripts and symbols

Every faction and place has its own script and marks, so a player can tell who made a thing by how it is inscribed. At 1× a letter is up to 6 pixels wide and 5 tall, so inscriptions in the world are ornament; anything a player must read lives in the UI at ×4. Larger marks (Watcher oath seals, sealed doors, crafting circles, vault floors) use a Seal: a 48×48 px circle in the manner of an alchemist's working circle, inspired by Fullmetal Alchemist's transmutation circles but drawn our own way, never copied. It has double rings, the name in Old Letters running round the band, a star with as many points as the name has letters, and the name's kamea sigil at the center. Seals never go on Concord or Mender items.

| Who or where | Script | Symbols and ornament |
| --- | --- | --- |
| The Old Letters: Writs, route waymarks, Veils, the Hollow's afterimages | Hebrew square script, pixel-cut, right to left | Sefirot circles and the 22 paths; each route's waymarks carry its own letter |
| Scriptorium of Washed Names | Old Letters and Aramaic, with Greek and Latin marginalia | Tree of Life diagrams, Genesis 1:2 over the door, letters washing out of wet tablets |
| Concord of Pillars and the Menders | Cuneiform wedge marks | Ziggurat towers, cylinder-seal friezes (also on the back of every Writ), winged discs; Menders add a gold suture thread. Never Jewish imagery |
| The Choirs | Greek (ΑΓΙΟΣ ΑΓΙΟΣ ΑΓΙΟΣ on Seraphim wings); the Choir hand (Dee and Kelley's 21 letters plus Gon with a point, traced from Sloane MS 3188, right to left, our own words letter by letter) on Malakhim warnings, the Waymark Herald's subtitles, the waymark stones' small print and Kallistos's cipher pages | Halos, mandorlas, rings of eyes, six wings, flaming swords, Solomonic pentacles on Cherubim doors with the divine-name slots filled by אחד (R19: never static, never the banned names) |
| Watcher-Pillar cities | Latin on bells (VIGILATE, "keep watch"); the bound Watcher's name in Old Letters | A chain-cathedral (Lore §18.6): tall narrow towers of black iron joined by swags of chain, a bell on every swag; no spire, no pointed arch, no stone buttress; oath seals and sigils on the chains |
| Wheel-Pillar cities | Old Letters on wheel rims: אופן בתוך אופן ("a wheel within a wheel") | Eyes, nested rings, fragments of the Throne-Chariot, a Tree of Life floor mosaic |
| Sleeper-Pillar shards | Aramaic letters as in the Dead Sea Scrolls, on cave murals | The dreams of Ohya and Hahya: a garden under water and fire, a tablet with all but three names washed away |
| The Unwritten | Old Letters scratched out | The screech owl of the First Who Fled (the KJV renders lilith as "screech owl", Isaiah 34:14) |
| The Sitra Achra (deepest ring) | Old Letters mirrored and upside down | The Tree of Life inverted; mirrored runs are checked for the ban too |

![The Choir hand: each of Dee's 21 letters as the crop from his 1583 table above the 8 px pixel glyph traced from it, in Dee's order with Gon with a point beside Gon.](media/art-01-the-choir-hand-each-of-dee-s-21-letters-as-the-c.png)

![The 1× test: Gon, Gon with a point, Pal, Ceph and Mals on lavender and on the Deep, at 1× and 4×.](media/art-02-the-1-test-gon-gon-with-a-point-pal-ceph-and-mal.png)

### Combat readability

Everything that matters in a fight must read at 1× (480 × 270) in a busy room, in every regional palette.

- **Silhouette first.** Player, enemies and projectiles are recognizable as flat shapes. The player always carries the highest-contrast outline in the room.
- **Grounding shadow.** Every character and enemy sits on a small dark ellipse (`#2A2540`, dithered) so position reads against pale floors. Light still comes from below and around, so shadows are soft and directly underneath, never cast sideways.
- **Telegraphs.** Before an attack, the enemy flashes and winds up in the reserved telegraph color (`#E0457B`). Area attacks show a ground decal in the same color before they land. Nothing else in the game uses this color.
- **Hit flash.** A struck target turns pure white (`#FFFFFF`) for 1–2 frames during hitstop. Husks also chip pixels off their shell on each hit.
- **Dodge and i-frames.** The player sprite flickers on alternate frames while invulnerable. A perfect dodge leaves a short Sparkglass-colored afterimage trail with a 1 px #2A2540 outline, without which it disappears on pale floors (`#FFE7A3`).
- **Poise.** A thin poise bar appears above an enemy only once it has taken damage; shell and plate cracks show the same state on the sprite.
- **Aim.** A small reticle of four broken rims around a spark marks the 360° aim direction; the sprite turns to the nearest of 8 facings.

### Design system prompt

DS-00 was built from the first version of this prompt. The prompt below follows rule 7; DS-00 has a revision pass flagged in the tracker.

```
Create a design system for "Islands of the One", a top-down 2D pixel-art browser game.
Mood: quiet, luminous, eerie and holy. A world of floating island-shards in a pale sea of light with no source ("the Hollow").
Resolution 480x270 scaled x4. Tiles 16x16. Max ~32 colors, flat shading with 2-3 tones, no gradients, colored dark outlines.
Base palette: #F4EFE6, #D9D2E9, #A99FC4, #5B5478, #2A2540. Accent (Sparkglass): #FFE7A3, #F2B65A, #C9733A.
Kindled skin is matte unfired clay in four tones (fill/shade): grey-ochre #8C7F6E/#5E5448, pale #E8E2D6/#8C7F6E, red #C98F78/#9C5B4A, river-dark #5E5448/#2A2540, always with a few #FFE7A3 light-freckles.
UI: panels look like fired clay tablets with a thin glowing inscription rim. Pixel fonts for text: Silkscreen for labels and numbers, Tiny5 for sentences.
Ornament uses real scripts and symbols: the Old Letters (the Hebrew alphabet, as proportional pixel glyphs 8 px tall, right to left) on Writs and inscriptions, Greek and Enochian for the angelic Choirs, Mesopotamian cylinder seals for the Concord, sefirot circles, halos and seals.
Hard rule: never write the Tetragrammaton (any spelling or script) or the title read in its place; check every run of Hebrew letters in both directions.
Rarity colors: pale cool (common) -> amber -> ember red (rare); tooltips also show the tier as a Hebrew numeral.
Combat signals (reserved, never decorative): hit flash #FFFFFF (the only pure white), telegraph #E0457B with dark #8E2550, perfect-dodge trail #FFE7A3.
Include: color tokens, type scale, panel/button/tooltip components, an inventory slot, a Writ bar of glowing Old Letters opened by the seal word אמת (empty: the aleph goes dark and it reads מת), an ability slot with a cooldown sweep and a locked state, and an enemy poise bar.
```

## Key art & environments

Each prompt assumes the design system above is selected.

### KA-01 Key art: the Kindled at the edge of the Hollow

```
Key art, 16:9, pixel art in the Islands of the One design system.
A tiny one-seat boat with a short stitched shroud ("Veil", stitched with rows of Old Letters) sails across a pale, slowly churning sea of light with no light source: brightest at the horizon, darkest directly beneath the hull. Afterimages of the broken Bowls drift through the light: arcs of the ten sefirot circles, lines of the twenty-two paths, half-erased Old Letters.
Around it, island-shards float at different depths; one coastline subtly resembles fingers. Far away, a large island in the rain with tiny bells on swags of chain between black iron towers (a chain-cathedral: no spire, no pointed arch), enormous chains descending into it toward something unseen (a Watcher-Pillar city). High above, almost lost in the glare, a ring of eyes turns slowly (an Ophan).
Mood: lonely, luminous, holy, a little wrong. No sun, no stars, no text except the title area left empty at top. Never write the Tetragrammaton or the title read in its place in any script.
```

### ENV-01 The Hollow: map background and sailing tile

```
Seamless tileable background, pixel art, 480x270 at x4, Islands of the One design system.
The Hollow: a luminous absence, not water. Pale cream-lavender light that churns slowly in large soft bands, brightest toward the top edge, darker violet toward the bottom.
Rare faint afterimages of the broken Bowls drift through: arcs of the ten sefirot circles, straight path lines between them, half-erased Old Letters (Hebrew square letters, 8 px tall).
Also show a 4-step variant set: inner ring (thin, bright), middle ring, outer ring / "the Deep" (older, darker, more afterimages), and the Sitra Achra, the deepest ring, where the letters drift mirrored and upside down.
No run of letters may spell the Tetragrammaton or the title read in its place, read in either direction.
```

### ENV-02 Watcher-Pillar city

```
Top-down pixel-art town scene, 16x16 tiles, Watcher-Pillar palette (iron #4A4E57, wet stone #7D8794, rain blue #3E5C7A, bell bronze #A8743A).
A chain-cathedral built on a large shard, in heavy rain: tall narrow towers of black iron joined by heavy swags of chain, a bell on every swag. No spire, no pointed arch, no stone buttress: it is not a Gothic church. Bells hang everywhere and some swing on their own; their rims are cast with the Latin VIGILATE ("keep watch").
At the center, enormous chains descend into the ground toward something bound below (never shown). Where they meet lies an oath seal: the sigil of the bound Watcher (here Azazel, עזאזל), built from the Old Letters of its name and cut into an iron plate.
The Concord's buildings stand apart in Mesopotamian style: a stepped ziggurat office, cylinder-seal friezes over the doors, no Jewish symbols.
Market stalls, a notice board, a dock; the route waymarks at the dock each carry a single Old Letter.
Mood: solemn, wet, watched.
```

### ENV-03 Wheel-Pillar city

```
Top-down pixel-art town scene, 16x16 tiles, Wheel-Pillar palette (brass #C79A3E, dark brass #8A6420, eye-white #E9E4D4, patina teal #2F7F7A).
Gyroscopic brass architecture: rings within rings, slowly rotating bridges, eyes carved into every surface. Nothing is fully still.
At the center, a colossal wheel whose rim is full of eyes (an Ophan torn from the Throne-Chariot), tilted as if trying to roll somewhere that no longer exists. Its rim carries אופן בתוך אופן ("a wheel within a wheel", Ezekiel 1:16) in the Old Letters.
The plaza floor is a mosaic of the Tree of Life: ten circles and twenty-two paths, with this city's own circle lit.
Mood: mechanical, observed, holy, restless.
```

### ENV-04 Sleeper-Pillar shard

```
Top-down pixel-art landscape, 16x16 tiles, Sleeper palette (warm flesh #C98F78, ochre-red #9C5B4A, soil #E3C29E, night blue #24305A).
An island whose hills are ribs and knuckles under warm soil and grass: a sleeping giant (Ohya). The coastline rises and falls slowly like breathing (show 2 frames: tide in, tide out).
A cave mouth leads underground. The murals around it look prophetic, painted with Aramaic letters as in the Dead Sea Scrolls: a garden destroyed by water and fire, and a stone tablet with all but three names washed away (the Book of Giants).
Mood: warm, organic, uncanny.
```

### ENV-05 Starting holding

```
Top-down pixel-art scene, 16x16 tiles, Islands of the One design system.
A small floating island, about 28 x 20 tiles (the four 6 x 6 plots in a ring round the post; `game-design.md` has the layout), with a stone post at its center holding a palm-sized clay tablet (the Writ). Its face is inscribed in glowing Old Letters (Hebrew square script, right to left): the seal word אמת ("truth") on the first line, then the holding's Name (example: גבעה).
A raft of pale shell-matter is tied at the edge. Empty building plots are marked on the ground, each corner stone cut with one Old Letter. The outermost edge fades into haze.
Show 3 states: Writ charged (all plots clear); Writ dimming (the left end of the Name dims, outer plots hazy); Writ dark (every letter dark but still carved, the aleph of אמת dark so the seal reads מת, "dead", in ember; outer plots faded but still faintly visible, never gone).
No run of letters may spell the Tetragrammaton or the title read in its place.
```

### ENV-06 Hollow Storm

```
Pixel-art map event, top-down, Islands of the One design system.
A Hollow Storm: a surge where the void briefly "remembers being full". Light floods in as bright overexposed bands; for a frame at a time whole sefirot circles flash into view inside them, as if the Bowls remembered their shape. Translucent shell-creatures (Husks) are born inside it, glowing cores visible.
Show it as a map overlay over the Hollow background, about 120x80 px, with a 4-frame pulse.
```

### ENV-07 Malkhut, the Kingdom (location art)

```
Top-down pixel-art location, 16x16 tiles, Islands of the One design system; the full city of Lore §17.1 as walkable terraces (CV1-T09 is only the symbolic arrival view). Palette: dark tar-sealed brick, lamp amber, Wheel brass, bitumen-black hulls, pale shell, the hearth's orange; the seven glazed stages of the ziggurat are the only strong colours. No sun: steady brass-gold from the Wheel, lamps on every terrace, the Hollow pale and calm around the island.
A big round Shard built up in five stepped terraces from the harbour to the centre, each edged in dark brick and lined with lamps, so the whole city reads as a low ziggurat; on top the E-kalamma, seven stages glazed black, red, blue, ochre up to gilt, built around the lower half of the Wheel, whose two rims rise out of its open summit. The harbour faces the wash-up zone; the tav stele stands at the harbour mouth, and clay lamp-buoys mark the road north to Yesod.
Terrace 1, the Harbour Ring: stone quays like spokes into glass-clear water; a curved breakwater with the Tide Bell in an open brick tower and the empty seal-ringed footing for the Tav Beacon; the Seal Quay (west) with the Fleet's black stepped-stern ships and the seal-ship's mast-tall cylinder, clerks with ledgers at every gangway; the Common Quay (east) with the harbour board (fired-clay name tiles under tide-marks, newest at the top), the walled Raft Pen full of patch-skiffs and stacked shell plates, the Eel Market along the waterline (grills, baskets, deep-casters); Kallistos's covered reading-boat with racks of drying tablets under the Scriptorium's terrace; shell-chaff wheeling like gulls and children with nets.
The Lamp Stair: one broad stair from the Common Quay straight up through every terrace to Hearth Square, a lamp niche every tenth step, the Wheel in view and growing the whole way.
Terrace 2, the Weighing: market stalls under striped awnings; the Weigh-House, a squat brick hall with a cart-sized bronze balance outside; Puzur-Amurri's stall at the top of the stairs with strings of sealed beads.
Terrace 3: the Thread Lofts, tall open-sided weaving halls with lengths of shroud hanging in the draft, rows of Old Letters names, the seal band between them on the newest; and the Wet House, the one building that is not Concord: whitewashed, no seals, a plain door with the Scriptorium's verse over it in the Old Letters, racks of tablets standing in shallow water inside, the whole house dripping.
Terrace 4, the Houses: flat-roofed tar-brick houses round small courtyards, a lamp niche and a small cylinder seal pressed over every door, looms, washing, children, a little Fountain over every fire.
Terrace 5, Hearth Square: the Fountain of Bowls inlaid in brass in the paving, the lowest basin polished bright; the Concord hearth, a wide low hall with fire in its mouth, the registry table and kilns inside, heat-vents in the paving, the bronze tithe-bowl before the fire; over the door the painting (one gold thread from bare plaster into a vast figure of eyes and streaming light, ten basins in three columns joined by twenty-two channels each with one small Old Letter, tav into the lowest, people with cupped hands below in every skin shade, hairline cracks filled with gold leaf); the Board of Works, clay tablets on bronze pegs; the hearth-speaker in fringed robes at the lighting. On the ziggurat's far side a low bronze door sealed with a broad Concord seal, guarded.
The Wheel: brass, a ring set at an angle inside a second ring, rims crowded with carved eyes that open and close in a wave running once round per tide; the ornament (Lore §18.5, not the Herald): a small paper-white figure standing on the upper rim, arms folded, no face, cord, halo or wings, never on the same spot twice, may be left out, never labelled.
Keep the Concord Mesopotamian (cylinder seals, cuneiform-like marks, ziggurats): no Jewish symbols, seals or hexagrams on Concord buildings. Old Letters only where Lore places them (harbour board, Veils, the Wet House door, the painting's channels); no run of letters may spell the Tetragrammaton or the title read in its place.
```

### ENV-08 Yesod, the Foundation (location art)

```
Top-down pixel-art location, 16x16 tiles, Islands of the One design system; the harbour and Wheel of Lore §14.26–14.27, the second Pillared City on the Kingdom's road and the first place where the brass, gyroscopic look takes over from Malkhut's ziggurat. Palette: Wheel brass #C79A3E and dark brass #8A6420, eye-white #E9E4D4, patina teal #2F7F7A, lamp-oil fog, tar-black hulls, verdigris-green wrap on the people. Lamp-oil light, no sun; the Hollow pale and calm beyond the rim. Concord seals hang on lintels, but no ziggurat, no stepped brick.
The Wheel: a ring of brass as wide as the harbour, tilted, rising out of the Hollow with its lower half sunk, shown as a dark ring under the light. One crack runs across it, drawn plainly (the Wheel is cracked and half sunk; Malkhut's turns, this one does not). The rim carries a hundred and forty-four eyes; read at 1x as an even row of eye-white ovals, the lids opening and closing in a rolling wave round the rim, so that from afar it reads as a slow shimmer of gold (Lore §18.5); a restored rim shows all 144 open (§18.12). No fraction open at rest is given by Lore; draw a few open at a time. They are carved, never painted flat: lid, lash line, iris. The city clings to the rim and to terraces of brass scaffold on the inner spokes, with bridges and ladders between; nothing level, everything a few degrees off true.
Eyes are carved everywhere else too: rails, steps, door-lintels, cobbles, so that nothing is quite unwatched. Some read as watching (iris, a catch of light), some are only carved (a plain outline). Keep both kinds.
The Sunk Quay: the lower harbour, half under water, quays like leaning spokes, boats tied to spokes by chain, the waterline climbing the brass in tide-stains. At its head, the wardens' hut: riveted brass, and on its wall a hundred and forty-four tiny brass drawers stacked like pigeonholes, one for each rim-eye, each with a tally stroke under it; every drawer holds a small eye but one, whose stroke is crossed out. A brass catwalk reaches from the hut out over the quay to the empty socket on the Wheel's rim. Gugal Enlil-bani (old, ink to the knuckles, three keys on a cord) stands at the door.
At the harbour mouth, the second tav stele, its Herald (plain halo disc, gold cord) turned south toward the Beacon's light, its face toward the way the player came. Haze under the sunk half: lamp-oil fog, a bent spoke the length of a boat, heaps of rivets (this is the dive, drawn as a separate scene; the fog is where the first Yesod dive happens).
Show it three times: the Wheel at rest, and at the full of the tide, when the whole floor lifts a finger's width (a 2-frame shift of 1 px on every rail and step, no more), and once more after the rim-eye is set, with every eye open and the rim eyes turned north for one frame.
Mood: mechanical, observed, tilted, patient. A city that holds up the Kingdom and is cracked.
The Old Letters appear only on the rim-eye's lid (a single word) and on the stele's waymark; no run of letters may spell the Tetragrammaton or the title read in its place.
```

## Characters, factions & props

### CH-01 The Kindled and the four Remembrances

```
Pixel-art character sheet, 16x24 px sprites at x4, 8 facings (S, SE, E, NE, N, NW, W, SW), Islands of the One design system.
A Kindled: a settler with no past, simple layered sailcloth clothing, a blank clay tablet on a cord. Same base body, four cosmetic "Remembrance" variants:
- Clay: earthy browns, river-mud hems, a clay bead.
- Ash: grey and charcoal, singed edges, a faint ember mark.
- Tide: pale blue-violet, wet-looking cloth, a drop-shaped charm.
- Wing: off-white, feather-like scarf trailing, light posture.
Skin: matte, dry unfired clay with a few points of light like freckles, in four tones chosen at creation (grey-ochre, the default, then pale, red and river-dark). No race or gender markers beyond silhouette options; neutral faces.
M1 weapon: the Hookblade, a short single-edged blade with a forward hook at the tip. Show an idle pose holding it in the right hand in each facing (in W the generator draws it in the near hand, so the blade stays visible; in NW and N it may be hidden behind the body).
```

### CH-02 Faction NPCs

```
Pixel-art NPC lineup, 16x24 px at x4, front view, Islands of the One design system.
1. Concord of Pillars official: a dark Concord wrap with a fringed lamp-amber hem (Lore §18.1, §18.2), Mesopotamian in cut; no headdress is settled, so none is drawn; a cylinder seal on a cord at the chest. Calm, trustworthy-looking (they are lying). No Jewish symbols on the Concord.
2. Mender (Concord inner circle): the same robes, with a thin golden suture-thread stitched across the chest.
3. Scriptorium of Washed Names archivist: a woman of about sixty in a plain undyed linen cloth on her head and an undyed or whitewash-grey wrap, no fringe, no seal, ink to the wrists (Lore §18.1); carrying a dripping tablet whose marks are washing away.
4. Unwritten defector: ragged sailor whose sprite edges are missing pixels, face slightly blurred, a tablet on a cord with its Old Letters scratched out, a screech-owl mark on the shoulder.
```

### PR-01 The Writ: states and tiers

```
Pixel-art prop sheet, Islands of the One design system.
The Writ: a palm-sized tablet of fired clay set into a short stone post. The front is inscribed in the Old Letters (real Hebrew square script, right to left, as proportional pixel glyphs 8 px tall): the seal word אמת ("truth") opens the first line, then the holding's Name. The back carries the Concord's cylinder-seal frieze rolled into the clay (Lore §18.12: a tower of seven square tiers, ten small bowls, two cupped hands and a plain ring; no figures; no Jewish symbols).
Row 1, charge states: all letters glowing warm Sparkglass amber; the left end of the Name dimming (Hebrew reads right to left, so the outer letters are on the left); empty: every letter dark but still carved, and the aleph of אמת dark so the seal reads מת ("dead") in ember, the golem's erased letter.
Row 2, tiers ("Writ lines"): 1, 2, 3 and 4 lines of inscription (example Name lines: גבעה / נחל / אבן), the tablet growing slightly larger.
Row 3, the back: the cylinder-seal frieze.
Sizes: 16x16 world sprite and 64x64 UI icon. At 16x16 the letters are a few lit pixels; at 64x64 they must be legible.
Hard rule: no run of letters may spell the Tetragrammaton or the title read in its place, read in either direction or across lines.
```

### PR-02 Sparkglass tiers

```
Pixel-art item icons, 16x16 px at x4, 1px colored outline, Islands of the One design system.
Sparkglass: fallen light hardened into brittle, warm, faintly humming crystal.
Five tiers from common to rare: pale cool chip -> clear shard -> warm amber cluster -> deep amber with inner glow -> ember-red crystal that seems to pulse, with ten tiny lights inside arranged like the Tree of Life.
Add a tooltip mockup for each: tier as pips and as a Hebrew numeral (א, ב, ג, ד, ה), and lore lines: "Warm." / "It hums a lullaby." / "It knows your name."
```

### PR-03 Ships and Veils

```
Pixel-art ship sheet, top-down, Islands of the One design system.
Progression: a raft of pale shell-matter -> a one-seat boat -> a small sloop -> a two-mast ship with crew quarters.
Each carries a Veil: a sewn shroud stitched with rows of names in the Old Letters (Hebrew square script), draped from the mast or rails, its hems stitched with rows of small marks, a thumb tall, a hand apart, dark thread on pale cloth (Lore §18.12; the one constellation is a diagram of ten points and twenty-two lines, never stars, §18.14). Show 3 Veil lengths (short, medium, long). Longer Veil = more names = can sail deeper.
Also: a damaged Veil (slashed by raiders) with cut letters and haze leaking onto the deck.
No stitched name may spell the Tetragrammaton or the title read in its place.
```

## Enemies

One sheet per family; silhouettes must read clearly at 1× in a busy room.

### EN-01 Husks

```
Pixel-art enemy sheet, top-down, 16x16 to 32x32 px at x4, Husk palette (pearl shell #E8E2D6 semi-transparent, core flare #FFF4C7).
Husks (the Scriptorium calls them qliphoth, "shells"): hollow, translucent, flaking shards of the broken Bowls with ONE bright point of light inside, like a lantern in a cracked eggshell. Larger shells may carry fragments of rim-marks (a few broken strokes, never a whole letter or a readable word; Lore §18.7), never Peelings, the Glowing Shell or the Mourning Husk.
- Peeling: small skittering curled flake, swarmer.
- Nutshell: armored round shell with a second inner shell (show both layers cracking).
- Rind-Eel: a flat ribbon of mottled grey rind with fine cross-creases like a pressed ribbon, a frilled edge and a dim light down its middle, about three people long; not jointed and not plated (Lore §18.7). It lives in a floor crack: a submerged state (only a faint ripple of its light at the crack), a surfaced state, the Lash wind-up and a stranded state lying out of its crack. Also the deep-casting catch.
- Mourning Husk: shell around a human-shaped spark, standing still with one hand open, faintly whispering (speech-wisp effect).
For each: idle frame, telegraph frame in #E0457B, hit frame with pixels chipping off, death frame where the core flares and a Sparkglass chip drops.
```

Concept pictures (script-drawn for understanding, not shippable sheets; `art/clean/concepts/husks.py`). The Peeling and the Nutshell are the game's own sheets, shown as they ship. The Storm-Husk, the Cloud-Husk and the Fire-Husk (EN-01b) and the Glowing Shell are drawn from the Lore and the spec, not from the brief above; their heights (Storm 40 px, Fire 44 px shrinking to 30, the Cloud-Husk's core 22 px, the Glowing Shell 24 px) are decided, David approved ART's guesses on 2026-12-14 (#424); the Glowing Shell is also drawn awake with its Flare, and the Rind-Eel (a flat ribbon, Lore §18.7) is drawn from its spec (#466); its height above the floor and its length are not ruled. The Mourning Husk has no spec and is not drawn.

![Concept picture (script-drawn, not a shippable sheet): the Peeling as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, lunging and broken, and the solid line of its Lunge (44 px).](media/husks-peeling.png)

![Concept picture (script-drawn, not a shippable sheet): the Nutshell as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, with its outer shell broken and with both broken, and its Slam circle (40 px, pink).](media/husks-nutshell.png)

![Concept picture (script-drawn, not a shippable sheet): the Storm-Husk beside the Kindled, spinning and stopped with its core out, and the Draw ring (72 px, dashed hollow-below, not pink) with the Whirl ring (36 px, pink) and the two Peelings it flings; the height (40 px) is David's (#424).](media/husks-storm-husk.png)

![Concept picture (script-drawn, not a shippable sheet): the Cloud-Husk's bank beside the Kindled (64 px across, radius 32, as the text and the data say), the glint, the core with the fog blown away, and the Strike line (90 px, pink, over the fog).](media/husks-cloud-husk.png)

![Concept picture (script-drawn, not a shippable sheet): the Fire-Husk beside the Kindled, shrinking in three stages to a bare core, and the Scorch cleave (90 degrees, 40 px) with the Burst ring (60 px), both pink, and the 14 s clock ring (readability §2b) at 0.5, 7.5 and 12.2 s; the height (44 px shrinking to 30) is David's (#424).](media/husks-fire-husk.png)

![Concept picture (script-drawn, not a shippable sheet): the Glowing Shell beside the Kindled, asleep with the stand-down mark, awake without it, and the Flare (a 40 px ring on itself, 800 ms, pink) with the 4 slivers it drops broken; the 24 px size is David's (#424).](media/husks-glowing-shell.png)

![Concept picture (script-drawn, not a shippable sheet): the Rind-Eel as a flat, unjointed ribbon of mottled rind: submerged (a ripple at its crack), surfaced, winding up in pink, stranded out of its crack, and its Lash (a 56 px line, 10 px wide, pink) with the 24 px circle a hook must pull it out of; its height above the floor and its length are not ruled.](media/husks-rind-eel.png)

### EN-02 The Unwritten

```
Pixel-art enemy sheet, top-down, 16x24 px at x4, Unwritten palette (sailcloth #8C7F6E, tar #5E5448) with missing pixels where pale Hollow light bleeds through.
Raiders who scratched out their own Names; the older they are, the more of their sprite is missing. Their tablets show Old Letters scratched through; their banners carry a screech owl, the mark of the First Who Fled (whom the Concord calls Lilith).
- Scratcher: boarding grunt with hook and knife, mostly intact.
- Blank Captain: face of smooth featureless clay, long coat, half its edges flickering.
- Veil-Cutter: wields a long hooked cutter on a pole, like a pruning hook, for slashing ship shrouds.
- Chorister of the Fled: chanting support caster, mouth open, sound rings that erase buffs.
```

Concept pictures (script-drawn for understanding, not shippable sheets; `art/clean/concepts/unwritten.py`). The Figurehead, a heavy, is drawn from the Lore and the spec, not from the brief above. David's #370 (2026-12-14): the missing pixels show Hollow colour (lavender and dusk), as these pictures draw them, for all five; the count lost per age and the exact tokens are ART's to settle at the EN-02b sprites.

![Concept picture (script-drawn, not a shippable sheet): the Scratcher beside the Kindled, large, and its Snatch (the spec gives no ground shape for it).](media/unwritten-scratcher.png)

*Concept picture (script-drawn, not a shippable sheet): the Scratcher beside the Kindled, large, and its Snatch (the spec gives no ground shape for it).*

![Concept picture (script-drawn, not a shippable sheet): the Veil-Cutter beside the Kindled, large, and the X of its Cut (100 degrees, 32 px reach, drawn pink).](media/unwritten-veil-cutter.png)

*Concept picture (script-drawn, not a shippable sheet): the Veil-Cutter beside the Kindled, large, and the X of its Cut (100 degrees, 32 px reach, drawn pink).*

![Concept picture (script-drawn, not a shippable sheet): the Chorister beside the Kindled, large, and the Unsung ring (96 px, dashed hollow-below, not pink).](media/unwritten-chorister.png)

*Concept picture (script-drawn, not a shippable sheet): the Chorister beside the Kindled, large, and the Unsung ring (96 px, dashed hollow-below, not pink).*

![Concept picture (script-drawn, not a shippable sheet): the Figurehead beside the Kindled, large, and its Grab line (56 px, pink); the hold itself is open (#222), not drawn.](media/unwritten-figurehead.png)

*Concept picture (script-drawn, not a shippable sheet): the Figurehead beside the Kindled, large, and its Grab line (56 px, pink); the hold itself is open (#222), not drawn.*

![Concept picture (script-drawn, not a shippable sheet): the Blank Captain beside the Kindled, large, and one of its three stroke arcs (110 degrees, 36 px reach, pink).](media/unwritten-blank-captain.png)

*Concept picture (script-drawn, not a shippable sheet): the Blank Captain beside the Kindled, large, and one of its three stroke arcs (110 degrees, 36 px reach, pink).*

### EN-03 The Choirs (construct guardians)

```
Pixel-art enemy sheet, top-down, 32x32 to 48x48 px at x4, Choir palette (paper white #FBF8F0, gold #D8B24A, flame #F07A3A, deep flame #B5402E).
The Choirs: ancient angelic constructs still guarding the way, holy and terrifying at once. Use real angelic imagery: halos, mandorlas, rings of eyes, many wings, flaming swords. Their holy light is gold and flame; the pink telegraph color #E0457B appears only in their attack wind-ups.
- Ophan (Wheel): concentric rotating gold rings studded with blinking eyes, a halo of light at the hub; moves in any direction without turning. Show eyes open/closed states.
- Seraph (Burning One): six wings of flame, the feathers lined with the Greek ΑΓΙΟΣ ΑΓΙΟΣ ΑΓΙΟΣ ("holy, holy, holy"). 3 phases: two wings covering the face; two covering the feet; wings spread, flying. Each phase change shows a chant wisp.
- Cherub (Gatekeeper of the Turning Blade): four faces (human, lion, ox, eagle) with a flaming sword orbiting it, standing before a door sealed with a Solomonic pentacle (a real design from the Key of Solomon, every banned name on it replaced by the Hebrew word for "one", per Lore R19). Boss-tier.
- Malakh (messenger, lowest rank): tall, thin, paper-white and faceless, in long linen girded with a thin gold cord (its only colour), under a plain pale halo disc; one pale leaf folded in thirds, held in both hands at the chest, the warning in the Choir hand (Enochian, Dee's 1583 letterforms, right to left), whose strokes appear pale gold and then ink black. Heralds that roam dungeons also carry a thin messenger's staff.
Only "holy, holy, holy" from Isaiah 6:3, never the rest of the verse. Never write the Tetragrammaton or the title read in its place.
```

Concept pictures (script-drawn for understanding, not shippable sheets; `art/clean/concepts/choirs.py`). The heights are David's (#371, 2026-12-14), no longer the concept's: Malakh 39, Ophan 44, Seraph 51, Cherub 57 px, beside the 45 px Kindled; the wings and the Ophan's rings scale up with them. They are 5 px over the first concept's guesses (34, 39, 46, 52). The enemy range in the style sheet is widened to 24–57 px, and the Seraph, the Cherub (and the Mahaway) need an **80×72 canvas, soles on row 63** (a 64×64 canvas has 54 rows above the soles; the Cherub at 57 px does not fit, the Seraph's spread wings are 72 px across with their outline; the Cherub's wings alone, 56 px, would fit 64 columns). The Malakh and the Ophan keep 64×64. The ground shapes are unchanged, and so is every hitbox and radius: whether they grow with the sprites is open (GAME DESIGN's). No letters are drawn (the Choir hand waits on DS-01) and no door or seal (#220 is open).

![Concept picture (script-drawn, not a shippable sheet): the Malakh (39 px) beside the Kindled, large, and its 48 px wake ring (not pink).](media/choirs-malakh.png)

*Concept picture (script-drawn, not a shippable sheet): the Malakh (39 px) beside the Kindled, large, and its 48 px wake ring (not pink).*

![Concept picture (script-drawn, not a shippable sheet): an Ophan (44 px) beside the Kindled, its eye states, and a formation's beams.](media/choirs-ophan.png)

*Concept picture (script-drawn, not a shippable sheet): an Ophan (44 px) beside the Kindled, its eye states, and a formation's beams.*

![Concept picture (script-drawn, not a shippable sheet): the Seraph (51 px) in its three phases, and the chant ring, Ring of fire and Dive line.](media/choirs-seraph.png)

*Concept picture (script-drawn, not a shippable sheet): the Seraph (51 px) in its three phases, and the chant ring, Ring of fire and Dive line.*

![Concept picture (script-drawn, not a shippable sheet): the Cherub's (57 px) four faces, and the sword's sweep, the Lion's line, the Eagle's thrown sword and the Ox ring.](media/choirs-cherub.png)

*Concept picture (script-drawn, not a shippable sheet): the Cherub's (57 px) four faces, and the sword's sweep, the Lion's line, the Eagle's thrown sword and the Ox ring.*

### EN-04 Dream-Spawn

```
Pixel-art enemy sheet, top-down, Dream-Spawn palette (warm flesh tones plus night blue #1C2147), every figure casting two or three shadows.
Nightmares of sleeping giants: wrong-scale things.
- Hungerling: tiny giant with an oversized mouth and belly.
- Felled Gardener: a fallen-looking, leaf-robed figure with a long pruning hook, the blade a crescent as tall as the figure.
- Tablet-Wraith: a figure of running grey clay slip, translucent and dripping, carrying a wet tablet whose names run off as streaks (not letters) in five steps of 20% (the sheet draws them: EN-04b).
- Mahaway (mini-boss): a winged giant with night-blue feathered wings, one door-high tablet on his back on a bearer's strap across the chest, between Sleeper shards.
Also a "re-dream" variant of each: same silhouette, mutated. The engine makes it from the base sheet (a tint and a scale, Wrong-scaled ×1.4; EN-04b), so no variant is redrawn.
```

Concept pictures (script-drawn for understanding, not shippable sheets; `art/clean/concepts/dream_spawn.py`). Every figure casts two dream-night shadows that fall different ways; the engine draws them, a sheet bakes none. The Hungerling's 26×24 and the Gardener's 44 px are the targets already set; the spec gives the Tablet-Wraith, the Mahaway and the Dream-lord a weight and a radius only, so their heights were the concept's. David's answers (#423, 2026-12-14): the Mahaway is bigger, 50–55 px, drawn at **52 px** (ART's pick: inside his range, a hair above the Seraph's 51 so the mini-boss reads as the larger of the two on one screen, and low enough that the winged figure with his tablets stays one readable mass; wings 71 px across, so the 80×72 canvas of the style sheet); the Dream-lord's 87 px stands; the Mahaway's wings stay night blue and feathered; the Tablet-Wraith stays **30 px** (David, #423, 2026-12-14: "let's do 30"); hitboxes and radii **grow a bit** with the bigger sprites (David, #423), the amounts are GAME DESIGN's (#434), nothing is changed here. No letters are drawn (streaks and scratches on the tablets), and the re-dream variants are not drawn (the four mutations are engine tints and a scale, EN-04b). The Dream-lord is the template, shown as the Unnamed Child, whose fight the template is (Lore 6.6.4); the Last Gardener and the Washed Scribe wait for the Pillar dungeon pass.

![Concept picture (script-drawn, not a shippable sheet): the Hungerling beside the Kindled, waiting and with its jaw drawn pink for the Bite, and the 14 px eat ring round dropped glass (not pink); Bite has no ground shape (approved by David, #423); a meal is +25% and the three compound to about +95%, not +75%.](media/dream-spawn-hungerling.png)

*Concept picture (script-drawn, not a shippable sheet): the Hungerling beside the Kindled, waiting and with its jaw drawn pink for the Bite, and the 14 px eat ring round dropped glass (not pink); Bite has no ground shape (approved by David, #423); a meal is +25% and the three compound to about +95%, not +75%.*

![Concept picture (script-drawn, not a shippable sheet): the Felled Gardener beside the Kindled, large, and the Prune half disc (180 degrees, 36 px, pink) with a bed growing, in its last second and in bloom (20 px).](media/dream-spawn-felled-gardener.png)

*Concept picture (script-drawn, not a shippable sheet): the Felled Gardener beside the Kindled, large, and the Prune half disc (180 degrees, 36 px, pink) with a bed growing, in its last second and in bloom (20 px).*

![Concept picture (script-drawn, not a shippable sheet): the Tablet-Wraith beside the Kindled, its five steps of washing away, and the Cast's fan of three tablets (24 degrees, 150 px) with the 110 px and 70 px distances; its height, 30 px, is decided (David, #423, 2026-12-14).](media/dream-spawn-tablet-wraith.png)

*Concept picture (script-drawn, not a shippable sheet): the Tablet-Wraith beside the Kindled, its five steps of washing away, and the Cast's fan of three tablets (24 degrees, 150 px) with the 110 px and 70 px distances; its height, 30 px, is decided (David, #423, 2026-12-14).*

![Concept picture (script-drawn, not a shippable sheet): the Mahaway beside the Kindled, with and without his tablet layer, and the Dive line (120 px), the five Tablet rain circles (14 px) and the three tablet stacks; the height (52 px, inside David's 50-55) and the night-blue feathered wings are David's (#423); the Dive line is as wide as his body and the stacks are spread through the room, as approved.](media/dream-spawn-mahaway.png)

*Concept picture (script-drawn, not a shippable sheet): the Mahaway beside the Kindled, with and without his tablet layer, and the Dive line (120 px), the five Tablet rain circles (14 px) and the three tablet stacks; the height (52 px, inside David's 50-55) and the night-blue feathered wings are David's (#423); the Dive line is as wide as his body and the stacks are spread through the room, as approved.*

![Concept picture (script-drawn, not a shippable sheet): the Dream-lord template, shown as the Unnamed Child (Lore 6.6.4), beside the Kindled, at rest and yawning, and the Yawn cone (90 degrees, 100 px), the three Reach circles (36 px) and its three Hungerlings; the 87 px height is David's (#423), and the Reach circles stay in a row (approved).](media/dream-spawn-dream-lord.png)

*Concept picture (script-drawn, not a shippable sheet): the Dream-lord template, shown as the Unnamed Child (Lore 6.6.4), beside the Kindled, at rest and yawning, and the Yawn cone (90 degrees, 100 px), the three Reach circles (36 px) and its three Hungerlings; the 87 px height is David's (#423), and the Reach circles stay in a row (approved).*

## World bosses: the Three Withheld

### BS-01 The Coil Beneath

```
Pixel-art boss concept, Islands of the One design system.
A serpent so long that the outer ring of the Hollow IS its back. Show it on the Hollow map as several separate coil-segments surfacing across a wide area, each a bit larger than a small island, scaled and luminous at the edges.
Then a close-up encounter view: players (16x24 px) fighting on one surfaced coil, which spans the whole screen.
A shared server-wide HP bar at the top, styled as its true name in glowing Old Letters (לויתן) going dark, under the event banner line "Canst thou draw out leviathan with an hook?" (Job 41:1, KJV).
```

### BS-02 The Unfelled

```
Pixel-art boss concept, Islands of the One design system, Sleeper palette.
A grazing colossus whose hide is a dead island-shard: hills, broken buildings and dead trees on its back, legs like pillars. It walks slowly between islands on the Hollow map.
Encounter view: players fighting on its back; destroyed "mountains" on its hide show as stripped bare areas. Its HP bar is its true name in Old Letters (בהמות) going dark.
```

### BS-03 The Eclipse

```
Pixel-art boss concept, Islands of the One design system.
A bird whose wingspan darkens the whole Hollow. Map view: a vast wing-shadow sweeping across the luminous sea; island Writs flicker faster under it.
Encounter view: a rocky arena under the bird, only parts of the wing and one huge eye visible, light dimmed to dusk violet. Its HP bar is its true name in Old Letters (זיז) going dark.
```

## UI screens

UI mockups are where Claude Design is strongest; do these first. All at 1920 × 1080 (480 × 270 × 4) unless stated.

### UI-01 Hollow map

```
Game UI mockup, Islands of the One design system, 1920x1080.
The shared overworld map: the luminous Hollow background with island-shards in rings (bright safe center, darker outer rings). One Pillared City per visible region, labeled with its sefirah name (proposed: Malkhut, the Kingdom, nearest the start).
The player's ship with a dotted course line and ETA; other players' ships with name labels. A storm event icon and a raider fleet icon (the screech owl).
A cartography overlay toggle shows the Tree of Routes: ten city circles and twenty-two routes; each route lit by a finished Work shows its Old Letter.
Corner panels (clay-tablet style): minimap, party list, chat, and the player's Writ as glowing Old Letters.
Mobile variant at 390x844: same map, panels collapse into a bottom sheet.
```

### UI-02 Holding view

```
Game UI mockup, Islands of the One design system, 1920x1080.
The player's holding: a small top-down shard with building plots (lumber camp, quarry, fields, pier, kitchen, forge, lab, workshop) around the Writ post.
Right panel: the active idle skill with progress, offline earnings summary ("While you were away: 12h"), and the Writ in glowing Old Letters (the seal word אמת, then the Name) with charge and line count ("Your Writ tethers 12 plots").
Outer plots shown faded into haze when charge is low, never removed.
Mobile variant at 390x844.
```

### UI-03 Combat HUD

```
Game UI mockup, Islands of the One design system, 1920x1080.
In-encounter HUD over a top-down cave room with Husk enemies: health bar, dodge cooldown, the equipped weapon's light combo and charged heavy (with a charge meter), 3 ability slots (M1: slot 1 is Lunge, slots 2-3 shown locked), 3 consumable slots (food, potion, bomb), party portraits (up to 4), room counter ("Room 2/3"), and a Sparkglass loot counter.
Input hints follow the active device. Keyboard and mouse: WASD move, mouse aims, LMB light, RMB heavy, Q/E/R abilities 1-3, F dodge. DualSense: PlayStation button glyphs on the same slots. Touch (mobile, landscape): a virtual move stick bottom-left, attack, heavy, ability and dodge buttons bottom-right.
Also show the aim reticle, a thin poise bar over a damaged Nutshell, and one Peeling mid-telegraph in the telegraph color.
Minimal and readable; enemies and player must stay the focus.
```

### UI-04 Pillared City (social hub)

```
Game UI mockup, Islands of the One design system, 1920x1080, Watcher-Pillar palette.
A walkable city square in the rain with several players (name labels). The plaza floor is a Tree of Life mosaic with this city's circle lit; bells cast with VIGILATE hang over the square.
A notice board panel is open, showing finished Works, current World Boss HP, and a server feed of records and big finds.
Chat panel bottom-left, party invite popup, a Concord quest-giver in Mesopotamian robes with a cylinder seal and a speech bubble.
```

### UI-05 Character creation: Remembrance

```
Game UI mockup, Islands of the One design system, 1920x1080.
A Kindled wakes on a raft at the edge of the Hollow. Center: the character sprite. Four large choice cards: Clay (a riverbank), Ash (a burning tower), Tide (drowning light), Wing (falling), each with a small evocative pixel vignette.
Text: "You remember one thing from before." Name field. Then appearance: a clay-tone picker with four swatches (grey-ochre, pale, red, river-dark), hair and build; the tone tooltip reads "Clay: What you were shaped from. It changes nothing but the color." A blank clay tablet waiting to be inscribed, only the seal word אמת already pressed into it.
```

### UI-06 Visiting a holding

```
Game UI mockup, Islands of the One design system, 1920x1080.
Visiting another player's holding: their decorated shard, their market stall panel with items and prices, a "Help once a day" button (water a field), a gift button, and the guestbook panel open.
One guestbook entry signed "the Youth" stands out: a scribe's hand mixing Old Letters and Latin, slightly glowing. (The Youth is Metatron, the Scribe; never use 3 Enoch's title for him that contains the divine name.)
```

### UI-07 Item tooltip with lore

```
Game UI mockup, Islands of the One design system.
Three item tooltips side by side: a Sparkglass shard ("It knows your name."); a forged blade with Azazel's maker's mark (a sigil built from the Old Letters of his name) in the header and the lore line "Taught to the first smiths by one who should not have."; and a Washed Tablet fragment with Aramaic letters partly washed away, all but three names gone.
Stats on top, rarity color frame, tier as pips and as a Hebrew numeral (א to ה), lore text below a divider in muted ink.
No run of letters may spell the Tetragrammaton or the title read in its place.
```

### UI-08 Codex and journal

```
Game UI mockup, Islands of the One design system, 1920x1080, plus a 390x844 mobile variant.
The codex (Lore §16.6): a shelf of small fired-clay tablets, one per subject, in the dark clay-tablet panel style. Tablets the player has pressed sit lit on the shelf; unknown subjects are blank tablets, never hidden. Tabs along the shelf: World, Factions, Places, Creatures, Letters. A second tab is the journal, the personal side: the player's Remembrance, people met (portrait chips), and traces found.
Open entry layout: one tablet shown large. First the Narrator's opening line in her warm voice (italic, Sparkglass glow ink), then the faction text below a divider, each faction's claim labelled with its mark (Concord cylinder-seal roll, Scriptorium tree, Unwritten screech owl) so contradictions sit side by side. Entries grow line by line as layers reveal more: older lines stay visible in muted ink, the newest line glows for a moment, and the tablet itself grows a little taller.
Unlock notice for the HUD: a small tablet slides in at the top edge reading "Codex unlocked: <subject>", the clay pressing in with a soft glint, gone after 3 seconds.
Hebrew only as the Old Letters in entry titles where Lore gives one; no run of letters may spell the Tetragrammaton or the title read in its place.
```

## Concept art v1

The first concept batch, made 2026-10-10 from the Lore tab (§7, §11–16) and the Game design tab (weapons, holding, ship). Everything is labeled concept v1 while the lore is polished; nothing here is copied to the Lore tab yet. Live canvases, with the Islands of the One design system installed: [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF), [Concept v1 · Items](https://claude.ai/artifact/CnP3FccNkkKZ9iqttMNYAk) and [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf). Every Old Letters run in the batch passed the name filter (namecheck and IslandsUI.safeLetters); the Choir hand (beat 7, the Malakh warning, Kallistos's cipher page) uses the glyph set traced from Dee's table on 2026-10-11 (DS-01).

### Characters

![Clay Kindled concept sheet: grey-ochre skin with light-freckles, ochre potter's wrap and a pale clay-stiffened apron, sleeves rolled, shown front, side and back, with the 16×24 sprite facing south, east and north.](media/art-03-clay-kindled-concept-sheet-grey-ochre-skin-with.png)

**CV1-C01 The Kindled · Clay.** Potter's wrap and clay-stiffened apron; the first Veil strip comes from the apron's edge.

![Ash Kindled concept sheet: a soot-black hooded cloak with an ember-singed hem over a grey tunic, front, side and back, beside the hooded 16×24 sprite.](media/art-04-ash-kindled-concept-sheet-a-soot-black-hooded-cl.png)

**CV1-C02 The Kindled · Ash.** The hood makes Ash the strongest silhouette of the four; the singed hem becomes the first sail.

![Tide Kindled concept sheet: a salt-crusted pale sailcloth tunic with a rope belt and a small blue drop charm, front, side and back, beside the sprite.](media/art-05-tide-kindled-concept-sheet-a-salt-crusted-pale-s.png)

**CV1-C03 The Kindled · Tide.** Salt-stiff sailcloth and rope belt; Tally wears the same Remembrance when the player is Ash.

![Wing Kindled concept sheet: a down-lined pale mantle with a feathered hem over a torn leather harness with a dangling strap, front, side and back, beside the sprite.](media/art-06-wing-kindled-concept-sheet-a-down-lined-pale-man.png)

**CV1-C04 The Kindled · Wing.** Down-lined mantle over a torn harness; the mantle's lining is the first Veil strip.

![Four Tide Kindled in the adopted clay tones (grey-ochre, pale, red and river-dark), then six hair-and-build silhouettes shown as flat shapes beside their coloured versions at concept and sprite scale.](media/art-07-four-tide-kindled-in-the-adopted-clay-tones-grey.png)

**CV1-C05 The Kindled · variants.** Clay tones adopted 2026-10-11 (Lore §7: grey-ochre most common, then pale, red, river-dark; chosen at creation); still a proposal: silhouettes (short, long, wrap, curls, shorn, hood × slim, mid, broad) that still read at 16×24.

![Twelve portrait cards: the Narrator seen from behind, Sukkal Iltani, Ensi Šu-Kalamma, Šangû Nabi-Kalam, Puzur-Amurri, Archivist Tabita, Lector Kallistos, Tally in red clay, Ret, Old Kesh in river-dark clay with a few far-apart lights, the Waymark Herald under a plain halo disc with a thin gold cord, and the Youth, each with a 48×48 portrait, a 16×24 sprite and a caption.](media/art-08-twelve-portrait-cards-the-narrator-seen-from-beh.png)

**CV1-C06 The core cast.** Lore §11.2. Scattered in every skin shade; Kindled in the adopted clay tones with light-freckles: Tally red clay, Old Kesh river-dark with few, far-apart lights, the Youth grey-ochre with dense ones. The Waymark Herald now wears a plain halo disc and a thin gold cord. The Narrator gets no sprite because she is never shown. The cards of Ensi Šu-Kalamma and Šangû Nabi-Kalam are v1 concepts and do not bind: Lore §18.1 gives them no look until they are scripted, so a picture shows either only as a Concord figure in role dress, small or from behind.

![Five figures side by side: a Concord official in fringed iron-and-bronze robes with a cylinder seal, a Mender in the same robes with a gold suture thread, a hooded Scriptorium archivist with a dripping tablet, a ragged Unwritten raider with missing pixels, and a golden Ophan with eyes on its rims.](media/art-09-five-figures-side-by-side-a-concord-official-in.png)

**CV1-C07 Faction lineup.** Concord and Menders stay Mesopotamian: no Jewish imagery, no seals or hexagrams.

![The Choirs board: a tall paper-white faceless Malakh under a plain halo disc, long linen girded with a thin gold cord, arms folded like closed wings over a folded warning, beside a roaming Malakh with a thin staff and both 16×24 sprites; the opened warning reads guard the way in the Choir hand, its right end inked black and the rest pale gold; the golden Ophan with its sprite; rough idea thumbnails of a six-winged flame Seraph and a four-faced Cherub with an orbiting flame blade.](media/art-10-the-choirs-board-a-tall-paper-white-faceless-mal.png)

**CV1-C08 The Choirs · Malakh and Ophan.** Lore §6.3. The lowest rank beside the first of the top triad, so the family look is set before the rest: paper-white bodies, gold only as fittings, eyes on rims, flame from the Seraphim up. The Seraph and Cherub are rough ideas, not concepts yet. The warning reads guard the way in the Choir hand (DS-01).

### Items

![Hookblade, Sling and Keelmaul as concept drawings with 16×16 icons, each with three ability icons in ability slots and their seal words in the Old Letters.](media/art-11-hookblade-sling-and-keelmaul-as-concept-drawings.png)

**CV1-I01 Weapons and abilities.** Hookblade: Lunge, Turning Blade (lahat), Haul (vav). Sling: Five Stones (he), Skip Shot, Clay Seal (met). Keelmaul: Ram, Jericho (teruah), Ballast (kaved).

![The Writ tablet in grey-ochre fired clay: just set, charged, dimming and dark (emet reading met), then one to four Writ lines, the blank tablet, the back with the Concord seal band, the post on the island, and the WritBar component.](media/art-12-the-writ-tablet-in-grey-ochre-fired-clay-just-se.png)

**CV1-I02 The Writ.** The tablet is the same clay as the Kindled. Example lines givah, nahal, even, sadeh.

![Six Sparkglass icons from wild sliver to sealed talent, then the blank Writ, the word tile adamah, the rubbing of tav, a tablet scrap, a Veil segment with the boat Name kokhav and tav stitched in, the plot seal ring, and Lector Kallistos's cipher page: the Choir-hand letters listed in Latin order with names and numbers, six names in red ink, a gold corrected fragment at the foot.](media/art-13-six-sparkglass-icons-from-wild-sliver-to-sealed.png)

**CV1-I03 Sparkglass and lore objects.** Lore §16.1–16.2, with the card flavour lines.

![Ration, tonic and clay bomb, the Live Coal and Binding Signet rites, the first-hour materials, and the Binding Signet face: a gold disc with a four-by-four letter square inside a ring of Hebrew versicle, beside the ring itself.](media/art-14-ration-tonic-and-clay-bomb-the-live-coal-and-bin.png)

**CV1-I04 Consumables and materials.** Food, potion and bomb reuse the design-system icons; rites and materials are new. The Binding Signet face follows R19: the First Pentacle of Saturn from the Key of Solomon (Mathers 1889, fig. 11), its two banned Names replaced by ehad, Psalm 72:9 around the rim. Waiting for LORE's check.

![Three tooltips side by side: Hookblade, Wild glass sliver and Tablet scrap, each with stats, tier pips and numeral, and lore text below a divider.](media/art-15-three-tooltips-side-by-side-hookblade-wild-glass.png)

**CV1-I05 Item tooltips with lore.** Tooltip component with the Lore tab's card text.

### Tutorial scenes

![The Ash Kindled lying on a raft of pale shell plates in a churning sea of light, darkest beneath the raft; a small dark island far off; a Trace tooltip, four action buttons and the Narrator's line.](media/art-16-the-ash-kindled-lying-on-a-raft-of-pale-shell-pl.png)

**CV1-T01 Beat 1 · Waking on the raft.** Learns: the Hollow makes things forget; you have no past; traces are messages left for whoever comes next.

![A low black island with twisted trees and a smooth rise at its center; the player cuts wood; Old Kesh, river-dark clay, fishes from a needle of rock; Woodcutting 1 counter, a hint and Kesh's dialogue.](media/art-17-a-low-black-island-with-twisted-trees-and-a-smoo.png)

**CV1-T02 Beat 2 · Claiming a Shard.** Learns: one action at a time; wood grows back, stone only goes deeper; what a Writ is.

![The Writ post glowing at the island's center, a warm crack running toward a glow on the horizon; a close-up of the tablet with emet burning in, the emet tooltip and Kesh's line.](media/art-18-the-writ-post-glowing-at-the-island-s-center-a-w.png)

**CV1-T03 Beat 3 · Setting the Writ.** Learns: the Writ names the island; emet opens every Writ; Sparkglass is fuel and money.

![Square plots sharpened out of the haze; one now dark tilled ground in an earth-ochre ring with pale shoots; the plot-sentence panel with adamah in the Ground slot and the plot seal.](media/art-19-square-plots-sharpened-out-of-the-haze-one-now-d.png)

**CV1-T04 Beat 3b · The holding's first plot.** Learns: plots and plot sentences; Farming keeps working while you are away.

![The sailing map: the home island behind with a gold pinprick, the patch-skiff on a dotted course to a glow on the horizon; a wreck, a haze-bank, wild rocks and another sail; the Veil panel and a drift-sail tooltip.](media/art-20-the-sailing-map-the-home-island-behind-with-a-go.png)

**CV1-T05 Beat 4 · Setting sail.** Learns: sailing and autopilot; the Veil sets how deep you go.

![A rib-walled cave room with Peelings, one winding up in the telegraph colour; the full combat HUD with health, Hookblade, Lunge and two locked slots, consumables, Room 1/3, and a first-time prompt.](media/art-21-a-rib-walled-cave-room-with-peelings-one-winding.png)

**CV1-T06 Beat 5 · The first fight.** Learns: Husks hide their core, so break the shell first; telegraphs are fair warning.

![Two patch-skiffs nosed up below a cave mouth; Tally, red clay, sits on her rail; her dialogue offers Race you or Together, then.](media/art-22-two-patch-skiffs-nosed-up-below-a-cave-mouth-tal.png)

**CV1-T07 Beat 6 · Tally.** Learns: others wake too; their Remembrances differ; the choice sets tone only.

![A tall stone at Malkhut's harbour mouth with tav cut in its face and three lines of small Choir-hand print below it, the city's lamp-lit terraces and the brass Wheel with carved eyes behind; the paper-white Waymark Herald on top under a plain halo disc with a thin gold cord; two boats below; the Choir-hand subtitle guard the way mid-reveal, inked black at the right and still pale gold at the left; the rubbing toast.](media/art-23-a-tall-stone-at-malkhut-s-harbour-mouth-with-tav.png)

**CV1-T08 Beat 7 · The waymark.** Learns: letters lengthen the Veil; the Choirs exist and speak true in a script nobody reads. The stele stands at Malkhut's harbour mouth, with the city and the Wheel behind it. Subtitles reveal in two steps, pale gold then black ink, in the real Choir hand; the stone's small print below the letter reads guard the way.

![Malkhut in stepped terraces of dark brick lined with lamps; at the foot of the E-kalamma, a seven-stage ziggurat glazed black through red, blue and ochre to gilt, the Concord hearth with fire in its mouth and the Fountain of Bowls painted over the door; the brass Wheel rising out of the open summit, rims crowded with carved eyes, a speck of paper-white on the upper rim (the ornament, not the Herald); the breakwater with the Tide Bell's tower; Fleet ships with bronze rams and stepped sterns, the seal-ship carrying a cylinder seal as tall as its mast; dockworkers; the harbour board of clay name tiles under tide-marks; shell-flakes wheeling like gulls; location banner, tooltip, four actions and the Narrator's welcome.](media/art-24-malkhut-in-stepped-terraces-of-dark-brick-lined.png)

**CV1-T09 Beat 8 · Arriving at Malkhut.** Learns: the city hub, harbour board and Concord hearth; the Concord counts everyone. Per Lore §14.8: the hearth hall at the ziggurat's foot, the Fountain of Bowls over its door, the seal-ship's cylinder, rams and stepped sterns, Scattered dockworkers, the tile wall under tide-marks, and shell-flakes like gulls.

## Concept art v2

Hour two, plus the three held scenes revised under Game design's interaction model (Spaces and interaction): walkable top-down spaces, interactables with the one interact prompt, no action buttons or step lists. The batch is the [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) canvas (8 boards, every UI element a DS component: Prompt, Toast, Panel, Inscription with the new `resolved` letters). Every letter run passed the safe-letters filter (rule 7); example Names are כוכב and גבעה; Choir-hand lines are our own words ("the stair is kept. guard the way."). Reserved signal colours untouched.

### The held scenes, revised

![CV2-T01: the raft as a walkable space, Look and Use prompts, no action buttons](media/art-25-cv2-t01-the-raft-as-a-walkable-space-look-and-us.png)

**CV2-T01 Waking on the raft, walkable.** Revises CV1-T01. Same world image; the tally scratches (Look) and the drift-sail (Use) are interactables, the island is reached by turning the sail. Nothing on screen says what to press except the prompt.

![CV2-T09: the Harbour Ring top-down, the Lamp Stair through the brick face, quays into glass-clear water, the harbour board prompt and tooltip, the First set foot toast](media/art-26-cv2-t09-the-harbour-ring-top-down-the-lamp-stair.png)

**CV2-T09 Arriving at Malkhut: the Harbour Ring.** Revises CV1-T09. A Pillared City space: the first terrace's brick face with lamps, the Lamp Stair straight up, stone quays into the harbour, the Fleet ship at the Seal Quay west and skiffs at the Common Quay east, the harbour board on the wall (Look), Board at the quay edge, other players and clerks on the stones. The CV1-T09 panorama stays as the establishing shot before the space loads.

![CV2-ENV-07: overhead plan of Malkhut, five concentric terraces from the harbour to Hearth Square, the ziggurat above, the Lamp Stair through, 18 numbered service markers](media/art-27-cv2-env-07-overhead-plan-of-malkhut-five-concent.png)

**CV2-ENV-07 Malkhut, the walkable hub.** Lore §17.1 and Game design City services. Five terraces as concentric rings climbing from the Harbour Ring (Seal Quay, Common Quay, harbour board, Raft Pen, Eel Market; the breakwater with the Tide Bell tower and the Beacon footing) through the Weighing (Weigh-House, Puzur), the Thread Lofts and Wet House (Tabita; the cistern), the Houses, to Hearth Square (hearth hall with the painting, tithe-bowl and mosaic, Board of Works) and the É-kalamma with the Wheel on its summit. The Lamp Stair is the one stair the first hour needs; walls are low brick lips, never doors; each ring is the width of a street market so a copy holds \~100. The legend with the verbs is on the board.

### Places, hour two

![Your holding after a day away: the plots sharpened, the post lit, Kesh on his rock](media/art-28-your-holding-after-a-day-away-the-plots-sharpene.png)

**CV2-P01 The holding after a day away.** Lore §14.15. Own-holding space; what Farming did while you were gone; the While you were away card opens on landing.

![The chart as a parchment inset over the sea: Malkhut ringed and named, charted points joined by a dotted line](media/art-29-the-chart-as-a-parchment-inset-over-the-sea-malk.png)

**CV2-P02 The chart.** Lore §14.16. A Use interactable; unmarked Shards stay blank until you set foot; the Charted toast fires on the wake.

![The second cave, first room: dark walls, the Wheel's rim-marks overhead, scratches on the floor](media/art-30-the-second-cave-first-room-dark-walls-the-wheel.png)

![The second cave, second room: carved eyes along the wall, bones and Veil scraps](media/art-31-the-second-cave-second-room-carved-eyes-along-th.png)

![The second cave, third room: the painted Hand on a raised pale floor, the Glowing Shell unbroken at its centre](media/art-32-the-second-cave-third-room-the-painted-hand-on-a.png)

**CV2-P03 The second cave, three rooms.** Lore §14.17. Hollow map; encounters open on contact, nothing here is a prompt until the shell (Use). The Danger: anchor toast fires at the second threshold.

![A small Hollow Storm: fast bright bands, torn afterimages, the skiff heeling, amber pull-rings](media/art-33-a-small-hollow-storm-fast-bright-bands-torn-afte.png)

**CV2-P04 A small Hollow Storm.** Lore §14.17. Encounter space on the water; sail between the pulls.

![The Weighing: the long bench, the scale-beam, Puzur's stalls, the Weigh-House door](media/art-34-the-weighing-the-long-bench-the-scale-beam-puzur.png)

**CV2-P05 The Weighing.** Lore §14.18. Second terrace on the Stair; Talk is the verb, the balance is Look.

![The Wet House: racks of soaking Veil-strips, drying lines, the shell-pool, the certifying table](media/art-35-the-wet-house-racks-of-soaking-veil-strips-dryin.png)

**CV2-P06 The Wet House.** Lore §14.19. Tabita's hall; Sign certifies a Writ or rim-band; scraps become tiles; Glowing Shells go for six gin.

![The breakwater at five to the full: the mole to the Tide Bell tower, the Beacon footing with the Works clerk, the bell toast](media/art-36-the-breakwater-at-five-to-the-full-the-mole-to-t.png)

**CV2-P07 The breakwater at five to the full.** Lore §14.20. "The Tide Bell. Five minutes to the full."

![The lighting in Hearth Square: the hearth hall's open mouth, the crowd of Kindled, the hearth-speaker on the step, the crier](media/art-37-the-lighting-in-hearth-square-the-hearth-hall-s.png)

**CV2-P08 The lighting, with players.** Lore §14.21. Hearth Square full; the amber rings are where other players stand.

![The ebb: water drawn back off the quay stones, hulls on glass, the far Shard lifted clear](media/art-38-the-ebb-water-drawn-back-off-the-quay-stones-hul.png)

**CV2-P09 The ebb.** Lore §14.22. The raft can go now; Board at the quay edge.

![Inside the haze-bank: a circle of sight round the Kindled, a flagged post, a half-seen figure, a lost sack](media/art-39-inside-the-haze-bank-a-circle-of-sight-round-the.png)

![Surfacing: the skiff breaks into open light with Kesh in the bow, the haze-bank a grey disc behind](media/art-40-surfacing-the-skiff-breaks-into-open-light-with.png)

**CV2-P10 The haze-bank and surfacing.** Lore §14.23. Haze-bank space, 1–4 players in fog; the Trace toast when a scratch is left; the chart marks the point the moment it is seen.

### Characters, items, UI

![Puzur-Amurri's portrait and sprite; the Weigh-House clerk, the Beacon's clerk, the mason foreman, the hearth-speaker, the crier, Kesh in the bow](media/art-41-puzur-amurri-s-portrait-and-sprite-the-weigh-hou.png)

**CV2-C01 Hour-two cast.** Lore §15.8, §17.1. Puzur-Amurri gets a portrait (he speaks); the clerks, mason, hearth-speaker and crier are sprites only; Kesh in the bow for the sailing scenes. The Concord look stays Mesopotamian.

*Superseded in part: the "shell slot" drawn in the picture below is retired; the Shell takes a pack slot (see "The Glowing Shell as built" under it).*

![Glowing Shell, Unpicked Veil-strip, Lost sack, the bell with no clapper, Ration, Catch; tiles rachav sheket chalom; the Shamur with one to three stitch-rows; the two-word plot seal and the carried shell; the shell slot, the Catch ability slot with its seal word, tooltips](media/art-42-glowing-shell-unpicked-veil-strip-lost-sack-the.png)

**CV2-I01 Hour-two items.** Lore §16.1, §4.5. The Ration reuses the CV1 consumable icon. The Catch icon carries no letters; חכה is the label beside the slot. The Shamur's example Name is כוכב. The rim-band Writ is shown as the full WritBar; a rim state on the Writ tablet is a pending DS addition.

**The Glowing Shell as built (2026-12-14, #359).** The concept sheet's "shell slot" outside the pack is retired: the Shell is an item of kind lore that takes one pack slot of its own (GAME DESIGN's ruling on #357; Game design, Carrying a Glowing Shell out whole), so no slot asset is drawn. What exists instead, hand-drawn in code after the Husk concept (a barrel of pearl lit through its whole body): the 16 px item icon `glowing-shell` (`art/clean/item-icons/icons.py`; it joins the item-icons sheet with the item), the pickup standing in a room `prop-glowing-shell` (22 × 24 px, six frames of a slow turn) and the bare cell it leaves, `prop-glowing-shell-bare` (a shallow hollow and two flakes of pearl). How a pickup reads against the floor is `docs/design/readability.md` §2f. The "carried shell" (the Kindled holding it) is still only the concept.

![The Glowing Shell as built, on the cave floor (top) and on the shaded floor (bottom): the Kindled for scale, the pickup's six frames and the bare cell at 1× and at 2×, then frame 0 and the bare cell at 6× with the item icon on a lit and on a sunken slot](media/glowing-shell-pickup.png)

![Toasts: the seven kinds plus the five-minute bell warning; the While you were away card; Herald subtitles traced, partly resolved and fully inked with the dotted plain line under; the waymark small print; the interact prompts for the seven verbs (Look, Talk, Use, Work, Board, Sign, Take)](media/art-43-toasts-the-seven-kinds-plus-the-five-minute-bell.png)

**CV2-U01 Toasts, the away card, Herald subtitles, the prompt.** Game design UI toasts and Herald subtitles as DS components: `Toast` (kinds chart, foot, scratch, tablet, ember, anchor, bell), `Panel` for the card, `Inscription` script choir with `resolved` indices (resolved letters ink, the rest stay pale gold; the plain line under carries a middle dot per unresolved letter), `Prompt` (key, verb, name) for Look, Talk, Use, Work, Board, Sign, Take (a pickup; added #274). Design system v13.

## Concept art v3 · combat pass

GAME DESIGN's combat pass after playtest 1 (2026-10-12): the Hookblade heavy as the Hook-thrust, Haul as ability 1, the Triggers gamepad preset. Boards on the [Concept v3 · Combat pass](https://claude.ai/artifact/96UdDR51EVtmHL6BFMyY5f) canvas. The engine-facing pieces follow working rule 8: 1× PNG + JSON, published in the design system (v14, `assets/Icons/`) and handed to MAIN through the project files.

![CV3-01: the Hook-thrust in six frames, the arc-versus-line silhouettes, the spark frames](media/art-44-cv3-01-the-hook-thrust-in-six-frames-the-arc-ver.png)

**CV3-01 The Hook-thrust.** Idle · drawn back (blade level at the hip, pulled behind the body, the hook forward of the hand, a single amber pixel on the tip) · the spark grows · full charge (spark in the core colour, the body rimmed pale for its armor frames) · the thrust along the 40×12 line · the hold, the Peeling pinned on the hook for 150 ms. The wind-up is the tell: nothing else puts the blade behind the body. Light is an arc; heavy is a line.

![CV3-02: Haul by weight class, throw, hit and pull on a Peeling, a Nutshell and a Mourning Husk](media/art-45-cv3-02-haul-by-weight-class-throw-hit-and-pull-o.png)

**CV3-02 Haul.** The Hookblade's line is a thin cord (Lore §18.13), not a chain. A throw draws it as long as the Haul's reach (`haul.rangePx`); only the resting coil at the pommel is free. The v3 picture draws it as a chain of 3 px links per 16 px of flight with every link turning edge-on when it bites; the hook is 4 px in flight. Light slides the whole way, medium half, on the heavy the player slides to it with the pale arrival rim (the Mourning Husk stands in for the heavy class until the weight table names one).

![CV3-03: the controls screen, Triggers preset, with the new glyphs](media/art-46-cv3-03-the-controls-screen-triggers-preset-with.png)

**CV3-03 Controls screen, Triggers.** The one place on screen that says what to press. Presets as tabs (Triggers default, Faces, Left-stick aim), every row rebindable; glyphs from the new sheet at ×4, tinted with the UI ink.

![The controller glyph sheet at 6×: keyboard caps, mouse, DualSense, Xbox](media/art-47-the-controller-glyph-sheet-at-6-keyboard-caps-mo.png)

**Engine sheet: `controller-glyphs-12px.png` + `.json`.** 51 cells of 12×12, white on transparent, in the design system's pixel style: `key_` W A S D, Space, Q, F, E, C, I, R, 1 2 3, Tab, J, Esc, Enter, F2, F3; `mouse`, `mouse_left`, `mouse_right`, `mouse_middle`; `ps_` R1 R2 L1 L2, Cross Circle Square Triangle, D-pad neutral and four directions, Options, Touchpad; `stick_left`, `stick_right`; `xb_` RB RT LB LT, A B X Y, Menu, View (the Xbox pad's inventory button: two overlapping rectangles where Menu is three bars; no DualSense Create cell, it is never drawn). Every cell is in the JSON (name, x, y, w, h). ×1 in the interact prompt, ×2 on the controls screen.

![The Hookblade effect sheet at 10×: chain link, taut link, hook, set hook, three spark frames](media/art-48-the-hookblade-effect-sheet-at-10-chain-link-taut.png)

**Engine sheet: `hookblade-fx.png` + `.json`.** `chain_link` and `chain_link_taut` (7×5, a length of cord each), `hook` and `hook_set` (12×6, drawn pointing right, rotated to the throw), `spark_0..2` (7×7, 9×9, 11×11). The JSON carries the cells, the `charge_spark` anim (12 fps, no loop, last frame held while armored) and the chain spacing (7 px, end to end). Drawn in its own colours, with no tint: cord and hook steel, taut cord spark-amber, spark spark-amber, husk-core on the last frame.

## Sprite sheets

The sheet contract is MAIN's and lives in the repo: [docs/design/sprites.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/design/sprites.md). Version 2 at option B comes with G1.5: Kindled cells of 96×80 (or 112×80, if the heavy thrust needs it), 64×64 for everything else, the origin at the feet.

How sprites are drawn and generated is ART's: [art/anchors/style-sheet.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/art/anchors/style-sheet.md). The engine sheets already in the repo are controller-glyphs-12px and hookblade-fx; hookblade-fx is redrawn at B with the Kindled sheet.

## G1.1 Local generation (shelved)

G1.1 tested local text-to-image and img2img on David's machine with 19 images. Only img2img from our own bases kept a figure usable after cleanup, at denoise 0.4. Text-to-image couldn't turn a figure, turned the Peeling into a gold egg, and made icons that cost as much to fix as to draw. Local generation was shelved on 2026-10-14 (decision log); its cleanup findings went into G1.2's list.

## G1.3 Cloud animation at 16×24 (superseded)

On 2026-10-14, G1.3 tried Retro Diffusion and PixelLab's free tiers on our hand-drawn Ash. Retro Diffusion rotated and walked the 16×24 figure usably; PixelLab only worked at 32×48. G1.3b supersedes its 16×24 recommendation: PixelLab at 32×48, option B. Still in force: the Kindled's freckles are spark-amber #F2B65A, never spark-glow, which is kept for the perfect dodge (decision log 2026-10-14).

## G1.3b PixelLab workflow pilot

Set up 2026-10-15 (decision log 2026-10-14 "Art route" and 2026-10-15; Engineering → Art pipeline → Phases, step 4). David has chosen PixelLab if this pilot passes: a subscription whose tier follows the dev tempo, leaning on the Pro tools, with 32×48 bodies at 960×540 (also for dialog close-ups). This **supersedes the 16×24 recommendation in the G1.3 verdict**, on one condition: PixelLab at 32×48 must be equal to or better than Retro Diffusion at 16×24.

Everything runs at 32×48 bodies on 64×64 canvases: Pro tools give 16 frames per call at ≤64 px, but only 4 above. ART writes each job as a Claude Code prompt with the shared header (Engineering → Art pipeline → "Art jobs in Claude Code"). David runs it, the session pushes `art/<job-name>` with a draft PR "Asset: \<job-name>", and ART reviews and says when to merge. Budget: one Apprentice month. ART tells David early if Pro use needs a higher tier.

| Step | What | Status |
| --- | --- | --- |
| Job 0 | Plumbing and costs: one create\_character call; the download host for the allowlist; generations per tool; whether the MCP draws on subscription generations | done, PR #23 (merge); result below |
| Anchors (ART) | A one-page style sheet (palette as hex, outline and shading rules, proportions), the 32×48 Kindled S, two exemplars (an enemy and a prop), two icon references | done, PR #24 (merge before Job 1) |
| Job 1 | The same set twice, (b) text only and (c) text + anchors + palette: 3 core-cast NPCs (Kesh, Tally, a Concord clerk), 2 Dream-Spawn (Hungerling, Felled Gardener), 5 props, a Wang tileset (Hollow water and shell-grit ground), 4 icons (made at 32, reduced to 16 and snapped) | done, PR #25 (merge); result below: (c) beats (b), but everything comes out too big |
| Job 2 | The player at 32×48: template walk in 5 facings; one attack (Pro text animation vs skeleton/v3); an outfit transfer of Ash's walk to another Remembrance; a dialog close-up portrait | done, PR #26 (merge); result below: the player route passes, and the cast's size is open |
| Job 3 | B at true size: Kesh and Tally at 44–46 px and the clerk at 48 px, on canvases of about height ÷ 0.75, padded onto 64 and compared with Job 1, Job 2 and the player (about 40 generations) | done, PR #27 (merge); result below: B holds its detail |
| Job 4 | The player at 45 px from ART's design, at the cast's detail level: turnaround, skeleton walk and v3 swing on it, plus Tally re-run at size (about 40 generations) | done, PR #29 (merge); result below |
| Verdict | A blind side-by-side at game zoom with our art; fix-up minutes, retakes and generations per asset; one game or not; (b) vs (c); PixelLab 32×48 vs Retro Diffusion 16×24 for the player | done: PixelLab adopted at 32×48, option B, with anchors and palette (verdict below); the 45 px exemplar is in PR #30; the cleanup list for G1.2 is updated |

The prompts for Jobs 0–4 are in the repo under [art/jobs/](https://github.com/KingDaveII/islands-of-the-one/tree/main/art/jobs) (PR #31), each linked to its PR. The raw outputs are in `art/raw/<job>/`.

**Decision rule.** (c) passes if each anchored NPC or enemy needs at most 10–15 minutes of fixing and the player's walk at most 1 fix per direction. (b) passes if it matches (c).

### Anchors

The anchors are in `art/anchors/`: PR #24, then updated at B in PRs #28 and #30. They are the style sheet, the player, Peeling and clay-jar exemplars, two icon references and the 28-colour palette strip. The current style sheet is under the verdict below.

### Job 0 result (PR #23, 2026-10-15)

The MCP works end to end from Claude Code.

- **Billing.** It draws on the subscription's generations, not on credits: `get_balance` went 2,000 → 1,999, and credits stayed at $0.00. The allowance resets on 2026-11-15.
- **Cost of a rotation.** `create_character` in mode v3 with our S as the reference cost **1 generation** at 64×64, although the description quotes 2–9. v3 is the only mode that takes a reference image; there is no seed.
- **Downloads.** The per-direction links are on `backblaze.pixellab.ai`, which was blocked; the character zip from `api.pixellab.ai` worked. David adds backblaze to the allowlist for the image tools.
- **The tools** (102 in all; inventory in `art/raw/g13b-job0/tools.md`):
  - `create_image_pro` takes up to 4 labelled reference images plus a hex `palette` and returns a set of candidates (16 at 64 px, 64 at 32 px) for 10–25 generations a call.
  - Pixen, Pixflux and template walks cost 1 generation each; `reduce_colors` and `correct_pixelart` cost 0.1.
  - Pro character modes, `transfer_outfit`, `edit_image` and `inpaint_image` cost 10–25.
  - Pro tilesets cost 15 at ≤32 px.
  - `animate_with_skeleton_v3` costs 2–4; `create_portrait_character` doesn't state a cost.
- **ART's review.** Our S is kept with 3 blade pixels missing. The eight directions are consistent, the back views carry the singed hem, and the faces keep their freckles. The faults match the G1.3 web pilot: W holds the blade in front (in the wrong hand), NW has no blade, and NW and W have a 1 px floor line. Raw reference material: **merge.**

**Found while preparing Job 1.** The design system's Sparkglass, tonic and bomb icons use #FFE7A3 (spark-glow), which readability.md reserves for the perfect dodge everywhere, menus included. They get fixed in a later art job; Job 1 uses the clean hookblade and lock icons as references.

### Job 1 result (PR #25)

**(c) anchored beats (b) text only on every asset, but no NPC, enemy or prop passes yet: every (c) asset is 25–100 % too big.** The style is right and the size is wrong. Pixel art can't be shrunk without redrawing it, so Job 2 re-runs (c) at the target size before the verdict. ART reviewed PR #25: merge it as raw review material.

![Blind board at 2×: scene X is (b), scene Y is (c); each row starts with our Kindled, Peeling and clay jar on the same ground line. Icons at 16 px, 3×: P is (c), Q is ours from the design system, R is (b).](media/art-49-blind-board-at-2-scene-x-is-b-scene-y-is-c-each.png)

The blind board at game zoom. Scene X is (b) and scene Y is (c); each row starts with our own Kindled, Peeling and jar. Icon slots: P = (c), Q = ours, R = (b).

| Asset | Target | (b): box, off-palette colours | (c): box, colours (off-palette) | (c) as delivered |
| --- | --- | --- | --- | --- |
| Kesh | 40 px tall | 45×59, 31 | 36×52, 11 (0) | redraw at size |
| Tally | 40 px tall | 37×59, 41 | 26×51, 9 (0) | redraw at size |
| Concord clerk | 43 px tall | 41×58, 38 | 40×60, 10 (0); player outline | redraw at size |
| Hungerling | 26×24 | 58×50, 55 | 40×59, 7 (0); player outline | redraw at size |
| Felled Gardener | 40 px tall | 38×52, 50 | 45×59, 8 (0); player outline | redraw at size |
| Props (5) | 12–32 px | 41–56 × 51–56, 23–48 | 38–58 × 36–45, 5–8 (0) | redraw at size |
| Icons (4) | 16 px | 16 px: mushy, 11–16 colours | 16 px: clean, 5–6 colours | about 5 min each |
| Wang tileset | 32 px tiles | garish, off-palette | good after `reduce_colors` | about 15 min |

Boxes are the opaque bounding box on the 64×64 canvas, in px. The NPC rotations then add 3–21 off-palette colours per direction set. Spent: 180.1 of 600 generations ((b) 22, (c) 158.1), one retake ((b) bomb icon). A Pro call costs 10 and returns 16–64 candidates; a v3 rotation from an image costs 1.

- **One game?** (b) no: a generic, heavily shaded "asset store" look with near-black outlines and details that weren't asked for. (c) yes: flat shading, our ramps and our outlines. Its 16 px icons sit beside ours as well as or better than ours.
- **(b) vs (c):** (c). (b) doesn't match (c), so it fails the decision rule and leaves the pilot.
- **Decision rule, as delivered:** the icons and tileset pass. NPCs, enemies and props fail, because fixing the size is a redraw (well over 15 min each), not a cleanup. Job 2's Part A tests whether a target-size canvas fixes this.
- **Kindled NPCs:** the freckles and the clay ramp barely read at 1×. Recheck this at the target size.

![Job 1 NPC contact sheet: (b) on the left and (c) on the right, 8 directions each, at 4×.](media/art-50-job-1-npc-contact-sheet-b-on-the-left-and-c-on-t.png)

![Job 1 tileset contact sheet: (b) standard, (c) pro raw and (c) after reduce\_colors to the 28.](media/art-51-job-1-tileset-contact-sheet-b-standard-c-pro-raw.png)

**Added to G1.2's cleanup list (PixelLab):**

- Generate at the target canvas and pad onto 64×64 with the soles on row 53. Never scale.
- Recolour the outline by role: hollow-deep #2A2540 on everyone but the player. The clerk, both enemies and the sailcloth came back in dream-night.
- Snap every v3 rotation to the 28 colours (OKLab nearest), then check the outline again.
- Kindled NPCs: three amber freckles and the clay ramp must read at 1×; add them by hand if they don't.
- Pass images to PixelLab by upload reference, never as inline base64, which got corrupted in Jobs 0 and 1.
- Contact sheets: the dark floor is hollow-below #5B5478. The old #2A2540 is the outline colour and hid the outlines; that was ART's mistake in the Job 1 prompt.

### Job 2 result (PR #26)

**For the player, PixelLab at 32×48 clearly beats Retro Diffusion at 16×24.** The skeleton walk, the v3 text attack, the outfit transfer and the 64 px portrait all work. What's still open is how big the cast should be, which David, MAIN and ART decide together (below). Job 2 spent 179 of 320 generations (Part A 103, Part B 76) with no retakes; the balance is 1,639.9. ART reviewed PR #26: merge it as raw review material.

**Part A, size control.** On a canvas the size of the target, the tool undershoots. The NPCs and the Gardener came out 28–34 px tall against 40–43, and the lamp 15 px against 18. The other props and the Hungerling are within about 15 %. Across both jobs, a figure fills about 58–77 % of a small canvas and 80–94 % of a 64 px one, so the next run uses a canvas of about the target height ÷ 0.75. Any height we pick is reachable.

![Size board at 3×: our player first in each row, then Kesh, Tally, the clerk, the Hungerling, the Gardener and the five props. Rows 1–2 are Job 1's (c) picks, rows 3–4 Job 2's, on the floor and the wall face.](media/art-52-size-board-at-3-our-player-first-in-each-row-the.png)

Job 1's picks (top) carry more detail but tower over the player; Job 2's (bottom) are the right size class but lose detail, and the NPCs are a step too small.

**Part B, the player.**

| Test | Engine | Generations | Read |
| --- | --- | --- | --- |
| Walk, 5 facings | skeleton-v3 | 15 (3 per facing) | Moves our pixels and keeps the blade in the hand. Needs a palette snap; SE needs one frame fixed. **Passes** (≤1 fix per facing). |
| Walk, 5 facings | template | 5 (1 per facing) | Redraws the figure: NE turns the cloak brown and E drops the blade for 2 frames. 2 of 5 facings fail the rule. |
| Light swing, E and S | v3 text | 2 | A clear wind-up, swing and recover. Drop the one smear frame (the engine draws the slash arc); our 3 frames come out of its 6. **Best.** |
| Light swing, E and S | pixminimax text | 2 | Near-white smears that read like the hit flash, and E turns the cloak orange. No. |
| Light swing, E and S | skeleton-v3, `cross-punch` | 2 | There is no weapon template: the blade drops out and the figure shrinks. No. |
| Ash → Tide | state + `transfer_outfit` | about 10 + 10 | A clean 8-facing Tide turnaround and a 6-frame walk that keeps the blade. The freckles are missing and none of the 28 colours is used (snap). **Works.** |
| Dialog portrait | `character_to_portrait` | about 15 each | 64 px reads as our Kindled, freckles and hood included. 128 px is a realistic human face. **64 only.** |

![Walks at 2×: template (5 facings), then skeleton-v3 (5 facings), 6 frames each.](media/art-53-walks-at-2-template-5-facings-then-skeleton-v3-5.png)

![Light swing at 2×, E and S: pixminimax, v3, then skeleton-v3 with cross-punch.](media/art-54-light-swing-at-2-e-and-s-pixminimax-v3-then-skel.png)

![The Tide state's 8 facings, the transferred Tide walk, and the portraits at 64 (shown at 6×) and 128 (3×).](media/art-55-the-tide-state-s-8-facings-the-transferred-tide.png)

Everything that comes out of rotation or animation is off-palette: 2–23 extra colours in a walk, 9–47 in an attack. That's the mechanical snap pass already on the G1.2 list. At these rates a full Kindled sheet costs roughly 150–300 generations per Remembrance.

**Added to G1.2's cleanup list:** generate at about the target height ÷ 0.75; keep props off canvases under 24 px (the candidates bleed into each other); drop smear frames from text attacks; generate portraits at 64 only; add the three freckles to Tide states by hand.

### Cast size: option B (decided 2026-10-15)

David chose B after MAIN's engine check:

- Kindled 45 px and Scattered 48 px, on 64×64 canvases.
- At the 2× world a Kindled stands about 1.4 tiles tall, as in M1.
- Radii, tuning and rooms don't change; A and B cost the engine the same.
- C would have needed 96 px canvases and about twice the art per frame.

Job 3 confirmed B at its real size.

### Job 3 result (PR #27)

**B holds its detail: Kesh at 45 px and the clerk at 48 px look as rich as Job 1's oversized picks, and they turn cleanly in all 8 directions. B is final.** Only Tally missed: all 16 of her candidates came out 50–51 px, so the canvas sets the height, not the seed. Job 4 re-runs her on 44×54. Job 3 spent 33 generations; the balance is 1,606.9. ART reviewed PR #27: merge it.

![The B check at 3×: each row is the player (40 px), then Job 1's pick, Job 2's pick and Job 3's pick for Kesh, Tally and the clerk, all with their soles on one line.](media/art-56-the-b-check-at-3-each-row-is-the-player-40-px-th.png)

Our player first, then Job 1, Job 2 and Job 3. Job 3 keeps Job 1's detail at a size that sits with the player.

![Job 3's rotations at 3×: Kesh, Tally and the clerk in 8 directions.](media/art-57-job-3-s-rotations-at-3-kesh-tally-and-the-clerk.png)

- **Size rule, refined:** Kindled fill 75–85 % of the canvas and Scattered 75 %. So the canvas is about the target height ÷ 0.8 for Kindled and ÷ 0.75 for others. Pick by measured height; candidates from one call differ by only 0–3 px.
- **Rotations:** they hold the design and the detail. Each adds 8–22 off-palette colours and lands 0–4 rows off row 53. Both are mechanical fixes (snap, re-ground), now in the style sheet.
- **Kesh** uses the player's outline colour (dream-night); the outline recolour by role covers it.
- **The clerk's skin** came out olive-grey, close to Kindled clay, where the brief said warm tan. A Scattered must not read as Kindled, so this is a recolour in cleanup.
- **The player is now the plainest figure on the board.** A hand-stretched 45 px version of our anchor keeps the design but not the cast's level of detail (below). So Job 4 makes the 45 px player through the same pipeline, with our anchor as the design reference and Job 3's Kesh as the detail reference. ART then cleans the pick and makes it the new exemplar.

![Our 40 px player, ART's hand-stretched 45 px version, then Kesh, Tally and the clerk from Job 3, at 4×.](media/art-58-our-40-px-player-art-s-hand-stretched-45-px-vers.png)

**Style sheet at B:** PR #28 updates `art/anchors/style-sheet.md`:

- Kindled 45 px (44–46), Scattered 48 px, enemies 24–44 px, props 12–32 px, still on 64×64 with the soles on row 53;
- a new section, "Generating at size", with the canvas rule, the pick by height, padding without scaling, the snap and re-ground of rotations, the outline by role, and no prop canvases under 24 px.

Merge it with #27. MAIN can start G1.2 (cleanup pipeline) and G1.5 (2× with a view that shrinks to fit the window) from it. The 45 px player exemplar follows after Job 4.

### Job 4 result (PR #29)

**The 45 px player works.** Job 4's pick keeps our design (hood, singed hem, grey tunic, three amber freckles, the Hookblade on the viewer's left) at the cast's level of detail. It came out at 48 px; ART removed three repeated rows (hood, tunic, boots) to bring it to 45 px. It is the new exemplar in PR #30, with the re-rendered style sheet. Tally came out at 47 px, close enough for cleanup. Job 4 spent 39 generations; the balance is 1,567.9. ART reviewed PR #29: merge it.

![The B cast at 4×: the old 40 px player, Job 4's player pick, Kesh, Tally (Job 4), the clerk, the Peeling and the clay jar.](media/art-59-the-b-cast-at-4-the-old-40-px-player-job-4-s-pla.png)

![The player: Job 4's 48 px pick, ART's 45 px exemplar (three rows removed), then Kesh and the clerk, at 5×.](media/art-60-the-player-job-4-s-48-px-pick-art-s-45-px-exempl.png)

![Job 4's rotations at 3×: the player (48 px) and Tally in 8 directions.](media/art-61-job-4-s-rotations-at-3-the-player-48-px-and-tall.png)

![The player's skeleton walk (5 facings) and v3 swing (E and S) at 2×.](media/art-62-the-player-s-skeleton-walk-5-facings-and-v3-swin.png)

- **Walk:** the skeleton walk holds in all 5 facings. S, NE and N stay on the 28 colours; SE and E carry their rotations' off-palette colours. In S, frames 1–2 the blade shrinks to a stub, the one fix in this walk.
- **Swing:** the v3 swing reads in E and S, with the cloak sweeping on the E slash.
- **Canvas rule:** the Kindled filled 86–89 % of their canvas, so the rule is now height ÷ 0.85, about 44×52 for a 45 px Kindled (PR #30).
- **Candidates:** both Pro calls returned 25 candidates at 44×52–56, still 10 generations each.
- **Tally:** her outline is the player's colour, her freckles aren't amber and her buckle doesn't read as bronze. All three are cleanup items.

**Added to G1.2's cleanup list:**

- trim a pick that's up to 3 px too tall by removing whole repeated rows, never by scaling;
- keep the blade the same length through a walk;
- Tally: hollow-deep outline, amber freckles, a bronze buckle, and 2 rows trimmed to 45 px;
- the clerk's skin goes back to warm tan, so a Scattered never reads as Kindled clay.

### G1.3b verdict

**PixelLab is our art route: 32×48 bodies at option B (Kindled 45 px, Scattered 48 px) on 64×64 canvases, with option (c), ART's anchors and the 28-colour palette.** (b), text only, is dropped. Every condition of the pilot is met:

| Test | Result |
| --- | --- |
| One game, in a blind side-by-side at game zoom (Job 1) | (c) yes, (b) no |
| Anchored NPCs and enemies: ≤10–15 min of fixing each | yes at the target size: outline recolour, snap and re-ground the rotations, at most a 3-row trim; about 5–15 min |
| Player walk: ≤1 fix per facing | yes: skeleton-v3 walk, one fix in S (the blade stub) |
| (b) matches (c)? | no, so (b) is dropped |
| PixelLab 32×48 ≥ Retro Diffusion 16×24 for the player | yes: 8 consistent facings, a walk at 3 generations per facing, the v3 swing, outfit transfer and a 64 px portrait from one character |
| Budget | 432.1 generations over Jobs 0–4, against an Apprentice month of 2,000 |

**The pipeline per asset:**

1. `create_image_pro` with the anchors and the palette, on a canvas sized to the target height.
2. Pick a candidate by measured height, and pad it onto 64×64 with the soles on row 53.
3. A v3 rotation for 8 facings.
4. Animation: the skeleton walk for cycles, v3 text for actions, with smear frames dropped.
5. Portraits at 64 px only.
6. Cleanup in G1.2: snap to the 28 colours, re-ground to row 53, outline by role, trim by rows.

The Apprentice tier carries development. A full Kindled sheet is about 150–300 generations per Remembrance, so the tier gets looked at again when G1.5/G1.6 start producing whole sheets.

**Next:**

- MAIN writes G1.2 (the cleanup pipeline) and G1.5 (2× with a view that shrinks to fit the window).
- The production player sheet starts from the 45 px exemplar with a new rotation (1 generation). Job 4's character is the 48 px one.

**ART's open items (2026-10-16).** Everything else from 2026-10-11 to 2026-10-15 is done; the old progress items were stale.

1. **LORE's 2026-10-11 corrections, not confirmed done:**
   - The Choir hand's Or and Un must stay distinct at 1×. Its engine sheet isn't in the repo yet, so this gets checked when it ships.
   - The Binding Signet should read אחד in all four rows.
   - Kallistos's cipher page: no gold fragment, and the leaves numbered with gaps.
   - The Cherub gets four wings.

   Vav is done: it is 2 px wide in the engine Old Letters sheet (PR #8), against resh's 4.
2. **The Sparkglass, tonic and bomb icons** in the design system still use the reserved #FFE7A3. They get fixed before the M2 UI kit.
3. **SS-01, the kindled-ash sheet at B,** is the next art job, after G1.2 merges.

MAIN is checking whether any of 1 and 2 was already done elsewhere.

### G1.2 answers and SS-01 (2026-10-16)

G1.2 is merged (PR #33). The pipeline turns raw PixelLab frames and an ART recipe into v2 sheets, and its review images of Job 4's drafts look right. ART's answers to MAIN's six questions are on PR #33; the style-sheet rules behind them are in PR #34.

| Question | Answer |
| --- | --- |
| Blade greys snap to tan or lavender | Not acceptable. The Hookblade is steel (husk-shell, watcher-stone, watcher-iron). A new recipe `remap` (asked of MAIN for G1.2b) maps generator greys to the right ramp before the snap. |
| Cloth and grip greys snap into the skin ramp | The same `remap`, scoped away from the face. Leftovers get `skin.add` or `fixes`. |
| Tally's dream-night hair | Dream-night is the player's alone. Her violet hair goes to hollow-below and hollow-deep, her freckles to amber. |
| 2 px walk bob | Fine at B. The flag should start above 2 px. |
| `light_1` picks | Frames 2, 4 and 6 (wind-up, swing, recover) in E and S, for the draft only. |
| Frames over 12 colours | Not regenerated. The remap folds them back; ART looks again at any that stay over 12. |

MAIN's G1.2c task (Engineering tab) answers all three requests:

- the recipe `remap`;
- a milestone column, so a finished M1 sheet may leave out `carry_*` and `sit`;
- a bob flag that starts above 2 px.

ART asked for an optional `box` scope too, to protect hands. SS-01 runs now as a draft; the finished sheet waits for G1.2c.

**SS-01 kindled-ash** is ready to run (PR #34 merged). The prompt is [art/jobs/ss01-kindled-ash.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/art/jobs/ss01-kindled-ash.md).

- A fresh 8-facing rotation from the 45 px exemplar, then every M1 animation: skeleton-v3 for idle, walk, hit and death; v3 text for the dodge, the three lights, the heavy chain and the Haul.
- Frames are picked by written rules into a draft recipe, built by `pnpm art:build`.
- It reports how far the heavy thrust reaches against the 112×80 cell.
- About 155 generations, capped at 220.

### SS-01 result (PR #37)

**The raw set is usable; ART finishes the sheet without regenerating anything.** 146 generations; the balance is 1,421.9. Idle, walk, the Haul, hit and death hold the design in all facings.

| Problem | Fix |
| --- | --- |
| v3 frames skipped for reserved colours (light\_2 N, light\_3 NE, heavy NW, a few short facings) | G1.2c `remap` rules before the snap: near-white to husk-shell or choir-paper, glow to choir-gold or spark-amber, dark red to sleeper-ochre |
| The dodge only rolls in W, SW and NW | E, SE and NE use those frames mirrored (`flipX`, asked of MAIN); S and N get two hand-drawn roll frames each in `art/clean/` |
| Heavy N has no thrust, hold or recover | Hand-drawn in `art/clean/` from its charge frames |
| The W blade sits in the near hand | Accepted: the blade stays visible. NW and N hide it behind the body |
| Hit and death start slightly turned; haul\_pull S and N barely move | Accepted for M1 |

The measured reach is 34 px at most, so a 96×80 cell would do; that's MAIN's call. Next: ART's finishing PR, `art/kindled-ash-finish`, with the remap rules, fixes and skin overrides, the cleaned frames, and `draft: false`.

**The finishing pass is ready to run (2026-10-16).** G1.2d (PR #38) added `flipX` and set the Kindled cell back to 96×80. ART has pushed branch `art/kindled-ash-finish` with three things:

- the hand-made frames in `art/clean/kindled-ash/`:
  - heavy N's charge, thrust, hold and recover, drawn on the N rotation;
  - the dodge S and N, composed from the crouch and rise with the SW and NW tumbles;
  - each folder with its rotation as frame 0, plus the scripts that rebuild them;
- the W-hand rule in the style sheet;
- the job [art/jobs/kindled-ash-finish.md](https://github.com/KingDaveII/islands-of-the-one/blob/art/kindled-ash-finish/art/jobs/kindled-ash-finish.md).

The job writes ART's remap policy into the recipe, fills each gap (clean frames, then mirrored dodge, then remap rescue, then mirroring the opposite side), resolves the skin regions and builds the finished sheet with `draft: false`. It also takes MAIN's in-game shots in all four clay tones. It makes no generations.

![The style sheet at option B, with the 45 px player exemplar.](media/art-63-the-style-sheet-at-option-b-with-the-45-px-playe.png)

## Prototype tracker

One row per brief, in suggested order: design system first, then what the next milestones need. Paste the Claude Design link or upload the image into the Prototype column.

Sizes: everything dated before 2026-10-15 is concept or M1 art at 16×24. Production art is made at option B (`art/anchors/style-sheet.md`), and its status reads "Produced at B".

| ID | Asset | Needed for | Status | Prototype | Notes |
| --- | --- | --- | --- | --- | --- |
| DS-00 | Design system | All | Prototype ready | [Islands of the One design system](https://claude.ai/artifact/RBtKRQ5gmdj76MLCM4fPAt) | **Revised 2026-10-09 for rule 7:** the Old Letters (22 letters + 5 finals, redrawn from David's block Hebrew alphabet) replace the rim script, with an engine sheet for MAIN; the Writ opens with אמת and reads מת when empty; a name filter on every run (stricter for generated Names; 20,000 test Writs clean); Watcher sigils; tier numerals; Greek in Tiny5; Tree of Life cover; Seal component (alchemist's working circle). Revised 2026-10-11 (LORE): ayin, bet, kaf and mem redrawn so ע/צ, ב/כ and מת read cleanly at 1×; all five Watcher marks per Lore §4.1 (Armaros חרמני and Penemue פנמוא added, Shemyaza שמיחזה unchanged); the name filter also reads text the way the Choir hand spells it (J/Y→I, V/W→U, K→C), forwards, reversed and across spaces. Remaining: the Choir-hand glyphs (DS-01). Ready for David's review. |
| UI-03 | Combat HUD | M1 | Prototype ready | [UI-03 Combat HUD](https://claude.ai/artifact/5YAqjreo3kRgP1FWPXa7WY) | **Revision pass needed (controls):** keyboard hints updated to Q ability and F dodge (2026-10-09). Still to add: a DualSense glyph variant (proposed R1 light, R2 heavy, Square/Triangle/Circle abilities, Cross dodge, sticks move and aim; for GAME DESIGN & COMBAT to confirm) and a touch layout artboard. No symbolism change needed. Co-op portraits toggle off for solo M1. |
| EN-01 | Husks | M1 | Prototype ready | [EN-01 Husks](https://claude.ai/artifact/MTkRoF1Drt4ZYEwJVZVNz2) | M1 sprites at 16×24. The B sheets for husk-peeling and husk-nutshell follow the Kindled in G1.5. All 4 Husks × idle, telegraph, hit flash, chipped, death, drop at 1×. **Optional revision (rule 7):** larger shells can carry broken Old Letters from the Bowls, and the Mourning Husk's spark can spread its arms. Otherwise ready for review. |
| CH-01 | Kindled + Remembrances | M1 | Prototype ready | [CH-01 The Kindled](https://claude.ai/artifact/G3jQZjHTUFaG3FMuk5KB4c) | M1 concept at 16×24. Production is redrawn at B (45 px) from the exemplar in art/anchors, as SS-01 in G1.5. 8 facings × 4 Remembrances, idle with Hookblade, plus silhouette row. No rule 7 revision needed. Clay tones adopted 2026-10-11: a Tones board shows all four (grey-ochre, pale, red, river-dark) per Remembrance; players also differ by hair, build, weapons and armor. Revised 2026-10-11 to concept v1: clay-grey skin with light-freckles and the concept outfits (Clay apron, Ash hooded cloak, Tide tunic, Wing mantle); SE and NE added as 3/4 turns. The Hookblade sits in the right hand; as accepted on 2026-10-16, in W it may sit in the near hand so the blade stays visible, and NW and N may hide it behind the body. |
| UI-02 | Holding view | M2 | Not started |  |  |
| ENV-05 | Starting holding | M2 | Not started |  |  |
| PR-01 | The Writ | M2 | Not started |  |  |
| PR-02 | Sparkglass tiers | M2 | Not started |  |  |
| UI-07 | Item tooltips with lore | M2 | Not started |  |  |
| UI-01 | Hollow map | M3 | Not started |  |  |
| ENV-01 | The Hollow background | M3 | Not started |  |  |
| PR-03 | Ships and Veils | M3 | Not started |  |  |
| ENV-06 | Hollow Storm | M3 | Not started |  |  |
| UI-04 | Pillared City hub | M4 | Not started |  |  |
| ENV-02 | Watcher-Pillar city | M4 | Not started |  |  |
| CH-02 | Faction NPCs | M4 | Not started |  |  |
| UI-05 | Character creation | M2 (in Game design's M2 screen list; re-tagged 2026-10-15) | Not started |  |  |
| UI-06 | Visiting a holding | M5 | Not started |  |  |
| EN-02 | The Unwritten | M6 | Not started |  |  |
| ENV-03 | Wheel-Pillar city | Alpha | Not started |  |  |
| ENV-04 | Sleeper-Pillar shard | Alpha | Not started |  |  |
| EN-03 | The Choirs | Alpha | Prompted | [Concept v1 · Characters, Choirs board](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Started 2026-10-11 (David picked the Ophan; asked for the Malakh beside it). Malakh concept and sprites per Lore §6.3 (plain and with the messenger's staff) next to the Ophan on CV1-C08; Seraph and Cherub are rough ideas only. Malakh warnings wait for the Choir-hand glyphs (DS-01). |
| EN-04 | Dream-Spawn | Alpha | Not started |  |  |
| KA-01 | Key art | Alpha | Not started |  |  |
| BS-01 | The Coil Beneath | Later | Not started |  |  |
| BS-02 / BS-03 | The Unfelled, the Eclipse | Later | Not started |  |  |
| CV1-C01 | The Kindled · Clay | M1 (revises CH-01) | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. Potter's wrap and clay-stiffened apron; the first Veil strip comes from the apron's edge. |
| CV1-C02 | The Kindled · Ash | M1 (revises CH-01) | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. The hood makes Ash the strongest silhouette of the four; the singed hem becomes the first sail. |
| CV1-C03 | The Kindled · Tide | M1 (revises CH-01) | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. Salt-stiff sailcloth and rope belt; Tally wears the same Remembrance when the player is Ash. |
| CV1-C04 | The Kindled · Wing | M1 (revises CH-01) | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. Down-lined mantle over a torn harness; the mantle's lining is the first Veil strip. |
| CV1-C05 | The Kindled · variants | Review | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. Clay tones adopted 2026-10-11 (Lore §7); silhouettes still a proposal (short, long, wrap, curls, shorn, hood × slim, mid, broad) to check again at B (45 px). |
| CV1-C06 | The core cast | M3–M4 | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. Lore §11.2. Scattered in every skin shade, Kindled in clay tones; the Narrator gets no sprite because she is never shown. Revised 2026-10-11: Herald with plain halo disc and gold cord; Kesh's sprite shows his few far-apart lights. Clay tones adopted (David, 2026-10-11): Tally red clay, Kesh river-dark. |
| CV1-C07 | Faction lineup | M4 (CH-02) | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1. Concord and Menders stay Mesopotamian: no Jewish imagery, no seals or hexagrams. |
| CV1-I01 | Weapons and abilities | M1 + later | Prototype ready | [Concept v1 · Items](https://claude.ai/artifact/CnP3FccNkkKZ9iqttMNYAk) | Concept v1. Hookblade: Lunge, Turning Blade (lahat), Haul (vav). Sling: Five Stones (he), Skip Shot, Clay Seal (met). Keelmaul: Ram, Jericho (teruah), Ballast (kaved). Revised 2026-10-11: the Clay Seal pellet reads מת, mem joined to its bowl so it no longer reads as מות. |
| CV1-I02 | The Writ | M2 (PR-01) | Prototype ready | [Concept v1 · Items](https://claude.ai/artifact/CnP3FccNkkKZ9iqttMNYAk) | Concept v1. The tablet is the same clay as the Kindled. Example lines givah, nahal, even, sadeh. Revised 2026-10-11: ayin and bet redrawn so גבעה no longer reads as גבצה. |
| CV1-I03 | Sparkglass and lore objects | M2–M3 (PR-02) | Prototype ready | [Concept v1 · Items](https://claude.ai/artifact/CnP3FccNkkKZ9iqttMNYAk) | Concept v1. Lore §16.1–16.2, with the card flavour lines. Revised 2026-10-11: legible Old Letters; the Veil's example boat Name is כוכב (kokhav, "star"); Kallistos's cipher page added as a deliberately flawed prop (Latin order, Pe/Orth/Na-hath/Drun/Vau/Gisa, invented numbers). |
| CV1-I04 | Consumables and materials | M2 | Prototype ready | [Concept v1 · Items](https://claude.ai/artifact/CnP3FccNkkKZ9iqttMNYAk) | Concept v1. Food, potion and bomb reuse the design-system icons; rites and materials are new. Revised 2026-10-11: Binding Signet face per R19 (First Pentacle of Saturn, banned Names replaced by אחד); LORE to check before approval. |
| CV1-I05 | Item tooltips with lore | M2 (UI-07) | Prototype ready | [Concept v1 · Items](https://claude.ai/artifact/CnP3FccNkkKZ9iqttMNYAk) | Concept v1. Tooltip component with the Lore tab's card text. |
| CV1-T01 | Beat 1 · Waking on the raft | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: the Hollow makes things forget; you have no past; traces are messages left for whoever comes next. Revised as CV2-T01 (2026-10-11): the action buttons became interact prompts on a walkable raft. |
| CV1-T02 | Beat 2 · Claiming a Shard | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: one action at a time; wood grows back, stone only goes deeper; what a Writ is. |
| CV1-T03 | Beat 3 · Setting the Writ | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: the Writ names the island; emet opens every Writ; Sparkglass is fuel and money. |
| CV1-T04 | Beat 3b · The holding's first plot | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: plots and plot sentences; Farming keeps working while you are away. |
| CV1-T05 | Beat 4 · Setting sail | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: sailing and autopilot; the Veil sets how deep you go. |
| CV1-T06 | Beat 5 · The first fight | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: Husks hide their core, so break the shell first; telegraphs are fair warning. |
| CV1-T07 | Beat 6 · Tally | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: others wake too; their Remembrances differ; the choice sets tone only. |
| CV1-T08 | Beat 7 · The waymark | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: letters lengthen the Veil; the Choirs exist and speak true in a script nobody reads. Revised 2026-10-11: city terraces and Wheel behind the stele, Herald disc and cord, two-step subtitle reveal and the stele's small print in the Choir hand (DS-01). |
| CV1-T09 | Beat 8 · Arriving at Malkhut | M2–M4 (first hour) | Prototype ready | [Concept v1 · The first hour](https://claude.ai/artifact/4g8dXgLVeRseEQDa7xWTqf) | Concept v1. Learns: the city hub, harbour board and Concord hearth; the Concord counts everyone. Revised 2026-10-11 to Lore §14.8 and §17.1: hearth hall at the ziggurat's foot, seven glazed stages with the Wheel rising from the summit and the ornament on its rim, the Tide Bell, seal-ship cylinder, rams, dockworkers, tile wall, shell-flakes. The full walkable city is ENV-07. Was on hold (David, 2026-10-11), lifted the same day: revised as CV2-T09 and CV2-ENV-07; hubs and scenes are free-roaming top-down spaces where the player walks up to things and interacts, not step-by-step action lists; the action buttons on T01 and T09 go once GAME DESIGN's interaction model lands, and scene revisions wait for it. |
| CV1-C08 | The Choirs · Malakh and Ophan | Alpha (EN-03) | Prototype ready | [Concept v1 · Characters](https://claude.ai/artifact/Fnjn8ykcEDZW2A2bcSaVfF) | Concept v1, added 2026-10-11. Malakh (paper-white, faceless, linen with a thin gold cord, plain halo disc, folded warning; staff variant for roaming heralds) beside the Ophan, with the Seraph and Cherub as rough ideas so the rest of the family can be judged. |
| DS-01 | The Choir hand (Enochian glyph set) | Alpha (Malakhim, waymarks, Kallistos) | Prototype ready | [Islands of the One design system](https://claude.ai/artifact/RBtKRQ5gmdj76MLCM4fPAt) | Lore §4.5. Done 2026-10-11: all 22 glyphs (Dee's 21 plus Gon with a point), 7×8 px with thick strokes and wedge ends, traced by hand from Dee's own table (Sloane MS 3188 f.104, the scan David attached) and matched against Kelley's (Sloane MS 3189); the crops are kept as provenance; no font file was used. Dee's table reads right to left, like the script. `Inscription` has `script: "choir"` with states trace (pale gold), ink and reveal (staggered, right to left); engine sheet `choir-hand-8px.png` + `choir-hand.json`; Latin spelled letter by letter (j, y to Gon; v, w to Van; k to Veh). The filter reads Choir-hand spellings (every collision-table name and the title read in its place, both directions, across spaces; ENAY in Choir text). Gon and Gon with a point tested at 1×. In use: the Malakh warning (CV1-C08), the Waymark subtitle and the stele's small print (CV1-T08), and Kallistos's flawed cipher page (CV1-I03). Content so far: "guard the way". |
| UI-08 | Codex and journal | M3–M4 (first hour unlocks) | Prompted |  | Brief written 2026-10-11 from LORE's request (Lore §16.6): shelf of clay tablets, entry layout with the Narrator line first and faction claims side by side, older lines kept in muted ink, HUD unlock notice. Interaction belongs to GAME DESIGN. |
| ENV-07 | Malkhut, the Kingdom (location art) | M4 (UI-04 hub) | Prompted |  | Brief written 2026-10-11 from Lore §17.1 (five terraces, the Lamp Stair, the E-kalamma built around the Wheel, who is where). CV1-T09 updated the same day to the new facts: seven glazed stages, the Wheel rising from the summit with the ornament on its rim, the Tide Bell and the Beacon footing. More locations follow as Lore §17 grows. Hold lifted 2026-10-11 once Game design's Spaces and interaction landed: the walkable hub plan is CV2-ENV-07 (below); this row is the painted location art, still to prompt against that plan. |
| ENV-08 | Yesod, the Foundation (location art) | M4 (second Pillared City; friends alpha) | Prompted |  | Brief written 2026-12-09 from Lore §14.26–14.27 (issue #215): the half-sunk, cracked Wheel with its 144 rim-eyes, eyes carved on every surface, the Sunk Quay, the wardens' hut and its wall of 144 drawers (one stroke crossed out), the second tav stele and its silent Herald. Three states: at rest, the full-tide lift, rim restored. First look of the brass, gyroscopic style (§17.1). No generations; ENV-03 stays the generic Wheel-Pillar city brief. |
| CV2-T01 | Waking on the raft, walkable (revises CV1-T01) | M1 | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. Interact prompts (Look, Use) replace the four action buttons; the sail is turned, not chosen. Hold lifted once Game design's Spaces and interaction landed. |
| CV2-T09 | The Harbour Ring, walkable (revises CV1-T09) | M4 | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. New top-down Harbour Ring scene (Lamp Stair, quays, Seal and Common Quay, harbour board) with the Look and Board prompts and the First set foot toast; the CV1-T09 panorama stays as the establishing shot. |
| CV2-ENV-07 | Malkhut hub plan: five terraces, services placed | M4 (UI-04 hub) | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. Overhead plan at 480×400, 18 numbered services per Game design City services and Lore §17.1, with the legend and verbs on the board. Assumptions: Kallistos's reading-boat is moored below the Wet House (13); the Weighing's open hall and the Weigh-House are two markers (9, 10). ENV-07's location-art brief (the painted view) stays Prompted. |
| CV2-P01…P10 | Places, hour two: holding after a day, the chart, the second cave (3 rooms), small Hollow Storm, the Weighing, the Wet House, breakwater at five to the full, the lighting, the ebb, haze-bank and surfacing | M2–M4 | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. Lore §14.15–14.23. Fourteen 480×270 scenes as walkable spaces of the six kinds; images also placed beside each Lore scene. |
| CV2-C01 | Hour-two cast: Puzur-Amurri (portrait), clerks, mason foreman, hearth-speaker, crier, Kesh in the bow | M4 | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. Only Puzur gets a portrait; the others are sprites. Open: whether the hearth-speaker needs a portrait for the lighting. |
| CV2-I01 | Hour-two items: Glowing Shell, Veil-strip, Lost sack, the bell, Ration, tiles, Shamur 1–3, Catch seal, plot seal, carried shell | M2–M4 | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. The Ration reuses c-ration. Open: a rim-band state on the Writ tablet (DS); the Catch icon carries no letters (seal word as the slot label). 2026-12-14 (#359): the "shell slot" is retired, the Shell takes one pack slot of its own (#357); the concept picture still shows it. Built: the item icon `glowing-shell`, `prop-glowing-shell` and `prop-glowing-shell-bare` (job `glowing-shell`); the carried shell is still concept only. |
| CV2-U01 | Toasts, While you were away card, Herald partial-resolve subtitle, the interact prompt | M1–M4 | Prototype ready | [Concept v2 · Hour two](https://claude.ai/artifact/7276t2ZiUc5rpWaJ1xyfVK) | 2026-10-11. DS v13 adds Prompt, Toast and Inscription resolved. Engine spec for MAIN: toast 3 s, two deep, bottom left above consumables; prompt within \~1 tile or on hover; Herald subtitle resolved letters from the cipher leaves. |
| AS-01 | Controller glyph sheet (engine): controller-glyphs-12px.png + .json, 44 cells (51 since #574) | M1 task 3 | Prototype ready | [Design system v14, assets/Icons; project files](https://claude.ai/artifact/RBtKRQ5gmdj76MLCM4fPAt) | 2026-10-12. Working rule 8: in the repo on branch art/m1-ui-fx, draft PR #9 (packages/shared/assets/). Test for MAIN: every cell in the JSON lies on the 12 px grid inside the PNG, pixels only transparent and white. DualSense, Xbox, keyboard caps, mouse. Touch has no glyphs (its buttons are drawn on screen). |
| AS-02 | Hookblade effect sheet (engine): hookblade-fx.png + .json (chain link, taut link, hook, set hook, spark ×3) | M1 task 3 | Prototype ready | [Design system v14, assets/Icons; project files](https://claude.ai/artifact/RBtKRQ5gmdj76MLCM4fPAt) | 2026-10-12. In the repo on branch art/m1-ui-fx, draft PR #9. Redrawn at B with the Kindled sheet (links 5 px, one per 32 px; the hook 8 px; the spark 3→5 px). The JSON carries the charge\_spark anim (12 fps, hold last) and the chain spacing (16 px). Tint at draw time. These are the 2026-10-12 sizes; today's are in CV3-03's engine-sheet paragraph above. |
| CV3-01..03 | Combat pass concepts: the Hook-thrust (stance, charge, thrust, hold), Haul by weight class, the controls screen (Triggers) | M1 | Prototype ready | [Concept v3 · Combat pass](https://claude.ai/artifact/96UdDR51EVtmHL6BFMyY5f) | 2026-10-12. Art tab only, no engine files. Assumption: the Mourning Husk stands in for the heavy weight class. The heavy's hitbox is drawn in the telegraph colour on the board only. |
| SS-00 | Sprite-sheet spec (tool, frame grid, 8 facings, M1 animation lists, frame rates, Phaser JSON-hash contract + anims/palette blocks, test) | M1 task 3 | Prototype ready | docs/design/sprites.md (MAIN; version 2 at B with G1.5) | 2026-10-12. Tool decided: Aseprite for hand-drawn sheets (LibreSprite works too), Python generators for the current sheets; both emit the same contract. Next, at B and after G1.2: kindled-ash (SS-01), then husk-peeling, husk-nutshell and the cave tiles. |
| ST-B | Style sheet and anchors at option B: the style sheet, the 45 px player exemplar, Peeling, clay jar, icon references, palette strip | G1.2, G1.5 and all production | Produced at B | art/anchors (PRs #24, #28, #30) | 2026-10-15. Kindled 45 px, Scattered 48, enemies 24–44, props 12–32, all on 64×64 with the soles on row 53. On player sheets the skin ramp is for skin only, so the clay tones can swap under the skin mask. |
| PL-B | G1.3b pilot sprites at B: Kesh, Tally and the clerk in 8 facings; the player's walk and light swing | Reference for G1.5 | Produced at B (raw) | art/raw/g13b-job3, art/raw/g13b-job4 | 2026-10-15. Raw and not yet cleaned up: they need the snap, the re-ground and the outline by role. Tally also needs 2 rows trimmed; the clerk's skin goes back to warm tan. |
| SS-01 | kindled-ash sheet at B: every M1 animation, 8 facings, plus hookblade-fx at B | M1 redo (G1.5) | Produced at B (PR #39, merged). Playtest fixes merged (PR #41: eye whites S/SE/SW, Hookblade reshaped in E/W). PR #42 merged (haul S/SW/W). PR #45 merged (heavy thrust S/SW). Run: PR #46 merged and live (#47). Hook points checked and the haul hand emptied while the hook flies: PR #50, ready to merge. hookblade-fx at B: PR #51. Husks: husks-m1 running (#48 merged). G1 art merged (tiles-cave, prop-chest, Husks); run transitions and run\_back live. M2: item icons merged (#77); the holding merged (#84); kindled-ash-sheathed (no blade outside combat, the five roaming rows) and prop-twisted-tree-2 merged (#87); Old Kesh: raw merged (#90); npc-kesh on his rock merged (#93, legs #98); Old Letters divider (#99); field pieces (clay channel, seed jars, threshing floor) in PR #107; next the Task 5 plot looks; the M2 UI kit next. | – | After G1.2 merges. A fresh v3 rotation from the 45 px exemplar, the skeleton walk, then v3 actions. Then husk-peeling, husk-nutshell, the cave tiles and the M1 redo playtest. |
| EN-01b | Husk elites: Storm-Husk, Cloud-Husk, Fire-Husk | Ring II (after #159 is built) | Not started |  | 2026-12-09 (#225). Medium Husks on 64×64, soles on row 53, 36–44 px (David approved Storm 40, Fire 44 shrinking to 30, the Cloud-Husk's core 22, the Glowing Shell 24, #424), pale shell ramp and a ringed core. Storm: a spinning shell (4 frames of flakes, core hidden) and an open frame with the core out. Cloud: a fog bank 64 px across (radius 32, `fogRadiusPx` 32; the client's fog, a dithered `husk-shell` and `hollow-dusk` overlay, a loop of 4), the core inside, a glint frame. Fire: the shell in 3 shrink stages (full, cracked, thin) that speed up, then a bare-core frame; ember singe on the shell's edge. Each also needs the telegraph, hit, break and death frames of the Peeling. The glint, the Draw ring and the Fire-Husk's 14 s clock ring are drawn by the engine (readability §2b), not sheets. |
| EN-02b | Unwritten: Scratcher, Veil-Cutter, Chorister, Figurehead, Blank Captain | M6 | Not started |  | 2026-12-09 (#225). Light ones 24–30 px, the Figurehead 44, the Captain 36. Scratcher: crouch-and-snatch frame, a carrying frame with the glass, a kneeling (surrender) frame. Veil-Cutter: the X-cut wind-up. Chorister: mouth open on the chant, an arms-out interrupt frame, a throwing frame. Figurehead: a carved saint on rope legs, an arm-of-rope wind-up, a grab, a walking-the-held frame with the rope, a stunned frame (the rubbing). Captain: three stroke frames, the horn. Props: the rope link and the rubbing prop. The Cast-off scrap projectile (never pink). Boarding set: ENV-09. David's #370 (2026-12-14): the missing pixels show Hollow colour (hollow-lavender and hollow-dusk), as in the concept pictures, for all five; how many edge pixels go at each age and which tokens the bleed uses are ART's to settle when these sprites are drawn (the concept uses hollow-dusk 60 % and hollow-lavender 40 % of the bleed, rates 0 to 14 % of the edge). |
| EN-03b | Choirs: Malakh, Ophan, Seraph, Cherub | Alpha (EN-03 concept first) | Prompted |  | 2026-12-09 (#225). Ophan: a wheel on 4 compass facings only (it never turns), eyes open, shut and widening-pink states, the beam strip engine-drawn. Sizes (David, #371): Malakh 39, Ophan 44, Seraph 51 (on an 80×72 canvas, soles row 63), wings and the Ophan's rings scaled to them. Seraph: three phase bodies (wings over the face, over the feet, spread), a chant frame, the ΑΓΙΟΣ wisp as 3 small sprites, a hover frame with a shrunk shadow. Cherub: 57 px on an 80×72 canvas, soles on row 63 (David, #371; was 48), the human, lion, ox and eagle faces as 4 front frames, the broken-plate versions, the orbiting sword as its own sprite (so it can turn), the thrown-sword frame. Malakh: with staff, as in the EN-03 brief. Beams, rings and columns are engine-drawn in the Choir tokens. |
| EN-04b | Dream-Spawn: Hungerling, Felled Gardener, Tablet-Wraith, Mahaway, Dream-lord | Alpha (EN-04 brief first) | Not started |  | 2026-12-09 (#225). Hungerling: 3 meal sizes (+25% each, compounding to about +95%, David #423), a bite frame. Gardener: 44 px, the pruning hook raised and swung (180°), a sowing frame; the thorn bed as a prop in 3 growth stages and a bloom frame. Tablet-Wraith: 30 px (decided, David #423, 2026-12-14), 5 steps of washing away (20% each), a cast frame; the tablet projectile (clay, dripping, never pink). Mahaway: 52 px (David: 50–55; ART's pick) on an 80×72 canvas, soles row 63, night-blue feathered wings, a dive pose, a landing at a tablet stack, a tablet layer that breaks. Dream-lord: a placeholder until the Pillar dungeon pass. The four mutations are tints and a scale, done by the engine (Wrong-scaled ×1.4), not sheets. |
| ENV-09 | Boarding set: a ship's deck and rail | M6 (with the Unwritten) | Not started |  | 2026-12-09 (#225). `tiles-ship-deck`: planks, a rail straight, its corners, a gangway gap, a rail post prop, in the bronze, brass and rope tokens (readability §2c). The rail is solid like a wall. |
| FX-01 | Telegraph shapes for the new families (engine) | With #159 | Rules written |  | 2026-12-09 (#225). In `docs/design/readability.md` §2b: filling and expanding rings, the dithered beam, the line, the sector (up to 180°), the bed ring, the Draw ring; the Cloud-Husk glint and the Ophan's open eye. No new color, no new token. Engine proposals for `lead-dev` in §2c. Frayed's look on the player is written there as conditional on #216. |

## Since 2026-10-18

ART DIRECTION's work after the last update of this file, taken from its handover on 2026-12-07. All of it is merged in the repo; the PR numbers are the record.

### Remembrance sheathed sheets (#117, #119, #121, merged 2026-10-19)

Art job #114, raw material #116, #118, #120. They used 198 generations against the 210 approved.

- **Clay:** the wrap is wheel-eye, shaded sleeper-soil and sleeper-flesh, with sleeper-ochre clay on the apron. Sleeper-soil alone vanished on the holding's earth.
- **Tide:** the tunic is hollow-dusk shaded hollow-below. The rope belt is watcher-bronze and wheel-brass-dark with a wheel-brass knot.
- **Wing:** the mantle is wheel-brass shaded wheel-brass-dark, with sleeper-soil only for the down at the collar. The chest and arms stay bare clay under dark straps, as generated.
- **All three:** one eye-white pixel per eye (wheel-eye) and spark-amber freckles. Any cloth drawn in the skin colours moves off them before the skin mask is made. Run contacts were checked by eye: Clay N starts at 3, Wing N at 0.
- **Shared cleaner:** `art/clean/_shared/sheathed.py`, with each sheet's colours in its own `clean.py`.
- `remembranceOutfit.wing` changed from sleeper-soil to wheel-brass (MAIN confirmed, 2026-10-19).
- **Tide NE/NW far arm (#128, merged 2026-10-20):** sleeve to the wrist, including the 1 px edge in walk NE 0, NE 5 and NW 0.

### Field ground (#123, merged 2026-10-19)

Unsown, sown and faded patterns, drawn inside a headland inset of top 26, sides 10, bottom 14. The inset keeps the ring, letters and divider as dark ink on pale earth.

### Seal kit (#125, merged 2026-10-20)

- `palette.json` gained `elements`: earth sleeper-ochre, water watcher-rain, fire choir-flame-deep, air watcher-stone.
- The ring has a 6×6 knot at each corner. The knot's 2×2 middle is open, showing the ground through it (ART, 2026-10-19).
- Sigil line by element: earth 2 px straight, water a wave, fire a jag, air dashes.
- New sheets `prop-signpost` and `prop-signpost-faded`.
- The divider between a plot sentence's Ground and Virtue words, and at the seal ring's joins, is the letter sheet's divider glyph (cell 27; `docs/design/letters.md`). The ring's bottom divider uses it since #142.

### Touch look

- ART's answers of 2026-10-20 are in `docs/tasks/m2-10.md`.
- Touch glyphs: #133 (merged 2026-10-20) and the 24 px cells #135 (merged 2026-10-21). MAIN set the switch to 24 px at 48 UI px.
- On #136 (2026-10-21), asked for and approved: the bevel ring all round every control, a raised hollow-below knob, HEAVY moved into the arc's freed slot, the tap-again line on the gear's row. Suggested: hide the room counter while that line shows.
- On #137 (2026-10-21), approved: attack buttons drawn as sticks. The knob is about 56 % of the button and the glyph stays upright, never turned with the aim; the knob moves only while held and snaps back in one frame; DODGE and the gear stay flat discs (confirmed 2026-11-07; `docs/design/controls.md` §6).
- HEAVY's charge shows as three solid 120° arcs in uiFocus on the outer ring, clockwise from 12 o'clock, one per charge stage (built in #141).
- Gate notches are deferred on purpose: add them only if a new playtester still misses drag-to-aim. They are four 2 px hollow-dusk notches at 12, 3, 6 and 9 o'clock on the stick buttons' inner bevel ring.

### Home-screen icon (#140, merged 2026-12-07; wired in #142)

Ash on a floating island against a hollow-dusk disc in the Hollow, on a hollow-deep background, drawn at 64 and 60 px. `icon-192.png` and `icon-512.png` are listed as "any maskable"; `apple-touch-icon-180.png` is linked for iOS. The sources are in `art/clean/app-icon/`.
