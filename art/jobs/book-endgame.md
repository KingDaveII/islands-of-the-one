# Art job book-endgame: the Tellings and the tear, as a picture story

Book art (#418, session 2026-12-14-1415, ART DIRECTION). Raw PixelLab results, nothing cleaned, in `art/raw/book/endgame/` (`manifest.json` every call). Tools and wording follow `art/jobs/book-art-costs.md`. Limit: 40 generations (producer's brief; the issue says 55): 3 pro (30) + 10 pixen.

Sources: `docs/design-book/lore-and-setting.md` (L) 13.1 The last Suture, 13.2 The Telling arc, 11.3.

**Wording.** The One is never drawn. Nothing reads as writing: "alephs" are drawn as beads and points of light. The Eclipse is "one vast dark rounded shape with a thin ring of light" (no bird or wing words). Kindled: "grey unfired clay statue people", said per figure. Mended half = calm, clean, brass-gold glass; Kept-Apart half = raw, jagged, wild orange glass. Pro = `create_image_pro` 344x192, `no_background=false`, 28-colour palette; pixen = `create_image_pixen` `no_background=false`, `view="side"`, `detail="highly detailed"`.

## Shot table (ordered by how much the shot helps a reader)

| # | Shot | Source | Prompt (short; full text in manifest) | Tool, size | Made | Charged | Files |
|---|---|---|---|---|---|---|---|
| 1 | tear-pro | L 13.2 step 3 | level pale floor torn along a straight line, calm brass half and raw half, threads still across | pro 344x192 | 1 | 10 | tear-pro-344x192 |
| 2 | last-suture-pro | L 13.1 | thread of amber beads joining two islands with pillars, kneeling clay people | pro 344x192 | 1 | 10 | last-suture-pro-344x192 |
| 3 | new-telling-pro | L 13.2 step 6 | shell raft, three clay people, torn island ahead | pro 344x192 | 1 | 10 | new-telling-pro-344x192 |
| 4 | omen-pixen | L 13.2 step 1 | vast dark rounded shape with ring of light over a stepped city | pixen 384x216 | 2 (a, b) | 2 | omen-pixen-384x216 |
| 5 | hush-pixen | L 13.2 step 2 | the Hollow dimmed, people standing still | pixen 384x216 | 1 (a) | 1 | hush-pixen-384x216 |
| 6 | mending-pixen | L 13.2 step 2 | people set sealed glass along a line | pixen 384x216 | 2 (a, b) | 2 | mending-pixen-384x216 |
| 7 | keeping-apart-pixen | L 13.2 step 2 | raiders and scribes lay stitches along the line | pixen 384x216 | 2 (a, b) | 2 | keeping-apart-pixen-384x216 |
| 8 | seam-city-pixen | L 13.2 step 4 | a stepped city straddling the crack, quay on each side | pixen 384x216 | 2 (a, b) | 2 | seam-city-pixen-384x216 |

## Results
Charged 39 of 40 (3 pro = 30, 9 pixen = 9). Shots made 8 of 8 (all three pro, five pixen; omen, mending, keeping-apart, seam-city two candidates). Board `art/raw/book/endgame/contact.png`; every call in `manifest.json`. No lettering seen.
Best: tear-pro (the pro tool held the pale floor, the straight tear, brass against raw orange), last-suture-pro (two clay people, a thread of beads, a point of light), hush-pixen (silent crowd under bells), mending-pixen b.
Counts after the #428 rule (a picture that contradicts the text is `do not place`): 12 pictures, **5 usable, 4 check before use, 3 do not place**.
Do not place (3): omen a (a planet with a sun and clouds, no ring of light), keeping-apart a (the pale figures are drawn with faces), seam-city a (a battlemented citadel and a violet river, not a crack). Check before use (4): last-suture (two figures, not four), mending a/b (four figures, not five; old faces), hush (dark faces). Usable (5): tear, new-telling, omen b, keeping-apart b, seam-city b. The One is not drawn anywhere.
For LORE: what the Eclipse looks like seen from below (the text says only a crossing shape); what the Mended and Kept-Apart halves look like on the ground; how a "stitch" is laid (drawn as shards and stakes); what the epilogue mirror and the Shamur look like (not drawn).
