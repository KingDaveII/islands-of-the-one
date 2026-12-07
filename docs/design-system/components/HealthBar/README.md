The player's health: a bar of their own light (`health-fill`) on a dark track, with ticks every 10 points.

**Consumer provides:** `value`, `max`, `recent` (points lost in the last hit), `width` in game px (default 64), `tick`, `showValue`.

- After a hit, the lost segment shows in `health-loss` and drains after hitstop.
- Below 25% the whole fill turns `health-loss`. Never use the telegraph color for health.
- The value readout sits to the right in `number` style.
