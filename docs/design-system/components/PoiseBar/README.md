A thin 16×2 game px bar over an enemy, shown only once it has taken damage.

**Consumer provides:** `value` (0-1) or `broken`.

- Below 30% the fill shows a crack notch, matching the shell or plate cracks on the sprite.
- Broken (staggered) outlines the bar in `spark-glow`: glow always marks the player's opening.
- Never show it on an undamaged enemy.
