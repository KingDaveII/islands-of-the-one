# Combat readability

Everything that matters in a fight must read at 1× (480 × 270) in a busy room, in every regional palette.

- **Silhouette first.** Player, enemies and projectiles are recognizable as flat shapes. The player always carries the highest-contrast outline in the room.
- **Grounding shadow.** A dithered `hollow-deep` ellipse under every character and enemy so position reads on pale floors.
- **Telegraphs.** Before an attack the enemy flashes and winds up in `signal-telegraph`; area attacks show a ground decal in `signal-telegraph` with a `signal-telegraph-dark` edge. Nothing else uses these colors (3.5:1 on `hollow-light`, 3.7:1 on `hollow-deep`).
- **Hit flash.** A struck target turns `signal-hit` for 1–2 frames during hitstop. Husks also chip pixels off their shell on each hit.
- **Dodge.** The player flickers on alternate frames while invulnerable. A perfect dodge leaves a short afterimage trail in `spark-glow` **with a 1 game px `hollow-deep` outline**: without it the trail is 1.2:1 on `hollow-lavender` floors and disappears. While the slow-mo runs (300 ms) a `hollow-deep` dim at 0.28 lies over the world, under the HUD and every word, on and off in one frame: the one alpha a player sees, and no precedent for another.
- **Poise.** `PoiseBar` appears over an enemy only once it has taken damage; shell and plate cracks show the same state on the sprite. A broken bar turns to a `spark-glow` outline: glow marks the opening.
- **Aim.** `Reticle` marks the exact 360° aim; the sprite turns to the nearest of 8 facings.
- **Husk cores.** `husk-core` over a pale floor gets a `hollow-deep` pixel ring so the bright core never merges with the floor.
- **HUD.** Keep HUD elements at the screen edges inside `gp-8`; never place HUD over the center third of the screen, where the fight happens.
