An item tooltip: name, then the item's marks (the maker's mark of crafted items, the tier as a Hebrew numeral, the tier pips), kind, stat lines, then a rim divider and lore lines. Its rim takes the item's rarity color.

**Consumer provides:** `name`, `kind`, `tier` (1-5), `stats` (strings), `lore` (strings, optional), `maker` (the Old Letters of the Watcher behind the item's skill, for crafted items).

- The tier shows three ways: rim color, Hebrew numeral (א = 1 to ה = 5) and pips. `rarity-5` is only 2.6:1 on the panel, so never drop the pips.
- Maker's marks (Lore §4.1): Azazel עזאזל (smithing), Shemyaza שמיחזה (alchemy), Armaros חרמני, "the one from Hermon" (tinkering), Kokabiel כוכבאל (Veils), Penemue פנמוא (Writs and scribing).
- Stats on top in `ui-ink`; lore always last, below the divider, in `ui-ink-muted`.
