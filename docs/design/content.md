# The content pipeline

How design output becomes data: where each kind of content lives, what checks it, the one command
that says what is wrong with an edit, and who may change what. The plan behind it is
[`docs/tasks/content-pipeline.md`](../tasks/content-pipeline.md) (tasks CP1 to CP4); this file
describes what is built: CP1 (the registry, the command, the message format and the room
templates), CP2 (script lines with slots), CP3 (interactables) and CP4 (the guestbook pools).

## The formats

- Content is JSON in [`packages/shared/data/`](../../packages/shared/data/), one file per kind
  (script lines have one directory, `data/script/`, a file per scene or voice). Each file's `$comment` says what every
  field is. No YAML and no schema library: `packages/shared` has no runtime dependencies, and the
  validators check things a schema can't (a room can be walked, the fonts can draw a line, letters
  pass the safe-letters filter).
- Every content file has exactly one validator, `validateXData(data, refs)`, in the module of
  `packages/shared/src/` that reads the file. It is pure, it lists **every** problem (never just
  the first), and it returns the parsed data or the problems. New validators return
  `ContentResult<T>` (`{ ok: true; data } | { ok: false; problems }`, in `content-checks.ts`); a few
  older ones name their data field differently (`items`, `words`, `stations`). Ids another file
  defines (an item id, a word id, a plot kind) come in through `refs`, so a test can feed fixtures
  and the command can check a directory against its own files. A validator never looks them up in
  the shipped data itself (`isItemId`, `itemDef`, `isWordId`); the validators that name items take
  `items` (ids and kinds, `ItemRef`), which defaults to the shipped items for a caller that has
  only the one file.
- The module validates the shipped file when it loads and throws `data/<file>:` followed by one
  problem per line (`shippedFailed` in `src/shipped.ts`, the one place that throws it). So a bad
  file never reaches the game: the server won't start, the client won't build, and `pnpm check`
  fails. Only `pnpm content:check` turns the throw off, to go on to the other files (below).
- Ids are kebab-case (`isKebabId`), unique in their file and **permanent once shipped**: the
  database and the ledger store them. A rename is a migration, never a data edit. Two exceptions
  to kebab-case: a room template is known by its `name` ("Shell Gallery"), which the server's room
  filter and the tile rule's hash read, so it is as permanent as an id; and a script file's line
  ids and slot names are the code's own names for them (`writDark`, `duration`), a lowercase
  letter and then letters and digits.

## The registry

[`packages/shared/src/content.ts`](../../packages/shared/src/content.ts) exports `CONTENT_FILES`:
every `.json` file under `packages/shared/data/` (and `data/script/`), each with its validator and
whose values it holds, or marked out of scope with the reason. `packages/shared/test/content.test.ts`
fails when a file in `data/` is not on the list, or the list names a file that is not there, so no
new content file goes unvalidated. To add a content file: write its validator and loader in its
module, add its entry to `CONTENT_FILES`, add its row below.

| File | Validator (module) | Whose values |
| --- | --- | --- |
| `items.json` | `validateItemsData`, then `itemIconProblems` (`items.ts`) | LORE: `name`, `plural`, `description`. GAME DESIGN: the rest. ART: each item's icon cell |
| `words.json` | `validateWordsData` (`words.ts`) | LORE: letters and text. GAME DESIGN: slot, element, `builds`, `effect` |
| `kesh.json` | `validateKeshData` (`kesh.ts`) | LORE: the lines. GAME DESIGN: gifts, tosses, conditions |
| `script/away.json` | `validateAwayScript` (`away.ts`), on `validateScriptData` (`script.ts`) | LORE and GAME DESIGN: every line's text. MAIN: the line ids and the slots |
| `script/guestbook.json` | `validateGuestbookData` (`guestbook.ts`), on `parseScriptLine` (`script.ts`) | LORE: every line's text. GAME DESIGN: each Youth entry's `earliestSlot`. MAIN: the fields and the slots |
| `stations.json` | `validateStationsData` (`holding.ts`) | GAME DESIGN: yields, cycles, XP. LORE: names |
| `holding.json` | `validateHoldingData` (`holding.ts`) | GAME DESIGN |
| `pieces.json` | `validatePiecesData` (`pieces.ts`) | GAME DESIGN: costs, footprints, effects. LORE: names |
| `inventory.json` | `validateInventoryData` (`places.ts`) | GAME DESIGN |
| `creation.json` | `validateCreationData` (`creation.ts`) | LORE: every line. GAME DESIGN: the timings |
| `rooms.json` | `validateRoomsData` (`rooms.ts`) | GAME DESIGN: the layouts and the size cap |
| `interactables.json` | `validateInteractablesData` (`interactables.ts`), its tooltips on `parseScriptLine` (`script.ts`) | GAME DESIGN: the types, a pickup's item, quantity, claim and pool, the placements, `clearTiles`. LORE: each tooltip's text and `packFull` |
| `writ.json`, `tide.json` | `validateWritData`, `validateTideData` | GAME DESIGN |
| `economy.json` | `validateEconomyData` (`economy.ts`) | GAME DESIGN: every number, and which items the counters take |
| `sigil.json` | `validateSigilData` (`sigil.ts`) | LORE |
| `scaffold.json` | `validateScaffoldData` (`scaffold.ts`) | MAIN |
| `api.json` | `validateApiData` (`api-data.ts`) | MAIN: how long the client waits for a request's answer, and how long before it says it is waiting ([accounts.md](accounts.md), "A request that is never answered", "Saying that it is waiting") |
| `skills.json` | `validateSkillsData` (`skills.ts`) | generated by `tools/skills-table.mjs`; never edited by hand |

