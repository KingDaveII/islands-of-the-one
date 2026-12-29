# Combat design

The rules every combat change builds on. Numbers live in
[`packages/shared/data/tuning.json`](../../packages/shared/data/tuning.json) and are referenced
here by key (`dodge.activeMs`), never copied, so this document cannot drift from the game. How the
fight is drawn so it stays readable is in [`readability.md`](readability.md).

Goal: combat that feels modern and punchy. Spend effort on **feel**, not on the number of systems.

## 1. Simulation and determinism

All gameplay runs in `packages/sim`, a deterministic simulation. The client only feeds inputs and
renders state; it never decides an outcome.

- **Fixed 60 Hz tick.** Time is counted in ticks. Every duration in the data is written in ms and
  converted with `msToTicks` (rounded) when the tuning is compiled at load, so values like 50 ms
  become 3 ticks.
- **Integers only.** Positions and velocities are sub-pixel integers (`SUB` = 256 per pixel), angles
  are 1/4096 of a turn, and fractions are stored as permille. Any non-integer in the state fails the
  hash.
- **No engine-dependent math.**
  - The sim never uses `Math.random`, `Date.now`, `performance.now`, timers or floating-point time.
  - It never uses `Math.sin`/`cos`/`atan2`/`sqrt`: these differ between browsers. Use the sim's own
    lookup tables (`trig.ts`: sin/cos/atan2 on 1/4096 turn) and the exact integer `isqrt`.
  - ESLint enforces all of this in `packages/sim/src`.
- **Seeded RNG.** Randomness comes from the run's mulberry32 state (`rng.ts`), which is part of the
  hashed state.
- **No order-dependent containers.** The state is plain arrays/objects (no `Map`/`Set`), iterated
  in array order.
- **Quantized input.** Each tick's input is one packed uint32:
  - aim angle: 1/4096 turn;
  - movement: direction in 1/256 turn plus magnitude 0–7;
  - buttons: Light, Dodge, Ability 1–3 and Item 1–2 are "pressed this tick", Heavy is "held".
    Light is also sent every tick it is held (§4, holding light).

  The client does the float→integer quantization (`apps/client/src/game/quantize.ts`).

- **Run record = seed + config + input log.** `RunRecord` holds the seed, the weapon, the full
  tuning, the room templates, one input per tick, and every live tuning change with the tick it
  applied. Replaying a record reproduces the same final state hash on any machine. Tests check this,
  including runs with mid-run tuning changes.
- **Every sim change needs a replay test.** The golden hash (`packages/sim/test/run.test.ts`) uses a
  frozen copy of the tuning, so balance edits don't churn it. Update it only for an intentional
  change to sim code, and say so in the commit.
- **The behaviour pin stands beside the golden hash.** The hash covers the state's key names, so a
  renamed or added field moves it even when nothing happens differently. The pin is the same golden
  run read without key names: its results, and a checksum over every tick of the player's position
  and HP and each enemy's position and core (`behaviourChecksum`, `packages/sim/test/helpers.ts`).
  A change to the state's shape may move the golden hash and must leave the pin alone; a change in
  behaviour moves both. Each enemy family has an arena of its own pinned the same way
  (`packages/sim/test/families.test.ts`, made with `arenaWith(kinds)` on that family's frozen
  tuning fixture).

## 2. Movement and aim

- Free analog movement at any angle, with `player.acceleration` toward the target velocity and
  `player.friction` when there is no input. Turning through acceleration is the smoothing for
  keyboard play.
- **The backpedal costs speed** (GAME DESIGN 2026-10-17): free movement away from the aim is
  slower. The factor is 1 up to `player.backpedalFromDeg` (90°) between the movement and the aim,
  so strafing is never slowed; it eases down linearly to `player.backpedalFactor` (0.85) at
  `player.backpedalFullDeg` (135°) and stays there to 180° (`backpedalFactor` in
  `packages/sim/src/player.ts`, integer math on the 1/4096-turn angles). It applies **in Combat
  only** (GAME DESIGN's answer on #69): never in Calm, so never in a cleared room and never on the
  holding; and to the target speed of free movement only, the stick or keys in idle. The heavy's
  charge walk keeps its own `chargeMoveFactor` (0.45) with no backpedal on top; the dodge, the
  Haul's pull and every forced movement keep their full distances. With a gamepad stick centred
  the aim follows the movement, so that player is never slowed.
- The Kindled moves at `player.moveSpeed`: 100 sim px/s, 200 world px/s (GAME DESIGN 2026-10-16,
  down from 112). In an encounter, Combat and Calm alike, it always **runs** at that speed. Walking,
  and the automatic walk-to-run, happen only outside encounters: `packages/sim/src/roam.ts`, a sim
  module of its own on the same acceleration, friction and wall collision, with the `roam` block of
  tuning.json (the walk at `roam.walkFactor`, the run after `roam.runAfterMs`, the ramp, the reset on a
  stop or a turn past `roam.resetTurnDeg`, a stick under `roam.walkStickMax` always walking); the
  holding is its first user ([`holding.md`](holding.md) §2). It is not part of the combat run. The run
  and walk cycles play by distance travelled ([`sprites.md`](sprites.md) §8).
- Keyboard (WASD) gives 8 directions at full magnitude. The gamepad left stick is fully analog, with
  a deadzone and 7 magnitude steps.
- Aim is independent of movement:
  - mouse, or gamepad right stick, 360°;
  - with the right stick centered, the gamepad aims where you walk, **soft-locked** to the nearest
    enemy within `softlock.angleDeg` of that direction (the client does this; the sim only sees the
    final aim). Presets and the soft lock: [`controls.md`](controls.md).
- A dodge always rolls in the movement direction, never the soft-locked aim (aim is only the
  fallback when standing still).
- Collision is circles vs. tile walls and circles vs. circles, all in the sim (no Phaser physics).
  Overlapping bodies are pushed apart in proportion to their `mass` (not knockback; see §6). A
  dodging player, or one using an ability, passes through Husks.
- **Chests are solid** (GAME DESIGN 2026-10-17): a chest is a small round pillar of
  `run.chestRadiusPx` that blocks the Kindled and every Husk alike, whatever they are doing, so it
  doubles as cover to circle around. After the walls, every body is pushed out of every chest as a
  circle, with the bodies' integer push-out, the chest taking none of it; a body a chest pushed gets
  a second wall pass. Projectiles and the Haul's hook pass over chests. The autopilot plans its paths
  around them as around walls.
- Sprites turn to the nearest of 8 facings; attack arcs, the aim reticle and telegraphs use the
  exact angle.

## 3. The move timing model

**Every move** has **startup → active → recovery**, stored in milliseconds in the data and turned
into ticks at load:

| Move            | Data                                          | Active means                                                  |
| --------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Light 1–3       | `weapons.<id>.light[i].startupMs` …           | the arc hits                                                  |
| Heavy (tap)     | `weapons.<id>.heavy.tap.startupMs` …          | the thrust line hits                                          |
| Heavy (charged) | `weapons.<id>.heavy.charged.startupMs` …      | the thrust line hits                                          |
| Abilities 1–3   | `weapons.<id>.abilities[i].startupMs` …       | the ability moves and hits (Haul: the hook flies, then pulls) |
| Dodge           | `dodge.startupMs` / `activeMs` / `recoveryMs` | i-frames (recovery still slides)                              |
| Enemy attacks   | `husks.<kind>.attack.startupMs` … (§8)        | startup = wind-up/telegraph, active = lunge/slam              |

Startup and active frames are committed; recovery is where cancels happen (§4). Every enemy attack
is timed this way and keeps the four rules of §8; only the Husks have numbers in the data so far,
and §8 says where the other families' will live.

**Armor frames.** Any player move can mark a window of its frames as armored with `armorStartMs`
and `armorEndMs` (counted from the start of the move; `0`/`0` means none). While armored, an enemy
hit still deals its damage (and its hitstop and the post-hit invulnerability), but it does **not**
interrupt the move: no hurt stun, no knockback, the buffer and combo are kept. Three things armor
the Hookblade: a **fully charged** heavy hold (from the moment the charge is full until the
release), the charged thrust's own window (`heavy.charged.armorStartMs`/`armorEndMs`, applied only
when it was released from a full charge), and the arrival of a Haul on a heavy target
(`haul.arrivalArmorMs`, a timer independent of the move).

