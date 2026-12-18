# M2 UI kit

ART DIRECTION, 2026-12-09 (issue #157). Source: GAME DESIGN's "M2 screens (for the UI kit)" (`docs/design-book/game-design.md`, Holding & village) and the components in this folder. Audited against `apps/client/src` the same day.

## What the kit is

The M2 screens are built from a small set of parts. Every part exists twice: as a DOM reference component here (`components/`, what mockups match) and as a code drawing in the client (`apps/client/src/render/ui.ts`, `button.ts`, `holdingHud.ts`), drawn from palette tokens with no image. The kit therefore asks for no new generated frame art: a `Panel`, `Button` or slot is a rule (1 px `ui-outline`, chamfered corners, `ui-bevel`, `shadow-drop`, `ui-rim` at the corners), not a picture. PixelLab is used only for what is a picture: icons (16 px), portraits (64 px) and the Writ and seal marks. This session spent no generations.

Rules every screen follows (design system README is the full text): UI grid 480x270; HUD inset gp-8 from the edge, gp-6 between clusters; `plain` panels for HUD clusters, full `Panel` for screens; text only as BitmapText (Silkscreen labels and numbers, Tiny5 sentences); `ui-ink` on `ui-panel`, `ui-ink-muted` for lore under a rim divider; ember means running out, glow means advantage; no alpha fades (blink out), no emoji, no exclamation marks; rarity as pips plus a Hebrew numeral, never a tint.

## Parts

| Part | Reference | Built in client | Used by |
| --- | --- | --- | --- |
| Panel (tablet, plain variant, dither when a body is behind) | `Panel` | `panel()` in `render/ui.ts` | every screen |
| Button (rest, hover, focus, disabled, pressed) | `Button` | `button()` in `render/button.ts` | every panel's actions |
| Inventory slot (16 px icon, count, focus) | `InventorySlot` | `InventoryScene` cells | pack, store, rack |
| Tooltip (name, kind line, numbers, From, lore under divider) | `Tooltip` | `tooltipLines`, `drawTip` | items, Words rows, the Writ chip |
| Writ face (emet, Name letters lit, flickering, dark; chip) | `WritBar`, `Inscription`, `Sigil` | `holdingHud.ts`, `writPanel.ts`, `letters.ts` | HUD, Writ panel |
| Progress ring and XP bar | `Ring`, `XpBar` | `holdingHud.ts` (7 px ring, 66x2 bar) | active-action chip |
| Prompt (glyph, verb, name) | `Prompt` | `HintRow` | interact prompt |
| Toast (glyph and one line) | `Toast` | `ui/toasts.ts`, `packages/shared/assets/toast-glyphs-12px.png` | toast strip |
| Rim divider, tier pips | `Tooltip`, `InventorySlot` | `divider()`, `tierPips()` | cards, tooltips |
| Controller, key, touch glyphs | `assets/Icons` | `controller-glyphs`, `touch-glyphs` | prompts, hints, touch layer |
| Item icons, 16 px | `assets/Icons` | `item-icons-16px.png` (9 cells) | slots, panels |

Button states for the kit: rest `ui-panel` face with `ui-outline`; hover lit bevel; focus outline in `ui-focus` (pad and keys); disabled sunken with `ui-ink-muted` and a tooltip saying why (the Writ panel's "Too much for your Writ now" and "A sliver fits in about 4 h"); pressed face 1 px lower. Panel and button are one visual family on every screen; a screen adds no new frame.

## Screen by screen

Status: built = shipped in the client and matches the list; partial = shipped with a named difference; open = not built.

| Screen | Made of | Status | Notes and gaps (numbers refer to the gap list below) |
| --- | --- | --- | --- |
| Holding HUD | plain panels, Writ block (Name as typed plus letters, chip), purse with spark icon, active-action chip (icon, skill and level, ring, XP bar), pack button with fill, toast strip, `Prompt` | partial | Chip icon is the station's initials (G1). Menu gear is drawn only by the touch layer; keyboard and pad use Esc and Options by design, but the list asks for a gear top right on every device (G2). |
| Inventory | two panes, tabs (all, materials, Sparkglass, consumables, lore objects, Words), purse and glass totals, Q and F slots, `InventorySlot` | partial | No sort (G3). Q and F slots draw sunken and take nothing until a consumable exists (G4, waits on the Ration, task #167). Icons exist for the 9 M2 items only (G5). |
| Item tooltip | `Tooltip` | built | Rarity pips wait for gear, as the list says. |
| Writ panel | Writ face, rim line, charge words, state line, lines with plots, next-line needs, glass rows with FEED ONE, gin row with count and FEED n, FILL | built | Scribing the next line is "later, at the Writing desk" (M3); the panel shows the needs greyed. |
| Weapon rack | rows with name, card, kit, CHOSEN or CHOOSE, greyed "needs a smith" | built | The weapon rows need 16 px icons: Hookblade, Sling, Keelmaul (G5). Hung weapons hang on the rack (#256 7b6875f). |
| Plot sentence | ring with Ground and Virtue slots, tile lists with meaning and element colour, preview with sigil, cost, station level and pieces | built | Slot ring is drawn by code; no frame art needed. The plot-looks sheet is hooked up (#254 4584aaf + c47bd2b, 2x for cairn, dash and clay tile). |
| Station basket | name and level, two labelled rate lines, basket picture and count, next-item time, "You:" highlight, skill and XP, buttons | built | Basket picture uses the station prop; per-item pile art is a later polish (G6). |
| While you were away | up to six lines in the fixed order, Writ line last | built | None. |
| Toasts | `Toast`, five kinds, glyph 12 px | built | None. |
| Creation | three steps, back button, four Remembrance cards, clay swatches with tooltip, turning figure, typed Name | partial | RANDOM button and focus row on the Appearance step (G7, #246 626c92d; R on keyboard, Square on pad). Hair and build wait on sprites, as the list says. |
| Build mode | side list with picture, materials against store, needs, effect; ring and ghost in the world (green and red) | built | Piece pictures reuse the piece sheets. |

## Name screen letter picker (pad)

ART DIRECTION, 2026-12-17 (issue #478, for the client task #479). Spec: `docs/design-book/game-design.md` → Controls → Name screen; this section only draws it. Pictures (1x, UI grid 480x270; `-3x` copies are for looking only): `assets/name-picker-page1.png` (capitals, cursor on a letter), `assets/name-picker-page3.png` (third group, cursor on CONFIRM), `assets/name-picker-parts.png` (every state). Drawn by `art/clean/name-picker/mock.py` from palette tokens, the two bitmap fonts and the controller glyph sheet; no image asset is needed in the client. **Every word in the pictures (counter "7/24", hints, tab labels, SPACE, DEL, OK, CONFIRM, NAME) is final as built: LORE ruled them on 2026-12-18 (#481, Lore section 16).** No alpha anywhere; no signal colour (`spark-glow` is the dodge trail, so "just picked" does not use it).

- **Grid: 13 columns, and the third group fits one page.** The set is 52 ASCII letters + 65 others (ª µ º and À to ÿ without × and ÷) + space, hyphen, apostrophe. 13 columns gives 2 rows for capitals, 2 for small letters and exactly 5 rows (65) for the third group, plus one row of controls: 3 rows on pages 1 and 2, 6 on page 3 (84 px). The client lays out by `ceil(n / 13)`, never by the number 65. Cell pitch 16 x 14 px (cell 15 x 13, 1 px gap); the grid is 208 px wide. Ten columns would need 7 rows for the third group (105 px) and does not leave room for the field, tabs, CONFIRM and two hint lines under 270 px with the figure panel; 13 does, with about 32 px spare on page 3 (CONFIRM ends at y 180, the hint rule is at y 212; measured on the mock 2026-12-18, the first count of 50 was wrong). Page 3 is the tightest, so nothing may be added between the grid and the hints without moving the hints.
- **Control row** (last row of each page): SPACE 5 columns, hyphen 1, apostrophe 1, DEL 3, OK 3 (13 in all). Control keys have a lighter face (`hollow-below`) than letters (`hollow-deep`), so the row reads as a different kind of key; DEL and SPACE labels are Silkscreen, letters Tiny5 (Silkscreen draws no small letters).
- **Cell states.** Normal: `hollow-deep` face, 1 px `dream-night` outline with chamfered corners, a `hollow-below` top edge, `hollow-light` letter. Cursor: `hollow-dusk` face, `hollow-deep` letter, 1 px `spark-amber` outline (the kit's focus colour; the face change means it is not colour alone). Just picked: `hollow-light` face, `hollow-deep` letter 1 px lower, the amber outline kept, held 120 ms (7 ticks) and then the cursor look; in one frame, no fade. The cursor on a control key is the same recipe.
- **Page tabs.** A row of 12 px: L1 glyph (`ps_l1`), three tabs of 58 px, R1 glyph (`ps_r1`), 208 px in all. Labels `ABC`, `abc` and `ÀÉÑ` (Tiny5). Active tab: `hollow-below` face, `hollow-light` label and a 2 px `spark-amber` underline; the others `hollow-deep` face, `hollow-dusk` label. The glyphs come from the controller glyph sheet, tinted `ui-ink`.
- **Field.** 208 x 18 px below the NAME label: the text typed so far in Tiny5, then a block cursor of 5 x 9 px in `hollow-light`, drawn solid, blinking 500 ms on and 500 off (solid while a key is held and for 500 ms after a pick). The counter "n/24" is Silkscreen, right-aligned inside the field, `hollow-dusk`; at 24 it rests in `spark-ember` (ember means running out). A refused Cross past 24 hides the counter for 100 ms (a blink-out, not a fade) and it returns in ember. The field holds 24 of the widest letters with the counter (checked 2026-12-18: the widest Tiny5 letters, M W m w, advance 6 px, so 24 take 144 px from x 5 and the block cursor ends at 154, while "24/24" starts at about x 175 of the 208 px field: about 21 px clear).
- **DEL, OK and CONFIRM.** DEL and OK are control keys as above. CONFIRM is a full-width 16 px button under the grid (anchored, so it does not move between pages; on pages 1 and 2 the space below the 3 rows stays empty). Rest: `hollow-below` face, `ui-ink` label. Cursor on it: `hollow-dusk` face, `hollow-deep` label, `spark-amber` outline, the same cursor recipe as a cell.
- **Hint lines.** Two lines of Tiny5 under a `hollow-below` rule, glyph 12 px then verb. Line 1 changes with the cursor: on the grid "Cross Pick, Square Delete, L1 R1 Page"; on the button "Cross Confirm, D-pad up Back". Line 2 is fixed, in `hollow-dusk`: "Triangle Sleep, Circle Close". The words are LORE's and final (#481, ruled 2026-12-18).
- **Layout.** One 340 x 246 panel centred on the screen (x 70, y 12): the figure standing south at 64 px (the mock uses the Kindled anchor at 1x on a `dream-night` floor oval; the client keeps whatever size and turn-lock the Creation figure has) in a 96 px left column, the picker column of 208 px to its right (NAME label y 22, field y 32, tabs y 56, grid y 74, CONFIRM y 164), the hint lines at y 218 and 232 across the panel. Everything is inside the panel at 480x270 with 12 px padding; the `ui-rim` marks sit at the panel corners as on every kit panel.

## Gap list (what lead-dev should build; each can be a dev issue)

- G1 (sheet done, #243 e2c12d4; chip hook-up is #280). Station icons for the chip. The chip draws the station's initials ("TT", "F"). Needs ART's 16 px station icons (Field, Twisted trees, Stone outcrop, Writ post, later pieces) in a new engine sheet `station-icons-16px.png` + JSON, then `chipState` returns an icon name. ART does the sheet first.
- G2 (built, #244 62b92a4). Menu gear on desktop. The list puts "the menu gear" top right with the purse. Today only touch draws it. Decide: draw a small gear button beside the purse on every device (mouse click opens the menu), or drop it for keyboard and pad and amend the list (GAME DESIGN).
- G3 (built, #245 7927c7f: R on keyboard, R3 on pad, since Triangle is taken by slot assignment). Inventory sort. "Move, sort, filter" is in the list. No sort control or binding exists. Proposal: a SORT button in the header (by kind, then name), and Triangle or R on pad.
- G4. Q and F consumable assignment. Waits on the Ration (#167) and an `inventory` assign intent; the slots already draw.
- G5 (weapon icons done in the item-icon sheet, #247 24d9bf1; rack/pack hook-up is #285). Icons for the items the rack and the pack will hold: Hookblade, Sling, Keelmaul and the Ration (the sheet has 9 cells). ART job needed (about 4 icons); the Hookblade has a design-system SVG to start from.
- G6. Basket pile art (optional): a few stacked states of the item in the basket picture instead of the plain prop. Polish, not a gap in the list.
- G7 (built, #246 626c92d: R on keyboard, Square on pad). Randomize appearance on the Creation step 2 (a RANDOM button; the pick must still go through the safe guards, and it only chooses among tones, so no filter risk).
- G8 (built, #248; the reference follows the client in the count rule, the focus frame and the toast padding). Restyle pass, one dev task: the away card and the toast strip use the early panel look (see `docs/design/holding.md`: "the UI kit restyles the card and the strip"). The away card is `panel()` plus `divider()`; the toast strip is the plain `panel()` with no divider (one line); and the inventory cells to the kit's slot (inventory.md: "ART's M2 UI kit replaces the look, not the layout logic"). No layout change.

## For the design system

- `Ring` and `XpBar` components and previews exist (2026-12-09, issue #250). `Toast` is marked as superseded in part: the client's five kinds and glyph sheet differ from the original seven. There is no separate away-card component: the card is `Panel` + `divider` + body lines, built in `ui/awayCard.ts`; mockups use `Panel`.
- Controller glyph and toast glyph sheets are the contract for the prompt and toast; nothing to change.

## Not done, on purpose

- No PixelLab generation: nothing in the M2 list is a picture except icons (G1, G5), and those are ordered below. Budget for them: station icons (about 6 at 16 px) and weapon and Ration icons (about 4), at the item-icons job's cost of a few generations each through `create_image_pixen`; a separate task.
- No portraits: Kesh's talk-box portrait is shipped (`ui/portrait.ts`); Tally and the clerk are M3.
