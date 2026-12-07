# Old Letters

The Old Letters are the Hebrew alphabet as the game uses it: for Writ Names, route waymarks and
Veils. This file is the spec for the letter sheet, the rules of the safe-letters filter and how to
call it. Terms: [`glossary.md`](glossary.md); colors: [`readability.md`](readability.md).

## 1. The letter sheet

`packages/shared/assets/old-letters-8px.png` with `old-letters.json` next to it.

- **196 × 8 px**: one row of 28 cells, 7 px each: the 27 in the JSON's `chars` order (the 22 letters
  alef to tav, then the five final forms: final kaf, mem, nun, pe, tsadi), then the **divider**.
- **The divider** (`divider` in the JSON: `char` `·`, `cell` 27, `width` 1, `row` 4; Lore §4.5,
  ART 2026-10-18): a single dot at mid-height that stands between a plot sentence's two words and at
  both joins of the plot seal's ring. It is not a letter: it is not in `chars`, and the filter and
  `letterPositions` never see it. Between two words it takes the word space's place, a `gap` either
  side, so the dot sits in the middle of the 3 px space; it is tinted like the letters around it.
  In code it is `PLOT_DIVIDER` (the JSON's `char`, which `shapeLetters` treats as a word break) with
  `DIVIDER_CELL`, `DIVIDER_WIDTH` and `DIVIDER_ROW`; `shapeLetters` answers the `dividers` it placed
  (`x`, `cell`, `width`, centred in the word space) and the client's `rasterize` stamps the cell: the one
  place the glyph is drawn from, so ART's sheet replaced MAIN's one-pixel placeholder with no other change.
- Glyphs are **white on transparent** (tint them for states), start at **column 0** of their cell,
  and `widths` gives each one's ink width (2–6 px; proportional).
- **Rows 0–1 ascender** (lamed), **2–6 body** (5 rows), **7 descender** (qof and the descending
  final forms).
- `gap` (1 px) between letters of a word, `space` (3 px) between words. `finals` maps a letter to
  its final form.
- The current glyphs were drawn in-repo as placeholders to this spec; the design system's sheet
  replaces the PNG (same JSON) when it lands.

`packages/shared/test/old-letters.test.ts` checks the PNG against the JSON (size, order, ink
widths, column 0, white on transparent, the divider's one dot).

### Drawing a string

`@iot/shared` exports the data and the layout; the client draws.

- `shapeLetters(text)` (shared, pure): lays the string out **right to left** (the first letter at
  the right edge), applies the final form to the last letter of every word, folds typed final
  forms mid-word to the base letter, skips niqqud and anything not on the sheet. Returns the width
  and one placement (`cell`, `x`, `width`, `index`) per letter.
- `apps/client/src/render/letters.ts`: `loadLetterSheet()` reads the PNG's pixels once;
  `drawLetters(ctx, sheet, text, x, y, { scale, state, states })` stamps the glyphs onto a 2D
  canvas on whole pixels; `plotLetters(g, ...)` does the same onto a Phaser Graphics (the HUD, the
  Writ panel, the Name screen's tablet); `rasterize(...)` is the same without a canvas (tests,
  Phaser textures).
- **Letter states** for the Writ, one color each, all palette tokens: `lit` (`hollow-light`),
  `dim` (`hollow-dusk`), `dark` (`hollow-below`), `ember` (`spark-ember`), `gold` (`choir-gold`: a full Writ,
  every letter steady, ART 2026-10-18). `states[i]` is the
  state of letter `i` (spaces not counted); `state` is the default for the rest.
- The F3 debug overlay shows the demo: emet and a sample Name in every state; in the dark row
  only the aleph is dark, so emet reads as met.

## 2. The safe-letters filter

`packages/shared/src/safe-letters.ts`, importable as `@iot/shared` or `@iot/shared/safe-letters`.
Pure, no dependencies, same code on server and client.

```ts
import { isSafe, isSafePositions, NAME_REFUSED } from '@iot/shared';

isSafe(text); // { ok: true } | { ok: false, reason }
isSafe(text, { strict: true }); // generated or chosen Names
isSafePositions([0, 12, 21], { strict: true }); // a run of alphabet positions (the sim)
```

Reasons: `name-hebrew`, `name-latin`, `strict-pair` (strict only), `offensive`.

It rejects any text that contains the Hebrew name of God (the four-letter name or the title read
in its place; see the glossary's banned names), in these forms:

- **Old Letters**, in the written order and reversed, with or without final forms, niqqud and
  spaces, and across spaces and line breaks. The text is reduced to its letters first (final forms
  folded to base letters, marks and everything else dropped), then searched.
- **Latin transliterations and look-alike spellings**, case-insensitive, written and reversed,
  across spaces and punctuation, after the **Choir hand** normalization: accents removed,
  lowercase, J/Y → I, V/W → U, K → C, letters only.
- **Strict mode** also rejects the **strict pairs** anywhere, across spaces too: **yod-he** in either
  order, and **yod-yod** (two yods side by side, the scribal stand-in for the banned name; LORE
  2026-10-15, Lore §4.5's "doors"). Generated and player-chosen Names use it. §4's hearing already
  keeps them apart in a heard Name; the filter also catches them in a Name typed in the Old Letters.
- **The divider, and plot sentences** (LORE 2026-10-18: "A plot sentence is not a Name, and it isn't cut
  as one"): a plot sentence ([holding.md](holding.md) §11) is two word tiles with the divider between
  them. Each tile passes the **strict** filter on its own (checked when `words.json` loads); the whole
  sentence, read across the divider and in both orders (Ground then Virtue, Virtue then Ground), passes
  the **ordinary** filter when it is confirmed, so the banned name and title can never be put together
  from tiles. "The divider closes the door": yod and he may meet across it, so אדמה · ישן is sealed as it
  stands. The rule is one function, `plotSentenceSafe(ground, virtue)` in `packages/shared/src/plots.ts`;
  Names keep the strict rule, and the same letters typed as a Name are still refused.
- The **offensive-word hook** sits behind the same function (lists empty for now).

The banned runs live in one data file, `packages/shared/data/safe-letters.json`, as **alphabet
positions**: Old Letters 0 = alef .. 21 = tav; Latin a = 0 .. z = 25 of the Choir-hand form. They
are never spelled out anywhere in the repo; the test fixture builds them from positions too, and
`packages/shared/test/names.test.ts` fails the build if a spelled-out form appears in any file.

## 3. Names

- A generated Writ Name (the sim's) is 2–5 Old Letters (`packages/shared/data/names.json`).
- **Generated Names**: `generateName(rng, rules)` in `packages/sim` draws a seeded run of
  positions and redraws until `rules.safe` accepts it. `rules.safe` is the strict filter,
  `(p) => isSafePositions(p, { strict: true }).ok`; the generator cannot run without it.
- **The island's Name** (M2 Task 4a) is typed in any language the fonts can draw and heard into the
  Old Letters by §4: `validateIslandName(input)` in `packages/shared/src/writ.ts` takes untrusted
  input, applies the typed-name rules (`validateTypedName`, [accounts.md](accounts.md)), hears the
  letters and checks them with the strict filter; it returns the Name and its letters, or a refusal
  with the in-world line, `NAME_REFUSED`: "The Writ won't take that name. Try another." (a Name the
  fonts can't draw keeps `NAME_NOT_DRAWABLE`). The old `validateName` (2–5 typed Old Letters) is
  retired: nothing called it.
- Every generator or input that produces letter sequences goes through the filter and has a test
  for it. The test room's display names do too (`isSafe`, non-strict).

## 4. Hearing a Name

A typed Name is cut into the Old Letters **as it sounds, not as it is spelled**: LORE's rules
(book: Lore §4.5), fixed by the reference script
[`reference/old-letters-transliteration.py`](reference/old-letters-transliteration.py) and ported
to [`packages/shared/src/hear-name.ts`](../../packages/shared/src/hear-name.ts), `hearName(typed,
lineLetters)`: base letters, words separated by spaces (`shapeLetters` adds the final forms when
drawing); the same input gives the same letters every time. The tables are data in the module
(`CONSONANTS`, `VOWEL_UNITS`, `INITIAL`, `MEDIAL`, `FINAL`, `LATIN_FOLD`), not `if` chains.

1. Start from the Name as the account rules store it (NFC, trimmed, spaces collapsed). Old Letters
   typed into a Name are kept as typed (the fonts can't draw them yet, so the validator refuses
   them for now). Other scripts are romanized first once the fonts can draw them; until then only
   Latin reaches step 2.
2. Fold: lowercase; ß → ss, æ → ae, œ → oe, ø → o, å → o, ð and þ → th, ñ → ny, ç → s, ý and ÿ
   → y; then strip the remaining accents.
3. Split into words at spaces and hyphens; drop every other non-letter. Inside a word a doubled
   consonant counts once, and a final h after a vowel is silent (Sarah, Noah).
4. Read each word left to right, longest match first, into consonants (table A) and vowels (table
   B). y and w are consonants before a vowel and vowels otherwise, and w is a vowel only right
   after another vowel. A vowel pair ending in y or w breaks before a vowel (in Maya the y is a
   consonant). c is samekh before e, i or y, and qof otherwise.
5. Write each vowel by where it stands in its word: first, inside or last (table B). A word that
   is a single vowel takes the "first" column.
6. Two identical letters side by side merge into one when either came from a vowel.
7. **Close the doors**, across the whole Name, ignoring spaces: where yod touches he, drop the yod
   if it came from a vowel; otherwise, if the he came from a vowel, cut it as alef; otherwise cut
   the he as het. Where yod touches yod, drop the one that came from a vowel. Repeat until no door
   is open. No result ever contains the strict pair.
8. **The lean hand:** if the Name has more letters than a Writ line holds (`lineLetters` in
   writ.json, 12), drop the letters that came from inside vowels (yod and vav, never a word's first
   or last letter), last word first and from the end of each word, until it fits; then close the
   doors again. A Name that still doesn't fit is the layout's problem: the face widens.
9. A Name left with one letter gets an alef in front of it.
10. Final forms at the end of every word: `shapeLetters`.
11. The result passes the safe-letters filter, strict (`validateIslandName`): a Name that happens
    to sound like a banned run is refused.

Where the script and the written rules disagree, the script wins, with two exceptions that read as
accidents (both flagged in the PR of M2 Task 4a): the script has no row for a hard c and drops it
("Cora" → "ora"), and a Python quirk reads a word-final c as samekh; the port follows rule 4 (qof)
in both. `packages/shared/test/hear-name.test.ts` holds LORE's worked examples (Ash אש, Tide טידה,
Maya מיא, Hyacinth חיסינת, Black Rock בלק רוק, Morningstar Rest מורננגסטר רסט in the lean hand…),
the doors and the filter over thousands of generated names, the lean hand, the single letter and
typed Old Letters.

## 5. Sigils

A sealed plot sentence is drawn as a **sigil** (LORE §4.5 "Drawing a sigil"; `packages/shared/src/sigil.ts`,
pure, the square in `packages/shared/data/sigil.json`): each letter reduced to its root 1–9 (aleph 1 … tet
9, yod 10 → 1 … qof 100 → 1; a final form counts as its base letter; the values 500–900 are never used),
each root found in its chamber on Saturn's 3 × 3 square as Agrippa prints it (`[[4, 9, 2], [3, 5, 7],
[8, 1, 6]]`), and one unbroken line drawn through them in writing order, Ground then Virtue: a small
circle where the sentence begins, a bar where it ends, a loop for a repeated letter, a short hook for two
different letters in the same chamber. The divider has no number and doesn't break the line. `sigilPath`
answers the cells and marks as data; the line's style by element (earth heavy and straight, water a long
wave, fire jagged, air thin and broken) is passed through, earth alone drawn in M2. See
[holding.md](holding.md) §11.
