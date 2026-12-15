# Art job book-art-costs: what PixelLab's picture tools cost, and what to call for the book

The reference for every "Book art" task. Written by the cost pilot (#388), then corrected with what the book-art tasks measured (#389 to #419 and the pilot #388, measured at the end of session 2026-12-14-1415: 1,234 generations in 598 paid calls, counted from the rows of `art/ledger.md` whose asset starts with "book", which include the retakes #428 in both rounds, 31 pictures and 90 generations, and the pilot; 681 raw pictures on disk, counted with `find art/raw/book -name '*.png' ! -name contact.png | wc -l`; folded in by #427 and #440, and the retakes' second round added after). Read this file alone before a book-art task; it is meant to be enough. Per-job detail (every verdict) stays in `art/jobs/book-*.md` and `art/raw/book/<task>/manifest.json`.

"Measured" means charged and checked against `get_balance`. "Help" means read from the tool's help text (`search_help(tool="<name>")`, free) and not tried.

## Limits that decide the plan

- **Your time is the limit more than generations.** pixen costs 1 generation at any size up to 640×360, so a task cannot spend 50 on it in its time. Cheap three-candidate sets with pixen; the costlier tools only where the layout, a count, the Wheel or the colours must be right.
- **The account has 8 job slots, shared by every task running at once.** A submit over the limit is refused and costs nothing: wait (`wait_for_jobs`) and submit again. Do not plan on 8 of your own. With four tasks side by side about half of all submits were refused (free, but slow), and tasks spent 25 to 40 of their 36 to 40 generations. The producer's own clock: four tasks ran side by side and each took 4 to 10 minutes in all. So: batches of at most three, three or four tasks at once is the practical limit, and time, not budget, ends a task.
- **The session's cap is shared by the tasks running in it.** The producer may give a task a smaller budget than its issue says. Use the budget in your task prompt, not the issue's number; the budget hook blocks a call at the floor or the cap. When it blocks, stop generating, hand back what is done and what remains, do not retry or split the call.
- **Book pictures are not game assets.** They are raw PixelLab results: nothing cleaned, remapped or scaled. Pixen pictures are not on the 28-colour whitelist (70–85 colours); anything the game draws goes through an art job and the pipeline.

## How to run a call (all tools)

1. `get_balance` (free) before the first paid call and after the last. A job is charged **when it finishes**, not when you submit it. Other tasks spend on the same account meanwhile, so balance differences can include theirs: count each job's own `charged_generations`.
2. Submit independent jobs in one message, up to the free slots. Pass `seed` on every call that takes one.
3. Wait with `wait_for_jobs(min_finished=<n>, timeout_seconds=50)`. **Never pass over 50**: the client stops a call at 60 s. Call it again until nothing of yours is running.
4. Fetch each result with `get_image(job_id=...)` (objects: `get_map_object` / `get_object`; characters: `get_character`). The reply gives `[Image: source: /root/.claude/projects/.../mcp-pixellab-blob-....png]`, the raw 1× PNG: **`cp` it at once** into `art/raw/book/<task>/` under a name that says subject, tool and size (`<shot>-<tool>-<size>-<a|b|c>.png`). A character's 8 rotations are `backblaze.pixellab.ai` links from `get_character`; `curl -fsS -o` fetches them. Never call `api.pixellab.ai` from Bash.
5. Write `manifest.json` beside the files: tool, every parameter, the prompt (including reworded ones), seed, job id, generations charged, the pick and why, and a **placement field** (every manifest has one): where the picture goes in the book, or `do not place` for a picture that must not go in (see "Lettering").
6. **Working files stay out of the raw folders.** The raw folder holds only the downloaded results, `manifest.json` and the board `contact.png`. Scripts, crops, enlarged views and drafts go in the session scratchpad. Never scale a picture; a board or a close look may enlarge by whole factors (nearest neighbour) for viewing only, and the board shows pictures at 1×.
7. Look at every picture, at 3–4× for anything that might carry marks, before you call it good. Write each verdict as right and wrong, in the job file's Results.

Times measured: pixen and pixflux 30–40 s (one 640×360 pixen took 2.5 min); `create_map_object` under 60 s; pro flash about 1.5 min; `create_character` v3 about 2.5 min; `create_image_pro` about 4 min. Start the slow ones first.

## The tools that make a picture

| Tool | Generations | Sizes | Palette | Gives |
|---|---|---|---|---|
| `create_image_pixen` | **1**, any size measured (64×64 to 640×360) | sides 16–768 in multiples of 4, area up to 262,144 px; transparent only up to 256×256 of area | no | 1 image |
| `create_image_pixflux` | **1** (measured) | 16–400 per side | only as an image | 1 image. **Do not use for the book** (flat, and it wrote a fake signature) |
| `create_image_pro_flash` | **6** at 128×128 and at **208×208** (both measured). Help: 5 up to 96, 6 for 100–208, 9 for 212–256 | 16–256, multiples of 4 | yes | 1 image, **drawn with a pale frame** at 208. **It ignores the clay wording: portraits come out warm tan** (see Portraits) |
| `create_image_pro` | **10** at 344×192 (measured, 1 candidate, about 4 min). Help: 458×256 = 15, 688×384 = 25; 256×256 = 10, 341×341 = 15, 512×512 = 25; 128×128 = 10 for 4 candidates; 64×64 = 10 for 16 | up to 512×512, 688×384 | yes | 1 candidate from 171 px up, a set below |
| `create_character` v3 | **2** at 64 px, **3** at 128 px (both measured); help: up to 9 at 256 | 16–256 | no | **8 rotations** of a two-legged figure; at 64 the figures came out clay-grey and usable |
| `create_map_object` | 1 at 64×64 (measured) | 32–400 | no | read as a wooden sign: not for the book |
| `create_1_direction_object` | help: 10 or 15; `item_descriptions` gives different items in one call | square 16–256 | yes | a set |
| `create_image_pro_from_style`, `create_object_pro_flash`, `create_8_direction_object`, `create_character_pro_flash`, `create_character_state`, `create_portrait_character`, `create_room`, `create_ui_asset` | help: 5–25 a call | | | not used by the book tasks; only when the task is exactly that |
| `pixelart_workbench`, `remove_background`, `edit_image_pixen` | free / 1 / 1 | | | crop, join, inspect, cut out, edit |

Not for the book (Tier 1): music and sound effects. Not tried: style and reference images (they need `get_upload_url`), `create_image_pro` above 344×192 in the book tasks, pro flash above 208×208.

## What the tools did (measured over about 680 pictures)

- **pixen is rich but loose.** It also reads size words as the thing, draws a human face with a mouth for a painted figure (the Fountain painting) and a street for a crack in a city; use pro for those. Composition, figures, hands and faces are good at 256–640 px; it follows about two thirds of a prompt and fills the rest with the ordinary: European sailing ships (square-riggers, galleons), gulls, a sun, a funnel, brown night light, medieval stone towns, Gothic churches, European gables, a beam of light in a cave.
- **pixen at 640×360 doubles a single subject** (two islands, two boats, the same figure twice, a second hooded figure): about half of all single-subject 640×360 pictures, also after "exactly one" and "one lone". **For one island, boat, figure or building use 384×216 and open with "one … only"**: every such retake came back single. Keep 640×360 for crowds and landscapes with no main subject.
- **`create_image_pro` 344×192 with the palette wherever a layout, a count, the Wheel or the colours must be right, and for any pale-floor picture with one subject.** Where it held and pixen did not: the Hollow's pale floor with a single subject (the Beacon, the inside of the haze-bank), the lit road without galleons, Yesod as a city of brass, the tear, Chokhmah, the Tevah, the patch-skiff, the faded plot (pixen drew a European harbour town and galleons for the same). Its weak spot: it draws a palm tree or the wrong rig now and then (the faded holding, the Tevah's square rig). It drew the Wheel (a ring inside a tilted ring) right in the three Wheel cities of `book-cities` and in script-6's Yesod harbour, but not every time (script-2's `waymark-herald-pro` drew one ring only), kept one subject, kept the order of sizes in a line-up of six, held a Mesopotamian Malkhut in dark brick, and came back with every pixel on the whitelist (19–20 colours). pixen gets the Wheel wrong (two rings for `script-1/crack-to-malkhut`). Its pictures are small and plain; counts and layouts still slip (ten basins came out nine and twelve, and in three columns it got the layout wrong twice where pixen 384×216 got it right): **a count is not safe on either tool; check it on every result.** With the palette it drew a starry night sky once and storm-like clouds once: give it the Hollow wording for what is overhead too ("pale cream and lavender haze overhead"). For a vast beast, pixen's "one … only" does not hold at 640×360 (a second beast enters): use `create_image_pro` where the count matters.
- **`create_image_pro_flash` is NOT the portrait tool for a clay face** (reversed from the first version of this file): 128×128 portraits came out warm tan with weak lights every time (four Remembrance portraits, Tally twice), whatever the wording; it is only fine for a non-clay face. Soft and small, 6 generations, a pale frame at 208. Portraits: see the kind-of-shot table.
- **`create_character` v3** is the bargain for a figure (8 rotations for 2–3). Two-legged figures only. At 128 it crops a figure holding something wide. Several of its figures read as children: say "adult" and the clothes.
- **Items** (tablets, seals, tools): pixen at 64–128 px reads as clay with lit grooves, and the grooves can turn into script-like rows: look at 3–4× (see Lettering). A mystery device shown by an item uses tally strokes or notches, never writing.
- **Retake by changing the words, not the seed.** A second seed of a wording that failed fails again. The best retakes changed one named thing.

