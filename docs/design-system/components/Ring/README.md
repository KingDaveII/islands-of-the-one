The progress ring on the holding HUD's active-action chip: the share of the current cycle, clockwise from 12 o'clock. The client draws it in code (`holdingHud.ts`, radius 7 px, whole pixels).

**Consumer provides:** `value` (0 to 1).

- A 1 px `ui-bevel` track circle; the sweep is 2 px thick in `spark-amber`. It means "running", never danger.
- Sits at the chip's right edge on a `ui-panel` face. No alpha, no easing: it steps in whole pixels.
