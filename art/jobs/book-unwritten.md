# Art job book-unwritten: the Unwritten, each alone and in a scene

Book art (#396, session 2026-12-14-1145, ART DIRECTION). Pictures for the book, not game assets: raw PixelLab results, nothing cleaned, in `art/raw/book/unwritten/` (`contact.png`, `manifest.json`). Tools and wording follow `art/jobs/book-art-costs.md`. Limit: 40 generations.

Sources: `docs/design-book/lore-and-setting.md` (L) 6.2, 6.6.1; `docs/design-book/game-design.md` (G) The Unwritten; shapes from `media/unwritten-*.png`.

**Ticket #370 is answered (David, before this session): the missing pixels show Hollow colour, soft lavender and dusk light, as in the concept pictures.** So every raider's missing edges are drawn filled with lavender and dusk-violet glow; there is no second candidate "the other way". The Figurehead keeps its painted colours and has no missing edges (L 6.2: it moves wrong, it does not fade).

**Not settled in the text:** the Scratcher's, Veil-Cutter's, Chorister's and Captain's clothes and tools (the spec names only the hook, the X cut, the song, the horn, the stroke arcs), how a Veil looks, the saint/maiden/beast figurehead's exact carving, the mark on the Captain's brow (drawn only as a small shallow dent, never a letter). Each is drawn from the plainest reading.

Parameters. Alone: `create_image_pixen` 256x256, `no_background=true`, `view="low top-down"`, `outline="single color outline"`, `detail="highly detailed"`. Scenes: pixen 384x216, `no_background=false`, `view="side"`, `detail="highly detailed"`. Line-up: `create_image_pro` 344x192, the 28-colour palette of the cost file.

Shared phrases. MISSING = "where pieces of the body are missing the edge breaks up into soft glowing lavender and dusk-violet haze". KINDLED = "a hooded person with matte dry dark grey-ochre clay skin with fine hairline cracks and calm dark eyes, in a dark slate-grey hooded tunic, holding a short hooked blade on a chain".

## Shot table

| # | Shot | Source | Prompt (abridged: MISSING / KINDLED as above; every prompt ends "No text, no letters.") | Tool, size | Planned | Charged | Files |
|---|---|---|---|---|---|---|---|
| 1 | lineup | L 6.2; G table | five raiders left to right on a pale lavender floor beside a small Kindled for scale | 10 | 10 | `lineup-pro-palette-344x192-a.png`: MEETS: kid + five, whole palette, haze reads as pale patches; the best picture |
| 2 | scratcher-alone | L 6.2; media/unwritten-scratcher.png | thin hunched raider, grey-ochre clay skin, tattered hood, rope belt, small bag of glowing glass, one hand out grasping; MISSING | 2 | 1 | `scratcher-alone-pixen-256-a.png`: hunched hooded raider, bag with glowing glass; missing edges only faint violet streaks; second seed not made (queue full) |
| 3 | scratcher-place | L 6.2 Behavior; G Snatch | on a black ship's deck, a crouched Scratcher snatching the pouch of glowing glass from KINDLED, second runs to the rail with a shard | 2 | 1 | `scratcher-place-pixen-384x216-a.png`: MEETS: snatch of the glass, runner at the rail, lavender-cream sky |
| 4 | blank-captain-alone | L 6.2; media/unwritten-blank-captain.png | tall captain, long dark coat, horn at the belt, curved sword; face a smooth blank oval of clay, one small shallow dent in the brow; MISSING | 2 | 2 | `blank-captain-alone-pixen-256-a.png` (has a face and no haze: do not place), `-b.png` MEETS: blank clay head, arm as lavender cloud |
| 5 | blank-captain-place | G Blank Captain (duel, Rally) | captain with sword raised on deck facing KINDLED, two Scratchers behind | 2 | 1 | `blank-captain-place-pixen-384x216-a.png`: MEETS: blank head with a faint nose-line, arm as lavender cloud |
| 6 | figurehead-alone | L 6.2 Figureheads | carved saint from a prow, faded blue and ochre paint, serene carved face, legs of rope and barnacled timber, long arm of rope; no missing edges | 2 | 3 | `-a` (a bearded man at a boat rail: do not place), `-b` (a living monk: do not place), `-c` wooden maiden on a base, rope legs, painted face: partly meets (looks like a doll, not a carved saint) |
| 7 | figurehead-place | L 6.2; G Grab | the saint drags KINDLED by a rope toward the rail of a ship, chains trailing | 2 | 2 | `-a` a living saint-like man drags: do not place; `-b` a woman in blue on rope-wrapped legs drags a hooded person by rope: partly meets (reads as alive, not carved) |
| 8 | veil-cutter-alone | L 6.2; G Cut | lean raider in a tattered cloak, a curved blade in each hand crossed in an X; MISSING | 2 | 1 | `veil-cutter-alone-pixen-256-a.png`: crossed blades, purple only at the hood edge; missing edge weak |
| 9 | veil-cutter-place | L 6.2 (slash your Veil); G Frayed | ship under thin curtain of pale lavender light threads; raider slashing an X through them; threads part | 2 | 1 | `veil-cutter-place-pixen-384x216-a.png`: MEETS: web of lavender threads cut by the X, raider with haze arm |
| 10 | chorister-alone | L 6.2; G Chant | thin raider in a long ragged robe, head back singing, hands raised; MISSING; ring of dim dashes on the floor | 2 | 1 | `chorister-alone-pixen-256-a.png`: singing, hands raised, violet wisps; ring of dashes not drawn |
| 11 | chorister-place | G Chorister (ring, erases buffs) | on a wreck's hull the singer with her ring of dashes, two Scratchers inside it, KINDLED outside | 2 | 1 | `chorister-place-pixen-384x216-a.png`: MEETS: ring of lavender dashes on the planks, glow, two raiders |

Retakes (reworded) are listed below once made.

Totals: 24 generations spent of 40 (14 pixen + 1 pro). Not made, for time and a full job queue (other tasks shared the 8 slots): second seeds of scratcher-alone, veil-cutter-alone, chorister-alone, scratcher-place, veil-cutter-place, chorister-place, captain-place, and a stronger-haze retake of the scratcher and veil-cutter alone. Two retakes were refused by the queue and cost nothing.

Retakes: `blank-captain-alone-b` (reworded: 'no eyes, no nose and no mouth', 'arm and hem missing, replaced by a drifting cloud of lavender and dusk-violet light in the same shape') fixed the face and the gap; `figurehead-alone-c` (reworded to 'ship's figurehead object, whole body dark carved wood, rope legs') fixed the living-man look only in part.

Pink check: no signal pink or white hit-flash used. No lettering seen in any picture; no mark could be read as Old Letters. The Captain's brow dent is a plain dent.


## Retakes (#428, session 2026-12-14-1415)

Wording changed, not the seed. Raw files in `art/raw/book/unwritten/`, entries under `retakes_428` in its manifest; board `art/raw/book/retakes/contact.png`.

### Round 2 (#428)

| File | Tool, generations | Prompt (changed part) | Verdict | Placement |
|---|---|---|---|---|
| `figurehead-alone-pixen-128-d-retake.png` | create_image_pixen, 1 | one carved wooden figure, whole body dark weathered carved wood with grain, robed saint shape with faded blue and ochre paint, rope legs, one rope arm, ship prow ornament | Fails: a living girl standing on a block, holding a pole; only the clothes are wood-coloured. | failed, do not place |
| `figurehead-alone-pixen-128-e-retake.png` | create_image_pixen, 1 | one stiff carved wooden ship prow ornament, roughly hewn dark log carved into a robed shape, wooden knob head with a painted line mouth, rope legs | Fails: a living child sits on a log wrapped in rope. A figure word draws a person; say "a ship's prow" with no human shape. | failed, do not place |