Out of scope, with the reason in the registry: `tuning.json` and `controls.json` (not content:
numbers and bindings MAIN commits from playtests, in the shape the F2 panel exports; TypeScript
checks the shape), `palette.json` (ART's tokens, with their own tests), `names.json` and
`telling.json` (a value or two each), `safe-letters.json` (the filter itself, with its own tests).

The repo-wide banned-names test (`packages/shared/test/names.test.ts`) covers every data file
whatever the registry says, and every Old Letters field goes through the safe-letters filter in
its own validator.

## The command

```
pnpm content:check                    # every content file
pnpm content:check rooms.json         # only these files' problems (a path to the file works too)
pnpm content:check --dir <directory>  # another data directory (the tests' fixtures)
```

It validates the files on disk against the registry, prints one line per problem grouped by file
(to stderr), then one summary line, and exits 1 on any problem (2 on a bad option):

```
rooms.json templates[1] (Crossing): row 3 is 30 wide, the first row is 32; GAME DESIGN evens the rows (nothing pads them) (game-designer)
rooms.json templates[4] (Spill): no player start (P); there must be exactly one; GAME DESIGN places it (game-designer)
content:check: 2 problems in 1 file (18 checked, 6 out of scope)
```

A clean run prints `content:check: 18 files checked, 6 out of scope, no problems`.

- It is not a new gate. The same check runs inside `pnpm check`: each module validates its file on
  load, and `content.test.ts` runs the registry over the shipped data. The command exists so a
  design role can check an edit without reading a test trace.
- Besides the validators' problems it reports a file that is not valid JSON, a file in `data/` the
  registry doesn't name, and a registered file that is missing.
- Ids one file takes from another (a word's plot kind from `stations.json`, the items a station, a
  piece, the pack, the Writ, the kit, the economy's counters or Kesh names, Kesh's gift word, the items and words a script
  line's slots can name, the item a pickup gives and the room an interactable stands in) are read from the same directory, so `--dir` checks a directory against
  its own `items.json`, `words.json` and `stations.json`. The order, for every directory (#361):
  1. the directory's file, when it passes its own validator;
  2. when it has problems (which it reports itself) and the reader needs only ids: the ids that
     file still names. So a directory is never checked against the shipped ids while its own file
     still names some: an item only the directory has may be named, and one it dropped may not;
  3. the shipped data, when the directory has no such file, the file names no id at all any more,
     or the reader needs the entries in full (the script files: a slot draws a name);
  4. nothing, when the shipped file is broken too: the `not checked` line below.

  On the shipped directory the two are the same file, so a broken shipped file gets 2, then 4.
- **One run reports every file, also when the shipped data is what's broken.** The validators live
  in the game's data modules, which throw on a bad shipped file. So before it imports them the
  command calls `collectShippedProblems()` (`src/shipped.ts`): for this run a module whose file
  has problems notes them and loads with an empty stand-in instead of throwing, the registry
  loads, and every file is validated from the JSON on disk as usual. A shipped file that is not
  valid JSON is imported as `{}` for the run (a Node load hook in `content-check.ts`,
  `module.registerHooks`, which came with Node 22.15) and
  reported as not valid JSON. The root `package.json` asks for Node 22.13 or later, not 22.15
  (#361: with `engine-strict` a higher floor stops every `pnpm` command, for this one case of a
  dev-only command). On 22.13 or 22.14 the hook is not there: the run then reports the file that
  is not valid JSON and stops with `the shipped data would not load`, and the other files are
  checked on the run after the fix. Nothing else may turn the collecting on: it is not
  exported from the package's index, and a stand-in is never game data.
- A file that only needs another file's **ids** is still checked when that file is broken: against
  the ids the broken file still names (an item's id and kind, a word's id, a plot kind's id), as
  its module does on load (`SHIPPED_ITEM_REFS`, `SHIPPED_WORD_IDS`, `rawPlotKindIds`). So one bad
  item in `items.json` no longer holds back the files that name items.
- Then one thing cannot be checked: a file that reads from a broken shipped file with nothing
  good to stand in (the file names no ids at all any more, or the reader needs its entries in
  full). It gets one line instead of made-up problems, and is checked on the run after the fix:

  ```
  holding.json not checked: it reads from stations.json, which has problems or is not checked itself; fix that first, then run pnpm content:check again
  ```

  Which files wait on which: `items.json` broken holds back the two script files (a slot draws an
  item's name, so they need the items checked in full), and `stations.json`, `pieces.json`,
  `inventory.json`, `writ.json`, `economy.json`, `scaffold.json` and `kesh.json` only when it no longer names any
  item; `words.json` broken holds back the script files (their epithets), and `kesh.json` only
  when it no longer names any word; `stations.json` broken holds back `holding.json` and the
  script files, and `words.json` and `pieces.json` only when it no longer names any plot kind;
  `rooms.json` broken holds back `interactables.json` (a placement reads a room's tiles), which
  also waits when `items.json` no longer names any item. A
  file that waits names the file to fix first; every other file is checked in the same run. A new
  validator takes another file's values as refs from the registry's `read`, never from the
  shipped data; `content-shipped.test.ts` fails when one reports a problem that is not its own.
- With `--dir`, shipped data that has problems of its own adds a last line naming those files
  (`run it without --dir for them`) and the exit code is 1.
- The code: `packages/shared/cli/content-check.ts` (arguments, loading) and `cli/content-run.ts`
  (the check, tested in `content.test.ts` with exact lines on `test/fixtures/content/`), run
  through `tsx --conditions=source`, so no build is needed. The root script runs it with
  `pnpm -C packages/shared exec`, not `pnpm --filter … exec`, whose error report printed a stray
  `undefined` line on a failing run (the `art:` scripts run the same way since #361). `content-shipped.test.ts` covers the
  broken shipped data: it gives the modules a broken file in place of the shipped one, sees two
  files reported in one run, every checked file reported when all are broken, and the throw
  still there without the collecting. A new data module's load must go through `shippedFailed`
  with a stand-in its own top-level code can read; that test fails when it can't.

## The message format

One line per problem:

```
<file> <path> (<id>): <what is wrong>; <what to do>
```

- `<file>` is the name under `data/`; the command adds it, a validator's problem starts at `<path>`.
- `<path>` is where in the file (`items[9]`, `templates[1]`, `legend`); `(<id>)` is the entry's id
  or name when it has one.
- `<what to do>` names the owner when the fix is another role's, as the role and its agent:
  `ART adds it (art-director)`, `GAME DESIGN moves the chest or clears the tiles (game-designer)`,
  `don't change the text, flag it to LORE`. `ownerFix()` writes it; the roles and agents are
  `CONTENT_OWNERS`.
- A validator never changes a text and never "fixes" a layout. A line the fonts can't draw is
  reported with the characters they lack; a room that breaks a rule is reported to GAME DESIGN.

For example, an item whose icon ART has not drawn yet (`itemIconProblems`, which
`sheets.test.ts` runs over the shipped sheet):

```
items.json items[9] (ration): no 16 px cell "ration" in item-icons; ART adds it (art-director)
```

Validators written before this file (items, words, Kesh, the holding, pieces and the rest) keep
their wording, `<path> (<id>): <what is wrong>`, mostly without the second half; they gain it when
a task touches them.

### The shared checks

[`packages/shared/src/content-checks.ts`](../../packages/shared/src/content-checks.ts) holds the
checks every file repeats, so the words are the same everywhere:

| Helper | What it checks or writes |
| --- | --- |
| `problem(path, id, what, fix?)`, `ownerFix(owner, action)` | the line and its "who does what" half |
| `unknownFields(entry, allowed)` | fields the format doesn't have |
| `isKebabId(value)`, `isDuplicate(seen, id)` | an id's shape, and that it is unique in its file |
| `undrawableChars(text)`, `undrawableText(text, owner?)` | the characters the pixel fonts lack (`DRAWABLE_CHARS`), by name |
| `retiredWord(text)` | a word the glossary retires (`RETIRED_WORDS`) |
| `unsafeLetters(letters, strict)` | Old Letters through the safe-letters filter; strict for anything generated or tile-like |
| `isKnownId(value, ids)` | an id another file defines, from `refs` |
| `tooLong(text, cap)` | a length cap, in characters |

`items.ts`, `creation.ts`, `skills.ts`, `rooms.ts`, `script.ts` and `interactables.ts` use them; the other validators
move onto them when a task touches them and the change is mechanical.

## Script lines

The one format for a line of text the game shows, in
[`packages/shared/src/script.ts`](../../packages/shared/src/script.ts):

```json
{ "who": "ui", "text": "Writ: dark for {duration}. It still remembers everything." }
```

- **`who`** is the speaker, a closed list (`SPEAKERS`): `narrator`, `hint`, `kesh`, `tooltip`,
  `toast`, `sign`, `ui` (the game's own cards, panels and screens: a title, a button, a label,
  a card's line), and the two hands of a guestbook's system entries, `youth` (the Youth, in the hand
  of the Bowl rims) and `faded` (a faded plot, in sand-light). The speaker says how the client draws
  the line; the client has no style for `youth` and `faded` yet (the guestbook panel is M5's). A new voice is one entry in
  `SPEAKERS` and its style in the client, then data.
- **`text`** is the line, word for word. It may carry **slots**, a name in braces (`{duration}`),
  which the game fills when it shows the line, and the article **`{a|an}`** (or `{A|An}`), which
  becomes "an" when the next letter, once the slots are filled, is a, e, i, o or u, and "a"
  otherwise. It reads spelling, not sound: before a word like "hour", write the article out.
  Nothing else goes in braces, and a line has no other markup.
- A file may allow more fields on a line (Kesh's `toss`, `only`, `m2Scaffold`); the shared parser
  hands them back to the file's own validator.

**`fillLine(line, values)`** is the one function that fills a line: a value for every slot the
text uses, each as its kind takes it. A slot with no value throws (a line with a hole in it is the
caller's bug, and the check below keeps a shipped file from causing it). An id nothing knows is
drawn as itself, the way `itemCount` always did.

### Slots and their kinds

A script file declares the slots its lines may use, each with its kind (`SLOT_KINDS`). A new kind
is a code change in `script.ts`, then data.

| Kind | The game gives | The line shows |
| --- | --- | --- |
| `count` | a whole number | its digits, "14". The declaration may give the largest it can be, `max` |
| `duration` | a span in ms | LORE's words (`duration`): "40 minutes", "5 hours", "1 tide and 3 hours" |
| `item` | an item id | the item's name, as `items.json` has it |
| `items` | an item id | the item's `plural` |
| `item-count` | an item id and a quantity | "1 twisted log", "18 twisted logs", "14 pale grain" |
| `skill` | a skill id | the skill's name |
| `epithet` | a word id | that Virtue's epithet (`words.json`) |
| `epithet-lower` | a word id | that Virtue's epithet in lower case, as it reads before a noun: "old" |
| `ground` | a plot kind id (what a Ground builds, `stations.json`) | its name in lower case, as it reads after an article: "field" |
| `label` | a plot's label (`plotLabel`) | the label as given: "Old field", "Field", "Field 2" |
| `tiles` | Old Letters | the letters, drawn from the letter sheet: a Name pressed as tiles, the Writ's reading |
| `charge` | the Writ's charge in words (`chargeWords`) | "about four days", "less than a day" |
| `line` | the text of another line of the file | that text: a label inside a longer line. The declaration lists which lines, `of`, and they carry no slots themselves |

Old Letters are never typed into a line: the fonts don't hold them, so they are always a `tiles`
slot, drawn from the letter sheet. `fillLine` runs every `tiles` value through the safe-letters
filter (`isSafe`: the ban itself, in any script, written or reversed) and throws on one that fails
it, without quoting the letters, so no caller can put such a run into a line (tested in
`script.test.ts` with the filter's own runs, read as alphabet positions). The fill is not strict:
the stand-in pairs are a Name's rule and stay with whoever takes the Name (`validateIslandName`,
`fadedPlotEntry`), since not every run of tiles is a Name. The game fills a `tiles` slot only with
letters that already passed the filter (a Name the server accepted; the Writ's dark reading).
**A caller that fills a `tiles` slot checks the value first** (`isSafe`, or the strict check for a Name) and falls
back to a line without the slot, as `fadedPlotEntry` does with the owner's signature: a refused value makes
`fillLine` throw, and a throw while a screen is drawn is the caller's bug, not a way to show nothing.

A line that reads differently for one and for several is **two lines**, and the game picks:
`writFadedOne` ("its outer line has faded") and `writFadedMany` ("its outer {lines} lines have
faded"). The text never carries a choice of its own beyond `{a|an}`.

### A script file

`packages/shared/data/script/<scene-or-voice>.json`:

```json
{
  "$comment": "what every line and slot is",
  "slots": { "duration": { "kind": "duration" }, "level": { "kind": "count", "max": 200 } },
  "lines": { "writDark": { "who": "ui", "text": "Writ: dark for {duration}. It still remembers everything." } }
}
```

The module that reads the file lists the lines the game shows from it and the slots it fills in
each (`AWAY_SCRIPT_LINES` in `away.ts`), and its validator hands that list to
`validateScriptData`. So the line ids are the code's: a new line starts in the module, then gets
its text in the file; LORE and GAME DESIGN change the words, never the ids.

What the check refuses, each as one line naming the line or the slot:

1. A field the format doesn't have, a speaker that isn't one, an empty text.
2. Braces that are no slot (`{}`, `{a|the}`, `{two words}`), or a brace without its pair.
3. A slot the file doesn't declare, and a declaration with a kind the code doesn't have.
4. A slot the game doesn't fill in that line (`{lines}` in a line that only gets `{duration}`).
5. A line the game doesn't show, and a line it shows that is missing from the file.
6. Old Letters typed into a text.
7. A character the fonts can't draw (`DRAWABLE_CHARS`), in the text, or in **any value a slot can
   take**: every item for an item's name, every epithet of `words.json`, every plot kind for a
   Ground, every plot kind bare and with each epithet for a label, each line a `line` slot lists, 1 and the largest for a count, a spread of durations and charges. The problem names the
   value and the character; the text is never changed.

```
script/away.json lines.away: {days} is a slot this file doesn't declare (it declares {duration}, {label}); use a declared slot, or ask MAIN for a new one (lead-dev)
script/away.json lines.made: {made} can be "1 ash ☃", and the fonts can't draw "☃"; don't change the text, flag it to LORE
```

### `script/away.json`

The While you were away card, the sleep screen and the toasts (`holding.md`, "Sleep, the away card
and toasts"): 27 lines, LORE's and GAME DESIGN's, word for word. `away.ts` reads them as
`AWAY_TEXT`, `SLEEP_TEXT` and `TOAST_TEXT` and keeps the rules for which line is shown when (the
label's One or Many and "basket" or "baskets" by how many stations of a kind made something, the
Writ's line by its state). `packages/shared/test/away-pin.test.ts` compares what they say, for
every station kind, one and several baskets, each Writ state, every skill and every item, with a
golden written while the lines were still code (`test/golden/away-text.json`): the move changed
no byte, and the golden changes only when a line's words do, or when an item ships and gains its own
lines there (the Glowing Shell, #376: lines added, none changed). The joiner between the skills on the
card's skills line (`SKILL_JOIN`, " · ") is no line and stays in code.

### Kesh

`kesh.json` keeps its own shape and name (flows and topics; the talk box reads it), and
`validateKeshData` reads each line through the same parser, `parseScriptLine`, with Kesh's three
speakers and his own fields. His lines carry no slots, so a brace in one is a problem. What it
refuses is what it refused before; one message now reads in this file's format (`the fonts can't
draw "✦"; don't change the text, flag it to LORE`).

Text that is still in code (the plot, build and rack lines, a few client lines) moves to
`data/script/` when a task touches it, not all at once. New script text arrives as data.

## Guestbook pools

`packages/shared/data/script/guestbook.json`: a guestbook's two kinds of system entry
(game-design.md, Holding & village → Visits), LORE's text word for word: a faded plot's entry,
built from the pools of Lore §14.30, and the Youth's twelve generic weekly entries of Lore §15.10.
It is a script file with a shape of its own, read by
[`packages/shared/src/guestbook.ts`](../../packages/shared/src/guestbook.ts) through the shared
line parser:

```json
{
  "slots": { "epithet": { "kind": "epithet-lower" }, "ground": { "kind": "ground" }, "label": { "kind": "label" }, "name": { "kind": "tiles" } },
  "faded": {
    "openingVirtue": { "who": "faded", "text": "I was {a|an} {epithet} {ground}." },
    "openingBare": { "who": "faded", "text": "I was {a|an} {ground}." },
    "keeping": ["… three lines …"],
    "waiting": ["… three lines …"],
    "thanksOwn": { "who": "faded", "text": "I'd like to thank whoever came back." },
    "thanksNeighbour": { "who": "faded", "text": "I'd like to thank whoever is reading this." },
    "signatureOwn": { "who": "faded", "text": "- the one who was the {label}" },
    "signatureNeighbour": { "who": "faded", "text": "- the one who was the {label} of {name}" }
  },
  "youth": { "entries": [{ "who": "youth", "text": "…", "earliestSlot": 1 }], "signature": { "who": "youth", "text": "- the Youth" } }
}
```

- **A faded plot's entry** is GAME DESIGN's template: opening (`openingVirtue` for a plot with a
  Virtue, `openingBare` without) + one keeping line + one waiting line + the thanks line of the
  book it goes into, then the signature. `fadedPlotEntry(choice)` builds it from a choice already
  made (the plot kind, its Virtue, the two pool indexes, the book, the plot's label, the island
  Name). The first combination of an Old field in its owner's book is the entry of Lore §14.30,
  word for word (tested).
- **The island Name** in a neighbour's book is a `tiles` slot: Old Letters drawn from the letter
  sheet, never typed. `fillLine` refuses only the ban itself in a `tiles` value, so `fadedPlotEntry`
  passes the Name through the safe-letters filter, strict (as `validateIslandName` does), itself. A Name that
  fails it, an empty one or none (a reader who can't be shown the Name) gives the owner's
  signature, which stops at the label (Lore §14.30). Tested with a passing Name and with a
  strict-pair one built from alphabet positions.
- **The Youth's entries** are a list in LORE's numbering. The server will store an entry's place in
  it, so entries are never reordered or taken out, only added at the end. `earliestSlot` is the
  first generic slot of an account the entry may fill: 4 for entries 7 and 12 (never among the
  first three, GAME DESIGN 2026-12-09), 1 for the rest. `youthEntry(index)` gives an entry with his
  signature.
- **The cap.** A system entry runs to at most 360 characters before its signature
  (`GUESTBOOK_MAX_CHARS`, GAME DESIGN's Visits). The validator builds every combination
  (`fadedCombinations`: every plot kind bare and with each Virtue that has an epithet, times every
  keeping line, every waiting line, both thanks lines and both signatures) and every Youth entry,
  and names each body over the cap by the lines that build it, so `pnpm content:check` catches an
  over-long edit. Today the longest body is 242 characters. The 8-line cap (`GUESTBOOK_MAX_LINES`)
  needs the guestbook panel's width and is checked once the panel exists (M5).
- Beside what every script line gets (the speaker, drawable, no Old Letters typed, only the slots
  the game fills in that line), the check refuses: a missing line or pool, an empty pool, a field or
  slot the code doesn't have, a slot of the wrong kind, an `earliestSlot` that is no whole number
  from 1 to the bank's size, and a bank whose first slots can't all be filled (fewer than *p*
  entries allowed in the first *p* generic slots).
- Not here: which lines a plot picks, the Youth's shuffle, the guestbook panel and the server
  writing entries. They come with guestbooks in M5 (#253).

## Interactables

[`packages/shared/data/interactables.json`](../../packages/shared/data/interactables.json): the
things in a room that need an interact press (game-design.md, Places and interactables), read by
[`packages/shared/src/interactables.ts`](../../packages/shared/src/interactables.ts). **Definitions**
say what a thing is; **placements** put a definition on a cell of a room template, so `rooms.json`
stays geometry.

```json
{
  "clearTiles": 2,
  "packFull": { "who": "hint", "text": "Your pack is full." },
  "definitions": [
    { "id": "old-trace", "type": "inspect", "tooltip": { "who": "tooltip", "text": "…" } },
    { "id": "washed-up-find", "type": "pickup", "tooltip": { "who": "tooltip", "text": "…" }, "itemId": "glass-chip", "quantity": 1, "claim": "one-per-player" }
  ],
  "placements": [{ "template": "Shell Gallery", "id": "old-trace", "col": 12, "row": 6 }]
}
```

(The example is the shape only. The shipped file has one definition and one placement (#376): the
Glowing Shell, a `one-per-player` pickup of the item `glowing-shell`, in the Shell Gallery at
(16, 6). That cell is a stand-in (David, ticket #360) and moves when the second cave's third room
is drawn; the definition's id stays.)

**The data decides nothing of value.** The client reads the placements to draw the prompt. What a
press does is the server's: a Take is a grant the server makes through `inventory.apply` (a reason
named for the pickup), after it has looked up the definition's item, quantity and claim itself
(`pickupDef(id)`), never from what the client says. That server path, the claim the server keeps
and the thing leaving the world are in [inventory.md](inventory.md) "Pickups"
(`apps/server/src/pickups/`); nothing in this file or its module grants an item.

| Field | Rule |
| --- | --- |
| `clearTiles` | a whole number, 0 or more: no player start (`P`), spawn point (`S`) or chest (`C`) within this many tiles of a placement (the square round its cell). GAME DESIGN's number; 2 today, the chests' own clearance, until GAME DESIGN sets it |
| `packFull` | the one line a refused Take shows when the pack is full, for any pickup: a script line in the `hint` voice, LORE's words (Lore §16.3), no slots. The server's `pack-full` answer carries it (`pickupPackFullText`). A file that defines a pickup must have it; a file with none may leave it out |
| `definitions[].id` | kebab-case, unique in the file, at most 64 characters (`MAX_INTERACTABLE_ID_LENGTH`: a Take names it), permanent once shipped (the server stores it with a claim: `pickup_claims`, `pickup_pools`, `pickup_pool_claims`, and in the ledger's refs) |
| `definitions[].type` | one of the seven: `inspect`, `talk`, `use`, `station`, `board`, `sign`, `pickup` |
| `definitions[].tooltip` | a script line in the `tooltip` voice, LORE's words; no slots |
| `itemId` (pickup only) | an item of `items.json`: what one Take gives |
| `quantity` (pickup only) | a positive whole number; 1 when left out |
| `claim` (pickup only) | who may take it: `one-per-player` (each player takes their own; it leaves only their world), `first-come` (the first to take it takes it from everyone), `shared-pool` (it holds `pool` shares in all, one per player: a player's Take takes one share and the thing leaves that player's world at once; it stands for the others until the last share is taken, then it has left every world). `first-come` is the same rule with one share (#455, [inventory.md](inventory.md) "Pickups") |
| `pool` (pickup only) | a positive whole number, there exactly when `claim` is `shared-pool` |
| `placements[].template` | the `name` of a room of `rooms.json` |
| `placements[].id` | a definition's id; one definition may stand in several cells |
| `placements[].col`, `row` | the cell, from 0 at the west wall and the north wall |

- **The verb comes from the type, never from the data**, so a prompt can't drift from Game
  design's table. The one map is `INTERACTABLE_VERBS` (`interactableVerb(type)`): Inspect Look,
  Talk Talk, Use Use, Station Work, Board Board, Sign Sign, Pickup Take. A definition has no verb
  field, and one that tries is an unknown field.
- **Only a Pickup gives an item.** `itemId`, `quantity`, `claim` or `pool` on another type is a
  problem: it would read as a grant nobody checks.
- **A placement's cell** is inside its room, plain floor (`.`), can be walked to from `P` (the
  same walk as room rule 6, `reachFromStart` in `rooms.ts`), has no `P`, `S` or `C` within
  `clearTiles` tiles, and holds no other placement.
- The items and the rooms come in as refs (`InteractableRefs`): from the set being checked in the
  command, from fixtures in the tests.
- **In the client** (`apps/client/src/game/interact.ts`): `interactables(template)` gives the
  placements of the room being played, each with its definition, its cell converted to sim units
  there, once (the centre of the tile), and its prompt word, the type's verb in capitals (`TAKE`).
  `promptTarget` picks the nearest within `juice.promptRangePx`, in Calm only (`controls.md`): a
  Pickup prompts only in Calm, and inside an encounter loot is still taken on contact with no
  prompt. The run scene looks the room up by its template's name. The tooltip is carried with the
  target and drawn over the prompt. A pickup is drawn, prompted and taken only while it stands in
  this Kindled's world, in a server run ([inventory.md](inventory.md) "Pickups", the client's Take,
  #377). **A prompt only where a press does something** (#464): the run scene keeps one handler per
  type (`GameScene.presses`; today the Take, for `pickup`), and `promptable` leaves out every thing
  whose type has none. So a placed thing of another type (inspect, talk, use, station, board, sign)
  shows no prompt and no tooltip in a run until its press is built (none is shipped); the handler
  and the prompt arrive together.
- The holding's things (stations, plots, the store, the rack, the post, Kesh's rock) stay in
  `holding.json`.

```
interactables.json definitions[3] (the-forge): itemId: only a pickup has this field (this is station); GAME DESIGN takes them out, or makes it a pickup (game-designer)
interactables.json placements[0] (old-trace): (3, 15) in Shell Gallery is within 2 tiles (clearTiles) of a chest at (4, 15); GAME DESIGN moves it clear (game-designer)
```

Not here: the Take itself (the route, the grant, the claim's storage) is the server's, in
[inventory.md](inventory.md) "Pickups". The client's half (sending the Take, a thing leaving the
world once taken, drawing a placed thing and its tooltip; #377) is there too, under "The client's
Take".

## Economy numbers

[`packages/shared/data/economy.json`](../../packages/shared/data/economy.json): Economy v1 as data
(#231; the book: game-design.md, Holding & village → Economy v1, The Writ and erosion, and Social
mechanics → The city's counters and boards), read by
[`packages/shared/src/economy.ts`](../../packages/shared/src/economy.ts) as `economyData`. GAME
DESIGN's starting values. **Two are read today** (#503): `plotRenameGin` (a plot's rename,
`RENAME_COST_GIN` in `plots.ts`, and the panel's "Renaming: 1 sealed gin") and `lineGin` (the Writ
panel's greyed "Line 2: certified, Writ clay, 20 gin", through `writLineCost(2)`). The rest waits: the
Weighing, the stalls, the Writing desk and the settling of a run's glass are M3 and M4. The file
exists so that no number is spelled out in `apps/` or the sim. Every price is in sealed gin, whole beads.

```json
{
  "ringGlassPermille": [1000, 1250, 1500, 2000, 2500],
  "lineGin": 20, "lineGinFactor": 2, "lineClayGin": 10, "lineScribingPerLine": 5,
  "deathMaterialsKeptPermille": 500,
  "plotRenameGin": 1,
  "weighing": {
    "certified": [{ "itemId": "wild-sliver", "items": 4, "gin": 3 }, { "itemId": "glass-chip", "items": 1, "gin": 4 }, { "itemId": "deep-glass", "items": 1, "gin": 25 }],
    "uncertified": [{ "itemId": "wild-sliver", "items": 5, "gin": 3 }]
  },
  "puzur": {
    "buys": [{ "itemId": "wild-sliver", "gin": 1, "perTide": 10 }, { "itemId": "glowing-shell", "gin": 5 }],
    "sells": [{ "itemId": "ration", "gin": 2, "perTide": 5 }, { "itemId": "grey-seeds", "gin": 1 }]
  },
  "wetHouse": { "buys": [{ "itemId": "glowing-shell", "gin": 6 }] }
}
```

| Field | Rule |
| --- | --- |
| `ringGlassPermille` | what a ring multiplies an enemy's Sparkglass drop by, in permille: exactly five positive whole numbers, rings I to V (`RING_COUNT`), never falling from one ring to the next. GAME DESIGN ruled (#501) that a ring multiplies wild slivers only, in the run (not built) |
| `lineGin`, `lineGinFactor` | the scribe's fee for Writ line 2, and what each further line multiplies the line before's fee by (2: the doubling); positive whole numbers, so a fee is always whole gin |
| `lineClayGin` | the one Writ clay every new line needs, in gin; a positive whole number. A price only: Writ clay is not an item of `items.json` yet |
| `lineScribingPerLine` | line n needs Scribing level this × (n − 1); a positive whole number |
| `deathMaterialsKeptPermille` | the part of the unprocessed materials carried that a death leaves, 0 to 1000; the rest sinks to the haze-bank. GAME DESIGN ruled what it applies to (#501; `game-design.md`, Economy v1): every item of kind `material` the run picked up, each kind on its own, the kept half rounded down. The settlement that applies it is not built |
| `plotRenameGin` | what changing an already named plot's sentence costs, in gin (the first naming is free); a positive whole number. Read by `plots.ts` (`RENAME_COST_GIN`) |
| `weighing.certified[]` | the Concord rate at the Weigh-House: `items` of `itemId` weigh to `gin`. The item is one of `items.json`, kind `sparkglass`, listed once; both numbers positive and whole. Never empty |
| `weighing.uncertified[]` | the same, for a Writ without its rim-band, for the items it names: each has a certified rate and never pays more than it (compared as cross products, nothing is divided). An item it leaves out has **no uncertified rate**: GAME DESIGN ruled (#501) that the uncertified rate exists only for wild slivers |
| `puzur.buys[]`, `puzur.sells[]` | Puzur-Amurri's stall: the price of one `itemId` in `gin` (he pays it for a buy, takes it for a sell), and `perTide`, the most per player per tide (left out: no limit). An item of `items.json`, never the currency, listed once per list; an item in both lists is never bought for more than it is sold |
| `wetHouse.buys[]` | what the Wet House pays for one of an item, the same shape |

- **One piece of math lives with the data**: `writLineCost(line)` gives line n's fee
  (`lineGin × lineGinFactor^(n−2)`), its clay and its Scribing level, and throws for anything that
  is no whole line from 2 on (line 1 is the Name and is never scribed) and for a line whose fee no
  longer fits a safe integer, however far the line (it stops at the step that overflows).
  `economy.test.ts` checks it
  against the book's table of a Telling's sinks, lines 2 to 11, with the running totals, and pins
  every value in the file to the book's.
- **One source per number.** Numbers that already have a key stay where they are and are not
  repeated here: the wild glass a death keeps is `tuning.json` `run.sparkglassKeptOnDeath` (the sim
  works it out); the perfect dodge's flare of 1 is `tuning.json` `perfectDodge.sparkglassBonus`; an
  enemy's drop is its `sparkglassDrop` in `tuning.json` (the Glowing Shell's 4 when broken joins
  them with that Husk); a Scratcher's take is `unwritten.stealGlassMax`; the store's 999
  consumables and the 5 found Rations a tide are `inventory.json`; a sliver's 48 hours and what
  each glass feeds are `writ.json`.
- **Left out on purpose**, with no placeholder: the hands' speed-up from a tool or piece (David's
  ticket #228), the Telling's length (#229), anything of the Scratcher's that waits on #217 and
  #218, and the Eclipse's drain multiplier (the book: a key only once the Eclipse is built, and
  then in `writ.json`). Also what has no item or system to hang on yet: Veil thread (2 gin a
  letter), the map (3 gin), the rotating Ground tiles (8 gin), a cosmetic change, the ships'
  prices and the rename of a holding at the Wet House. Each arrives with its own task. (What Puzur
  pays for a whole Glowing Shell was left out until #501 ruled it: 5 sealed gin, no tide limit, now in
  `puzur.buys`.)
- The items come in as refs (`items`), from the set being checked in the command and from fixtures
  in the tests, like every file that names an item.

```
economy.json weighing.certified[1] (twisted-log): only Sparkglass is weighed (this is material); GAME DESIGN names another item (game-designer)
economy.json puzur.buys[0] (grey-seeds): he pays 2 gin for what he sells at 1; GAME DESIGN closes the gap: it mints gin (game-designer)
```

## Room templates

[`packages/shared/data/rooms.json`](../../packages/shared/data/rooms.json) keeps its rows of legend
characters (no map editor): GAME DESIGN writes them as text, the sim, the tile rule, the art
pipeline's `rooms.png` and the tests read them, and an edit shows in a diff.

| Field | Rule |
| --- | --- |
| `tileSize` | sim px per tile, a positive whole number |
| `legend` | each legend character and what it is. The set is closed, `ROOM_LEGEND`: `#` wall, `o` pillar, `.` floor, `P` player start, `S` spawn point, `D` exit door, `C` chest. A new character is a code change first (the sim, `tileAt`, `ROOM_LEGEND`) |
| `maxCols`, `maxRows` | the widest and tallest a template may be, in tiles (64 × 64 today: a guard against a runaway template, well above the largest shipped room, 40 × 19; GAME DESIGN may lower it) |
| `templates[].name` | non-empty and unique; never renamed lightly (the server's room filter takes it, and the tile rule hashes it to pick floor variants) |
| `templates[].tiles` | the rows, top to bottom |

`validateRoomsData` checks every template:

1. Every row is as wide as the first, and no template is over `maxCols` × `maxRows`.
2. Every character is in the legend.
3. The border is wall (`#`) or door (`D`) all round.
4. Exactly one `P`; at least one `S`; at least one `D` (a room nobody can leave ends the run).
5. Doors are two `D` cells side by side in the north, west or east border wall: the only places a
   door piece fits (`tileDoors` in `tiles.ts`, the same rule the tile sheets are tested against).
6. Every `S`, `D` and `C` can be reached from `P` over floor, moving up, down, left or right, never
   through a wall, a pillar, a door or a chest. A door cell or a chest is solid, so it counts as
   reached when a floor tile beside it is.
7. Two tiles of plain floor all round every chest (`chestClearanceProblems`, `CHEST_CLEAR_TILES`;
   GAME DESIGN 2026-10-17), with no `P` or `S` in them.

Rules 3 to 7 read a rectangle of legend characters, so a template that fails 1 or 2 reports only
those until they are fixed.

The sim gets only checked templates. `roomFromTemplate` (`packages/sim/src/rooms.ts`) no longer
pads a short row with wall: it throws on a ragged template, which the validator (for rooms) or
`holdingLayoutProblems` (for the holding's layout) has already refused. Nothing changes for a valid
room, and no replay hash moved.

If a template fails a rule, the layout is GAME DESIGN's to change: the session that finds it
reports it and leaves the rows alone.

## Who edits what

The formats, the validators and the registry are MAIN's (`lead-dev`). The **values** inside a
content file belong to the role whose content they are (the table above): LORE's words in the text
fields, GAME DESIGN's layouts and numbers, ART's cells in the sheets.

Until CLAUDE.md's ownership table says a design role may edit those values in the data files
directly (proposed with the plan; the producer's to put to David), `lead-dev` makes the edit, from
the role's text, word for word. Once it does: a design role edits values only, on its own task
branch, never renames an id, never adds a field, and hands back with `pnpm content:check` and
`pnpm check` passing.
