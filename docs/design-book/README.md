# Game Design Book (imported copy)

A copy of the Game Design Book, exported tab by tab on 2026-12-06 from
https://claude.ai/code/artifact/f0ab4f79-2543-4f82-aac4-6df69cc8f8bf. Until that doc is frozen it
is still the source of truth, and `CLAUDE.md`'s "Design references" rule is unchanged.

| File | Tab | Doc revision | Bytes exported |
| --- | --- | --- | --- |
| [game-design.md](game-design.md) | Game design | 425 | 103,371 |
| [workstreams.md](workstreams.md) | Workstreams | 242 | 146,971 |
| [engineering.md](engineering.md) | Engineering | 65 | 95,200 |
| [lore-and-setting.md](lore-and-setting.md) | Lore & setting | 216 | 269,987 |
| [art-direction-and-visual-briefs.md](art-direction-and-visual-briefs.md) | Art direction & visual briefs | 185 | 106,232 |
| [operations.md](operations.md) | Operations | 14 | 14,357 |

## How the copy was made

Each tab was exported as markdown by the doc's own export, decoded and written to disk by script.
Nobody retyped or summarised the text. The files are not formatted by Prettier
(`.prettierignore`), so they stay as exported.

## What differs from the doc

1. **Banned names.** The doc spells the banned names where it states the ban. This repo never
   spells them (`docs/design/glossary.md`, `packages/shared/test/names.test.ts`), so 19 lines say
   "the four-letter name" or "the title read in its place" instead. Nothing else in those lines
   changed:
   - `workstreams.md`: lines 13, 378, 401, 408, 411
   - `lore-and-setting.md`: lines 11, 540
   - `art-direction-and-visual-briefs.md`: lines 12, 106, 122, 132, 172, 195, 232, 251, 290, 398,
     408, 954
2. **Pictures are files in `media/`.** The doc's 78 pictures (63 in the art tab, 15 in the lore
   tab; 64 different files, since the lore tab reuses 14 from the art tab) were downloaded from
   the doc and each put back at its own caption. The two animated GIFs and the other files the doc
   stores but shows on no tab are not copied.
3. **Chips are plain text.** Status dropdowns, date chips, mentions and links to other tabs appear
   as their text.
4. **Comment threads** on the doc are not exported.
