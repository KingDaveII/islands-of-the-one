A clay key in two faces: `primary` (spark-amber face, `ui-ink-on-glow` label) for the one action that moves the player forward, `secondary` (`ui-bevel` face, `ui-ink` label) for everything else.

**Consumer provides:** `label`, `variant`, `disabled`, `onClick`. `pressed` and `focused` force those states for mockups.

- Labels are verbs in Silkscreen, two words at most: "Set sail", "Relight", "Stay".
- One primary per panel. Pressed shifts the face down 1 game px and drops the shadow.
- Focus is a three-ring stack (outline, `ui-focus`, outline) so it reads on dark panels and pale floors alike.
