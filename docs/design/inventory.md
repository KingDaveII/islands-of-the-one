# Items and the inventory ledger

What a Kindled holds, where it is, and the one path by which it changes. The server is the only
authority: the client sees items and asks for moves, never changes them.

## Items

[`packages/shared/data/items.json`](../../packages/shared/data/items.json) lists every item, in
display order, and [`packages/shared/src/items.ts`](../../packages/shared/src/items.ts) validates it
on load (`validateItemsData`; a bad file throws, and `packages/shared/test/items.test.ts` fails).
`pnpm content:check items.json` says what is wrong with an edit, one line per problem, and also checks
that every item has its 16 px cell in ART's `item-icons` sheet (`itemIconProblems`; a missing cell
names ART). [`content.md`](content.md) has the command and the message format.

| Field         | Rule                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `id`          | kebab-case, unique, glossary terms only; stored in the ledger, so never renamed                           |
| `name`        | display name, only characters the game can draw                                                           |
| `plural`      | the name in a count past 1, lowercase: "twisted logs", and a mass noun as it is, "black stone" (MAIN 2026-10-19: the plural is data, read by `pluralItemName` alone) |
| `kind`        | `currency`, `sparkglass`, `material`, `consumable`, `lore` or `weapon` (`ITEM_KINDS`)                     |
| `stackLimit`  | the most of the item one place holds (a positive integer), or `"unlimited"`; see "Places" for which apply |
| `description` | LORE's card text, word for word, only characters the game can draw                                        |
| `skill`       | optional: `woodcutting`, `mining`, `farming` (the gathering skills, `GATHERING_SKILLS`, which have XP) or `cooking` (the skill that makes the item; no station or XP yet) (`ITEM_SKILLS`); the tooltip's kind line names it |
| `from`        | optional: where the item comes from, the tooltip's last line after "From: " (GAME DESIGN, Item tooltip; the Ration's `cooked from pale grain; chests`), non-empty text the game can draw. Every item has one (#290): LORE's line, word for word, from the From lines table in `lore-and-setting.md` §16.3 (`items.test.ts` pins them and fails on an item without one). The validator still takes a file without it, and then the tooltip has no From line |
| `kit`         | a weapon's moves in input order, as the rack shows them (GAME DESIGN; M2 Task 8): the Hookblade's `["Arc", "Hook-thrust", "Haul"]`. Required and non-empty on a weapon that can fight (`weaponCanFight`: unlocked in `tuning.json`'s `weaponRoster` with data in `weapons`), allowed empty on a locked one, allowed on no other kind |

No id or name may use a word the glossary retires (`RETIRED_WORDS`: void, island, tether, crystal,
fishing, shard) or a banned name (`packages/shared/test/banned.ts`, the same matcher as
`names.test.ts`); the card texts are checked the same way, and a character the pixel fonts lack
fails the test by name instead of being changed in the text.

The M2 items: **sealed gin** (`sealed-gin`, the currency unit); Sparkglass as **wild sliver**
(`wild-sliver`), **humming glass** (`glass-chip`, renamed from "glass chip" in M2 Task 3a; the id
stays) and **deep glass** (`deep-glass`); the materials **twisted log** (Woodcutting), **black
stone** and **streaked stone** (Mining), **grey seeds** and **pale grain** (Farming). Currency and
Sparkglass are unlimited; materials stop at 9,999. **The Ration** (`ration`, #204; GAME DESIGN's spec in
`game-design.md` → Combat → The Ration) is the first consumable: plural `rations`, kind line "Consumable · Cooking",
LORE's card (Lore §16.3) word for word, stack limit 9,999; its effect numbers stay in `tuning.json`'s
`consumables.ration` (`healFraction`, `durationMs`, and `stackMax` 5, the cap of one consumable slot, not of the item),
which no longer carries a name. **The Glowing Shell** (`glowing-shell`, #376) is the first lore item: plural
`glowing shells`, stack limit 1, LORE's card and From line (Lore §16.1, §16.3) word for word, given only by the Pickup of
the same id ("Pickups" below); it is listed after the weapons, the order it shipped in. **The weapons**
(M2 Task 8, [holding.md](holding.md) §14): **Hookblade** (`hookblade`), **Sling** (`sling`) and **Keelmaul**
(`keelmaul`), LORE's cards word for word, plurals `hookblades`, `slings`, `keelmauls`, stack limit 1, no skill. A
weapon's id must be a key of `tuning.json`'s `weapons` or an entry of its `weaponRoster` (`WEAPON_IDS`,
`packages/shared/src/weapons.ts`; the roster's placeholders `locked-2` and `locked-3` became `sling` and `keelmaul`,
still locked, so the roster and the items share ids); the Sling and the Keelmaul carry an empty `kit` until their
combat lands. Weapons take no pack slot and never show in the inventory's panes: the rack is where they are seen.
ART's item-icon sheet has a 16 px cell for each (#247), which the rack panel draws (#285, [holding.md](holding.md) §14).
Plot-sentence word tiles are not items: they are knowledge, the `known_words` table ([holding.md](holding.md)
§11), shown on the inventory's Words tab.

Quantities are whole numbers stored as `bigint` and read as JS numbers, so no balance or delta goes
past `MAX_QUANTITY` (2^53 − 1), which is also the limit of an "unlimited" item.

## Places

Every item a Kindled holds is in exactly one place
([`packages/shared/src/places.ts`](../../packages/shared/src/places.ts)):

| Place                | Holds                        | Limit                                                                                                                                                  |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `purse`              | currency only (`sealed-gin`) | the item's `stackLimit` (unlimited today). Takes no slot, never lost.                                                                                  |
| `pack`               | everything but currency and weapons | `packSlots` (20) slots in all; an item takes `ceil(quantity / slotSize(kind))` of them; and of one item never more than its `stackLimit` (#456: one Glowing Shell carried at a time; every other item's limit is past what 20 slots hold). What a Kindled carries abroad. A death takes nothing more from it than a cleared run would: the Rations eaten beyond the run's own finds. The Rations found in a run that ends in death never reach it, and the ones carried in and not eaten stay (Runs, "Death costs the Rations found in the run"). |
| `store`              | everything but currency and weapons | one stack per item, up to `storeLimit(kind)` (material 9,999, consumable 999) and the item's `stackLimit` (so Sparkglass is unlimited). Reachable only on the holding. |
| `rack`               | weapons only, one of each    | the weapon rack by the Writ post (M2 Task 8, [holding.md](holding.md) §14): where every weapon a Kindled owns hangs. `inventory.apply` refuses a weapon anywhere else (`wrong-place`), anything else on the rack (`wrong-place`) and a second of one weapon (`stack-limit`, the weapon's limit of 1). Nothing moves to or from it by the API (`canMove`): a weapon is given, never moved. |
| `basket:<stationId>` | what that station makes      | none: what the 48 h rule produced waits there ([holding](holding.md)). `stationId` is a station of stations.json, kebab-case.                       |

The numbers live in [`packages/shared/data/inventory.json`](../../packages/shared/data/inventory.json)
(`packSlots`, `slotSize` by kind: material 50, Sparkglass 99, consumable 5, lore 1; currency and weapons
take none; `storeLimit` by kind: material 9,999, consumable 999, GAME DESIGN's proposal for a stocked pantry), validated on load like `items.json` (`validateInventoryData`). They are GAME DESIGN's starting
values. "Store: twisted logs full." reads as one stack per item; if "unlimited slots" meant several
9,999 stacks of one item, that is a data change later.

What things cost and weigh to (the Weighing's rates, Puzur-Amurri's stock, a Writ line's cost, the ring
multipliers) is in `economy.json` ([content.md](content.md) "Economy numbers"). Nothing reads it yet: the
counters are M4, and a run's Sparkglass is not settled through `inventory.apply` yet (Runs, below).

**Pack slots are derived, not stored.** `packSlots(stacks)` splits each item, in `items.json` order,
into full slots and then the remainder, so there is no manual arrangement to persist and the server
and the client draw the same grid. The place guard is `isPlace`; `canMove(from, to)` says which moves
the API allows (below).

## The Telling

Every ledger row is stamped with the Telling it happened in:
[`packages/shared/data/telling.json`](../../packages/shared/data/telling.json) names the current one
(`telling-1`). Items reset between Tellings; the stamp is what keeps one Telling's history apart
from the next. Change it only when a new Telling begins.

## The one path: `inventory.apply`

Every item or currency change goes through `inventory.apply(changes, reason, { ref?, tx? })`
([`apps/server/src/inventory`](../../apps/server/src/inventory/inventory.ts)). Nothing else touches
the item tables.

- **changes**: `{ kindledId, itemId, place, delta }[]`, positive gives, negative takes. A change set
  may span several Kindleds (a trade); each (Kindled, item, place) appears at most once in it (merge
  the deltas; the same item in two places is two changes).
- **reason**: one of `InventoryReason` in shared code: `grant`, `gather`, `harvest`, `feed-writ`,
  `craft`, `trade`, `admin`, `move`, `gift`, `name-plot`, `sow`, `build`, `kit`, `run`, `pickup`. `gather` is a station's yield credited into its basket when the
  holding settles ([holding.md](holding.md) §3): one row per settle, in the settle's transaction, with
  the ref `act:<kindled>:<started_at>:<credited>-<new total>` so a stretch's cycles are paid once.
  `gift` is what an NPC gives: Kesh's first sliver and the tide's, one `wild-sliver` into the pack
  ([holding.md](holding.md) §10), and his four `grey-seeds` (§11), in the holding request's transaction.
  `harvest` is a basket cycle's yield credited into its basket when the holding settles (§3's trickle), with
  the ref `cycle:<kindled>:<station>:<from ms>-<to ms>` so a stretch pays once. `name-plot` is the sealed
  gin a plot's rename costs, from the purse; `sow` the seed a new field takes, from the store first, then
  the pack (§11). `build` is an upgrade piece's cost leaving the store when it is built, and the same
  materials coming back (positive deltas) when it is taken down ([holding.md](holding.md) §12); a
  take-down whose refund doesn't fit the store is refused whole. `kit` is what a Kindled is given to start with
  (M2 Task 8): the weapons of `scaffold.json`'s `kit` (the Hookblade alone; GAME DESIGN) onto the rack, by the first
  holding request of a Kindled who owns no weapon, under the ref `kit:<kindledId>:<weaponId>` so racing requests and
  repeats give it once; behind `m2Scaffold`, since M3's wreck replaces it ([holding.md](holding.md) §14). `run` is a
  run's settle ("Runs" below): the consumables it used off the pack, the ones it found onto the pack and, for what no
  longer fits, the store, one set per run under the ref `run:<runId>`. `pickup` is a Pickup taken ("Pickups"
  below): what its definition gives, into the pack, in the Take's transaction with its claim, under the ref
  `pickup:<pickupId>:<kindledId>` (one per player) or `pickup:<pickupId>:<world>:<n>` (the n-th take of a counted one).
- **overfillStore** (optional): lets the store's stacks go past their limits for this set, the purse and
  the pack keeping theirs. Only for a refund that must land whatever the store holds: every piece of a
  plot taken down by a Ground-changing rename or the `plots:pieces --clear` CLI (nothing is ever
  destroyed), and a run's settle (a run always ends on the holding: nothing found is lost or refused). No route
  takes it from the client.
- **ref** (optional, at most 200 characters): an idempotency key, e.g. `trade:<id>` or
  `harvest:<station>:<cycle>`. A change set with a ref already in the ledger is not applied again:
  `apply` answers `duplicate: true` with the ledger rows of the first time, even when the two calls
  run at once. A refused set leaves its ref free. A ref names one change set; reusing it for a
  different one is a bug in the caller (the second is reported as a duplicate, not applied).
- **tx** (optional): a caller's transaction. The set then runs inside it as a savepoint, so an
  action and its items settle together (Task 3b): a refusal rolls back only the set's own work and
  the caller's transaction stays usable; the caller rolling back takes the items with it. Without
  `tx` the set runs in a transaction of its own.

One transaction:

1. Every affected Kindled's row is locked, in id order (`FOR NO KEY UPDATE`, so the inserts' foreign-key
   checks never wait on it). The pack's slot count spans rows a set doesn't touch, and rows another
   set is creating, so two sets on one Kindled never judge the pack at once.
2. Rows the set touches but that don't exist yet are created at 0 (`INSERT … ON CONFLICT DO
NOTHING`), so every affected row can be locked.
3. `SELECT … FOR UPDATE` locks every affected stack row **in one fixed order: Kindled id, item id,
   place, all `collate "C"`** (both sides of a trade alike). Two change sets over the same rows, such
   as a trade and its reverse or two moves, queue up instead of deadlocking.
4. The whole set is refused and nothing changes if any change would:
   - put a kind where it can't be: currency outside the purse, a weapon off the rack, anything else in
     either (`wrong-place`, judged before the transaction);
   - take a place below zero (`insufficient`);
   - put a purse balance past the item's `stackLimit`, a store stack past `storeLimit(kind)` or
     the `stackLimit`, or a second of a weapon on the rack (`stack-limit`). Like the pack's rule below, a limit
     judges only a change that adds to its place (#483): taking from a stack that is over its limit always goes,
     also when it stays over. A store stack gets over only by `overfillStore` (a refund, a run's settle), and the
     player must be able to take from it, 10 off 10,050 included; adding to it is refused until it is under;
   - add to a pack stack past the item's `stackLimit` (`stack-limit`, "Pack: Glowing Shell full (1)."; #456, GAME
     DESIGN, "The first Pickup": the stack limit holds in the pack too). The rule is the general one, the item's
     limit whatever it is; with today's data only a limit of 1 can be reached (a lore item: the Glowing Shell), since
     20 slots hold at most 1,000 of a material and 100 of a consumable against limits of 9,999, and Sparkglass is
     unlimited. It is judged on the locked stack row, so racing grants pass one at a time, and only for a change that
     adds to the pack: taking out of a pack that is somehow over always goes. Every way into the pack is held by it
     (a Take, a move from the store, a gift, a run's settle, `inv:grant`), because it is in `apply` and nowhere else;
   - take a pack over `packSlots`: the slots are counted over every stack in the pack with the new
     balances, and only a set whose pack gains is refused, so taking things out of a pack that is
     somehow over its slots always goes (`pack-full`).
     An unknown Kindled is `unknown-kindled`.
5. The balances are written and **one `item_ledger` row per change**: Kindled, item, place, delta,
   the balance of that place after it, reason, ref, the Telling, the time.

`apply` returns `{ ok: true, duplicate, entries }` or `{ ok: false, error, message, change }`. A
malformed call (unknown item, place or reason, a zero or fractional delta, an empty set, a repeated
Kindled + item + place) throws `InventoryInputError`: that is a bug in server code, not something a
player can cause.

**A move** (`moveItems` in `move.ts`) is one set with reason `move`: −n from one place and +n to
another, so the ledger shows both sides. The inventory module also reads: `holdings(kindledId)`
(every stack, quantity > 0, in items.json order then purse, pack, store, baskets by station),
`view(kindledId)` (the same by place, the API's shape, without the rack: the holding answers the weapons) and
`ledger(kindledId)` (the rows, oldest first); both take a caller's transaction to read what it sees (the holding's
take-all after its settle).

## Enforcing "nothing else touches item tables"

- The table objects live in `apps/server/src/inventory/tables.ts`, not `db/schema.ts`
  (`drizzle.config.ts` reads both). ESLint's `no-restricted-imports` refuses importing them from
  anywhere in `apps/server` outside `src/inventory/`, tests included.
- `apps/server/test/inventory-boundary.test.ts` also fails on raw SQL naming `items`, `item_stacks`
  or `item_ledger` outside the module. Its one exemption is `inventory-migration.test.ts`, which
  seeds the retired `items` table the way Task 2 did to check the migration below.
- The database itself refuses a negative balance, a zero delta or a negative balance-after (`CHECK`
  constraints), and a second row for the same Kindled, item and place (a unique index).

## Tables

`item_stacks` (id, kindled_id, item_id, place, quantity ≥ 0, updated_at; unique on kindled_id +
item_id + place) and `item_ledger` (id, kindled_id, item_id, place, delta ≠ 0, balance_after ≥ 0,
reason, ref, telling_id, created_at; unique on ref + kindled_id + item_id + place where ref is set).
Both cascade with the Kindled. Rows that reach 0 stay (the view leaves them out). Tier, rarity and
Virtue columns come later as new nullable columns (expand-only); `item_stacks` rows have their own id
so a wider unique key can be added beside the current one.

**The migration from Task 2** (`0003_inventory_places`): `items`, Task 2's one balance per Kindled
and item, can't hold one row per place (its unique key is Kindled + item), so `item_stacks` is a new
table and the migration copies `items` into it: currency (`sealed-gin`, the only currency item when it
was written) to the purse, everything else to the store. `item_ledger` gains a nullable `place`: old
rows keep null, meaning the Task 2 single balance; `balance_after` is now the balance of that place.
The ref index became (ref, Kindled, item, place), replacing Task 2's (ref, Kindled, item): the old one
would refuse a valid move (the same item in two places under one ref), so it is dropped rather than
kept. `items` is retired: no code reads or writes it, it stays in `tables.ts` marked retired so
`db:generate` doesn't emit a `DROP` (migrations are expand-only: staging rolls code back but not
migrations), and a later contract migration drops it. A rollback to Task 2's code would read the
stale `items` copy; acceptable on staging, which holds no real players.

## The API

In [`packages/shared/src/api.ts`](../../packages/shared/src/api.ts), like the routes in
[`accounts.md`](accounts.md): the Kindled comes from the session cookie only, never the request.

| Route                      | Body                             | Answer                                                                                                                   |
| -------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/inventory`       |                                  | `200` `{ purse, pack, store, baskets }` · `401` not-signed-in · `404` no-kindled                                         |
| `POST /api/inventory/move` | `{ itemId, from, to, quantity }` | `200` the new inventory · `400` bad-request · `409` pack-full / stack-limit / insufficient / wrong-place · `401` · `404` |
| `POST /api/inventory/slot` | `{ slot, itemId }` (`itemId` null clears) | `200` the new inventory · `400` bad-request (a slot past the count, an item that isn't a consumable the run knows) · `401` · `404` |
| `POST /api/run/start`      | `{ seed, weapon, encounter?, rooms? }` | `200` `{ runId, slots: [{ itemId, count }] }` · `400` bad-request (a weapon that can't fight; an encounter the tuning has not, or one whose room `rooms` leaves out; any encounter but the default while the server's encounter picker is off; `rooms` in production, or an unknown one) · `409` not-owned / not-taken (the weapon isn't the one taken from the rack, [holding.md](holding.md) §14) · `429` rate-limited (10 a minute per session) · `401` · `404` no-kindled |
| `POST /api/run/end`        | `{ runId, inputs }`              | `200` `{ status, ticks, hash, items: [{ itemId, used, found, pack, store, lost? }], inventory }` · `400` bad-request · `404` no-run · `409` run-too-fast · `429` rate-limited (20 a minute per session) · `401` |
| `GET /api/pickups`         |                                  | `200` `{ gone: [pickupId] }` · `401` · `404` no-kindled ("Pickups" below) |
| `POST /api/pickups/take`   | `{ pickupId }`                   | `200` `{ pickupId, itemId, quantity, gone, inventory }` · `400` bad-request · `404` no-pickup / no-kindled · `409` already-taken / pack-full ("Your pack is full.") / stack-limit · `429` rate-limited (30 a minute per session) · `401` |

`purse`, `pack` and `store` are lists of `{ itemId, quantity }` (quantity > 0, items.json order);
`baskets` is keyed by station id; `slots` is the consumable slots' choice, one entry per slot, an item id or null
("The consumable slots" below). The rack is not in the answer: `GET /api/holding` carries it as `rack`
([holding.md](holding.md) §14). A move is allowed between `pack` and `store` both ways, and from a
`basket:*` to `store` (the holding's take-all goes through the same change set, server-side, moving
only what fits: [holding.md](holding.md) §3); nothing else moves by this route, and the purse is
never a move target (`wrong-place`). The guard refuses unknown fields and non-positive or non-integer
quantities; nothing is clamped silently. The store is reachable only on the holding:
`canReachStore(kindled)` in `move.ts` returns true today, since M2 has no other place a Kindled can
be (a run always ends back on the holding); voyages (M3) make it real.

The move changed `GET /api/inventory`'s shape from Task 2's `{ items: [{ item, quantity }] }`, so
`PROTOCOL_VERSION` is 2. `slots` in the answer and the run routes (#204) made it 9; the protocol header and
`lost` on a run end's items (#342, "Runs" below) made it 10.

## The consumable slots

The two consumable slots (Q and F; `tuning.json` `consumables.slots`) are not a place: each is a choice the player
makes in the inventory, saved on the profile (`kindled.consumable_slots`, jsonb, one entry per slot, an item id or
null; migration 0011), and the items stay in the pack, counted once. A slot takes an item of kind `consumable` that
the run knows (a cap in `tuning.json` `consumables`; `isSlotItem` in `packages/shared/src/consumables.ts`); two slots
may name the same item. What a slot shows, and what the next run takes, is `fillSlots`: in slot order, up to the
slot's cap (`stackMax`, 5) of what the pack still has of its item. The inventory and the server use the same
function, so the count under Q is the count the run starts with. A consumable found in a run that no slot holds goes
into the first empty slot when the run settles, as the sim put it there.

## Runs

Engineering's run verification (`engineering.md`: the client uploads the input log, the server replays it before it
grants anything), for the consumables first. The sim never reads the inventory, and the client decides nothing
(`apps/server/src/runs/`):

- **Start** (`POST /api/run/start`). The server checks the weapon can fight (`isWeaponAvailable`), the encounter
  (EF-6, [combat.md](combat.md) §9: one of the shipped tuning's `run.encounters`; absent, the tuning's default
  `run.encounter`, the `cave`; any other is taken only while the server's encounter picker is on, `ENCOUNTER_PICKER`,
  a development and testing tool, #330: off, it is refused as `bad-request` whether the name exists or not) and
  the room names (playtests only, refused in production; default every template; an encounter that names a room
  needs it among them); then, under the Kindled's lock, that the
  weapon is the one taken from the rack ([holding.md](holding.md) §14 "The run takes the weapon taken"; `not-owned` /
  `not-taken`, 409: no run recorded and an open run left open; the one write a refused start may make is the kit,
  given first to a Kindled who owns no weapon, which is due anyway and given once by its ref); then it fills the slots from the pack (`fillSlots`) and stores the run
  (`runs`: seed, weapon, rooms, the slots as filled, `started_at`; migration 0011; the encounter, null for the
  default, migration 0013). The end's replay plays the server's tuning with that encounter (`tuningFor`). The answer's `slots` become the
  run config's `items` (`runItems`), on the client and in the server's replay alike. Nothing moves: the Rations stay
  in the pack. A start the server refuses, whatever the reason (the rack, the encounter picker turned off under an
  open page, the rate limit, a session that ended), keeps the player on the start screen with the server's line, and
  no run plays (GAME DESIGN, Controls → Menu screens; #351). Only a start the server never answered (`unreachable`)
  still plays, on its own with empty slots, settles nothing, and its results screen says "Not counted: …" with the
  reason (#333; `beginOutcome`, `notCountedLine` in `apps/client/src/game/serverRun.ts`), never only in the
  console. Signed out there is no start to ask for: the run plays on its own and its results screen says nothing
  about counting (playtests and screenshots only; the game's own screens send a signed-out player to the account
  screen). A run of the Kindled still open (never ended: a closed tab) is closed as `abandoned` and settles
  nothing; its end answers `no-run`.
- **End** (`POST /api/run/end`). The client sends the whole input log (at most `RUN_MAX_TICKS`, 20 minutes; the body
  limit fits it) when the run ends or when the player leaves it (the gear, a new run). A run that reaches the cap
  sends its log then (`logToSend` in `apps/client/src/game/serverRun.ts`), and it settles as `left` at the cap: the
  sim has no clean mid-run end, so the run plays on and what comes after counts for nothing; the banner says "TIME ·
  ONLY THE FIRST 20 MINUTES COUNT". A refused end shows on the results screen ("Not counted: …"), never only in the
  console.
- **Pace.** A log longer than the server's clock allows since the run's start is refused (`run-too-fast`, 409; the
  run stays open): ticks / 60 at most elapsed × 1.25 + 1 s (`runPaceOk`, `RUN_PACE_FACTOR`, `RUN_PACE_SLACK_MS`).
  Both times are the server's, and the client's sim never runs ahead of real time (at most 250 ms a frame; slow-mo
  only shortens a log), so a played run always fits; a script looping start → a log to the first chest → end at once
  does not. Playtests outside production skip it (`playtestRuns`, `Config.playtestRuns`: everywhere but
  `NODE_ENV=production`), with `rooms`, so the smoke and the screenshot tools work at `setSpeed(5)`.
- **Cost and limits.** The replay runs on the server's one event loop: about 10 µs a tick, so a 20-minute log holds it
  for about 0.7 s (more with a crowded room). The run routes are rate-limited per session (the cookie's token, not the
  address): 10 starts and 20 ends a minute (`DEFAULT_RATE_LIMITS`). The pace and the limits bound the work a script
  can make the server do; what a loop of short runs can take is bounded by the two rules below (a left run's finds,
  the per-tide cap).
- **Settle.** The server replays the log from what it stored, with its own tuning and rooms (never the client's;
  live F2 edits are not replayed), and reads the slots at the end and every chest's `chestOpened` event (`count` into
  the slots, `found` what it held, the rest having waited in the run's loot; `roomCleared`, whether its room was Calm,
  fully cleared, at the opening tick). Per consumable (`apps/server/src/runs/settle.ts`):
  - used = start + taken − end, `taken` counting every chest;
  - **found counts by outcome** (GAME DESIGN, The Ration, "Into a run and out of it"; `keepsFinds`): a cleared run
    keeps every chest's finds; a **death** none of them (below); a **left** run only those of chests opened with
    `roomCleared`, so leaving right after the first chest of a room still fighting gains nothing. An abandoned run is never replayed and
    settles nothing;
  - **the per-tide cap** (GAME DESIGN, "Found"; `capFinds`): found is credited only up to what is left of the
    item's `foundPerTide` (`inventory.json` `consumables.ration.foundPerTide`, 5; `foundPerTide()` in
    `packages/shared/src/places.ts`) after the finds credited by the Kindled's runs settled in the running tide. The
    tide is the holding's (`tideIndex` of the settle's time, `packages/shared/src/tide.ts`, the full of the tide in
    `data/tide.json`, the same tide as Kesh's sliver). Each settled run stores its tide (`runs.tide`, migration 0012)
    and its credited finds (`result.items[].found`); the cap sums those. Chests past the cap still open in the run
    and show their float; the surplus is not added;
  - **the pack's net change** is credited found − max(0, used − U), U being every uncredited find (every find on a
    death, chests opened while their room fought on a left run, plus finds over the per-tide cap on any run; `netChange`, GAME DESIGN's
    ruling of 2026-12-09): a Ration found and eaten in the run costs the pack nothing whether or not it was credited,
    and only the Rations used beyond the uncredited finds come off the pack. The same in every outcome that settles
    (cleared, dead, left);
  - **lost** is U itself, whole (`lostOf`; GAME DESIGN, The Ration, "What the results screen says", #342):
    everything the run's chests held less the credited finds. The Rations eaten do not lessen it: they offset what
    the pack loses, not what was lost (bring 5, eat 2, open a chest of 3, die: the pack loses 0, used 2, lost 3).
    It is a number the server reports; no item moves for it and the ledger has no row for it.

  One `inventory.apply` (reason `run`, ref `run:<runId>`, in the end's transaction with `overfillStore`) puts a gain
  into the pack while it has slots and the rest into the store (past its 999 if need be: the design says a run's end
  loses and refuses nothing, so the store's cap does not bound a run's settle; the per-tide cap bounds how fast finds
  arrive), and takes a loss off the pack, then the store if the pack no longer has them (moved during the run), never
  below zero. The answer is the replay's status (`cleared`, `dead`, or `left` before either), ticks and state hash
  (the client's own hash for the same log: the smoke compares them), what was settled (`items[].found` is the
  credited number, `items[].lost` the finds not credited), and the inventory. A second end answers the stored result
  and changes nothing. **An end sent twice** (#535): the client sends a run's end a second time, once, when the
  first is never answered (`endAnswer` in `serverRun.ts`; [accounts.md](accounts.md) "A request that is never
  answered"). Whatever the first did, the second is safe: the end's transaction locks the Kindled and then the
  run's row, so two ends of one run go one after another, also when both are with the server at once; the first
  to get there settles (one `inventory.apply`, one ledger row under `run:<runId>`), every other finds `ended_at`
  set and answers the stored result with the inventory as it is, without replaying its log (so whatever log it
  carries, and at whatever time or tide, nothing moves and the run's row is not written). The finds count once
  toward the per-tide cap. A first end that was rolled back or never arrived leaves the run open, and the second
  is then simply the end. A first end refused `run-too-fast` leaves it open too; the second is judged against
  the clock as it is by then, which is the rule itself. No start can come between the two (one turn of the client's
  queue), so the run is not closed as abandoned under the retry. The results screen shows `RATIONS  USED 2  FOUND 1  LOST 2  TO STORE 1` under the panel, parts
  in that order, each only when not 0 and the line only when one is (`rationLine`): FOUND is the credited number,
  LOST the finds not credited, so a death with 3 finds and 1 eaten reads `RATIONS  USED 1  LOST 3` and a death with
  its finds untouched `RATIONS  LOST 3`. LOST is drawn like the other parts (the same coloured number and shadow).
  - **`lost` and older pages.** `lost` was added to the answer (#342), and the client's guard refuses fields it does
    not know, so the server sends it only to a client that names protocol 10 or later in the protocol header
    (`itemsFor`, `RUN_LOST_PROTOCOL`; [accounts.md](accounts.md) "The protocol header"). A page loaded before the
    deploy gets the answer it was built for and shows the line without LOST. The field is optional in the type and
    the guard: a server rolled back to before it, and the stored result of a run settled before it, send none, and
    the client shows no LOST part. The stored result (`runs.result`) keeps `lost` beside the rest; the per-tide cap
    still sums `found` only.
- **Death costs the Rations found in the run** (David, 2026-12-11, #209; GAME DESIGN, Preparation and death and The
  Ration). "Found" is what the run's chests spilled, eaten or still in the run's loot: on a death none is credited
  (`keepsFinds` answers false for `dead`), so none reaches the pack or the store, `items[].found` is 0,
  `items[].lost` is all of them, and the results line has no FOUND part and a LOST part, no slot is assigned from
  them, and they do not count toward the per-tide cap. They
  are lost whole (not halved like the wild glass, and they do not sink into a haze-bank). The pack's net change is
  the rule above with every find in U: −max(0, used − found in the run), so only Rations brought and eaten are taken,
  and the ones carried in and not eaten stay in the pack. There is no number for it in the data: the rule is all or
  nothing. (An abandoned run costs the same finds and spares the eaten Rations a death takes; accepted by GAME
  DESIGN.)
- Signed out (screenshots, the M1 run) there is no server run: the run plays with empty slots and settles nothing.
- Not yet: Sparkglass and other loot still settle nowhere. (The weapon is checked: a start takes only the weapon
  taken from the rack, #272, the Start bullet above.)

## Pickups

The server path of a Pickup's Take (#262, `docs/tasks/content-pipeline.md` CP5; Game design → Interactables, "Why
Take is its own type" and "Claims and what the player sees"). The definitions and placements are data
([content.md](content.md) "Interactables"); the data decides nothing of value, and neither does the client
(`apps/server/src/pickups/pickups.ts`).

- **The press** is `POST /api/pickups/take` with `{ pickupId }`: a definition's id of `interactables.json` and nothing
  else (`isPickupTakeRequest`: exactly that field, kebab-case, at most `MAX_INTERACTABLE_ID_LENGTH`, 64). The item, the
  quantity and who may take it are looked up by the server (`pickupDef`), never read from the request; the Kindled comes
  from the session cookie. A malformed body is `bad-request`; an id that names no pickup (unknown, or a thing of
  another type) is `no-pickup`. Neither writes anything.
- **Where the Kindled is.** A pickup stands in a room template, and a Kindled is in one only during a run. So a Take
  needs an open run of the Kindled (started, not ended or abandoned) whose rooms include a room the definition is
  placed in (`roomsPlayed`, `placedIn`: an encounter that names a template for every one of its rooms plays those and
  no other; any other encounter may draw any template of the run's, which is every template unless a playtest named
  some). No open run, a run without that
  room, or a definition placed nowhere: `no-pickup`. **Not checked:** where in the room the player stands and whether
  the room is Calm when the press comes. The run is client-simulated and replayed only at its end, so at the press the
  server has no position; the prompt's reach and Calm are the client's to hold to. What a false press can gain is
  exactly one share: the definition's `quantity`, once per Kindled and definition, ever for a `one-per-player` (the
  first Pickup: one item) and once per world for a counted one (#455). No number of presses gains more: a Kindled
  cannot empty a pool, and cannot take a `first-come` thing twice in one world.
- **The claim**, per definition id, never per placement (one definition may stand in several cells and rooms; taking
  it in one spends it everywhere):
  - `one-per-player`: one row of `pickup_claims` per Kindled and definition (`kindled_id`, `pickup_id`, `telling_id`,
    `taken_at`). Spent once, ever, and never given back: no code deletes a row, and a new Telling does not reopen it.
    It leaves only the taker's world; another Kindled takes their own.
  - `first-come` and `shared-pool`: one counter of `pickup_pools` per definition and **world** (`pickup_id`, `world`,
    `taken`), stopping at 1 or at the definition's `pool` (`poolLimit`). It is raised in one statement (`INSERT … ON
    CONFLICT DO UPDATE … WHERE taken < limit`), so racing presses count one at a time (held on a real Postgres by
    `pickups.postgres.test.ts`; PGlite has one connection and nothing races on it). Every Kindled shares one world
    today, so the world is the Telling's id (`PickupsOptions.world`): a `first-come` thing is taken once per Telling
    by whoever is first. A shared space with worlds of its own (a party's Shard) passes its own key. **And one share
    per Kindled** (#455; Game design, "Claims and what the player sees"): one row of `pickup_pool_claims` per Kindled,
    definition and world (`kindled_id`, `pickup_id`, `world`, `taken_at`; migration 0015; its own table because
    `pickup_claims`' key has no world). A share is one take, a Kindled takes at most one of a definition per world,
    and the row is never given back, like `one-per-player`'s: a second press answers `already-taken` (409, the code
    the spent counter answers too) and does not touch the counter, whatever takes are left. No shipped definition
    uses these two claims yet.
- **One transaction.** Under the Kindled's lock (so one Kindled's presses are judged one after the other): the run and
  the placement, the claim (read for one-per-player; for a counted one the Kindled's share is read, then the counter
  raised), then `inventory.apply` with reason `pickup` inside the same transaction (`tx`), `quantity` of the item into
  the pack (currency into the purse), then the taker's row (`pickup_claims`, or `pickup_pool_claims`). A refused grant
  throws the whole transaction away, so **the claim is written only when the grant succeeds**: a counted take is given
  back and no share is kept, and the same Kindled takes it once the pack has room. The
  ledger ref (`pickupRef`, `pickupPoolRef`) makes the grant itself once-only: a one-per-player ref already in the
  ledger answers `already-taken` and grants nothing, whatever the claim table says.
- **A full pack** refuses the Take: `pack-full`, 409, with LORE's line "Your pack is full." (`interactables.json`
  `packFull`, a `hint` line; Lore §16.3). Nothing is written, the thing stands, and the same press takes it once a
  slot is free. **A pack that already holds all it may of the item** (its `stackLimit`: a second Glowing Shell, #456)
  refuses it the same way with the code `stack-limit` and the same line (GAME DESIGN: "unless LORE gives a closer
  one"); a counted take is given back with no share kept, and the press goes once the one carried is in the store. A pickup never overflows into the store: it is taken where the player stands, not on the holding.
- **The answer** is `{ pickupId, itemId, quantity, gone, inventory }`: `gone` says the thing has left this Kindled's
  world: always, since #455 (Game design: "When the press succeeds, the thing leaves the taker's world at once"; a
  `shared-pool` with takes left is gone for the Kindled that took its share and stands for the others), so the client
  takes it out of the room on the answer, with no animation to wait for. `GET /api/pickups` answers `{ gone }`, the
  pickups no longer in this Kindled's world (its spent one-per-player claims, the counted ones it took its share of in
  this world, and the counted ones run out), in the
  file's order: the client draws no thing and no prompt for them when it enters a room.
- **Limits.** 30 Takes a minute per session (`DEFAULT_RATE_LIMITS.pickupTake`).
- **A lore item** (the Glowing Shell's kind) has no rule of its own: in the pack it takes one slot each (`slotSize`
  lore 1); the store keeps one stack up to the item's `stackLimit` (no `storeLimit` for the kind), and it moves
  between the pack and the store like a material, one at a time: the pack refuses a second (`stack-limit`, "Places"
  and the one path's step 4; #456), whatever way it comes, so "one carried at a time" no longer rests on the
  one-per-player claim. The store's one and the pack's one are apart (the limit is per place), so a Kindled can own
  two: one stored, one carried.
- **Shipped state** (#376). `interactables.json` has one thing: the Glowing Shell (`glowing-shell`, a pickup of the
  item `glowing-shell`, quantity 1, `one-per-player`; LORE's tooltip, #358, GAME DESIGN's fields, #357), placed in the
  Shell Gallery at (16, 6). The cell is a stand-in (David, ticket #360): the row moves when the second cave's third
  room is drawn. The server grants it on a Take in any open run that has the Shell Gallery, once per Kindled
  (`pickups.test.ts` takes the shipped one), and the client sends that Take (next point).
- **The client's Take** (#377; `apps/client/src/game/pickupView.ts`, `render/placedPickups.ts`, `GameScene`). The
  client decides nothing: it reads what is gone, sends the intent and shows the answer.
  - **Only in a server run.** In a server run the scene asks `GET /api/pickups` on every room entered, the first
    included, until it has an answer (`GoneAsk`, #464): a question that gets no answer (the network, a 5xx) is asked
    again once, at once; if that fails too, the next room entered asks afresh; nothing is asked on a timer, and one
    question is on its way at a time. A refusal is not asked again at once (#483): the rate limit waits for the next
    room entered, and `401` or `404` (the session ended, no Kindled) ends the asking for the run. Until an answer is in, and for the whole run without a server run (signed out, or a run the server did not
    count: no Kindled whose world the thing stands in, no open run for a Take), nothing of a pickup shows: no thing,
    no bare cell, no prompt. So no prompt is ever shown that the server would not answer.
  - **A prompt only where a press does something** (#464): the scene has one handler per interactable type
    (`presses`; the Take for `pickup`, none for the other six yet), and a thing whose type has none never prompts
    (`promptable`).
  - **Standing** (not in `gone`): the sheet `prop-<definition id>` (`pickupSheetName`), its origin on the centre of
    the placement's cell, `idle` on the client clock, y-sorted with the bodies like a chest, with the prop rule's
    shadow (readability.md §2f). Within the prompt's reach in Calm, while the server's run is open (not after its log
    was sent), the `TAKE` prompt shows over it and LORE's tooltip over the prompt, in a plain panel (body font,
    wrapped at 168 UI px, kept inside the view). The thing has no collision: the sim does not know it.
  - **The press** is the sim's `interact` event (Calm only, part of the input log like any press; the sim does
    nothing with it): the client sends `POST /api/pickups/take` for the prompted pickup. One Take of a definition is
    on its way at a time.
  - **Granted:** the float `+<quantity> <ITEM NAME>` (the item's `name` of `items.json` in capitals; dark ink,
    `worldWord()`, no colour and no drop shadow, 900 ms, leaving by `blinkOut`: `readability.md` §2f point 7, #475)
    rises from the cell; when the answer says `gone`,
    the thing is its bare cell from that frame.
  - **Bare** (in `gone`, from `GET /api/pickups` or a Take's answer): `prop-<definition id>-bare` on the same point,
    in the floor (`DEPTH.bareCell`: under the decals, the shadows and every body), no shadow, no prompt, no tooltip.
  - **`pack-full`:** the answer's line ("Your pack is full.", LORE's `packFull`) shows in the tooltip's place over the
    thing, in the hint colour, for the toasts' hold (`toastMs`), then goes in one frame; on every refused press, one
    line at a time (a new one replaces it and starts its hold afresh). The thing stands, the prompt stays, no float
    and no flash. A `stack-limit` refusal shows the same line (Game design, "The first Pickup").
  - **`already-taken`:** the bare cell, quietly. **`no-pickup`:** the thing leaves the room with no bare cell,
    quietly. Anything else (the rate limit, no answer, a session that ended): it stands and can be pressed again.
  - `window.__iot.placed()` says what is drawn (the look, the sheet, the frame, the shadow), the prompt's word and
    the tip's text; `tools/screenshots-377.mjs` plays it in the shipped room (`docs/screenshots/377/`).
  - **In the smoke** (`tools/e2e-smoke.mjs`, #464): a signed-in run kept to the Shell's room, on a seed of its own.
    The autopilot clears the room, a scripted input in the run's record walks to the Shell, the `TAKE` prompt and
    the tooltip show, one press takes it; the bare cell and the float show, the pack holds the item,
    `GET /api/pickups` lists it, the run replays to its hash in the browser and on the server, and a second run
    shows the bare cell with no prompt. The Take run's first `GET /api/pickups` is made to fail (aborted in the
    browser, #483), so the Shell shows there only because the client asks again; its hash also follows the first
    run's result, since its item slots are filled from the Rations that run left in the pack. The refusals (a full pack, a spent claim) answer 4xx, which the smoke
    treats as a failure, so they stay with the unit tests and `screenshots-377.mjs`.
- **Not yet:** the carrier's
  slow-down and halved i-frames, and the Shell sinking into the haze-bank when the carrier dies (Game design,
  "Carrying a Glowing Shell out whole"): a Take grants into the pack at once, so today a death after it costs
  nothing. GAME DESIGN ruled (#378) that the scripted first Shell is exempt from those three; they ship with the
  Husk lifted whole.

## Granting items for playtests

No player can grant items. OPERATIONS can, on the host, with the CLI; it goes through
`inventory.apply` with reason `admin` like any other change, so it is in the ledger:

```sh
# Dev (uses DATABASE_URL, or PGLITE_DIR; not an in-memory PGlite the server holds):
pnpm --filter @iot/server inv:grant <username> <item> <qty> [place]
pnpm --filter @iot/server inv:grant mira sealed-gin 120           # the purse (currency's default)
pnpm --filter @iot/server inv:grant mira black-stone 30           # the store (everything else's default)
pnpm --filter @iot/server inv:grant mira black-stone -30 pack     # a negative qty takes away, here from the pack
pnpm --filter @iot/server inv:grant mira pale-grain 9 basket:field
pnpm --filter @iot/server inv:grant mira sling 1                  # the rack (a weapon's default; it can hang nowhere else)

# Staging (the server container; see DEPLOY.md for c()):
cd /opt/islands
c exec server node dist/inventory/grant-cli.js mira sealed-gin 120
```

It prints the new balance and ledger row, or why it was refused (unknown username, item or place, no
Kindled yet, not enough to take, the wrong place for the kind, past a limit, the pack full), with a
non-zero exit code.

## The client

The inventory screen (`apps/client/src/scenes/InventoryScene.ts`; its layout logic, tested in node,
in `apps/client/src/game/inventoryView.ts`) opens with I on the keyboard, the Touchpad or Select on a pad (button 8: View on an Xbox pad, which has
no Touchpad; all the `inventory` binding in `controls.json`, [controls.md](controls.md) §2), the start screen's
**INVENTORY** button (Square on the pad); Esc, Circle, I or the pad's binding closes it, and the footer draws the
pad's family's button beside Circle (the Touchpad on a DualSense, View on an Xbox pad; #575). The look is ART's M2 UI kit
([`docs/design-system/m2-ui-kit.md`](../design-system/m2-ui-kit.md)), the layout logic unchanged by it: the panes
are `panel()`, and every cell is the kit's slot (#248, gap G8; `itemSlot` in `render/ui.ts` at 24 px, the slot the
HUD's consumable slots and the rack panel draw; `cellSlot` in `inventoryView.ts`): lit while it holds a stack
(a hollow-dusk frame round a hollow-below inside), sunken when empty (a hollow-below frame round hollow-deep), its
frame in `ui-focus` under the pointer or the focus. Each cell draws the item's
16 px icon from ART's `item-icons` sheet (#77), centred in the 24 px cell, and falls back to the item's
initials for an item the sheet lacks; its count stands bottom right inside the frame, in ink on an outline-coloured
backing over the icon, as the consumable slots draw theirs.

- **Two panes**: the **pack**, a 5 × 4 grid of its derived slots (`packSlots`, the server's order),
  each cell an icon placeholder and its count, titled with the slots used; the **store**, a scrolling
  grid of the same cells (the store's stacks split a pack slot's worth each, so a cell always fits one
  slot). The mouse wheel scrolls it; the focus scrolls it too.
- **Tabs** filter both panes: all, materials, Sparkglass, consumables, lore objects (empty kinds show
  empty), and **Words** (M2 Task 5): one panel in the panes' room, a row per known tile with its letters
  from the letter sheet, "adamah · tilled ground" and "Ground · Earth", the hovered or focused row lit, LORE's
  card text in its tooltip with LORE's "A word, not an item. Once learned, it's yours for good."; empty, "No words
  yet. Out here, they're given or found." (LORE 2026-10-18); nothing moves from it. A tab hides the other kinds' pack
  slots but they still take their room.
- **The header** shows the purse (gin) and the Sparkglass totals across the pack and the store: wild
  slivers, humming glass, deep glass.
- **SORT** (#245; GAME DESIGN, M2 screens → Inventory, UI kit gap G3): a button at the right end of the tab row
  orders both panes **by kind, then name** (`sortEntries`): kinds in the tabs' order (materials, Sparkglass,
  consumables, lore objects), names case-insensitive, ties by id; an item this build doesn't know sorts with the
  materials, as its tab does. A click or a tap, **R** on the keyboard, **R3** on the pad (not Triangle, which toggles a
  consumable's slot here). R is also the build's `rotate`, which is allowed: the holding pauses under the inventory
  (its build ghost closed first), so only the screen's own keys and the window-level F2 / F3 can fire. It is a toggle: on, "KIND, NAME" sits muted beside it and the panes stay sorted as items
  come and go; off, they keep the server's order (items.json's). It changes only the drawing order: the pack has no
  slot positions on the server (its slots are derived), and a move names an item and a quantity, never a cell, so the
  server is never asked. The choice is remembered on the device (`localStorage` `iot.inventory.sort`, like the pad
  preset), not on the profile (MAIN 2026-12-09). Hidden on the Words tab.
- **The two consumable slots** (Q / F, the `item1` and `item2` bindings) sit under the pack, drawn as the
  HUD draws them: the icon and the count the next run takes (`slotViews`), sunken when unassigned or when the pack
  has none. A click or a tap on a slot cycles it through the consumables held (pack or store) and back to empty
  (`cycleSlot`); Q or F on the hovered or focused cell puts that consumable in the slot, or takes it out when it is
  already there (`keyAssign`); Triangle on the pad toggles the focused consumable (out of the slot holding it, else
  into the first empty one; `toggleAssign`). Each is a `POST /api/inventory/slot`, redrawn from the answer.
- **Moving items** goes to the other pane: mouse, click moves the cell's stack, right-click moves one,
  drag to the other pane moves the stack; pad, Cross moves the stack, Square moves one, the D-pad or
  the left stick moves the focus, L1/R1 switch tabs; touch, tap moves the stack, long-press moves one;
  keyboard, the arrows or WASD move the focus, Enter moves the stack, Tab switches tabs, R sorts. Every move is
  a `POST /api/inventory/move`; the screen redraws from the answer, never optimistically, and takes no
  other move while one is in flight. A refusal shows its reason in one line, right-aligned in the
  header row of the pane the move went to (the store's limit in the store's header; over the holding a full pack is
  the "Pack full." toast instead, [holding.md](holding.md) §13; the start screen's inventory keeps the line in the pack's
  header): it blinks twice, holds for 2 s, then disappears in one frame, never a fade
  (`refusalVisible` in `inventoryView.ts`, on `blinkOut()`'s rule).
- **Focus.** Only the pane the keys or the pad act on has the lit (`ui-focus`) rim; the other keeps
  the plain panel frame, and with the mouse alone neither is lit. The focused cell keeps its own frame.
  The store's page counter sits right-aligned in its header row, with the page glyphs (D-pad up and
  down, or W and S) on either side; the Q / F key glyphs sit centred under their slots, as the HUD
  shows its key hints.
- **The tooltip** (hover with the mouse, focus on the pad) takes no input: the name, the kind line
  (`Material · Mining`, or just the kind), the card text muted under a 1 px divider, the count in
  this pane, then for a consumable its number line from `tuning.json`'s `consumables.<id>` (the
  Ration's "Heals 30% of your health over 5 s": `healFraction` as a whole percent, rounded as the sim's
  permille, and `durationMs` in seconds; read from the live tuning, so an F2 edit shows; never a number
  in the code; `effectLine`), and last "From: " and the item's `from` (#271; every item has one since #290), wrapped like the card text.
- **Nothing can be destroyed**: there is no delete or drop anywhere.

## Testing

`packages/shared/test/places.test.ts`: the `inventory.json` validator, the place guard, derived pack
slots (split stacks, the 20-slot edge), `canMove` and the API guards; `items.test.ts`: the texts
against `DRAWABLE_CHARS` and the banned-name matcher. `apps/server/test/inventory.test.ts` runs on
in-memory PGlite: changes and ledger rows by place, each refusal (the pack's stack limit among them: a second Glowing
Shell by a grant and by a move), an overfilled store stack that still gives (#483), moves both ways and from a basket,
the ledger rows of a move, refs with places, `apply` inside a caller's transaction, a trade, the API's
guards and error codes, and the CLI with and without a place; `inventory-migration.test.ts` migrates
to 0002, seeds Task 2's rows and checks 0003 copies them into the right places. PGlite is one
connection and runs transactions one after another, so it can't show the row locks at work.
`apps/server/test/inventory.postgres.test.ts` runs the races on a real Postgres: credits racing on a
row that doesn't exist yet, debits racing past zero, trades racing their reverses, moves racing
between the pack and the store (no deadlock, totals kept, every balance chain unbroken), two moves
racing for the pack's last slots (exactly one wins), grants of a stack-limit-1 item racing into the pack (exactly one
wins) and one ref sent many times at once. It needs
`TEST_DATABASE_URL`, a throwaway database whose name contains `test` (it is wiped): CI's `check` job
has a Postgres service for it and fails without it; `scripts/cloud-setup.sh` creates `game_test` for
Claude Code on the web; elsewhere the suite only runs when the variable is set.

**The overfilled store stack has no browser check, and needs none (#483, closed in #511).** The rule ("taking from a
stack over its limit always goes") is one comparison in `apply`, and the test above holds it there, both as a bare
change and as the move the inventory screen sends (`moveItems`). The browser adds nothing to judge: the client never
compares a count with a limit (`canMove` only knows which places a move may join), so a click on an overfilled stack
sends the same `POST /api/inventory/move` as on any other. What a browser run would show beyond the test is only that
the screen draws a count above the limit, which is the same drawing as any count. A stack does get over its limit in
real play, but only through the two `overfillStore` callers, and neither is near: a run's settle sending found
Rations past a store already holding 999 (at 5 found a tide, 200 tides of never eating one), and a Ground-changing
rename refunding its pieces into a store already holding 9,999 of a material. If a later change gives the client a
limit of its own to judge, or shows a stack over its limit differently, that change brings the browser check, and it
can be made with what exists: `inv:grant <user> ration 999` into the store and 20 slots of anything into the pack
(`inv:grant` itself refuses to go past a limit, so it cannot overfill), one real run that the autopilot clears with
a chest's Rations found (a death credits none; `tools/screenshots-366.mjs` shows how a script plays to a chest), so
the settle sends them to the store, 1,000 or more; then free a pack slot and click the Ration stack in the store on
the inventory screen: the move must go and the store must still read over 999. It needs the dev stack on a database
the CLI reaches.

`apps/client/src/game/inventoryView.test.ts` covers the screen's layout logic: the pack slots from an
inventory answer, the tab filters, the header, the tooltip lines, the grid navigation, the consumable slots and SORT
(the order in both panes and per tab, independent of the answer's order, its memory, its key and button clear of the
screen's others: every keyboard binding in `controls.json` sorted into the screen's own, the window-level ones and
the paused or stopped scene's under it, so a new binding has to be placed; every preset's inventory button).
`apps/server/test/runs.test.ts` plays runs with the sim as the client would and checks the server's replay: the slot
API, a fresh account's chest Rations landing in the pack and the first slot, a used Ration leaving the pack after the
run, a second end changing nothing (also two at once, with another log, in a later tide; `runs.postgres.test.ts` races eight on a real Postgres, #535), a full pack sending the found ones to the store, death losing the found ones and taking only those brought and eaten, an abandoned
run, the refusals, and the settle arithmetic on its own; `packages/sim/test/slots.test.ts` is the replay test for the
slots in the run config. `apps/server/test/pickups.test.ts` runs the Take on fixture definitions placed in the shipped rooms (and, last, on the shipped Glowing Shell): the grant and its
ledger row and claim, the second Take refused (in a later run too), another Kindled taking their own, the full pack
(LORE's line, no claim, no row, then taken once a slot is free), a malformed body, an unknown, non-pickup or unplaced
id, a Kindled with no run or a run without the room, `first-come`, a `shared-pool` (its take given back on a refusal,
empty after `pool` takes, the taker's second press refused with a take left), a second stack-limit-1 item refused with LORE's line until the first is stored (#456), worlds apart (the share too), the ref holding with the claim row gone, and one share per Kindled (#455) with every press sent at once: a pool of 3 and one Kindled pressing 30 times takes one; six Kindled pressing five times each take exactly 3, each once; a `first-come` goes to one; a full pack among them keeps no share, no row and no take; each time the counter, the shares and the ledger's refs agree. `pickups.postgres.test.ts` sends the same races over real connections. The rack's rules
(`wrong-place` off it and on it, `stack-limit` for a second weapon, the view without weapons) run in
`apps/server/test/rack.test.ts` ([holding.md](holding.md) §14).
`tools/screenshots-m2-3a.mjs` is the end-to-end run (`docs/screenshots/m2-3a`).