## Prompt wording

Shape: `<kind of picture>: <subject, materials, colours>; <what it does or holds>; <place and light>. No text, no letters.` First words that worked: "bust portrait of", "scene on a stone quay:", "scene inside a …:", "story panel:". Parameters that mattered: scenes `no_background=false`, `view="side"`, `detail="highly detailed"`; sprites `no_background=true`, `view="low top-down"`, `direction="south"`, `outline="single color outline"`; a portrait adds "head and shoulders, three-quarter view, light from the top left, plain dark background".

**General**

- **Describe the thing, not its name.** The name may open the prompt; the look follows in plain words.
- **Never name what must be absent.** "no sun" draws a sun. Describe what is there: "an empty flat lavender haze overhead with even shadowless light", "brightest in an even band along the far horizon" (not "brightest at the horizon", which drew a sun twice). Measured exceptions: the closing "No text, no letters." and the face list "no eyes, no nose and no mouth" on standing faceless figures (`book-peoples`, `book-unwritten` `blank-captain-alone-b`). "No limbs" did not hold (a Nutshell still got arms and legs; only "a boulder of plates" worked, `book-game-in-pictures`), and "no marks" has not been shown to hold (the Writ post with it still carried a ring-and-dot on its top face, `book-lore-objects`). Look for a sun in every outdoor scene (it came unasked in about one picture in ten).
- **Give sizes by an object, not a body.** "As big as a large melon", "chest-high". "The size a person carries in both arms" drew the person's hands. Size beside a figure is loose in pixen (small things came out as tall as the figure); only the pro line-up kept it.
- **An animal or plant word wins over the description.** "Eel" drew a snake with eyes, "like a curled leaf" a leaf, "like a tulip" a flower, "skitter" gave legs, "shell" alone a conch, "ram at the prow" a ram's head figurehead, "a glint like a star" a five-pointed star, "a leaf" was read as a tree leaf. Say the material and a dead thing it resembles ("a strip of peeled bark", "a wood shaving", "a bronze beak for ramming", "one tiny point of light").
- **An unusual shape needs one plain sentence of its own**, one per picture, and still fails in pixen (use pro).
- **A list of six different figures**: pixen cannot count to six; pro with the palette did it in one try. "Two full figures seen from a distance … on the left … on the right" stops pixen drawing a close-up with the enemy held.
- **A painted floor**: "a flat mural … painted in thin paint, flat like a floor painting" with `view="high top-down"`; without them it came out a solid arm.