## 4. Cancels and the input buffer

What may start, given what the player is doing:

| Current move                  | May start                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------- |
| idle                          | anything                                                                         |
| light, **recovery**           | a heavy, an ability, a dodge; the next light only from the **chain point** below |
| heavy, **recovery**           | the next light, a heavy, an ability, a dodge                                     |
| ability, **recovery**         | a dodge only                                                                     |
| charging a heavy              | a dodge only                                                                     |
| startup or active of any move | nothing                                                                          |
| dodge (any phase)             | nothing                                                                          |
| hurt                          | nothing                                                                          |

- So an attack can always be finished with an ability ("cancel into Haul"), but an ability is a
  commitment that only a dodge can get you out of, and only once it has done its job.
- **Light chain point** (Playtest 2). A light's recovery can be cancelled into the next light only
  once `input.lightChainMs` (30) of that recovery has passed; dodge, heavy and abilities still
  cancel on the first recovery tick. The delay is there so that a gamepad bumper and a mouse reach
  the same top light cadence: mashing and tapping every 150 ms give the same number of lights
  (`packages/sim/test/combat.test.ts`).
- **Input buffer.** Light, heavy, dodge and ability presses are buffered for `input.bufferMs`
  (about 120 ms). A press made shortly before an action becomes possible fires on the first tick it
  is: an ability pressed during a light's active frames comes out on its first recovery tick.
  - The latest press wins.
  - Buffered presses don't age during hitstop.
  - A buffered light waits for the chain point without aging, so it never expires in the gap
    between the first recovery tick and the chain point, even when `lightChainMs` is longer than
    `bufferMs`.
  - Getting hit (without armor) clears the buffer.
