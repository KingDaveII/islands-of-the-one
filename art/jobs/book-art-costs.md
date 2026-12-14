# Art job book-art-costs: what PixelLab's picture tools cost, and what to call for the book

The cost pilot for the "Book art" tasks (#388, session 2026-12-14-0645, ART DIRECTION). Fifteen paid calls, 30 generations, on four subjects from the book: Old Kesh, Malkhut's harbour, a Scratcher, a Writ tablet. Raw results and the manifest: `art/raw/book/pilot/` (`contact.png` is the board, `manifest.json` has every prompt and parameter).

**Read this first: generations are not your limit, your 20 minutes are.** The best tool for big pictures, `create_image_pixen`, costs 1 generation at any size up to 640×360. A task with 50 generations cannot spend them on pixen alone in its time. So: three candidates of every shot with pixen, and the costlier tools (`create_image_pro_flash`, `create_image_pro`) wherever the picture must be on the game's 28 colours or must follow the text closely. Plans are at the end.

"Measured" below means charged in this pilot and checked against `get_balance`. "Help" means read from the tool's help text (`search_help(tool="<name>")`, free) and not tried.

## How to run a call (all tools)

1. `get_balance` (free) before the first paid call and after the last. A job is charged **when it finishes**, not when you submit it.
2. Submit up to **8 jobs at once** (Tier 1's limit), in one message. Pass `seed` on every call that takes one.
3. Wait with `wait_for_jobs(min_finished=<n>, timeout_seconds=50)`. **Never pass a timeout over 50**: the client stops any tool call at 60 s and you get an error instead of a result. Call it again until nothing is running.
4. Fetch each result with `get_image(job_id=...)` (objects: `get_map_object` / `get_object`; characters: `get_character`). The reply shows the picture and a line `[Image: source: /root/.claude/projects/.../tool-results/mcp-pixellab-blob-....png]`. That file is the raw 1× PNG: **copy it at once** with `cp` into `art/raw/book/<task>/` under a name that says subject, tool and size. No download call is needed. A character's 8 rotations are the `backblaze.pixellab.ai` links `get_character` prints; `curl -fsS -o` fetches them without a token. Do not call `api.pixellab.ai` from Bash.
5. Write `manifest.json` beside the files: tool, every parameter, the prompt, seed, job id, generations charged, the pick and why.
6. Never scale a picture. A contact sheet may enlarge by whole factors (nearest neighbour) for viewing only.

Times measured: pixen and pixflux 30–40 s (one 640×360 pixen took 2.5 min, stuck at 95 %); `create_map_object` under 60 s; pro flash about 1.5 min; `create_character` v3 about 2.5 min; `create_image_pro` about 4 min. Start the slow ones first and work on the fast ones while they run.

## The tools that make a picture

| Tool | Generations | Sizes | Time | Palette | Reference or style image | Gives |
|---|---|---|---|---|---|---|
| `create_image_pixen` | **1** (measured, 64×64 to 640×360) | sides 16–768 in multiples of 4, area up to 262,144 px: 640×360, 768×340, 512×512. Transparent only up to 256×256 of area | 30–40 s | no | no | 1 image |
| `create_image_pixflux` | **1** (measured, 64×64 to 400×224) | 16–400 per side, multiples of 4 above 150×150 | 30–40 s | only as an image (`color_image_url`) | an init image (img2img) | 1 image |
| `create_image_pro_flash` | **6** at 128×128 (measured). Help: by longest side, 5 up to 96, 6 for 100–208, 9 for 212–256 | 16–256 per side, multiples of 4 | 1.5 min | **yes** (`palette` hex list + `palette_name`) | one `style_image`, which must fit inside the canvas | 1 image |
| `create_image_pro` | **10** at 344×192 (measured). Help: 10, 15 or 25 per call. Scenes: 344×192 = 10, 458×256 = 15, 688×384 = 25 (16:9); 256×256 = 10, 341×341 = 15, 512×512 = 25 (square); 300×224 = 10 (4:3); 144×192 = 10 (3:4). Sprites: 86–128 px square = 10 for **4 candidates**, 51–64 px = 10 for 16 | up to 512×512, 688×384, 792×336 | 4 min (help: 1–10) | **yes** | up to 4 labelled `reference_images`, one `style_image_url` | 1 candidate from 171 px up, a set below |
| `create_image_pro_from_style` | help: 10 for 4 candidates at 128 px, 10 for 1 at 256, 25 at 512 | square, the size of the largest style image | help: 1–10 min | yes | 1–4 style images (needed) | a set |
| `create_map_object` | **1** (measured at 64×64; the tool prints no cost) | 32–400 per side | under 60 s | no | a piece of a map to paint into | 1 object, transparent |
| `create_1_direction_object` | help: 10 or 15 per call (10 for 43–64, 86–128, 171–256 px) | square 16–256 | help: 2–3 min | yes | up to 8 style images | 16 candidates at 64 px, 4 at 128, 1 above 170; `item_descriptions` gives **different items in one call** |
| `create_object_pro_flash` | help: 1 direction 5 / 6 / 9 as pro flash; 8 directions 6–17 | 16–256, multiples of 4 | not tried | yes | one `style_image` | 1 or 8 views |
| `create_8_direction_object` | help: 10 up to 84 px, 15 to 112, 25 to 168 | square 24–168 | help: 2–4 min | yes | a reference or a style image | 8 views |
| `create_character` (mode `v3`, the default) | **2** at 64 px (measured). Help: 2 for 16–90 px, 3 for 91–128, up to 9 at 256 | 16–256 | 2.5 min | no (only mode `pro`, 10–25) | a south-facing sprite to rotate (1–2 generations) | **8 rotations** of a two-legged figure |
| `create_character_pro_flash` | help: 6 up to 88 px, 7 at 96, 8 at 128 | 16–256 | not tried | yes | one `style_image` | 8 rotations; four-legged bodies with `template_id` |
| `create_character_state` | 10 at this size (measured in the kesh and sit-lie jobs) | the character's own | 1–5 min | yes | the character | a pose or outfit of an existing character, 8 rotations |
| `create_portrait_character` | help: 10 at 16–64 px, 15 at 128 or 160 | those sizes only | help: 30–80 s | yes | **needs an input picture** (a sprite to make a bust of, or the reverse) | 1 image |
| `create_room` | help: 20 (25 at tile size 48 or 64), 10 more for cut-out pieces | 256×256 top-down, or isometric | help: 4 min, 1 in 10 over 8 | no | another room as style | 1 furnished room |
| `create_ui_asset` | help: 10 up to 256×256, 15 to 341×341, 25 above | 192–688 | help: 2–4 min | yes | a style image | 1 panel |
| `create_map`, `edit_map`, `place_map_object`, `view_map` | free; the tilesets cost (`create_topdown_tileset` 1, or 15–25 in mode `pro`) | | | | | a map rendered as a picture |
| `edit_image_pixen` / `edit_image_pro_flash` / `edit_image` | help: 1 / 5–9 / 10–25 | input up to 256 / 256 / 512 | | | | your picture, changed by a text instruction |
| `pixelart_workbench`, `remove_background` | free / 1 | | | | | crop, join, inspect; cut-out |

Not for this plan (Tier 1): music and sound effects.

## What the pilot showed

- **pixen beats pixflux everywhere**, at the same price. pixflux gave a flat empty harbour, a pale wizard instead of the dark clay hermit, and **wrote a fake signature in a corner** although the prompt said "No text, no letters". Do not use `create_image_pixflux` for the book.
- **pixen is rich but loose.** Composition, figures, hands and faces are good at 256–640 px. It follows about two thirds of a prompt and fills the rest with the ordinary (European sailing ships, gulls, a sun, a steamship funnel, brown night light). It takes no palette: 70–85 colours a picture, none on the whitelist.
- **The pro tools follow the text and the palette.** `create_image_pro` at 344×192 with the 28 colours was the only harbour with two rings at an angle, no sun and black ships; `create_image_pro_flash` gave the best Kesh. Both came back with **every pixel on the whitelist** (19 and 20 colours). They are smaller (pro: 1 candidate at 344×192; pro flash: 256 px at most) and slower.
- **`create_character` v3 is the bargain for a figure**: 8 matching rotations of a Scratcher for 2 generations, more detailed than a single pixen sprite. Two-legged figures only.
- **Items**: pixen at 64 px read as clay with lit grooves; `create_map_object` read as a wooden sign. Use pixen.
- Nothing came back with letters or text except the pixflux panel.

## Prompt wording

- **Describe the thing, not its name.** "Scratcher" or "Writ tablet" may open the prompt, but the look must follow in plain words: "a ragged boarding raider: lean crouching figure in torn sailcloth the colour of grey-ochre and tar, a boarding hook in one hand and a short knife in the other".
- **Never name what must be absent.** "pale hazy lavender sky with no sun" drew a sun three times out of three. "an empty flat lavender haze overhead with even shadowless light" drew none. The one exception that works: end with "No text, no letters."
- Shape: `<kind of picture>: <subject, materials and colours>; <what it does or holds>; <place and light>. No text, no letters.` Kinds that worked as the first words: "bust portrait of", "wide view of", "scene on a stone quay:", "story panel:".
- **Kindled skin has to be said strongly and per figure**: "matte river-dark brown-black clay skin with a dry dusty look, a few small faint amber points of light like freckles on the cheeks" worked in the portrait. In the scene "two travellers with matte grey-ochre clay skin" came out with ordinary skin: look at every scene for it and retake.
- **Say the light and the colours** in pixen prompts ("calm glassy pale lavender sea", "pale lavender hazy light"), or it goes brown and dark. With the pro tools pass the palette instead.
- For a portrait add "head and shoulders, three-quarter view, light from the top left, plain dark background"; without it pixen draws a stiff front view.
- An unusual shape needs one plain sentence of its own and still may fail in pixen: "a huge brass ring set inside a second tilted brass ring" became one ring, then two concentric ones; pro drew it right. Keep one such shape per picture.
- Old Letters: never ask for letters. Ask for "rows of small pressed wedge marks" or "plain clay tiles" and check the result holds no letter shapes.
- Parameters that mattered: scenes `no_background=false`, `view="side"`, `detail="highly detailed"`; sprites `no_background=true`, `view="low top-down"`, `direction="south"`, `outline="single color outline"`.
- The palette for the pro tools, as `palette` with `palette_name="dusk clay and brass, 28 colours"`:

  `["#F4EFE6","#D9D2E9","#A99FC4","#5B5478","#2A2540","#F2B65A","#C9733A","#4A4E57","#7D8794","#3E5C7A","#A8743A","#C79A3E","#8A6420","#E9E4D4","#2F7F7A","#C98F78","#9C5B4A","#E3C29E","#24305A","#E8E2D6","#FFF4C7","#8C7F6E","#5E5448","#FBF8F0","#D8B24A","#F07A3A","#B5402E","#1C2147"]`

## What to call, by kind of shot

| Shot | First choice | Size | Cost | Also |
|---|---|---|---|---|
| Portrait | `create_image_pro_flash` with the palette, `no_background=false` | 128×128 (6); 208×208 is still 6 (help) | 6 each; three seeds = 18 | pixen 128×128 or 256×256, three seeds = 3, as the cheap set |
| Full figure (a person, a two-legged enemy) | `create_character` mode `v3`, `view="low top-down"` | `size=64` (2); 128 is 3 (help) | 2–3 for 8 rotations | pixen 64×64 or 128×128 transparent for one posed view (crouching, kneeling, carrying), 1 each |
| Creature (not two-legged) | pixen, transparent, `view="low top-down"` | 128×128 | 1 each, three seeds | `create_image_pro` 128×128 with the palette: 10 for 4 candidates (help) |
| Item, lore object | pixen, transparent | 64×64 or 128×128 | 1 each, three seeds | `create_image_pro` 64×64 with the palette: 10 for 16 candidates (help); several different items: `create_1_direction_object(item_descriptions=[...])`, 10 (help) |
| Landscape | pixen | 640×360 | 1 each, three seeds | `create_image_pro` 344×192 with the palette (10) when it must match the text and the colours; 458×256 is 15, 688×384 is 25 (help) |
| Scene with people | pixen, `view="side"` | 384×216 or 640×360 | 1 each, three seeds | check skin, ships and light on every candidate; a fourth seed costs 1 |
| Story panel | pixen, `view="side"` | 256×256 (square) or 384×216 | 1 each, three seeds | `create_image_pro` 256×256 with the palette (10) for the panel that matters most |

## Planning 50 generations in 20 minutes

Budget is not the limit; a call takes one to four minutes of waiting and every result has to be looked at, copied and noted. Plan **4 to 6 shots**, three candidates each, and put the costly calls where the palette or the text matters:

- Submit the slow calls first, in one message: up to **two** `create_image_pro` (20) and **two** `create_image_pro_flash` (12).
- In the same message or the next, the pixen sets: 4–6 shots × 3 seeds = 12–18 generations. With the slow four that is 8 running jobs or fewer per message; wait, copy, then send the rest.
- Keep 3–5 generations for retakes of a pixen shot with the wording changed (change the words, not only the seed: seeds 388 and 389 differed less than the two wordings did).
- That is 44–50 generations and about 25–30 pictures to choose from. If time runs short, drop a pro call, never the looking.
- A task of figures only (a cast, a bestiary): `create_character` v3 at 2 each gives 8 rotations a figure; ten figures are 20 generations and the rest goes to posed pixen views.

## Avoid

- `create_image_pixflux` (weak, and it wrote text).
- `wait_for_jobs` with `timeout_seconds` over 50.
- "no sun", "no gulls", "no sails": naming a thing brings it in.
- `create_portrait_character` for a portrait from text: it needs an input picture and costs 10–15.
- `create_room`, `create_ui_asset`, `create_character_state` and mode `pro` characters unless the task is exactly that: 10–25 a call, one result.
- Expecting pixen pictures to be on the whitelist. They are book pictures, not game assets; anything the game will draw goes through an art job and the pipeline.

## Not tried

- Style and reference images (`style_image`, `reference_images`): they need `get_upload_url` and an upload, as the earlier jobs did; not measured here.
- Sets of candidates from `create_image_pro` under 171 px, `create_1_direction_object`, `create_image_pro_from_style`, the object and character pro flash tools, rooms, UI assets, maps: costs above are from the help text.
- `create_image_pro` larger than 344×192, and pro flash larger than 128×128.
