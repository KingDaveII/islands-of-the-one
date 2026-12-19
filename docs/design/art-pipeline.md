# The art pipeline (G1.2)

How raw generated frames become a v2 sheet the engine loads ([`sprites.md`](sprites.md) §2, §5). For ART.
The pipeline does everything mechanical and does it the same way every time; anything that takes taste
stays yours and comes in as files (a cleaned frame under `art/clean/`) or as recipe rules (a colour
remap, a pixel recolour, a skin override). It never picks candidates, never trims, never scales a frame up or down
except to undo a whole-number delivery scale you ask for, and never guesses which frames to use.

Code: `packages/art-pipeline` (TypeScript, no app imports it). It reads the contract (cells, origins, the
canvas, the animation table, facings) and `palette.json` from `@iot/shared`, so it moves with them.

## Commands

| Command | What it does |
|---|---|
| `pnpm art:build <sheet>` | Builds `art/sheets/<sheet>.json` and writes its outputs. Several names may follow. |
| `pnpm art:build --all` | Builds every recipe in `art/sheets/`. |
| `pnpm art:check` | Rebuilds every recipe in memory and fails if any committed output differs byte for byte, or is missing. |
| `pnpm art:build item-icons` | Rebuilds the item-icon review board, `art/review/item-icons.png`, from the committed icon sheet (below). |
| `pnpm art:pin <script>` / `--all` | Reruns ART's drawing scripts under `art/clean/` (and the generators under the lock's `roots`) and pins what they read and wrote ("Hand-drawn sheets" below). Needs `python3` with Pillow (`PYTHON` picks another). |

`pnpm check` runs the same check as a test (`packages/art-pipeline/test/check.test.ts`), so a hand-edited
sheet, review image or report fails CI. Change the recipe or the source files and rebuild instead.

## Hand-drawn sheets

