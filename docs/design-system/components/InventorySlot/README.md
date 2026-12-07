A 20×20 game px slot holding a 16×16 icon. The inner frame is the item's rarity color; tier pips in the corner repeat the tier as a count.

**Consumer provides:** `icon` (a name from `IslandsUI.icons`), `tier` (1-5), `count`, `selected`. No icon = an empty, sunken slot.

- Show the stack count only above 1, bottom-right, in `number` style with a 1 game px outline.
- Selected adds a `ui-focus` ring outside the outline.
- Never tint the icon itself by rarity: the frame and pips carry it.
