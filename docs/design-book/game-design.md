# Islands of the One — Game Design Book

Oct 8, 2026 · @David Koplevatskii

A browser game where you wake as one of the Kindled, claim a small Shard drifting in the Hollow, grow it into a village by idle skilling, and sail a ship across a shared map into short action-roguelike encounters, alone or with a party.

This tab is the game itself: vision, mechanics, combat and the social layer. The rest of the book: Workstreams (who owns what, roadmap, decision log, chat prompts), Lore & setting, Art direction & visual briefs, Engineering (architecture, repo, agent rules) and Operations (the running server). Terms follow the lore glossary.

## Vision & pillars

- **One shared world.** One world server for everyone. Everyone sails the same Hollow and sees other ships. The world visibly changes because of what players do together, and that cooperation is secretly the heart of the lore.
- **Idle at home, active abroad.** The holding progresses while you're away. Sailing and fighting are short, hands-on sessions.
- **Small, readable combat.** Top-down 2D pixel art, a few abilities, runs of 5–15 minutes. Fun first, depth later.
- **Together without friction.** Visiting, trading and co-op take one click and never require being online at the same time, except for co-op runs.
- **A mystery that rewards sharing.** Lore arrives in fragments (item text, traces, guestbooks, server events) that players piece together as a community.

Scope for now: built for me and my friends. No monetization at the start; cosmetics may come later.

Not building:

- A seamless real-time MMO world with combat on the map.
- PvP at launch.
- 3D, voice chat, or a native client.

## Setting at a glance

The One withdrew to make room for the world; its first shape, the Firstborn Form, shattered into Shards that drift in the Tehiru (the Hollow). Every mechanic below has an official in-world explanation and a secret one; details in Lore & setting.

| Element | What players see | Mechanic |
| --- | --- | --- |
| **The Hollow** (Tehiru) | A luminous sea of absence that makes things forget their names | Erosion of unprotected land; sailing needs a Veil |
| **Shards** | Islands; your own is your *holding* | Home base, wild islands, surfacing Shards |
| **Pillars** | Chained Watchers, Ophanim-like Wheels and dreaming Nephilim holding the big Shards | Regions with distinct flavor and dungeons |
| **The Writ** | A clay tablet inscribed with your island's Name in the Old Letters (Hebrew) | Upkeep and growth of the holding |
| **Sparkglass** | Fallen light hardened into crystal; Concord-sealed beads are the Hollow's money | Writ fuel and currency, found only on voyages |
| **The Old Letters** | The Hebrew alphabet as the world's script: names, seals and sigils | Plot sentences, combat seals, maker's marks, Veil names (Lore §4.5) |
| **The Kindled** | Players: settlers with no past, clay-grey skin with points of light, and a blank Writ | No races; cosmetic Remembrance choice sets starting clothing |
| **Factions** | Concord of Pillars, Scriptorium of Washed Names, the Unwritten, the Choir Remnant | Quest-givers, lore NPCs, raiders, ruin guardians |
| **Enemies** | Husks (qliphoth), the Unwritten, the Choirs (Ophanim, Seraphim, Cherubim, Malakhim), Dream-Spawn | Encounter enemy families |
| **The Three Withheld** | Coil Beneath, Unfelled, Eclipse | Server-wide world bosses |
| **Works** | Server-wide community projects | Open new regions (secretly: Sutures) |
| **The Tree of Routes** | Ten Pillared Cities named for the sefirot, twenty-two routes marked with the Old Letters; one road out of Malkhut. At each Telling's end the map tears into two halves | Hub and route layout; finished Works light their route's letter |

## Core loop

The holding produces the basics while you're away. Voyages produce what the holding can't. Each loop creates demand for the other.

```mermaid
flowchart LR
    A[Holding<br/>idle skilling] -->|food, tools, potions,<br/>ship parts| B[Ship]
    B -->|sail the Hollow| C[Encounters<br/>action combat]
    C -->|Sparkglass, rare materials,<br/>loot, lore fragments| A
    A -->|stall goods| D[Other players'<br/>holdings]
    D -->|trade| A
```

- **Holding only:** wood, stone, crops, basic metal, crafting, cooking.
- **Voyage only:** Sparkglass (Writ and Veil upgrades), rare ores from other Shards, blueprints, Husk and Choir parts, lore fragments (Washed Tablets, traces).
- **Gate:** the letters stitched into the Veil decide how deep the ship can sail, and each ship tier how many sail with you. Each Writ line unlocks more plots and skills. Sparkglass is both fuel and money: every bead burned in the Writ is a bead not spent at the counters, and every bead spent is a bead not burned.

A player who only idles stalls at the next Writ line. A player who only fights runs out of food and repairs. The city is the third leg: wild glass is weighed into sealed gin at the Weighing, stone and glass go to the Works, and the Board of Works hands out the errands that send you back out.

## The Kindled: creation, names, death

**Character creation** (script: Lore §14.0). Remembrance first (Clay, Ash, Tide, Wing): it sets the starting clothing, the first Veil strip and which lore fragments arrive first, and nothing else. Then clay tone (grey-ochre, pale, red, river-dark), hair and build, all cosmetic. Tone, hair and build can be changed later at any Pillared City for 5 gin; the Remembrance never changes. No stats are chosen; weapons define the class.

**Names** (Lore §4.5). Character, island, boat and later guild names are free text in any language, 2–24 characters (until the pixel fonts have more scripts, only letters they can draw: Latin and accented Latin), shown as typed and written on the object in the Old Letters by automatic transliteration. They have no mechanical effect. Every name passes the safe-letters filter and an offensive-word check; a refused name shows "That name won't hold. Try another." at creation (no Writ there yet, Lore §14.0) and "The Writ won't take that name. Try another." for the island's Name. The island is named once, when the Writ is pressed; renaming comes later, at the Wet House. No line of dialogue ever quotes a player's name. A party's name is the Name of the ship it sails on.