**Banned words (they brought in the wrong thing)**

| Word | What came |
|---|---|
| "dawn", "night" | a sun, a sunrise, brown dark; the Hollow has no day. Say the light: "light swelling", "the light at its lowest". "Night" in a painting prompt turned the painting into a woman's face with a mouth |
| "storm" | thunderclouds and slanting rain. Use "a surge of pure light … bands of blinding cream-white light pour through the mist" |
| "angel", "wings", "like closed wings" | feathered wings and a face on the Herald |
| "golem" | goblins and monsters in wide views (it gave good clay only in close views); use "clay statue people come alive" |
| "giant", "sleeping giant" | a person lying or crouching on the island, with a face |
| "eel", "wedge marks", "cloud" for the Hollow, "leaf" (also "cipher leaf"), "sun", "tricorn/reaver sailor" | snake; an invented script; cumulus; a tree leaf; a sun; a storybook pirate |
| "thumb-sized", "almond-sized", "fist-sized", "heart" | a thumbs-up hand, a nut, a fist, a valentine heart. Size by an object that is not the thing, or by the look ("small crystal with thin curved rings of faint light") |
| "torn bread", "bread" for a ration | slices of bread |
| "diver", "dive" | a brass helmet suit or a diving mask on a tan face (also with a hooded tunic: the retake's first try still drew a modern mask). **The wording that held (retake round 2, pixen 384×216, seed 4296):** "one person wading waist-deep in thick glowing white-lavender fog: statue person of grey unfired clay with a bare round head, no hat or hood, matte grey-ochre cracked skin, amber freckle lights, plain grey sailcloth wrap tied at the waist, lumpy sack on one shoulder tied with a knotted cloth strip". Name the bare round clay head, the plain wrap and the sack; no "diver", no "dive". Its flaws: skin reads light bronze-grey more than cracked clay, flat grey sky, no skiff or bell (add those in a second picture) |
| "shell", "eggshell" (the Fire-Husk, the plate floor) | a conch, an egg, a snail. Say "thin cracked bone-grey plates" |
| "post" (a Writ post), a blank slab or blank post | a candle (twice), a signboard, a head, a smiling or sleeping face. Say "a short chest-high black stone pillar, flat smooth front" (with "no marks" the pillar still got a ring-and-dot on top). It has come out right twice: `script-6/writ-refed-pixen-384x216-a` (black post with a gold top, in a scene) and `lore-objects/writ-post-pixen-128-a` (check before use: the ring-and-dot) |

**The Hollow** is a level floor of softly glowing pale cream and lavender mist, brightest in an even band along a far straight horizon with no source, the pale rims of great bowls and the lines of channels lying in it. "A smooth level floor of softly glowing pale cream and lavender mist … in bright pale colours" stayed pale; "calm glassy pale lavender sea", "mist in place of a sea" and "cloud" gave water, waves and grey-brown cumulus (superseded: do not use them). Where a ship is large in the frame pixen draws waves under it; small ships far off hang in the light. The dark of Rings IV and V is not reliable in pixen ("deep violet cloud" gave a black sea under a red sky twice): use the pro tool with the palette, or accept dim violet.

**Land that is a creature** (the Sleepers, the Coil): leave the creature out and say the land's shape: "two broad rounded hills like shoulder blades", "curved ridges side by side like the bars of a rib cage", "one endless low ridge of huge dark overlapping scales … with no beginning and no end". "Like the knuckles of a fist" drew a fist.

**People**

- **Kindled** are clay statue people: "an adult clay statue person: the whole skin of face, neck, arms and hands is matte dry grey-ochre unfired clay with fine hairline cracks, calm dark eyes", plus the clothes named. Freckles of light: "a few small faint amber points of light like freckles on the cheeks". Say it per figure and look at every scene for it; at figure size in a scene it often comes out as a dark face in a hood, a hooded cloak, or ordinary tan or olive skin: name the clay skin and the lights for each figure, and expect retakes. They come out young and stocky. In a crowd they go grey and gaunt like corpses; plain grey figures read better. Without "calm dark eyes" and named clothes the lights move into the eyes. **The clay-skin wording that held in pixen: "a statue made of grey unfired clay"** (red for Tally: "a statue made of red unfired clay"), best in close views and two-person scenes; at field distance figures still come out tan, as children, or dark-hooded. **Name the clothes** ("plain undyed wool tunics") or pixen draws bare torsos. Freckles of light on a crowd come out as candle flames over the heads: give them to one or two figures only. Never write "golem" (see the banned words); "clay statue people come alive" is the safe form. Hands: "cracked grey clay hands, amber freckle lights" was the best Writ-tablet picture.
- **Portraits of a clay face: pixen 256×256**, "head and shoulders, a statue made of grey (red) unfired clay", three seeds = 3 generations; it gave the clay portrait where pro flash 128 gave tan. Check the face for an adult look and a calm mouth.
- **Full figure:** "full figure" at 192 px gave busts and half-lengths; use `create_character` v3 at 64 (8 rotations, 2 generations) or say "seen from a distance, whole body, boots on the ground" at 128×128.
- **The Unwritten missing pixels show Hollow colour** (ticket #370, answered): wherever the Unwritten are blank, faded or missing, draw them in pale lavender haze and dusk violet, never black, white or transparent, in pictures too. Wording: "one forearm fading into pale lavender haze". "Ragged bare-headed boarding raider", grey-ochre and tar sailcloth, a boarding hook; no single figure has met the colours yet. The closest single raider is `peoples/figure-unwritten-raider-d-retake-pixen-128` (check before use: orange trim, little tar, no tablet); the pro line-up's raider is the other good one.
- **"Faceless"** (the Choirs, the Heralds): "each head a smooth blank white oval with no eyes, nose or mouth", "a featureless smooth white egg shape", "completely blank and flat like an unpainted egg"; check for a faint face. The wording that held is "completely blank flat white eggs with no eyes, no nose and no mouth", on standing figures; "featureless", "smooth face" and "blank face" still drew a face, and faceless figures lying down always got faces. Pillars: a stone figure bound by chains with a blank flat front. On a slab, "smooth face" draws a human face: say "flat smooth front, no marks". A figurehead or any carved figure: "whole body dark carved wood, grain, rope legs"; "carved saint" draws a living man. **A Figurehead has not come out right yet**: in round 2 of the retakes a figure word ("figure", "saint", "maiden") drew a living person twice more (a girl, a child) at 128; no wording has held. Next to try: "a ship's prow" with no human shape named at all, then add the carved look ("dark carved wood, grain, rope") without a body word. An empty hood reads as faceless too, which belongs to the Choirs only.
- **A city of the Scattered** defaults to a north European harbour: "ancient Mesopotamian stepped city: flat-roofed mud-brick houses". "Dark tar-sealed brick" drew a battlemented castle with iron lamps; no pixen picture shows Malkhut's dark brick in a Mesopotamian shape, the pro pictures do.
- **Ships** default to European square-riggers. Only "broad black ships with high stepped sterns like ziggurats and bronze rams at the prow" and the small skiff "wrapped round and round from bow to stern in pale strips like a bandaged limb" came out as written ("wound round the hull like bandages" let them hang). A crew of a patch-skiff is one person. **Retakes round 2:** the seal-ship held in `create_image_pro` 344×192 with the palette (one broad black ship whole in the frame, ram, stone cylinder at the bow; only the stern rails read more galleon than ziggurat). The name-barque still failed in pro: masts now inside the frame but a European three-masted galleon, the strips not seen; no wording has held. The Tevah (pro) came out right except for the square rig and cropped masts.
- **Ships and houses: say the shape as the text gives it.** Otherwise pixen draws East-Asian junks, European sailing ships and European cottages; a far city with no shape given drew a medieval castle.
- **Sizes and surfaces:** "size of a barrel" drew a barrel (use a melon or an object that is not the thing); "floor" drew stone paving. An abstract empty field of light fails on pixen (stone, wells, doubles): "bright pale colours" plus "flat lavender haze overhead" gave a good Hollow.
- **More from the retakes (#428, round 2):** a rim-eye with its lid shut failed again in pixen 128 (the eye stays open; `do not place`). Kesh with clay skin failed again at 384×216 (ordinary tan skin): the "statue made of grey unfired clay" wording only holds in close views and two-person scenes, not at figure size in a scene. The quarry's four layers under the haze met the text in `create_image_pro` 344×192 (a layered cut is a layout: use pro). Writ fed with glass came out as an orb, not a slab (`do not place`). A tav stele without its letter drew a mark at the foot and blue water (`do not place`). The hearth mosaic seen from above gave radial basins, not a spiral (`do not place`). The Creation beats were skipped: an empty field of light has no wording in pixen and no object for pro to hold.
- A building with a painting over its door was doubled by pixen both times; pro drew one.
- **A seam city** (a gap or a crack through a city) came out as a street or a river on pixen, and a citadel; pro with the palette drew the straight tear in the floor. Draw the tear, not the city on it.
- **The Husks** (decided by the retakes): the Fire-Husk is "a flame-shaped sculpture of thin cracked bone-grey plates, tip curling inward like a fern frond" (no "shell"). A Nutshell gets arms and legs from pixen; only "a boulder of plates" worked ("no limbs" did not). A telegraph ring: "a pink dotted pattern with a dark crimson edge" (a plain crimson ring was drawn as a red ring).
- **The Eclipse** is "one vast dark rounded shape with a thin ring of light", never with bird or wing words (it still reads as a planet in pixen: pro or accept). **The Mended half** is calm brass-gold glass, **the Kept-Apart half** raw orange (ART's invention; the text does not say).

**The palette** for the pro tools, as `palette` with `palette_name="dusk clay and brass, 28 colours"`:

`["#F4EFE6","#D9D2E9","#A99FC4","#5B5478","#2A2540","#F2B65A","#C9733A","#4A4E57","#7D8794","#3E5C7A","#A8743A","#C79A3E","#8A6420","#E9E4D4","#2F7F7A","#C98F78","#9C5B4A","#E3C29E","#24305A","#E8E2D6","#FFF4C7","#8C7F6E","#5E5448","#FBF8F0","#D8B24A","#F07A3A","#B5402E","#1C2147"]`

## Lettering

Nothing in a book picture may read as writing, and never be asked to.

- Never ask for letters or Old Letters. Never ask for "pressed wedge marks": they became an invented script on every tablet (V, I, Y, A, T shapes), also when no Old Letter was among them.
- Ask for plain things: "blank clay slabs, their faces washed smooth" (not "marks washed smooth", which drew marks); "scored with plain rows of tiny short straight notches like tally strokes"; a cylinder seal: **"cut with tiny figures of bulls and wings" (the first version's advice) and "a ring round the band" both drew script-like rows and a six-pointed star; do not use them.** A seal with no carving named at all still got a lettering-like glyph on its end (`peoples/group-concord-sealing-a`, `do not place`). Untried, not measured: a plain stone cylinder with a smooth band and no carving words; try it and look at 3–4×. "Tiny pressed pictures" on a bead drew a photograph-like strip of scenes. The Concord seal's four motifs (tower, bowls, hands, ring) were drawn once at 128 px, on a tablet back with "a stepped tower, a row of small bowls, cupped hands, a circle" (`lore-objects/writ-back-seal-band-pixen-128-a`, no letters); one picture, so drawable but not reliable. Charts, tags and wall hangings draw stick diagrams and rows of dashes: ask for "blank".
- Look at every tablet, seal, chart, tag, sign and book at 3–4×. **A picture with invented script-like marks is `do not place`**: say so in the job file's Results and in the manifest's placement field, keep the raw file, and mark it failed. This holds even when the marks are not Old Letters. Marks that are only dashes or dots and form no shape: "check before use", with the reason.
- A waymark's own letter is not drawn; the picture is placed with it set in by hand later.

## What to call, by kind of shot

| Shot | First choice | Size | Cost | Also |
|---|---|---|---|---|
| Portrait of a clay face | pixen 256×256, "statue made of grey (red) unfired clay", three seeds | 256×256 | 1 each | pro flash 128 only for a non-clay face (tan skin otherwise) |
| Full figure | `create_character` v3, `view="low top-down"` | `size=64` (2), 128 (3) | 2–3 for 8 rotations | pixen 64×64 or 128×128 transparent for one posed view |
| Line-up of several figures or creatures, with sizes | `create_image_pro`, palette | 344×192 | 10 | pixen cannot count or keep sizes |
| Creature (not two-legged) | pixen, transparent, `view="low top-down"` | 128×128 or 256×256 | 1 each, three seeds | `create_image_pro` 128×128 with the palette (10 for 4) |
| Item, lore object | pixen, transparent | 64×64 or 128×128 | 1 each, three seeds | |
| Landscape, no main subject | pixen | 640×360 | 1 each | `create_image_pro` 344×192 when the layout or colours matter |
| One island, boat, figure or building | pixen with "one … only" first | **384×216** | 1 each | pro 344×192 |
| Whole city, the Wheel, a map-like layout, a rule shown (fading, counts), the tear, one subject on the pale floor | `create_image_pro`, palette | 344×192 | 10 | |
| Scene with people | pixen, `view="side"` | 384×216 | 1 each, three seeds | check skin, ships, sun and marks on every candidate |
| Story panel | pixen, `view="side"` | 256×256 or 384×216 | 1 each | `create_image_pro` 256×256 (10) for the one that matters most |

## Planning a task of about 50 generations

- Plan **4 to 6 shots in the first message** (never more shots than fit your slots and time), the slow pro calls first: up to two `create_image_pro` (20), then the pixen sets, 12–18 generations. Wait, copy, note, then send the rest.
- Keep 3–5 generations for **reworded** retakes. Spend a second seed only on a wording that was good.
- If the budget is smaller than the issue says, drop a pro call first, never the looking.
- A task of figures only: `create_character` v3 at 2 each for the cast; the rest to posed pixen views.
- Close with the Results in the job file: shots planned and made, calls and generations charged, balance before and after, best pictures, failed ones with why, `do not place` pictures, and **what the text did not say enough to draw** (for David and LORE), kept apart from what the tools did.

## Avoid

- `create_image_pixflux`; `wait_for_jobs` over 50 s; naming what must be absent; the banned words above.
- `create_image_pro_flash` for a clay portrait; seals and bands with carving words; size words that are objects.
- `create_portrait_character` for a portrait from text (needs an input picture, 10–15); `create_room`, `create_ui_asset`, `create_character_state`, mode `pro` characters unless the task is exactly that.
- Placing a picture with invented script, a sun, a second island or an extra figure the text does not have.
- Expecting pixen pictures to be on the whitelist.
- Putting scripts, crops or drafts in `art/raw/`.
