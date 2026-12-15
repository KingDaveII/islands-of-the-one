# Art job book-ships-and-weapons: pictures for the book, ships, sailing gear, weapons and upgrade pieces

Issue #415, session 2026-12-14-1415, ART DIRECTION. Book pictures, not game assets: generated with PixelLab, saved raw, nothing cleaned, no palette remap. Tools and sizes follow `art/jobs/book-art-costs.md`. Raw results, `manifest.json` and the board `contact.png`: `art/raw/book/ships-and-weapons/`.

Sources: `docs/design-book/lore-and-setting.md` → 3.1 Ships, Veils and sails; 16.4 Ships and sailing gear; 16.5 Weapons (first rack); 16.8 Upgrade pieces. Weapon looks follow `docs/design-book/media/art-11-hookblade-sling-and-keelmaul-as-concept-drawings.png` (curved pale blade, hook on its back, wrapped hilt, cord coil; leather sling with clay pellets and a round pouch; maul with a long dark haft and a heavy banded wooden head).

Budget: 40 generations at most (the session's share). Plan: 2 `create_image_pro` (20: patch-skiff, name-barque, the two ships where the text gives the most shape), 18 `create_image_pixen` (1 each), 0-2 kept for a reworded retake. Ships: pixen 384×216, `view="side"`, `detail="highly detailed"`, `no_background=false`, "one ... only", seed 415. Pro: 344×192, the 28 colours, seed 415. Items and weapons: pixen transparent 128×128, `view="side"`. Weapons in hands: pixen transparent 192×192, `view="low top-down"`. Upgrade pieces: pixen 384×216, `view="low top-down"`. Ship wording uses "pale cloth strips like bandages with rows of tiny stitches", never letters. The Hollow wording is the one of `book-art-costs.md`.

## Shot list (ordered by help to a reader)

| # | Shot | Source | Prompt (gist; full text in the manifest) | Tool, size | Planned |
|---|---|---|---|---|---|
| 1 | patch-skiff | 16.4 | one narrow boat, eggshell-like plate floor, split logs lashed both sides, short single-log mast, cloak-sized sail, singed grey strip at the bow | pro 344×192 | 10 |
| 2 | name-barque | 3.1 tier 4 | deep dark hull wound in hundreds of strips, three masts and sails, stern cabin, amber glass lanterns, figurehead | pro 344×192 | 10 |
| 3 | shell-raft | 16.4 | low flat raft of curved pale eggshell-like plates lashed with rope, no mast, no sail | pixen 384×216 | 1 |
| 4 | lettered-sloop | 3.1 tier 2 | real dark hull, glowing amber seams, neat rows of strips, one mast and sail, small figurehead | pixen 384×216 | 1 |
| 5 | scribe-ketch | 3.1 tier 3 | two masts, strips with tiny stitches, nets, a salvage hook, figurehead with two painted eyes | pixen 384×216 | 1 |
| 6 | tevah | 3.1 tier 5 | huge ark-like long hull, barn-roof deck, whole hull in one long strip, three masts | pixen 384×216 | 1 |
| 7 | seal-ship | 3.1 Fleet of the Seal | broad bitumen-black ship, high stepped stern like a ziggurat, bronze ram, a bronze-banded stone cylinder as tall as the mast at the bow | pixen 384×216 | 1 |
| 8 | unwritten-hull | 3.1 | stripped grey ship, patched mismatched cloth, ragged sail, chains and a chained dark carved figure on deck | pixen 384×216 | 1 |
| 9 | figurehead | 3.1 | dark carved wood bust, grain, two painted white eyes | pixen 128×128 transparent | 1 |
| 10 | veil-strip | 16.4 first Veil strip | a torn strip of singed grey hooded-cloak cloth with rows of tiny plain stitches | pixen 128×128 transparent | 1 |
| 11 | hookblade | 16.5 | short curved blade, hook on its back, wrapped hilt, cord coil at the pommel | pixen 128×128 transparent | 1 |
| 12 | sling | 16.5 | leather sling with two cords, a pouch of round clay pellets | pixen 128×128 transparent | 1 |
| 13 | keelmaul | 16.5 | maul, long haft, head of curved ship's keel timber banded in iron | pixen 128×128 transparent | 1 |
| 14-16 | hookblade, sling, keelmaul in hands | 16.5 + 5 | a clay statue person holding it | pixen 192×192 transparent | 3 |
| 17 | pieces-field | 16.8 Field | clay channels between furrows, seed jars on a plank, threshing floor with chaff | pixen 384×216 | 1 |
| 18 | pieces-lumber | 16.8 Lumber camp | chopping block with an axe, drying rack, saw-horse | pixen 384×216 | 1 |
| 19 | pieces-quarry | 16.8 Quarry | shaduf hoist, sieve, sledge with a black block | pixen 384×216 | 1 |
| 20 | pieces-forge | 16.8 Forge | anvil, quench trough with steam, pot bellows | pixen 384×216 | 1 |

Cut first if the budget stops: shots 17-20, then 14-16, then 8, 10.

## What the text does not settle

- Reading-boats, tenders, cutters, tithe-barges: no shape beyond "slow, wide barge" and "tender"; not drawn.
- The Veil strips on the Tevah, the hull's "one long sentence": drawn as one long strip with stitching, no letters.
- The Sling's pouch and the Keelmaul's head size; taken from the concept drawing.
- Where the upgrade pieces stand relative to a plot's buildings and what a holding's ground looks like.

## Results

22 shot pictures made from 20 planned shots (two in-hands retakes); 22 paid calls, **40 generations** (20 for the two `create_image_pro`, 20 for `create_image_pixen`). Balance 962 at the start; others spent on the account meanwhile. Every call, job id and verdict: `manifest.json`. Board: `contact.png`. The retakes (sling and keelmaul in hands, seed 416, "statue made of grey unfired clay") used the reserve; no budget was left for more.

Counts after the #428 rule (a picture that contradicts the text is `do not place`; a missing detail is check before use): 25 pictures (22 + 3 retakes), **9 keep, 7 check before use, 9 do not place**.

- **Keep (9):** patch-skiff (pro), shell-raft, scribe-ketch, veil-strip, keelmaul, hookblade in hands, keelmaul in hands (b), pieces-lumber, pieces-quarry.
- **Check before use (7):** lettered-sloop (a European triangular sail), hookblade alone (hook only a notch), sling alone (cradle on a cord loop), sling in hands (b) (no sling held), pieces-field (swirl marks on the jar lids and the floor), tevah retake (square rig, cropped masts), seal-ship retake (stern rails more galleon than ziggurat).
- **Do not place (9):** name-barque (pro, first try) and its retake (a European galleon), tevah (pixen: a galleon, not an ark), seal-ship (pixen: a black pyramid amidships and a chimney), unwritten-hull (a funnel and a wheelhouse like a steam tug), figurehead (a living woman's face), pieces-forge (cauldrons for pots, no anvil), `sling-in-hands-a` and `keelmaul-in-hands-a` (ordinary tan-skinned people, not clay). No picture carries script; the notches on the lumber plank are plain strokes.
- Ships: the pro tool kept the patch-skiff's shape; pixen with "one ... only" at 384×216 gave a single ship every time but with European rigging.
- "Full figure" at 192 px came out as bust and half-length figures, not full figures.

**What the text did not say enough to draw:** the Tevah's shape beyond "great ship" and "one long sentence"; the seal-ship's stepped stern's size; how a sling looks when not in use; the Name-barque's hull beyond "deep"; the figurehead (what it depicts); what the upgrade pieces' surroundings are; tenders, cutters, tithe-barges and reading-boats not drawn.


## Retakes (#428, session 2026-12-14-1415)

Wording changed, not the seed (see `book-retakes.md`). Raw 1x files in `art/raw/book/ships-and-weapons/`, entries under `retakes_428` in its manifest; the board of all retakes is `art/raw/book/retakes/contact.png`.

| File | Tool, generations | Prompt (changed part) | Verdict | Placement |
|---|---|---|---|---|
| `tevah-pro-344x192-b-retake.png` | create_image_pro, 10 | one huge long ship only, side view: very long deep dark hull like a floating barn, a steep peaked barn-roof over the whole deck, the entire hull wound bow to stern in one pale cloth strip, three tall masts, plain pale sails, amber lanterns; in a level floor of pale cream and lavender mist | Good: one ship, long dark hull with a barn-roof deck, the hull wound in one long pale strip, three masts, amber lights, pale mist floor. Still a three-masted square-rigger rig and cropped at the top of the masts. | check before use (square rig, cropped masts) |

### Round 2 (#428)

| File | Tool, generations | Prompt (changed part) | Verdict | Placement |
|---|---|---|---|---|
| `seal-ship-pro-344x192-b-retake.png` | create_image_pro, 10 | one broad black ship only, small in the frame; bitumen-black hull, high stern stepped like a ziggurat, bronze ram, one mast, one pale sail, a tall bronze-banded stone cylinder as tall as the mast at the bow; level mist floor | Good: one broad black ship, whole in the frame, a bronze ram, a bronze-banded stone cylinder upright at the bow, one pale sail, terraced stern rails, mist floor. The stern is galleon-like rails more than a ziggurat; one mast with square-ish sail. | check before use (stern rails more galleon than ziggurat) |
| `name-barque-pro-344x192-b-retake.png` | create_image_pro, 10 | one large deep dark ship, small in the frame so all three masts fit; hull wound in hundreds of pale strips, three masts, stern cabin with amber lanterns, carved dark prow figure with rope legs | Masts and sails all inside the frame, mist floor, amber lanterns at the stern. Fails: a European three-masted galleon with a bowsprit; the hull strips are not visible; the figure is a red smear. | do not place (a European galleon) |