**Death and return.** Death ends the run. The Kindled wakes at their own Writ post, on their own holding, and their boat is found anchored there. They keep every item of gear, every sealed bead, every tile and every codex and journal entry. They lose half of the wild glass and half of the unprocessed materials they were carrying, and those things are not destroyed: they sink into the nearest haze-bank of the ring they died in, where any haze-diver can bring them back up (see Haze-diving). The player's death count goes up by one; Tally keeps it too. **The rule, exactly** (ruled 2026-12-19, #501; the same half in two units: `tuning.json` `run.sparkglassKeptOnDeath` is `0.5`, `economy.json` `deathMaterialsKeptPermille` is 500 permille): the part that is *kept* is rounded down, so the part that sinks gets the odd one (5 slivers carried: 2 kept, 3 sink; 1: none kept). "Carrying" means what the run picked up (a thief's take already out of it), never what the Kindled brought in: gear, Rations and materials already in the pack are not halved, and found Rations are lost whole under their own rule (Preparation and death). "Unprocessed materials" is every item of kind `material` (logs, stone, grain, seeds, whatever is added later), each kind halved on its own with the same rounding; gin, gear, Rations, lore items and Sparkglass are not materials (the death rule for humming and deep glass is still open: GAME DESIGN rules it in M3, "The loop", on the task that lets a run drop and carry them, and no later than when #502, the users of `economy.json`, builds the settlement that reads the death rule; until then a death leaves them untouched, since no run can carry them out). The sinking halves are one drop in the haze-bank, as above. There is no gear loss and no durability loss. Hurting every time is a feel matter: a slow fade-in, the Writ's hum, nothing else.

**Tellings and carry-over** (Lore §13). A Telling lasts about nine months and ends at the Hush. Kept: account Remembrance and clothing, codex and journal, the learned tile lexicon, cosmetics and titles, holdings as unremembered plots that relight fast, and one Remembered Name as a keepsake. Reset: levels, items, ships and Writ lines. In addition, every Kindled who finished a Telling begins the next one wearing a **keepsake cloth**: a Veil-strip cloak stitched with their Remembered Name, carried over from the Telling before. It gives +5% holding yield and +5% Sparkglass from Husks per Telling completed, up to three Tellings (+15%), and it is the only thing that shows at a glance that a Kindled has been here before. Its in-world name and card text are LORE's to write; the numbers are starting values. Missing a Telling costs nothing but the cloak's next stitch.

## Progression

There is no character level (David, 2026-10-11). A Kindled is as strong as what they carry and what they built, and the number that gates it all is the Writ: Writ lines gate skill tiers, skill tiers gate recipes, recipes make gear. Death costs nothing here, so power can be real without being fragile. No durability.

**Where power comes from** (share of a Kindled's strength at the end of a Telling, as a design target for the economy pass):

| Source | What it gives | Share |
| --- | --- | --- |
| Weapon | Tier and inscription | \~35% |
| Armor, helmet, boots | Three slots, each one rule | \~30% |
| Holding skills | Indirect: what they make, capped by skill level | \~25% |
| The Shamur | +5% yield, +5% Sparkglass, +5% poise per Telling finished, cap three rows | \~10% |

**Weapons.** Each weapon has three **tiers**, each a Smithing recipe for the same weapon in better metal: tier 1 from the rack (iron), tier 2 (bone-ore steel, Smithing 20), tier 3 (deep metal from Ring III, Smithing 40). A tier adds +15% damage and +15% poise damage, and nothing else: the weapon's rhythm never changes with power. Each weapon also takes one **inscription**: an element-seal word from Lore §4.5 (אש, מים, רוח, אבן and the rest) pressed into the metal at the Forge. The inscription sets the element of bare-letter abilities (Five Stones ה, Haul ו) and gives every hit a small element rider: fire burns 3 damage/s for 3 s, water slows 20% for 2 s, air pushes 8 px, earth adds +5 poise. One inscription at a time; re-inscribing costs Sparkglass (pass 3).

**Armor, helmet, boots.** Three slots, each doing one kind of thing so a choice is readable at a glance:

| Slot | Does | Starting values | Made by |
| --- | --- | --- | --- |
| Armor | HP and poise (the player's own stagger bar) | Plain +20 HP; Marked +40 HP, +10 poise; Sealed +60 HP, +20 poise | Smithing (metal) or Weaving (cloth) |
| Helmet | One defensive rule | Perfect-dodge window +40 ms; or armored frames on the heavy's startup; or immunity to one status | Smithing |
| Boots | Speed and dodge | +5% move speed; or dodge distance +16 px; or dodge cooldown -10% | Weaving + Smithing |

The player's base: 100 HP, 50 poise (an enemy that breaks it staggers the player 500 ms), dodge as tuned in M1.

**Rarity** is three tiers named by the Old Letters' faces, and it is crafted, never rolled: *Plain* (no mark, no slot), *Marked* (the crafter's maker's mark; one Virtue slot), *Sealed* (the mark drawn on the skill's Watcher square with a doubled line; two Virtue slots). Marked needs the skill at 20 and one bone-ore; Sealed needs 40 and a Choir core or deep glass. A **Virtue slot** on gear takes a word tile the player owns, with a gear reading of its meaning: חזק (strong) +5% poise, מהר (swift) +5% attack speed, שמור (keep) halves what death sinks into the haze, אור (light) a longer perfect-dodge slow-down, שקט (quiet) Husks notice you later, and so on through the lexicon; the tile is not consumed. The Forge is the loot table and the quarry is where the loot is dug.

**How the holding feeds combat.** Smithing makes weapon tiers, metal armor and helmets; Weaving makes cloth armor and boots; Cooking makes Rations and food buffs (+10% HP for a run); Alchemy makes draughts (heal, status cure) and bombs; Tinkering makes deck gear and, later, the Thread-Lens; Scribing makes rubbings as consumables (the Figurehead stun) and stitches Virtues into gear; Mining and Woodcutting supply all of it; Deep-casting and Farming feed Cooking. Every skill has a reason to exist in a fight, and none of them gives a stat directly.

**Stats show as numbers in tooltips and as words on cards** ("sturdy", "keen"): the card is the lore, the tooltip is the truth.

**Depends on pass 3:** inscription and re-inscription prices, recipe material counts and the Sparkglass cost to burn a run seal into a weapon for good (below). The XP curves behind Smithing 20 and 40 are settled in Economy v1 (Holding & village): 83 and 738 hours of hands in the skill. A recipe's materials follow that section's rule of hours.

## The first two hours

The script (Lore §11.1, §14) gives every line; this table says where each beat happens, what it runs on, what it teaches and how long it should take. The guarantee holds: one finished quest (the Writ set and named, about minute 20) and one won fight (the cave, about minute 42) inside the first hour. The city visit stays short the first time and sends the player into the core loop with the errands list; hour two ends at the first haze-dive. Times are targets for the playtest, not limits.

| # | Beat (script) | Space | Systems used | Teaches | Min | Alpha |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Creation and the raft (§14.0–1) | Creation screen; raft on the Hollow map | Creation, names, inspect, traces | The Hollow takes; you have one memory; traces | 3 | Yes |
| 2 | The first island (§14.2) | Own holding (unnamed) | Stations, one active action, Woodcutting, Mining, Kesh dialogue | One action at a time; wood regrows, stone goes deeper | 7 | Yes |
| 3 | Setting the Writ (§14.3) | Own holding | Writ post, island name, plots, plot sentence, Sparkglass feeding, Farming offline. **Quest 1 done.** | What a Writ is; fuel and money; two-day hold; death returns you here | 10 | Yes |
| 4 | The first voyage (§14.4) | Own holding, then the Hollow map | Patch-skiff build, boat name, drift-sail, autopilot, ring edge, locked haze-bank, a wild Shard | Sailing; the Veil sets depth; wild rocks run out; one Writ per Kindled | 8 | Yes |
| 5 | The wreck and the cave (§14.5) | Wild Shard, then encounter | Weapon rack, combat, Husks, wild glass, traces. **Fight 1 won.** | Weapons define class; break the shell first | 8 | Yes (M1 combat) |
| 6 | Tally (§14.6) | Wild Shard, then the map | Rival/companion flag, death count, journal | Others wake too; Remembrances differ | 3 | Yes (dialogue only) |
| 7 | The waymark (§14.7) | Hollow map, calm radius | Rubbing, Veil growth, Choir-hand subtitles | Letters lengthen the Veil; the Choirs exist | 3 | Yes |
| 8 | Malkhut (§14.8–14.14) | Pillared City | Harbour board, lighting, Board of Works, registry and bead, Beacon footing, rim-band, cipher leaf, chart, journal errands | The hub; the Concord counts; Works; the three factions | 18 | Yes (walkable from M4; harbour tender before) |
|  | **Hour one ends** |  |  |  | **60** |  |
| 9 | Home again | Own holding | Rim-band fitted, harvest, second tile, Writ fed, weapon rack | Offline progress paid off; certification | 8 | Yes |
| 10 | Charting the shallows | Hollow map, 2–3 wild Shards | Shared gathering, chart discoveries, traces, a surfacing Shard | Wild rocks are shared and finite; the chart pays | 15 | Yes |
| 11 | A second cave | Encounter | Full Hookblade set as unlocked, Nutshells, first consumable | Poise; preparation | 10 | Yes |
| 12 | Back to Malkhut | Pillared City | The Weighing (wild glass to gin), the Beacon, a petition turned in, the lighting if it falls now | Money; Works progress is everyone's | 10 | Yes |
| 13 | Kesh: "the haze keeps what it takes" | Own holding (Kesh's rock) | Haze-diving taught; the trade of an odd catch for a tile | Lost things can be found | 5 | Yes |
| 14 | The first haze-dive | Haze-bank | Haze-diving v1 | What the Hollow took comes back | 10 | Yes |
|  | **Hour two ends** |  |  |  | **\~120** |  |

Before M4 the city is a harbour tender: Iltani's skiff meets the player at the breakwater, registers, trades, hands out the first Work as a solo petition, and the rest of beat 8 waits for the walkable city. Later than the alpha: Tally fighting beside the player, the Weighing's full stall economy, Yesod's own first business, Remembrance threads.

## The shared overworld

One persistent map of the Hollow that everyone shares, shown at two zoom levels. There is no combat on it; danger on the map starts an encounter instance.

### Hollow map (sailing)

- Top-down 2D map of Shards in five rings (Lore §12.2): Malkhut at the center in Ring I, the Tree of Routes fanning across the northern half, one ring deeper per step, Keter on the rim in Ring V. The southern half has no cities: wild Shards, raider haze, haze-banks. Ring borders are soft: danger rises smoothly with distance, and ring names are planning bands.
- Pillar types mix across the rings (Mercy cities hold Sleepers, Severity cities Watchers, Balance cities Wheels, Keter none) and grade from easier near the center to harder toward the rim. Which city stands on which Pillar: Lore §12.3.
- Hub layout follows the **Tree of Routes**: ten Pillared Cities and twenty-two routes in the Gra arrangement (Lore §12.4). Malkhut has one road out, ת to Yesod. Every route has a stele at both ends; its letter is the rubbing taken there, stitched into the Veil. Routes light up as a constellation once Works finish them (lore Layer 5). Every generated letter sequence passes the safe-letters filter (Engineering).
- You set a course; the ship sails in real time. Other ships are visible, with names, and can be hailed or invited to a party. Inside a city's calm radius nothing intercepts you.
- **Autopilot keeps sailing while you're offline.** Your ship arrives even if you close the tab. If danger appears on the route while you're away, the ship drops anchor and waits for you.
- The ring edge: sailing past what your Veil can hold, the Veil strip frays, the boat slows to a crawl and turns gently back (see The ship).
- Map events: Hollow Storms, wrecks, Unwritten raider fleets, surfacing Shards, coils of the Coil Beneath, the Eclipse crossing (all Writs drain at twice the rate while it flies; the Eclipse is a later event, so no key exists yet, see Economy v1).
- **Scope** (Lore §12.5): M3 solo, Ring I, Malkhut as a harbour tender, 6–8 wild Shards. M4–M5: Malkhut walkable, 8–10 Shards, the Tav Beacon. Friends alpha: Ring I plus the north of Ring II, Malkhut and Yesod, \~10–12 Shards plus 2–3 in Ring II, the ת route sailable. Post-alpha: Ring II in full with Hod and Netzach.

**Charting.** The chart is personal and inks on its own: anything that comes within the player's sight radius on the map is charted, with the toast "Charted: …". Home and the city are pre-inked. Points per first discovery: wild rock 1, haze-bank 2, wreck 2, cave mouth 2, a trace read 1, stele 3, surfaced Shard 3, first set foot on it +2. Points buy Kallistos's leaves (10 per leaf) or, once every leaf is bought, 1 gin each. A charted thing that is gone (a rock that came apart) stays on the chart greyed, which is how the chart tells its own history.

**Shared rocks and depletion.** A wild rock is one resource pool for everyone on it (30 logs, 40 stones to start, scaled by ring). Its tooltip names what is left in words, never numbers: "Most of it left" (above 60%), "About half", "Nearly gone" (below 20%), and "Someone else is taking from it too" when another Kindled is on it. The rock greys visibly at 50% and 20%; at 0 it comes apart and leaves the map.

**Surfacing Shards.** The server keeps each ring's count of wild rocks topped up (Ring I: 12). A surfacing is a map event everyone nearby can see; the first player to land gets the toast "First set foot.", a Finds row under their bead number and the chart points. On every player's first charting trip one surfacing is scripted within sight if none has happened in the ring in the last 10 minutes, so the first hour-two trip always shows one; in solo builds it is simply scripted. A new rock holds a scripted sliver under its third stone the first time only.

**Traces.** Any trace spot (smooth rock by a landing, a cave mouth, the place a player fell) takes a Sign: free text up to 60 characters, through the safe-letters and offensive-word filters, never quoted by any line. One trace per player per spot, overwritable by its writer; a spot shows its five newest, newest first, with the writer's name small beneath. Traces last the whole Telling and become pre-dated traces in the next. Reading a trace is worth 1 chart point; the journal counts traces left and read. Solo builds seed scripted traces (Tally's, Kesh's old hand) where the script places them.

### Spaces and interaction

Every place the player can be is one of six kinds of space. Hub locations are walkable top-down scenes: the player moves freely, walks up to things, presses interact, and gets a tooltip, a dialogue or a short scene. The script (Lore §14) describes what a player can do in a space, never a sequence to follow.

| Space | Walkable | Who you see | What you can do | What persists | Players |
| --- | --- | --- | --- | --- | --- |
| Pillared City | Yes | Everyone in the city, live | Talk, trade, use counters and stations, read boards, party up, chat, attend the lighting | Everything: boards, tallies, Works progress | \~100 per copy; a second copy opens above that (later) |
| Own holding | Yes | You; visitors who are there live | Gather, build, name plots, feed the Writ, set the active action, fit the rim-band, swap weapon at the rack | Everything | 1 + visitors |
| Visited holding | Yes | A snapshot of the holding; the owner if online; other visitors live | Buy at the stall, gift, sign the guestbook, help once a tide | Guestbook, gifts, stall sales | \~8 |
| Wild Shard | Yes | Everyone on that rock, live | Gather (shared pool), read traces, enter a cave or wreck, leave a trace | Resources taken, traces, the rock's remaining size | Open |
| Hollow map | No: you sail | Ships in nearby regions, with names | Set a course, hail, invite, dock, enter a haze-bank | Positions, events, surfaced Shards | Open |
| Encounter | Yes | Your party only | Fight, open chests, read traces, pick up loot | Nothing but what you carry out; traces left at the entrance | 1–4 |
| Haze-bank | Yes, in fog | Your party only, no combat | Haze-dive: follow sounds and shapes, pull out lost things | What you bring out; what you leave stays for the next diver | 1–4 |

**Interactables.** Seven types, each with one verb on its prompt:

| Type | Verb | Examples | Response |
| --- | --- | --- | --- |
| Inspect | Look | Trace, painting, the sea, a cut branch | Tooltip; a short scene the first time, if the script has one |
| Talk | Talk | Kesh, Iltani, Tabita, Kallistos, Tally | Dialogue with a topic list |
| Use | Use | Writ post, plot, tithe-bowl, Beacon footing, stele (rubbing) | Panel or short scene |
| Station | Work | Tree, stone, pier, forge, counter, stall, Weigh-House | Sets your active action, or opens the trade panel |
| Board | Board | Your boat, Kallistos's reading-boat, a Fleet tender | Switches space |
| Sign | Sign | Guestbook, harbour board (automatic), trace spot | Text entry |
| Pickup | Take | The Glowing Shell, a washed-up find, a haze-dive find | One press, no panel: the thing goes to your pack through the server and leaves the world (or, for a shared pool, shrinks it) |

**Why Take is its own type.** A Use opens a panel or a scene and can be repeated; a Take is one press that moves one thing into your pack and is gone. It must not become a Use because the prompt then lies about what happens, and because the server treats it differently: a Take is a grant (`inventory.apply`, reason named for the pickup), checked against the item list, never decided by the client. Inside an encounter loot is taken on contact and shows no prompt (see The prompt); everywhere else, a hub, a Wild Shard or a haze-bank, a pickup shows "Take". Who may take what (one per player, or first come, or a shared pool) is a field of the pickup's definition, not a new type.

**Claims and what the player sees.** A claim is kept by the server **per Kindled and per definition** (`interactables.json` `definitions[].id`), never per placement: a placement has no id, and one definition may stand in several cells, so moving or adding a placement never orphans a claim, and taking a thing from one cell of its definition spends it everywhere. A thing that must be taken separately in two rooms is two definitions. `one-per-player` is spent once, ever: the claim is written in the same transaction as the grant, only when the grant succeeds, and is never given back (the item can be sold, eaten or lost; the pickup does not return). `first-come` and `shared-pool` keep one counter per definition for the world they stand in (the world is the Telling's id until a shared space, such as a party's Shard, has a world of its own and passes its key), **and also one claim per Kindled**: a share is one take, a Kindled takes at most one share of a definition per world, so one Kindled can never empty a pool or hold a `first-come` thing against everyone else; the per-Kindled claim is written in the same transaction as the counter and the grant, and is never given back, like `one-per-player`. A Take is accepted from any Kindled with an open run in a room where the definition is placed; the server does not know the cell or whether the room is Calm (a run is replayed only at its end), so those stay the client's to hold to, and what a false press can gain is exactly one share. When the press succeeds, the thing leaves the taker's world at once (the room's next frame, no animation to wait for), a float reads `+1 <ITEM NAME>` in the pickup float's form, and the cell is left bare (ART draws the bare cell where the thing stood; a stain, a hollow). **This holds for `first-come` and `shared-pool` too (confirmed #455):** a successful Take always answers that the thing is gone for the taker, even while the pool still has shares, because a Kindled holds one share per definition and a heap that stayed on screen would offer a prompt that can only be refused; for the other Kindled of the world it stands until the pool runs out. The share is read before the pack: a Kindled that already has its share is told "already taken" even with a full pack, never "Your pack is full.", since emptying the pack would not let it take again. In a party, `one-per-player` leaves only the taker's world: the others still see it and take their own, and nobody sees another's take. A refused Take (the pack is full) leaves the thing standing, the prompt stays, and the one-line answer is "Your pack is full." (LORE's words), **shown on every refused press**: it is the reply to an action, not a hint (the "shown once" rule below is for hints that come before the player acts), so a second press gets it again; it replaces the line on screen, never stacks. A pickup is never taken on contact, in or out of an encounter: it must be chosen. In an encounter its prompt shows only while the room is Calm, like every prompt there.

**Open placement.** None of the five shipped templates (Shell Gallery, Crossing, Narrow Hollow, Core Ring, Spill) is the second cave's third room (a round chamber, a stained plate, the Shell at its centre), and encounters are not yet tied to the Lore's rooms. Until that room is drawn, the one place that exists is a stand-in cell in the Shell Gallery, (16, 6): the open floor between the two pillar pairs and the central block, 10 rows north of the start and clear of every spawn point and chest. Whether to ship it there before the room exists is David's call and is not decided; with the cell empty in the data, nothing shows.

**The first Pickup: the Glowing Shell.** Definition `glowing-shell`, type Pickup, item `glowing-shell` (kind lore, stack limit 1, so one carried at a time, taking one pack slot of its own: the pack's `slotSize` for lore is 1 and everything else is packed round it; **the stack limit holds in the pack too** (built, #456): `inventory.apply` refuses a change that adds to a pack stack past the item's `stackLimit`, so a second Shell cannot enter a pack that holds one, whatever the way in. The limit is per place: one Shell in the store and one in the pack are allowed. A refused Take shows "Your pack is full."; a refused move from the store to the pack shows "Pack: Glowing Shell full (1).", mirroring the store's "Store: Twisted log full (9999)." (the wording of both lines is LORE's to change)), quantity 1, claim `one-per-player`. It is the scripted first Shell of Lore §14.17: once per Kindled, in the second cave's third room. The later Shells (a Husk lifted whole, Carrying a Glowing Shell out whole, below) are a separate way in and are not this pickup, so "bring me three" is not blocked by the claim. `clearTiles` stays 2: the prompt's reach is one tile, and two keeps a spawn point, the start or a chest out of it. The room itself does not exist yet (see Open placement, above).

**A placed pickup does not block.** The standing Glowing Shell (and any placed pickup) has no collision: the Kindled walks through it, drawn y-sorted. Only a chest is solid in a room (`combat.md` §2), because a Husk can be behind it and it shapes a fight. A pickup is walked up to and pressed, then it is gone; a body in the cell would make the sim know the interactables' cells, which the server and the sim deliberately do not (see Claims, above), and would buy nothing: `clearTiles` already keeps spawn points, the start and chests out of its reach. No sim change.

**The prompt.** Walking within about one tile of an interactable shows its tooltip and the verb; the mouse's hover does not (ruled: one rule for every device, and touch has no hover). A tooltip that showed from across the room would offer a Take the press cannot do, so the prompt means "you can do it now". The inventory's own tooltip (hover with the mouse, focus on the pad) is a separate thing and stays. One interact input does the thing (see Controls). Inside an encounter, chests, loot and traces open on contact instead and show no prompt, so combat never needs a second button; the prompt returns once the room is Calm (see Controls: input contexts).

**Three sizes of response.** A tooltip never stops you. A dialogue opens a topic list (the "Ask Kesh…" branches in the script are topics; new topics appear as the player learns things) and closes when you walk away. A scene is a short, skippable camera moment used only for firsts: the post rising, אמת burning in, the Herald speaking, the lighting.

**Hints and errands guide without step lists.** A hint is one line, shown once, when it first becomes relevant (the refusal of an action the player just made, such as a full pack, is an answer and is shown every time). Errands and quests point at places and people, not at actions: each has a place (a soft marker on the map and the minimap) and, if there is one, a person (a small glyph over their head). The journal lists errands in the script's words. Nothing in the UI says "press X to…" except the controls screen.

**Calm radius.** Every Pillar thins the Hollow, so each city sits in a calm radius: no encounters start, no raiders intercept, no map events spawn and no Husk appears inside it. Malkhut's reaches a little past the ת stele, so the Herald is always met in calm water. Starting value: 3 map tiles around the city; deeper cities keep the same radius in rougher rings.

**UI toasts.** A toast is one line, bottom left, above the consumable slots, in the body font with a small glyph for its kind; it holds 3 s and then blinks out in one frame (toasts never fade), at most two stack, and it never takes input. Toasts are the only system voice besides hints; everything else is a tooltip, a dialogue or a scene. The text is final where the script gives it.

| Toast | Trigger | Glyph | Text |
| --- | --- | --- | --- |
| Charted | A thing comes into sight on the map for the first time | Chart pen | Charted: Kesh's rock. (the thing's short name) |
| First set foot | Landing first on a surfaced Shard | Footprint | First set foot. |
| Trace left | A Sign is committed | Scratch | Trace left. |
| Pressed | A codex or journal tablet is created or grows | Tablet | Pressed: The Old Letters. / Pressed: the Scriptorium (a new line). |
| Hearth-warm | Standing in the square through the lighting | Ember | Hearth-warm until the next lighting. |
| Danger: anchor | Autopilot stops at a storm or a raider sail | Anchor | Your boat has dropped anchor. |
| The full of the tide | The hour, anywhere in the world | Bell | The full of the tide. The hearth is being lit in Hearth Square. (five minutes before: The Tide Bell. Five minutes to the full.) |

**While you were away** is not a toast but a card: it opens over the holding on the first log-in after an absence of 30 minutes or more, dismissed by any input. A shorter absence gets no card and never adds up with the next one: what it made is simply in the baskets, and any toast it would have raised (a skill level, the Writ low or dark) shows on return instead. Up to six lines, in this order, each only when true: time away in tides and hours; what every station made ("Field: 14 pale grain, in the basket"); the Writ now ("Writ: about four days left" or "Writ: dark since …; the outer line faded"); visitors and guestbook ("2 visitors; 1 signed the book"; "A new entry in the book" counts only system entries of the Youth or a faded plot already in the book at log-in, see Visits; the owner's own faded-plot entry is written at the feeding, after the card, and is simply found in the book); the Board ("Your tile was read at the lighting: given most"); Hearth-warm remaining. A seventh line, "More in the journal", when anything was cut.

**Herald subtitles.** A Herald line is drawn stroke by stroke right to left as pale-gold Choir-hand letters. Letters the player has resolved (three per cipher leaf, corrected by stele small print) ink black as they arrive; unresolved ones stay pale gold. Under the glyphs a plain-text line shows the resolved letters as common-tongue sounds with a middle dot for each unresolved one, plus the one phrase the script always gives in full (…guard the way…). With all seven leaves the whole line reads. The same rules draw waymark small print on hover.

### How it stays cheap

Movement is sent as intent, not position: `from, to, startTime, speed`. Server and clients compute where any ship is at any moment, so a ship costs one message per course change, not per frame. The map is split into regions; clients only receive ships in regions near them.

## Encounters & dungeons

All combat happens in instanced, procedurally generated encounters: real-time, top-down, 2D pixel art, lasting 5–15 minutes.

| Encounter | Trigger | Typical enemies | Size | Length |
| --- | --- | --- | --- | --- |
| Boarding fight | Unwritten raiders intercept you on the Hollow map | Scratchers, Blank Captains, Veil-Cutters, Choristers of the Fled | 1–3 rooms | 2–4 min |
| Cave / ruin | Entrance on a wild Shard | Husks; Choirs in pre-Shattering ruins | 3–5 rooms, one floor | 5–10 min |
| Pillar dungeon | Entrances on Pillar Shards: oath-vaults (Watcher), rotating halls (Wheel), dream-caves (Sleeper) | Choirs, Dream-Spawn, Husks | 2–4 floors, boss | 10–15 min |
| Deep dungeon | Rare entrances in outer rings | Mixed; Gatekeepers on final floors | 2–4 floors, boss | 10–15 min |
| World boss event | Server event for one of the Three Withheld | Withheld + Dream-Spawn adds | Arena / boss segment | 5 min per attempt |
| Haze-dive (no combat) | Steering into a haze-bank on the Hollow map, once Kesh has taught haze-diving | None; shapes and sounds in fog | One fog scene | 1–3 min |

**Who picks the encounter** (David, 2026-12-11, #315). The player never chooses an encounter from a list. An encounter belongs to a place on an island (a cave mouth, a ruin, a Pillar's entrance, a raider's intercept); the player goes there and the place decides what is inside. Some encounters are random (generated from the place's kind and the seed), some are pre-designed (quest encounters, hand-built for a story beat). The start screen's encounter picker exists only for development and testing: it is shown behind a server flag (dev task #330) and is not part of the game.

**Pillar dungeon rites**

Each Pillar type gives its dungeon one rule taken from its myth.

- **Watcher oath-vaults: Oaths of Hermon.** At each floor's altar you may swear an Oath, a run modifier such as no healing, faster enemies or a shorter dodge, in exchange for better loot, as the Watchers bound themselves together on Mount Hermon (1 Enoch 6). Oaths stack and cannot be broken mid-run.
- **Wheel halls: the Palaces.** Floors are palaces (heikhalot) of the lost Throne-Chariot, after the Hekhalot ascents through seven palaces. Each exit gate is shut with a seal: find its matching seal-piece on the floor, or break the guardian holding it.
- **Sleeper dream-caves: the reading.** Each floor has a prophetic mural that foretells the next floor's layout and which enemies re-dream. Reading it costs a few seconds, as the giants sent Mahaway to have their dreams read.

**Haze-diving (v1).** Haze-banks are patches of thick light on the map where the Hollow keeps what it took. A haze-dive is a short walkable scene in fog with no enemies. The player's light-freckles are the timer: they dim over 90 s, faster while carrying something (each item held cuts 10 s). Lost things drift in the fog as shapes and sounds; walking up and taking one (interact) adds it to your hands, up to three. Found there, as a weighted pool per ring: lost sacks (what players lost on death in that ring, each a real sack holding exactly what was lost; the diver who takes it gets it, including the one who lost it), tablet scraps, odd catches for Kesh, and unpicked Veil-strips. The first dive is scripted: a lost sack (a real one if the ring has any, else a scripted one with 3 slivers and 5 stone), the bell, and an unpicked Veil-strip. Two things from the script are kept in v1 because they cost nothing: the \*\*pouring sound\*\*, a point of interest at the far edge that cannot be reached, where the light drains three times faster within five tiles of it (a door for a later layer); and the \*\*faded figure\*\*, a grey Kindled-shape at the edge of the light whose one step away ends the dive, scripted on the first dive and 1-in-10 on later ones, never interactable. Kesh teaches haze-diving in a first-time scene on the player's own skiff once they have a counting bead and have returned from the city; until then haze-banks refuse the boat. When the light runs out, or when the player walks back to the boat, they surface with what they hold. A haze-bank refills with lost things over time and never empties for good. Party dives share the fog and the finds. Later versions add currents, a deeper layer and the Figurehead-song as a lure; v1 is the alpha.

**Your own sack.** A lost sack remembers whose it was (the account that died). To its owner it is marked: the shape is tied with a knot of their own Veil-strip thread (ART draws it) and its card reads "Lost sack (yours): Half of what you were carrying. The knot is yours." (Lore §14.29), with the contents listed; to every other diver it is the anonymous card ("Lost sack: Wild glass and black stone. Somebody's, once.", the two commonest kinds, no counts) with a plain knot. The owner has no first claim: whoever reaches a sack first takes it, as before; the mark only lets the owner find theirs in the fog and know it. In a party dive each diver sees their own mark.

**The first Yesod dive** (script: Lore §14.27; the first scripted dive in Ring II, from the Sunk Quay). Its three finds are accepted as written and are exactly the three hands, so the dive teaches the limit: the **rim-eye** (a thread-and-petition find: one per account, always in the fog, never in the weighted pool, and it stays in the bank, instanced per player, until its owner takes it; reading the word cut in its lid gives the tile עמוק), a **Wheel-tooth** (scrap: the wardens pay 2 gin each, and it joins the Sunk Quay's pool afterwards) and a **lost sack** (a real one from Ring II if any, else a scripted one of 3 slivers and 5 black stone). All three together cut the light to 60 s, so the shapes lie within the first 30 s of walking. The pouring sound and the faded figure stay with the Ring I script and are not repeated here. The rim-eye's petition pays 12 sealed gin (a starting value for the Petitions data). A word cut into a found thing gives its tile when read, like a waymark's (Holding & village, plot sentences). The Remembrance thing (step 2, below) is not in this dive, because the hands are full.

**How a Kindled gets weapons.** The first weapon comes from the rack in the first wreck (Lore §14.5, §16.5): all three hang there, the player takes one, and the other two are carried home to the **weapon rack** at the holding, where every weapon owned hangs. One weapon goes on a run, chosen at the rack before leaving; there is no swapping mid-run. Every later weapon enters the game the same three ways, so weapons can be added without end:

| Way | What it needs | Where |
| --- | --- | --- |
| Found | A weapon on a rack or in a chest, usually **rusted**: it hangs on your rack but cannot be taken out until repaired at a Forge with its parts | Wrecks, dungeon racks, boss rooms |
| Crafted | A **blueprint** (a tablet with the weapon's sigil, from the Scriptorium, traces or Washed Tablets) plus its parts list and a Smithing level | The Forge at the holding |
| Traded | Bought whole at Puzur-Amurri's stall or another player's stall, in gin | Pillared Cities, visited holdings |

Each weapon's data holds one blueprint id, a parts list (metal from Smithing, wood, Choir scrap, bone-ore and so on), a Smithing level and a maker's mark rule. A rusted weapon of a kind the game cannot play yet reads "It needs a smith who knows it" until MAIN ships that weapon.

**Carrying a Glowing Shell out whole.** A Glowing Shell that is never struck can be taken (the Pickup's Take for the scripted first one; a Husk lifted whole later) and carried out as an item (`glowing-shell`, kind lore, stack limit 1) that takes **one pack slot of its own**: one at a time, and everything else goes round it (replacing the earlier "shell slot outside the pack", which needed a new place in the inventory for no gain; if the pack is full the Take is refused until a slot is free). The first Pickup ships take-only: no Glowing Shell enemy is built, so the "or break it for glass" half waits for that Husk (specified under "The rest of the Husks", in Combat). Carrying one slows the player 10% and halves the dodge's i-frames; it does not draw Husks. If the carrier dies it sinks into the haze-bank like any lost thing. **The scripted first Shell is exempt from all three** (the slow-down, the halved i-frames and the sinking): it is taken in a Calm room by a Take that grants into the pack at once, the game has no carrying state to hang them on, and it is once per Kindled, so a death after it costs nothing. The carry rules ship together with the Husk lifted whole (a Shell carried as a state of the run, lost with a death), not before. Broken instead, it drops 4 slivers of wild glass (a Nutshell drops 3; the Shell is richer, not double). Whole, the Wet House pays 6 sealed gin, twice what the broken glass weighs (4 slivers = 3 gin), and Puzur-Amurri 5 sealed gin (ruled #501: gin, whole beads, never wild glass; one Shell per hand-in, no tide limit, and it does not count against his 10 slivers a tide; `economy.json` `puzur.buys`), and Tabita's "bring me three" chain counts every unbroken shell sold to her, a running count kept on the Kindled and not a stack held at once: **three are reached by selling one at a time** (#480). The limit of one is per place and stays one in the pack and one in the store; the store does not get a higher limit for it, and the Wet House takes one Shell per hand-in from the pack (the Kindled moves a stored one into the pack first, which "Pack: Glowing Shell full (1)." allows once the carried one is sold). The scripted first Shell is the first of the three; the second and third come only from the Husk lifted whole, which is not built, so until then the chain stops at one and the book does not promise more. At three she answers the question and gives a tile from her rare list (זכור first), which opens the Washed Names chain (faction pass later).

![Concept picture (script-drawn, not a shippable sheet): the Glowing Shell beside the Kindled in its three states (asleep with the stand-down mark, awake with no mark, and the body pink in the Flare's 800 ms wind-up), the Flare ring (40 px, pink, centred on the Shell) and the 4 slivers it drops broken; its enemy spec is under "The rest of the Husks" (medium, one Flare ring of 40 px), the awake Shell and its Flare are drawn, and the 24 px size is David's (#424).](media/husks-glowing-shell.png)

*Concept picture (script-drawn, not a shippable sheet): the Glowing Shell beside the Kindled in its three states (asleep with the stand-down mark, awake with no mark, and the body pink in the Flare's 800 ms wind-up), the Flare ring (40 px, pink, centred on the Shell) and the 4 slivers it drops broken; its enemy spec is under "The rest of the Husks" (medium, one Flare ring of 40 px), the awake Shell and its Flare are drawn, and the 24 px size is David's (#424).*

**The Nutshell** (first seen in the second cave) has two poise bars, 30 outer and 20 inner, and its core takes damage only after both are broken; the inner shell regrows if left alone for 8 s. Weight: heavy. It walks at 34 px/s (a third of the player's 100) and slams when within 34 px (`attackRangePx`); its attack is in the Husk table below.

![Concept picture (script-drawn, not a shippable sheet): the Nutshell as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, with its outer shell broken and with both broken, and its Slam circle (40 px, pink).](media/husks-nutshell.png)

*Concept picture (script-drawn, not a shippable sheet): the Nutshell as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, with its outer shell broken and with both broken, and its Slam circle (40 px, pink).*

**Hollow Storms.** A map event on the Hollow: a band of overexposed light that drifts across a region for 2–4 minutes. A ship on autopilot drops anchor at its edge (hint: "Danger ahead…"); a player who sails in starts a one-room encounter of Peelings forming out of flakes, with a storm-only drop (humming glass rather than a sliver). The first storm every player meets, on the way back from the second cave, is scripted and harmless: it passes in 20 s and seeds nothing.

**In-run choices: run seals, oaths, and the Choirs' word.** Runs differ by what the player chooses between rooms, not only by layout. Three systems, in the lore's own terms:

- **Run seals** (every encounter of two rooms or more). Between rooms a seal-stone stands by the door with three words on it; the player presses one into their weapon for this run only. Words are the element family of Lore §4.5 and a few plain ones, each one effect, readable from its meaning: אש fire on hit (3/s for 3 s), גחלת ember (burns on after a kill, spreading to the next Husk), להבה flame (the heavy's release bursts 24 px), מים waters (hits slow 20%), קרח ice (a staggered enemy stays held 1 s longer), מצולה depths (pulls land harder: light enemies 100%, medium 75%), רוח wind (hits push 8 px), סערה storm (Turning Blade and Jericho reach +12 px), קול voice (the perfect dodge stuns 300 ms around you), אבן stone (+5 poise damage), עפר dust (staggered enemies miss their next attack), חומה wall (the Catch and armor frames take 50% less). Up to four seals per run; the first room offers none, so the first fight is always the weapon as built. Two seals of the same element stack their numbers; **fire and water** on one blade cancel to nothing, and **air decides**: a run with air and one other element doubles that element's rider (the Book of Formation's rule, Lore §4.5). Seals are free; they are the run's reward. A run's last seal can be kept: burning it into the weapon for good costs Sparkglass at the Forge (pass 3's sink), and a weapon holds one.
- **Oaths** stay in Pillar dungeons only (the rite above): a handicap sworn for better loot, stacking, never broken mid-run.
- **The Choirs' word.** In any encounter with a Malakh, or on any floor with a stele, a Herald offers one line in the Choir hand; taking it is a **blessing or a curse** the player cannot read until they have the leaves: with few leaves it is a gamble, with all seven it is a choice. Starting pool of four each: blessings (+20% Sparkglass this run; one free Catch window every 10 s; the next chest is a Marked find; all Peelings in the next room are already cracked) and curses (no perfect dodge this run; Husks notice you at twice the range; the next room re-dreams once; your light-freckles dim, so the run's haze-bank finds are halved). A taken line resolves on the HUD like a Herald subtitle and is read out loud by the Narrator only once the run ends. Everything it said was true.

The seal-stone and the Herald line show their offer as glyphs plus a tooltip, never as a menu; the player walks up and presses interact on the word they want.

### Combat

Combat must feel modern and punchy. The ambition goes into **feel**, not into the number of systems: a few well-tuned mechanics beat many shallow ones.

**Movement and aim**

- Free analog movement at any angle, with acceleration and friction. Keyboard gives 8 directions with smoothing; gamepad gives full analog.
- Aim is independent of movement: mouse or right stick, 360°. You can retreat while attacking forward.
- Sprites use the nearest of 8 facings, as most games of this kind do.
- Dodge roll with invincibility frames (i-frames).
- **Soft lock skips the non-hostile** (decided 2026-12-12). Aim snaps only to hostile enemies. A kneeling Scratcher or a delivering Malakh is never a soft-lock target, so a swing, a Hook or a Sling shot aimed near one is never pulled onto it by accident; the soft lock must not make a surrender or a delivery costly. Aiming at it by hand is still possible (what a hit on it does is its family's rule and the answer to the Scratcher question below), and the free aim never needs a lock. The soft lock returns the moment the enemy is hostile again.
- **A surrender does not change the Calm clock** (decided 2026-12-12). The room turns Calm `calmDelayTicks` after the last hostile, whether it died or turned non-hostile: one clock, one rule. The delay is the beat in which the kneel reads (and a kill's loot lands); a shorter or absent delay would flip the prompts and the input context while the enemy is still dropping its weapon, and a longer one would punish a mercy. The surrendered enemy itself stands there for the Kindled to deal with once the room is Calm.
- **Speed** (decided 2026-10-16, after the first player-sprite playtest). moveSpeed comes down from 112 to 100 sim px/s (200 world px/s, about 6 tiles a second): a little slower, as David felt, and still quick for a top-down action game. Dodge distance and every enemy speed stay as they are, so enemies close in about 10% faster relative to the player; the next playtest checks that Peelings stay escapable. This is a deliberate sim change with new replay hashes.
- **Walk and run.** In encounters the Kindled always runs at moveSpeed, in Combat and in Calm alike, so the combat sim keeps one speed. Everywhere else (holdings, cities, wild Shards, haze-banks) the Kindled walks at 0.7 × moveSpeed and breaks into a run on their own after 1.2 s of moving without stopping or turning more than 90°, ramping up to full speed over 0.4 s; stopping or a sharp turn drops back to a walk. A gamepad stick pushed less than 60% always walks, and the walk scales with the push (a key or a full push walks at exactly 0.7 ×), which gives fine control around stations. A dip under 60% shorter than 250 ms (a wobbling thumb) does not reset the run clock; a longer one does. No run button: short steps around stations look like walking, long crossings of a city run. Haze-dives stay at walking pace throughout (the fog and the light timer want it).
- **Animation follows distance.** Walk and run playback follows the distance travelled, not a fixed frame rate, so feet never slide. Starting values for ART and MAIN: one walk cycle per 64 world px, one run cycle per 96 world px (longer strides at speed).
- **Backpedal** (decided 2026-10-17, M1 playtest at B). Moving away from your aim is slower, so running backwards while attacking is a choice with a cost: face it and fight, turn and run, or dodge. The factor ramps smoothly with the angle between move and aim: full speed up to 90° (strafing is never slowed, so circling a target stays free), easing down in a straight line to 0.85 × at 135° and staying there to 180°. The ramp is centered on 112.5°, where the engine starts playing the run backwards. It applies only in Combat (never in a cleared, Calm room and never on the holding) and only to free movement at full speed: the heavy's charge walk keeps its own 0.45 × without the backpedal on top, and the dodge, Haul's pull and any forced movement keep their full distances. With a gamepad stick centered, aim follows movement, so a player who never touches the right stick is never slowed.

**Feel techniques**

| Technique | What it does |
| --- | --- |
| Hitstop | Attacker and target freeze 50–100 ms on impact, scaled by hit strength. The biggest "weight" effect. |
| Knockback and stagger | Hits push enemies; enough hits interrupt their attacks. |
| Input buffering | An attack or dodge pressed up to \~120 ms early still triggers. |
| Cancel windows | Dodge cancels an attack's recovery. Fluid instead of stiff. |
| Telegraphs | Enemies flash and wind up before attacking, so every hit taken feels fair. |
| Juice | Screen shake, hit flash, particles, sound. |

**Rules shared by all abilities**

- **Cooldowns, no resource:** each of the 3 ability slots has its own cooldown. No mana or energy bar.
- **Timing:** every move has startup, active and recovery, stored in milliseconds in game data; the sim converts them to ticks.
- **Cancels:** a light or heavy attack can cancel into an ability during its recovery. An ability can only be cancelled by a dodge, during its recovery. Abilities buffer like attacks (\~120 ms).
- **Hitstop on multi-hits:** when one swing hits several enemies, hitstop plays once at the strongest hit's level, never summed.
- **Enemy weight class:** every enemy has a weight of light, medium or heavy. Pulls and knockback move light enemies the full distance, medium ones half, heavy ones not at all.
- **Armor:** during armored frames the player still takes damage but is not interrupted.
- **Statuses:** only two in this pass, the Sling's Seal and the Keelmaul's Ballast. Elemental statuses stay later.
- **Co-op:** no friendly fire; pulls and knockback never move allies.

### Weapons and abilities

Weapons define the class: no fixed class choice and no races (in lore, the Kindled are defined by what they take up). The full design for each weapon is a 3-hit light combo, a charged heavy attack and **3 abilities**. We grow into that in steps: M1 ships one weapon with one ability; more abilities per weapon are added in later milestones until each weapon has its full set of 3, then more weapons follow.

#### Weapon roster

Three weapons cover the three ways to fight: close and mobile, at range, and slow and armored. Damage below is in multiples of one Hookblade light hit (1.0×); poise damage is in points, where one Hookblade light hit deals 10. Every number is a starting value for the tuning panel.

| Weapon | Role | Reach | Pace | Strong against | Arrives |
| --- | --- | --- | --- | --- | --- |
| Hookblade | Mobile skirmisher that pulls targets in and cracks shells | Melee, short | Fast | Husks, Unwritten who grab Sparkglass and run | M1: light, Hook-thrust, Haul. Later: the Catch, Turning Blade |
| Sling | Ranged support that marks targets for the party | 200–280 px | Medium | Wheel eyes, Gatekeepers, Choristers of the Fled | After the Hookblade set; MAIN schedules |
| Keelmaul | Slow heavy hitter whose swings carry armor | Melee, wide | Slow | Nutshells, Choir plating, Blank Captains | After the Sling; MAIN schedules |

One weapon per run, chosen at the weapon rack on the holding before leaving; no swapping mid-run. How weapons are acquired: Encounters & dungeons above.

#### Hookblade

A short single-edged blade with a forward hook and a coil of cord at the pommel. Three silhouettes, one per input: the light combo is an **arc**, the heavy a **line**, the ability a **thrown cord**. The cord's drawn length is a rule: it runs from the hand to the hook for as long as the hook flies, so it never reaches past the Haul's range (`haul.rangePx`, 112 px today), and only the coil at the pommel at rest is free for ART. Haul brings the target to you (or you to it); the Catch turns an enemy's blow into your opening; Turning Blade clears the space around you. The hook answers Job 41:1, "Canst thou draw out leviathan with an hook?", the line on every Coil Beneath banner.

**Playtest 1 (David, 2026-10-12).** Light and heavy read as the same move at two sizes, and Lunge read as the dodge. So: the heavy becomes the Hook-thrust, a different shape with a different job; Haul is the M1 ability, with Lunge folded into it as the heavy-weight branch; the Catch moves to ability 2 and Turning Blade to ability 3. Light combo numbers come from the staging playtest and stay.

**Heavy: the Hook-thrust.** Its job is guard-break: the shape that cracks a shell. Hold to wind up (the blade drawn back past the hip, hook forward, one bright pixel on the hook tip that grows as the charge fills); release a straight thrust 40 px long and 12 px wide, the hook leading. Hitstop is longer than the light's (120 ms) and knockback is zero: a hit enemy is **held on the hook** for 150 ms, then shoved 8 px, so a charged thrust into a Nutshell reads as the player pinning it. Armored from the moment the charge is full. A tap is a quick uncharged thrust.

| Move | What it does | Startup / active / recovery | Damage | Poise | Cooldown |
| --- | --- | --- | --- | --- | --- |
| Heavy (tap) | Quick thrust, 40 × 12 px, no armor | 160 / 100 / 300 ms | 1.2× | 20 |  |
| Heavy (charged) | Hold 200–600 ms; at full charge armored; release the thrust, hold the target 150 ms | 200–600 ms charge / 80 / 120 / 380 ms | 1.8× at 200 ms rising to 2.6× at full | 30 rising to 45 |  |
| Ability 1: Haul (M1) | Flings the hook on its cord along your aim: cone 20°, range 112 px, 600 px/s (\~190 ms), takes the first enemy it meets, nearest-in-cone if two overlap. **Light:** pulled the full way to 20 px in front of you, staggered 600 ms. **Medium:** half way, staggered 400 ms. **Heavy:** does not move; the hook bites for double poise and **you are pulled to it**, landing at 24 px with 100 ms of armor on arrival (this is where Lunge went). Any hit: a light attack within 400 ms starts the combo at its third hit. Miss: the chain snaps back, half the cooldown refunded. Never pulls allies. | 100 / \~190 ms travel / 300 ms (pull 150 ms) | 0.5× | 20 (heavy: 40) | 8 s |
| Ability 2: the Catch | Raise the hook for a 250 ms window. A melee hit or projectile that lands in the window is caught: no damage, the attacker (light or medium) is staggered 800 ms and pulled 16 px toward you, and your next light attack within 600 ms starts at the combo's third hit. A heavy enemy is not moved but loses 30 poise. Catching nothing leaves you open for the recovery. Not a dodge: no i-frames outside the window. Playtest check: must not slow encounters or reward standing still; first dials are a 180 ms window or a longer whiff recovery. | 80 / 250 / 350 ms | 0 (the follow-up light does 1.5×) | 20 (heavy: 30) | 5 s; a successful Catch refunds 3 s |
| Ability 3: Turning Blade | One full turn that hits every enemy within 36 px once and knocks it 32 px outward. You keep moving at 50% speed. Clears Peeling swarms and breaks a surround. Also the fast way to crack a Nutshell's outer shell when it is surrounded by Peelings. Named for the flaming sword "which turned every way" (Genesis 3:24): the Kindled steal the Cherubim's own move. | 120 / 300 / 250 ms | 1.5× | 15 | 7 s |

**Readable visuals** (for ART): the chain is 3-px links drawn out one link per 16 px of travel with the hook as a 4-px glyph; on a hit the chain goes taut and the enemy slides along it; on a heavy the chain goes taut and the player slides. The heavy's tell is the drawn-back stance and the growing pixel on the hook tip; its hit shows the enemy pinned on the hook for the hold. Haul is the Hookblade's answer to Unwritten who grab Sparkglass and run, and to Nutshells' double shell. Lunge is dropped as a named move.

#### Sling

A sailor's sling throwing fired-clay shot, with unlimited ammunition. It deals little poise damage, so it wins by keeping distance, hitting weak points and sealing targets for the party. You move at 80% speed while shooting. Shots are projectiles in the sim.

| Move | What it does | Startup / active / recovery | Damage | Poise | Cooldown |
| --- | --- | --- | --- | --- | --- |
| Light 1–2 | Fast shot along your aim: 420 px/s, range 200 px. | 80 ms / projectile / 140 ms | 0.6× | 3 |  |
| Light 3 | Heavier shot that passes through the first enemy. | 120 ms / projectile / 220 ms | 1.0× | 8 |  |
| Heavy | Hold 0.4–1.2 s to whirl the sling, walking at 40%; release a 600 px/s shot, range 280 px, that pierces everything. | 400–1,200 ms charge / projectile / 300 ms | Up to 2.5× | Up to 25 |  |
| Ability 1: Five Stones | Cone of 5 pellets, 60° wide, range 96 px; each knocks back 24 px, and the recoil pushes you back 16 px. The answer when something gets close. Five, for the five smooth stones David chose against the giant (1 Samuel 17:40). | 100 ms / instant / 250 ms | 0.4× per pellet | 4 per pellet | 6 s |
| Ability 2: Skip Shot | Hop 64 px away from your aim and fire one shot mid-hop. No i-frames: that stays the dodge's job. | 60 ms / 200 ms hop / 220 ms | 1.0× | 8 | 5 s |
| Ability 3: Clay Seal | A clay pellet stamped מת (met, "dead"), the Writ's seal אמת with its aleph struck off, seals the first enemy hit for 8 s: it takes +25% damage and +25% poise damage from everyone. One Seal per Sling user at a time; a new one moves it. | 150 ms / projectile / 250 ms | 0.5× | 5 | 10 s |

The Seal's secret explanation is LORE's to confirm.

#### Keelmaul

A length of ship's keel shod with iron. Slow and wide, with armor on its big swings, so it trades hits instead of dodging every one. It breaks poise faster than anything else.

| Move | What it does | Startup / active / recovery | Damage | Poise | Cooldown |
| --- | --- | --- | --- | --- | --- |
| Light 1–2 | Wide 140° swing, reach 32 px. | 280–300 / 160 / 320 ms | 1.6× | 18 |  |
| Light 3 | Overhead finisher, armored from startup through active. | 380 / 160 / 420 ms | 2.4× | 30 |  |
| Heavy | Hold 0.6–1.5 s, armored while charging; slam sends a 28 px shockwave ring. | 600–1,500 ms charge / 120 / 500 ms | Up to 4.0× | Up to 60 |  |
| Ability 1: Ram | Armored charge 120 px along your aim. Light enemies are knocked aside; the first medium or heavy enemy stops you and is staggered 500 ms. | 150 / 400 / 300 ms | 0.5× aside, 1.5× on stop | 10 aside, 30 on stop | 7 s |
| Ability 2: Jericho | Leap up to 48 px toward your aim and slam: everything within 48 px is staggered 500 ms. The long startup lets allies read it. Walls and shells fall (Joshua 6:20). | 350 / 100 / 450 ms | 2.5× | 40 | 10 s |
| Ability 3: Ballast | 6 s buff: all your attacks are armored and deal +20% poise damage; you move 15% slower. Choristers of the Fled can erase it. | 200 ms activation |  |  | 16 s |

### Rules shared by all enemies

- **Poise and armor:** Husk shells, Choir plating and Unwritten armor are poise bars to break before core damage lands or the enemy staggers.
- **Perfect dodge:** dodging within 130 ms before a hit (`tuning.json` `perfectDodge.windowMs`) triggers a brief slow-down and the Sparkglass flare (seal אור): 2 s come off every ability cooldown. Tunable. Windows stay generous so co-op with client-side prediction still feels fair at 50–100 ms latency.
- **Later, not M1:** the Hookblade's Catch (ability 2, a parry), elemental status effects, co-op combo synergies.

**Preparation and death**

- Consumables from the holding (food, potions, bombs) are the main reason to prepare. Two consumable slots (Q and F); each holds a stack of one kind. The first consumable in the game is the Ration (The Ration, below), met first in the sailor's pack in the second cave. The hint before a cave mouth names the slots once. Chests (a sailor's pack, a crate in a wreck) are solid: a small round pillar (radius chestRadiusPx, 8) that blocks the Kindled and every enemy alike, so it doubles as a little cover to circle around. Projectiles and Haul's hook pass over it. A chest opens when the Kindled touches it (within 2 px of its edge), spills its items and stays standing with its lid open, still solid. Room templates keep two tiles of plain floor around every chest so it never closes a corridor, and no player start or spawn point within those two tiles either, so nobody starts or spawns hugging it; a chest in a scripted place holds scripted things (the second cave's: a Ration and a tablet scrap), otherwise the room's loot table. Some carry a rite: a Live Coal (Isaiah 6:6–7) clears every status on you, and a Binding Signet, a pentacle ring after Solomon's, roots nearby Husks for 3 s.
- Death ends the run: you wake at your own Writ post, keep all gear and sealed glass, and lose half the wild glass and raw materials you carried, which sink into the nearest haze-bank where any diver can recover them (see The Kindled), and every Ration found in that run (The Ration, below; David, 2026-12-11, #209). No gear loss; the Rations you carried in and did not eat stay yours.

**The Ration** (David, 2026-12-07: it becomes a real item; specified 2026-12-08). The first consumable, and the pattern every later one (draughts, bombs, rubbings) follows. Id `ration`, kind `consumable`. Every number is a starting value for pass 3.

- **What it does.** Using it (Q or F) is instant: no animation lock, not buffered, any time but dead. It heals 30% of max HP, spread evenly over 5 s, never past max; a second Ration while one runs adds its heal to the pool and restarts the clock. The heal pauses with hitstop. It cures nothing and gives no buff, so it is never the answer to a status; that is the draught's job (Alchemy). One use, then the item is gone. (`docs/design/combat.md` §10 has the rule as built; the old "eat over 1 s" is dropped, use is instant as shipped.)
- **Where it comes from.**
  - *Cooked* (the main source): Cooking at the Kitchen turns 4 pale grain into 1 Ration, as an active action of 20 s (20 Cooking XP), and the Kitchen's basket makes none by itself. The Kitchen is a later station (Ground tile מטבח, Lore §4.5); a Kindled who has no Kitchen yet lives on the next two sources.
  - *Found:* chests in encounters spill Rations as scripted today (`run.chests`: 2, 1, 1). At most 5 found Rations per tide per player count toward settlement (the same cap as the shop); chests opened beyond it still open and show their float, but the surplus is not added at settlement. The first Ration the player ever meets is in the sailor's pack in the second cave, with a tablet scrap (Lore §14.17); it is a real item on pickup, not a HUD counter.
  - *Bought:* Puzur-Amurri sells them at 2 gin each, up to 5 per tide per player, from M4 (a Ration costs less than it saves, so the Kitchen stays the better road, and a poor player never runs dry before the Kitchen exists).
  - Rations trade like any item: a stall may sell them, a gift may carry them.
- **Where it sits.** A consumable takes pack slots at 5 to a slot (`inventory.json` `slotSize.consumable`), and sits in the holding store like any item: one stack, a proposed `storeLimit.consumable` of 999 so a stocked pantry stays possible. The two consumable slots are not a place: each is a *choice* the player makes in the inventory ("assign a consumable to a slot"), saved on their profile, and a slot holds up to 5 (`consumables.ration.stackMax`, the slot's cap, not the item's). Rations stay in the pack, counted once.
- **Into a run and out of it.** At the start of a run the server fills each assigned slot with up to 5 from the pack and sends those counts in the run's config, so the sim never reads the inventory. Rations found in the run fill the slots first (to 5), then wait in the run's loot, as the existing chest rule says. When the run ends the server settles with one `inventory.apply`: the Rations used are taken from the pack, the Rations found are added to it, and anything that no longer fits the pack goes to the holding store (a run always ends on the holding, so nothing is lost and nothing is refused). **Death costs the Rations found in the run** (David, 2026-12-11, #209): "found" means the Rations that chests of this run spilled, whether the Kindled ate them or they wait in the run's loot. On a death none of them is credited, so none is added to the pack or the store. This is separate from the "half the wild glass" cost, which is a half of carried wild glass and raw materials that sinks into a haze-bank; found Rations are lost whole and do not sink, and Rations the Kindled brought in are never halved or lost, only the ones eaten are taken as below. **A run the player leaves** (the gear's "leave the run", an end with outcome `left`) keeps only the finds from chests opened in a room that was already Calm (fully cleared) when the chest opened; Rations from chests opened while enemies still stood are lost. A finished run keeps all finds, except those over the per-tide cap. **A Ration found and eaten in the run but not credited costs the pack nothing**, in every outcome that settles: the Rations taken are the Rations used minus the uncredited finds (all finds on a death, not-Calm chests on a left run, finds over the tide cap on any run), never below zero, so only Rations the player brought and ate are taken. The offset is meant, even when the eating came before the chest: Rations are one pool, so the pack loses what was eaten beyond what the run lost anyway (bring 5, eat 2, open a chest of 3, die: the pack loses 0 and the results say USED 2, LOST 3). It is bounded by the per-tide cap and is the one rule a player can say in a breath. **A log cut one tick before a death** replays as left and keeps the finds of chests opened in a Calm room, which an honest death would lose. This is accepted: it equals pressing leave just before the fatal blow, it is bounded by the cap, and leaving in Combat is not made to cost a death. Revisit it when the death's half-glass cost is built: a left run that ends in Combat should then count as a death for that cost. So leaving right after the first chest of the first room gains nothing unless that room was cleared, and the per-tide cap on found Rations (see Found) stops a loop of short runs. The replay decides what was used, so the client cannot invent one. **A run that never ends** (a closed tab, a crash) is closed as abandoned by the next run start and settles nothing: the Rations it started with stay in the pack, the ones eaten are not taken, the ones found are lost with the run. This is on purpose: a Ration is cheap (2 gin), the abandoner loses the run's finds and progress, and a crash or a dropped connection must never cost an honest player anything. An abandoned run loses the same finds as a death and spares the eaten Rations a death would take (eating a Ration and then closing the tab is worth at most 5 Rations a run, the per-tide cap). This is ruled: abandoning never settles as a death, because the server cannot tell a closed tab from a crash or a dropped connection, and those must cost an honest player nothing. Revisit only if playtests show players closing the tab to dodge a death.
- **What the results screen says.** One extra line under the run's result, shown only when something moved: `RATIONS  USED 2  FOUND 1  LOST 2  TO STORE 1`, parts in that order. USED is what the replay says was eaten; FOUND what the run's chests gave and settlement credited (so a death shows no FOUND part); LOST the found Rations settlement did not credit, whole: all of them on a death, those of chests opened in a fighting room on a left run, and the surplus over the per-tide cap on any run, so a death that cost 3 reads `RATIONS  USED 1  LOST 3`; TO STORE the found ones that did not fit the pack and went to the holding store. Each part is omitted when 0, and the whole line when all are. LOST takes the same coloured number and shadow as the others; the word is the whole message, no sentence. Same numeric style as the other result lines (coloured numbers with the 1 px shadow); no sentence, so LORE writes nothing. A signed-out run, with no server settlement, shows no line.
- **What the player reads.** The slot shows the icon and the count (sunken when empty, lit while a Ration heals). The tooltip, in the Item tooltip's form: name "Ration"; kind line "Consumable · Cooking"; the card text (LORE); the number line "Heals 30% of your health over 5 s"; where from, "From: cooked from pale grain; chests". The pickup float is `+1 RATION` as built.
- **Card text and look: LORE.** The card is written in Lore §16.3 ("Hard bread wrapped in sailcloth, from a sailor's pack. Nobody came back for it." / "It tastes of little and fills you up."); the look is in §14.17. Use the text as written. ART: the CV1 consumable icon (`c-ration`), a 16 px `ration`.

**Tuning**

All feel values live in game data. A debug tuning panel (also on staging) has a slider for every value and an "export JSON" button, so feel is tuned by playing and agents only copy the result into code.

**Determinism with free angles**

Inputs are quantized (aim to 1/4096 of a turn, stick to fixed steps), and the sim uses its own trig lookup tables instead of `Math.sin/cos/atan2`, whose results differ slightly between browsers. Collision lives in the sim, not in Phaser physics.

### Controls

Keyboard and mouse follow what players of top-down action games already know (Hades: left click attack, right click special, Space dash, E interact). On a gamepad the rule is that **attacking and aiming never compete for the right thumb** (playtest 1, David, 2026-10-12): the right stick only aims, the index fingers fight, and the face buttons are free for everything outside combat. Every binding is data, every action can be rebound by the player on the controls screen, and the same screen shows the current bindings with the glyphs ART DIRECTION draws. Abilities sit on 1, 2 and 3 on the keyboard because they are numbered everywhere else in the game.

| Action | Keyboard and mouse | DualSense (default: Triggers) | Touch |
| --- | --- | --- | --- |
| Move, dodge direction | WASD (8 directions, smoothed) | Left stick | Floating left stick, anchored where the thumb lands |
| Aim | Mouse, 360° | Right stick; facing holds when released. Stick centered: aim = move direction with a 15° soft lock on the nearest enemy | No right stick: aim follows the move direction, or the facing (the stick's last direction) when standing still, with a 20° soft lock (as the Left-stick aim preset), never a stale drag; dragging off a button aims it: a held light re-aims every hit, the heavy and abilities fire where the drag points on release |
| Light attack | Left mouse button | R1 | Big button under the right thumb: pressing fires at once at the soft-locked aim; holding keeps attacking, each hit aimed by the drag; releasing only stops |
| Heavy attack (hold to charge) | Right mouse button | R2 | Second big button, left of light: pressing starts the charge, dragging aims it, releasing fires |
| Dodge | Space | L1 | Button above light |
| Ability (M1: one slot; later 1 / 2 / 3) | Middle mouse button or 1 (slot 1); 2 / 3 | L2 (slot 1); later slots 2 and 3 on Square / Triangle in Combat | Arc of up to three small buttons above light, showing only the abilities unlocked (the Haul alone in M2), so locked discs never take thumb room; tap or drag-aim like light |
| Consumable 1 / 2 | Q / F | D-pad left / right | Two slots, top right |
| Interact | E (or click the thing) | Cross (Calm only; nothing in Combat) | Tap the thing, or the prompt; out of reach, the Kindled walks to it first (in Calm outside encounters, where a tap on plain ground also walks there; any left-stick input stops the walk) |
| Chart / map | Tab (hold to peek, press to open) | Circle (hold to peek, press to open) | Map button, top left |
| Journal and codex | J | D-pad down | Journal button, top left |
| Set course / hail (on the Hollow map) | Click; right click to hail | Cross on a target; Triangle to hail | Tap; long-press to hail |
| Chat | Enter | D-pad up (quick replies) | Chat bubble |
| Menu | Esc, or click the gear | Options, or the gear with the pointer | Gear, top right (drawn on every device, beside the purse, so a mouse or touch player always sees a way in; Esc and Options stay as shortcuts); on the holding Options leaves for the start screen while nothing is open, and the start screen guards the two presses that a double-tap of the menu or back button would reach, for a short time after it appears (600 ms, decided 2026-12-11, #299, widened to LOG OUT 2026-12-12, #332): START RUN (Shift+Enter, Start, Options) and LOG OUT (Esc, Circle), because Esc and Circle are also "back" on the holding, so a double-tap would leave the holding and then start a run or end the session by accident. A guarded press is dropped, not queued. The rest of the screen (HOLDING, the controls and inventory screens, NEW SEED) is never guarded: each is one press from undone, so a quick press costs nothing, and a guard there would only feel like lag. A click or tap on any button is never guarded (it is aimed); in a run, until runs have a pause, the gear, Esc and Options all leave the run by one rule (decided 2026-12-10, #284): a second press within 2 s, nothing else cancels it (it lapses), and Esc and Options are bound to nothing else in a run (dodge is Space / L1), so they never clash; and the first shows a line worded for the device that armed it: touch "Tap again to leave the run.", mouse "Click again to leave the run.", and a key or a pad button (Esc, Options) "Press again to leave the run." (the line follows the input that armed the rule, not the device last seen; the second press must come from the same kind of input, or the rule resets). Leaving counts as a death once deaths cost the pack |
| Tuning panel (dev) | F2 | Hold L3 + R3 | Hidden |
| Inventory (pack and store) | I | Touchpad | Pack button, bottom right |

**Two input contexts** (decided 2026-10-12, M1 task 4 questions). **Combat**: any hostile enemy is awake in the room. **Calm**: everything else, meaning cities, holdings, wild Shards, the Hollow map, haze-banks and any encounter room once its last hostile enemy is down. A room turns Calm 0.5 s after the last hostile enemy dies, so a buffered dodge is never eaten, and turns Combat the instant an enemy wakes. A Glowing Shell that has not been struck does not count as hostile. **An input may carry at most one action per context**: this is the rule the input-layer test checks, replacing one button per action. Interact is a Calm action; light, heavy, dodge and abilities are Combat actions, and a Combat action may also work in Calm when its input has no Calm action.

**Rules.** No action needs more than one input; a held input never has a different meaning from a tapped one except charge (heavy) and peek (chart); holding light means the same as tapping it as fast as the buffer allows (decided 2026-10-21, David's phone playtest), on every scheme: the first hit on press, then the combo at its own pace, 1-2-3 and round again with hit 3's recovery, never faster than tapping; release only stops, after the hit in progress. A light that was buffered only by holding is dropped on the tick light is released, so a click lasting a few ticks is one hit; light on two ticks in a row is a hold, never two presses (2026-10-21, #138; `docs/design/combat.md` §4). Held through a dodge, the chain picks up at hit 1 after it (or at hit 3 after the Haul, as usual). Abilities stay one press per use and the heavy stays hold-to-charge. Chests, loot and traces inside encounters open on contact in both contexts and never show a prompt; the interact prompt appears only in Calm, so a deliberate pickup in an encounter (the Glowing Shell, carried whole) happens once the room is Calm. Dodge direction is always the move input, never the aim. The right-stick soft lock is 15° and only fills in when the stick is centered, so a player who never touches the right stick still hits what they walk toward (that is option (a) living inside (b)), and it never steals an aim the player is holding. Touch keeps the same rule with one thumb on the right: the buttons are the aim (decided 2026-10-20 for M2 Task 10), because a separate right stick would make aiming and attacking compete for that thumb. Light fires on press at the soft-locked aim and a held light re-aims each hit by the drag; for the heavy and abilities a drag off the button aims and the release fires; two big buttons under the right thumb are light and heavy, dodge and the ability arc sit above them; the game is landscape only (portrait shows "Turn your phone sideways."), buttons at least 56 px at 1×, and the HUD leaves the top center clear for the room.

**Menu screens** (decided 2026-12-13, #345; the menu buttons are a fixed convention, not bindings: Cross or Start confirms, Circle goes back, Triangle opens the controls screen, Square the inventory screen). Per screen, beyond those:
- **Start screen, ENCOUNTER row** (only while the server's encounter picker is on, a development and testing feature): D-pad right or the Right arrow is NEXT, D-pad left or the Left arrow goes back, and the click stays. The hint line shows what the keys do on this screen: with the picker on, the first pad line reads Left/Right as "encounter" (not "items", which are the run's bindings and are not read here); with it off, the start screen reads no D-pad and no arrows, and the line keeps "items". The key line reads "< > encounter" (the two arrow glyphs, then the word). The row shows the choice (the encounter's name, or the default) and never a refusal: the refusal's line is shown once, in the muted note under the weapon name.
- **A start the server refuses** (it answers with a refusal and a line, such as the rack's, or the picker being off) keeps the player on the start screen, with the server's line shown, and no run plays (the one exception is "Not signed in.", below). One rule, whatever the reason: a refusal names something the player can change, and a run that would settle nothing is a surprise. The only runs that play uncounted ("Not counted: <reason>" on the results screen) are those the server never answered: unreachable, or signed out from the start (the client knows it has no account). A session that ended while the page stayed open is different: the server answers "Not signed in.", which is a refusal, so no run plays and the line is shown; signing in again is the thing they can change, so the client **goes to the sign-in form** (the account screen) with "Not signed in." on it, as LOG OUT would, and does not keep the account's name and LOG OUT under it (#480: they claim a session that has ended) (as built, #488: the line is drawn in the error colour where the server's refusals sit). **One rule for every screen** (#500; built for every screen, START RUN in #488 and the rest in #506, `docs/design/controls.md` §5): any request the client makes that the server answers `not-signed-in` (START RUN, the holding's load, a station, a take, the Writ, a plot, the rack, the inventory's load, a move or a slot, and **a run's own requests**: the pickups read, a Take, the run's end) does the same thing: the account is forgotten, no screen shows its name or LOG OUT, and the client goes to the sign-in form with "Not signed in." on it. The screen does not keep its own refusal line for that answer, and a screen the player has not touched since the session ended does not wait for a press: the first request it makes decides. Nothing is lost that was the server's: the active action, the baskets, the store and the pack are stored, the idle progress is computed from the stored start on the next sign-in, and a move or a slot that was refused was never applied. What is lost is only what the player had typed and not sent (a Name, a plot sentence): the form opens at once and that text is dropped, the same as LOG OUT. After signing in again the player is on the start screen, as after any sign-in. **A run in play is no exception (ruled #506):** when its next request (a Take mid-fight, the pickups read, the end) is answered `not-signed-in`, the client leaves the run for the sign-in form at once and does not let it finish to a results screen reading "Not counted: Not signed in.". Why: a run whose session has ended settles nothing, so finishing it gives the player nothing the form does not, and playing on for minutes to be told it did not count is the surprise this rule exists to prevent (a run that would settle nothing); learning it at the first request costs the least play. Nothing is lost that was counted: the run's server-side effects were never applied, and what the run held in the client alone (time, kills, glass picked up) would have been "Not counted" anyway. It is not a matter of taste, since the file's own rules (the server decides, one rule for every screen) settle it; if David would rather the run finished first, it is a one-line exemption for the run's requests. The account screen's own requests (log in, register) keep their own lines; a `/api/me` at the page's first load that answers `not-signed-in` is the ordinary signed-out start and shows no line. A request that fails for any other reason keeps the screen's own handling. This is the one refusal that leaves the start screen; every other refusal keeps the player on it. A refusal because the picker was switched off under an open page also clears the ENCOUNTER row (as built, #333), so the next press starts the default run.
- **Name screen:** Cross is CONFIRM (as built, #316) and Triangle is SLEEP, each hinted on the screen, so a pad reaches both buttons. Circle closes the screen as on every panel and never sleeps. **Letter picker for a pad** (decided 2026-12-14 by David, #352; written #439; built in M3, the milestone after M2, which is in progress, so until it lands a pad-only player cannot type a Name and the holding's play stops at the Name step). A pad-only player types a Name with an on-screen letter picker on the Name screen. The picker is the pad's way of filling the same Name, not a second field: the Name rules in `docs/design/accounts.md` (NFC, 2–24 characters, the safe-letters filter, at least one letter, only characters the game can draw) are checked by the same validator on CONFIRM, and the same refusal lines show. The rules for the picker:
  - **When it shows.** Only while the last input device was a pad (the same "last input" the hints use). A key press or a mouse or touch input turns it off and gives the real field back (the OS keyboard on touch), with the text typed so far kept in both directions. A pad button turns the picker on again. The picker never shows on a device with no pad input yet, so keyboard and touch players never see it.
  - **Where it sits.** Under the Name field on the Name screen, in the space the figure standing south leaves free, inside the same panel, so the field, the picker and the CONFIRM and SLEEP hints are on one screen without scrolling at 480×270. The field above it shows the text typed so far with a block cursor and a counter ("7/24"), so the player always sees what CONFIRM will send.
  - **What it offers.** The picker offers a deliberate subset of what the Name rules allow (the game designer's choice: a picker for typing a Name, with no digit or punctuation page, which would be new scope). The rules themselves are wider: `validateTypedName` accepts any drawable character (digits and ASCII punctuation too) as long as the Name holds one letter, so a keyboard or touch player may type "Kesh 2" and a pad player cannot; every Name the picker builds passes the same validator, but not every valid Name can be built on the pad. If a Name with digits turns out to matter to pad-only players, that is a later page, not part of this task. **The set, exactly:** every character `c` in `DRAWABLE_CHARS` for which `/^\p{L}$/u.test(c)` holds, plus space, hyphen-minus and apostrophe (U+0020, U+002D, U+0027). That includes the feminine and masculine ordinal indicators and the micro sign (ª, º, µ), which are letters by that test and drawable, and leaves out × and ÷, digits and every other mark. There is no separate list of ranges: the set follows the atlases, and the client builds the pages from it (nothing hard-coded). **Pages, switched with L1 / R1:** capitals A–Z, small letters a–z, and a third group of the remaining letters of the set (the non-ASCII ones, in code point order). Each page carries the space, hyphen and apostrophe keys and the controls DEL and OK. How the grid is laid out (the columns, and whether the third group needs one page or two to fit under the field at 480×270) is ART's to settle in the UI kit (issue #478); the client task is #479. This text does not claim that it fits. The first letter of the field and each one after a space start on the capitals page by themselves; any press of L1 / R1 overrides that.
  - **How the pad moves and picks.** The D-pad or the left stick moves the cursor over the grid (wrapping at the edges; the first position is the capitals page's first letter, or the last one picked on that page). Cross picks the highlighted key: a letter is added at the end of the field (the picker edits the end only, no caret); DEL deletes the last character; OK moves the cursor to the CONFIRM button and does nothing else. Square deletes the last character from anywhere in the picker (hold repeats at the stick's repeat rate), so typing and fixing mistakes never needs the cursor to travel. Past 24 characters Cross on a letter does nothing and the counter blinks once.
  - **Beside CONFIRM and SLEEP.** Triangle stays SLEEP and Cross stays CONFIRM as above, so the picker's Cross has to be told apart from CONFIRM. The rule: **while the cursor is on the grid, Cross picks the key; while it is on the CONFIRM button, Cross is CONFIRM.** The cursor leaves the grid downwards from the last row (or with the OK key) onto CONFIRM, and goes back up with D-pad up, so CONFIRM is two presses from any letter. The hint line says which Cross it is ("Cross: pick" over the grid, "Cross: confirm" on the button), and CONFIRM is never triggered by a letter press, so a long Name cannot be sent by accident. Triangle is SLEEP from anywhere, even with the picker open, and sleeping keeps the typed text for when the screen is next opened. Circle closes the screen as on every panel (the picker does not use it as "delete", so a closing press never eats a character), and the text typed so far is kept until the screen is closed for good. Options does what it does today with the picker open: it closes the screen, like Circle (it is the pad's "back" on this screen), with the same text kept. The Name screen does not read Start today and the picker gives it no job, so Start does nothing there; CONFIRM stays Cross on the CONFIRM button.
  - **Out of scope here.** Typing a username or a password on a pad is not part of this (the account steps keep the real fields), and neither are other scripts: the picker offers what the atlases hold. A Name typed on the pad is the same Name in every other way.

**Presets** on the controls screen, each fully rebindable: *Triggers* (the default above); *Faces* (Square light, Triangle or R2 heavy, Cross or L1 dodge, abilities on Circle or R1, then L2, then D-pad up; Cross = dodge in Combat and interact in Calm: the first scheme, kept for players who prefer it); *Left-stick aim* (aim always follows the move direction with a 20° soft lock, the right stick overrides while deflected, the same buttons as Triggers). Rebinding writes to the player's profile; the defaults and presets live in `packages/shared/data` so MAIN and the tuning panel can change them without code.

**Rebinding and what an open panel reads** (ruled 2026-12-21, #519, for #319). Today the client only selects a preset (`controlsStore`); there is no per-button rebinding screen yet, and this is the rule that screen and the stored profile follow. On the holding, "something open" (a panel, the Name screen, the talk box, build mode, the sleep, the seal) is a third state beside Calm and Combat for the pad's menu buttons. **One fixed set of buttons is read by every open surface, and a rebound interact acts only while nothing is open, or when the button is outside that set.** The set is the same for all surfaces (menu conventions, not bindings, and not narrowed per surface): the four D-pad directions (focus), Cross (confirm), Circle and Options (back), and L1 / R1; on the Name screen also Triangle (SLEEP) and Square (delete, once the letter picker is built). What each surface does with them differs: station, Writ and plot panels use the four D-pad directions and Cross; the rack panel and the talk box use Up/Down and Cross; build mode uses the D-pad, Cross and L1 / R1 (they turn the ghost; no holding panel has tabs); the Name screen uses Cross, Triangle, Circle and Options (no D-pad, and no Square until the picker exists); the sleep's sit and the seal scene read Circle and Options only to swallow them: **while either plays, Esc, Circle, Options and the gear do nothing** (ruled 2026-12-21, #521; they are not "back" there, since nothing is open that back could close, and they never leave the holding, drop the sleep or cut the scene short; the press is dropped, not queued), and the scene always finishes: the sleep reaches the sleep screen and the log-out, the seal ends back on the holding with nothing open (naming closes the plot's panel before the scene starts, and no panel opens after it) and, after a first naming with Kesh's seeds due, Kesh's talk follows it; the away card closes on any button. A button in the set that the open surface has no use for (Left on the rack, L1 on a station panel) does nothing while it is open, and is never Use. So interact bound to a button in the set (a D-pad direction, Circle, Options, L1 or R1; Triangle or Square only on the Name screen) is Use with nothing open and does only the surface's job, or nothing, while something is open; one press has one effect. Interact bound to any other button (L2, R2, the stick clicks, and Triangle or Square off the Name screen) stays Use whatever is open, as E does (Use on an open panel closes it). Cross, when it is not the interact button, confirms only while something is open. With nothing open, an interact bound to Circle or Options is Use, so that button no longer leaves the holding (the other of the two, Esc and the gear still do). **The rebinding screen refuses nothing for this reason** (a D-pad direction is a legal interact), since the rule above already keeps one effect per press; it shows a one-line note under such a binding ("Not Use while a panel is open." for a button in the set, since it still does the panel's own job there (focus, confirm or close) and only its Use meaning is dropped, and for Circle or Options also "No longer leaves the holding.") so the player is not surprised. The existing rule still applies in Calm and Combat: binding an input that already carries an action in that context moves it (the screen says what was unbound), because an input carries at most one action per context. **The left stick's directions are never bindable** (the stick is move and the panels' focus; the rebinding screen offers buttons only, D-pad directions included), so the question does not arise for them.

**The inventory on the holding: I, the Touchpad and the pack button** (ruled 2026-12-21, #526; confirms what #525 built). The `inventory` binding (I, and the Touchpad on all three presets) is one rule for key and pad on the holding. It opens the inventory with nothing open; over a station panel or build mode it closes that and opens the inventory; **over the talk box it opens the inventory and the box stays up**, so closing the inventory returns to the same talk (the talk box holds nothing typed and nothing in flight, so nothing is lost, and a player who wants to look at the pack mid-talk should not have to close Kesh's once-only talk to do it). It does nothing, and the press is dropped, under the sleep's sit and the seal, on the Name screen (a Name typed and not sent would be lost to the inventory's pause) and over the plot sentence panel (the key there is a letter for the sentence); over the Writ and rack panels the key and Touchpad also do nothing, since a feed, a fill or a weapon change may be in flight, while the pack button closes the panel and opens the inventory (a click is aimed, a key is not). The away card closes on that press, like any button. **The hand cursor promises an action:** the mouse shows the hand over a HUD control only while a press on it would act, so over the away card (the card takes the click) and the pack button on the Name screen (dropped) it shows the arrow, as the gear and the chip already do under the sit and the seal. This is narrower than #523's "no HUD control acts": the gear and the chip still act on the Name screen (back closes it; the chip stops the action) and keep the hand there.

**A press on the HUD never reaches the ground** (ruled 2026-12-22, #537; the holding, mouse and touch). A click or tap that lands inside a HUD element as drawn (the Writ block, the purse, the activity chip, the pack button, the toast strip, the gear, touch's controls) or inside build mode's side list is that element's: a pressable one does its own job, any other does nothing. It never walks the Kindled or uses a thing, and in build mode it never places the ghost, counts as a tap toward "Tap again to build" or selects a piece; the ghost and an earlier first tap stay as they were. An element that is not on screen covers nothing. What is not aimed at the ground is unchanged: a right click still cancels build mode over the HUD, Enter and the pad's Cross still confirm the ghost where it stands, a tap outside an open panel still closes it when it lands on the HUD, the talk box and the away card still take a press anywhere, and a thumb that drags from over the toast strip still moves the stick. Runs are not covered: a click there is an attack. Reason: the player is pointing at what is drawn on top, and a confirm spends materials on a tile they cannot see.

### Watch in playtests

Noted by GAME DESIGN and not yet decided (handover, 2026-12-07). Each is something to check against playtest remarks, not a rule.

- **Can players still escape Peelings?** Movement speed came down to 100 on 2026-10-16, and moving away from your aim was slowed to 0.85× on 2026-10-17. Together they could leave a player unable to back away from a Peeling swarm. If playtests show that, the first fix is to raise the backpedal slowdown from 0.85 to 0.9.
- **Scratchers outrun a backpedalling player.** A Scratcher's speed is 88 and a Kindled backing away moves at 0.85 × 100 = 85. That is deliberate (they are on you), and the Haul and a dodge answer it; if players feel they cannot get away at all, the backpedal fix above (0.9) helps here too.
- **Does `unwritten-test` bite?** The autopilot (the sim's deterministic bot) cleared it at full health with nothing stolen, and a Scratcher (6 / 14) dies to two lights. If human players also clear it unrobbed, the Scratcher is too soft or too slow to land its Snatch: look first at how often a Snatch lands, and whether anyone sees a thief run. Do not tune from the bot alone.
- **Hook-thrust hold on light enemies.** The heavy holds its target for 150 ms. If that feels sticky on light enemies, try 80 ms for them only.
- **Sling range against the view.** Since 2026-10-15 a normal 1080p window shows about 14 tiles high, roughly 400 sim px wide. The Sling's heavy reaches 280 px, longer than the 200 px from the Kindled to the screen's side edge, so shots fly off-screen. When the Sling is built, either the view grows to about 18 tiles high or the range comes down.
- **Typing a run seed on touch.** The start screen's seed is a drawn field, so NEW SEED is the only way to change it on a phone (noted in #134, never decided).
- **Renaming a holding.** The lore allows it (the Scriptorium would re-certify the rim-band); in M2 the island is named once. Whether and when renaming comes is undecided.
- **A plot's second naming has no gin before M4.** A plot's first naming is free and a later one costs 1 sealed gin (Holding & village). Gin comes from the Weigh-House counter (wild glass weighed to gin) and Puzur-Amurri's stall, both in Malkhut in M4, so until then only the dev CLI pays it. This is M2 scaffolding, kept on purpose: the price stays 1 gin, no other cost and no interim source is added. Check in M4 that a first rename is affordable after one cave (a cave weighs to 23-34 gin).

### Enemy mechanics per family

Four families, each with its own way of asking the player a question. The table is the one-line version; the specs below it say how each enemy behaves, with numbers proposed for `tuning.json` (a spec's numbers are proposals until `lead-dev` applies them; the Peeling's and Nutshell's are as built, in `docs/design/combat.md` §8, the elites' are proposals).

| Family | Signature mechanic | Drops |
| --- | --- | --- |
| Husks | Shell is armor-poise: break it before core damage lands; drawn to Sparkglass you carry. Elites from Ring II: the Storm-Husk (air; pulls you in, flings Peelings, core shows when it stops), the Cloud-Husk (water; a fog bank hatching Peelings, core glints before it strikes), the Fire-Husk (fire; collapses inward and bursts if not broken first). The Glowing Shell attacks only when struck or when you carry more than 20 wild glass; broken it drops 4 slivers, carried unbroken in a Veil-cloth bag it sells to the Wet House for 6 gin, twice what the broken glass weighs | Sparkglass |
| The Unwritten | Fast boarding, steal Sparkglass before killing; Veil-Cutters cut letters out of the Veil; Choristers erase buffs; Figureheads (heavy) grab a player and drag them toward the rail, and are stunned 3 s by reading their ship's name back (a Scribing rubbing, used as a consumable); some surrender and leave messages | Stolen goods, messages |
| Choirs | Pattern-based constructs. Ophanim come in fours and never turn as they move (Ezekiel 1:17): step out of their lines and close their eyes by hitting them. Seraphim shift through 3 phases, each announced by a three-beat "Holy, holy, holy". Cherubim sweep the room with the turning sword. Malakhim carry Enochian warnings and sometimes deliver lore instead of attacking | Construct parts, lore |
| Dream-Spawn | Floors rearrange and enemies "re-dream" with mutated stats if you linger; content shifts with finished Works | Dream materials, prophetic murals |

#### How a spec reads, and the rules every enemy keeps

A spec gives, per enemy: **role**, **weight class**, **movement**, **attacks** (startup = the telegraph, active, recovery, in ms, as in the player's timing model), **poise** (the shell or plating layers, as in `shell: [...]`), the **perfect-dodge window**, and what makes it different to fight. Poise works as for Husks: the outermost layer holds (the enemy keeps attacking, knockback reduced), a break staggers it and interrupts any wind-up, and only `shellBreakCoreFactor` of that hit's core damage lands. Choir plating and Unwritten armor are the same bar under other names; plating never regrows, and only the Nutshell-style inner layer does where a spec says so.

The Husks as built, for scale (damage is HP of the player's 100):

| Enemy | Weight | Speed | Poise / core | Attack (startup / active / recovery) | Tracks for | Damage |
| --- | --- | --- | --- | --- | --- | --- |
| Peeling | light | 72 | 8 / 16 | Lunge 450 / 170 / 500 | 280 ms | 12 |
| Nutshell | heavy | 34 | 30 + 20 / 50 | Slam 900 / 70 / 700 | 360 ms | 24 |

![Concept picture (script-drawn, not a shippable sheet): the Peeling as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, lunging and broken, and the solid 2 px line of its Lunge (44 px).](media/husks-peeling.png)

*Concept picture (script-drawn, not a shippable sheet): the Peeling as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, lunging and broken, and the solid 2 px line of its Lunge (44 px).*

![Concept picture (script-drawn, not a shippable sheet): the Nutshell as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, with its outer shell broken and with both broken, and its Slam circle (40 px, pink).](media/husks-nutshell.png)

*Concept picture (script-drawn, not a shippable sheet): the Nutshell as it ships (the game's own sheet) beside the Kindled, idle, winding up in pink, with its outer shell broken and with both broken, and its Slam circle (40 px, pink).*

**Four rules for every new attack** (a test in `packages/shared` can check all of them from the data):

1. **Telegraph floor.** Any attack that can hurt has a startup of at least 400 ms, in the telegraph color, with a ground decal if it covers an area. The Peeling's 450 ms is the shortest as built and the Hungerling's Bite (420 ms) the shortest specified; nothing is shorter than 400, and a mutation that speeds a wind-up stops at the floor.
2. **Lock lead.** An attack follows the player only for `trackMs`, then locks, and the lock comes at least 170 ms before the active frames (a human's reaction, with the dodge's own 0 ms startup). If you saw it, you can dodge it. This holds under every mutation: where one shortens a wind-up, `trackMs` is cut to keep the lead.
3. **Dodge cadence.** The dodge's start-to-start time is 640 ms (210 active + 50 recovery + 380 cooldown). Two hits that the same dodge position must answer are at least 640 ms apart; patterns use 700. Hits in different places that one step answers (rain, spread shots) may be closer if no two areas overlap.
4. **Damage budget.** The bands are **ceilings**, not targets: no hit of a light enemy takes more than 12 HP, a medium one's more than 20, a heavy one's more than 24 (under a quarter of the bar), and a boss-tier pattern's hit is the one exception, up to 26 (the Cherub's lion); nothing ever takes more. Most hits sit well below (a Scratcher's 6, a Blank Captain's first strokes 10, a heavy Choir's 14–18, the Figurehead's grab 12). A grab's damage is its hit plus its finish, and the pair stays under 30 (the Figurehead's 12 + 14 = 26). The test checks each hit against its enemy's class ceiling.

**Perfect dodge, everywhere.** The window is the tuned `perfectDodge.windowMs` (130 ms), measured to the moment the attack would connect: the start of the active frames for a strike, the arrival of the leading edge within `marginPx` for a projectile, a beam, a ring or a sweeping blade. An attack that stays dangerous for many ticks (a beam, a ring, a blade) pays out **once per attack instance, never per tick**; a volley of projectiles pays once. Each family adds one **rider** to the perfect dodge, so the move teaches the family's lesson (keys in each family's block, all proposals): the Unwritten overreach, the Choirs open, the Dream-Spawn lose their clock.

**Weight and the Haul.** Light enemies are pulled the whole way, medium half, heavy not at all (the player is pulled to it). Nothing in the three families below has a weight the Haul cannot answer: a light thief can be hooked back, a medium captain pulled half, a heavy wheel or giant reached.

**Aggro.** Only Husks are drawn to the Sparkglass you carry. The Unwritten go for whoever carries the most wild glass in the party; the Choirs ignore glass and follow their pattern; the Dream-Spawn eat glass lying on the floor (the Hungerling).

**Party scaling** is the book's: count and HP scale with party size. Nothing below changes a timing with party size.

#### The elite Husks (Ring II outward)

The Peeling and the Nutshell teach one question: break the shell. The elites ask it while something else is going on, one element each (Lore §6.1). They appear from Ring II outward in caves, ruins, Hollow Storms and Pillar dungeons, one or two at a time and never together, and like every Husk they are drawn to the Sparkglass you carry. All three are **medium** (the Haul pulls them half way), so no hit is over 20; none uses a status, so nothing here waits on a Frayed ruling. No rider: the Husks' lesson is the shell, and each elite's perfect dodge only widens the opening it already gives.

| Enemy | Element | Weight | Speed | Poise / core | Attack (startup / active / recovery) | Tracks for | Damage |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Storm-Husk** | air | medium | 46 | 28 / 60 | Whirl 500 / 150 / 1,200 | 0 (centred on itself) | 16 |
| **Cloud-Husk** | water | medium | 30 | 24 / 70 | Strike 700 / 200 / 900 | 300 ms | 18 |
| **Fire-Husk** | fire | medium | 44 → 66 | 34 / 50 | Scorch 600 / 120 / 600; Burst 1,200 / 150 / 900 | 300 ms (Scorch) | 14; 20 |

**Storm-Husk.** A shell spun so fast it is a whirlwind of flakes; the shell turns, so while it spins the core is not hit-able (core damage lands only in the open window below). It circles you at 46 px/s. *Draw*: a ring of 72 px (not telegraph pink: the pull hurts nothing, and pink is only for wind-ups before attacks that hurt; ART picks a non-signal token, in the Husk's flake tone) fills for 1,000 ms (inward arrows on the ground), then for 700 ms everything inside is pulled toward it at 40 px/s (less than half the player's 100, so walking or dodging out is easy; the pull does no damage) and, when the pull ends, it flings **2 Peelings** outward (every 8 s at most, never more than 4 alive from it). Straight after the pull it *Whirls*: a ring of 36 px around itself, 500 ms wind-up (ring filling), 150 ms active, 16 damage. The Whirl is the **open window**: it must stop to turn, so for its 1,200 ms recovery the shell is open and the core takes full damage, no `shellBreakCoreFactor`. Breaking the shell any time before then also opens it, for 900 ms. The Whirl's centre is its own, so it does not track. Perfect dodge on the Whirl: voided, and the window runs 1,800 ms. It is the elite to learn the Draw on: walk out of the ring early, or hold your ground and dodge the Whirl.

![Concept picture (script-drawn, not a shippable sheet): the Storm-Husk beside the Kindled, spinning and stopped with its core out, and the Draw ring (72 px, dashed hollow-below, not pink) with the Whirl ring (36 px, pink) and the two Peelings it flings; the height (40 px) is David's (#424).](media/husks-storm-husk.png)

*Concept picture (script-drawn, not a shippable sheet): the Storm-Husk beside the Kindled, spinning and stopped with its core out, and the Draw ring (72 px, dashed hollow-below, not pink) with the Whirl ring (36 px, pink) and the two Peelings it flings; the height (40 px) is David's (#424).*

**Cloud-Husk.** A drifting bank of grey shell, **64 px across (a radius of 32; `fogRadiusPx` is the radius)**, that hides what lies inside it and a little of the room around it (the client's fog; telegraph decals draw over it, so nothing that can hurt is ever hidden). It moves at 30 px/s and **hatches a Peeling every 6 s** from inside the bank, three alive at most. The core moves within the fog; **600 ms before it strikes it glints** (a pale spark, not the hit white or the telegraph pink), then *Strike*: the core darts out along a 90 px line, 700 ms wind-up (the glint is the first 600 ms, the pink line on the ground the last 400, overlapping), 200 ms active, 900 ms recovery, 18 damage; it follows you for 300 ms and then locks, 400 ms before it lands. While it recovers the core stands still in the open. **Breaking its shell (24) blows the fog away for 5 s**: no more hatching in that time, the core stands where it is and takes the shell-break factor as usual, and the bank re-forms after. Perfect dodge on the Strike: voided, and the core stays open 600 ms longer. Medium weight, slow: it is the elite for the Sling and the Hookblade, who can hit it from outside.

![Concept picture (script-drawn, not a shippable sheet): the Cloud-Husk's bank beside the Kindled (64 px across, radius 32: the size the text and the data now both give), the glint, the core with the fog blown away, and the Strike line (90 px, pink, over the fog).](media/husks-cloud-husk.png)

*Concept picture (script-drawn, not a shippable sheet): the Cloud-Husk's bank beside the Kindled (64 px across, radius 32: the size the text and the data now both give), the glint, the core with the fog blown away, and the Strike line (90 px, pink, over the fog).*

**Fire-Husk.** A shell that burns inward: its outer layer **shrinks** over the fight, speed rising from 44 to 66 px/s as it does, until it bursts. The clock is 14 s from when it wakes (a ring around it fills slowly and is readable the whole fight). **What the player must read from the clock ring** (ART gives it a look in `readability.md` §2b): how much of the 14 s is left, at a glance and from the corner of the eye, with no digits; that it is a clock and not a hit (so not telegraph pink: pink stays for the Burst's own 1,200 ms ring, which must never be mistaken for it, so the clock ring is smaller than 60 px and not on the ground decal layer of a wind-up); that it is nearly spent (the last 3 s change its look, a change that reads in a still frame, not by blinking alone); and that breaking the shell stops it (the ring vanishes the moment the shell breaks, and does not return, so the player sees the defuse). It follows the Husk and does not hide behind other enemies or the Husk's own shell. *Scorch*: a 90° cleave, 40 px, 600 ms wind-up, 120 ms active, 600 ms recovery, 14 damage, tracks 300 ms, so it locks 300 ms before. **Burst**: if the shell is unbroken at 14 s (if a Scorch is under way then, the Burst waits until that Scorch's recovery ends, so the 640 ms cadence and the 1,200 ms after the last hit hold), a ring of 60 px fills for 1,200 ms (pink, on the ground), then 150 ms active, 20 damage, and the core is left open for 900 ms after. The Burst happens once: afterwards the clock is spent, the shell is gone, and the Husk fights on as a bare core (Scorch only, at 66 px/s) until it dies. **Breaking the shell (34) before the clock ends defuses it**: the Burst is voided and it staggers as for any shell. Perfect dodge on the Burst: voided and the shell cracks (its outer layer breaks), the same as if you had done it. The elite for the player who has not learned to hurry.

![Concept picture (script-drawn, not a shippable sheet): the Fire-Husk beside the Kindled, shrinking in three stages to a bare core, and the Scorch cleave (90 degrees, 40 px) with the Burst ring (60 px), both pink; the 14 s clock ring is drawn as ART ruled it (`readability.md` §2b): 14 one-second slots filling clockwise in spark-ember, the last 3 thicker and amber, unfilled slots hollow, never pink, never white, shown nearly empty at the wake, half full at 7.5 s and with the thick amber slots at 12.2 s, and gone once the shell breaks; the height (44 px shrinking to 30) is David's (#424).](media/husks-fire-husk.png)

*Concept picture (script-drawn, not a shippable sheet): the Fire-Husk beside the Kindled, shrinking in three stages to a bare core, and the Scorch cleave (90 degrees, 40 px) with the Burst ring (60 px), both pink; the 14 s clock ring is drawn as ART ruled it (`readability.md` §2b): 14 one-second slots filling clockwise in spark-ember, the last 3 thicker and amber, unfilled slots hollow, never pink, never white, shown nearly empty at the wake, half full at 7.5 s and with the thick amber slots at 12.2 s, and gone once the shell breaks; the height (44 px shrinking to 30) is David's (#424).*

**What is different about the elites.** The Husk is slow and armored and the Peeling's swarm is a nuisance; the elites make the shell a thing on a clock, a place or a moment. Their cores are 50 to 70 (the Nutshell's is 50) because the fight is not the core, it is the opening. They are the family's answer to "break the shell, then hit it": here you break it to *get* the opening.

**Proposed numbers** (nested in `husks`, same keys and units as `husks.peeling`; the shared rules reuse `husks.weightClasses`, `husks.knockbackMs` and `shellBreakCoreFactor`):

```json
"stormHusk": { "radiusPx": 9, "shell": [28], "core": 60, "speed": 46, "acceleration": 400, "friction": 800, "mass": 1.6,
  "weightClass": "medium", "attackRangePx": 36,
  "draw": { "startupMs": 1000, "pullMs": 700, "radiusPx": 72, "pullSpeed": 40, "flingPeelings": 2, "everyMs": 8000, "peelingsMax": 4 },
  "attack": { "startupMs": 500, "activeMs": 150, "recoveryMs": 1200 }, "whirlRadiusPx": 36, "trackMs": 0, "damage": 16,
  "openMs": 1200, "openOnBreakMs": 900, "openOnPerfectDodgeMs": 1800, "openCoreFactor": 1,
  "cooldownMs": 1400, "cooldownJitterMs": 600, "hitstopMs": 70, "shake": 4, "staggerMs": 600, "flinchMs": 180,
  "armoredKnockbackFactor": 0.4, "sparkglassDrop": 3, "spawnMs": 800 },
"cloudHusk": { "radiusPx": 9, "shell": [24], "core": 70, "speed": 30, "acceleration": 300, "friction": 700, "mass": 1.8,
  "weightClass": "medium", "fogRadiusPx": 32, "hatchEveryMs": 6000, "hatchMax": 3,
  "attack": { "startupMs": 700, "activeMs": 200, "recoveryMs": 900 }, "glintMs": 600, "strikeLengthPx": 90, "trackMs": 300, "damage": 18,
  "fogClearMs": 5000, "openOnPerfectDodgeMs": 600,
  "cooldownMs": 1600, "cooldownJitterMs": 700, "hitstopMs": 70, "shake": 4, "staggerMs": 600, "flinchMs": 180,
  "armoredKnockbackFactor": 0.4, "sparkglassDrop": 3, "spawnMs": 800 },
"fireHusk": { "radiusPx": 9, "shell": [34], "core": 50, "speed": 44, "speedAtBurst": 66, "acceleration": 450, "friction": 900, "mass": 1.6,
  "weightClass": "medium", "attackRangePx": 40,
  "attack": { "startupMs": 600, "activeMs": 120, "recoveryMs": 600 }, "scorchArcDeg": 90, "trackMs": 300, "damage": 14,
  "burstAfterMs": 14000, "burst": { "startupMs": 1200, "activeMs": 150, "recoveryMs": 900, "radiusPx": 60, "damage": 20 },
  "cooldownMs": 1400, "cooldownJitterMs": 600, "hitstopMs": 70, "shake": 4, "staggerMs": 600, "flinchMs": 180,
  "armoredKnockbackFactor": 0.4, "sparkglassDrop": 3, "spawnMs": 800 }
```

Checks against the four rules: every startup is at least 400 ms (the shortest, the Whirl, is 500, and the Draw does no damage); locks come at least 170 ms before the active frames (Strike 400, Scorch 300; the Whirl and the Burst are centred on the Husk and do not track); the Whirl and Burst are 1,200 ms or more after the last hit in the same place, so the dodge answers each; the highest hit is the Burst's 20, the medium ceiling. The test reads all of it from the data. The sparkglass drop of 3 matches the Nutshell; the elites' extra reward is the open window, not more glass. Watch: the dodge cadence is per enemy, so Peelings flung or hatched by an elite can land hits that stack with the elite's own; check in playtests that no fight feels unfair for it. Open for `lead-dev`: the Storm-Husk's pull and the Cloud-Husk's fog are new effects in the sim (a timed pull toward a point; a hidden-from-view flag the client reads), so they come as a separate ticket from the numbers.

#### The rest of the Husks (Glowing Shell, Rind-Eel, Mourning Husk)

Lore §6.1 names three more Husks. Two are specified here with the same four rules and the same table columns; the third waits.

| Enemy | Weight | Speed | Poise / core | Attack (startup / active / recovery) | Tracks for | Damage |
| --- | --- | --- | --- | --- | --- | --- |
| **Glowing Shell** | medium | 0 asleep, 32 awake | 20 / 30 | Flare 800 / 120 / 900 | 0 (centred on itself) | 10 |
| **Rind-Eel** | light | 0 (it sits at its crack) | 10 / 14 | Lash 450 / 150 / 600 | 280 ms | 10 |

**The Glowing Shell as an enemy.** The half-redeemable Husk: it never hunts. It has two states.

- *Asleep* (the stand-down mark): it hangs in place, does not move, does not attack and ignores the Sparkglass you carry (the one Husk that does). It can be taken whole (the Pickup's Take above) while it is asleep.
- *Awake*, in either of two cases the lore names: it is **struck** (any hit that lands on it, poise damage included; it stays awake for good) or the diver within 96 px **carries more than 20 wild glass** (a starting value; it stands down again, harmless, when the carrier is back at 20 or fewer, or leaves 160 px; it never stands down once struck). An awake Shell cannot be taken. It walks at 32 px/s toward the one who woke it (the carrier, or the one who struck it) and *Flares*: a ring of 40 px around itself, 800 ms wind-up (the ring filling, pink, on the ground), 120 ms active, 900 ms recovery, 10 damage, one attack on a 2,000 ms cooldown (jitter 700 ms). The Flare is centred on itself, so it does not track; the only place to dodge is out of the ring or through it at the right moment. It does not hatch, whirl or burst; it is the gentlest hit in the family.
- It is **medium** (the Haul pulls it half way). Its shell is one layer of 20 and its core 30: the light shows through the whole body (Lore §6.1), but the core is still behind the shell, so the shell-break rule holds as for any Husk (the core takes `shellBreakCoreFactor` of a hit until the shell is broken). Perfect dodge on the Flare: voided, and the core is open for 600 ms after the Flare (a hit in that time takes the core at full, shell or not, the same opening the elites' perfect dodge gives; the Shell has no open window of its own, so `openOnPerfectDodgeMs` 600 is the whole of it); no rider. It drops **4 slivers** of wild glass (the book's number; a Nutshell drops 3), and no more for the Flare's being a gentle one: its richer drop is the reward for not provoking the room.
- **What the player should learn:** an asleep Shell is a choice, not a threat: take it whole for 6 sealed gin (Wet House) or break it for 4 slivers (3 gin), and a diver heavy with glass turns the choice into a fight. It is the book's one Husk that rewards leaving it alone.

**The Rind-Eel.** A ribbon of mottled grey rind with a dim light along it: the first ring's and the first cave's ambusher, light and fragile, a Husk of *place* rather than of shell (the Peeling is the swarm, the Nutshell the wall).

![Concept picture (script-drawn, not a shippable sheet): the Rind-Eel beside the Kindled, submerged (only a ripple of its light), surfaced, in the Lash's 450 ms wind-up (the body pink) and hooked out of its crack and stranded flat on the floor, with the Lash line (56 px, pink) and the 24 px hook circle; the Lash is drawn at the ruled 10 px (20 world px) wide, and the Rind-Eel's surfaced length is not ruled (it waits for its tuning block).](media/husks-rind-eel.png)

*Concept picture (script-drawn, not a shippable sheet): the Rind-Eel beside the Kindled, submerged (only a ripple of its light), surfaced, in the Lash's 450 ms wind-up (the body pink) and hooked out of its crack and stranded flat on the floor, with the Lash line (56 px, pink) and the 24 px hook circle; the Lash is drawn at the ruled 10 px (20 world px) wide, and the Rind-Eel's surfaced length is not ruled (it waits for its tuning block).*

- It lives in a **crack** (a floor crack in the room's template, Lore §14.5's second room) and is *submerged* between attacks: while submerged it cannot be hit or hurt, and it is not drawn except as a faint ripple of its light. It **surfaces** at the crack nearest the diver after 2,500 ms submerged (jitter 800 ms), visible and hittable at once, and then *Lashes*: a straight line of 56 px by **10 px wide** (ruled #513: the width of the Ophan's beam, `ophan.beam.widthPx` 10 (16 damage), and of the Cherub's Eagle line, `cherub.eagle.widthPx` 10 (20 damage), both in the proposed Choir tuning block in this file's Choir section, not yet in `tuning.json`, whose only attack `widthPx` is the player's heavy thrust, 12; the Lash is the lighter hit, 10 damage; the concept picture above draws it at 10 px, 20 world px), 450 ms wind-up (the line on the ground, pink), 150 ms active, 600 ms recovery, 10 damage, follows for 280 ms and locks 170 ms before it lands. After the Lash it stays up for a further 1,200 ms (the open window), then sinks again. Breaking its shell (10) while up staggers it and holds it up for the stagger's length.
- It does not move: a surfaced Rind-Eel stays at its crack. **The Haul pulls it the whole way** (light), and one hooked out of its crack (more than 24 px from it) cannot sink: it Lashes on a 1,800 ms cooldown until it dies, a free kill for the Hookblade and a reason to hook. Perfect dodge on the Lash: voided, and it stays surfaced 600 ms longer; no rider.
- Rule check: startup 450 is at least the 400 floor and its lock lead is 170 ms; 10 damage is under the light ceiling of 12; one Lash per 640 ms in the same place is not reachable (a Lash then 1,200 ms up then 2,500 ms down). It is drawn to the Sparkglass you carry like every Husk, but only in the sense that it surfaces at the crack nearest the carrier.
- Drops: 1 sliver of wild glass in a cave. **Deep-casting from the pier is a different thing** (Holding & village, Economy): a Rind-Eel on the line gives rind for the Thread Lofts and no glass, and that fight, if the pier has one, is the same Lash in an open water tile; its design waits on the pier's deep-casting design, not on this entry.

**The Mourning Husk waits.** Lore gives only two lines (a shell around a human-shaped spark that whispers settlers' names; rare; Heart Reach; "ties into Layer 8"). It cannot be specified before Layer 8 says whose names these are, what the whisper does to the diver and what the spark is for; a spec written now would guess at the lore. It waits for Layer 8's design (LORE's chapter and David's direction on how personal the whispering is) and ships no data until then. When it is specified it keeps the shared rules: medium or heavy, no hit over its class ceiling, a 400 ms telegraph floor, and a status only if the status ruling (#216) allows one.

**Proposed numbers** (nested in `husks`, same keys as the elites; the first values for `lead-dev`, not yet built):

```json
"glowingShell": { "radiusPx": 8, "shell": [20], "core": 30, "speed": 32, "acceleration": 300, "friction": 700, "mass": 1.4,
  "weightClass": "medium", "carryWakeGlass": 20, "wakeRadiusPx": 96, "standDownRadiusPx": 160,
  "attack": { "startupMs": 800, "activeMs": 120, "recoveryMs": 900 }, "flareRadiusPx": 40, "trackMs": 0, "damage": 10,
  "openOnPerfectDodgeMs": 600,
  "cooldownMs": 2000, "cooldownJitterMs": 700, "hitstopMs": 70, "shake": 4, "staggerMs": 600, "flinchMs": 180,
  "armoredKnockbackFactor": 0.4, "sparkglassDrop": 4, "spawnMs": 800 },
"rindEel": { "radiusPx": 6, "shell": [10], "core": 14, "speed": 0, "acceleration": 0, "friction": 1200, "mass": 0.5,
  "weightClass": "light", "attackRangePx": 56,
  "submergedMs": 2500, "submergedJitterMs": 800, "surfacedMs": 1200, "strandedCooldownMs": 1800, "strandedAfterPx": 24,
  "attack": { "startupMs": 450, "activeMs": 150, "recoveryMs": 600 }, "lashLengthPx": 56, "trackMs": 280, "damage": 10,
  "openOnPerfectDodgeMs": 600,
  "hitstopMs": 60, "shake": 3, "staggerMs": 500, "flinchMs": 160,
  "armoredKnockbackFactor": 0.4, "sparkglassDrop": 1, "spawnMs": 700 }
```

`lead-dev` note: the Glowing Shell's two states and the Rind-Eel's submerged state (untargetable, harmless, a per-crack position from the room template) are new sim behaviours, a separate ticket from the numbers. Watch: whether `carryWakeGlass` 20 comes up too early or too late in play (a 20-sliver pack is a good run).

#### The Unwritten

Raiders who struck the aleph from their own Writs (Lore §6.2). They fight on ships and in wrecks, in boarding fights of one to three rooms, and come to the player: they are fast, they go for Sparkglass first and for the Kindled second, and the fight is a chase as much as a brawl. Where a Husk wants you, an Unwritten wants what you carry. Weapons: the Hookblade's Haul is the answer to a thief running; the Sling and the Keelmaul are named for Choristers and Blank Captains.

| Enemy | Role | Weight | Poise / core | Speed |
| --- | --- | --- | --- | --- |
| **Scratcher** | Grunt and thief | light | 6 / 14 | 88 |
| **Veil-Cutter** | Flanker; frays the Veil | light | 10 / 24 | 80 |
| **Chorister of the Fled** | Support: erases buffs, re-armors allies | light | 14 / 20 | 60 |
| **Figurehead** | Heavy: grabs and drags to the rail | heavy | 60 / 70 | 34 |
| **Blank Captain** | Commander: a three-stroke duel, calls the crew | medium | 40 / 90 | 58 |

Scratchers outrun a Kindled who backs away at 0.85 × 100 = 85 px/s; that is deliberate (they are on you), and the Haul and a dodge answer it (on the Watch list).

**Scratcher.** Moves straight at the carrier of the most wild glass; circles at the edge of its range while its attack cools down, as the Peeling does. *Snatch*: a short lunge, 450 ms wind-up (it crouches, pink, one arm out), 140 ms active, 450 ms recovery; 6 damage and, on a hit, it takes up to 2 wild glass from the run's pack and **flees** at 110 px/s toward the nearest spawn point (`S`), leaving the map after 4 s with what it took. Staggering it (the Haul, a shell break) or killing it drops everything it carries where it stands. Perfect dodge on the Snatch: voided, and the Scratcher overreaches and stands staggered for 300 ms. A Scratcher whose shell is broken and whose core is under 25% surrenders 15% of the time (seeded): it kneels, stops being hostile (the room can turn Calm), drops a handful of glass and leaves a message, a trace-like line in the pool LORE writes.

**The Scratcher as built (UN-1, #266), confirmed.** Each point the first build left to the developer is now a rule:

- **One steal each, and only a real one.** A Snatch that finds no glass to take only hurts and the steal stays unspent: it tries again. A Snatch that would kill takes nothing: a thief robs the living, so the death rule (half the wild glass carried, sunk into the haze-bank) is worked out on the whole pack. (Built since the first build and pinned by tests, #459: the Snatch's damage is applied first, and at 0 HP the run is already dead when the steal is tried, so it takes nothing.)
- **A thief runs at once.** It skips the Snatch's 450 ms recovery and runs when the lunge's active frames end. Otherwise the Snatch would be a free light hit with a getaway; as it is, the Haul and a dodge stay the answer.
- **A thief that drops its glass fights on.** Staggered, it drops what it carries, stops fleeing and fights on with its steal spent: its Snatch only hurts.
- **It runs to the nearest spawn point, straight, and waits there.** No pathfinding: a wall can hold it, which is the player's chance. It leaves the map 4 s after the steal.
- **The Snatch's reach** is the Peeling's lunge (`unwritten.scratcher.hitPadPx` 2, the same as the Peeling's). Its shell is one thin layer (poise 6), so one light breaks it and a stagger drops the glass.
- **`unwritten-test`** (Core Ring: four Peelings, then three Scratchers; Spill: two Scratchers with three Peelings, then four Scratchers) is a test bed for the Scratcher, never a place in the world. Its waves are data and may change without a ruling.
- **The results screen** reads in the order FOUND, STOLEN, KEPT, and the three add up: **FOUND is all the wild glass the Kindled picked up**, stolen glass included; STOLEN is what thieves got away with, **and what a thief still holds when the run ends** (built, #487. The ruling, #480: a death or a clear while a Scratcher that has taken glass has not yet left (today only a death can end a run so, because a hostile thief keeps its room fighting and the run cannot clear until the thief has left or dropped the glass; the rule covers the clear anyway); the glass was taken from the pack and was not given back, so it is STOLEN and in FOUND, which keeps the rows adding up without FOUND understating the pick-ups; glass a thief dropped and the Kindled did not pick up again lies in the world and is in no row, as wild glass never picked up is not); KEPT is what comes home (a clear: FOUND minus STOLEN; a death: half of that). The first build left stolen glass out of FOUND (FOUND 14, STOLEN 2, KEPT 14), which read as a sum that does not close. **Row wording (GAME DESIGN's ruling, #492):** on a clear the row reads "SPARKGLASS KEPT", with no "(100%)": the sum says it, and a percentage there reads as a share of FOUND. On a death it reads "SPARKGLASS KEPT (50%)", unchanged: the percentage is the death rule's own number (`run.sparkglassKeptOnDeath`), so the label stays true if the number is tuned, which a word like "HALF" would not. **A tuned 1 reads "SPARKGLASS KEPT (100%)" on a death, and that is wanted (#513):** it is the death rule's own number, true to it, and it tells the player the death cost them nothing in glass; the STOLEN row still shows what thieves took, so the three rows still add up. A tuned 0 reads "(0%)" the same way. The code builds the label from the number and needs no special case. With the minus and the rule it reads as half of the line above. Row order, colours and the drawn sum are ART's to set on the screen (`readability.md` §4). Whether STOLEN stays "lost" for good waits on ticket #217.
- **The surrender** (kneeling at under 25% core) is not built and is not ruled here: it waits on ticket #218.

![Concept picture (script-drawn, not a shippable sheet): the Scratcher beside the Kindled, large, and its Snatch (the spec gives no ground shape for it).](media/unwritten-scratcher.png)

*Concept picture (script-drawn, not a shippable sheet): the Scratcher beside the Kindled, large, and its Snatch (the spec gives no ground shape for it).*


**Veil-Cutter.** Approaches by the flank, aiming for the side opposite your aim (135° off it), so it punishes retreating and backing into a corner. *Cut*: a two-stroke X drawn as one telegraph (the crossed pink lines on the ground, an arc of 100° and 32 px reach), 520 ms wind-up, 120 ms active, 600 ms recovery; 8 damage and **Frayed** for 6 s: you take 25% more damage from everything. Frayed does not stack; another cut restarts it. A Live Coal, a status draught or a helmet that blocks a status clears or stops it. Perfect dodge on the Cut: voided, and any Frayed on you ends (the Veil holds again).

![Concept picture (script-drawn, not a shippable sheet): the Veil-Cutter beside the Kindled, large, and the X of its Cut (100 degrees, 32 px reach, drawn pink).](media/unwritten-veil-cutter.png)

*Concept picture (script-drawn, not a shippable sheet): the Veil-Cutter beside the Kindled, large, and the X of its Cut (100 degrees, 32 px reach, drawn pink).*


**Chorister of the Fled.** Keeps 120 px from you and backs off when you come within 60. *Chant* ("Unsung"): she stands still for 1,200 ms with a ring of 96 px filling in on the ground around her, then pulses. The ring is **not pink** (pink is only for a wind-up before a hurt, readability §2b rule 1; the chant does no damage): it is drawn as the Storm-Husk's Draw ring is, a dashed `hollow-below` circle with a `hollow-dusk` dither, and its own wind-up pose is not pink either. On the pulse: every player buff inside the ring ends (the Keelmaul's Ballast, a timed run-seal effect; never the seal itself, a ration's heal or a food buff), and every Unwritten inside has its outermost shell layer restored by 50% of that layer's maximum (a broken layer stays broken). Cooldown 6 s. She cannot be perfect-dodged (the chant does no damage): the answer is to break her. A stagger or a shell break during the chant stops it, staggers her 600 ms and starts the cooldown. Between chants she throws scrap (*Cast-off*, a slow projectile, 600 ms wind-up, 7 damage) so she is never idle. She is why the Sling and the Haul exist.

![Concept picture (script-drawn, not a shippable sheet): the Chorister beside the Kindled, large, and the Unsung ring (96 px, dashed hollow-below, not pink).](media/unwritten-chorister.png)

*Concept picture (script-drawn, not a shippable sheet): the Chorister beside the Kindled, large, and the Unsung ring (96 px, dashed hollow-below, not pink).*


**Figurehead.** A carved saint on rope legs, slow; it advances while its arm of rope winds up. *Grab*: 800 ms wind-up (a pink line 56 px long on the ground; it follows you for 320 ms and then locks), 120 ms active, 900 ms recovery. Armored from the wind-up on. On a hit: 12 damage and you are **held**: you cannot move or dodge, but you can attack and use abilities; it walks you at 50 px/s toward the nearest wall (the rail, on a ship), you trailing 24 px behind it on the rope (inside the Hook-thrust's reach), for at most 2.5 s; at the wall it slams you for 14 and lets go. **The slam has a startup of 400 ms** (the readability floor, §1 rule 1): when the Figurehead is within 20 px of the wall (the distance 50 px/s covers in 400 ms), or at once if the hold began there, it stops and the wall's 32 px cell is marked pink (readability §2c, the slam point); the slam lands 400 ms later. The mark is seen by the whole party, who can still break the hold in that time (stagger, stun, kill: no slam). The 2.5 s cap on the hold includes the 400 ms; if the wall is not reached with 400 ms to spare, the hold ends with no slam (a wall farther than about 100 px is never slammed). The hold ends early if the Figurehead is staggered (an outer-layer break), stunned or killed; its shell is 60, so two full-charge thrusts break it, or a light, a near-full charged thrust (45) and a light (10 + 45 + 10 = 65); a tap thrust (20) is not enough in that count. **Reading its ship's name back** (a Scribing rubbing, a consumable) stuns it for 3 s, and in that time it takes no more than normal damage and stays where it stands. Perfect dodge on the Grab: voided, the rope snaps and it is staggered 600 ms.

![Concept picture (script-drawn, not a shippable sheet): the Figurehead beside the Kindled, large, and its Grab line (56 px, pink); the hold itself is open (#222), not drawn.](media/unwritten-figurehead.png)

*Concept picture (script-drawn, not a shippable sheet): the Figurehead beside the Kindled, large, and its Grab line (56 px, pink); the hold itself is open (#222), not drawn.*


**Blank Captain.** A duelist who fights a count: three strokes, each its own arc and its own telegraph (110° arc, 36 px reach). Stroke 1 has a 520 ms wind-up; strokes 2 and 3 follow 500 ms after the last one's recovery; hits are 700 ms apart (the dodge cadence), so each can be answered. Damage 10, 10, 16; 800 ms recovery after the third. Tracks only 300 ms per stroke. **Rally**: at 50% core it sounds a horn (1,000 ms, armored) and calls two Scratchers from the spawn points, once. Medium weight: the Haul pulls it half way. Perfect dodge on any stroke is the usual; on the **third** it opens the Captain: 1,200 ms of stagger with no poise needed, the duel's reward. The Keelmaul's Ram stopping it, and the Catch's 250 ms window on stroke 3, are the intended answers.

![Concept picture (script-drawn, not a shippable sheet): the Blank Captain beside the Kindled, large, and one of its three stroke arcs (110 degrees, 36 px reach, pink).](media/unwritten-blank-captain.png)

*Concept picture (script-drawn, not a shippable sheet): the Blank Captain beside the Kindled, large, and one of its three stroke arcs (110 degrees, 36 px reach, pink).*


**What is different about the family.** Husks come at you; the Unwritten come for your pack. The fight has a clock (4 s to hook a thief), a priority (the Chorister before the others), a status (Frayed) and a few moments where control is taken (the Figurehead's rope). They are fast and fragile where the Husks are slow and armored: poise is small, cores are small, mistakes are expensive.

**Proposed numbers** (new top-level block `unwritten` in `packages/shared/data/tuning.json`; same keys and units as `husks.peeling`; shared rules reuse `husks.weightClasses` and `husks.knockbackMs`):

```json
"unwritten": {
  "stealGlassMax": 2, "fleeSpeed": 110, "fleeMs": 4000, "surrenderPermille": 150, "surrenderCoreBelowPermille": 250,
  "frayedMs": 6000, "frayedDamageFactor": 1.25,
  "perfectDodgeOverreachMs": 300,
  "scratcher": { "radiusPx": 6, "shell": [6], "core": 14, "speed": 88, "acceleration": 800, "friction": 1200, "mass": 0.7,
    "weightClass": "light", "attackRangePx": 30, "attack": { "startupMs": 450, "activeMs": 140, "recoveryMs": 450 },
    "trackMs": 260, "cooldownMs": 1000, "cooldownJitterMs": 500, "damage": 6, "hitstopMs": 50, "shake": 2,
    "staggerMs": 380, "flinchMs": 200, "armoredKnockbackFactor": 0.5, "sparkglassDrop": 1, "spawnMs": 500, "lungeSpeed": 240 },
  "veilCutter": { "radiusPx": 6, "shell": [10], "core": 24, "speed": 80, "acceleration": 800, "friction": 1200, "mass": 0.8,
    "weightClass": "light", "attackRangePx": 34, "attack": { "startupMs": 520, "activeMs": 120, "recoveryMs": 600 },
    "trackMs": 300, "cooldownMs": 1400, "cooldownJitterMs": 600, "damage": 8, "hitstopMs": 60, "shake": 2,
    "staggerMs": 400, "flinchMs": 220, "armoredKnockbackFactor": 0.5, "sparkglassDrop": 1, "spawnMs": 500,
    "cutArcDeg": 100, "cutReachPx": 32, "flankFromAimDeg": 135 },
  "chorister": { "radiusPx": 6, "shell": [14], "core": 20, "speed": 60, "acceleration": 700, "friction": 1200, "mass": 0.7,
    "weightClass": "light", "keepDistancePx": 120, "retreatWithinPx": 60,
    "attack": { "startupMs": 1200, "activeMs": 100, "recoveryMs": 700 }, "trackMs": 0, "cooldownMs": 6000, "cooldownJitterMs": 1500,
    "chantRadiusPx": 96, "shellRestoreFraction": 0.5, "interruptStaggerMs": 600,
    "castOff": { "startupMs": 600, "activeMs": 80, "recoveryMs": 700, "trackMs": 300, "damage": 7, "projectileSpeed": 150, "rangePx": 140 },
    "hitstopMs": 40, "shake": 1, "staggerMs": 400, "flinchMs": 220, "armoredKnockbackFactor": 0.5, "sparkglassDrop": 2, "spawnMs": 500 },
  "figurehead": { "radiusPx": 12, "shell": [60], "core": 70, "speed": 34, "acceleration": 300, "friction": 700, "mass": 3,
    "weightClass": "heavy", "attackRangePx": 56, "attack": { "startupMs": 800, "activeMs": 120, "recoveryMs": 900 },
    "trackMs": 320, "cooldownMs": 2200, "cooldownJitterMs": 800, "damage": 12, "hitstopMs": 80, "shake": 4,
    "dragSpeed": 50, "dragMaxMs": 2500, "ropeLengthPx": 24, "railSlamDamage": 14, "nameStunMs": 3000, "perfectDodgeStaggerMs": 600,
    "staggerMs": 700, "flinchMs": 150, "armoredKnockbackFactor": 0.3, "sparkglassDrop": 3, "spawnMs": 800 },
  "blankCaptain": { "radiusPx": 9, "shell": [40], "core": 90, "speed": 58, "acceleration": 500, "friction": 1000, "mass": 1.6,
    "weightClass": "medium", "attackRangePx": 36, "attack": { "startupMs": 520, "activeMs": 100, "recoveryMs": 100 },
    "strokes": 3, "chainStartupMs": 500, "chainRecoveryMs": 800, "strokeDamage": [10, 10, 16], "strokeArcDeg": 110,
    "trackMs": 300, "cooldownMs": 1800, "cooldownJitterMs": 600, "hitstopMs": 70, "shake": 3,
    "rallyAtCoreFraction": 0.5, "rallyStartupMs": 1000, "rallyCount": 2, "openingMs": 1200,
    "staggerMs": 600, "flinchMs": 150, "armoredKnockbackFactor": 0.3, "sparkglassDrop": 4, "spawnMs": 700 }
}
```

#### The Choirs

Constructs of the Throne-Chariot, still carrying out their last orders (Lore §6.3): *guard the way, let none reach the center*. They keep to ruins, Wheel-Pillar halls and deep dungeons, they are never in a hurry and they do not want anything from you. A Choir fight is **a rhythm, not a brawl**. Every Choir attack starts on a beat of the family's clock (`choirs.beatMs`, 600 ms, a slow pulse the audio keeps), their rhythm attacks (beams, rings, pulses, stomps, the turning sword) do not follow you at all (`trackMs` 0: the pattern is the telegraph), and the few aimed ones follow only briefly, never over 400 ms, and lock at least 170 ms before they land (the Malakh's strike 300 ms, the Seraph's flame column and dive, the Cherub's lion and eagle 400 ms), and nothing is random inside a fight: the seed picks which pattern a room starts with, and from then on it repeats. Learn the pattern, find the safe place, strike on the rest beats. Choirs ignore the Sparkglass you carry, and no Choir has jitter in its cooldowns.

| Enemy | Role | Weight | Poise / core | Speed |
| --- | --- | --- | --- | --- |
| **Malakh** | Herald: warns, or fights if struck | light | 12 / 20 | 70 |
| **Ophan** (always four) | Beam lines; closing eyes | heavy | 24 plating + 4 eyes of 10 / 40 | 28 |
| **Seraph** | Three-phase elite, announced by the chant | heavy | 40 face plating / 120 | 40 grounded, 90 winged |
| **Cherub** | Boss-tier door guard: four faces and the turning sword | heavy | 4 × 24 face plates / 160 | 30 |

**Malakh.** Walks the ruin with its staff and does nothing until you are within 48 px, or until it is struck. Whether it delivers or fights is decided at room generation (60% deliver, seeded): a delivering Malakh stops, the Herald line is drawn (Combat is not entered, it is not hostile), and it offers the Choirs' word once. A fighting Malakh is a light melee enemy: *Strike*, 600 ms wind-up (it raises the staff, pink, and its warning glyphs flare), 100 ms active, 600 ms recovery; 10 damage. A struck delivering Malakh fights from then on and the encounter's offered word is lost. Perfect dodge is the usual. It is the one Choir that can be killed in a few hits; killing it drops lore, not parts.

![Concept picture (script-drawn, not a shippable sheet): the Malakh (39 px) beside the Kindled, large, and its 48 px wake ring (not pink); Strike has no ground shape in the spec.](media/choirs-malakh.png)

*Concept picture (script-drawn, not a shippable sheet): the Malakh (39 px) beside the Kindled, large, and its 48 px wake ring (not pink); Strike has no ground shape in the spec.*

**Ophan.** A wheel of two rings; four of them come as one formation, a 2 × 2 square about 80 px apart, and they **never turn**: the formation slides along the four compass lines only, switching direction every 4 beats. Each wheel has four eyes at north, east, south and west. Each wheel opens one eye every 4 beats (2,400 ms), in turn north, east, south, west, and the formation staggers the wheels so one eye somewhere opens each beat; 700 ms after it opens it fires a beam along that compass line: 10 px wide, 160 px long, 150 ms active, 16 damage. The open eye glows telegraph pink as it widens and the beam's line is drawn dithered on the ground at once. A hit on the wheel from the side an open eye faces lands on that eye (poise 10: one light hit shuts it, and it stays shut for 9 s, longer than the 7.2 s it takes the four eyes to come round, so a wheel can be blinded within one round); any other hit chips the 24-point plating, which staggers the wheel 700 ms when it breaks. **All four eyes shut: blind**, staggered 2,500 ms with the core exposed (each eye must be hit in its own 700 ms window, which is the skill). The beams make a grid on the floor; the cells between them are safe; closing an eye means standing in its line while it winds up, so the risk is the player's choice. Perfect dodge on a beam: the line's first tick within the margin; one reward per beam.

![Concept picture (script-drawn, not a shippable sheet): an Ophan (44 px) beside the Kindled (one eye opening, one open, one closed, one shut) and a formation's beams with the safe square between them.](media/choirs-ophan.png)

*Concept picture (script-drawn, not a shippable sheet): an Ophan (44 px) beside the Kindled (one eye opening, one open, one closed, one shut) and a formation's beams with the safe square between them.*

**Seraph.** An elite alone in its room, never in a crowd. Its three phases are announced by the **chant**: three beats (0, 600, 1,200 ms) of "Holy, holy, holy" (ΑΓΙΟΣ) and a pulse of fire at 1,800 ms, a ring growing to 72 px from the 1,200 ms mark (the telegraph), 18 damage. It cannot be hurt during a chant.
- **Phase 1, the face veiled.** Core invulnerable; only the 40-point face plating takes damage. It casts *Ring of fire*: a decal fills at its feet for 700 ms, then a ring expands at 80 px/s, 10 px thick, up to 120 px (about 125 ms to cross a place), 14 damage, every 2.6 s. Ends when the plating breaks (and it staggers 700 ms) or after 14 s, whichever first, so the phase cannot be waited out.
- **Phase 2, grounded.** Core takes damage; it walks at 40. *Stomp* (800 ms wind-up, 100 active, 700 recovery, 36 px around it, 20 damage) and *Flame columns*: three columns, one at your place when cast, then at two later positions, 900 ms apart, each marked 600 ms before it erupts (the first follows you 400 ms and locks 200 ms before), 14 damage. Ends at 50% core.
- **Phase 3, winged.** It hovers around the room and cannot be targeted. *Dive*: a pink line 140 px long on the ground, 800 ms wind-up (it follows 400 ms), a dive of 200 ms at 320 px/s, a landing blast of 28 px (20 damage), then it stands grounded and vulnerable for 2,000 ms; dives are 3.5 s apart.
- **Perfect dodge on the chant's pulse** staggers it 1,500 ms at the start of the next phase (the "opening").

![Concept picture (script-drawn, not a shippable sheet): the Seraph (51 px) in its three phases beside the Kindled, and the chant ring (72 px), Ring of fire (to 120 px) and Dive line (140 px).](media/choirs-seraph.png)

*Concept picture (script-drawn, not a shippable sheet): the Seraph (51 px) in its three phases beside the Kindled, and the chant ring (72 px), Ring of fire (to 120 px) and Dive line (140 px).*

**Cherub.** The door-guard: it stands before an exit seal and the way opens when it falls. It has an orbiting sword, always turning (a blade 8 px wide on a 40–76 px reach, one turn in 5,000 ms, so it crosses any given place once every 5 s, 18 damage), and **four faces**, one toward you at a time, taken in order (human, lion, ox, eagle), each with its own pattern, each lasting one pattern and 1,400 ms of rest in between. Hits that reach it land on the **plate of the face showing** (24 poise each); the core takes nothing until all four are broken. A broken plate staggers it 700 ms and **that face's pattern is gone for the fight**, and the sword turns 15% faster for each face lost; with all four gone the sword is 60% faster and it is the only danger left, with the core exposed.
- **Human:** the sword's direction reverses every 2 beats for 4 beats (the dodge the player expects fails once).
- **Lion:** 900 ms wind-up (it paws, pink line 140 px, locks after 400 ms), a lunge at 220 px/s, 26 damage, then 1,000 ms recovery. Hitting a wall staggers it 1,500 ms.
- **Ox:** 900 ms wind-up, then a shockwave ring expanding at 90 px/s to 130 px, 12 px thick, 18 damage; 900 ms recovery.
- **Eagle:** the sword is thrown out along a pink line, 800 ms wind-up (it follows 400 ms), 700 ms out to 112 px, 700 ms back, 20 damage each pass; the orbit pauses while it is away.
- Perfect dodge works against the blade, the lunge, the ring and the thrown sword; the face's **opening** is 1,200 ms of stagger after the third perfect dodge of that face's pattern in one pass (the rider here is *per face*).

![Concept picture (script-drawn, not a shippable sheet): the Cherub's (57 px) four faces beside the Kindled, and the sword's sweep, the Lion's line, the Eagle's thrown sword and the Ox ring; no door or seal (#220).](media/choirs-cherub.png)

*Concept picture (script-drawn, not a shippable sheet): the Cherub's (57 px) four faces beside the Kindled, and the sword's sweep, the Lion's line, the Eagle's thrown sword and the Ox ring; no door or seal (#220).*

**What is different about the family.** No chase and no thieves: the room is a puzzle with a rhythm, and a mistake costs one hit rather than a swarm. Plating is the Choir's poise, it never regrows, and the heavy class means a Haul brings you to them. The Keelmaul and the Hook-thrust break plate; lights are for the core once it shows.

**Proposed numbers** (new top-level block `choirs`):

```json
"choirs": {
  "beatMs": 600, "perfectDodgeOpeningMs": 1200, "cooldownJitterMs": 0,
  "malakh": { "radiusPx": 6, "shell": [12], "core": 20, "speed": 70, "acceleration": 700, "friction": 1200, "mass": 0.8,
    "weightClass": "light", "attackRangePx": 30, "attack": { "startupMs": 600, "activeMs": 100, "recoveryMs": 600 },
    "trackMs": 300, "cooldownMs": 1200, "damage": 10, "hitstopMs": 50, "shake": 2, "staggerMs": 400, "flinchMs": 200,
    "armoredKnockbackFactor": 0.5, "sparkglassDrop": 0, "spawnMs": 500, "deliverPermille": 600, "readRangePx": 48 },
  "ophan": { "radiusPx": 12, "shell": [24], "core": 40, "speed": 28, "acceleration": 200, "friction": 600, "mass": 4,
    "weightClass": "heavy", "formation": 4, "formationSpacingPx": 80, "slideBeats": 4,
    "eyes": { "count": 4, "poise": 10, "closedMs": 9000, "openLeadMs": 700, "openEveryBeats": 4 },
    "beam": { "startupMs": 700, "activeMs": 150, "recoveryMs": 450, "widthPx": 10, "lengthPx": 160, "damage": 16 },
    "trackMs": 0, "blindMs": 2500, "hitstopMs": 70, "shake": 3, "staggerMs": 700, "flinchMs": 150,
    "armoredKnockbackFactor": 0.3, "sparkglassDrop": 0, "spawnMs": 900 },
  "seraph": { "radiusPx": 14, "shell": [40], "core": 120, "speed": 40, "wingedSpeed": 90, "acceleration": 300, "friction": 700, "mass": 5,
    "weightClass": "heavy", "trackMs": 0, "hitstopMs": 90, "shake": 5, "staggerMs": 700, "flinchMs": 150, "armoredKnockbackFactor": 0.3,
    "chant": { "beats": 3, "pulseRadiusPx": 72, "pulseTelegraphMs": 600, "pulseDamage": 18 },
    "phase1": { "maxMs": 14000, "ring": { "startupMs": 700, "speed": 80, "maxRadiusPx": 120, "thicknessPx": 10, "damage": 14, "cooldownMs": 2600 } },
    "phase2": { "endsAtCoreFraction": 0.5,
      "stomp": { "startupMs": 800, "activeMs": 100, "recoveryMs": 700, "radiusPx": 36, "damage": 20 },
      "columns": { "count": 3, "gapMs": 900, "telegraphMs": 600, "trackMs": 400, "radiusPx": 20, "damage": 14 } },
    "phase3": { "dive": { "startupMs": 800, "trackMs": 400, "lengthPx": 140, "speed": 320, "landingRadiusPx": 28, "damage": 20, "groundedMs": 2000, "cooldownMs": 3500 } },
    "sparkglassDrop": 0, "spawnMs": 1000 },
  "cherub": { "radiusPx": 16, "shell": [24, 24, 24, 24], "core": 160, "speed": 30, "acceleration": 250, "friction": 700, "mass": 6,
    "weightClass": "heavy", "trackMs": 0, "restMs": 1400, "hitstopMs": 100, "shake": 6, "staggerMs": 700, "flinchMs": 150, "armoredKnockbackFactor": 0.3,
    "sword": { "reachFromPx": 40, "reachToPx": 76, "widthPx": 8, "turnMs": 5000, "damage": 18, "speedUpPerFacePermille": 150 },
    "human": { "reverseEveryBeats": 2, "beats": 4 },
    "lion": { "startupMs": 900, "trackMs": 400, "lengthPx": 140, "speed": 220, "damage": 26, "recoveryMs": 1000, "wallStaggerMs": 1500 },
    "ox": { "startupMs": 900, "ringSpeed": 90, "ringMaxRadiusPx": 130, "ringThicknessPx": 12, "damage": 18, "recoveryMs": 900 },
    "eagle": { "startupMs": 800, "trackMs": 400, "outMs": 700, "backMs": 700, "rangePx": 112, "widthPx": 10, "damage": 20 },
    "sparkglassDrop": 0, "spawnMs": 1200 }
}
```

Choirs drop construct parts, not Sparkglass: a `drops` entry in the loot data (LORE names the parts), not in `tuning.json`; the `sparkglassDrop: 0` above is deliberate.

#### The Dream-Spawn

The giants' dreams, pooled in the caves under Sleeper Shards and given shape (Lore §6.4). They are wrong-scaled and warm, and the floor they stand on is not trustworthy. The family's mechanic is **the dream clock**: a room's clock starts when its first enemy wakes. At 45 s the mural brightens and a low sound plays (the "stir"); at 60 s, if any Dream-Spawn is still alive, the room **re-dreams**: every living Dream-Spawn in it is replaced at full poise and core with **one mutation each**, drawn by the seed, and the walls shift to another template of the same room (it moves nothing the player holds). At most twice a room. Fast play never sees it; lingering does. Reading a mural (the rite) shows which mutation a floor's rooms will carry and costs a few seconds of the clock, never more than it gives back. A perfect dodge **stops the clock for 5 s** (the rider). The dream also changes with finished Works: each Work adds one mutation to the pool (and the pool, not the timing, is what changes).

| Mutation | What it does |
| --- | --- |
| **Swollen** | Core × 1.5, speed × 0.8 |
| **Hasty** | Speed × 1.3, wind-ups × 0.85 (never under the 400 ms floor, and `trackMs` is cut so the lock still comes 170 ms before the hit: a Hasty Hungerling bites after 400 ms and tracks 230) |
| **Doubled** | On death it splits into two at half core |
| **Wrong-scaled** | Radius × 1.4, damage × 1.3, weight one class heavier |

| Enemy | Role | Weight | Poise / core | Speed |
| --- | --- | --- | --- | --- |
| **Hungerling** | Swarmer that eats dropped glass and grows | light, medium when fed 3 times | 10 / 18 | 66 |
| **Felled Gardener** | Zone control: pruning hook and thorn beds | medium | 18 / 40 | 50 |
| **Tablet-Wraith** | Caster that washes away as it fights | light | 8 / 30 | 54 |
| **Mahaway** | Winged mini-boss | medium | 36 + 24 tablet / 110 | 70, dive 300 |
| **Dream-lord** | Dungeon boss, one per Sleeper | heavy | 40 + 30 / 220 | 36 |

**Hungerling.** Chases the nearest **dropped** Sparkglass on the floor, then you. Within 14 px of dropped glass it eats it (a meal): ×1.25 damage and radius, **compounding**, three meals at most (1.25 × 1.25 × 1.25 = 1.953, about +95% at three, not +75%); from its first meal it counts as medium. What it ate drops again when it dies. *Bite*: 420 ms wind-up (the lowest in the family, its jaw drawn, pink), 120 ms active, 520 ms recovery; 10 damage (unfed 10, under the light ceiling of 12; one meal 12, two 15, three 19, rounded down, all under the medium ceiling of 20; the class check is light while unfed and medium from the first meal, so a data test checks meals one, two and three against 20). Perfect dodge: voided. Different from a Peeling: it is drawn to the floor, so picking up what drops (and dropping nothing) is part of the fight. The Bite has no ground shape (decided).

![Concept picture (script-drawn, not a shippable sheet): the Hungerling beside the Kindled, waiting and with its jaw drawn pink for the Bite, and the 14 px eat ring round dropped glass (not pink); Bite has no ground shape (approved by David, #423); a meal is +25% and the three compound to about +95%, not +75%.](media/dream-spawn-hungerling.png)

*Concept picture (script-drawn, not a shippable sheet): the Hungerling beside the Kindled, waiting and with its jaw drawn pink for the Bite, and the 14 px eat ring round dropped glass (not pink); Bite has no ground shape (approved by David, #423); a meal is +25% and the three compound to about +95%, not +75%.*


**Felled Gardener.** A tall wrong-scaled figure with a pruning hook, from the dream of the garden destroyed. *Prune*: a wide cleave, 180° and 36 px, 650 ms wind-up, 120 ms active, 650 ms recovery; 18 damage; locks 300 ms before it lands. *Sow*: every 5 s it plants a **bed** (a 20 px ring) at its feet or near you, up to three; after a 3 s grow (the ring dithers in) it **blooms** into thorns for 200 ms, 10 damage; any hit on a bed before then (one strike) wilts it. The beds make the Gardener a place-the-fight enemy: move it, cut beds, step past.

![Concept picture (script-drawn, not a shippable sheet): the Felled Gardener beside the Kindled, large, and the Prune half disc (180 degrees, 36 px, pink) with a bed growing, in its last second and in bloom (20 px).](media/dream-spawn-felled-gardener.png)

*Concept picture (script-drawn, not a shippable sheet): the Felled Gardener beside the Kindled, large, and the Prune half disc (180 degrees, 36 px, pink) with a bed growing, in its last second and in bloom (20 px).*


**Tablet-Wraith.** A pale thing holding a dripping tablet, ignoring other bodies. Keeps 110 px away and backs off at 70. *Cast*: three tablets in a 24° fan, 110 px/s, 150 px, 8 each, 600 ms wind-up (locks 300 ms before it fires), 700 ms recovery, every 2.2 s. **Every cast costs it 20% of its core**: the names wash off and it dissolves after the fifth, dropping nothing, and what it drops when killed is scaled by the core left. So you may dodge and wait, or rush in for the full drop. Perfect dodge on a fan: one reward. It is 30 px tall (decided), and the Cast has no ground shape (decided).

![Concept picture (script-drawn, not a shippable sheet): the Tablet-Wraith beside the Kindled, its five steps of washing away, and the Cast's fan of three tablets (24 degrees, 150 px) with the 110 px and 70 px distances; its height, 30 px, is decided (David, #423, 2026-12-14).](media/dream-spawn-tablet-wraith.png)

*Concept picture (script-drawn, not a shippable sheet): the Tablet-Wraith beside the Kindled, its five steps of washing away, and the Cast's fan of three tablets (24 degrees, 150 px) with the 110 px and 70 px distances; its height, 30 px, is decided (David, #423, 2026-12-14).*


**Mahaway.** The winged giant who carried the dreams between Sleepers; the mini-boss of a Sleeper's upper floors. *Dive*: a 120 px line, 800 ms wind-up (follows 400 ms), a 250 ms dive at 300 px/s, 900 ms recovery, 20 damage. *Tablet rain*: five tablets land in a loose line over 1,200 ms, each a 14 px circle marked 900 ms ahead, no two overlapping, 12 damage each. His second layer, a tablet (24 poise), is **refilled** at one of three tablet stacks in the room: he lands there for 1,500 ms to do it, vulnerable and interruptible by a stagger. Medium weight; flies (walls never stop him; the Sling and the Haul reach him, nothing else does). He is 52 px tall (David's range is 50 to 55). The Dive line stays as wide as his body and the three stacks stay spread through the room (decided).

![Concept picture (script-drawn, not a shippable sheet): the Mahaway beside the Kindled, with and without his tablet layer, and the Dive line (120 px), the five Tablet rain circles (14 px) and the three tablet stacks; the height (52 px, inside David's 50-55) and the night-blue feathered wings are David's (#423); the Dive line is as wide as his body and the stacks are spread through the room, as approved.](media/dream-spawn-mahaway.png)

*Concept picture (script-drawn, not a shippable sheet): the Mahaway beside the Kindled, with and without his tablet layer, and the Dive line (120 px), the five Tablet rain circles (14 px) and the three tablet stacks; the height (52 px, inside David's 50-55) and the night-blue feathered wings are David's (#423); the Dive line is as wide as his body and the stacks are spread through the room, as approved.*


**Dream-lord.** The Sleeper's own dream, at the bottom of its dungeon (one for Ohya, one for Hahya, and the lesser giant's; their names and looks are LORE's). One template here: *Reach* (a giant hand: a 36 px circle marked 1,000 ms, three in a row 700 ms apart, 20 damage; the three circles stay in a row for now (decided)), *Yawn* (a 90° cone, 100 px, 1,200 ms wind-up, follows 500 ms, 22 damage, pushes you), and three Hungerlings called now and again. At 66% and 33% core the arena **re-dreams** (shifts to another template, with a chant-like beat), and the room's mutation pool applies to what it summons. **Where it stands:** this template is the whole boss until the **Pillar dungeon pass** (the dream-cave floors of §Encounters & dungeons) is written; that pass gives each Sleeper's Dream-lord its own pair of attacks in place of Reach and Yawn (with the lore-writer's names and looks), and nothing else changes: the summons, the 66% and 33% re-dreams, the speed, the shell and the shared rules stay as here. Every pattern keeps the rules above (a boss-tier hit up to 26, at least 640 ms between hits (the floor of rule 3; this template spaces its Reach hits 700 apart), a lock 170 ms ahead). Nothing in it depends on a status, so it does not wait on the Frayed ruling. The first Dream-lord to be built is the one the dungeon pass reaches first. It is 87 px tall (decided).

**Heights and colliders (decided, David #423).** Sprite heights: Tablet-Wraith 30 px; Mahaway 52 (50 to 55); Dream-lord 87; Choirs Malakh 39, Ophan 44, Seraph 51, Cherub 57 (replacing the earlier 34/39/46/52 and the Mahaway's 44). David wants hitboxes to "grow a bit" with the bigger sprites. Rule: a collider radius grows by one quarter of the sprite's added height, rounded to whole px, so it stays clearly below the sprite's growth: Malakh, Ophan, Seraph and Cherub each +5 px of height, so +1 px radius; Mahaway +8 px (44 to 52), so +2 px; the Tablet-Wraith, the Dream-lord and the Hungerling (a meal's ×1.25 radius is separate) change nothing. Attack shapes (lines, rings, cones, circles) keep the numbers written here; only the body collider changes. The numbers go to lead-dev when these families are built.

![Concept picture (script-drawn, not a shippable sheet): the Dream-lord template, shown as the Unnamed Child (Lore 6.6.4), beside the Kindled, at rest and yawning, and the Yawn cone (90 degrees, 100 px), the three Reach circles (36 px) and its three Hungerlings; the 87 px height is David's (#423), and the Reach circles stay in a row (approved).](media/dream-spawn-dream-lord.png)

*Concept picture (script-drawn, not a shippable sheet): the Dream-lord template, shown as the Unnamed Child (Lore 6.6.4), beside the Kindled, at rest and yawning, and the Yawn cone (90 degrees, 100 px), the three Reach circles (36 px) and its three Hungerlings; the 87 px height is David's (#423), and the Reach circles stay in a row (approved).*


**What is different about the family.** The fight does not hold still: waiting is paid for by mutations, and the floor and the foe change. Where the Choirs reward patience and the Unwritten punish it with theft, the Dream-Spawn punish it with the clock. Their drops are dream materials (loot data).

**Proposed numbers** (new top-level block `dreamSpawn`):

```json
"dreamSpawn": {
  "stirMs": 45000, "redreamMs": 60000, "redreamMax": 2, "perfectDodgeClockStopMs": 5000,
  "mutations": {
    "swollen": { "coreFactor": 1.5, "speedFactor": 0.8 },
    "hasty": { "speedFactor": 1.3, "startupFactor": 0.85, "keepLockLead": true },
    "doubled": { "splitCoreFraction": 0.5 },
    "wrongScaled": { "radiusFactor": 1.4, "damageFactor": 1.3, "weightStep": 1 }
  },
  "hungerling": { "radiusPx": 6, "shell": [10], "core": 18, "speed": 66, "acceleration": 600, "friction": 1100, "mass": 0.7,
    "weightClass": "light", "attackRangePx": 28, "attack": { "startupMs": 420, "activeMs": 120, "recoveryMs": 520 },
    "trackMs": 240, "cooldownMs": 900, "cooldownJitterMs": 500, "damage": 10, "hitstopMs": 50, "shake": 2,
    "staggerMs": 380, "flinchMs": 200, "armoredKnockbackFactor": 0.4, "sparkglassDrop": 1, "spawnMs": 500, "lungeSpeed": 230,
    "eatRangePx": 14, "mealGrowthPermille": 250, "mealsMax": 3 },
  "gardener": { "radiusPx": 9, "shell": [18], "core": 40, "speed": 50, "acceleration": 450, "friction": 900, "mass": 1.6,
    "weightClass": "medium", "attackRangePx": 36, "attack": { "startupMs": 650, "activeMs": 120, "recoveryMs": 650 },
    "pruneArcDeg": 180, "trackMs": 350, "cooldownMs": 1600, "cooldownJitterMs": 700, "damage": 18, "hitstopMs": 80, "shake": 3,
    "sow": { "everyMs": 5000, "bedRadiusPx": 20, "growMs": 3000, "bloomMs": 200, "damage": 10, "bedsMax": 3 },
    "staggerMs": 600, "flinchMs": 180, "armoredKnockbackFactor": 0.5, "sparkglassDrop": 2, "spawnMs": 700 },
  "wraith": { "radiusPx": 7, "shell": [8], "core": 30, "speed": 54, "acceleration": 500, "friction": 1000, "mass": 0.5,
    "weightClass": "light", "passThroughBodies": true, "keepDistancePx": 110, "retreatWithinPx": 70,
    "cast": { "startupMs": 600, "activeMs": 80, "recoveryMs": 700, "trackMs": 300, "count": 3, "spreadDeg": 24, "projectileSpeed": 110, "rangePx": 150, "damage": 8 },
    "cooldownMs": 2200, "cooldownJitterMs": 800, "washPerCastPermille": 200, "hitstopMs": 40, "shake": 1,
    "staggerMs": 380, "flinchMs": 200, "armoredKnockbackFactor": 0.5, "sparkglassDrop": 2, "spawnMs": 600 },
  "mahaway": { "radiusPx": 11, "shell": [36, 24], "core": 110, "speed": 70, "acceleration": 500, "friction": 900, "mass": 1.5,
    "weightClass": "medium", "flies": true,
    "dive": { "startupMs": 800, "activeMs": 250, "recoveryMs": 900, "trackMs": 400, "lengthPx": 120, "speed": 300, "damage": 20 },
    "rain": { "startupMs": 900, "durationMs": 1200, "count": 5, "radiusPx": 14, "damage": 12 },
    "tabletRefillMs": 1500, "tabletStacks": 3, "cooldownMs": 1800, "cooldownJitterMs": 700, "hitstopMs": 80, "shake": 4,
    "staggerMs": 800, "flinchMs": 150, "armoredKnockbackFactor": 0.3, "sparkglassDrop": 3, "spawnMs": 900 },
  "dreamLord": { "radiusPx": 18, "shell": [40, 30], "core": 220, "speed": 36, "acceleration": 250, "friction": 700, "mass": 8,
    "weightClass": "heavy", "reach": { "startupMs": 1000, "radiusPx": 36, "count": 3, "gapMs": 700, "damage": 20 },
    "yawn": { "startupMs": 1200, "trackMs": 500, "rangePx": 100, "coneDeg": 90, "damage": 22, "pushPx": 40 },
    "summonCount": 3, "redreamAtCoreFractions": [0.66, 0.33], "hitstopMs": 100, "shake": 6,
    "staggerMs": 800, "flinchMs": 150, "armoredKnockbackFactor": 0.2, "sparkglassDrop": 0, "spawnMs": 1200 }
}
```

**Shared proposal** (new top-level block `enemyRules`, so one test checks every enemy): `telegraphFloorMs` 400, `lockLeadMs` 170, `dodgeCadenceMs` 640, `damageCeiling` `{ "light": 12, "medium": 20, "heavy": 24, "bossTier": 26 }` (the Cherub is the only boss-tier enemy that reaches above 24, with the lion).

#### Questions for David (enemy specs)

1. A third status: may the Veil-Cutter's **Frayed** (+25% damage taken for 6 s, cured by a Live Coal or a draught) exist beside the Seal and the Ballast? The Veil-Cutter waits on this.
2. When a Scratcher gets away, are the (up to 2) wild glass it took **gone for good**, or **recoverable** (they sink into the nearest haze-bank like a death's)? Proposed: gone, it is the cost of not hooking it.
3. May a Kindled kill a Scratcher that has surrendered (kneeling, not hostile), and does it cost anything (a trace, a title)?
4. Does a finished Work make the dream **gentler or stranger**? Proposed: stranger (one more mutation per Work); the lore says only that it changes.
5. Do you want the Cherub as the door-guard of every Choir ruin, or only in deep dungeons and Wheel-Pillar halls? (It sets how many boss-tier fights there are before the alpha.)
6. The Choir beat is a slow 600 ms pulse and the audio must keep it: are you happy for the music to be tied to a combat clock?
7. May the **Figurehead hold** take your dodge away while you are gripped? Proposed: yes, for at most 2.5 s, since you can still fight; the alternative is a dodge that breaks the rope.

### Party play

- 1–4 players. Party up with anyone near you on the map or in a Pillared City, or from the friends list.
- Enemy count and HP scale with party size.
- Solo runs are simulated on the client and verified by the server afterwards. Party runs are simulated on the server.

### Generation and traces

Rooms are hand-made templates stitched together by a seeded generator. The seed plus the player's inputs fully determine a run, which is what makes server verification possible. Entrances show trace messages from other players, plus rare pre-written traces in a different hand that predate the server.

## Holding & village

Your holding is a small island of building plots around the Writ post. You name plots, place buildings, set one active action, and it keeps working while you're gone, up to an offline cap of 48 hours (deliberately generous). One Writ to a Kindled: a second island can be gathered from, never claimed.

**Actions.** You work at one thing at a time: walk to a station (tree, stone, pier, field, forge) and it becomes your active action; your hands keep at it while you look around, talk or read, and it keeps running after you log out until the cap. Switching stations stops the old action and starts the new one. Starting values: a dead branch gives 1 log in 4 s, a living branch 2 logs in 8 s and better wood; surface stone 1 in 6 s. Each producing station also fills its basket on its own slow cycle (below), so the holding feels alive; that cycle is the passive trickle, one mechanism, not two. Progress is never ticked in the background: the server stores start time and action and computes on load or on the next action (Engineering).

**Wood and stone** (Lore §4.6). Wood is what a Shard grows: on a named Shard a cut branch buds again in 10 minutes, so woodcutting is renewable and has a rhythm. Stone is what a Shard is: it never grows back, and mining goes deeper instead. Every 1,000 stones taken from your quarry (about 1.7 hours of hands; 50 was a placeholder from before the rates were worked out) it drops one layer: surface stone, dense stone (+50% time, +1 stone), streaked stone and bone-ore (10% bone-ore per stone), marrow (later). A quarry is a hole that remembers it is a quarry; nothing is destroyed. Wild Shards are the opposite: shared by everyone on them, nothing regrows, and each rock holds about 30 logs and 40 stones before the last tree greys and the rock comes apart into haze. The server keeps the count of wild Shards per ring topped up by surfacing new ones; the first player to set foot on a new rock gets the credit on the Board (Finds) and a chart discovery.

**Harvest and the basket.** Every producing station has a basket, including the island's own trees and stone outcrop. Everything a station makes lands in its basket: its own slow cycle while the Writ is lit (a level-1 field: 1 pale grain every 15 min; a lumber camp: 1 log every 10 min; a pier: 1 catch every 20 min; each of the island's own trees: 1 twisted log every 2 h, so the six together make half a level-1 lumber camp; the stone outcrop has no cycle, because stone never comes by itself, only by working it), plus the active action's output when the player works that station. A basket holds what accumulates within the 48-hour offline cap and then waits; there is no separate basket number (a level-1 field's cycle fills to 192 in 48 h). Walking up to the station and using it moves the whole basket into the **holding store**; the first harvest of each station kind is a short scene. Nothing spoils. A new field is sown once before it cycles or can be worked: Use on it, Sow, and it takes 1 grey seed; from then on it reseeds itself for as long as it keeps its Ground, through fading too. Kesh tosses 4 grey seeds, one for each plot line 1 tethers, once the first plot has a word ("Now it knows it's for growing. Put those in."); a Kindled who named a plot before talking to him gets them on the next Talk; later fields' seeds are 1 gin each from Puzur-Amurri, without limit, from M4 (Economy v1).

**Plots with one tile.** A plot can be set with a Ground tile alone; its Virtue slot reads "You don't know any Virtue words yet" and can be filled later for the usual 1 gin. A Ground tile decides the building; without a Ground the plot cannot be built on. The first Virtue, ישן, counts its days from the moment it is set, not from the plot's naming. Any change to either tile restarts the count, since the plot no longer has the name it kept; confirming the same sentence is not a rename and costs nothing. The count runs on through the grace period and pauses while the plot is faded. Its bonus raises only the plot's own basket cycle, never the active action: the words work on the plot, the hands are the player's.

**Grounds and plot kinds** (ruling, session 2026-12-14-0207, #364). A **Ground** is a word tile; a **plot kind** is what a Ground builds. Every Ground that builds a station is a plot kind, and every plot kind is a plot that can be named, worked and faded the same way: the Kitchen is one (Ground מטבח, Lore §4.5; its station Cooking, a later station), so "I was a kitchen." can show, bare or with a Virtue ("I was a smouldering kitchen."). A Ground with no station yet is not offered in the plot sentence, so it never has a plot to fade; a Ground enters the game together with its plot kind, never before. The same holds for a plot kind's fading: nothing about it depends on the kind (the whole line fades, the count pauses, pieces fade with it).
- **Where the list lives.** The words (tile, meaning, element, which Grounds exist at all) are LORE's lexicon, Lore §4.5. The **canonical list of Grounds that can fade** is the data's `plotKinds` in `packages/shared/data/stations.json`: one entry per plot kind, with its id and its name, and nothing else decides it. The book does not repeat that list (it would go stale); it says only that it is the data's, and which kinds the Starting pieces line below and Lore §4.5 plan.
- **The name in the guestbook.** The `{ground}` slot of a faded plot's opening is the plot kind's **name** in lower case ("field", "lumber camp", "kitchen"), the same name the away card's label uses, not the Ground word's meaning ("tilled ground", "forest", "rock"). A kind's name is a short singular noun that reads after "I was a" or "I was an" and after an epithet. Adding a plot kind adds its name to every combination the content check builds, so a new kind that makes a body above the 360-character cap fails `pnpm content:check` and is shortened by renaming the kind (LORE's text is never cut).
- **Order of arrival** (plan only; the names are ruled below): field, lumber camp, quarry, pier (the producing plots of M2 to M3), forge, then kitchen, lab, loom and the rest as their stations are built. Each arrives with its stations.json entry and its tile in `words.json` in the same change.
- **The kind names** (ruling, session 2026-12-17-0207, #467). LORE's table in Lore §4.5 ("Which plot kind each Ground builds") is confirmed as proposed, nothing changed: field, lumber camp, quarry, pier, herb garden, lab, forge, smelter, kitchen, loom, writing desk, workshop, orchard, stream. Each is a short singular noun that reads after "I was a" and after an epithet, the guestbook, away card and tooltips all say the same name, and each is the `name` of its `plotKinds` entry when it arrives. Only field has its `plotKinds` entry today (`stations.json`); every other kind (lumber camp, quarry, pier, herb garden, lab, forge, smelter, kitchen, loom, writing desk, workshop, orchard, stream) is offered in the plot sentence only once it has one. The two long names (herb garden, writing desk) are the ones to watch against the 360-character cap. **One tile, one kind:** kivshan builds the forge and there is no second kind for the kiln; the stream is a kind that produces nothing itself (it waters the plots beside it), so its station and pieces are worked out when it arrives.

**Building upgrades** (David, 2026-10-15; Valheim's workbench is the model). A station is upgraded by building **pieces** around it, as physical objects in the world, not by pressing a button. A named plot is a 6 × 6-tile area with its station at the center; upgrade pieces stand inside that area. A station's level is 1 plus the number of different pieces standing in its plot (each kind counts once). Every station kind has its own open-ended list of pieces, so new levels can be added without end; each piece is one data entry: station kind, materials, footprint, skill level needed, Writ line needed, and its effect. The effects each piece brings are worked out later; until then every piece gives a placeholder +25% to its station's cycle speed (additive), so levels are felt from day one. Like the Virtues, pieces speed only the station's own cycle, never the hands: a level-2 field reads "By itself: 1 pale grain every 12 min" and "By hand" stays at 20 s.

- **Building one.** Use a station → *Build here* opens build mode: the pieces this station can take, their costs and what they need; a piece already standing in this plot shows "Standing" instead of its cost, and picking it highlights it in the world. Pick one; a ghost of it follows the cursor (or the left stick), snapping to the tile grid, green inside the plot's ring and red outside it. It turns in 90° steps (R on the keyboard; on the pad R1 turns it clockwise and L1 back, on every preset, because build mode has its own buttons like a menu: Cross places, Circle leaves, nothing attacks or dodges; on touch a turn button beside the ghost, and a second tap on the same tile places it, the first showing "Tap again to build"), and its footprint turns with it. It is red, too, over the signpost, over another piece, or where it would wall the signpost off: there must always be a walkable way from the plot's edge to the signpost. Confirm: the materials leave the store and a short building moment plays (a hammer, dust, the piece standing up). A click or tap on the HUD or on the list is never a confirm on the tile under it (Controls, "A press on the HUD").
- **Moving and taking down.** Pieces can be moved any time for free, and taken down to get every material back into the store: nothing is ever destroyed here. If the store can't hold the whole refund (a stack at 9,999), the take-down is refused whole with the store-full line ("Store: twisted logs full.") and the piece stays standing.
- **Limits.** Two pieces per station per Writ line, and one of each kind per plot (a second clay channel would add nothing to the level). A piece that needs a higher Writ line or skill level shows in the list with what it needs.
- **Fading.** Pieces fade with their plot and return with it.
- **Visitors** see every piece: a well-built field is how a holding shows its work.

Starting pieces, names open to LORE: **field**: clay channel (1 × 4 tiles; 300 logs, 150 stone), seed jars (2 × 1; 200 logs, 40 pale grain), threshing floor (3 × 3; 400 black stone, 150 logs; Writ line 2), none of them needing a skill level in M2; **lumber camp**: chopping block, drying rack, saw-horse; **quarry**: hoist, sorting sieve, stone sledge; **forge** (later): anvil, quench trough, bellows, kiln (the kiln is a Piece on the forge, ruled 2026-12-17, #467: it is what the Ground kivshan remembers, one more piece standing in the 6 × 6 plot like any other, a different kind each counting once; footprint and costs when the forge is built, the placeholder +25% until then, no new mechanic). The island's own trees and stone outcrop take no pieces.

**The starting holding's layout** (requirements for the data, before M2 Task 5 names plots). A small island about 28 × 20 tiles whose edge blurs into haze. The Writ post stands on the swell at the center, its crack running north toward Malkhut's glow. The holding store and the weapon rack stand within three tiles of the post, so every trip home ends in one place. The four 6 × 6 plots sit in a loose ring around the post, with paths between them, never touching each other or the post. The trees (about six, mixed dead and living branches) stand on the west side and the stone outcrop on the east, each within ten tiles of the post. The landing, where the boat ties up, is on the south shore. Kesh's needle of rock is visible a stone's throw off the south-east shore: not walkable, and he is spoken to from the shore's edge (Talk works across the water). Leave free ground on the north side for later Writ lines' plots.

**Sleep.** Lying down by the Writ post is the in-world log-out; the hint says so plainly. It is the SLEEP button at the foot of the Writ panel, with no spot or prompt of its own: the Kindled sits down against the post (the sit row, then the lying-down row where the sheet has it, else the Kindled turns to the post and stands still; about 1.6 s in all, `sleepSitMs` and `sleepLieMs`), the screen cuts to the sleep screen, and the game logs out to the start screen. **Nothing interrupts the sit** (ruled 2026-12-21, #521): once SLEEP is pressed, Esc, Circle, the pad's Options and the gear do nothing until the cut, and so does Use, the inventory (I, the pack button) and the HUD's activity chip (ruled 2026-12-21, #523): a click or tap on the chip, which is stop everywhere else, does nothing during the sit or a seal scene, and so does every other HUD control of the holding that acts (the rule is "the HUD acts on nothing while the sit or the seal plays"; the chip's bar and text still draw and keep counting). Reason: sleeping never stops the active action (below), so a stray click on the chip during the sit must not stop it, or the sleep would earn nothing offline; a player who wants the action stopped before sleeping stops it before pressing SLEEP. **SLEEP is also not taken while a feed is with the server** (ruled 2026-12-21, #526; a fraction of a second on a normal connection): the press is dropped, with no line, as the Name screen's SLEEP (click or Triangle) is while a Name is with the server or flaring, and it works again once the answer lands. Reason: that answer may open Kesh's once-only `afterFirstFeeding` talk, and a sit must not carry it to the cut, where it would never be heard; a line for a press the player can simply repeat a moment later would be more text than the wait is long. **The feed's wait is at most 5 s** (ruled 2026-12-22, #529; `feedSleepWaitMs` in `holding.json`): then SLEEP is taken with the feed still unanswered. Reason: SLEEP is the log-out and must not die with a stalled connection, and 5 s is far longer than a working feed takes. **Kesh's first-feeding talk may then be lost, and that is accepted** (ruled 2026-12-22, #529): it is told only when the player is there for the first feeding's answer, so an answer that lands during the sit, or is never seen, leaves it untold, then and later, and the server keeps no "told" mark. It takes a broken or stalled connection or a player already leaving, and nothing the player needs goes with it: the hint after naming the island has already said that the Writ keeps the name two days and then forgets a line at a time. A dropped press is never queued, whether it came before the sit or during it: the sleep is not cancelled, not skipped and not turned into a leave. The sit is short, the player has already said they want to log out, and a leave that silently drops the sleep would put them on the start screen still signed in, which is neither of the two things they could have meant. Sleeping never stops the active action: it runs on offline up to the cap, exactly as when the tab is simply closed, which is never punished either. On the next log-in the **While you were away** card sums up the holding (see UI toasts in Spaces and interaction).

**A server that does not answer** (ruled 2026-12-22, #534). The client gives a request up after 25 s (`requestTimeoutMs`), says it can't reach the server, and reads the holding again, since the server may have done the thing all the same. The 25 s stands: it is long so that a server that is only slow gets to answer for itself.
- **Naming.** The Name screen's SLEEP has no shorter wait than that. A Name's answer is the first quest's own scene (the flare, Kesh's lines, his tile), which a sit must not cover. If the read finds the island named, the open Name screen flares and goes on to Kesh, also when the Name was set from another page.
- **Feeding.** If the read shows the feed landed, the "can't reach the server" line goes at once: beside a fed Writ its "Try again" would have the player spend glass twice. Other requests keep their line, since pressing again spends nothing.
- **Late moments.** Whatever the screen is still waiting on plays when the read finds it done: the Name's flare, the first-feeding talk. The flourish for a press does not play late (the seal scene, the building moment, the floats, Kesh's throw), and Kesh's lines after the first plot do not open by themselves: his seeds stay due, and he gives them when talked to.

### Skills

| Skill | Produces | Building | Lore note |
| --- | --- | --- | --- |
| Woodcutting | Logs | Lumber camp | Harvesting the Form's body (Layer 1) |
| Mining | Stone, ore, rare bone-ore ("Marrow Vein") | Quarry | Deep veins hint the Shards are flesh |
| Farming | Crops | Fields | Sleeper Shards have warm soil |
| Deep-casting | Fish, Rind-Eels, Peelings, lost items | Pier | Catches items players lost months ago (Layer 4) |
| Cooking | Rations (4 pale grain each), food (combat buffs) | Kitchen |  |
| Smithing | Weapons, armor | Forge | Azazel's art: metals and weapons (1 Enoch 8; Layer 3) |
| Alchemy | Potions, bombs | Lab | Shemyaza's art: enchantments and root-cutting (Layer 3) |
| Tinkering | Ship parts, Writ parts, later the Thread-Lens | Workshop | Armaros's art, the undoing of enchantments (Layer 3); the Thread-Lens reveals Sparkglass routing (Layer 2) |
| Weaving | Cloth, sails, Veil panels | Loom | Kokabiel's art, the constellations: Veils and navigation (Layer 3) |
| Scribing | Writ lines, Veil names from route-letter rubbings | Writing desk | Penemue's art, writing (1 Enoch 69): even the Writ is forbidden (Layer 3) |

Skill levels come from doing: each action gives skill XP, and levels unlock better stations and recipes (the curves and the gates are in Economy v1). The weapon rack at the holding holds every weapon you own; the Forge repairs rusted ones and crafts from blueprints (Encounters & dungeons).

### The Writ and erosion

- **Charge.** The Writ holds a charge that drains in real time, online or offline (this settles the open question: it drains while you are away; the grace period below is what makes that fair). A new Writ is pressed with two days of charge of its own, the hint's "keeps its name two days", and drains from that moment: there is no unfed state. One wild sliver adds a third, about two days, so a full Writ holds six (144 h). Sealed gin fills the same as a sliver; a piece of humming glass counts as three slivers, a deep glass as nine. Glass is fed whole and never wasted: a piece goes in only if it fits under full, otherwise it is refused, never fed in part. The Writ is full when not even a sliver fits (over 96 h): then every kind but deep glass is refused with "Full.", the charge line says full, and the letters are clear gold. So slivers and gin top up, humming glass fills an empty Writ in one go (in practice it relights a dark one), and deep glass fits no Writ: it is for the Weighing (25 gin) and Sealed gear, and its tooltip says so. Feeding takes from the holding store first, then the pack, because the pack is what goes abroad. Fill feeds wild slivers only, one by one while they fit; gin is money, so it is fed only when the player picks it. In words, the charge reads "less than a day" under 24 hours (when the chip turns ember), otherwise the nearest whole day spelled out: "about a day" (24–35 h), "about two days" (36–59 h), up to "about six days"; a dark Writ reads מת. The exact hours are in the tooltip, and the low-charge toast fires when the charge drops under 24 hours. Its letters glow from ember (low) to clear gold (full).
- **Charged:** all plots work and the holding can grow to new plots.
- **Fading, step by step** (Lore §4.2). As the charge runs low the outer letters flicker; nothing is lost. At zero the aleph goes dark and the Writ reads מת ("dead"): production pauses, but the island still remembers itself for a grace period of 48 hours, the same as the offline cap. After that one Writ line fades each day, from the outside in, and the plots it names fade into haze with their buildings, stock and decorations frozen as they were. The Writ post's own plot never fades. The moment any Sparkglass touches the Writ, the aleph relights and faded lines return one after another within minutes. **Nothing is ever destroyed**; coming back after a break must never feel like a punishment.
- **Writ lines** (tiers) add more inscription. Line 1 (the Name) tethers 4 plots; every further line tethers 4 more and unlocks the next skills and building levels. A new line is scribed at the Writing desk and costs Sparkglass: line n (n ≥ 2) costs 20 × 2^(n−2) gin (20 for line 2, 40, 80, …) plus one Writ clay (10 gin, flat), needs a certified Writ and Scribing level 5 × (n − 1). The Telling's sink and clock; the totals are in Economy v1. In the UI, "tether" stays as a verb: "your Writ tethers 12 plots".
- **Plot sentences** (Lore §4.5). A plot is named with two word tiles, right to left: the Ground says what the plot is for (field, quarry, pier, forge…) and decides which building fits it; the Virtue asks something extra of it. A tile once learned works on any plot. Tiles come from Kesh (odd catches), Tabita (tablet scraps), waymarks, Washed Tablets and decoded Herald lines; the starting lexicon of 30 and their suggested effects are in Lore §4.5, and a ground tile costs 8 gin (Economy v1); the effects' numbers are worked out with the recipes. Starting values for the first two: אדמה makes a field; ישן gives +1% yield for every day the plot has kept its name, up to +20%. Renaming a plot costs 1 gin. The plot seal and its sigil are the plot's signpost and its map icon.
- **Certification.** Tabita writes the holding's Name round a rim-band; fitted to the Writ at home, it sets in the warmth and the Writ is certified. A certified Writ is a Name spelled true: its rim glows with the rest, it can take new Writ lines, it trades at Concord counters at full rate (uncertified: wild slivers weigh 5 = 3 gin instead of 4 = 3; humming glass and deep glass weigh at the Concord rate either way, ruled #501: only wild glass is weighed short), and its grace period is the full 48 hours (uncertified: 24, but only from the milestone that opens the Wet House; while no one can be certified, uncertified Writs get the full 48). Certification is once per Writ and survives fading. The Scriptorium's flaw is lore only and has no number.

### M2 numbers (answers for M2 Task 3)

Starting values for the holding build. Economy v1 (next section) is pass 3 for these numbers: where it differs, it wins; the rules stay.

| Question | Decision |
| --- | --- |
| **Skill XP** | Skills have no level cap (David, 2026-10-15). XP per action = the action's base time in seconds (a dead branch, 4 s: 4 XP; a living branch, 8 s: 8 XP; surface stone, 6 s: 6 XP; Farming as active action, 1 grain per 20 s: 20 XP). Faster tools later give more XP per hour, never more per action. XP to go from level L to L + 1 = round(40 + 12,300 × (1.08^L − 1.08)): each level costs about 8% more than the one before, so levels come quickly early and ever more slowly, with no end. At one XP per second of work: level 2 at 40 XP (10 logs), 10 at about 47,000 (13 h of active work), 20 at about 300,000 (3.5 days), 40 at about 2.7 million (a month), 50 at about 6.4 million (2.5 months), 60 at about 15 million (5.5 months, past what one skill gets in a Telling). Levels reset each Telling, so the curve only has to hold for nine months. Recipe gates are 20, 40 and 55 (55 for the Ring IV–V materials; the old 60 and 80 were out of reach in one Telling, see Economy v1); the highest level in each skill this Telling is a record on the Board's Finds. Offline work earns XP at the same rate, inside the 48 h cap. Basket cycles earn no XP. |
| **Buildings on Writ line 1** | Line 1 tethers 4 plots. Naming a plot with a Ground tile builds its station at level 1 for free: the word does the building (in M2 only אדמה, a field). Stations go up in level by having upgrade pieces built around them (see Building upgrades). Each Writ line allows two pieces per station: line 1 allows two, line 2 four, and so on without end. The first field piece costs 300 logs and 150 black stone. The island's own trees, stone outcrop and Writ post are stations outside the plots, always level 1. |
| **Pack and store** | The pack is what a Kindled carries abroad: 20 slots; materials stack to 50 per slot, Sparkglass to 99, consumables to 5. Gin is a purse and word tiles are knowledge: neither takes a slot. The holding store sits by the Writ post, reachable only on the holding: one stack per item kind, as many kinds as exist, each capped at 9,999 (Sparkglass and gin are uncapped). When a stack is full, emptying a basket moves only what fits; the rest stays in the basket, so nothing is lost, and the toast says so. Baskets empty into the store; the player moves things store ↔ pack in the inventory. Death costs only what is in the pack. |
| **Sparkglass in M2** | M2 has no voyages, so a Writ would go dark about four days after it is pressed (its own two days plus Kesh's first sliver). That is wanted: fading and relighting are M2 systems to test. For M2 builds only, behind a data flag (`m2Scaffold`), Kesh tosses one more sliver once per tide ("Don't get used to it."); the flag goes away in M3, when caves and wrecks give glass. Playtests can also use the grant CLI. |
| **Basket cap 200 vs 192** | 192: the cap is derived (what 48 h of the station's cycle makes), not a stored number. |
| **Trickle vs basket cycle** | One mechanism: the basket cycle is the trickle (see Harvest and the basket). The old "10% of a worker's rate" line is gone. |
| **What fades with only line 1** | After the 48 h grace, line 1 fades on the third day: all four tethered plots fade into haze, frozen with their stations, baskets and contents. The Writ post, the island's own trees and its stone outcrop never fade, so a dark holding can still be worked by hand and a sliver relights everything within minutes. |
| **Active action while the Writ is dark** | While the Writ reads מת, nothing runs offline and no basket cycles. The player's hands still work: the active action runs only while the player is online on the holding, at full rate and full XP. Dark means idling stops, not that the player is locked out. |
| **Toasts and the no-fade text rule** | Toasts never fade their alpha: a toast holds 3 s and then blinks out in one frame; a new toast pushes the older one up one line, two at most. |
| **Writ drains offline** | Decided (pass 1): it drains in real time, offline too; the grace period makes it fair. The open question is closed. |

### Economy v1

One consistent set for skill XP, the Writ's drain, Sparkglass income and the 48-hour cap (pass 3, 2026-12-08). Every number is a starting value; the ones that exist today were checked against `packages/shared/data` (`skills.json`, `stations.json`, `writ.json`, `holding.json`, `inventory.json`, `pieces.json`, `tuning.json`) and agree unless the differences table at the end says otherwise. Three scarcities, each priced in its own thing:

- **Time** is the one thing that cannot be bought: a Kindled has one active action, so every hour is spent once. It turns into skill XP at 1 XP per second of work.
- **Glass** comes only from voyages and is both fuel and money (Core loop). A voyage is any trip off the holding: caves, wrecks, Husks, haze-banks. Deep-casting from the pier is not one: a Rind-Eel on the line is rind for the Thread Lofts, not glass, and the pier gives no Sparkglass (Kesh's line about eels holding glass should be read as a sailor's tale; LORE to confirm or reword). It is what the Writ lines, the Weighing's counters and the leaves cost.
- **Materials** (logs, stone, grain) come from hands and are plentiful on purpose: the hands out-produce every recipe's need, so what limits a Kindled is skill level and glass, never a pile of logs.

**1. Skill XP.** XP per action = the action's seconds, so every skill gives 3,600 XP per hour of work and no skill is a faster road than another; choosing a skill is about what it makes. XP from level L to L + 1 = round(40 + 12,300 × (1.08^L − 1.08)) (as shipped in `skills.json`). Hours of hands from nothing:

| Level | Cumulative XP | Hours of hands | Reading |
| --- | --- | --- | --- |
| 2 | 40 | 0.01 | 10 logs |
| 5 | 6,883 | 1.9 | the first evening |
| 10 | 46,689 | 13 | the first week, casually |
| 20 | 298,935 | 83 (3.5 days) | Marked gear (gate) |
| 30 | 997,005 | 277 (11.5 days) | |
| 40 | 2,657,577 | 738 (31 days) | Sealed gear, tier 3 (gate) |
| 50 | 6,396,116 | 1,777 (74 days) | |
| 55 | 9,714,278 | 2,698 (112 days) | Ring IV–V materials (gate) |
| 60 | 14,620,826 | 4,061 (169 days) | the Board's record tier |
| 80 | 71,350,728 | 19,820 (2.3 years) | out of reach: gate dropped |

The budget this fixes: a Telling is about 6,480 hours and a Kindled works one action at a time, so **all skills together** can earn at most 23.3 million XP (100% of every hour); a real player with a lit Writ and an action set about 60–70% of the time earns 14–16 million. That buys, in one Telling, one skill near 55 (9.7 million XP) and one at 40 (2.7 million), the other eight at about 20 (0.3 million each, 2.4 million: 14.8 million in all); or, spread evenly, all ten at about 34 (1.5 million each). The 55 gate stands on the shipped table: it costs 9,714,278 XP (112 days of hands, 42% of a Telling's hours), so one specialist can reach it and no one can reach two (19.4 million, over the 14–16 a real player earns, and close to the 23.3 ceiling). The curve is right for that; nothing needs to change in `skills.json`. Rules: offline hands earn the same XP inside the cap; basket cycles earn none; Hearth-warm makes it 3,780 XP/h; a later tool or piece that shortens the hands' action may raise XP per hour by at most +50% (proposal; see the question at the end of this section, because 2026-10-15 says pieces never touch the hands).

**2. The Writ's drain.** The charge drains 1 hour per hour, flat, online or off, whatever the number of lines (the Eclipse doubles it, 2×, while it flies; decided 2026-12-09, but the event is not built and the multiplier gets a key in `writ.json` only when it is). One wild sliver is 48 hours; a full Writ is 144 (three slivers); low is under 24; a new Writ is pressed with 48. In glass that is **0.5 sliver a day, 15 a month, about 135 in a Telling (roughly 100 gin)**: 1–2% of what a Telling earns (section 4). That is the point of it: the Writ is a clock, not a tax. It decides how often a Kindled must go out (one sliver per two days keeps the hands working; a full Writ lets them stay home six) and what sits behind the door (nothing is destroyed). One sliver buys 48 hours of idling, up to 172,800 XP, the best price in the game. Life of an unfed Writ: pressed, 2 days lit; with Kesh's sliver 4; fed full 6 days lit, then dark for the 48 h grace (24 h uncertified from M4), then the outermost line fades, and one more line every 24 h, the Name's line last. A full Writ with one line therefore keeps everything for 8 days. If a playtest finds the Writ too free, the first dial is a drain that grows 25% per line after the first (a new key); not now.

**3. The 48-hour cap.** Offline, the hands and every basket cycle run for `min(time away, 48 h, the Writ's charge left at logout)`: the Writ lets production run only while it is lit, and the cap ends it after two days. Time beyond is lost, never paid later. Per absence (a lit Writ with enough charge):

| Away | Hands run | XP in one skill | Logs at the trees | Writ cost |
| --- | --- | --- | --- | --- |
| 8 h (a night) | 8 h | 28,800 | 7,200 | 8 h |
| 24 h | 24 h | 86,400 | 21,600 | 24 h |
| 48 h | 48 h | 172,800 | 43,200 | 48 h (one sliver) |
| 72 h | 48 h (24 h lost) | 172,800 | 43,200 | 72 h |
| 8 days from a full Writ | 48 h | 172,800 | 43,200 | all 144 h; line 1 fades on day 8 |

Efficiency by login interval: every day or every 2 days 100%; every 3 days 67%; every 4 days 50%; weekly 29%. So a player who comes home every other day and feeds one sliver loses nothing, and the 48 hours is the longest absence the game rewards in full. The unattended stations only trickle (a field 4 grain an hour, 192 in 48 h; the six trees 3 logs an hour, 144; with pieces +25% each); the active action makes 45 times a field's trickle (180 grain an hour) and 300 times the trees' (900 logs). The 9,999 stack of the store is full after 11 hours of logs, 17 of stone, 55 of grain; the rest waits in the basket (take-all moves only what fits), so nothing is lost and the XP is never capped by it. XP is what idling makes; materials spill out of it.

**4. Sparkglass income.** One Sparkglass found is one wild sliver. Per enemy, as shipped or specified: Peeling 1, Nutshell 3, Scratcher and Veil-Cutter 1, Chorister 2, Figurehead 3, Blank Captain 4, Hungerling 1, Gardener and Wraith 2, Mahaway 3; Choirs and the Dream-lord drop none (parts and loot data). A perfect dodge adds 1 (`sparkglassBonus`): a skilled player's 8 a cave is a +25% premium for skill, kept (David 2026-12-09, #230; open to change after playtests). A death sinks half of the wild glass carried (the kept half rounded down; see Death and return); a Scratcher that escapes takes at most 2; nothing else destroys glass (the Hungerling's meals drop again). Per encounter, in slivers (the cave row's 33 is the shipped M1 arena, 27 enemies in 3 rooms, the reference):

| Encounter | Length | Wild slivers | Also | Gin at the Concord rate (0.75 each) |
| --- | --- | --- | --- | --- |
| Boarding fight | 2–4 min | 12–20 | stolen goods returned | 9–15 |
| Cave or ruin | 5–10 min | 30–45 (M1 arena: 33) | | 23–34 |
| Hollow Storm room | 2–4 min | none | 3–4 humming glass | 12–16 |
| Pillar dungeon | 10–15 min | 70–100 | 1–2 humming glass, 1 deep glass from the boss | 82–108 (slivers 53–75, humming glass at 4 gin each, the deep glass 25) |

A ring multiplies the wild slivers its enemies drop: I 1.0, II 1.25, III 1.5, IV 2.0, V 2.5 (starting values, shipped as `economy.json` `ringGlassPermille`; ruled #501). It applies **in the run, per enemy, with the fraction carried**: the run keeps a running total of drops in permille and each enemy drops the whole slivers that total has newly reached (Ring II: Peeling drops 1, 1, 1, 2, ...; the run's total is always floor(base drops × multiplier)), so no fraction is lost and none is rounded up for free. The perfect-dodge bonus is a flat +1 and is not multiplied, nor are humming glass and deep glass (fixed amounts); glass a thief takes or a death sinks is worked out on the multiplied pile, since that is what was picked up. The Weighing's rates and the settlement see only whole slivers. The table of encounters below is Ring I. A session (an evening, 45 minutes: two caves and the sailing between) earns about **66 slivers, 50 gin, in Ring I**; a casual Kindled (2 sessions a week) about 130 gin a week with the ring mix, a committed one (5 a week) about 325. A Telling (39 weeks): **about 5,000 gin casual, 12,500 committed**. What a sliver is worth: 48 hours of Writ; 0.75 gin at the Concord (0.6 uncertified), 1 gin at Puzur-Amurri for 10 a tide; a humming glass 3 slivers of charge or 4 gin (feed it only to relight a dark Writ); a deep glass 25 gin and never a Writ's. Gin prices on the same ladder: seeds 1, a Ration 2 (5 a tide), a map 3, a cosmetic change 5, a ground tile 8, Writ clay 10, a sloop 20. The sinks of a Telling:

| Writ line | Cost (gin + 10 clay) | Cumulative | Reached after, casual | Reached after, committed |
| --- | --- | --- | --- | --- |
| 2 | 30 | 30 | 2 days | 1 day |
| 3 | 50 | 80 | 4 days | 1.5 days |
| 4 | 90 | 170 | 1.5 weeks | 3 days |
| 5 | 170 | 340 | 2.5 weeks | 1 week |
| 6 | 330 | 670 | 5 weeks | 2 weeks |
| 7 | 650 | 1,320 | 10 weeks | 4 weeks |
| 8 | 1,290 | 2,610 | 20 weeks | 8 weeks |
| 9 | 2,570 | 5,180 | 40 weeks (the Telling's end) | 16 weeks |
| 10 | 5,130 | 10,310 | | 32 weeks |
| 11 | 10,250 | 20,560 | never | never |

The doubling is the Telling's clock: a casual Kindled ends around line 8 (32 plots), a committed one at 9 or 10 (36–40), and line 11 is out of reach for anyone. The other sinks (the leaves, 63 gin in all; tiles; ships, 20 to 200 gin and gated by letters more than money; inscriptions; the Beacon's glass) take another 10–15% and do not move this. The Writ's own upkeep is the 100 gin of section 2.

**5. Materials and recipes.** Rates of hands per hour: logs 900, stone 600, grain 180 (a Ration is 4 grain and 20 s of cooking, 100 s of hands; or 2 gin). A recipe's materials are priced in **hours of the base material's hands**, so counts follow the rate: a Plain piece of gear 0.25–0.5 h, a Marked one about 2 h plus its bone-ore, a Sealed one about 6 h plus its Choir core or deep glass, a station piece 20–40 minutes (the field's three pieces cost 27–50 minutes, as shipped), a ship tier 5–10 minutes of logs. Pieces and Virtues raise only the trickle, and +25% of a field's 4 grain an hour is 1 grain an hour, so their worth is the station's level and the look, not yield; piece effects are worked out with the recipes. A wild rock's 30 logs are two minutes of hands: its worth is the shared thing and its rare node, never the wood.

**Differences from `packages/shared/data`** (data is not edited here; each row is for `lead-dev`):

| File and key | Shipped | The book now says | Recommend |
| --- | --- | --- | --- |
| `inventory.json` `storeLimit.consumable` | missing (the item's stack limit rules) | 999 (the Ration spec) | the book: add it |
| `items.json`, an item `ration` | missing (`tuning.json` `consumables.ration` holds its numbers) | a real item, kind consumable, skill cooking | the book (task #167) |
| `tuning.json` `husks.nutshell.sparkglassDrop` against the old Glowing Shell text | 3 | the Shell's 4 was "double a Nutshell" | data: keep 3; the book is corrected, a Shell drops 4 |
| `writ.json` `graceHoursUncertified` | 48 | 24 from M4 | data until M4 (as its own comment says) |
| Line costs, Scribing gates, ring multipliers, the Weighing's rates, Puzur's stock | `economy.json` (session 2026-12-18, #231) | sections 4 and 5, with the rulings of #501 | the book; in the data (added, #503): Puzur's Shell (`puzur.buys`, `glowing-shell`, 5 gin, no `perTide`) and `plotRenameGin` (1, the plot's rename price) |
| Recipe gate levels | 20 and 40 in the book, none in data | 20, 40, 55 | the book (the 60 and 80 of the first draft are dropped) |

Nothing shipped contradicts the set: XP (`skills.json`, `stations.json`), the Writ (`writ.json`), the cap (`holding.json`) and the pieces (`pieces.json`) match the book to the digit.

**Question for David (Economy v1).** May a later tool or piece shorten the hands' action and raise XP per hour by up to +50%, though 2026-10-15 says pieces never touch the hands? Proposed: yes for tools (carried, earned by Smithing), never for station pieces.

### M2 screens (for the UI kit)

What each M2 screen shows and what the player can do there. ART designs from this list; MAIN builds each screen in its M2 task. Every screen works with mouse, controller (Cross confirms, Circle backs out, the left stick or D-pad moves focus) and touch.

| Screen | Shows | The player can |
| --- | --- | --- |
| **Holding HUD** | Top left: the island's Name as typed and in the Old Letters, with a Writ chip (charge in words, "about four days", ember when under a day, מת when dark). Top right: the gin purse; the menu gear. Bottom center: the active-action chip (station icon, skill name and level, a progress ring for the current action, a thin XP bar to the next level); empty when idle. Bottom left: the toast strip. Bottom right: the pack button with its fill (12/20). Over the world: the interact prompt (verb + glyph) on the nearest interactable. | Walk, interact, open the inventory, open the menu, stop the active action from the chip. Stopping has no binding of its own: it is on the chip (click or tap) and in every station's panel (Stop working), and walking to another station already switches the action. |
| **Inventory** | Two panes: the **pack** (20 slots, 5 × 4) and, on the holding, the **store** (a scrolling grid). Tabs filter both: all, materials, Sparkglass, consumables, lore objects. A **Words** tab lists every known tile (Ground or Virtue, element color, meaning). The header shows the purse and Sparkglass totals (wild, sealed). The two consumable slots (Q / F) sit under the pack. | Move a stack or one item between pack and store (click or drag; Cross moves the stack, Square moves one), sort (a SORT toggle at the right end of the tab row: by kind in the tabs' order, then name, "KIND, NAME" shows while on; R on the keyboard, R3 on the pad, since Triangle moves a consumable in or out of its Q / F slot; remembered on the device; stays in M2), filter, assign a consumable to a slot, read tooltips. Nothing can be destroyed: nothing is ever destroyed in this world. |
| **Item tooltip** | Name; a kind line (Material · Mining); the card text in the muted lore style with its divider (ART's rule); number lines (count, what it does: "Writ: +⅓ charge, about two days"; a Ration's heal); where it comes from ("From: twisted trees"; LORE's line, §16.3); rarity pips once gear exists. **The From line tells the book's truth, not the build's** (decided 2026-12-11, #302): a line may name a source the game does not have yet (Concord counters, pale veins, the wreck's rack), because the item is only ever shown once the player holds it and the line is a true thing about the world, a promise of where to look; it never waits for the source to be built. Two limits: the first source named (nearest first, LORE's rule) must be one the player can reach in the current build whenever the item can be owned, and a source that is cut from the book is changed by LORE in the same task that cuts it. A source that is one the game lacks is not hidden, greyed or marked. Weapons are not shown in this tooltip (see the rack). | Nothing: it appears on hover or focus and never takes input. |
| **Writ panel** (Use at the post) | The Writ face: אמת and the Name, each letter lit, flickering or dark; the rim (certified, or "not certified: the Wet House in Malkhut"); the charge as words with the exact hours in its tooltip; the state line (Lit / Flickering / Dark since …, grace ends in … / line 1 fading); the Writ lines, each with the plots it tethers and their state; the next line's needs (certified, Scribing level 5 × (n − 1), one Writ clay and the line's gin: 20 for line 2, doubling), greyed until possible; the Sparkglass in the pack and store by kind. | Feed glass (choose a kind, one at a time or Fill, with a preview of the charge it gives before confirming; a kind that doesn't fit under full right now is greyed, "Too much for your Writ now", and deep glass always is, "Too much for one Writ"; on a full Writ every other kind reads "Full.", and a greyed button's tooltip says when the next sliver fits, "A sliver fits in about 4 h"; Fill feeds wild slivers only). Panel lines: "Charge: about two days" ("…, full" when full); "Line 1, the Name: tethers 4 plots · lit"; each kind's row "2 in the pack, 1 in the store", gin "5 in the purse", or "none"; the gin count "× 3" with − and +. Buttons: FEED ONE on each glass row, FEED 3 on the gin row (the number follows the count), FILL under the list. Refusals: "Name the island first.", "The island has its Name.", "You don't have that many.", "The Writ only takes Sparkglass.", fit a carried rim-band, scribe the next line (later, at the Writing desk). Renaming the holding is possible later at the Wet House for 10 gin: Tabita writes a new rim-band, which the player fits at home, and the Writ is re-certified (decided 2026-10-16). |
| Weapon rack (Use on the rack) | The title and LORE's tooltip line; one row per weapon owned: its name, its card, and its kit in input order (Hookblade: "Arc · Hook-thrust · Haul"); on the right "Chosen", a CHOOSE button, or greyed "It needs a smith who knows it" for a weapon the game can't play yet. In M2 the rack holds the Hookblade alone, given once on arrival behind m2Scaffold, and chosen; in M3 the wreck takes over, and a Kindled who already has the Hookblade finds the other two there and they are carried home as usual. **A weapon's row shows no From line** (decided 2026-12-11, #302): the player took the weapon from the wreck's rack with their own hands, so its origin is no news, and the row is already full (name, card, kit, state). The three weapons keep their `from` in `items.json` (pinned by `items.test.ts`); it is data for any later screen that shows a weapon as an item (a Forge or a loot tooltip), and the rack row is not that screen. Revisit when found, forged or traded weapons exist: a row may then show From for those only. Runs still start from START RUN on the start screen until boats give the holding its landing; that run takes the weapon chosen here, with no picker of its own. | Choose the weapon for the next run (Up/Down, Cross chooses, Circle closes). One weapon is always chosen. A refusal is a panel line. |
| **Plot sentence** (Use on a plot) | The plot's ring with two slots, right to left: Ground and Virtue. The known tiles that fit the selected slot, each with meaning, element color and effect. A preview: the station the Ground builds, the Virtue's effect, the sigil drawn as one line. The cost (first naming free, renaming 1 gin). The station's level and the pieces standing in its plot. | Pick tiles, confirm (the seal scene plays), leave the Virtue empty, rename for 1 gin. |
| **Station basket** (Use on a station) | Station name and level; what it makes, in two labelled rate lines: "By itself: 1 pale grain every 15 min" (its cycle; no such line at the stone outcrop) and "By hand: 1 pale grain every 20 s" (what working it gives); a rate line counts items one at a time as the basket fills (the trees read "By itself: 1 twisted log every 20 min", not "6 every 2 h"), and shows a number above one only when one action really gives more (a living branch: "2 twisted logs every 8 s"); the basket as a picture and a count; time to the next item; while the player works here the By hand line becomes "You: 1 twisted log every 4 s", highlighted, so there are never three lines (always the item's full name); the skill's level and XP to the next. | Sow a new field once (1 grey seed; until then the panel shows only Sow and "Not sown yet."), take all (to the store), start working here (sets the active action), stop working. Build here opens build mode. |
| **While you were away** | The card from Spaces and interaction, M2 lines only, at most six, in this order: time away; one line per station kind, summed ("Fields: 56 pale grain, in the baskets", "Trees: 18 twisted logs, in the baskets", "Outcrop: 40 black stone, in the basket": every station line ends by saying where the things wait, "basket" for one station and "baskets" for several, each counting the active action's output with the cycle's); one line for all skill levels gained ("Woodcutting 7 → 9 · Farming 3 → 4"); the Writ now ("about four days left" or "dark since …; the outer line faded"). Visitors, the Board and Hearth-warm join in later milestones; when they push the card past six lines, time away and the Writ always stay, and the last line folds the rest (LORE's wording until the journal exists, then "More in the journal"). | Dismiss with any input. |
| **Toasts** | Bottom left, one line each, glyph plus text, 3 s, blink out, two at most. M2 kinds: skill level ("Woodcutting 2."), Writ low ("Your Writ has about a day left.", once per drain), Writ dark ("Your Writ reads מת."), store full of a stack ("Store: twisted logs full."), pack full ("Pack full."). Item gains are not toasts: they float briefly as "+12" over the station (taking a basket shows "+3" there, not a message), and an empty basket simply shows empty in its panel. | Nothing; toasts take no input. |
| **Creation** | Three steps with a back button: **Remembrance** (four cards: the image line, the starting clothing on a figure, the Narrator line on hover; Lore §14.0); **Appearance** (clay tone, four swatches with the tooltip and Narrator line; hair and build once their sprites exist; a figure turning through the 8 facings); **Name** (the character's name, typed, 2–24 characters, both filters, meaning the safe-letters filter and the offensive-word check, plus the drawable-letters rule; the refusal line is LORE's "That name won't hold. Try another.", since there is no Writ in that scene). Timing: the opening line holds 3 s on black or until any input, the closing line 2 s; the Appearance figure holds each of its 8 facings 0.6 s, and the left and right inputs (or a drag) turn it by hand, pausing the turn. The island and the boat are named later, in play. | Pick, go back, randomize appearance (a RANDOM button and focus row on the Appearance step that picks a random offered clay tone, never the current one so every press shows a change; R on the keyboard, on the Appearance step only, Square on the pad, Enter or Cross when focused; stays in M2), confirm. |
| Build mode (Use a station → Build here) | A side list of the pieces this station can take, each with its picture, materials (with what the store holds), what it needs (skill level, Writ line) and its effect; the station's level and its pieces count against the Writ-line limit (1/2). In the world: the plot's ring drawn on the ground and a ghost of the chosen piece, green where it fits and red where it doesn't. | Pick a piece, place it (snaps to the grid, rotates in 90° steps), confirm or cancel; select a standing piece to move it or take it down (materials back to the store); leave build mode. |

### Visits

- Any player can visit your holding from the map or a friend list. It loads as a snapshot; if you're online, you appear live.
- Visitors can buy from your market stall, leave a gift, sign the guestbook, and help once a tide (water a field, stoke the forge) for a small bonus to both.
- Guestbooks double as a lore channel. A book holds three kinds of entry: **visitors'** (a Sign by a player who visited, in their hand, with their name small beneath), **the Youth's** and **a faded plot's**. The last two are system entries: written in their own hand (rim-letters; sand-light), never signed by a player, never counted as visitors on the away card (they raise the away card's "A new entry in the book" line only when already in the book at log-in), and they stay in the book. They are only ever added to a book the player can read, and only when the book is next loaded (nothing ticks in the background).
- **The Youth** writes once every 7 tides per account, counted from the tide the counting bead was pressed, into the account's own book. Each slot carries one entry; the first slot at or after the Remembrance's step 2 carries that Remembrance's step 3 entry (Lore §14.28); other slots carry the generic entries LORE writes (Lore §15.10, twelve of them). The server draws them **without repeating until all twelve have been used** (a seeded shuffle per account and Telling, stored as the order and a position), then reshuffles; entries 7 and 12 are never in an account's **first three generic slots** (the shuffle places them after position 3; the Remembrance's slot is not counted). A server test checks both rules.
- **Length of a system entry.** The 60-character limit is for players' Signs. A system entry (the Youth's, a faded plot's) is written by the server from LORE's text and is limited only by the book: it wraps to the guestbook panel's width, at most 8 lines, and may run to **360 characters** before the signature (the longest faded-plot combination is 242, an Old field in a neighbour's book; a test builds every combination and every Youth entry and fails above the cap). It is never cut: a longer line is a text bug.
- **A faded plot writes** (Lore §4.2 step 5, §14.30). One entry per fade episode, once a plot has been faded for a full tide (24 h), never earlier, and none if the Writ is fed before that. If several plots are faded, the one whose Virtue has kept its name longest writes (ties by Writ line order, then plot order). It goes into the book of a **neighbour** if one is near enough, else into the owner's own book. Near enough means a Kindled on the owner's friend list or one who has signed the owner's book or whose book the owner has signed in this Telling; among them the one who most recently opened their own holding, so the entry is read soon. A neighbour who receives one gets at most one such entry a tide and at most three unread at once. A neighbour's entry arrives when that neighbour next loads their holding while the plot is still faded; if none has by the time the Writ is fed, the entry is written to the owner's own book at the feeding, so they find it on return as in §14.30 . **The first fade episode of an account always writes to the owner's own book** (at the feeding, even if the holding has friends), so the scripted beat of §14.30 is never missed; only from the second episode on is a neighbour tried first. Only one of the two is ever written.
- **Its text** is built from a template (LORE writes the pools; the Old field's entry in §14.30 is the first combination): *opening* ("I was {a|an} {epithet} {ground}." for a plot with a Virtue, epithet in lower case from the list of plot labels in Lore §14.22, so a Kept, Remembering, Welcoming, Smouldering, Blazing or Dreaming plot reads as an adjective ("I was a smouldering field.") and not as a state; "an" before a vowel (Old, and a plot kind whose name starts with one, such as an orchard); "I was a {ground}." for a plot with none) + *keeping line* (a pool of three, "I kept my name warm by saying it. It helped, a little.") + *waiting line* (a pool of three, "Everyone I was waiting for had gone quiet, and the quiet had edges.") + *thanks line* (to its owner, "I'd like to thank whoever came back."; in a neighbour's book, "I'd like to thank whoever is reading this.") + signature: "the one who was the {label}" (the same label as the away card, so Old field, Field, or Field 2 when two share one; in a neighbour's book followed by "of {the island's Name}", pressed as tiles). The server picks each line from its pool seeded by the plot and its fade count, so a plot never writes the same entry twice in a row. A plot with no Virtue still writes.
- Layout and decorations are yours to arrange: the holding is how others see you.

## The ship

The ship is your key to the Hollow (Lore §3.1): its Veil decides how deep you can sail, its drift-sail how fast, its hull what you can carry home and how many sail with you. There is no wind and no water; the Hollow pulls at names, and the ship is built around that pull.

**Depth is letters.** The Veil is the shroud wound round the hull, stitched first with the ship's Name and then with every route letter rubbed from a stele. The Hollow leaves a hull alone as far as its letters reach: each ring needs a count of distinct letters on the Veil, and the hull tier must allow it too. At the ring edge the Veil frays and flickers, the boat slows to 25% and turns gently back after 3 s, with the hint "Your Veil is too short for deeper water." Letters are forever: a rubbing, once stitched, stays through every later hull.

**Speed is the sail.** The drift-sail is loose, lightly lettered cloth; turning it steers. Base speed comes from the sail tier. On a route whose letter is on your sail, the ship drifts 30% faster: sailors who have been somewhere get there quicker. Cloth comes from Weaving, the stitching from Scribing.

| Tier | Ship | Seats | Reach | Letters needed | Built with (starting values) |
| --- | --- | --- | --- | --- | --- |
| 0 | Shell-raft | 1 | The wash-up zone; it only drifts | 0 | What every Kindled wakes on |
| 1 | Patch-skiff | 1 | Ring I | 0 | The raft, 5 twisted logs, 1 strip of your own clothing (the first Veil) |
| 2 | Lettered sloop | 2 | Rings I–II | 1 (ת) | 40 logs, 10 cloth, 20 gin; a small figurehead |
| 3 | Scribe-ketch | 3 | Rings II–III | 4 | 80 logs, 20 metal, 30 cloth, 60 gin; deck gear slot |
| 4 | Name-barque | 4 | Rings III–IV | 9 | 150 logs, 60 metal, 60 cloth, 200 gin; crew quarters |
| 5 | Tevah | 4 | Ring V, the Deep | 15 | A Work-scale build; the economy pass sets it |

**Parts** (upgraded separately within a tier):

| Part | Upgrade effect | Built with |
| --- | --- | --- |
| Hull | HP in boarding fights, cargo space, seats (by tier) | Wood, metal |
| Veil | How deep: distinct route letters stitched after the Name; Veil-Cutters can cut letters out mid-fight, briefly exposing the ship to erosion until re-stitched | Cloth (Weaving), rubbings (Scribing), Sparkglass to set the stitches |
| Drift-sail | How fast; +30% on routes whose letter it carries | Cloth (Weaving), Scribing |
| Deck gear | Utility: deep-casting nets, salvage hook, later a cannon | Smithing, Tinkering |
| Crew quarters | How many party members sail aboard (by tier; later) | Wood, food supply |

- Ships show their upgrades visibly on the map, including the Veil's length and its letters, so progress is something others can read.
- Autopilot: a set course keeps sailing while you are offline; if danger appears on the route the ship drops anchor and waits. Hailing another ship opens chat; inviting makes a party, whose name is the host ship's Name.
- A party sails on one ship: the host's. Seats are the cap. Everyone aboard shares the host's Veil reach, so a Name-barque can carry a new Kindled into Ring III, and that is how friends pull each other along.
- Docking at a Shard, a city or your own holding switches to the walkable scene; your boat waits at the shore. Death returns the boat to your holding.

## Social mechanics

Most togetherness comes from shared, persistent traces, not from being online at the same moment. In the lore, this cooperation is itself the ritual (Layers 5 and 8).

| Mechanic | What players see | Secret meaning | Needs real-time? |
| --- | --- | --- | --- |
| **Works** (community projects) | Server-wide builds that open a route when finished; everything you bring is counted under your bead number | Sutures closing the Form's wounds; lights the Tree of Routes | No |
| Market stalls | Your holding sells goods; buying means visiting |  | No |
| Traces | Messages at dungeon entrances, markers where players fell, wreck logs; rare pre-dated traces | Earlier cycles of Kindled | No |
| Guestbooks | Signed visits; weekly entries from "the Youth"; entries from faded plots (Visits) | The first Kindled writing to you | No |
| **The Three Withheld** | One shared HP pool, whittled down over days by individual runs | Each kill advances a hidden Mending counter (the Feast) | No |
| Surfacing Shards | New Shards appear for everyone; first settlers to explore get the credit | Pulled toward completed Sutures | No |
| Washed Tablet chain | Tablet fragments spread across players; full text needs the whole server | The Shattering was deliberate (Layer 7) | No |
| Live map & cities | Ships sailing, players walking in Pillared Cities, chat |  | Low (1–2 updates/sec) |
| Scheduled events | Unwritten raider invasion at a fixed time each evening |  | Low |
| Co-op runs | Fighting together in an encounter |  | Yes |

### The tide and the lighting

The Hollow has no day. Its light swells and ebbs once in a **tide**, which is exactly 24 hours of server time, and in-world text counts in tides. The **full of the tide** is a fixed hour chosen for the server's players (starting value: 20:00 Europe/Berlin, in game data). It is the game's one recurring appointment, built so that being in a city at that hour is the best moment of the day without punishing anyone who isn't:

- **The Tide Bell** rings in every city and as a quiet toast anywhere in the world five minutes before and at the hour.
- **The lighting** (script: Lore §14.9) is a two-minute scene in Hearth Square: the hearth is fed, the hearth-speaker gives the Recital, the crowd answers the last line (players standing in the square say it together: one shared button, and the line appears over every head), the crier reads the new tablets on the Board of Works, in order: Works (progress, then "given most this tide"), First in, Finds; the names are pressed-in tiles on the Board and in the subtitle, never spoken by the crier, so no player name is ever voiced. Players present get **Hearth-warm** until the next lighting: +5% holding yield and +5% skill XP. Small on purpose: the reason to come is the people.
- **The tithe-bowl** is open all tide, but Sparkglass dropped in from the first bell to five minutes after the scene counts double toward the Penance chain (Concord reputation; faction pass). The fire eats it; the lore says where it goes.
- **The Board closes its tide:** "given most this tide" is read out and reset; First in gets the tide's new tiles; new Petitions go up. A Work that crossed its line since the last lighting is declared finished here, with the Herald's reaction out at the stele, and its route lights on everyone's chart.
- **Half an hour later** (20:30) the scheduled Unwritten raid hits the shallows: the party event for whoever stayed in the city together (M6). Until M6 it is a placeholder hint only: "Half an hour on, the Unwritten test the shallows. Stay with the others, or go." and nothing happens.

Everything that happens at the lighting can be caught up on from the Board at any hour; only Hearth-warm and the shared line need you there.

### The city's counters and boards

Services live where Lore §17.1 puts them; how they work is below. Everything on a board is a clay tablet in the UI, and every number on it is live from the server.

| Service | Where | Rule |
| --- | --- | --- |
| **Harbour board** | Common Quay | Every Kindled who has come in, grouped by arrival tide, newest at the top; the player's tile is pressed in on first docking. A tile shows "first in" or "in together" from the Tally choice. Public, scrollable, searchable by name. |
| **Registry and the counting bead** | Hearth hall | Iltani records the island's Name and the Remembrance and gives a counting bead. Its number is the player's place among every Kindled who has registered on this server (1, 2, 3…), fixed for the Telling. Works tallies, Finds, the harbour board and the Weighing record under the bead number; the bead is also the party-invite and friend-list handle. Before M4 the registry is the harbour tender. |
| **Board of Works** | Hearth Square | The notice board in five columns. **Works:** each Work's progress bar and "given most this tide" (top three bead numbers with names). **The Withheld:** world-boss HP and the top blows struck. **First in:** this tide's arrivals. **Finds:** records (largest glass, deepest ring reached, a new Shard first set foot on) with the finder's name. **Petitions:** side quests; each names a place and a person, pays in gin, and is taken by touching its tablet, which adds it to the journal's errands. Some are everyone's (Rind-Eel rind for the Thread Lofts, repeatable per tide), some are bounties with a count, some are one-offs (the lost shoe). |
| **Works** | Beacon footing on the breakwater, later each Work's site | A Work has a materials list (the Tav Beacon: 2,000 black stone and 300 glass, any kind, for a 10-player alpha; scales with the server's registered count) and a line marked "enough". Hand materials to the clerk at the site; each unit is a stroke under your bead number, and the clerk's tablet shows this tide's top three givers live (names as tiles, the player's marked when true). One finished Work lights one route (large Works later may light up to three). Finishing is declared at the next lighting. The Beacon opens ת to every sail: until then the ת route is sailable only in the calm radius. |
| **The Weighing** | Weigh-House, second terrace | Wild glass is weighed into sealed gin at the Concord rate: 4 slivers = 3 gin, 1 humming glass = 4 gin, 1 deep glass = 25 gin (counters weigh wild short; Scriptorium and Unwritten take wild at face value). The counter checks the bead first; no bead, no weighing. Sealed gin is the price unit at every stall. \*\*Puzur-Amurri\*\* buys wild glass "between us" at 1 sliver = 1 gin, up to 10 slivers per tide per player (his stock of beads runs out; it refills at the lighting), and sells: Writ clay 10 gin (one per Writ line), Veil thread 2 gin per letter stitched (for players without Weaving and Scribing), a "map, mostly right" 3 gin (inks three random uncharted rocks in the ring, one of them already gone), and three common Ground tiles from a stock that rotates each tide at 8 gin each. \*\*Writ line 2\*\* costs one Writ clay plus the 20 gin scribe fee at the Writing desk, so 30 gin in all, and needs a certified Writ. |
| **Thread Lofts** | Third terrace | Veil thread and Veil stitching for players without Weaving and Scribing, at a markup. |
| **Wet House** | Third terrace | Tabita certifies Writs (rim-band, free the first time, 5 gin after), buys tablet scraps for word tiles (one tile per scrap, chosen from two she offers off a list that grows with the Washed Tablet chain; the second scrap offers רחב or שקט), buys Glowing Shells unbroken at 6 sealed gin (the "bring me three" chain: Encounters & dungeons), and sells common Virtue tiles at 8 gin. |
| **Kallistos's reading-boat** | Under the Wet House | **Cipher leaves:** seven, sold one at a time in order (1 sliver, then 2, 4, 6, 10, 15, 25 gin); each leaf resolves three more of the 21 Choir-hand letters in every Herald line the player sees, so with all seven every line reads in full. Leaves are flawed on purpose: six letters come with wrong names, and reading a stele's own small print with a leaf in hand corrects them in the player's codex. **The chart:** a blank skin with Malkhut at its center that fills as the player sails. Each discovery (a wild rock, wreck, cave, trace, stele, surfaced Shard) is worth 1–3 chart points; 10 points buy one leaf instead of gin. The chart is personal; its union across the server becomes the Chart overlay (Layer 5) later. |

### People who are systems

- **Old Kesh** (his rock by the player's holding) trades one word tile for one odd catch: things from deep-casting and haze-diving tagged *odd* (a spoon, a bell, a shoe…). One trade per tide; he picks the tile from his own list in a fixed order (חלום first), so every player's first odd catch earns the same word. Odd catches come up from a pier about once in 20 casts, and from every haze-bank pool. He teaches haze-diving at the start of hour two, in a first-time scene aboard the player's skiff.
- **Tally**: a per-player flag, rival or companion, set at the first meeting and never reset. Companion: tips in new places, a line at each first visit. Rival: needles, remembers who won. Both: she keeps the player's death count and shows it. Alpha: dialogue only. TODO (next iteration): as a companion she joins a cave once per tide as an AI ally when called; as a rival she races the player to clear it.
- **The Waymark Herald** speaks once per stele visit; the share of its line that resolves is the player's leaf count times three letters.

### Codex and journal

One screen (J), two shelves. The **codex** is a shelf of clay tablets, one per subject, pressed the moment the player first learns it: the trigger is a script event, a first interaction (first stele, first Husk, first counter) or a first item. The **journal** holds the personal side: Remembrances compared, people met with their last line, traces read, promises made, and the **errands** list, each errand with its place and person, where touching it marks the place on the chart. Both survive death and carry over between Tellings. Entries grow in place: a new line on an old tablet is marked with a small ember point until read, so the player sees what they used to believe. Unlock notice: the Pressed toast, never a popup. Search by word across both shelves. Triggers for hour two: Plot sentences on the second plot's naming; Sealed glass on the first Weigh-House trade; Haze-diving at the end of Kesh's lesson; growth lines on the Scriptorium (the shell sold) and the Concord (the first lighting attended). Journal counters: haze-dives, odd catches found and traded, traces left and read, deaths. Errands added by the script are added by its event, and an errand clears when its place and person have both been used. The Narrator's loading-screen lines are a pool keyed to progress flags; the hour-two closing line fires on the first loading screen after the first haze-dive. Entries and final text: Lore §16.6.

### Remembrance threads

Script: Lore §14.28. Every Kindled has one thread of five steps in their own Remembrance, always in order 1 to 5, each pressed into the journal as a page under Remembrance (the Pressed toast). The thread plays once per account. It gives knowledge only: no stat, no item that matters. Every trigger is on the server and personal, so nobody can miss a step to another player or to a full pack, and every step is computed on a load or an action, never in the background.

| Step | Trigger | Pace |
| --- | --- | --- |
| 1. The image comes back | First time the player stands within the Wheel's shadow in Yesod's harbour (the scripted trigger of Lore §14.26) | At arrival in Yesod, once |
| 2. The thing | The Remembrance's thing is one extra shape in the **first Ring II haze-bank dive after step 1** that is not the first Yesod dive. It is instanced per player (party members each find their own), counts against the three hands, and stays in the bank until taken | On the player's next dive, so within the first session in Ring II |
| 3. The Youth | The first Youth slot at or after step 2 (Visits) | 0 to 7 tides after step 2 |
| 4. A pre-dated trace | After step 3, the server marks the nearest cave mouth or wreck in Ring II or deeper (one the player has charted; if none, the first one charted after) with a pale ember point on the chart. That spot's pre-dated slot holds the player's own Remembrance's line (the same spot shows each viewer their own), read like any trace for 1 chart point | On the player's next trip to it |
| 5. The mirror | Using the mirror at the bottom of Da'at. It gives the moment only when steps 1 to 4 are pressed; otherwise the page names which step is still missing (not where) | Late game; steps 1 to 4 are all in hand within about ten tides of arriving in Yesod |

**Comparing notes.** Step 5 does not need another player's page. The thread is the one thing every Kindled finishes alone, and a gate on another live player would break "together without friction" (and a small server may hold no one of a given Remembrance). The journal's Remembrances compared keeps its three pages "with other hands", and a player who wants them asks, which is the sharing the pillar wants. A mechanic that rewards swapping pages (a slot filled by reading another Kindled's page, shown at a party or a visit) is possible later and costs nothing now. Whether all four threads end with the Kindled present at the Breaking is the open ticket #212; nothing above depends on it, only the mirror's text does, and that is LORE's.

### Later

- Guilds: a shared guild holding built from members' contributions; the guild's name is its ship's Name.
- A server-wide feed on the Board of Works: new records, finished Works, big finds.
- The Hush (Lore §13): one evening per Telling when two Works race on the Aleph route and the map tears; the vote is by action. Design pass after the alpha.

## Open questions

Game design questions still open. Lore questions live in Lore & setting §10; decisions already made are in the decision log in Workstreams.

- [x] Should the Writ drain while a player is offline, or only while online? Decided (pass 1): it drains in real time, offline too; the grace period makes it fair.
- [x] Consumable keys on keyboard and gamepad (left open by the controls decision). Decided: Q / F on the keyboard, D-pad left / right on the pad (the Controls table and `controls.json`).
