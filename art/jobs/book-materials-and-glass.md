# Art job book-materials-and-glass: Sparkglass, materials and crops

Book art (#414, session 2026-12-14-1415, ART DIRECTION). Raw PixelLab results, nothing cleaned, in `art/raw/book/materials-and-glass/` (`contact.png`, `manifest.json`). Tools and wording follow `art/jobs/book-art-costs.md`. Limit: 40 generations (producer's brief; the issue says 55).

Sources: `docs/design-book/lore-and-setting.md` 16.2 Sparkglass, 16.3 Materials and crops, 16.7 M2 item texts.

**Parameters.** Items: `create_image_pixen` 128x128, `no_background=true`, `view="low top-down"`, `outline="single color outline"`; prompts open "one ... only on a plain ground", end "No text, no letters." Scenes: pixen 384x216, `no_background=false`, `view="side"`, `detail="highly detailed"`. Seeds: 4141 (a), 4142 (b), 4143 (c). Seals/beads: no carving asked beyond tiny figures; no lettering.

## Shot table (ordered by how much the shot helps a reader)

| # | Shot | Source | Prompt (short) | Tool, size | Planned |
|---|---|---|---|---|---|
| 1 | wild-sliver | 16.2 | rough irregular pale amber-white glass shard, slow warm glow inside | pixen 128 | 1+1 |
| 2 | humming-glass | 16.2 | thumb-sized brighter glass piece, faint rings of light round it | pixen 128 | 1+1 |
| 3 | deep-glass | 16.2 | glass dark at the edges, bright core, heavy | pixen 128 | 1+1 |
| 4 | sealed-gin | 16.2 | smooth round glass bead, a band of rolled clay round its middle | pixen 128 | 1+1 |
| 5 | mana | 16.2 | sixty beads on a waxed cord, coiled | pixen 128 | 1+1 |
| 6 | talent | 16.2 | sealed strongbox, clay seal | pixen 128 | 1+1 |
| 7 | twisted-log | 16.3 | dry hard log, tight whorled grain like a thumbprint | pixen 128 | 1+1 |
| 8 | black-stone | 16.3 | heavy dense dark stone | pixen 128 | 1 |
| 9 | streaked-stone | 16.3 | black stone, pale porous vein | pixen 128 | 1+1 |
| 10 | grey-seeds | 16.3 | small hard grey seeds in a palm-sized heap | pixen 128 | 1 |
| 11 | pale-shoots | 16.3 | barely green shoots leaning toward a short post | pixen 128 | 1 |
| 12 | pale-grain | 16.3 | heap of paper-coloured grain | pixen 128 | 1 |
| 13 | ration | 16.3 | hard bread wrapped in sailcloth | pixen 128 | 1 |
| 14 | use-harvest | 16.3 | Kindled cutting pale grain in a field | pixen 384x216 | 1-2 |
| 15 | use-store | 16.3 | shelves with sacks, logs, stones | pixen 384x216 | 1-2 |
| 16 | use-trade | 16.2 | counter, beads weighed on a scale | pixen 384x216 | 1-2 |

## Results
Planned 16 shots; made 16 shots, 25 pictures, **25 generations** (all `create_image_pixen`, 1 each; 19 items at 128x128, 6 scenes at 384x216). Limit 40; 15 left. Balance before 962 (other tasks spend on the same account). Contact sheet `art/raw/book/materials-and-glass/contact.png`; verdict and placement per picture in `manifest.json`.

Best (placeable): use-trade b (two cracked grey clay people weighing a glowing bead), use-store b, humming-glass c, twisted-log a, grey-seeds a, ration a, talent a.

Do not place (8): humming-glass a ("thumb-sized" drew a thumbs-up hand), humming-glass b ("almond-sized" drew a nut), deep-glass b ("heart" drew a valentine heart), streaked-stone a (bound slab stack; weak), use-harvest a and b (identical twin figures with ordinary tan skin; the text says clay people), use-store a (ordinary skin), use-trade a (European merchant and customer, not clay people). Check before use (2): sealed-gin a (tiny emblems on the clay band, no letter shapes seen at 4x), wild-sliver b (invented dark tray).

Looked at: no picture shows script-like marks.

Not drawn / not said enough (for LORE): the Concord seal's four motifs (tower, bowls, hands, ring) cannot be drawn legibly at 128 px; what a streaked stone's vein looks like on a rough rock (pixen draws a cube); how many pale shoots and what the post looks like; the humming glass's size words fail in pixen ("thumb", "almond" are read as the thing).

Wording lessons: size words that are objects ("thumb", "almond", "heart") win; say "small crystal ... with thin curved rings of faint light". Clay skin in scenes only came out grey when two people face each other close-up (trade b); at field distance it comes out tan.

Prompts: every manifest entry holds the exact prompt sent (copied from the calls); none is "not kept". Parameters: items 128x128 `no_background=true`, `view="low top-down"`, `outline="single color outline"`; scenes 384x216 `no_background=false`, `view="side"`, `detail="highly detailed"`.