Some sheets, frames and review images are drawn by ART's Python scripts under `art/clean/` rather than built
from a recipe: `field-ground/ground.py`, `plot-looks/looks.py`, `hung-weapons/hung.py`, the icon sheets'
`icons.py`, the glyph sheets, the composed tiles, the props and the cleaned Kindled frames, every `.py` there.
CI has no Pillow, so `pnpm art:check` does not rerun them. Instead they are pinned by hash (#255):

- `pnpm art:pin <script>` reruns the script (a path, or a folder for all its scripts: its repo path, or its
  path under `art/clean/`) with
  an audit hook that records every file it opens (`packages/art-pipeline/py/trace.py`), then writes, in
  `packages/art-pipeline/hand-drawn.lock.json`, the sha256 of every repo file it read (the script itself, the
  modules it imports, raw frames, built sheets; for `palette.json` and `items.json` the part named in
  `jsonFields`, below) and of every committed file it wrote. It also reruns the pinned scripts that read what it
  wrote (`seal-kit/kit.py` reads the field ground) or that import it (below), in dependency order. It prints the files that now differ from git: review them and commit them with the
  lock. `--all` reruns every script.
- `pnpm art:check` (and so `pnpm check`) compares those hashes with the files, without Python. It fails when a
  script changed and was not rerun, when a file a script read changed under it (a palette colour, a new item id
  in `items.json`, a rebuilt sheet it draws on), when a drawn file was edited by hand or is missing, and when a
  script under `art/clean/` or one of the lock's `roots` is neither pinned, imported by a pinned one, nor in the
  lock's `skip` list.
- Imports are inputs (#430). A script's `reads` hold every repo `.py` it imported, directly or through another
  module, wherever `sys.path` found it: the tracer takes them from Python's loaded modules when the script ends,
  and the run reads and writes no bytecode cache (`__pycache__`). Before #430 only opened files counted, and
  Python does not open a module's source when a cached `.pyc` looks fresh, so a pin made on a machine that had
  run the script before could miss a helper (the Glowing Shell's board was pinned without `husk_lib.py` and
  `icons.py`). A test in `handDrawn.test.ts` reads every pinned script's `import` lines and fails when a
  script the lock covers is imported and not in the importer's `reads`; it needs no Python, so CI runs it.
  - A helper that draws nothing itself (`husks/husk_lib.py`, `_shared/sheathed.py`, `_shared/pose_frames.py`) is
    a library: not pinned on its own, and `pnpm art:pin <library>` reruns the scripts that import it.
  - A pinned script can also be another's helper. `concepts/choirs.py`, `dream_spawn.py` and `husks.py` import
    `concepts/unwritten.py` (the board's frame, fonts and colours), and the last two import `choirs.py`;
    `prop-glowing-shell/shell.py` imports `item-icons/icons.py` and draws its board's icon from that script's
    `ICONS["glowing-shell"]` rows. Changing the imported script fails the check for each importer
    ("`<file>`, read by `<script>`, changed…"), and `pnpm art:pin` on the imported script reruns its importers
    with it. So a change to any icon's rows in `icons.py` asks for `shell.py`'s re-pin too, although its
    pictures change only when the Glowing Shell's rows do: a script is pinned whole, not by the names used.
  - `concepts/husks.py` reads the two shipped Husk sheets (`packages/shared/assets/sprites/husk-peeling.png`
    and `husk-nutshell.png`: its Peeling and Nutshell are the game's frames, not sketches), so a rebuilt Husk
    sheet fails the check for it until `pnpm art:pin art/clean/concepts/husks.py` is rerun and the book
    pictures it writes (`docs/design-book/media/husks-*.png`) are committed with the lock.
- `roots` (edited by hand, kept by `art:pin`) lists where else Python generators with committed outputs live
  (#289): repo-relative folders (every `.py` under them counts, as under `art/clean/`) or single `.py` files,
  without a trailing slash. `art/clean/` is always walked and is not listed.

  ```json
  "roots": ["art/raw", "docs/tasks", "packages/shared/test/fixtures", "tools"]
  ```

  - Pinned from them: `art/raw/g13b-job1/reduce_icons.py` (the 16 px icons beside their 32 px picks) and the five
    test-fixture scripts in `packages/shared/test/fixtures/` (each draws its `.png` and `.json`; `kindled-fixture.py`
    reads the clay tones, which is why `clay` is in `palette.json`'s `jsonFields`).
  - Skipped, with the reason in the lock: `tools/bitmap-fonts.py` (the font atlases in
    `packages/shared/assets/fonts`). It needs freetype-py, fontTools and brotli besides Pillow, and it reads every
    client scene, render and game source file for its character set, so a pin would fail on each client change.
    Its own `python3 tools/bitmap-fonts.py --check` compares the committed atlases where those libraries are
    installed; `pnpm check` does not run it. Also skipped: `tools/measure-points.py` (a one-off that wrote
    kindled-ash's first points into its recipe, where ART corrects them by hand), `tools/screenshot-strips.py` (takes a folder as its argument) and
    `docs/tasks/steering-ground/scene.py` (takes its output paths as arguments; the `scene.svg` beside it was
    reformatted after it was drawn).
  - A walk never enters `node_modules`, `site-packages`, `.venv`, `venv`, `dist`, `__pycache__` or `.git`,
    and a pin never records a file under the first three or `__pycache__` or `node_modules` (an installed package a
    script imports is not an input). A root that no longer exists fails the check.
  - Outside every root, and so not checked: `packages/art-pipeline/py/trace.py` (the tracer),
    `docs/design/reference/old-letters-transliteration.py` (a reference that writes no file) and
    `apps/steering/tools/scene.py` (the steering app's, a protected path). A test in
    `packages/art-pipeline/test/handDrawn.test.ts` lists these three and fails on any other `.py` in the repo that
    no root covers: add its folder to `roots`, or the file to that list with the reason.
- `skip` (edited by hand, kept by `art:pin`) lists the scripts that cannot be rerun as they are, each with its
  reason: the one-off passes over raw frames that take folders as arguments (`kindled-ash/_scripts/blade_ew.py`
  and its kin; their output is cleaned frames, which the recipe downstream checks), and report-only tools.
- `jsonFields` (edited by hand, kept by `art:pin`) pins a JSON input by the part the scripts use instead of the
  whole file (#288), so a game-data edit that cannot change a drawn pixel needs no re-pin:

  ```json
  "jsonFields": {
    "packages/shared/data/items.json": ["items/*/id"],
    "packages/shared/data/palette.json": ["clay", "elements", "tokens"]
  }
  ```

  - A field is a path of keys joined by `/`; `*` stands for every key of an object or every element of an
    array. `items/*/id` is every item's id, `tokens` the whole `tokens` object. The part keeps the file's
    shape and order (an array keeps its length), so a new, removed, renamed or reordered item is a change, and
    so is any colour under `tokens`, `elements` or `clay`. An item's name, card text, `from` line or stack limit, and
    the palette's `source` note, `signals` and `remembranceOutfit`, are outside the parts: changing
    them passes `pnpm check` with no re-pin. The pinned hash is the sha256 of the part written as compact JSON,
    so the file's layout does not count either. One list per file, for every script that reads it; a JSON file
    not listed is pinned whole, as before.
  - Why this is safe: `art:pin` does not trust the list. It cuts the part out of each listed file and the
    tracer gives a script that copy whenever it opens the file to read it (`open()`, `Path.read_text()`), so
    the script draws from the part and nothing else. A script that needs a field outside it fails there (a
    `KeyError` in its output) and is not pinned; one that reads the file another way (`os.open`, `io.FileIO`)
    got the whole file and is refused too. So what the check lets through is exactly what no script was given.
    The check itself cannot rerun a script, which is why "the outputs still match" was not chosen as the
    rule: without Python the committed outputs always match their pins, whatever the inputs say.
  - To let a script use more of a file, add the field and run `pnpm art:pin` on the scripts that read the file.
    Any hand edit of a list changes the hash of the part (or of the whole file, when the list is removed), so
    it fails the check until re-pinned. A field that names nothing in its file fails `art:pin`; a list for a
    file no pinned script reads fails the check. A script must not write a file that has a list.
  - The recipes' own use of `palette.json` (the clay tones, the snap) is not part of this: `art:check` rebuilds
    every recipe in memory from the whole file.
- Two scripts that patch the same file in place (`controller-glyphs/key_r.py` and `touchpad.py` both edit
  `controller-glyphs-12px.png`) both pin its final hash; re-pinning one reruns the other too.
- Text inputs (`.py`, `.json`, …) are hashed with CRLF read as LF, so a checkout that converts line endings
  (Windows with `core.autocrlf`) still passes; PNGs are hashed byte for byte.
- Every `.py` under `art/clean/` and the `roots` counts, tracked or not: an untracked scratch script there fails
  a local `pnpm check` with "is not pinned". Keep scratch files outside them, or pin or skip them.
- A script that draws its sheet the same way every run is what makes this work: seed any randomness (as
  `ground.py` and `looks.py` do) and write PNGs with Pillow's defaults.

## Outputs

| Recipe | Writes |
|---|---|
| every recipe, draft or not | `art/review/<sheet>/contact.png`, `report.md`, `report.json`, `tones.png` for a Kindled sheet, `points.png` when an animation carries points, and `rooms.png` for a tiles recipe |
| non-draft only | `packages/shared/assets/sprites/<sheet>.png` and `.json`, and `<sheet>.skin.png` for a Kindled sheet |

- **`contact.png`**: one row per animation and facing, in sheet order, frames left to right at 2×, on the
  floor #D9D2E9 (left panel) and on the wall face #5B5478 (right panel). Every tile shows the same part of
  the cell (the ink of all frames plus 2 px), so frames line up; the amber tick left of each tile marks
  the soles row. The report lists the rows top to bottom.
- **`tones.png`** (Kindled): the same rows in the four clay tones (grey-ochre as drawn, pale, red,
  river-dark), swapped through the mask exactly as the engine does. Anything that changes with the skin
  but isn't skin (a grip, a belt, rope) shows up here.
- **`points.png`** (Kindled sheets with `heavy_charge` or a `haul_*` animation): the contact rows of the
  animations that carry points (`points` below), at 4× on the floor, each point marked by a 1 px cross in
  telegraph pink #E0457B: four arms of one sheet pixel round the point's pixel, which stays visible. Review
  images never ship, so the reserved colour is fine here. Check that each cross sits on the hook's tip or the
  throwing hand.
- **`rooms.png`** (tiles recipes, "Tiles" below): every room of `rooms.json` drawn with the engine's rule from
  the built pieces. This is the image ART judges a tile set by.
- **`report.md` / `report.json`**: the numbers below, per frame and per animation, and the flags. The points
  per frame (in the cell and in source pixels, and the twin a mirrored one came from) and any required points
  missing. Two
  lists for writing `remap` rules: what each rule took, per animation, and the top 20 off-palette source
  colours the snap moved, with where each went and that colour's ramp (see "Remap").
- **`art/review/item-icons.png`** (no recipe; `packages/art-pipeline/src/icons.ts`): every cell of
  `packages/shared/assets/item-icons-16px.png`, laid out by `item-icons.json`, at 6×, one column per icon, on a
  lit slot (hollow-below, top) and a sunken one (hollow-deep, bottom). The icon sheet itself is drawn by
  `python3 art/clean/item-icons/icons.py`. Its cells are `ORDER`, left to right, then every id of `PENDING` that
  `items.json` holds, in `PENDING`'s order; the script stops unless those are exactly the ids of `items.json`,
  the rack's weapons included (`packages/shared/test/sheets.test.ts` checks the sheet against the items too).
  - `PENDING` (#359) is for an icon ART draws before its item ships: its rows are in `ICONS`, its id in `PENDING`,
    and it has no cell while `items.json` lacks the id, so the sheet and the lock do not change. When MAIN adds the
    item, `pnpm art:check` fails (`items.json`'s ids are the pinned part, "Hand-drawn sheets" above) and the rerun
    below adds the cell after `ORDER`'s; nobody edits `icons.py` for it. The Glowing Shell came in this way (drawn
    in #359, its item in #376); ART has since moved its id to the end of `ORDER` (#461, the same cell, so the sheet
    did not change) and `PENDING` is empty. An id may also stay in `PENDING`: once its item exists it is a cell like
    any other, after `ORDER`'s.
  - After a change to the icons, to `ORDER` or `PENDING`, or a new item id (such as the Ration's 10th cell in
    #204): run `pnpm art:pin item-icons` (it reruns `icons.py` and the scripts that import it), then
    `pnpm art:build item-icons`, and commit the sheet, its JSON, the board and the lock together. `pnpm art:check` rebuilds the board in
    memory and fails when the committed one is stale or missing, like any other output.
- **`art/review/station-icons.png`** (same code, `icons.ts`): the same board for
  `packages/shared/assets/station-icons-16px.png` + `station-icons.json` (#243), drawn by
  `python3 art/clean/station-icons/icons.py` (its `ORDER`: `field`, `trees`, `outcrop`, `forge`, named by
  station or plot kind). Rebuilt with `pnpm art:build station-icons` (which writes both icon boards) and
  checked by `pnpm art:check` like the item-icon board.
- **The sheet**: frames packed row-major in the contract's order (animation as in the table, then facing
  `S, SE, E, NE, N, NW, W, SW`, then frame), as many cells per row as fit in 2048 px. The PNG is 8-bit
  RGBA with no metadata, written by the pipeline's own encoder so it is the same bytes on every machine.
  The JSON is §5 v2: `meta.app` `"iot-art-pipeline"`, `version` `"2"`, `pixelScale` 1, and for the
  Kindled `palette.drawn`, `palette.mask` and `palette.swaps` from `palette.json`'s clay tones. Frame
  rates, loops and holds come from the contract's table; the source's timing is ignored. A frame with
  points carries them in cell pixels (`sprites.md` §5).

## Writing a recipe

A recipe is `art/sheets/<sheet>.json`. Every field is checked; an unknown key, a wrong type or a missing
file fails the build with a message naming the field.

```json
{
  "sheet": "kindled-ash",
  "kind": "kindled",
  "outline": "player",
  "draft": false,
  "notes": "optional, free text for people",
  "anims": {
    "walk": {
      "ground": "frame",
      "facings": {
        "S": { "src": "art/raw/g13b-job4/player/walk-skel/south", "frames": [0, 1, 2, 3, 4, 5] }
      }
    },
    "light_1": {
      "ground": { "ref": 0 },
      "despeckle": true,
      "facings": {
        "E": { "src": "art/raw/g13b-job4/player/attack-v3/east", "frames": [1, 3, 5] }
      }
    }
  },
  "fixes": [{ "frame": "walk_S_1", "pixels": [[30, 41, "#7d8794"], [31, 41, null]] }],
  "remap": [
    { "from": ["#bebfc2", "#c0bebd"], "to": "husk-shell" },
    { "near": "#7c7166", "within": 3, "to": "watcher-iron", "exclude": "face" },
    { "from": ["#959ca7"], "to": "watcher-stone", "frames": ["walk_S_2"], "box": [38, 28, 46, 44] }
  ],
  "skin": {
    "add": { "walk_S_2": [[22, 40]] },
    "remove": { "light_1_E_0": [[[40, 38], [43, 41]]] }
  },
  "points": {
    "tip": { "heavy_charge_S_0": [30, 40], "heavy_charge_S_1": [29, 41] },
    "hand": { "haul_throw_E_0": [38, 37] }
  }
}
```

| Field | Meaning |
|---|---|
| `sheet` | The sheet's name, the same as the file name. Its prefix is its kind: `kindled-`, `husk-`, `npc-`, `prop-` or `tiles-` (see "Kinds"). |
| `kind` | `kindled`, `husk`, `npc`, `prop` or `tiles`, and the one the name's prefix says. |
| `outline` | `"player"` (dream-night, Kindled sheets only) or `"other"` (hollow-deep; every tiles recipe). |
| `draft` | `true` builds the review folder only, from any subset of animations, facings and frames. `false` must be complete (every required animation, facing and frame count in the table; see "Kinds") and also writes the sheet. |
| `notes` | Optional text; the pipeline ignores it. |
| `anims.<name>` | An animation, named in the sheet's table (see "Kinds"). Only a Husk with no table yet may use any `lower_snake` name, in a draft. |
| `anims.<name>.facings.<F>` | Kindled and NPCs: one source per facing. Husks and props have no facings: put `src`, `frames` (and `downscale`) on the animation itself. |
| `anims.<name>.fps` | Props only, on the animations the recipe rates (`idle`; the chest's `closed`): the frame rate (default 8). Every other animation takes its rate from the table. |
| `src` | Repo-relative, under `art/`: a folder of `frame-<n>.png`, one PNG (its only frame is 0), or a GIF. Raw files (`art/raw/…`) or files you cleaned (`art/clean/…`). |
| `frames` | Source frame indices, in play order. Repeats are allowed. In v3 animations frame 0 is the rotation: skip it. Skip smear frames. The light attack keeps 3 of v3's 6. |
| `downscale` | Optional, on a source: a whole number k ≥ 2 for a ×k delivery (Retro Diffusion's ×4). Every k×k block must be one colour. |
| `flipX` | Optional `true`, on a source (a facing entry, or a facing-less animation): mirror its frames left to right as they are read (step 1), before everything else. Every coordinate for that frame then refers to the mirrored frame, what the review shows (see "Mirrored sources"). The same files may be used unmirrored for another facing. |
| `ground` | How each frame is placed vertically (step 8). Default `"frame"` for `idle`, `walk`, `run`, `carry_idle`, `carry_walk`, `{ "ref": 0 }` for everything else. |
| `despeckle` | Optional `true`: run step 9 on this animation. |
| `fixes` | Pixel fixes, per output frame name (`walk_S_1`, or `idle_3` without facings), in that frame's **source** pixels (after any downscale and any `flipX`): `[x, y, "#rrggbb"]` sets a whitelist colour (telegraph colours too in a `telegraph*` frame), `[x, y, null]` makes it transparent. |
| `remap` | Colour rules applied before the snap (step 4), in order: generator greys to the right ramp. See "Remap". |
| `skin.add`, `skin.remove` | Kindled only, per output frame name, in source pixels (after any downscale and any `flipX`): lists of pixels `[x, y]` or rectangles `[[x0, y0], [x1, y1]]` (corners included). See step 10. |
| `rule` | Tiles only, optional: `"cave"` (default) or `"shore"`, the rule that draws the set and so the pieces it carries (see "Tiles"). |
| `doors` | Tiles only, optional: `true` (default) or `false`; a doorless set lists no door piece and refuses any (see "Tiles"). |
| `floorWeights` | Tiles only: the weights of `floor_0` … `floor_3`, four positive integers, written to the sheet's `tiles` block (see "Tiles"). |
| `faceMidWeights`, `topMidWeights` | Cave tiles only, optional: the weights of `face_mid_0` / `face_mid_1` and of `top_mid_0` / `top_mid_1`, two positive integers each, written to the sheet when given; absent means an even pick (see "Tiles"). |
| `dropMidWeights` | Shore tiles only, optional: the weights of `drop_mid_0` / `drop_mid_1`, the same way. |
| `pieces` | Tiles only, in place of `anims`: the pieces by name, each `{ "src": …, "frames": [i] }` (see "Tiles"). |
| `points` | Kindled only: named points (`sprites.md` §5), keyed by point name, then by output frame name, `[x, y]` in that frame's **source** pixels (after any downscale and any `flipX`), like `fixes`. See "Points". |

## Mirrored sources

ART finishes some facings from the opposite facing's frames, mirrored (the dodge's E, SE and NE rolls from
the W, SW and NW tumbles). A facing entry, or a facing-less animation's source, sets `"flipX": true`:

```json
"dodge": {
  "facings": {
    "W": { "src": "art/raw/ss01-kindled-ash/dodge/west", "frames": [1, 2, 3, 4] },
    "E": { "src": "art/raw/ss01-kindled-ash/dodge/west", "frames": [1, 2, 3, 4], "flipX": true }
  }
}
```

- The frames are mirrored when they are read (step 1, after any downscale), before everything else. From
  then on the mirrored frame is the source frame: `fixes`, `skin` and `remap` coordinates (`box`,
  `exclude` rectangles), the `ground` ref frame and the face box all refer to it, which is what
  `contact.png` shows. Column x of the file is column `width − 1 − x` of the mirrored frame.
- Read failures (alpha, a downscale block) still give the file's own coordinates, before the mirror.
- Placement is unchanged: the canvas centre goes on the origin, so a mirrored 68 px frame stays centred.
  For an even-width frame (64, 68) the cell is the exact mirror of the unmirrored one.
- The report marks each such frame: "mirrored from `<src> <n>`" (`"mirrored": true` in `report.json`).
- The engine does not change: sheets are stored per facing, so a mirrored frame is just another frame.

## Points

Where the engine attaches the Hookblade's effects: `tip` (the hook's tip, the charge spark) on every frame and
facing of `heavy_charge`, `hand` (the hand the Haul's cord leaves from) on every frame and facing of `haul_throw`,
`haul_pull`, `haul_slide` and `haul_recover` (`KINDLED_POINTS`, `KINDLED_POINT_ANIMS` in
`packages/shared/src/sprites.ts`). On `npc-kesh`, `hand` (where a thrown thing leaves his hand) goes on every
frame of `toss` (`NPC_POINT_ANIMS`). Nothing else may carry a point.

```json
"points": {
  "tip": { "heavy_charge_S_0": [30, 40], "heavy_charge_S_1": [29, 41] },
  "hand": { "haul_throw_E_0": [38, 37] }
}
```

- Coordinates are the frame's source pixels, what `contact.png`'s tile of it shows before placing: after any
  downscale and `flipX`, like `fixes` and `skin`.
- The pipeline moves each point with its frame (step 8): the same horizontal centring and `ground` shift, and
  the same `flipX`. The sheet stores the result in cell pixels.
- **Mirrored facings inherit.** A facing built with `flipX` from another facing's files (the same `src`, read
  unmirrored by another facing of the same animation that lists the same source frame) takes that facing's
  point, mirrored (`x` becomes `width − 1 − x`), unless the recipe lists its own for that frame. So kindled-ash's
  W haul, mirrored from E, needs no points of its own.
- A finished build fails on a missing required point; a draft reports it (summary and "Points" in the report).
- `points.png` shows every point; the report lists them per frame, in the cell and in source pixels, with
  `<twin>, mirrored` for an inherited one.
- kindled-ash's first points were measured once by `tools/measure-points.py` from the finished sheet (the
  blade's husk-shell/watcher-stone run for `tip`, the skin mask for `hand`; see the script). From then on they
  are recipe data: correct a point by editing the recipe and rebuilding.

## Kinds

The sheet's name decides its kind, and the kind its cell, facings and animation table (`spriteSheetSpec` in
`packages/shared/src/sprites.ts`; the tables are in `sprites.md` §4). A finished (non-draft) sheet carries its
table: every animation, every facing it lists, every frame, and nothing else.

**Milestones.** Each row of a table has a `milestone`, the milestone that first uses it, and `REQUIRED_MILESTONE`
in `packages/shared/src/sprites.ts` (`"M1"` today) is the one finished sheets are complete for. A finished sheet
must carry every row at or before it; later rows are optional. An optional animation that is there must still
be complete: every facing in its row and the row's frame count. The sheathed Kindled's `carry_idle`, `carry_walk`,
`sit` and `lie_down` (#168: 3 frames, S and E) are M2 (nothing uses them before), so a finished sheathed sheet for
M1 may leave all four out; every other row is M1. The sheet test (`packages/shared/test`) reads the same rule. M2 Task 9, or whichever task
first uses carry or sit, moves `REQUIRED_MILESTONE` to `"M2"`; from then on those rows are required. A
draft's report lists the optional rows under its summary.

**Awaiting art.** A row on `ANIMS_AWAITING_ART` (`packages/shared/src/sprites.ts`) is optional in the same way,
whatever its milestone, until MAIN takes it off the list (`sprites.md` §4); its report lists it as
`<name> (awaiting art)`. The Kindled's `run` (8 frames, 8 facings, looping, M1) came off it
when kindled-ash's run landed (#46), so every finished Kindled sheet carries it, its frames listed from the first
contact (frame 0 is a foot landing). The M1 polish (ART 2026-10-17) put the Kindled's `run_start` and
`run_stop` (2 frames each at 20 fps, 8 facings, played once) and `run_back` (4 frames, 8 facings, looping by
distance, nominal 12 fps) on it; the two transitions came off when ART's frames landed (#72), so every finished
Kindled sheet carries them. `run_back` came off with the backwards-run job (#74); the list is empty again. `run` grounds like `walk` (`"frame"` by default; set `ground` to
`{ "ref": i }` to keep a flight phase off the floor, as kindled-ash does).

| Prefix | Kind | Cell | Facings | Table | Palette and mask |
|---|---|---|---|---|---|
| `kindled-` | `kindled` | 96×80 | per animation (8, 4 or 2) | `KINDLED_ANIMS` | yes |
| `husk-` | `husk` | 64×64 | none | the Husk's own in `HUSK_TABLES` (`peeling`, `nutshell`); a Husk without one builds only as a draft | no |
| `npc-` | `npc` | 64×64, or its own (`NPC_CELLS`: `npc-kesh` on the tall 96×128 cell) | all 8, except rows without facings (Kesh's seated rows: one strip each, `src` and `frames` on the animation, as a prop's) | `NPC_ANIMS`: `idle` 2 frames at 2 fps, `walk` 6 at 10, both looping; or its own (`NPC_TABLES`: Kesh's `fish`, `talk`, `toss`, sprites.md §4) | no |
| `prop-` | `prop` | 64×64, or the tall prop cell 96×128 with the origin at (48, 118) for a prop in `PROP_CELLS` (`prop-twisted-tree`; `sprites.md` §2) | none | the prop's own in `PROP_TABLES` when it has one (`chest`: `closed` 1–2 frames at the recipe's `fps`, `opening` 4 at 12, `open` 1 held; a finished sheet carries all three, a draft any subset); else `idle` only, 1–8 frames, at the recipe's `fps` (default 8), looping with more than one frame | no |
| `tiles-` | `tiles` | each piece its own size: 32×32, doors 64×32 or 32×64 | none | the pieces of the set's rule (`cave` or `shore`) and, with doors, the door animations of `packages/shared/src/tiles.ts` (`sprites.md` §10), listed under `pieces` | no |

Husk `telegraph*` frames may carry the two telegraph colours (they are pre-tinted); every other frame may not.

**A prop with its own table** (G1.5f) is built like a Husk: its animations are the table's names, in the table's
order, and only the rows the recipe rates (`fromRecipe` in `packages/shared/src/sprites.ts`: `idle` of a prop
without a table, the chest's `closed`) take `fps` and choose their frame count, within the row's range; the rest
have the table's count and rate. The chest's `closed` with 2 frames loops (the glint), with 1 it holds; `opening`
plays once and holds; `open` holds.

Frame names are `<anim>_<FACING>_<n>` with facings and `<anim>_<n>` without; `n` counts the recipe's
`frames` list from 0, whatever the source indices are.

A pick that is too tall is trimmed by whole rows by you, into `art/clean/`, before it reaches a recipe;
the pipeline never does it. The same goes for a stubby blade or anything else that needs drawing. A tall prop is
the exception by design: its cell is taller (`PROP_CELLS`, declared in shared code, not in the recipe), and a
source up to 96×128 is placed on it like any other frame, its lowest opaque row on cell row 117, centred on x 48.

### Tiles

A `tiles-<set>` recipe (G1.5e) builds a tile sheet (`sprites.md` §10): it lists pieces rather than animations,
declares its set (`rule`, `doors`; M2 Task 3c), with the weights the sheet carries (`floorWeights`, and optionally
the mid weights of its rule), and always `"outline": "other"`.

```json
{
  "sheet": "tiles-cave",
  "kind": "tiles",
  "outline": "other",
  "draft": true,
  "floorWeights": [6, 3, 2, 1],
  "faceMidWeights": [3, 1],
  "topMidWeights": [3, 1],
  "pieces": {
    "floor_0": { "src": "art/clean/tiles-cave/floor_0.png" },
    "door_n_opening": { "src": "art/clean/tiles-cave/door_n_opening", "frames": [0, 1, 2, 3, 4, 5] }
  }
}
```

```json
{
  "sheet": "tiles-holding",
  "kind": "tiles",
  "outline": "other",
  "draft": false,
  "rule": "shore",
  "doors": false,
  "floorWeights": [6, 3, 2, 1],
  "dropMidWeights": [3, 1],
  "pieces": {
    "floor_0": { "src": "art/clean/tiles-holding/floor_0.png" },
    "drop_mid_0": { "src": "art/clean/tiles-holding/drop_mid_0.png" },
    "lip_n": { "src": "art/clean/tiles-holding/lip_n.png" }
  }
}
```

- **The set.** `rule` is `"cave"` (default: walls rising from the floor, the rooms of `rooms.json`) or `"shore"`
  (an island's edge dropping into the Hollow, the holding). `doors` is `true` (default) or `false`. Together they
  decide the pieces a finished sheet carries and nothing else may be listed: a shore recipe refuses a cave piece
  (`pieces.shade_n is not a piece of the shore rule`), a cave recipe a shore piece, and a doorless recipe any door
  piece (`pieces.door_n_closed is a door piece, but this set has no doors ("doors": false)`). The wall weights are
  the cave's and `dropMidWeights` the shore's; the other rule's weights are refused.
- **Pieces.** Every static piece of the rule is one frame: `src` and, optionally, `"frames": [i]` (default `[0]`).
  The cave's: `floor_0` … `floor_3`, `shade_*`, `face_*`, `top_*`, `corner_nw`, `corner_ne`. The shore's: the
  floors, `drop_mid_0`, `drop_mid_1`, `drop_w`, `drop_e`, `drop_we`, `drop_corner_w`, `drop_corner_e`, `lip_n`,
  `lip_w`, `lip_e`, `lip_nw`, `lip_ne`. With doors, each door animation (`door_n_closed`, `door_n_opening`,
  `door_n_open`, the same for `door_w` and `door_e`) lists its source frames in order: 1, 6 and 1. A piece may set
  `"despeckle": true`. `downscale` and `flipX` are not piece fields: nothing is scaled or mirrored.
- **Frame names.** A static piece's frame is its own name (`floor_0`); a door's are `<anim>_<n>`
  (`door_n_opening_3`). `fixes` and `remap`'s `frames` take these; `remap`'s `anims` takes piece names.
- **The steps** are the props': read, `fixes`, `remap`, the reserved-colour check, the snap, the outline by role,
  and `despeckle` where asked. The differences:
  - **No placement.** A piece's source must already be the piece's exact size (32×32, 64×32 or 32×64); otherwise
    the build fails, naming the piece and both sizes. Nothing is ever scaled or shifted.
  - **The outline is drawn only against transparency inside the piece.** A piece's border is where it meets the
    next piece, not an edge: an opaque pixel on the border is neither recoloured nor an outline gap.
  - No skin mask, no ground, no bob or seam checks.
  - **Opacity**, per piece (`TileOpacity` in `packages/shared/src/tiles.ts`). Cave: `floor_*`, `face_*`, `top_*`
    and every door frame must be fully opaque; shades and corners may be transparent. Shore: the floors are fully
    opaque; `drop_mid_*`, `drop_w`, `drop_e` and `drop_we` must be opaque in their top row, where they meet the
    floor above (their dither into hollow-deep below may end in transparent rows); the two outer corners and the
    lips may be transparent anywhere.
- **Weights.** `floorWeights` (four positive integers) is required. The mid weights (two positive integers each,
  for `*_mid_0` and `*_mid_1`) are optional and written to the sheet's `tiles` block only when given; absent, the
  engine and `rooms.png` pick the two plain variants evenly. `tiles-cave` uses `[3, 1]` for both wall weights, so
  the spare plain face and top show about a quarter of the time instead of reading as a pattern; `tiles-holding`
  uses `[3, 1]` for the drops.
- **Packing.** In the contract's order, left to right in rows of at most 256 px, each row as tall as its tallest
  frame; door frames stay whole, never split into cells. The JSON is `sprites.md` §10: named frames, the door
  `anims` (none without doors), `meta` (`version` "2", `pixelScale` 1, `app` `"iot-art-pipeline"`) and the `tiles`
  block, with `rule` and `doors` written only when they are not the defaults.
- **Finished and draft.** A finished recipe carries every piece of its rule and, with doors, every door frame. A
  draft may hold any subset; its report lists what's missing, and so does `rooms.png`.
- **Review.** `contact.png`: every built piece at 2× on the floor #D9D2E9 (left) and the wall face #5B5478
  (right), a row each for the floors, shades, faces, tops and corners (a shore set: floors, drops, lips), then a
  row per door animation. **`rooms.png`: every template of the set's rule drawn with `tileAt` and the built pieces,
  at 1×, doors closed**, one under the other on hollow-deep, 16 px apart: a cave set draws the rooms of
  `rooms.json` (a doorless cave set only those without a door, so none today), a shore set the holding's layouts
  of `holding.json`. In a draft a missing piece draws as a hollow-deep box with a 1 px telegraph-pink cross corner
  to corner (a review image never ships, so the pink is fine). `report.md` and `report.json` list the set, the
  pieces (source, size, off-palette pixels, ΔE, outline gaps, colours, holes), what's missing, each room with the
  pieces it needed that are missing, the remap rules and the snapped colours.

## The steps, per frame, in order

1. **Read.** Loads the frame. Any alpha other than 0 or 255 fails. With `downscale`, every k×k block must
   be one colour, then it is reduced; otherwise nothing is scaled. A GIF is split into frames, and a frame
   whose delay is n times the shortest becomes n frames (an export merges identical frames). With `flipX`,
   the frame is then mirrored left to right; every later step sees the mirrored frame.
2. **Select.** The recipe's `frames`, in order. Nothing else is guessed.
3. **Fixes.** The recipe's pixel fixes. Nothing else edits the art by the pixel.
4. **Remap.** The recipe's `remap` rules, in order, on the source frame (after any downscale and the
   fixes): each opaque pixel takes the first rule that applies to the frame, takes in the pixel and matches
   its colour, and becomes that rule's token. See "Remap". The report counts each rule's pixels per
   animation.
5. **Reserved colours.** For each opaque pixel, the nearest of the 32 tokens in OKLab. Fails if that is
   #FFFFFF (hit flash) or #FFE7A3 (perfect dodge), or #E0457B / #8E2550 outside a `telegraph*` frame.
6. **Snap.** Every opaque pixel to the nearest of the 28 whitelist colours (plus the two telegraph colours
   in telegraph frames), in OKLab, Euclidean. Distances equal to 1/10 000 ΔE are a tie, and a tie takes the
   token that comes first in `palette.json`. Reported per frame: how many pixels moved, the largest ΔE
   (OKLab distance × 100).
7. **Outline by role.** An edge pixel is opaque and 4-adjacent to transparency or the frame's border. Edge
   pixels in dream-night, hollow-deep or sleeper-night become the role's outline colour; interior pixels
   stay. Reported: edge pixels in any other colour (outline gaps) and, on non-player sheets, interior
   dream-night pixels. For a tile piece only transparency inside the piece makes an edge, never its border
   ("Tiles").
8. **Place in the cell.** Horizontally by the frame's canvas centre: the frame's column
   `floor(width / 2)` goes on the origin's column, whatever the bounding box (a blade on one side never
   shifts the body). A mirrored frame is placed the same way. Vertically by `ground`:
   - `"frame"`: the frame's lowest opaque row goes on the soles row (cell row 63 for the Kindled, 53 for
     the rest);
   - `{ "ref": i }`: source frame `i`'s lowest opaque row sets one shift for every frame of that
     animation and facing, so a blade or a fall can go below the feet. In v3 output frame 0 is the
     rotation, and it can be the reference without being kept;
   - `"canvas"`: trust the canvas: row 53 goes on the soles row (in a frame taller than 64, the row 53 of
     a 64 px canvas centred in it, `53 + floor((height − 64) / 2)`). For files you have already cleaned.

   The report gives each frame's shift (rows moved against trusting the canvas, positive down; raw
   rotations and frames drift 0–4 rows) and where its (0, 0) landed. Nothing is cropped: an opaque pixel
   outside the cell, or on its outer 1 px ring (which the sheet test reads as clipping), fails.
   The frame's `points` move with it (its own, or its twin's mirrored; see "Points"); a point that lands
   outside the cell or on its ring fails too.
9. **Despeckle** (only with `"despeckle": true`). A single pixel whose 8 neighbours are all one other
   opaque colour takes that colour. The report counts them.
10. **The skin mask** (Kindled). After the snap and the outline: the 4-connected regions of the drawn
   tone's two skin colours, unwritten-sail #8C7F6E and unwritten-tar #5E5448. `skin.remove` takes pixels
   out first (never masked, never a problem); then a region is skin if `skin.add` marks one of its pixels,
   if it holds at least one #8C7F6E pixel, or if it touches a freckle (#F2B65A). The face, neck and hands
   mix both colours, so they are in. Every other region breaks your rule that the skin colours are for
   skin only (2026-10-15): a finished sheet fails and lists each one (frame, box, pixel count); a draft
   reports the same list. Resolve each with `skin.add` if it is skin, or a `fixes` recolour (to
   watcher-iron, the bronze ramp, sleeper-ochre…) if it isn't. Freckles and eyes are never in the mask.
   The report counts masked pixels per frame.
11. **Pack and write** (above).

## Remap

Generators draw neutral greys that have no exact whitelist match, so the snap sends them by distance to
whichever ramp is nearest: a blade grey to the tan or the lavender, a cloth grey into the skin. The style
sheet says a recipe maps them to the right ramp before the snap, never by luck; `remap` is how. A `fixes`
recolour still works for a single pixel; a `remap` rule covers a colour across every frame.

```json
"remap": [
  { "from": ["#bebfc2", "#c0bebd"], "to": "husk-shell" },
  { "near": "#b5b6b5", "within": 4, "to": "watcher-stone", "anims": ["walk", "light_1"], "facings": ["SE", "E"] },
  { "near": "#7c7166", "within": 3, "to": "watcher-iron", "exclude": "face" },
  { "near": "#6e6357", "within": 3, "to": "watcher-bronze", "frames": ["light_1_E_1"], "exclude": [[30, 36, 34, 40]] },
  { "from": ["#959ca7"], "to": "watcher-stone", "frames": ["walk_SE_2"], "box": [38, 28, 46, 44] }
]
```

| Key | Meaning |
|---|---|
| `from` | A list of exact source colours (`"#rrggbb"`). |
| `near`, `within` | Every opaque source colour within `within` of `near`, inclusive. The distance is ΔE in OKLab × 100, the same units the report prints. A rule has `from` or `near`, never both. |
| `to` | The token the pixels become, by name (`"watcher-stone"`, not a hex): one of the 28 whitelist tokens, or a telegraph token in a rule that applies only to `telegraph*` frames. |
| `anims` | Only these animations (names this recipe builds). |
| `facings` | Only these facings (Kindled and NPC sheets). |
| `frames` | Only these output frames (`walk_S_2`). |
| `box` | Only inside these rectangles: one `[x0, y0, x1, y1]` or a list of them, corners included, in the source frame's pixels after any `downscale` and `flipX` (the coordinates of `fixes` and `skin`). |
| `exclude` | Skip pixels: `"face"`, a rectangle, or a list of both (`["face", [12, 30, 16, 34]]`). |

- **Order.** A pixel takes the first rule that matches it, so put narrow rules (a hand, one frame) before the
  broad ones they carve out of.
- **Scopes.** Without one a rule applies to every frame. `anims`, `facings`, `frames` and `box` narrow it, all
  together. A hand moves between frames, so a `box` usually comes with `frames`.
- **`exclude: "face"`** skips the face in each source frame: the bounding box of the pixels that snap to the
  freckle colour (spark-amber), grown by 3 px. A frame with no freckle pixels (a back view) has no face, so
  nothing is excluded there. This keeps a skin-coloured grey on the face out of a rule meant for the cloth.
- **What it can't do.** A rule never reads the snapped colours or another rule's output: each matches the
  source colour as the fixes left it.
- **Stale rules.** A rule that takes no pixel in any frame it applies to fails a finished build, so stale
  rules don't pile up; in a draft the report lists it instead.

### Writing rules from the report

`report.md` lists, under "Off-palette colours the snap moved", the 20 source colours with the most pixels
that reached the snap off the whitelist (after `remap`): each with its pixel count, the token the snap sent
it to and how far (ΔE), that token's ramp, and the frames it appears in (`walk_S 0–5` is `walk_S_0` to
`walk_S_5`). The ramp is the style sheet's material rows (`art/anchors/style-sheet.md`, "Colour"), kept as a
map in `packages/art-pipeline/src/materials.ts` (a test fails when the two disagree): `skin`, `cloth`,
`steel`, `leather`, `shell` and so on. A grey whose ramp is not its material is the next rule to write. The
"Remap" section shows each rule's pixels per animation, so a rule that takes too much or too little shows.

## Checks that are reported, not fixed

| Check | Applies to | Flag |
|---|---|---|
| Loop seam: pixels changed from the last frame to the first, against the mean change between neighbours in the cycle | looping animations (the table's `loop`) | above 1.5× the mean |
| Body bob: each frame's top opaque row, as rows above the soles | `idle`, `walk` | a range above 2 px (the style sheet allows 2 px at B) |
| Held frames: identical neighbouring frames | every animation | any |
| Colours per frame | every frame | more than 12 |

The report also lists what a draft is missing against the contract's table, the optional (after
`REQUIRED_MILESTONE`) rows of that table, each `remap` rule's pixels per animation, and the top 20
off-palette source colours (see "Remap").

## Failure messages

Every failure names the recipe or the frame, and the pixel where there is one. Several problems in one
recipe are listed together. Coordinates are in the source frame's pixels (mirrored, for a `flipX` source)
unless the message says otherwise; read failures give the file's own.

### Recipes

| Message | What to do |
|---|---|
| `art/sheets/<s>.json does not exist` / `is not valid JSON: …` | Check the name; fix the JSON syntax. |
| `<file>: a recipe is a JSON object` | The file must hold one `{ … }`. |
| `<file>: <path> is not a recipe field` | A misspelt or unsupported key. Remove or rename it (fields above). |
| `sheet must be a lowercase name like "kindled-ash"` / `sheet is "<x>" but the file is <y>.json` | Make `sheet` match the file name. |
| `kind must be one of kindled, husk, npc, prop, tiles` | Pick one. |
| `sheet "<s>" has no known kind: a sheet name starts with kindled-, husk-, npc-, prop-, tiles-` | Rename the sheet (and the file) with its kind's prefix. |
| `kind is <k> but the name "<s>" makes it <k2>` | The name decides how the engine and the sheet test treat a sheet; rename the sheet or fix the kind. |
| `anims.<a>.fps is only for props …` / `is only for <rated> (<a> takes its rate from the prop animation table)` / `must be a whole number, 0 or more` | Other kinds, and a prop table's fixed rows (the chest's `opening`, `open`), take their rates from the table; `fps` goes on `idle`, or the chest's `closed`. |
| `outline must be "player" or "other"` / `outline is "player" but only Kindled sheets use the player outline` | Use `"other"` for everyone but the player. |
| `draft must be true or false` | Say which it is. |
| `anims must be an object with at least one animation` | Add an animation. |
| `anims.<a> is not an animation name …` / `is not in the <kind> animation table (…)` | Use a name from the table (`sprites.md` §4). |
| `anims.<a>.facings must be an object with at least one facing` | Kindled and NPC animations list their sources under `facings`. |
| `anims.<a>.facings.<F> is not a facing of <a> (…)` | `hit`, `death` and `carry_*` have S, E, N, W; `sit` has S, E. |
| `… must be an object with "src" and "frames"` | Give a source both. |
| `….src must be a repo-relative path under art/` | Use a path like `art/raw/…` or `art/clean/…`, no `..`. |
| `….src <path> does not exist` / `<path>/frame-<n>.png does not exist` | Fix the path or the frame index (also the `ground` ref frame). |
| `<path> is a single PNG: its only frame is 0` | Use `"frames": [0]`, or point at a folder of frames. |
| `<path> is not a folder of frame-<n>.png, a .png or a .gif` | Convert the source to one of these. |
| `….frames must be a non-empty list of source frame indices` | Whole numbers from 0. |
| `….downscale must be a whole number, 2 or more` | Leave it out for a 1× delivery. |
| `….flipX must be true or false` | Leave it out for an unmirrored source. |
| `….ground must be "frame", "canvas" or { "ref": <source frame index> }` | See step 8. |
| `….despeckle must be true or false` | |
| `fixes must be a list` / `fixes[i] must be an object` / `fixes[i].pixels must be a non-empty list` | Shape: `[{ "frame": …, "pixels": [[x, y, colour], …] }]`. |
| `….frame names "<f>", which is not a frame this recipe builds` (also under `skin`) | Use an output frame name (`walk_S_1`): the animation, the facing and the position in `frames`. |
| `fixes[i].pixels[j] must be [x, y, "#rrggbb"] or [x, y, null]` / `must set a "#rrggbb" colour or null` | Fix the entry's shape. |
| `fixes[i].pixels[j] sets <hex>, which is not a whitelist colour` | Pick one of the 28 (`art/anchors/style-sheet.md`); telegraph colours only in telegraph frames. |
| `remap must be a list of rules` / `remap[i] must be an object` / `remap[i].<k> is not a remap field` | Fix the rule's shape (keys in "Remap"). |
| `remap[i] needs "from" (exact colours) or "near" with "within"` / `has both "from" and "near"; a rule matches by one or the other` | Give a rule one way to match. |
| `remap[i].from must be a non-empty list of "#rrggbb" colours` / `remap[i].from[j] is …, not a "#rrggbb" colour` / `remap[i].near is …, not a "#rrggbb" colour` | Use six-digit hex colours, as the report prints them. |
| `remap[i].within is missing: "near" needs a distance (ΔE)` / `must be a number above 0 (ΔE, as the report prints it)` / `goes with "near", not "from"` | `within` belongs to `near`. |
| `remap[i].to must name a whitelist token, like "watcher-stone"` / `is "<x>", which is not a palette token (name a whitelist token, not a hex)` / `is "<x>", which is not a whitelist token` | Name one of the 28 tokens (`palette.json`, the style sheet). |
| `remap[i].to is "<x>", a reserved colour no sheet may use` | spark-glow and signal-hit are never in a sheet. |
| `remap[i].to is "<x>", which only telegraph* frames may use, but the rule also applies to <frame>; narrow it with "anims" or "frames"` | Scope a telegraph rule to the telegraph frames. |
| `remap[i].anims[j] is "<a>", which is not an animation of this recipe` / `remap[i].facings[j] is "<f>", which is not a facing (…)` / `remap[i].frames[j] names "<f>", which is not a frame this recipe builds` / `… must be a non-empty list of …` | Name what the recipe builds. |
| `remap[i].facings is only for kinds with facings (kindled, npc)` | Husks and props have no facings; scope by `anims` or `frames`. |
| `remap[i].box must be [x0, y0, x1, y1] (…) or a non-empty list of them` / `remap[i].exclude must be "face", [x0, y0, x1, y1] (…), or a non-empty list of them` | Corners included, `x0 ≤ x1`, `y0 ≤ y1`. |
| `skin is only for Kindled sheets …` / `skin must be an object with "add" and/or "remove"` / `skin.<add/remove> must map frame names …` / `skin.<w>.<f> must be a non-empty list of [x, y] pixels or [[x0, y0], [x1, y1]] rectangles` | Fix the `skin` block's shape. |
| `points must map point names to frames: …` / `points.<p> must map output frame names to [x, y]` | Shape: `{ "tip": { "<frame>": [x, y] } }`. |
| `points.<p> is not a point name (tip, hand)` | Use `tip` or `hand` (`sprites.md` §5). |
| `points.<p>.<f> names "<f>", which is not a frame this recipe builds` | Use an output frame name (`heavy_charge_S_0`). |
| `points.<p>.<f> is on <anim>, which carries no <p> point (on <sheet>, <p> goes on …)` | On a Kindled sheet `tip` goes on `heavy_charge` and `hand` on the four `haul_*` animations; on `npc-kesh` `hand` goes on `toss` (`NPC_POINT_ANIMS`); other sheets carry none. |
| `points.<p>.<f> must be [x, y], whole pixels in the frame's source` | Two whole numbers from 0. |
| `anims is not a recipe field` (a tiles recipe) / `floorWeights is not a recipe field` (any other) | A tiles recipe has `pieces`, `floorWeights` and its set (`rule`, `doors`) in place of `anims`, `skin` and `points`. |
| `rule must be one of cave, shore` / `doors must be true or false` | Tiles: the set's rule and doors (sprites.md §10). |
| `faceMidWeights is for the cave rule (face_mid_0 and face_mid_1), and this set's rule is shore` (and `topMidWeights`; `dropMidWeights is for the shore rule …` on a cave set) | Tiles: each rule has its own mid weights; drop the other's. |
| `pieces.<p> is a door piece, but this set has no doors ("doors": false)` | Tiles: a doorless set carries no door piece; remove it, or set `"doors": true`. |
| `pieces.<p> is not a piece of the <rule> rule` | Tiles: the piece belongs to the other rule (`sprites.md` §10 lists each rule's). |
| `floorWeights must be four positive integers (the weights of floor_0 … floor_3)` | One whole number above 0 per floor piece. |
| `faceMidWeights must be two positive integers (the weights of face_mid_0 and face_mid_1)` / `topMidWeights …` | Two whole numbers above 0, or leave the field out for an even pick. |
| `pieces must be an object with at least one piece` | Add a piece. |
| `pieces.<p> is not a tile piece (…)` | Use a name from the list (`sprites.md` §10); a door's pieces are its animations (`door_n_opening`). |
| `pieces.<p> must be an object with "src" (and "frames" for a door animation)` / `pieces.<p>.<k> is not a piece field` | A piece has `src`, `frames` and `despeckle` only. |
| `pieces.<p>.frames must list the <n> source frames of <p>, in order` | A door animation names its source frames. |
| `pieces.<p>.frames lists <n> frames; <p> is one frame` / `…; <p> has <m>` | A static piece is one frame; a door animation has the contract's count (fewer only in a draft). |
| `pieces.<p>.despeckle must be true or false` | |

### Building

| Message | What to do |
|---|---|
| `<frame> (<src> frame <n>): pixel (x, y) has alpha <a>; only 0 or 255 are allowed` | A soft or semi-transparent pixel in the source. Clean the file into `art/clean/` (make it opaque or clear it) and point the recipe there. |
| `<frame> (…): <w>×<h> is not a multiple of the downscale <k>` | Wrong `downscale`, or the delivery was cropped. |
| `<frame> (…): the k×k block at (x, y) is not one colour, so it cannot be reduced by k` | The file is not a clean ×k delivery (coordinates are in the large file). Check `k`; otherwise clean the file. |
| `<gif>: GIF frame <i> lasts <d> cs, not a whole multiple of the shortest (<s> cs)` | Re-export the GIF with even timing, or export frames as PNGs. |
| `<frame> (…): the GIF has <n> frames after splitting, so there is no frame <i>` | Fix the index. |
| `<frame>: the fix at (x, y) is outside the <w>×<h> source frame` | Fix coordinates are in source pixels (after any downscale). |
| `art/sheets/<s>.json: remap[i].box [x0, y0, x1, y1] reaches outside the <w>×<h> source frame of <frame>` (also `remap[i].exclude`) | Checked when the frames are read, in drafts too: rectangles are in that frame's source pixels (after any downscale and `flipX`). Fix the rectangle, or scope the rule with `frames` to the frames it fits. |
| `<sheet>: remap[i] (<rule>) matches no pixel in any frame it applies to; remove it, or fix its colours or scope` | A stale rule: the colours are gone (a new source, an earlier rule takes them) or the scope misses. Remove or fix it. In a draft this is reported, not failed. |
| `<frame>: pixel (x, y) is <hex>, nearest to the reserved signal-hit #ffffff` (or `spark-glow #ffe7a3`) | Pure white or the dodge glow can't be in a sheet. Recolour the pixel with `fixes` (or clean the file). |
| `… nearest to the reserved signal-telegraph …, which only telegraph frames may use` | The pink is for `telegraph*` frames only. Recolour it, or use the frames in a telegraph animation. |
| `<frame>: the frame is empty` / `<key>: ground ref frame <i> is empty` | The frame has no opaque pixel; pick another frame or ref. |
| `<frame>: placed at (dx, dy) in the <w>×<h> cell, source pixels (…) would fall outside it or on its outer 1 px ring; nothing is cropped` | Something reaches past the cell. Check `ground` (a `ref` that is far off this frame?), or trim the art into `art/clean/`. If the action genuinely needs more room, ask MAIN for a bigger cell. |
| `art/sheets/<s>.json: points.<p>.<f> [x, y] is outside the <w>×<h> source frame` | Checked when the frames are read, in drafts too: points are in that frame's source pixels (after any downscale and `flipX`). |
| `<frame>: points.<p> (mirrored from <twin>) at source (x, y) lands at (cx, cy), outside the <w>×<h> cell or on its outer 1 px ring` | The point is off the art: check its coordinates (or the twin's, for an inherited one) against the frame in `contact.png`. In drafts too. |
| `<sheet>: <frame> has no <p> point (points.<p>.<frame>)` | A finished sheet carries every required point: add it, or keep `"draft": true` (a draft reports it). A mirrored facing inherits only from an unmirrored facing of the same animation reading the same files. |
| `<frame>: skin.add marks (x, y), which is not unwritten-sail or unwritten-tar after the snap; only skin colours can be masked` | Point `skin.add` at a skin-coloured pixel of the region. |
| `<frame>: a region of <n> px in the skin colours at [[x0, y0], [x1, y1]] (source pixels) has no unwritten-sail pixel and touches no freckle; add it with skin.add if it is skin, or recolour it with fixes if not` | Step 10. Look at the box in the frame (and `tones.png`); `skin.add` with any pixel of it if it is skin, otherwise `fixes` to recolour the region. In a draft this is reported, not failed. |
| `<sheet>: <key> is missing (a finished sheet carries every animation and facing)` / `<sheet>: <key> has <n> frames; the table says <m>` | A non-draft must be complete up to `REQUIRED_MILESTONE`. Add what's missing, or keep `"draft": true`. |
| `<sheet>: <key> is missing (<anim> is optional until <M>, but a finished sheet that has it carries every facing)` | An optional animation is all or nothing: add its other facings, or leave it out entirely. |
| `<sheet>: the sprite contract has no animation table (frame counts and rates) for this husk yet, so only a draft can be built` | A new enemy needs its table in `HUSK_TABLES` first; build a draft and ask MAIN. |
| `<sheet>: a prop's idle has 1 to 8 frames, not <n>` / `a prop's closed has 1 to 2 frames, not <n>` | Pick a count in the range: at most 8 for `idle`, 1 or 2 for the chest's `closed`. |
| `<sheet>: no masked pixel is <hex>; every swap key needs some skin in it` | The sheet test needs both skin colours under the mask somewhere. Check the skin is still in the clay ramp after the snap. |
| `<sheet>: <n> frames of <w>×<h> need a <W>×<H> sheet; the most is 2048×2048` | Too many frames for one sheet; ask MAIN to split it. |
| `<frame> (<src> frame <n>): the source is <w>×<h>, but <piece> is <W>×<H>; a piece's source must be its exact size (nothing is scaled or shifted)` | Tiles: crop or redraw the piece to its size in `art/clean/`. |
| `<sheet>: <piece> is missing (a finished tile sheet carries every piece of its rule[ and every door frame])` / `<sheet>: <piece> has <n> frames; the contract says <m>` | Tiles: add it, or keep `"draft": true` (a draft reports it). |
| `<sheet>: <frame> has <n> transparent pixels, the first at (x, y); floor, face, top and door pieces are fully opaque` | Tiles: fill the holes (`fixes`, or the cleaned file). In a draft this is reported, not failed. |
| `<sheet>: <frame> has <n> transparent pixels in its top row, the first at (x, y); a drop is opaque at the top, where it meets the floor above (its dither below may be transparent)` | Shore tiles: fill the drop's top row; the rows below may dither out. |
| `holding.json: <layout>: the void cell at (c, r) is a one-cell notch (ground at NW and NE but not N); no shore piece draws it` / `holding.json: <layout>: has D cells at …, but the tile set has no doors (doors: false)` | A shore set's `rooms.png` draws the holding's layouts: the layout breaks the shore rule's constraints (the layout validator refuses it too). |
| `rooms.json: <template>: the D cells at (c, r) … are not a pair; …` / `… are a south door; …` / `… are not in the north, west or east border wall, …` | A room template has a door no piece can draw (the shared test over `rooms.json` fails too). Ask MAIN: a new template needs its door piece in the contract first. |

### Checking

| Message | What to do |
|---|---|
| `<output> is missing: run pnpm art:build <sheet>` | Build and commit the output. |
| `<output> differs from what art/sheets/<sheet>.json builds: run pnpm art:build <sheet> (never edit a built file)` | Rebuild and commit. If you edited a built file by hand, move that change into the recipe or into a cleaned source file. |
| `<sheet>: <any build failure>` | The recipe no longer builds (a source moved, the palette or contract changed). Fix it as above. |
| `<script> changed since it was pinned: run pnpm art:pin <script> and commit what it writes` | Rerun it with `pnpm art:pin` and commit the lock and the files it lists. |
| `<file>, read by <script>, changed since the script was pinned: …` | Something the script draws from changed (the palette, `items.json`, a raw frame, a sheet it reads). Rerun it the same way; if its output changes, check it. |
| `the pinned part of <file> (<fields>), read by <script>, changed since the script was pinned: …` | The part of a `jsonFields` file the scripts draw from changed (a new or renamed item id, a palette colour), the file no longer parses, or its list of fields was edited. Rerun the script with `pnpm art:pin`; for a new item, first add its icon and its place in `ORDER`. |
| `<file> is in jsonFields of … but no pinned script reads it: remove it` | No pinned script reads that file any more: remove its list from the lock. |
| `…: jsonFields must map a .json path to a list of fields such as "items/*/id"` | The lock's `jsonFields` is malformed: each entry is a `.json` path and a non-empty list of `/`-joined keys. |
| `<file>, read by <script>, is missing: …` | Restore the file, or change the script so it no longer reads it, and rerun. |
| `<file> differs from what <script> draws: … (never edit a drawn file by hand)` / `<file> is missing: run pnpm art:pin <script> …` | The drawn file was edited or deleted. Move the change into the script and rerun it. |
| `<script> is not pinned: run pnpm art:pin <script> and commit packages/art-pipeline/hand-drawn.lock.json, or add it to its skip list with the reason` | A new script under `art/clean/` or one of the lock's `roots`: pin it, or skip it with the reason if it takes arguments or only reports. |
| `<root> is in roots of … but no longer exists: remove it` / `… but is neither a folder nor a .py file: remove it` | A folder or script named in the lock's `roots` was moved or deleted (or the entry names another kind of file): fix or remove the entry. |
| `…: roots must list repo-relative folders or .py files such as "tools", each once, without a trailing slash` | The lock's `roots` is malformed: a list of repo-relative paths, no `..`, no leading or trailing `/`, none twice. |
| `<arg> names no script under art/clean/ or the roots of …` (from `art:pin`) | The path or folder given to `art:pin` holds no script the lock covers: check the spelling, or add its folder to `roots`. |
| `<script> is pinned in … but no longer exists` / `<script> is in the skip list of … but no longer exists: remove it` | A script was moved or deleted: `pnpm art:pin --all`, or remove its `skip` line. |
| `<script> wrote no committed file: …` (from `art:pin`) | The script wrote nothing tracked by git and nothing imports it: skip it with the reason. |
| `<script> failed (exit <n>): …` (from `art:pin`) | The script itself failed; its last lines of output follow. A `KeyError` on a `jsonFields` file means the script uses a field outside the pinned part: add the field to the list. |
| `<script> read <file> without open() or read_text(), so it saw more than the file's jsonFields part: …` (from `art:pin`) | The script read a `jsonFields` file in a way the tracer cannot serve the part through. Read it with `open()` or `Path.read_text()`, or remove the file's list so it is pinned whole. |
| `<file> has nothing at <field>, a field of its jsonFields in …` / `<file> is in jsonFields of … but does not exist` (from `art:pin`) | A list names a field or a file that is not there (a typo, a renamed key): fix the list. |
| `<script> writes <file>: a file a script writes cannot be in jsonFields of …` (from `art:pin`) | Remove the file's list; a file a script writes is pinned whole, as its output. |

## The first recipes (G1.2)

`kindled-ash` and `npc-tally` are drafts from Job 4's raw files (`art/raw/g13b-job4/`). They prove the
pipeline and are not production art: Job 4's player is the 48 px pick and predates the skin-colour rule,
so its belt, boots and blade grip show up as skin regions to resolve. Their review folders are in
`art/review/`.
