# Sprites

Every sprite is drawn at 1× on the 480 × 270 canvas and only ever scaled by whole numbers.

| Item | Size at 1× | Notes |
| --- | --- | --- |
| World tile | 16 × 16 | `tile-1x` |
| Player and NPCs | 16 × 24 | 8 facings: S, SE, E, NE, N, NW, W, SW |
| Regular enemies | 16 × 16 to 32 × 32 | |
| Elite and Choir units | 32 × 32 to 48 × 48 | |
| World bosses | screen-filling or larger | shown in segments |
| Item icons | 16 × 16 | 1 px `ui-outline` outline |

- Outline characters and enemies in a dark **colored** outline (`ui-outline` or the darkest tone of their own palette), never pure black.
- Shade flat with 2–3 tone steps. No gradients, no anti-aliasing, no sub-pixel movement in idle loops.
- Light comes from below and around: highlight the lower and outer edges of forms, and keep the top of a form no brighter than its sides.
- Seat every character and enemy on a small dithered `hollow-deep` ellipse directly beneath it. Shadows are soft and directly underneath, never cast sideways.
- Draw the 3 east-side facings and mirror them for the west only when the sprite has no handed detail; the Hookblade is handed, so the Kindled needs all 8.
- Animation frame lists, frame rates and the sprite-sheet export format are set in the sprite-sheet spec that ART DIRECTION hands to MAIN; follow that spec, not this page, for engine files.