- **Holding light keeps attacking** (GAME DESIGN, 2026-10-21), on every scheme: the client sends
  Light on every tick the light button is held (LMB, R1/the light binding, the touch LIGHT), so the
  buffered light comes out at each chain point. The rate is the combo's own pace, never faster than
  tapping: the first hit fires on the press, and the release only stops (no extra hit): a light
  buffered by holding alone (no fresh press since, `PlayerState.bufferFromHold`) is dropped on the
  tick light is let go, so a click that lasts a few ticks is one hit. Light on two ticks in a row is
  a hold, never two presses. A held
  light never replaces another buffered press (`PlayerState.lightHeld`): a dodge, heavy or ability
  pressed while light is held still comes out, and the chain then starts again by the usual rules
  (at hit 1 after a dodge, at hit 3 within the Haul's combo window). Heavy (hold to charge) and the
  abilities are unchanged.

## 5. Weapons and abilities

**One weapon per run.** It is picked on the start screen and is part of the run config and the
record; it never changes mid-run (live tuning edits change its numbers, not which weapon is held).
`weaponRoster` lists what the picker shows; locked entries are placeholders. A run can only start
with an unlocked weapon that has data in `weapons`.

Every weapon (`weapons.<id>`) has a `name`, a rarity `tier`, a stat line (`blurb`) and `lore` for the
picker, and:

- **Light combo:** `light[]`, chained by pressing again in recovery. The chain survives
  `comboResetMs` of idling; after the last step it wraps to the first.
- **Heavy, the Hook-thrust:** a straight thrust. Its hitbox is a **rectangle**
  `heavy.thrust.lengthPx` long (from the player's center along the aim) and `heavy.thrust.widthPx`
  wide, against each enemy's circle, not a cone: what stands beside the line is missed.
  - **Tap:** released before `heavy.charge.minMs` of hold. Timing `heavy.tap.*`; damage is
    `heavy.tap.damageFactor` × the first light hit's damage; poise (shell) damage
    `heavy.tap.shellDamage`.
  - **Charge:** hold from `heavy.charge.minMs` to `heavy.charge.maxMs`, moving at
    `chargeMoveFactor`; the charge caps at the window and holding longer keeps it there. Release
    timing `heavy.charged.*`; damage scales linearly across the window from
    `damageFactorMin` to `damageFactorMax` × the first light hit, poise from `shellDamageMin` to
    `shellDamageMax`, shake likewise. **Armor frames once fully charged** (§3).
  - **On hit:** knockback is `heavy.knockbackPx` (0): the target is **held** on the hook for
    `heavy.holdMs`, frozen in place, then shoved `heavy.shovePx` along the thrust (a knockback, so
    weight-scaled: a Nutshell is held but never moves). Hitstop `heavy.hitstopMs` for both sides,
    then the hold counts. The hold interrupts whatever the Husk was doing, shell or not; a hold
    that broke a shell layer ends in that layer's stagger, otherwise the Husk goes back to chasing
    after a short cooldown. Lights on a held Husk don't end the hold (a break does).
  - Charge shows as three stage pips under the player and in the HUD: none while the hold is still
    a tap, then the window in thirds, all lit (and armored) at full.
- **Three ability slots** (`abilities[]`). Each slot is a full move: `startupMs`/`activeMs`/
  `recoveryMs`, its **own** `cooldownMs`, armor frames, and its hit (`hitRadiusPx`, `damage`,
  `shellDamage`, `knockbackPx`, `hitstopMs`, `shake`). There is **no mana or energy**: cooldowns are
  the only limit.
  - `kind` says how the sim runs it: `haul` (the hook, below, with its `haul` block), `spin`
    (hitting everything within `hitRadiusPx` without moving) or `none`. The old `dash-strike`
    (Lunge) is gone; its displacement code now pulls the player along the Haul's cord.
  - A `locked` slot exists in data and in the HUD but never executes; its press is swallowed.

**Hookblade** (the only weapon so far):

- **Light:** a 3-hit melee arc chain. The third hit is stronger, with more damage and knockback, a
  wider arc and longer hitstop.
- **Heavy:** the Hook-thrust above; the shell breaker.
- **Slot 1, "Haul":** fires the hook (`kind: haul`).
  - **Targeting:** on launch, the nearest hittable enemy inside a cone of `haul.coneDeg` around the
    aim and within `haul.rangePx` is locked and the hook flies at it; with nothing in the cone it
    flies along the aim. It travels at `haul.speed` for at most `activeMs`, never beyond the range,
    and stops at the **first** enemy its head (`hitRadiusPx`) touches, or at a wall (a miss).
    **Every hittable enemy is a candidate, whatever its family** (alive and done spawning in,
    `isHittable`); nothing else ever is: the Kindled, allies, pickups and chests are never hooked.
    The head is `hitRadiusPx` wide (5 since Playtest 2, up from 4, so a hook thrown a touch off
    still lands).
  - **On hit:** the ability's damage/poise/hitstop land, then the pull by weight class:
    - **light:** the Husk slides along the cord to `haul.pullLightPx` from the player;
    - **medium:** `haul.pullMedium` of that distance;
    - **heavy:** the cord pulls the **player** instead, at the ability's `speed`, to
      `haul.playerPullDistancePx` from the Husk, with `haul.arrivalArmorMs` of armor on arrival.
      The Husk never moves.

    The target is staggered for `haul.staggerMs` (light/medium) or `haul.staggerHeavyMs` (heavy).
    These are the Haul's own per-class keys; `husks.weightClasses` scales knockback and shoves,
    not this pull. The pull extends the ability's active phase; recovery starts once the cord lets
    go.

  - **Combo step:** a light pressed within `haul.comboWindowMs` after the cord lets go starts at
    combo hit 3. Only a dodge cancels the Haul's recovery (§4), so in practice the press is
    buffered in the last part of the recovery, or made just after it.
  - **Cooldown** `cooldownMs` (8 s). A miss (range, wall, nothing hit) refunds `haul.missRefund` of
    it at once.
- **Slots 2 and 3, "The Catch" and "Turning Blade":** in data, locked placeholders. On a gamepad
  their face buttons only fire during an encounter.

## 6. Hits, hitstop, knockback, weight, poise

Everything in this section holds for every enemy, whatever its family: the strikes (the light arc,
the thrust's rectangle, a circle) test every hittable enemy in the room, and hitstop, knockback,
weight and poise read the struck enemy's row of the enemy table (§8). Where the text says Husk, it
is because only Husks exist so far.

- **Hitstop** freezes attacker and target for the hit's `hitstopMs`:
  - light about 50 ms, the third hit and the Haul a bit more;
  - the Hook-thrust `heavy.hitstopMs` (120 ms), tap or charged, before the hold.

  It is per entity, in the sim: other Husks keep moving.
  **One swing freezes once.** When a swing (light, heavy or ability) hits several Husks, in the
  same tick or over its active frames, the player's hitstop plays once at the level of the
  **strongest** hit, never summed: a stronger later hit only tops the freeze up to its own level,
  a weaker one adds nothing. Every Husk the swing struck freezes at that same level.

- **Knockback is a distance.** A hit's `knockbackPx` is how far it pushes a **light**-class enemy,
  away from the attacker; a pull is the same push aimed at the attacker. The push is a short slide
  over `husks.knockbackMs` that starts when the target's hitstop ends, and walls stop it.
- **Weight classes.** Each enemy has a `weightClass`, and `husks.weightClasses` scales every
  knockback and shove by class: **light** moves the full distance (1), **medium** half (0.5),
  **heavy** not at all (0). The Haul's pull goes by class too, from its own keys (§5), and a heavy
  class turns the pull around onto the player. Starting values, both tunable: the Peeling is
  light, the Nutshell heavy.
- **Husk shells are armor-poise.** A Husk is a hollow shell (1–2 layers) around a bright core.
  - **Layer holds:** hits only chip the outermost layer. The Husk keeps attacking (super armor) and
    knockback is reduced (`armoredKnockbackFactor`).
  - **Layer breaks:** the Husk is **staggered** (`staggerMs`), which interrupts any wind-up or
    attack. Only `husks.shellBreakCoreFactor` of that hit's core damage lands.
  - **Shell gone:** core hits deal full damage and **flinch** (`flinchMs`), which also interrupts.
  - The **heavy** has high `shellDamage` (poise damage): it is the shell breaker. **Lights** are
    for the core.
  - **Regrow:** the Nutshell's inner layer regrows to full `husks.nutshell.innerRegrowMs` after the
    Husk was last hit, unless it was broken (0 stays 0). The outer layer never regrows. Both
    layers show as their own poise bar.
- **Fair telegraphs.** Every Husk attack has a wind-up (its `attack.startupMs`) shown in the
  telegraph color, with a ground decal: the Peeling's solid lunge line, the Nutshell's slam
  circle filling in. Attacks only track the player for the first `trackMs` of the wind-up, then
  lock (the flash turns solid). If you see it, you can dodge it.
- **Player hit:**
  - damage, knockback, a short stun (`hurtStunMs`), then `hurtInvulnMs` of mercy invulnerability
    (during armor frames: damage and invulnerability only);
  - at 0 HP the run ends.

## 7. Dodge and perfect dodge

- A dodge rolls in the movement direction (or the aim direction when standing still) at
  `dodge.speed`. Its timing follows §3: `startupMs` (no i-frames yet), `activeMs` (**i-frames**),
  `recoveryMs` (still sliding, vulnerable), then it exits at `exitSpeedFactor` of its speed.
  - **Cooldown:** `dodge.cooldownMs`, counted after the roll ends.
  - Dodge cancels attack and ability recovery and a heavy charge; nothing cancels a dodge.
- **Perfect dodge:** the i-frames started within `perfectDodge.windowMs` (generous, about 130 ms)
  before an enemy attack would connect. "Connect" uses a near-miss margin of
  `perfectDodge.marginPx`, so near misses count too. Rewards:
  - the attack is voided;
  - brief **slow-mo**: `slowmoMs` of real time played at `slowmoScale`;
  - **+`sparkglassBonus` Sparkglass** (the "Sparkglass flare");
  - **`cooldownRefundMs` off every ability cooldown** (never below zero).
- Dodging earlier than the window still avoids damage while the i-frames last, but it isn't
  perfect.

## 8. Enemies

**One enemy type.** Every enemy, of every family, is one `EnemyState` in one list in the run state,
and its numbers are its kind's row of the **enemy table** (`Params.enemies`, read with
`enemyParams(P, kind)`): radius, weight class, shell layers and core, speed, mass, stagger and
flinch, its drop, and its `family`. A new kind is a row in that table (`ENEMY_KINDS` and
`ENEMY_FAMILY` in `packages/sim/src/tuning.ts`), never a branch on a kind's name in shared code.

- **What is the same for every enemy:** being created and spawning in, being hit (§6), hooked and
  pulled (§5), pushed apart and stopped by walls and chests (§2), holding the room in Combat while
  awake and hostile (`isAwakeHostile`), counting toward the room's clear and the kills, and dropping its
  Sparkglass.
- **What a family brings:** its state machine and its attacks (`updateEnemy` hands each enemy to its
  family's). The families are `husk`, `unwritten`, `choir` and `dreamSpawn`; the Husks and, from the
  Scratcher on (UN-1, #266), the Unwritten have kinds and a state machine (the order of the rest is
  `docs/tasks/enemy-families-plan.md`). An enemy of a family with neither yet stands as a still body.
- **A row needs its family's block.** The Husks' rows are always in the table; another family's are
  there when the tuning has that family's block. A tuning from before a block (the frozen Husk
  fixture, older records) has none of its kinds: `enemyParams` refuses the kind, and a wave of such a
  tuning that counts one is refused when it is compiled, never dropped.
- **State only one kind needs** is an optional field, absent on every other kind, so adding a kind
  never changes the hash of a run without it.
- **Aggro from carried Sparkglass is the Husks' alone** (`enemyAggro` is 1000 for any other
  family).
- **In the state the list is `enemies`**, and the hook's `pull` says `'enemy'` for "the enemy
  slides" (`'player'` for a heavy target). The hash covers key names and values, so renaming
  either moves every golden hash with no change in behaviour; the behaviour pins beside the golden
  hashes (`runResults` and a checksum of positions, HP and core) tell the two apart.

**Spawns, exits and non-hostiles** (EF-5, `packages/sim/src/enemies.ts`). Generic plumbing for the
family tasks; the Scratcher is the first kind to use it (it leaves the room with what it carries); no
shipped kind spawns others or turns non-hostile yet. Each adds an optional field
that is absent on an enemy that does not use it, so a run without them hashes as before.

- **An enemy may spawn others** (a summon, a rally, a hatch, a fling): `spawnEnemy(ctx, by, kind, x, y, limit)`.
  The new enemy carries `spawnedBy` (its spawner's id; the `spawn` event carries it as `by`), materializes
  like a wave's enemy, goes into the room's list at once and acts from the next tick (the tick's update
  loop covers only the enemies it started with). It counts like any other: it holds Combat once awake,
  keeps the door shut, is a kill and drops its Sparkglass. The `limit` is `{ alive, total? }`: at most
  `alive` of the spawner's spawns in the room at once, and at most `total` over its life (counted in the
  spawner's `spawned`). The numbers are the spawning kind's, from its family's block; the sim has no
  default. A spawn is refused when the spawner is dead or gone or the room is not `fighting` (a cleared
  room stays cleared), and one asked for inside a wall appears at the spawner. A spawner's death leaves
  its spawns in the room. "Once per fight" (a rally) is the family's own state.
- **An enemy may leave the room without dying** (a fleeing thief): `leaveRoom(ctx, e)` at once, or
  `scheduleLeave(e, ticks)` for its own clock (`leaveIn`, counted down at the start of each of its updates,
  through hitstop; it leaves on the update that reaches 0, and dying first cancels it). A leaver is out of
  the list before the tick ends, with an `enemyLeft` event saying what it `carried`. It is not a kill and
  drops nothing; what it carried goes with it. **`carried`** is the Sparkglass an enemy holds: on its death
  it drops after its own drop, as pickups of 1 (`dropCarried`, which a family also calls for a drop
  without a death, such as a stagger). What leaves with an enemy is counted in `stats.stolen` (absent
  until the first, so a run nothing was stolen from hashes as before).
- **An enemy may be not hostile** (surrendered, a delivering Malakh, later an unstruck Glowing Shell):
  `setHostile(e, false)` sets `hostile: false`; `setHostile(e, true)` removes the field, so an enemy turned
  back hashes like one that never turned. A non-hostile enemy is not awake for the input context
  (`isAwakeHostile`), so the room turns Calm `calmDelayTicks` after the last hostile, and it does not keep
  the room fighting or the door shut (`holdsRoom`). It can still be hit, hooked and killed; what a hit
  does to it is its family's answer (CH-1, UN-2). Until a family brings a non-hostile behaviour, a
  non-hostile enemy **stands**: it finishes materializing, slides with a push, never attacks, and drops a
  hit reaction (flinch, stagger, hold) on its next tick. The autopilot leaves non-hostiles alone.
  The client's **soft lock skips non-hostiles** (#341; `sampleContext` in `apps/client/src/game/session.ts` offers
  it hostile enemies only, the autopilot's test, for the pad and the touch buttons alike), so one never takes the
  aim or the reticle, and it is offered again the tick it is hostile; free aim at it still works. No sim rule.
  The client draws it by [`readability.md`](readability.md) §2d (#340): the stand-down mark over it in the
  poise bar's place (`apps/client/src/render/enemyMarks.ts`, read from `hostile` every frame, so it comes
  and goes in one frame), no poise bar, no telegraph pose or ground decal, no stagger marks, and its sprite
  keeps the flip it had (`huskPose`, `huskFlip`); the hit flash is unchanged. The mark sits 3 world px over
  the top opaque row of the animation the body rests in (`idle`, or its chipped frame), one height an
  animation, so it holds still through the idle's breath and a hit frame. `tools/screenshots-340.mjs`
  forces the state for shots (`docs/screenshots/340/`, the first version of the mark); no family sets it yet.
  `tools/screenshots-369.mjs` does the same for the mark as it is now (#369: `hollow-deep` V, `hollow-dusk`
  outline on its outside only), on the floor and by a wall (`docs/screenshots/369/`).

**The rules every enemy attack keeps** (`enemyRules` in tuning.json; GAME DESIGN's four rules):

| Rule            | Key                           | What it asks                                                                  |
| --------------- | ----------------------------- | ----------------------------------------------------------------------------- |
| Telegraph floor | `enemyRules.telegraphFloorMs` | an attack that can hurt has at least this much startup                        |
| Lock lead       | `enemyRules.lockLeadMs`       | it stops tracking (`trackMs`) at least this long before its active frames     |
| Dodge cadence   | `enemyRules.dodgeCadenceMs`   | two hits the same dodge must answer are at least this far apart               |
| Damage ceiling  | `enemyRules.damageCeiling`    | one hit takes no more than its enemy's weight class allows (`bossTier` apart) |

`enemyRuleProblems` (`packages/shared/src/enemy-rules.ts`) reads every attack of every enemy in the
family blocks of the data and reports each one that breaks a rule;
`packages/shared/test/enemy-rules.test.ts` runs it over the shipped tuning. It also holds the
cadence to the dodge it is named for: `dodgeCadenceMs` is never shorter than the dodge's own
start-to-start time (`dodge.startupMs + activeMs + recoveryMs + cooldownMs`). For an enemy with one
attack and a cooldown, "two hits apart" is the shorter of the attack played out (active, recovery,
the shortest cooldown at full aggro, the wind-up again) and cut short by a flinch right after it
hit (`flinchMs`, a third of the cooldown, the wind-up). The sim does not read `enemyRules` yet; the
rules are checked from the data.

**Where each family's numbers live.** The Husks' are the `husks` block, the Unwritten's the
`unwritten` block (from UN-1; both are in `ENEMY_FAMILY_BLOCKS`, so the rule test reads them). The
Choirs and the Dream-Spawn each get a top-level block of their own (`choirs`, `dreamSpawn`),
which lands with that family's first sim task and not before, so no number sits in the data with
nothing reading it; the block is added to `ENEMY_FAMILY_BLOCKS` so the rule test covers it from the
first day. A family's block grows the same way: a key lands with the task that reads it (the
`unwritten` block has no surrender or Frayed keys yet). They share `husks.weightClasses`, `husks.knockbackMs` and `husks.shellBreakCoreFactor`.

### The Husks

Translucent hollow shells with one bright core. They are drawn to the Sparkglass the player carries:
pursuit speed and attack cadence scale by `aggroPerSparkglass` per Sparkglass carried, capped at
`aggroMax`.

- **Peeling** (light class): a small, fast swarmer with a weak single-layer shell that comes in
  groups.
  - Short lunge attack: `attack.startupMs` of wind-up, then a dash at `lungeSpeed` for
    `attack.activeMs`.
  - Circles at the edge of its range while its attack cools down.
- **Nutshell** (heavy class): slow, with two shell layers (outer `shell[0]`, inner `shell[1]`,
  30 and 20) that crack separately; the inner one regrows (§6). Knockback never moves it; a Haul
  pulls the player to it instead.
  - Heavy slam: a long telegraph (`attack.startupMs`), then a circle of `slamRadiusPx` just ahead
    of it for `attack.activeMs`.

### The Unwritten

Raiders who come for what the Kindled carries (`packages/sim/src/unwritten.ts`; numbers in the
`unwritten` block: the family's shared keys, then a row per kind in the Peeling's keys). They are not
drawn to carried Sparkglass as the Husks are (no aggro: their pace and cooldowns are the data's).
One kind so far.

- **Scratcher** (light class; UN-1, #266): a fast grunt and a thief, with a thin one-layer shell.
  - It goes for the carrier of the most wild glass. Solo that is the Kindled; with more players the
    rule needs its co-op task. It circles at the edge of its range while its attack cools down, as
    the Peeling does.
  - **The Snatch** is the Peeling's lunge pattern with its own numbers: `attack.startupMs` of
    wind-up (tracking for `trackMs`), a dash at `lungeSpeed` for `attack.activeMs`, connecting within
    the two radii plus `hitPadPx`, then `attack.recoveryMs`. It hurts for `damage`.
  - **The steal.** A Snatch that hits takes up to `unwritten.stealGlassMax` of the run's Sparkglass
    (`RunState.sparkglass`, what the HUD counts): the count drops at once, the Scratcher holds it as
    `carried`, its one steal is spent (`stole`), and a `steal` event says how much. With nothing to
    take the Snatch only hurts and the steal stays unspent, so it tries again. **One steal each.**
  - **A Snatch that kills takes nothing** (GAME DESIGN's ruling, #459): a thief robs the living. The
    damage comes first and ends the run (`status` `dead`), and `steal()` refuses once the run is no
    longer playing: no `steal` event, nothing `carried`, the steal unspent, no flight, nothing in
    `stats.stolen`. So the death rule (`run.sparkglassKeptOnDeath`, half, rounded down) is worked out
    on the whole pack: with 5 carried the death keeps 2, and the results have no stolen count. A
    Snatch that leaves the Kindled at 1 HP steals as any other. The sim has done this since the
    first build (#266); #459 added the tests and this rule, and changed no behaviour.
  - **The flight.** With glass in hand it finishes the lunge's active ticks and runs, with no
    recovery, straight for the nearest spawn point (`S`; the first in the room's reading order on a
    tie) at `unwritten.fleeSpeed`, faster than the Kindled walks, and waits there. It does not path
    round walls; it slides along them. `unwritten.fleeMs` after the steal it is gone from the room
    (EF-5's leave clock: an `enemyLeft` event, not a kill, no drop) with what it carries.
  - **Escaped glass is gone** (the proposal on ticket #217, built as proposed): it is counted in
    `stats.stolen` and in `runResults().sparkglassStolen` (absent when nothing was), which also
    counts glass a thief still holds when the run ends (§9, #487). It is in the found
    number (`sparkglassCollected`, #460: what the Kindled picked up) and never in the kept number. If David makes it recoverable, the server's settlement reads that
    count; the sim does not change. (Sparkglass from a run settles nowhere on the server yet, #231.)
  - **The drop.** A stagger (the Haul, a shell break, a hold that broke the shell) drops everything
    it carries where it stands, as pickups of 1, and ends the flight: the leave clock stops and it
    fights on, its Snatch only hurting now. The drop is checked at the start of its update, before
    the leave clock and through hitstop, so a stagger that lands on the flight's last tick still
    saves the glass. A flinch or a hold that broke nothing drops nothing, and the clock runs through
    both. A kill drops its own Sparkglass and then what it carries (`dropCarried`).
  - **The rider.** A perfect-dodged Snatch is voided as any attack is, and the Scratcher overreaches:
    it stands staggered for `unwritten.perfectDodgeOverreachMs`.
  - **Not built yet:** the surrender (UN-2, waits on ticket #218).
  - **Drawn** by the engine's stand-in until ART's sheet exists
    (`apps/client/src/render/placeholderEnemy.ts`, palette tokens and whole world px): pink through
    the wind-up with an arm out (blinking while it tracks, solid once locked, as a sheet's telegraph
    frames), the lunge's path decal on the floor, white on the hit flash, its pouch lit while it
    carries Sparkglass. Its face in the hood is `hollow-below`. Its spawn-in is the engine's shrinking
    ring alone, without the core dot at the centre: the dot is the Husks' only, and the stand-in
    stays hidden until the spawn ends (`docs/design/readability.md` §2e, ART's rules for a stand-in
    and for this one; `spawnShowsCore` in `apps/client/src/render/enemyMarks.ts`). A kind with a
    sheet is drawn from it; the stand-in is only for a kind without one.
- **Tests:** `packages/sim/test/unwritten.test.ts` (the rules, and four replay runs on the family's
  frozen fixture `test/fixtures/unwritten-tuning.json`: a steal, an escape, a Haul that drops the
  glass, a Snatch that kills) and the Unwritten arena in `families.test.ts`.

## 9. Run structure

- **Encounters** (EF-6): a run plays one **named encounter**, `run.encounters[name]` in tuning.json:
  its rooms in order, each with its waves and, optionally, the room `template` it plays in (by name).
  `run.encounter` is the one a run plays (absent: `cave`, the default, `DEFAULT_ENCOUNTER`). The choice
  is part of the tuning, so the run record carries it with the tuning it already stores, a replay
  plays it. **A run keeps the encounter it started with** (#316), as it keeps its weapon: the room
  order and templates are laid out at the start and the server records the name then. So an F2 edit
  of `run.encounter` (or Reset) while a run plays is the next run's: the client hands the running run
  the edited tuning with the run's own encounter put back (`keepEncounter` in
  `apps/client/src/game/encounter.ts`, used by `Session`), every other edited number applies live and
  is recorded as ever, and the F2 row's tooltip says so. An edit that leaves the run's tuning as it is
  (only `run.encounter` changed, or a Reset of nothing) is no change for this run: `Session` sets
  nothing and the record gets no `tuningChanges` entry (#346; an entry setting the tuning the run
  already has replays the same with or without it). (The sim itself would take such a change,
  `setRunTuning`: the remaining rooms would play the new encounter's waves in the old room order. A
  record holding one still replays; the client no longer makes one.)
  - **`cave`** is the run as it was before encounters, to the hash: three rooms, no templates named.
  - **`nutshells`** is the test bed for the existing kinds in another mix: Core Ring (a Nutshell and
    two Peelings, then two Nutshells), then Spill (two Nutshells, three Peelings). A new enemy gets an
    encounter here the night it lands (`boarding` in the plan).
  - **`unwritten-test`** is the Scratcher's test bed (UN-1): Core Ring (four Peelings, whose glass is
    what there is to steal, then three Scratchers), then Spill (two Scratchers with three Peelings,
    then four Scratchers).
  - **Picking one** is a development and testing tool (David, 2026-12-11, #330): in the game an
    encounter belongs to a place and the player does not choose it. The picker is the start screen's
    ENCOUNTER row (NEXT steps through the names in the data's order, wrapping round; on the pad the
    D-pad's right is NEXT and its left steps back, the two glyphs flanking NEXT while the pad is
    the device, the left one on its left and the right one on its right, #316, #350, [`controls.md`](controls.md) §5) and the F2 panel's `run.encounter` select. The choice is sent with the run's start (`RunStartRequest.encounter`),
    the server records it (`runs.encounter`) and replays the run with its own tuning playing that
    encounter, so the hashes still match. The client sends it only when it is not the default (absent
    means the default), so a default run's start still passes an older server's guard after a rollback.
  - **The picker's switch** is the server's: the environment variable `ENCOUNTER_PICKER` (`1` or
    `true` on, `0` or `false` off; unset or anything else: off in production, on elsewhere, so
    `pnpm dev`, the tests' apps that ask for it and the smoke's server have it). Staging runs as
    production, so it is off there. Turning it on there takes two things, both David's: the variable set on the
    server, and staging's compose file passing it through to the server's container (a protected path, ticket
    #336); the variable alone does not reach the server.
    - **Off:** a run start naming any encounter but the default is refused (`400` `bad-request`,
      "Picking an encounter is for development and testing.", before the name is looked up; no run is
      recorded). The default, named or absent, starts as ever, and a run already open on a picked
      encounter still ends (its end replays what its start recorded).
    - **The client never decides it:** `GET /health` answers `encounterPicker` (a boolean; absent
      from an older server, read as off), which the client asks for signed in or not
      (`encounterPicker` in `apps/client/src/game/encounter.ts`). Until it has answered on, and when
      the server can't be reached, there is no ENCOUNTER row (and the start screen reads no D-pad) and no F2 encounter select, a start sends
      no encounter, and the run starts on the default one whatever the tuning held (`startTuning`), a
      run played without the server included. `window.__iot.startRun(…, encounter)` throws while it is
      off; `window.__iot.encounterPicker()` reads it.
    - **Turned off under an open page:** the page still believes its last answer, so its next start names the
      encounter and is refused. No run plays (GAME DESIGN, Controls → Menu screens; #351): the player stays on the
      start screen, which shows the server's line under the weapon's name ("Picking an encounter is for development
      and testing."), and the client asks the server again (`pickerStale`, `PickerStore.forget`, #333): the
      ENCOUNTER row goes at once (and with it the D-pad's and the arrows' step and the hint lines' "encounter"), and
      the next START RUN plays the default and counts.
    - **A name the server does not know** (picker on; a page from another release, or a playtest's tuning): the
      start is refused (`400` `bad-request`, "No such encounter."), the player stays on the start screen with that
      line under the weapon's name, and the row's choice goes back to the default, so the row never reads the
      refused name back (`afterRefusedStart`, #457; [`controls.md`](controls.md) §5).
    - **Why the refusal has no code of its own** (#483, decided 2026-12-18): the client reads "refused for its
      encounter" from a `bad-request` answer to a start that named one (`pickerStale`). `bad-request` is also what a
      weapon that cannot fight and a playtest room list (`rooms`) answer, so such a start, if it named an encounter
      too, also puts the row back on the default and asks `GET /health` again. That is all it costs, and neither can
      be sent from the game's screens: the weapon is the one taken from the rack, and `rooms` comes only from
      `window.__iot.startRun`. An exact answer would need a new error code, and a new code is a breaking wire
      change: a page from before it does not know the code (`isApiErrorBody` checks it against the list), reads the
      answer as no answer at all and plays the run uncounted, the thing #351 ruled out. So it stays an inference
      until a refusal a player can reach needs telling apart; then the code comes with a `PROTOCOL_VERSION` bump.
  - **Keep encounter names** (append-only): a run's end replays the encounter recorded at its start,
    so a name stays in `run.encounters` (its rooms may change) as long as runs on it may be open. A
    run whose recorded encounter the server no longer knows can't be replayed: its end closes it as
    abandoned, settling nothing (its consumables never left the pack), and answers `no-run`.
  - `encounterOf(tuning)` (`packages/sim/src/tuning.ts`) reads the choice; an unknown name is refused,
    and a tuning with both `encounters` and the old `run.rooms` is refused. A tuning made before
    encounters (the frozen fixtures, older records) has only `run.rooms`, which is read as its one
    encounter (`legacy`), so those records replay unchanged.
- **Rooms:** an encounter's rooms are stitched from the hand-made templates in
  [`rooms.json`](../../packages/shared/data/rooms.json), chosen and ordered by the seed; a room whose
  encounter names its template plays that one instead (the seed's shuffle is drawn either way, so
  naming a template moves no other number).

  | Tile     | Meaning      |
  | -------- | ------------ |
  | `#`, `o` | wall         |
  | `.`      | floor        |
  | `P`      | player start |
  | `S`      | spawn point  |
  | `D`      | exit door    |
  | `C`      | chest        |

  The file is validated on load (`validateRoomsData`): even rows, legend characters only, a closed
  border, one `P`, at least one `S` and one door, every `S`, `D` and `C` reachable from `P`, and the
  chest clearance. The sim takes only checked templates and never pads a row. The rules and the
  messages are in [`content.md`](content.md) ("Room templates").

- **Waves:** each room has its waves in `run.encounters[name].rooms[i].waves`. A wave is a map from enemy kind to
  count (`{ "peeling": 4, "nutshell": 1 }`); a kind it leaves out is none, and a key that is no
  enemy kind is refused when the tuning is compiled. Its enemies spawn in the table's order
  (`ENEMY_KINDS`: Nutshells, then Peelings, then Scratchers; a new kind is appended). The door opens when the last
  wave is dead, and walking into it loads the next room. In `cave`, room 3 is the tough one, with Nutshells.
- **Chests:** every room has one (`C`). A chest is solid (§2). It opens when the Kindled touches
  it, its edge within `run.chestOpenReachPx` of the chest's edge, at any time; it spills its items
  and stays standing with its lid open, **still solid**. Its contents are **scripted by the order
  chests are opened in the run**: `run.chests[n]` for the n-th chest, clamped to the last entry (the
  first chest gives 2 Rations). Room templates keep two tiles of floor clear all round every `C`
  (`CHEST_CLEAR_TILES`, `packages/shared/src/rooms.ts`), so a chest never closes a corridor;
  `packages/shared/test/rooms.test.ts` reports the templates that break it (GAME DESIGN owns the
  layouts).
- **End of a run:** death, or clearing the encounter's last room (room 3 in `cave`).
  - Sparkglass kept: 100% on a clear, `run.sparkglassKeptOnDeath` (50%) on death.
  - The results screen shows time, rooms (cleared of the encounter's), kills, perfect dodges and
    three Sparkglass rows that add up, in the order FOUND, STOLEN, KEPT (GAME DESIGN's ruling, #460):
    - **FOUND** (`runResults().sparkglassCollected`) is the wild glass the Kindled picked up, stolen
      glass included: what it carried at the end (`RunState.sparkglass`) plus `sparkglassStolen`.
      Glass a thief took and then dropped is counted once if it is picked up again; left on the
      floor when the run ends (a death, or a run that ends first), it is in no row, as wild glass
      never picked up is not.
    - **STOLEN** (`sparkglassStolen`) is what thieves got away with (`stats.stolen`) plus what an
      enemy still in the room holds when the run ends (GAME DESIGN's ruling on #480, built in #487):
      a death, or a clear, while a Scratcher that has taken glass has not left. That glass was taken
      from the pack and not given back, so it is STOLEN and in FOUND. `runResults()` adds each living
      enemy's `carried` as it reads the state; `stats.stolen` and the state do not change, so no
      replay or state hash moves, and the rows are the same whether the thief's clock ran out before
      the end or not. As built only the death happens: a hostile thief keeps its room fighting
      (`holdsRoom`), so no run clears while one holds glass; the rule covers the clear all the same.
      The row is shown only above 0.
    - **KEPT** (`sparkglassKept`) is what comes home, worked out on what was carried at the end: all
      of it on a clear (FOUND minus STOLEN), `run.sparkglassKeptOnDeath` of it, rounded down, on a
      death (half of FOUND minus STOLEN). #460 and #487 changed FOUND and STOLEN only; KEPT is as it
      was.
    - Example (`docs/screenshots/460/results.png`): FOUND 16, STOLEN 2, KEPT 14.
    - The sum is drawn (ART's ruling, `readability.md` §4, built in #491): when the STOLEN row is
      shown its value is drawn with a minus (`-2`) and a 1 px rule sits above KEPT's value, 40 UI px
      wide, ending where the values end, with 2 clear px above KEPT's capitals. Without a STOLEN row
      there is neither. The rows and the rule are `apps/client/src/game/resultsRows.ts`; the results'
      numbers are unchanged (`sparkglassStolen` stays positive). Shots: `docs/screenshots/491/`
      (`tools/screenshots-491.mjs`).
    - The KEPT row's name (GAME DESIGN's ruling, #492, built in #505; `keptLabel` in
      `resultsRows.ts`): on a clear `SPARKGLASS KEPT`, with no percentage (the sum says it, and a
      "(100%)" there read as a share of FOUND); on a death `SPARKGLASS KEPT (50%)`, where the number
      is the run's own compiled `run.sparkglassKeptOnDeath` (`Params.run.keptOnDeath`, permille to
      percent, a tenth shown only when there is one: 333 reads `(33.3%)`), never a literal, so the
      label follows the tuning, an F2 edit during the run included (the scene reads the number the
      run ended with). Shots: `docs/screenshots/505/`.

## 10. Consumables

Two item slots (`consumables.slots`), keyboard Q and F, gamepad D-pad left/right. Using an item is
instant (no move, not buffered, any time but dead); a press on an empty slot does nothing. The slots
start as the run config's `items` say (one `{ id, count }` per slot, capped at `stackMax`; absent,
empty): the server fills them from the pack at the run's start, and the sim never reads the
inventory ([inventory.md](inventory.md) "Runs"; the record carries `items`, so a replay starts the
same). Items found in chests go onto a stack of the same item first (capped at its `stackMax`), else
into an empty slot; the chest's `chestOpened` event says what went in (`count`), what it held
(`found`; the rest waits in the run's loot) and whether its room was Calm, fully cleared, at the
opening tick (`roomCleared`). The server settles the finds after the run: a death keeps none of
them (#209), a left run only those of chests opened with `roomCleared`, and found Rations are credited up to 5 a tide
([inventory.md](inventory.md) "Runs"); the finds not credited are reported as lost, and the results line says so
(`RATIONS  USED 1  LOST 3`, #342). The flag is an event field only, so no run's state hash
changed.

- **Ration** (`consumables.ration`; the item `ration` in `items.json` carries its name and card):
  heals `healFraction` of max HP spread evenly over `durationMs` (the heal pauses with hitstop, like
  everything else), never past max HP. Using another while one runs adds its heal to the pool and
  restarts the clock. A slot holds up to `stackMax` (5), the slot's cap, not the item's. While the heal
  runs, the health panel lights the frame of the slot the `itemUsed` event named, its last Ration
  included, and of no other slot; eaten from both slots during one heal, both are lit until it ends
  (client only: `apps/client/src/game/healSlots.ts`, #608; the look is [`readability.md`](readability.md) §3).

## 11. Feel toolkit (presentation)

The client adds juice from `tuning.json` → `juice`. None of it affects the sim. Colors and shapes
follow [`readability.md`](readability.md).

- Scaled screen shake, using the hit's `shake`.
- Hit flash: the struck target turns white for `juice.hitFlashFrames` (1–2) frames.
- Chipped-pixel shell particles, plus a ring and "CRACK"/"BREAK" when a layer breaks.
- Core flare on death.
- Perfect-dodge afterimage trail, flare and a tint during slow-mo.
- Slash crescents for lights; the thrust line and the drawn-back charge stance with the growing
  hook-tip pixel for the heavy; the Haul's cord (links, hook glyph, taut on a hit).
- The charge meter under the player.
- Camera lead toward the aim.
- Render interpolation between ticks.

**Hitstop and slow-mo:**

- **Hitstop** is simulated: frozen entities.
- **Slow-mo** is the client stepping the sim more slowly in real time. The sim only counts down
  `slowmo` ticks, so replays are unaffected.

## 12. Tuning workflow

- **F2** opens the tuning panel: a slider for every numeric value in `tuning.json` (all move
  timings, cooldowns, armor windows, weight-class multipliers, the thrust, the Haul, the
  consumables, the Nutshell's layers and regrow, the soft-lock angles, …), a select for enums (an
  enemy's `weightClass`, an ability's `kind`, and the run's `encounter` while the server's encounter picker is on, §9), read-only flags (`locked`), and the gamepad preset.
  - Changes apply live and are recorded into the current run's record, so the run still replays.
  - New runs take the current values as their config.
  - **Export JSON** copies the values in the file's exact shape to paste over `tuning.json`.
- **F3** shows FPS, tick, entity count, seed, the last input, and the state hash.
