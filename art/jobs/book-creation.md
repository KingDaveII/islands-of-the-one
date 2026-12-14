# Art job book-creation: the Creation as the Scattered tell it, as a picture story

Book art (#400, session 2026-12-14-1145, ART DIRECTION). Raw PixelLab results in `art/raw/book/creation/` (`contact.png`, `manifest.json`). Tools and wording follow `art/jobs/book-art-costs.md`. Budget 40 generations (the producer's brief; the issue says 55).

Source: `docs/design-book/lore-and-setting.md` -> "1. The Creation, as the Scattered tell it" (the Recital) and "2.1 The Fountain of Bowls". The text does not say how the One may be shown, so the One is never drawn: only its acts and their results. The Firstborn Form is "a shape like ours, only vast ... eyes like dawns" (drawn as a figure of pale light, "dawn" not used in prompts).

Parameters: pixen `no_background=false`, `view="side"`, `detail="highly detailed"`, 640x360 (no main subject) or 384x216 (one subject). Pro 344x192 with the 28-colour palette of the costs file. The look across panels: pale cream and lavender light, dark indigo where the hollow is deep, one hand.

## Shot table (ordered by how much the shot helps a reader)

| # | Shot | Source | Prompt | Tool, size | Planned | Charged | Files |
|---|---|---|---|---|---|---|---|
| 1 | fountain-of-bowls | L 2.1 | story panel, front view, the Fountain: at the top one vast human-shaped figure of pale light with two streams of light pouring down from its eyes; below it ten wide shallow round basins hung one beneath another in three columns, the highest at the top centre, the lowest at the bottom centre, each basin brim-full and overflowing in thin threads of light into the ones below; dark indigo emptiness behind. No text, no letters. | create_image_pro 344x192, palette | 10 | | |
| 2 | bowls-break | L 1 | story panel: a column of wide round basins of pale light-filled clay, the upper ones whole, the lower ones split by long cracks, pieces falling away, most of the light streaming upward out of the cracks in bright cream bands, dark indigo emptiness behind. No text, no letters. | create_image_pro 344x192, palette | 10 | | |
| 3 | nothing-but-the-one | L 1 | an even field of soft warm cream-white light filling the whole picture edge to edge, with no shape, no horizon and no object in it. No text, no letters. | pixen 640x360 x2 | 2 | | |
| 4 | breath-drawn-in | L 1 | the light of a bright cream-white field drawing inward toward the edges of the picture, leaving at the centre a widening round empty hollow of pale lavender haze. No text, no letters. | pixen 640x360 x2 | 2 | | |
| 5 | the-hollow | L 1 | a smooth level floor of softly glowing pale cream and lavender mist, empty, with an even cream-white band along the far straight horizon; nothing else. No text, no letters. | pixen 640x360 x2 | 2 | | |
| 6 | thread-of-light | L 1 | one single thin straight thread of bright cream light falling from the top of the picture down onto a smooth level floor of pale cream and lavender mist. No text, no letters. | pixen 640x360 x2 | 2 | | |
| 7 | the-form | L 1 | one vast human-shaped figure made of translucent pale cream light standing on a smooth level floor of lavender mist, head high in the picture, light streaming from its eyes. No text, no letters. | pixen 384x216 x2 | 2 | | |
| 8 | shards-fall | L 1 | pieces of broken pale clay bowls, some as large as hills, falling through lavender haze trailing cream light, a bright band of light rising from them. No text, no letters. | pixen 640x360 x2 | 2 | | |
| 9 | the-islands | L 1 | scattered rough islands of dark rock drifting apart over a smooth level floor of softly glowing pale cream and lavender mist, small warm lights on them; far straight band of cream-white horizon. No text, no letters. | pixen 640x360 x2 | 2 | | |

Planned 34; 6 for retakes.

## Results

Shots planned 9; made 9 (17 pictures, 35 generations: 2 pro = 20, 15 pixen = 15). Balance 1441 before (account-wide; other tasks spent meanwhile). Contact sheet `art/raw/book/creation/contact.png`; every verdict and the placement field per file in `manifest.json`.

Best: `the-islands-pixen-640x360-b` (the result), `shards-fall-pixen-640x360-a` (the Breaking), `fountain-of-bowls-pro-palette-344x192-a` (the Fountain); also `the-form-...-a`, `thread-of-light-...-384x216-b`, `the-hollow-...-b`, `bowls-break-pro-...-a`.

Do not place: nothing-but-the-one-a (two suns), breath-drawn-in a/b/c (stone tunnels, wells, scribbles), the-hollow-a (cobblestones), thread-of-light 640x360-a (doubled). `breath-drawn-in ...384x216-d` is weak but ok. No lettering seen in any picture; the scribble strokes of breath-b are not letter shapes but are kept out anyway.

What the tools did: pixen cannot draw an empty abstract field ("the One everywhere", "the breath drawn in") and fills it with stone, wells or doubles; the word "floor" gives paving. Pro handles diagrams (Fountain). Slots were full all session (other tasks), most submits retried several times.

What the text did not say enough (for LORE): how the One may be shown (not stated; no figure drawn for it); how the Firstborn Form looks (body, clothing, size, whether made of light); how the Bowls look (clay, metal, size, shape); the colour of the Thread; whether the Bowls break one by one or at once.

Also do not place: `shards-fall-pixen-640x360-b` (the light pours down; the text says it fled upward); the Best pick for the Breaking stays `-a`.
