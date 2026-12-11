A 20×20 game px slot holding a 16×16 icon. The frame is 1 game px inside a 1 px outline (26 px pitch in the client). Rarity (tier colour on the frame and pips in the corner) is optional and not drawn by the client yet: it waits for gear, so a slot with no `tier` has the plain bevel frame, which is what the inventory shows today.

**Consumer provides:** `icon` (a name from `IslandsUI.icons`), `tier` (optional, 1-5, gear only), `count`, `selected`. No icon = an empty, sunken slot.

- Show the stack count always on a held stack, the "1" included, bottom-right, in `number` style with a 1 game px outline.
- Selected (pointed at) lights the 1 px frame in `ui-focus`, inside the outline; no ring outside, so the pitch does not change (client: `itemSlot`, #248).
- Never tint the icon itself by rarity: the frame and pips carry it.
