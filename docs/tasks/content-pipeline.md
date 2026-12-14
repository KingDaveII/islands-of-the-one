# Task: the content pipeline (data formats and validation for design output)

Roadmap, M1 tasks: "Content pipeline: data formats and validation for items, scenes and interactables, script text and room templates, so design output becomes data instead of prompts" (issue #151). More content is on its way: LORE's guestbook pools and the Youth's twelve entries (Lore §14.30, §15.10; #253), the Ration (#204), the first interactable (the Glowing Shell pickup, `apps/client/src/game/interact.ts`), and the rest of LORE's thirty words. Today every one of them arrives as prose in the book and a lead-dev session copies it into JSON or into a TypeScript constant by hand. This task gives each kind of content one data format, one validator and one command that says what is wrong in words a design role can act on, so the design roles' output becomes data without hand edits and a bad edit fails `pnpm check` with a clear line rather than at run time.

This file is the brief for the whole pipeline. The work is split into four tasks (CP1 to CP4 below; CP5, the first Pickup's server path, came after and is written up under them), each one session or less, each with its own branch and PR. A session takes one of them, re-reads this file before it declares the task done, and leaves the others alone.

Read these first, for every CP task:

- CLAUDE.md (data and balance, the text rules, determinism, the banned names, the safe-letters filter);
- `docs/design/glossary.md`, `docs/design/inventory.md` (Items), `docs/design/holding.md` §1 (the layout data) and §10 (Kesh), `docs/design/controls.md` (the interact prompt), `docs/design/letters.md`;
- `packages/shared/src/items.ts`, `words.ts`, `kesh.ts`, `holding.ts`, `pieces.ts`, `places.ts`, `rooms.ts`, `data.ts`, `away.ts`, `fonts.ts` (`DRAWABLE_CHARS`, `isDrawable`), `safe-letters.ts`, and their tests in `packages/shared/test/`;
- Game design → Places and interactables (the seven interactable types, and why Take is its own type) and → Holding & village → Visits (guestbook entries and their length rule).

## What exists (inventory, 2026-12-09)

Every data file lives in `packages/shared/data/` and is imported by one module in `packages/shared/src/`. The pattern most files already follow is the one this pipeline keeps: a pure `validateXData(data, refs)` that returns `{ ok: true, data }` or `{ ok: false, problems: string[] }` listing every problem (not just the first), a loader that calls it at import and throws `data/x.json:\n<problems>`, and a test that fails on the shipped file and on hand-made bad fixtures.

| File | Module | Validated | What the validator checks today | Gaps |
| --- | --- | --- | --- | --- |
| `items.json` | `items.ts` `validateItemsData` | yes, on load | kebab id, unique, unknown fields, drawable name/plural/description, lowercase plural, retired words, kind, stackLimit, skill, a weapon's roster entry and kit | no check that a non-weapon item has its icon cell (that lives in `sheets.test.ts`, and its message doesn't say who adds the cell) |
| `words.json` | `words.ts` `validateWordsData` | yes | kebab id, base Old Letters through the strict safe-letters filter, drawable say/meaning/card, slot, element, a Ground's plot kind, a Virtue's effect and epithet | none for its shape; 2 of LORE's 30 words |
| `kesh.json` | `kesh.ts` `validateKeshData` | yes | speakers, drawable text (names the characters the fonts lack, "don't change the text; flag it"), tosses, line conditions, gift item and word ids | its line parser is private to Kesh; the next speaker or scene would copy it |
| `stations.json`, `holding.json` | `holding.ts` | yes | stations, plot kinds, the layout's placement rules (`holdingLayoutProblems`) | none |
| `pieces.json` | `pieces.ts` | yes | pieces, costs, footprints | none |
| `inventory.json` | `places.ts` | yes | pack slots, slot sizes, store limits | none |
| `creation.json` | `creation.ts` `creationProblems` | yes (different return shape) | the screens, tones, the Name rules | returns `string[]`, not the `{ ok, problems }` shape |
| `writ.json`, `tide.json`, `sigil.json`, `scaffold.json`, `skills.json` | their modules | yes | numbers and shapes | `skills.json` throws one fixed message |
| `rooms.json` | `data.ts` (typed by `typeof` only), `rooms.ts` | **no** | only the chest clearance rule, in a test (`chestClearanceProblems`); `tiles.ts` adds `doorlessProblems` for the art pipeline | no legend check, no size or border check, no count of P/S/D, no reachability, no unique names; the sim pads ragged rows with walls silently (`roomFromTemplate`) |
| `tuning.json`, `controls.json` | `data.ts` (typed only) | no | the F2 panel exports exactly this shape; TypeScript checks the shape of the shipped file | not content: numbers MAIN commits from playtests. Out of scope |
| `palette.json` | `sprites.ts` | no | ART's tokens | ART's file. Out of scope |
| `names.json`, `telling.json`, `safe-letters.json` | their modules | partly | | out of scope (one value each, or the filter itself) |

Script text that is **not** data today: the away card, sleep and toast lines (`AWAY_TEXT`, `SLEEP_TEXT`, `TOAST_TEXT` in `packages/shared/src/away.ts`, some of them functions that build a line from counts), the plot and build lines in `plots.ts` and `pieces.ts`, the rack's in `rack.ts`, and a few client lines (`game/tapAgain.ts`, `game/orientation.ts`). Interactables: `interact.ts` has the prompt logic and an empty `interactables()`; the holding's things (stations, plots, the store, the rack, the post, Kesh's rock) are placed by `holding.json` and are already validated. The repo-wide banned-names test (`packages/shared/test/names.test.ts`) already covers every data file, and every Old Letters field goes through the safe-letters filter where it is read.

So the pipeline is mostly there for items, words, Kesh, the holding and pieces. What is missing: one place that lists every content file and its validator, a command a design role can run, room templates validated as data, a shared format for script lines (with slots, for lines built from counts and names), a format for interactables, and the guestbook's pools.

## Decisions (MAIN)

### 1. JSON in `packages/shared/data`, checked by hand-written validators

- Content stays JSON in `packages/shared/data/`, one file per kind (or one directory, for script lines), with its `$comment` saying what each field is. No YAML, no JSON Schema library: `packages/shared` has no runtime dependencies, and the validators already check things a schema can't (a Ground's plot kind exists, letters pass the filter, the fonts can draw the text, a room is reachable).
- Every content file has exactly one validator of the shape `validateXData(data: unknown, refs) => { ok: true; data } | { ok: false; problems: string[] }`, pure, listing every problem. Cross-file references (an item id, a word id, a plot kind) come in through `refs`, so a test can feed fixtures. The loader throws on a bad shipped file, as today.
- Ids are kebab-case, unique in their file, and permanent once shipped (the database or the ledger may store them). A rename is a migration, never a data edit.

### 2. One registry and one command

- `packages/shared/src/content.ts` exports `CONTENT_FILES`: every file in `data/` with its validator, or marked out of scope with the reason (the table above). A test fails when a file in `data/` (or `data/script/`) is not in the registry, so no new file goes unvalidated.
- `pnpm content:check [file…]` (a root script running `packages/shared`'s CLI through `tsx --conditions=source`) validates every registered file against the files on disk, prints every problem grouped by file, and exits non-zero on any. It also runs inside `pnpm check` through the tests, so it adds no new gate; it exists so a design role can check its edit without reading a Vitest trace.
- **The message format**, one line per problem: `<file> <path> (<id>): <what is wrong>; <what to do>`. For example: `items.json items[9] (ration): no 16 px cell "ration" in item-icons; ART adds it (art-director)`, or `script/away.json lines.writDark: the fonts can't draw "—"; don't change the text, flag it to LORE`. A problem names the owner when the fix is another role's (an icon is ART's, a layout GAME DESIGN's, a line LORE's). Validators never change the text, and never "fix" a layout.
- Shared helpers in `packages/shared/src/content-checks.ts` for the checks every file repeats: unknown fields, kebab id and uniqueness, drawable text (listing the missing characters), retired words, Old Letters through `isSafe` (strict for anything generated or tile-like), a known id from `refs`, and a length cap. Existing validators move onto them only where the change is mechanical and the tests stay green; each file's own rules stay in its module.

### 3. Script lines: one line format, with slots

- A **line** is `{ "who": <speaker>, "text": <string> }` plus optional fields a file allows (`only`, `toss`, `m2Scaffold` for Kesh). Speakers are a closed list in `packages/shared/src/script.ts` (to start: `narrator`, `hint`, `kesh`, `tooltip`, `toast`, `sign`; a new voice is a one-line code change with its text style, then data).
- A line may carry **slots** in braces, `{duration}`, `{epithet}`, `{a|an}`: each file declares the slots it allows and their kind (a count, a duration, an item's name, a word's epithet, a Name pressed as tiles). `fillLine(line, values)` is the one function that fills them. The validator fails an unknown slot, a slot the file doesn't declare, or text the fonts can't draw once filled with every value the slot can take (for a word's epithet: every epithet in `words.json`; for a count: 1 and the largest).
- Script files live in `packages/shared/data/script/<scene-or-voice>.json`. The first one (CP2) is `away.json`, holding `away.ts`'s text tables as data with byte-identical output. Kesh's file keeps its own shape and name (the server and the talk box read it) but parses its lines through the shared parser.
- Text already in code moves to `data/script/` when a task touches it, not all at once. New script text arrives as data.

### 4. Room templates stay text rows; no Tiled for now

- `rooms.json` keeps its rows of legend characters. GAME DESIGN writes them as text, the sim, the art pipeline (`rooms.png`) and the tests read them, and an agent can edit and diff them. Tiled adds an editor no session can run and a format to convert; revisit when Shards (M3) bring maps too big to draw in text.
- `validateRoomsData` (CP1) checks: the legend is the closed set in the file; every row has the same width and only legend characters; the border is wall or door; names are unique; exactly one `P`; at least one `S`; doors only on the border, in pairs side by side as today; every `S`, `D` and `C` reachable from `P` over floor without crossing a wall or a pillar; the chest clearance rule (`chestClearanceProblems`, unchanged); a size cap from the data (`maxCols`, `maxRows`). If a shipped template fails a rule, the session reports it to GAME DESIGN in its PR and does not edit the layout (GAME DESIGN owns the layouts); the five shipped templates were checked by hand on 2026-12-09 for widths, border, P/S/D counts and legend and pass.
- `roomFromTemplate` stops padding silently: a ragged room is a validation error, so the sim gets only checked templates. No sim behaviour changes and no replay golden moves.

### 5. Interactables: definitions and placements as data

- `packages/shared/data/interactables.json` holds **definitions** (`id`, `type`, its tooltip as a line, and optional fields per type) and **placements** (`template` naming a room of `rooms.json`, `id`, `col`, `row`). Placements are kept out of the ASCII rows so `rooms.json` stays geometry.
- `type` is one of Game design's seven, each with its one verb: Inspect (Look), Talk (Talk), Use (Use), Station (Work), Board (Board), Sign (Sign) and Pickup (Take; GAME DESIGN, 2026-12-09). The verb on the prompt comes from the type, never from the data, so a prompt can't drift from the table. The type-to-verb map is one constant in `packages/shared`.
- **A Pickup** (Game design → Interactables, "Why Take is its own type"): one press, no panel; one item goes to the pack through the server and the thing leaves the world (or, for a shared pool, the pool shrinks). Its definition carries `itemId` (checked against `items.json`), `quantity` (a positive integer, default 1) and `claim`, who may take it: `one-per-player` (each player takes their own; it leaves only their world), `first-come` (the first player to take it takes it from everyone), or `shared-pool` (it holds `pool` takes in all, each press takes one, and it leaves the world when the pool is empty; `pool` is required for this claim and refused for the others). Only a Pickup has these fields. Inside an encounter loot is taken on contact and shows no prompt, as today; a Pickup prompts only in Calm.
- The validator checks: ids, a known type, the tooltip line, a placement's template exists, its cell is plain floor, reachable from `P`, and clear of `P`, `S` and the chests by the data's `clearTiles`.
- `interactables(template)` in the client reads the placements for the room being played, converted to sim units once, at the render boundary; `promptTarget` is unchanged. The data decides nothing of value: a Take is a grant the server makes through `inventory.apply` (a new reason named for the pickup), checking the definition's item id and claim, never the client. That server path is its own task (the first Pickup's); CP3 defines and validates the fields only.
- The holding's things stay in `holding.json`, which is already validated; folding them in is a later task, if it ever pays.

### 6. Who edits the content files

The formats and validators are MAIN's (lead-dev). The values inside the content files belong to the role whose content they are: LORE's words in text fields (`description`, `card`, `text`, the guestbook pools), GAME DESIGN's layouts, placements and numbers. A design role may edit those values in the data file directly, on its own task branch, with `pnpm content:check` and `pnpm check` passing, never renaming an id or adding a field. This needs a line in CLAUDE.md's ownership table, which is the producer's to propose to David (below). Until it lands, lead-dev keeps copying, but from the data shape this file defines.

## The tasks

Each is one session or less, on its own branch from the latest `main`, one PR, `pnpm check` and (where the client or server changes) `pnpm test:e2e:smoke` passing. None changes `packages/sim` behaviour, the wire protocol or a replay golden.

### CP1. The check: registry, command, message format, rooms (size M)

Done in session 2026-12-10-1545 (#257); what was built is described in `docs/design/content.md`. Two things the plan did not spell out, decided there: `rooms.json`'s cap is `maxCols` 64 and `maxRows` 64, and a template needs at least one door (a room nobody can leave ends the run).

- `content.ts` (`CONTENT_FILES`), `content-checks.ts` (the shared helpers), the `content:check` CLI and root script, the "every data file is registered" test.
- `validateRoomsData` with §4's rules, loaded through the same pattern; `data.ts` exports the validated templates; `roomFromTemplate` no longer pads.
- The item icon check moves from a bare `expect` to a problem in the §2 format naming ART; `creationProblems` and `skills.json`'s loader return the `{ ok, problems }` shape.
- Tests: bad fixtures for each rooms rule (ragged row, unknown character, no `P`, two `P`s, a door off the border, an unreachable spawn, a chest too close), the registry test, the CLI's output on a fixture directory (exact lines), and the shipped data passing.
- `docs/design/content.md`: the formats, the registry, the command, the message format, who edits what. CLAUDE.md's layout table gets a pointer to it (a proposal in the PR for the producer).
- Depends on: #204 (the Ration) merged, since both touch `items.ts`.

### CP2. Script lines with slots (size M)

Done in session 2026-12-10-1545 (#258); what was built is described in `docs/design/content.md` ("Script lines"). Decided there, beyond this plan: a seventh speaker, `ui` (the game's own cards, panels and screens), since the card's title, its lines and the SLEEP button are nobody's voice; five more slot kinds the three tables needed (`items`, `item-count`, `skill`, `charge`, `line`); a line that differs between one and several is two lines the game chooses between (`writFadedOne`, `writFadedMany`), never a choice written into the text; and a script file's module lists the lines the game shows and the slots it fills in each, so a slot used where nothing fills it fails the check instead of the screen. The joiner between the skills on the card's skills line (`SKILL_JOIN`) stays in code: it is no line.

- `script.ts`: the speakers, the line parser (from `kesh.ts`, which then uses it with its own extra fields), `fillLine`, the slot kinds and the "every value the slot can take" check.
- `data/script/away.json`: `AWAY_TEXT`, `SLEEP_TEXT` and `TOAST_TEXT` as data; `away.ts` builds the same strings from it. A test pins today's output for a set of inputs (every station kind, one and several baskets, the Writ lit, dark and faded, every skill) and must pass unchanged before and after.
- Tests: unknown slot, undeclared slot, a slot filled with an undrawable value, `{a|an}` before a vowel and a consonant, a Kesh line still validated as before.
- Depends on: CP1.

### CP3. Interactables as data (size M)

Done in session 2026-12-13-0207 (#259); what was built is described in `docs/design/content.md` ("Interactables"). Decided there, beyond this plan: the type ids in the data are lowercase (`inspect`, `talk`, `use`, `station`, `board`, `sign`, `pickup`); `clearTiles` is a field of `interactables.json` and ships as 2, the chests' own clearance, until GAME DESIGN sets it; a cell holds one placement, and one definition may stand in several cells; the tooltip carries no slots; §5's "`promptTarget` is unchanged" no longer holds in one respect: its `targets` argument lost its default (the M1 fixture list) and is now required, so every caller passes the room's own list (`apps/client/src/game/interact.ts`); its rule (nearest in range, Calm only, alive) is unchanged. Shipped with no definition and no placement: the Glowing Shell has no item in `items.json`, no room and no cell yet. The run scene carries a thing's tooltip but does not draw it, and draws nothing for the thing itself: both come with the first placed thing.

- `interactables.json` with §5's format, its validator in `packages/shared`, `interactables(template)` in the client reading it, the prompt drawn from the type's verb: the seven types and verbs Look, Talk, Use, Work, Board, Sign and Take.
- The Pickup's fields and their checks: `itemId` known to `items.json`, `quantity` a positive integer, `claim` one of `one-per-player`, `first-come`, `shared-pool`, `pool` a positive integer exactly when `claim` is `shared-pool`, and none of these fields on another type. Bad fixtures for each.
- Ship it with an empty `placements` list unless GAME DESIGN has placed the first one by then (the Glowing Shell pickup). A test fixture places one of each of the seven types in a fixture room and checks the prompt's verb (TAKE for the Pickup), the range and Calm only.
- No item grant: the first Pickup's server path (the grant through `inventory.apply`, the claim kept by the server, the thing leaving the world) is its own task, after CP3.
- Depends on: CP1, CP2 (the tooltip is a line).

### CP4. Guestbook pools as data (size S)

- `data/script/guestbook.json`: the faded plot's opening template, keeping and waiting pools, the two thanks lines, the signature template (Lore §14.30), and the Youth's twelve entries with an `earliestSlot` per entry (4 for entries 7 and 12, never among the first three generic slots, GAME DESIGN's rule taken on 2026-12-09; 1 for the rest) (Lore §15.10), word for word.
- Its validator: every line drawable and free of Old Letters (the Name in a neighbour's signature is a slot of kind "Name as tiles", filled by the client, never typed out); a test builds every combination (each opening with every epithet and Ground of `words.json` and no Virtue, times every keeping and waiting line, times both thanks lines, times both signature forms) and every Youth entry with its signature, and fails any above 360 characters before the signature. The 8-line cap is checked once the guestbook panel's width exists (M5); until then the test notes it.
- No server pick, shuffle or UI: those come with guestbooks in M5. This is #253's data part.
- Depends on: CP2. Waits for #253's approval (guestbooks are M5).

### CP5. The first Pickup's server path (size M)

Done in session 2026-12-14-0207 (#262), but for the Shell's own rows; what was built is described in
`docs/design/inventory.md` ("Pickups"). This task does what "Don't" below forbade CP1 to CP4: two tables and two API
routes. Decided there, beyond this plan:

- **A Take is an API request at the press**, `POST /api/pickups/take` `{ pickupId }`, not a part of the run's replay:
  the answer must come at once (the thing leaves the world, or the hint shows), and the sim knows nothing of pickups.
  The server checks that the Kindled has an open run playing a room the definition is placed in; it does not check the
  cell or Calm (it has no position until the run's end).
- **Claims**: `pickup_claims` (one row per Kindled and definition, `one-per-player`) and `pickup_pools` (one counter
  per definition and world, `first-come` and `shared-pool`), migration 0014, written in the grant's transaction. The
  world of a counted pickup is the Telling until shared spaces have worlds of their own.
- **The reason** is `pickup`. **A lore item** has no store rule of its own.
- **The full-pack line** is `packFull` in `interactables.json` (LORE's "Your pack is full.", a `hint` line), required
  once the file defines a pickup; the server's refusal carries it.
- `GET /api/pickups` answers the pickups gone from the Kindled's world, for the client to leave out of a room.
- No wire message changed and `PROTOCOL_VERSION` stays: two new routes and two new error codes (`no-pickup`,
  `already-taken`) that only the new routes answer.

Left open:

- **The Shell's item and definition are not in the shipped data.** `items.json` takes no item without its 16 px cell in
  ART's `item-icons` sheet (`itemIconProblems`, `sheets.test.ts`: an icon is reported, never stood in for), and the
  Shell has none until #359. Its rows are written, LORE's words and GAME DESIGN's fields pinned, and checked by the
  shipped validators in `packages/shared/test/fixtures/glowing-shell.json` (`interactables.test.ts`). Once the cell
  `glowing-shell` is in the sheet: `item` goes into `items.json`, `definition` into `interactables.json`, the item
  tests' pinned lists (`items.test.ts`: the From lines, the plurals) gain it, and the fixture and its test block go.
- **The placement** waits on David's ticket #360 (the stand-in cell, Shell Gallery (16, 6), is in the fixture). A
  definition without a placement can't be taken.
- **The client**: the press, the float, the hint, the bare cell, reading `GET /api/pickups`; and the Shell's looks.
- **Carrying**: the slow-down, the halved i-frames and the Shell sinking when its carrier dies are not built; a Take
  grants into the pack at once.

## Don't

- Don't change a word of LORE's text or a tile of GAME DESIGN's layouts to make a check pass: report it, by name, to the owner.
- Don't add a runtime dependency to `packages/shared`, a new database table, or a wire message.
- Don't move script text out of code beyond what CP2 names.
- Don't adopt Tiled or another map editor.

## Open questions

- **David:** approve this file as the plan (text-row rooms, no Tiled; design roles editing content values in the data files once CLAUDE.md says so).
- **GAME DESIGN (answered 2026-12-09):** a pickup is a seventh type, Pickup, verb Take, with who may take it as a field of its definition; built into §5 and CP3. Youth entries 7 and 12 never among the first three generic slots: rule taken; built into CP4.
