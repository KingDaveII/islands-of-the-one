# Controls

How input reaches the sim. The sim only ever sees one quantized input per tick (aim, movement,
buttons; [`combat.md`](combat.md) §1); everything here happens in the client
(`apps/client/src/game/controls.ts`, `gamepad.ts`, `keyboard.ts`). Every binding is **data**:
[`packages/shared/data/controls.json`](../../packages/shared/data/controls.json) holds the gamepad
presets (`presets[]`) and the keyboard/mouse bindings (`keyboard`). A key or pad button is bound to
**one action only per input context** in each layout (`packages/shared/test/controls.test.ts`).

## 0. Input contexts: Combat and Calm

The sim computes an **input context** as part of its state (`state.context`,
[`glossary.md`](glossary.md)):

- **Combat**: at least one hostile enemy in the room is awake (spawned in and alive). An unstruck
  Glowing Shell is not hostile.
- **Calm**: everything else, including cleared rooms and haze-banks.

A room turns Combat the instant a hostile wakes, and Calm `input.calmDelayMs` (500, `tuning.json`)
after the last hostile dies. The client reads the context from the sim state and resolves a button
to an action with it; the input log records the resolved action (Dodge or Interact), so replays
stay deterministic and never need the context. The sim ignores an Interact sent in Combat.

A binding in `controls.json` is a key, a list of alternates, or keys per context
(`{ "combat": ["Cross", "L1"], "calm": "L1" }`; a context left out is unbound there). A key bound in
both contexts must map to exactly one action in each.

## 1. Keyboard and mouse

The `keyboard` block, one key per action. Move and aim are not actions and stay fixed.

| Action                 | Key                                     |
| ---------------------- | --------------------------------------- |
| Move                   | WASD / arrows (8 directions); in build mode with a ghost up, one tile a press (below) |
| Aim                    | mouse, 360°                             |
| Light                  | LMB                                     |
| Hook-thrust (heavy)    | hold RMB                                |
| Dodge                  | Space (both contexts)                   |
| Haul (ability 1)       | MMB (the middle button), or 1           |
| Abilities 2 / 3        | 2 / 3 (locked for now)                  |
| Item 1 / Item 2        | Q / F                                   |
| Interact               | E, Calm only (chests open on contact)   |
| Rotate                 | R (turns the ghost in build mode, [`holding.md`](holding.md) §12) |
| Chart peek             | hold Tab (no function yet)              |
| Journal                | J (no function yet)                     |
| Inventory              | I (opens and closes the inventory screen) |
| Menu                   | Esc (back, on the controls screen; in a run, press again to leave, §6), or a click on the gear (§6) |
| Tuning / debug         | F2 / F3 (`tuning`, `debug`)             |
| Controls screen        | C on the start screen (`controls`)      |

**Build mode's ghost** (GAME DESIGN's ruling on #565; built in #566; [`holding.md`](holding.md) §12, "Aiming the
ghost with keys"). While a ghost is up, W A S D and the arrows move it one tile a press inside the plot, as the
pad's D-pad does; a held key does not repeat. They are move's fixed keys, not an action: nothing in `controls.json`,
nothing to rebind, no row on the controls screen. Enter places, R turns (`rotate`), Esc drops. After a key's step
the ghost stays on its tile wherever the pointer rests, until the mouse moves or a button is pressed; then it
follows the pointer again. With a ghost up Up and Down do not move the side list's focus (Tab still does); with no
ghost up they do, and W A S D do nothing.

The Haul's 1 is the only alternate (the middle button first: hints show its glyph); the old J/K
attacks and Shift dodge are gone. The menu keys (`menu`, `controls`, `tuning`, `debug`) are in the
same block so the start screen's hints draw them as glyphs through `keyboardBinding`. The middle button is captured on the game canvas, so it never
starts the browser's autoscroll.

## 2. Gamepad presets

The browser Gamepad API with the standard mapping. Glyph names are PlayStation-style in data and
in the UI (Cross, Circle, Square, Triangle, L1, R1, L2, R2, Up/Down/Left/Right); an Xbox pad maps the
same positions. L2/R2 are triggers: pressed past half travel.

`controls.json` holds the presets (`presets[]`, `defaultPreset`) and the keyboard bindings
(`keyboard`). A preset has an `id`, a `name`, its `aim` mode and `bindings`: one glyph (or a list of
alternates) per action. No button is bound twice within a preset.

| Action           | **Triggers** (default) | **Faces** (the previous layout) | **Left-stick aim**   |
| ---------------- | ---------------------- | ------------------------------- | -------------------- |
| light            | R1                     | Square                          | R1                   |
| heavy (hold)     | R2                     | Triangle, R2                    | R2                   |
| dodge            | L1                     | Cross (Combat), L1              | L1                   |
| ability 1 (Haul) | L2                     | Circle, R1                      | L2                   |
| ability 2 / 3    | Square / Triangle \*   | L2 / Up \*                      | Square / Triangle \* |
| interact         | Cross (Calm)           | Cross (Calm)                    | Cross (Calm)         |
| rotate           | build mode's R1 / L1 \*\* | build mode's R1 / L1 \*\*        | build mode's R1 / L1 \*\* |
| chart peek       | Circle                 | R3                              | Circle               |
| journal          | Down                   | Down                            | Down                 |
| inventory        | Touchpad, Select \*\*\* | Touchpad, Select \*\*\*          | Touchpad, Select \*\*\* |
| item 1 / 2       | Left / Right           | Left / Right                    | Left / Right         |
| aim              | right stick            | right stick                     | follows movement     |

\* Abilities 2 and 3 on buttons fire **only in Combat**; in Calm those buttons are free for menus
and interaction. In Faces, Cross is the dodge in Combat and interact in Calm; L3 is unbound.
\*\* Rotate turns build mode's ghost (M2 Task 6). On the keyboard it is the `rotate` action, R. On the pad
build mode has its own buttons like a menu, the same on every preset (GAME DESIGN 2026-10-19): R1 turns the
ghost clockwise and L1 back (`MENU_BUTTONS.tabNext`/`tabPrev`), Cross places, Circle leaves, nothing attacks
or dodges; so no preset binds `rotate` (Triangle in Calm clashed with Faces' heavy). On touch, the TURN button
beside the ghost, which is touch's alone (GAME DESIGN 2026-12-25; built in #554): with the mouse, the keys or the pad
no TURN is drawn, and the side list's count row shows the turn hint instead (the R key, or L1 and R1, then "turn";
[`holding.md`](holding.md) §12).
\*\*\* **The inventory's two buttons** (GAME DESIGN, Controls → "The inventory's button on a pad", ruled
2026-12-27, #573; built in #575). Every preset binds `inventory` to `["Touchpad", "Select"]`: the Touchpad (button
17, which only a DualSense has) and `Select`, standard-mapping button 8, the small button left of centre (View on
an Xbox pad, Create on a DualSense). Both open and close the inventory on every pad, in every place the binding is
read (the holding, the start screen, the inventory screen's close; §5, §6); no binding depends on the pad's family,
and neither button is a menu button or any other action in any preset (`gamepad.test.ts`, `controls.test.ts`).
**A hint draws one of the two, its family's** (`familyLabels` in `game/gamepad.ts`, the one copy of the rule, which
`hintFrom` and `hintItems` go through, so every row and every width measured for one follows): where a pad hint's
labels hold both, a DualSense draws only the Touchpad (`ps_touchpad`; Create works and is not drawn, and the sheet
has no cell for it) and an Xbox pad only View (`xb_view`, ART's #574). That is the controls screen's PAD cell, the
inventory screen's footer and the start screen's second hint line, which draws the binding beside Square. An Xbox
pad never shows the word TOUCHPAD. A binding that holds only one of the two is drawn as bound. Not verified on
hardware: that a DualSense's Create reports as button 8 in the browsers we serve (the standard mapping says so;
the checks use a fake pad), and nothing depends on it, since the Touchpad is that pad's drawn button.

Playtest 2 moved Triggers and Left-stick to light R1, heavy R2 (hold), Haul L2, dodge L1: the
attacks on the right hand, the hook and the roll on the left. Faces is unchanged.

- The active preset is chosen on the **controls screen** (start screen → CONTROLS, or C; left/right
  or the D-pad to switch) or in the **F2 panel** (gamepad preset select), and remembered in
  `localStorage` **by id only**: the bindings always come from `controls.json`, so a remembered
  preset never replays an old layout (`apps/client/src/game/controlsStore.test.ts`).
- The HUD, the controls screen, the start screen and the chest prompt show bindings as
  **controller glyphs** from `packages/shared/assets/controller-glyphs-12px.png` (1× beside body
  text, 2× on the controls screen), tinted with the UI ink: the active preset's buttons while a
  gamepad is connected, the keyboard keys and mouse buttons (`mouse_left`, `mouse_middle`,
  `mouse_right`) otherwise. Presets use the DualSense
  cells (`ps_*`); a pad whose id contains "Xbox" or "xinput" switches to the Xbox family (`xb_*`;
  the D-pad and stick cells serve both). A binding the sheet has no cell for in the family at hand (the
  Touchpad bound alone on an Xbox pad, Select bound alone on a DualSense, a key such as F4) falls back
  to its text label; of the Touchpad and Select bound together each family draws its own cell (\*\*\* above).
  The mapping is `apps/client/src/render/glyphCells.ts`.
- **The controls screen's table** (ART's layout, [`readability.md`](readability.md) §6; `render/controlsScreen.ts`,
  drawn by `ControlsScene`): fourteen rows in two groups of seven, each with the action's keys (the `keyboard`
  block), the active preset's buttons in the connected pad's family, and the Touch column (§6). Every key and pad
  cell is the binding from `controls.json`, with one exception, **TURN PIECE** (the `rotate` action, noted "build
  mode"; GAME DESIGN's ruling on #557, built in #559): its key is the `rotate` binding like any other (R, and
  whatever it is rebound to), but its pad cell is build mode's fixed buttons, `MENU_BUTTONS.tabPrev` then `tabNext`
  (L1 then R1; LB then RB on an Xbox pad), the same on every preset and not a binding (`controlsPadHint`; `rotate`
  stays empty in the presets, \*\* above), and its touch entry is the word TURN, build mode's button beside the
  ghost. The row stands under INTERACT. The dev tuning panel has no row any more (it made way for this one): F2
  still opens it and `tuning` stays in the `keyboard` block. **The columns** (ART on #567, built in #572):
  the groups stand at x 8 and 246, and from a group's x the keys are at offset 78, the pad cell at 136 and the
  Touch column at 194, so every column holds its widest entry (a name or note 72 px, a two-glyph cell 52, `SLOT 2`
  32) and ends at least 6 px before the next: HAUL's two keys end at x 138 and its pad cell starts at 144; the
  divider spans x 8 to 472. (Before #572: groups at 20 and 250, offsets 88, 124 and 182, and HAUL's second key lay
  under its first pad glyph.) **A key or pad binding the sheet has no cell for** is written at 1× (Silkscreen 8, UI
  ink), left-aligned in its column on the Touch words' line (row y + 8), never at the glyphs' 2× (`HintRow`'s
  `labelY`; `controlsCellWidth` measures it so): TOUCHPAD in INVENTORY's pad cell would span x 382 to 429 with PACK
  starting at 440. That was an Xbox pad's cell until #575; no binding is such a word today (an Xbox pad's INVENTORY
  cell is the View glyph, x 382 to 406), and the rule stands for a rebinding.
  `docs/screenshots/575/` has the screen on both families.
  `render/controlsScreen.test.ts` holds the rows, the columns, the 6 px on every preset in both families, and the
  row's place and three cells; `tools/screenshots-572.mjs` reads them off the drawn screen with the keys, a pad of
  each family and touch (`docs/screenshots/572/`; `docs/screenshots/559/` is the screen as #559 built it).
- Chart peek and journal are bound in data but do nothing yet. Interact reaches the sim (Calm only)
  but nothing in M1 needs it: chests, loot and traces open on contact with no prompt in both
  contexts. The **interact prompt** (the interact glyph and a word over the target,
  `juice.promptRangePx`) shows only in Calm, over things that need an interact press. Those are
  data: the placements of `interactables.json` for the room being played, and the word is the verb
  of the thing's type, in capitals (LOOK, TALK, USE, WORK, BOARD, SIGN, TAKE;
  `apps/client/src/game/interact.ts`, `content.md` → Interactables). One is placed (#376): the
  Glowing Shell pickup, on a stand-in cell in the Shell Gallery. Its prompt shows with the thing's tooltip over it, in a server
  run while the Shell stands in this Kindled's world, and the press is the Take (#377; `inventory.md` → Pickups).
  A thing whose type has no press in a run yet (every type but `pickup` today) shows no prompt (#464;
  `content.md` → Interactables).

## 3. Aim and the soft lock

- **Right stick deflected** (past the aim deadzone): direct 360° aim. `right-stick` presets only.
- **Right stick centered** (or always, in the `left-stick` preset): aim = **the move direction**,
  snapped to the nearest enemy (by distance) whose direction is within the soft-lock angle of it:
  `softlock.angleDeg` (15°) for right-stick presets, `softlock.leftStickAngleDeg` (20°) for the
  Left-stick preset, both in `tuning.json`. With no enemy in the angle the aim is just the move
  direction; with no movement the previous aim is kept.
- The soft lock is offered **hostile enemies only** (GAME DESIGN, #317; [`combat.md`](combat.md) §8,
  "Spawns, exits and non-hostiles"): a non-hostile enemy never takes the aim or the reticle, however
  near, and a lock held on one that stands down lets go like a lock on one that is gone. It is
  offered again the tick it is hostile. Direct aim (right stick, mouse, a dragged touch button) can
  still point at it. The touch buttons' soft lock (§6) takes the same list, so the same rule holds.
- The soft lock never touches the **dodge**: a dodge rolls in the raw move direction (the sim's
  rule; aim is only its fallback when standing still).
- Mouse aim is unchanged and always direct. Which one aims is decided by the **active device** (§5):
  the pad in pad mode, the mouse otherwise.
- **The aim you can see** (Playtest 2, [`readability.md`](readability.md) §2): the reticle is drawn
  on the gamepad too, `juice.padReticleDistPx` (32) out along the aim, snapped onto the soft-locked
  Husk while there is one. While the Haul is ready a faint dotted **Haul guide** runs from the
  player along the aim to `haul.rangePx`, so the throw can be seen before it is made; it hides
  during the cooldown. Both show on the pad and on touch (§6); the mouse reticle sits on the pointer and has no guide.

## 4. Presses and ticks

Button presses are latched between sim ticks so none are lost when a frame runs zero or several
ticks; Heavy is a held state (triggers by value). Light is a press that is also sent on every tick
its button is held, so holding light keeps attacking at the combo's pace on every device (GAME
DESIGN, 2026-10-21; `combat.md` §4). Light, dodge and ability presses are buffered by the sim
(`input.bufferMs`); item presses are not (they are instant and never queued).

**One key event, handled once** (#321). Phaser's keyboard manager keeps every DOM key event of a frame in a queue and
has every scene's keyboard plugin process the whole queue again as each new event arrives; its guard only skips an
event equal to the one just before it. With more than two key events between two game steps (quick presses, a slow
frame) the earlier ones were handled again: three quick ArrowDowns (six events, downs and ups) ran a menu's
`keydown` listener eleven times, not three.
`handleKeyEventsOnce` (`apps/client/src/game/keyQueue.ts`, installed once in `main.ts`) empties that queue in the
capture phase of each key event, so Phaser queues and processes each event alone. It covers every scene's
`keydown-…` listeners and `Key` objects; `game/keyQueue.test.ts` runs Phaser's own manager and plugin with and
without it. `main.ts` adds it after Phaser's own listener and relies on the capture phase to run first; Node's
`EventTarget` does not order listeners by phase, so the smoke test proves that order in Chrome: three presses
within one frame on the start screen reach a scene's listener three times (`tools/e2e-smoke.mjs`, #346).

## 5. The active device

The client keeps **one active device**: keyboard+mouse, gamepad or touch (`apps/client/src/game/activeDevice.ts`,
tested in node). It switches on any key or mouse button, on mouse movement past a few px
(`MOUSE_SWITCH_PX`, counted since the last pad or touch activity, so a nudge never flips it), on any pad
button or a stick leaving its deadzone (either stick, by length; `STICK_DEADZONE` 0.2 in `game/stick.ts`, the walk's own,
under one name since #628), and on a finger down (a pointer whose `pointerType` is touch, §6).
Pointer events, not mouse events, so the mouse events a browser makes up after a tap never count; and a key
typed into a form input never counts (on a phone it is the phone's own keyboard). A held button or a drifting stick is one event, not one per
frame, so the device never flickers; a pad going away hands it back to the keyboard.

- **Everything that shows bindings follows it live**, not on a scene change: the HUD's key hints,
  the start screen's hint lines, the controls screen (its lit column header and footer) and the
  results screen's continue hint. The pad glyphs follow the connected pad's family.
- **The aim and the reticle follow it**: in a run the OS cursor is always hidden; the reticle sits
  on the mouse in mouse mode and on the pad aim in pad mode (§3).
- **Menus**: the OS cursor shows in mouse mode and hides in pad mode. They stay navigable on the
  pad with a fixed convention (`MENU_BUTTONS` in `gamepad.ts`, not bindings): Cross or Start
  confirms (in a run Start, Options, only arms leaving; on the holding Options is the menu, as Esc, and Cross alone confirms while something is open and is Use while nothing is, §6), Circle goes back, Triangle opens the controls screen from the start screen, Square the inventory screen
  (the `inventory` binding, I and the pad's Touchpad or Select, button 8: View on an Xbox pad, §2 \*\*\*, opens and closes it too; on the inventory screen
  Cross moves a stack, Square one item, L1/R1 switch tabs, Triangle toggles a consumable's slot and R3 sorts, R on the
  keyboard (#245: GAME DESIGN named Triangle or R; Triangle was already the slot toggle, so R3, which is free on that
  screen); [`inventory.md`](inventory.md)); on creation's Appearance step Square is RANDOM, R on the keyboard
  (#246; nothing else on that screen reads either, [`accounts.md`](accounts.md) → Creation), the D-pad
  (left/right) steps through choices (the preset on the controls screen; on the start screen the
  ENCOUNTER row while the server's encounter picker is on, right as its NEXT and left back, #316; the
  two D-pad glyphs flank NEXT, the left one on its left and the right one on its right, 6 px from it, so the
  place says the direction (ART, #344; #350: at 1× the two cells look alike side by side. The left glyph must
  clear the widest encounter name by 2 px, tested in `encounterRow.test.ts`; a name too long for that is ART's
  to solve, the fallback one row with the word BACK before the pair),
  [`combat.md`](combat.md) §9; with the picker off the start screen reads no D-pad. The start screen's
  pad is one function, `startPadPress` in `gamepad.ts`).
- **The start screen's Left/Right and its hint lines** (GAME DESIGN, Controls → Menu screens; #351). What steps the
  ENCOUNTER row and what the hint lines say come from one source, `START_STEP` / `startStep(picker)` in `gamepad.ts`,
  where `picker` is "the row is drawn":
  - **Keys:** with the row drawn the Right arrow is NEXT and the Left arrow goes back (`startKeyPress`), like the
    D-pad and the click; with it not drawn the arrows do nothing. The key hint line's second row then reads
    "< > encounter" after "Shift+Enter run" (`startKeyStepHint`; characters, since the glyph sheet has no arrow-key
    cells, and short: "Left/Right encounter" makes the line 416 UI px, wider than the screen leaves beside the
    Kindled on the shore), and leaves it out otherwise. The hint panel never leaves the screen: it is centred on
    x 282 and moves left just enough to keep 2 px from the right edge (`hintPanelCentre` in `encounterRow.ts`; with
    this line, 6 px).
  - **The Kindled on the shore** (ART, `readability.md` §5; #375). The panel keeps at least 4 UI px of floor from the
    blade of the Kindled standing left of it, at its widest; the Kindled moves, a hint is never cut. The widest panel
    is the pad's, not the keys': "Left-stick aim" with the row drawn is 409 px and starts at x 69 (the key lines with
    the arrows: 403 px, x 75), so the Kindled stands at x 51 (`START_KINDLED_X` in `render/startHints.ts`; its blade
    ends 14 px right of its centre). `startHints.test.ts` builds the lines for the keyboard, every pad preset in both
    glyph families and touch (no lines, no panel), the row drawn and not, and fails a hint that comes closer; the
    fix is then a smaller `START_KINDLED_X`.
  - **Pad:** the first pad line reads Left/Right as "encounter" while the row is drawn (the two D-pad glyphs the
    screen reads), and as "items" (the preset's `item1` / `item2` bindings, the run's) while it is not
    (`startPadStepHint`). Both lines follow the row live: they are rebuilt when it appears and when it goes.
- **A start the server refuses** (the same ruling; #351) keeps the player on the start screen with the server's line
  under the weapon's name, and no run plays: the rack's refusals (#272), the picker turned off under an open page
  (which also takes the ENCOUNTER row away, [`combat.md`](combat.md) §9), the rate limit. One refusal leaves the
  start screen: a session that ended ("Not signed in.", below). Only a start the server never answered
  (`unreachable`) plays on its own, "Not counted: …" on its results screen (`beginOutcome` in `serverRun.ts`,
  [`inventory.md`](inventory.md) → Runs). `afterStart` in `serverRun.ts` is the one place that says where a start's
  answer sends the player: the run, the start screen with the refusal, or the sign-in form (the going there is
  the API client's, for every screen: below).
- **While a request is out** (GAME DESIGN, Controls → Menu screens, "Start screen, while a request is out", ruled
  on #623; built in #625; `scenes/openings.test.ts`).
  - **While START RUN waits**, only a second START RUN is dropped. HOLDING, INVENTORY, CONTROLS and LOG OUT are
    taken, and each gives the start up: leaving the screen ends the opening that asked (`SceneLife`, #620), and
    LOG OUT, which keeps the screen up until its own answer, has the start's answer handler return at once
    (`loggingOut`), so no run plays signed out from that press.
  - **While LOG OUT waits**, every other way off the screen does nothing: HOLDING, START RUN, INVENTORY and
    CONTROLS, by click or tap, by Enter, Shift+Enter and the `controls` and `inventory` keys, and by the pad
    (Cross, Options, Triangle, Square or the `inventory` binding). One question, `held`, asked inside
    `startHolding`, `startRun` and `open` (the one method the inventory and the controls screen are started
    through), so a click, a key and the pad cannot differ. A press is dropped, never queued, and no button is
    redrawn. NEW SEED, NEXT, the arrows and the seed's typing start nothing and are not held. LOG OUT's own second
    press is dropped as before.
  - **LOG OUT's waiting line:** the note line under the weapon's name, where START RUN's shows, after
    `waitingLineMs` counted from the LOG OUT press; a START RUN line already showing goes with that press and the
    count starts over ([accounts.md](accounts.md) → the waiting line).
  - LOG OUT's answer stays the one answer not bound to its opening ([accounts.md](accounts.md)).
  - **The line reads once** (GAME DESIGN's ruling; #457): in the muted note under the weapon's name, and nowhere
    else. The ENCOUNTER row shows the choice and never a refusal: a start refused for the encounter it named (a
    `bad-request` to a start that named one, `StartRefusal.encounter`) with the picker still on puts the choice back
    on the default (`afterRefusedStart` in `encounter.ts`; "No such encounter." for a name the server's tuning has
    not, which the row would otherwise read back in bright ink), so the next START RUN is one the server takes. Any
    other refusal leaves the choice as it was.
  - **A session that ended under the open page** (GAME DESIGN's rulings on #480 and #500; #488, #506) is the one
    refusal that leaves the start screen, and it leaves every other screen the same way. The server answers `401`
    `not-signed-in`, "Not signed in."; no run plays, and the client goes to the sign-in form (the account screen)
    with that line on it, as LOG OUT would: nobody is signed in any more (`sessionEnded` in `api.ts` empties
    `accountStore.current`), so no screen shows the account's name or LOG OUT for a session that has ended. The
    form shows the line where the server's refusals show, in LOG IN mode, until the mode changes or the form is
    sent; the line is taken once (`takeAccountNotice`), so LOG OUT itself opens the form with none. Nothing is sent
    to end the session: there is none. The code decides, not the words. After signing in the player is on the
    start screen, as after any sign-in.
    - **One place, for every request** (#506): `watched` in `apps/client/src/api.ts`, round every request the
      client's API makes but the account screen's own (log in, register, log out) and `/health`. Whichever
      request is first answered `not-signed-in` decides: START RUN, the start screen's read of the rack, the
      holding's load and its 30 s heartbeat, a station's Work / Stop / Take all, the Writ (its Name, feeding it),
      Kesh's gifts, a plot (its sentence, sowing, a piece built, moved or taken down), the rack's TAKE, the away
      card seen, the inventory's load, a move, a slot, the creation screen's CONFIRM, and a run's own requests
      (its pickups, a Take, its end). A screen the player has not touched does not wait for a press: the holding's
      next heartbeat is such a request. The screen that asked does not show the line itself: it is stopped before
      it sees the answer.
    - **What the going does** (`onSessionEnded`, set in `main.ts`; `leaveForAccount` in
      `game/sessionEndScenes.ts`): every scene that is up is stopped, the toast strip with them, and the account
      scene started; only the portrait notice stays. Up is anything from started to asleep: running, paused under
      another (the holding under its inventory), asleep, and still loading or creating (a scene in its `preload`
      on its first opening, which would otherwise finish and run beside the form). A run in play is stopped like
      any other screen. Stopping a scene stops its timers and polls (the holding's
      heartbeat) and removes its form: text typed and not sent (a Name on the creation screen or the Name screen,
      a plot sentence being picked) is dropped, as with LOG OUT. Nothing of the server's is lost: a request
      answered `not-signed-in` was never applied. A second look follows at the end of the next frame's step
      (Phaser's `poststep`, before anything is drawn): a screen another screen had just asked Phaser for
      (`this.scene.start`, queued for the next frame, with no way to take it back) is not up when the session
      ends, so whatever came up beside the form in that frame is stopped then (#517). Its `create` has run for
      that one step, with nobody signed in; it is never drawn.
    - **Which answers do not count.** A request sent while nobody was signed in (the page's first `GET /api/me`,
      which opens the form with no line; a run played signed out): that answer is no news. And a late answer: each
      request remembers the sign-in it was sent under (a count that moves whenever `accountStore.current` is set),
      and a `not-signed-in` answer to a request of an earlier sign-in is ignored, so one that arrives after LOG
      OUT, or after the form has already opened, or after the player has signed in again does not sign anyone out
      and does not open the form a second time. LOG OUT counts from the moment it is sent: `api.logout` empties
      `accountStore.current` before its request leaves, so a request still on its way that the server answers
      `not-signed-in` before it answers the log-out opens no form and leaves no line, whatever the log-out's own
      answer is. Two requests of one screen answered together (the heartbeat's
      holding and inventory) open the form once.
    - **Every other failure keeps the screen's own handling** (`unreachable`, `pack-full`, a station's refusal and
      the rest): the panel's line, the toast, the inventory's header line. `unreachable` includes a request the
      server never answered: the client gives up on it after `requestTimeoutMs` (25 s) and, where the request
      changed something, reads the state again ([accounts.md](accounts.md) → "A request that is never answered",
      #530).
    - Tested through the client's API in `sessionEnded.test.ts` (one test per request, the late answer, LOG OUT
      answered after a request on its way, the exemptions, the other codes), `game/sessionEndScenes.test.ts`
      (which scenes are stopped, a run among them and one whose start was queued for the next frame, with a
      scene manager stood in: Phaser's own is not run by `pnpm check`), `game/sceneLife.test.ts` (an answer
      reaches only the opening of the holding or the inventory that asked, #517) and `serverRun.test.ts`, on the
      server in `runs.test.ts`; in the real Phaser by `pnpm test:e2e:smoke`, whose last step ends a session under
      the open holding in the frame the holding has queued the start screen, and wants the form alone (#517);
      in a browser against
      a real server by `tools/screenshots-506.mjs` (the untouched holding, a station action, the inventory's load,
      a move over the paused holding, a slot, a run whose session ends while it plays, the creation screen;
      `docs/screenshots/506/`) and
      `tools/screenshots-488.mjs` (START RUN; `docs/screenshots/488/`).

## 6. Touch

M2 Task 10. Touch is the third device, next to keyboard+mouse and the pad, and every M2 screen plays with fingers
alone, in landscape. The model is GAME DESIGN's touch column (Game design → Controls, 2026-10-20):

| Action                        | Touch                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------- |
| Move, dodge direction         | floating left stick, anchored where the thumb lands                              |
| Aim                           | the attack and ability buttons: a tap fires at the move direction with the 20° soft lock; press, drag off the button and release fires HEAVY or an ability in the drag direction, and a held LIGHT dragged off aims each next hit |
| Light                         | big button under the right thumb: fires on press, keeps attacking while held (a drag aims each next hit), the release only stops |
| Heavy (hold to charge)        | second big button, left of LIGHT: press starts the charge, drag aims, release fires |
| Dodge                         | button above LIGHT (fires on press; its direction is the stick's, never the aim) |
| Ability (one slot in M1)      | an arc of up to three small buttons round LIGHT, aimed like LIGHT                |
| Item 1 / 2                    | two slots, top right (fire on press); a slot's square is there only while it holds something |
| Interact                      | tap the thing, or the USE button (whenever a prompt is up)                        |
| Inventory                     | the pack button, bottom right                                                    |
| Menu                          | the gear, top right (the `menu` binding, Esc)                                    |

There is **no right stick** (GAME DESIGN: "the buttons are the aim"), no cancel gesture in M2 and no haptics.

**The sim never knows.** Touch feeds `Controls.sample` like the pad (`game/touchInput.ts`, pure, tested in node):
the stick's deflection goes through `quantizeMove` with the stick deadzone (0.2), so the roam's walk/run rule
(`roam.walkStickMax`) applies unchanged; the buttons are presses and holds latched between ticks (§4); LIGHT is
pressed on the touch down and sent every tick while the finger stays on it (a quick tap is one hit); HEAVY is held
from the touch down to the release (and for at least one tick, so a quick tap still charges and fires). With no
button dragged the aim is the stick's direction, or standing still the Kindled's facing (the stick's last direction,
`TouchInput.facing`; David's playtest, 2026-10-21: a tap always attacks where the Kindled moves or faces, never at an
aim a drag or a lock left behind), both snapped by `softlock.leftStickAngleDeg` (20°, `Controls.softLockDeg`);
while a LIGHT, HEAVY or ability touch is dragged past `touch.aimDragCssPx` from the button's centre, the aim is the
drag's direction, and the tick a dragged HEAVY or ability lets go fires there (a held LIGHT aims each next hit by
the drag; its release fires nothing). The input log records the same resolved
actions; nothing under `packages/sim` changed.

**The zones** (`touchZone`): a touch that starts on a showing control is that control's, and stays its while dragged
off; on a HUD zone (an interactive object under it: the pack, the chip, the Writ, a panel's button) it is theirs;
anywhere else on the left half it anchors the stick (the base stays, the knob clamps at the travel); anywhere else
on the right half it is a tap or nothing. A still, short touch (within `touch.tapMaxMs` and `touch.tapMaxCssPx`,
timed by the browser's event times) is a tap wherever it started, so tap to walk works on the whole island
(holding.md §6); the layer hands the scene the tap with its finger's pointer id, and on the holding a tap that went
down inside a drawn HUD element is not the ground's ("A press on the HUD never reaches the ground", below; #538). One finger owns one control until it lifts; three touch pointers are on (`activePointers`). A
paused scene lets every finger go.

**The layer** (`ui/touchControls.ts`, on the UI camera; its layout pure in `game/touchLayout.ts`): shown only while
touch is the device. Every number is the `touch` block of `controls.json`, in CSS px (a thumb's size doesn't
change with the screen), converted to whole UI px at layout (`controlPx`): every control at least
`buttonMinCssPx` (56) across, the stick's travel `stickRadiusCssPx` (48), each control's centre an offset in from
its screen corner (`buttons`). The top right first (the gear, then the item slots in a row), then the cluster from
LIGHT out: a control whose place is off the screen, over a HUD panel, over the top centre band (`topCentreClear`)
or over a control placed before it (`gapCssPx` apart) moves to the nearest free place inwards from its corner. The
controls don't widen the camera's safe margins. In a run: LIGHT, HEAVY, DODGE, the ability arc (the unlocked abilities only: locked slots never show on touch, so
M2's arc is the Haul alone and it grows as abilities unlock; GAME DESIGN, 2026-10-21), USE (above DODGE,
only while a prompt is up), the item slots and the gear; on the holding: USE alone (`useAlone`, over the pack
button) and the gear. ART's look (2026-10-20): the plain HUD panel as discs (the attacks, DODGE, the abilities,
USE) and chamfered squares (the gear, the item slots), a 50 % checker dither of ui-panel for every fill (every
other pixel shows the world), a solid dream-night outline, a 1 px bevel ring just inside it all the way round (hollow-dusk on the
top-left half, `uiBevelLight`, hollow-below on the rest; ART on #134: it reads on the Hollow margin and on the pale
floor alike), a hard 1 px drop shadow; ART's touch-glyph sheet (`touch-glyphs-16px.png`, #133) centred on each at 1
UI px per px, LIGHT and HEAVY from the 24 px sheet (`touch-glyphs-24px.png`, #135) on a button at least
`touch.glyphLargeMinUiPx` (48) across, the item slots
the item's icon and count. Pressed: no shadow, the content 1 px down and right, the bevel's light bottom and right, never
a colour flash. A cooldown is a solid dream-night sweep over the time left, clockwise from 12 o'clock, with whole
seconds on top and the frame lit briefly when it is back; a locked slot shows the hollow-dusk lock. LIGHT, HEAVY and the abilities are little sticks
(David's playtest, 2026-10-21): their glyph sits on a raised knob in the stick's knob look (about 56 % of the
button), which follows a holding finger inside the button, so a drag to aim can be seen and found (ART on #137,
approved: the glyph stays upright on the knob, never turned with the aim, and the knob snaps back in one frame on
release; DODGE and the gear stay flat discs, since tap-only controls must not look draggable). While HEAVY charges, its
outer ring lights in `uiFocus` as three solid 120° arcs clockwise from 12 o'clock, one per charge stage (the HUD
meter's stages), so the thumb's own button shows the charge (ART on #137; `stageArcs` in `render/pixelShapes.ts`).
ART's optional gate notches on the stick buttons wait for a playtester who misses the drag-to-aim. The stick
(only while held): a 2 px ring (dream-night outside, hollow-below inside) the size of its travel with the dither
inside, and a raised knob, 40 % of the travel: hollow-below, lighter than the base, lit top-left in
hollow-dusk, with the dream-night outline (ART on #134). While the arc's second slot is hidden (locked), HEAVY takes
its place, off the room's bottom-right edge. No alpha anywhere.

**An empty item slot has no square** (GAME DESIGN, Controls → "An empty item slot on touch", ruled on #602; #604).
In a run the layer shows `item1` / `item2` only while the slot holds at least one item (the count in the state the
scene gives it, `TouchButtonState.item`, from the sim's `player.items`). A slot never filled and a stack used up
are alike: nothing of the square is drawn (face, bevel, outline, shadow, icon, count), it takes no touch, and it is
in none of the layer's drawn rectangles (`drawnRects`, `drawnRect`), so the room banner's behind-test does not
count it. It is one rule in one place, `showing` in `ui/touchControls.ts`, the same test USE goes through. The
square is back the frame the slot holds something again (a chest's find). `touchLayout` does not know what a slot
holds: it places both slots every time, so each keeps its own place and the other square, the gear and the cluster
never move. The health panel's two slots (top left) are the run HUD's and are drawn on every device as before;
keyboard and pad are unchanged, and nothing under `packages/sim` changed. Three cases of "no square, takes no
touch", each spelled out in the same paragraph of the book (since #607, which wrote down what #604 built):

- **A touch where a hidden square would be** is a touch on bare screen: the zones above decide (on the right half,
  where the slots sit, a short still touch is a tap, which in a run is Interact on a prompted thing and otherwise
  nothing; it never anchors the stick there and never presses the item).
- **A finger already on the square when its last item is used** (the item fires on the press, so this is the usual
  case): the square goes that frame, under the finger. The finger stays that control's until it lifts, as any finger
  does, so it presses nothing more, does not become a tap or the stick, and its release does nothing: the layer
  tells the scene of a control's release (`onControl`) only while that control shows (#605), so no handler hears
  the lift of a square that is gone.
- **A slot that fills again under such a finger** (a find picked up while it is still down): the square comes back
  drawn pressed, and that finger does not use the new item; the next press does.

**USE lifted after its prompt left presses no Interact** (GAME DESIGN, 2026-12-30, ruled on #612; built in #613).
USE acts on the release, and it is asked whether it shows twice: when the finger lands and when it lifts
(`TouchInput.up` is given the layer's `showing`). A finger that went down on USE while a prompt was up and lifts
after the prompt left latches no `interact` for the sampler and is told to no handler; the finger is let go like
any other. The prompt leaves under a held finger when the Kindled walks out of reach (the stick, under the other
thumb), when Combat begins, and on the holding when something opens: a second finger's tap on the thing in reach
opens its panel or the talk box at once. Before #613 that lift was a Use like any other, which `holdingUse` turned
into closing the panel or advancing the talk box that had just opened; in a run it came to nothing (the sim drops
Interact in Combat, and with no prompted thing the press has no target) but was written into the run's input. What
shows is what the last drawn frame showed, so the lift acts exactly when the player saw the button. A prompt that
comes back before the lift (another thing in reach) makes it USE's lift again.

**The aim you can see:** in touch mode the pad's reticle and Haul guide show along the aim (§3), and while a button is dragged a
short dotted aim line runs from the Kindled along it, `touch.aimLinePx` (56) world px, in the Haul guide's style.
Where the Haul guide is drawn and reaches at least as far as the aim line's end, the aim line is not drawn: the two
share a start, a colour and a dot step but end at different points, so drawn together some of the line's dots land
1 px beside the guide's (ART on #593, `readability.md` §2; `aimLineShows`, `render/aimGuide.ts`, #594). So the aim
line shows while the Haul cools down or is locked, and where a wall cuts the guide short of the line's end.
The OS cursor stays hidden in a run.

**Hints:** in touch mode the key and pad hint lines hide (the run HUD's, the menus' footers) and the world prompt
shows its verb alone. Where a hint was the only way to learn an action a touch line takes its place: "Tap to
continue" on the results screen (GAME DESIGN's), "tap  <  >  to switch" on the controls screen, the inventory's
"tap move · hold one · drag between panes · tap a tab". A screen whose only way back was a key gets a BACK button
on touch (the inventory, the controls screen: `touchBackButton`, render/menus.ts). The controls screen has a third
column, Touch, from the table above (the button's glyph, or a word; TURN for turning a piece in build mode, §2). In a run the gear leaves for the start screen
(a run has no pause yet), but only on a second tap within `ui.leaveConfirmMs` (2000): the first shows "Tap again
to leave the run." (the line for a finger; a click and Esc / Options have their own, below) on a plain panel on the gear's own row, its right edge against the gear (the ROOM readout
hides for those 2 s and comes back on the same frame as the line leaves, never a control covered; centred on that row when it doesn't fit there; `notePlace`, ART on #136), and after the window the gear resets (GAME DESIGN, 2026-10-21; `TapAgain`,
`game/tapAgain.ts`). Once deaths cost the pack, leaving a run will count as a death (GAME DESIGN's note; nothing in
M2).

**The gear on every device** (GAME DESIGN, Controls → Menu and the Holding HUD; #244, UI kit gap G2): the gear is
drawn with a mouse and a pad too, so a pointer player always sees a way into the menu; Esc and Options stay as
shortcuts. Off touch the layer draws the gear alone (`pointerLayout` in `game/touchLayout.ts`), whole UI px rather
than a thumb's CSS px: `POINTER_GEAR_PX` (20, the run HUD's slot, so the 16 px glyph sits inside the outline and the
bevel) across, `POINTER_GEAR_GAP` (4) left of the top-right panel and top-aligned with it: the purse on the holding,
the room counter in a run; with no panel, the top-right corner at the 8 px inset. Over another panel (build mode's
side list covers the purse) it moves to the nearest free place to the left, then down. Same look as on touch
(the chamfered square, ART's gear glyph); a left mouse button pressed on it sinks it, and letting go on it is the
gear's `onControl` (with `via: 'mouse'`, a tap's is `'touch'`): on the holding `back()`, in a run the leave rule
below (the first click shows "Click again to leave the run." left of the gear, the second within `ui.leaveConfirmMs`
leaves). A press on
the gear is never a mouse button for the sim (`Controls.pointerTaken`: no LIGHT from the click), nor the scene's
(build mode, the talk box); the away card still takes the first click. Off touch the room counter stays while the
line shows (it is beside the gear, not on the counter's row). On the holding the mouse on the gear shows the hand
cursor, as over the pack button and the activity chip (#283; `gearHand`, `hudHand` and `CursorSwap` in
`game/gearCursor.ts`, checked every frame): with
the keyboard and mouse as the device, and only while the scene would take the click (not over the away card, nor
during the sleep's sit or a seal scene, where all three show the arrow: "Nothing leaves during the sleep's sit or
the seal" below). In a run
it stays hidden and the reticle stays the cursor (§2; `handCursor: false`). The touch layout is unchanged.

**Leaving a run: the gear, Esc and Options** (GAME DESIGN, Controls → Menu, decided 2026-12-10, #281 and #284). Until
runs have a pause, three inputs leave a run by one rule (`TapAgain`, `game/tapAgain.ts`): the gear (tapped or
clicked), Esc (the keyboard's `menu` binding) and the pad's Options (standard-mapping button 9, `MENU_BUTTONS.options`
in `game/gamepad.ts`). The first press arms the rule and shows a line beside the gear worded for the kind of input
that armed it (`LEAVE_RUN_LINES`), not for the device last seen:

| Armed by | Line |
| --- | --- |
| a finger on the gear | "Tap again to leave the run." |
| the mouse on the gear | "Click again to leave the run." |
| Esc, or Options on the pad | "Press again to leave the run." |

A second press of the same kind within `ui.leaveConfirmMs` (2000, `controls.json`; in the `ui` block with the start screen's guard since #333, as Esc and Options are not touch) leaves for the start screen; a press of another
kind re-arms the rule with its own line and a fresh window instead of confirming; nothing else cancels it, it lapses
after the window. A held Esc's key repeats are not presses, and Options already held when the run starts waits for its
release (`padEdgeState`). Esc and Options are bound to nothing else in a run (dodge is Space / L1), so the leave press
never reaches the sim: no preset binds Start and no keyboard action but `menu` binds Esc (tested in
`game/tapAgain.test.ts`), and the run scene never reads Start as a menu confirm. The room counter hides while the line
shows only when the touch layer draws (its line sits on the counter's row); off touch it stays, whatever armed the
line. Leaving will count as a death once deaths cost the pack.

**The menu on the holding: the gear, Esc and Options** (GAME DESIGN, Controls → Menu; #294, #298). The holding has no
leave rule: the gear, Esc, Circle and the pad's Options (`MENU_BUTTONS.options`) are all `back()`, which closes what is
open (the Name screen, the talk box, a panel, build mode's ghost, then build mode), else leaves for the start screen,
the menu until the game has another. One press does one of those: the Options that closes a panel never also leaves,
so leaving with a panel open takes two presses. Options is never a confirm on the holding (#298 took back #294's
narrowing, where it was the menu only while nothing was open and a confirm otherwise). The away card still closes on
any button that goes down while it is up, or the left stick pushed from rest, and does nothing else
([holding.md](holding.md) §13, "Dismissing"; #617). What one back press does is decided by one function, `holdingBack` in
`game/holdingView.ts` (tested in `game/holdingView.test.ts`), from what is over the holding.

**Nothing leaves during the sleep's sit or the seal** (GAME DESIGN, Holding & village → Sleep, and Controls →
"Rebinding and what an open panel reads", ruled 2026-12-21, #521; built in #522). From SLEEP's press to the cut to the
sleep screen, and while a plot's seal scene plays, `back()` does nothing: Esc, Circle, Options, the gear (clicked or
tapped) neither leave the holding nor close anything, and **the press is dropped, not queued** (`holdingBack` returns
nothing there and the scene keeps no flag; the pad's edge is read and spent that frame), so a press during the scene
has no effect after it. The scene always finishes: the sit reaches the sleep screen and the log-out; the seal plays
out, and after a first naming Kesh's `afterFirstPlot` talk opens when it ends (`afterSeal`). The first back press after
the scene is an ordinary one: it leaves with nothing open, or closes Kesh's talk box. The inventory does not open
there either (`holdingOpensInventory`, the same file: its key, the pad's Touchpad or View and the HUD's pack button; the
store's Use was already stopped by `holdingUse`); that press is dropped too. **No HUD control of the holding acts
there** (GAME DESIGN, ruled 2026-12-21, #523; built in #525; `holdingHudActs`, the same file): besides the gear and
the pack button, a click or tap on **the activity chip**, which is stop everywhere else, is dropped and the action
keeps running (sleeping never stops the action, so a stray click during the sit must not), while the chip still draws
and counts. The HUD has no other control that acts: the Writ block only shows its tooltip, the purse and the toast
strip take no press, touch's USE shows only with a prompt (none there), and no panel can be open under either scene
(SLEEP closes the Writ panel or the Name screen, the only places it is pressed from; an accepted plot sentence closes
its panel before the seal starts). The controls stay as drawn (ART on #524, readability.md §3: no dim, no tint); only
the hand cursor goes: over the gear, the pack button and the chip the mouse shows the default arrow while the sit or
the seal runs, and the hand again when it ends, under a still mouse too (`hudHand` and `gearHand` in
`game/gearCursor.ts`; the scene's `claim`, `holdingTouchClaims`, does not take a press on the gear there, nor
touch's USE). A control that comes back under a still mouse gets the hand too (#528): Phaser hit-tests the pointer
only on a move or a press, so when the activity chip returns with the next action, or the scene resumes from under
the inventory, the HUD asks it to look again for two frames (`PollOnce`). The HUD puts its own hand down when the
scene pauses or shuts down, as the touch layer does for the gear's. **The general rule** (GAME DESIGN
#526, ART in readability.md §3; #527): a HUD control shows the hand only where a press on it would act, asked per
control of `holdingHudControlActs` (`game/holdingView.ts`), which is built from the presses' own decisions
(`holdingBack` for the gear, `holdingOpensInventory` for the pack button, `holdingChipStops` for the chip), so the
cursor and the press cannot drift. Its two other cases: **while the away card is up** the arrow over the gear, the
pack button and the chip (the card takes the click and the press does nothing else; before #527 a click on the chip
under the card also stopped the action, now it only closes the card); **while the Name screen is up** the arrow over
the pack button (the inventory does not open there), and the hand still over the gear (it closes the screen) and the
chip (it stops the action). **The HUD covers the world's hover tips** (ART, readability.md §3, #531, built in #533; amended by #536, built in #538):
while the pointer is inside a drawn HUD element (the Writ block, the purse, the chip, the pack button, the toast
strip, the gear, with touch its other controls and the stick while held) no hover tip of a thing in the world shows,
today a plot's and its signpost's ([`holding.md`](holding.md) §11). It is asked every frame of
`holdingWorldTipShows` (`game/holdingView.ts`) with the pointer in UI px against the rectangles as drawn that frame
(`HoldingHud.panelRects()`, `TouchControls.drawnRects()`), never of Phaser's over flags, so a still mouse loses the
tip when the chip comes up under it and gets it when the chip goes. The Writ block's own tooltip is the HUD's and
still shows. **A finger's tip** (#536): a finger has no hover, so its tip comes only from a tap on the world (the
still, short touch of "The zones" above, where it walks or uses). The scene keeps the tapped ground (a world point)
until the next touch and asks the tip there, so it moves with the camera and hides while that ground is outside the
view or inside a drawn element; a touch on an element (even one its press took away: a tap on the chip stops the
action and the chip goes), the stick's, a drag and a tap that closed the away card or a panel or advanced the talk
box leave none ([`holding.md`](holding.md) §11). The view is the world view, for the mouse too (ART, #547; built in
#548): in the margin of the Hollow around it, in a window larger than the world view, neither the mouse nor a tapped
spot shows a tip. **A press on the HUD never reaches the ground** (GAME DESIGN,
ruled 2026-12-22, #537; built in #538; the holding, mouse and touch): on every `pointerdown`, before the touch layer
or the scene acts, the press point in UI px is tested against the rectangles as drawn (`holdingPressOnHud` in
`game/holdingView.ts`: `hudDrawnRects()`, in build mode the side list's rectangle and TURN, and the world view), by
rectangle and where the press went down, never by Phaser's over flags. **The margin round the world view is the
same** (GAME DESIGN, ruled 2026-12-25, #549; built in #554): in a window larger than the world view, a tap or a left
click on the dark band outside it (a point outside the scene's `frame`) is a press on the HUD in all of what
follows; controls drawn in the margin still work. A press inside one is that element's: a pressable one does
its own job through its zone or the touch layer as before, any other (the purse, the toast strip, the list's header
and padding) does nothing. It never walks the Kindled or uses a thing and leaves a tap walk under way alone
(holding.md §6), and in build mode it never moves the ghost, confirms, counts toward "Tap again to build" or selects
a piece (holding.md §12, with the ghost that keeps its last world tile while the pointer is on the HUD, #536). An
element that is not drawn covers nothing. **In build mode a right click is cancel wherever it lands** (GAME DESIGN,
ruled 2026-12-25, #549; built in #554): on the ground, the margin, the list, a row, MOVE, TAKE DOWN, the activity
chip, the pack button or the gear it cancels once (the ghost or the selection first, then build mode) and never
does that control's left-click job (`buildZoneTakes` in `game/buildView.ts`; the scene's one `pointerdown` cancels,
the zones let the right button be). Outside build mode a right click does what it did. Unchanged: Enter and Cross
confirm the ghost where it stands, a tap outside an open panel closes it when it lands on the HUD too, the talk box
and the away card take a press anywhere, a thumb that drags from over the toast strip moves the stick (its tap, the
still and short one, is what does nothing), and a run, where a click is an attack.

**A row's card in build mode** (ART, [readability.md](readability.md) §3; #555): a finger resting on a row of the
side list shows the row's card after `ui.cardHoldMs` (300, `controls.json`; a client number, in the `ui` block with
the other menu timings), and it goes in the frame the finger lifts or slides off the row; a shorter tap shows none,
and the press picks on the way down either way. The mouse's and the focused row's card: holding.md §12.
Before #522 back left for the start screen there (during the sit
the sleep was dropped with it: no sleep screen, no log-out), and the inventory opened over both and paused them. A
session that ends under either still goes to the sign-in form (`watched` in `api.ts`, #506): that is not a press.

**The inventory's binding on the holding: I and the pad's Touchpad or View** (holding.md §6; #525, #575). The
`inventory` binding (`controls.json`: I on the keyboard; the Touchpad and Select, button 8, on all three presets,
§2 \*\*\*: an Xbox pad has no Touchpad and View is its button) opens the inventory over the holding; before
#525 only the key was read there, and the Touchpad only on the start screen. Key and pad are one rule,
`holdingInventoryBinding` in `game/holdingView.ts` (tested): the inventory opens with nothing open, over a station
panel or build mode (closed by it) and over the talk box; the press does nothing, and is dropped, under the sleep's
sit, a seal scene, the Name screen and the away card (the card closes on that press, as on any), and over the Writ
panel, the rack panel and the plot sentence panel, where the I key has always done nothing (the pack button does
close those and open it). The pad's press is read with the rest of the holding's pad (`holdingPadPress` in
`game/gamepad.ts`, one action per frame): back, the confirm and Use win over it on the same frame; held when the
scene starts or resumes (the Touchpad or View that closed the inventory screen) it waits for its release, so it does
not open it again. What is said of the Touchpad here holds for Select, button 8, alike: no open surface reads it
(`HOLDING_OPEN_READS`), no preset binds it to interact, and on the Name screen it does nothing. Square is the start screen's inventory button (`MENU_BUTTONS.inventory`), not the holding's. Rebound,
the binding follows the rule for a rebound interact below: on a button an open surface reads it is the inventory's
only while nothing is open (a Circle or Options bound to it then no longer leaves), and on the Name screen never; a
button bound to both interact and the inventory is Use.

**Cross on the holding** (#298; holding.md §6 and §12). Every preset binds Cross as the Calm interact, and on the
holding the scene reads it itself (`holdingPadPress` in `game/gamepad.ts`; the roam's sampler is told
`padInteract: false`, so the pad's interact never reaches the roam's input as well): while something is open over the
holding (the scene's `modalOpen`: a panel, the Name screen, the talk box, build mode, the sleep or the seal) Cross is
the confirm (it presses the panel's focused button, advances the talk box, places the ghost or picks in build mode);
with nothing open it is Use. On the Name screen Cross presses CONFIRM (#316; `NameScreen.press`, the same submit as
its click and Enter in the field, so an empty or refused Name shows its line and the screen stays); CONFIRM shows the
focus frame while the pad is the device. Triangle presses SLEEP (#351; `NameScreen.pressSleep`, as its click; neither
while a Name is with the server or flaring, #530), its glyph drawn 6 px right of the button while the pad is the device.
A Name is with the server only if the scene sent it: a CONFIRM pressed while another of the scene's requests is out
(the chip's STOP, which acts on the Name screen) is dropped like any press then, and the screen does not wait for an
answer to it, so CONFIRM and SLEEP stay live; once a Name is accepted (the flare), no later answer writes an error
line over it (`NameGate` in `game/writView.ts`; review of session 2026-12-22-0207).
Circle or Options closes the screen and never sleeps. The pad reads nothing else there (`namePadPress` in
`gamepad.ts`: back wins over CONFIRM, CONFIRM over SLEEP; menu buttons, not bindings): the Name is typed (a keyboard,
or a phone's; there is no on-screen pad keyboard). One press has one effect: the Cross that opens a panel does not also press its focus
(one decision per frame, from what was open before it). The keyboard's E and touch's USE are unchanged.

**Use on each surface** (`holdingUse` in `game/holdingView.ts`, tested in `game/holdingView.test.ts`; #520). Use is
the keyboard's E, touch's USE, the pad's interact with nothing open, and a rebound interact on a button outside the
set below. One Use does one thing, by what is over the holding:

| Over the holding | Use |
| --- | --- |
| nothing | uses the thing in reach (the prompt's): Kesh's Talk, a station, a plot |
| the away card | closes the card, nothing else |
| the sleep's sit (the Kindled sitting or lying by the post, before the cut) | nothing |
| the seal (a plot's seal scene playing) | nothing |
| the Name screen, build mode | nothing |
| the talk box | advances it |
| a panel (Writ, rack, plot sentence, station) | closes it |

The sleep's sit and the seal are part of `modalOpen` like the rest: neither shows a prompt, a tap on the world does
nothing under them, a tap walk that arrives there uses nothing, and the pad's Cross is the confirm, which they have no
use for. Before #520 E (and any Use not sent by Cross) skipped that and opened the thing in reach under them: the Writ
panel under the Kindled sitting at the post, the plot's station panel under its seal. Touch's USE shows only with the
prompt, so it was never on screen there. Esc, Circle, Options and the gear do nothing on these two surfaces either,
and nor does the inventory's key or button ("Nothing leaves during the sleep's sit or the seal" above; #521, #522).

**A rebound interact and what an open surface reads** (GAME DESIGN, Controls → "Rebinding and what an open panel
reads", ruled 2026-12-21, #519; #319). There is no rebinding screen yet (the client stores a preset's id, §2), and all
three presets bind interact to Cross; this is the rule `holdingPadPress` follows for any binding, and the one a
rebinding screen will follow. Something open over the holding is a third state beside Calm and Combat for the pad's
menu buttons: **what the open surface reads keeps its job while it is open, and a rebound interact acts only while
nothing is open, or on a button the open surface does not read.** The set is fixed (menu conventions, not bindings)
and has one copy, `HOLDING_OPEN_READS` in `game/gamepad.ts`:

| Open | Buttons that are the surface's, never Use |
| --- | --- |
| any surface (a panel, the talk box, build mode, the sleep, the seal, the Name screen) | the four D-pad directions (focus), Cross (confirm), Circle and Options (back), L1 / R1 (tabs) |
| the Name screen, besides | Triangle (SLEEP), Square (delete, once the letter picker is built) |

- Interact bound to one of those is Use with nothing open and does only the surface's job while one is open: a D-pad
  direction moves the focus and does not also close the panel; Circle or Options closes it. One press, one effect.
  With nothing open such a Circle or Options is Use and no longer leaves the holding (the other of the two, Esc and
  the gear still do).
- The set does not narrow to what the surface at hand uses: the rack and the talk box read no Left or Right, only
  build mode reads L1 / R1 today (they turn the ghost), the sleep and the seal read only Circle and Options, and the
  Name screen reads no D-pad and no Square yet. A button of the set that the open surface has no use for does nothing
  there; it is still never Use.
- Interact bound to any other button (L2, R2, L3, R3, the Touchpad, Select, and Triangle or Square off the Name screen) stays
  Use whatever is open, as E does: Use on an open panel closes it, in the talk box it advances, in build mode, on
  the Name screen and under the sleep's sit or the seal it does nothing ("Use on each surface" above).
- Cross, when it is not the interact button, confirms only while something is open and does nothing otherwise.
- No binding is refused for this reason. The note the rebinding screen shows under a binding to a button of the set
  comes with that screen: "Not Use while a panel is open." (only the Use meaning is dropped there: a D-pad direction
  still moves the focus, Cross still confirms, Circle and Options still close), and for Circle or Options also "No
  longer leaves the holding."

Tested in `game/gamepad.test.ts`.

All of these are edges (`padEdges`): a button already held when the scene starts or resumes (the Options that left a
run, or came back from the inventory) counts only after its release, and a held button does not repeat. No preset
binds Options, so the press never reaches the roam (tested in `game/gamepad.test.ts`; the smoke test walks the
Kindled to the outcrop, where Cross with nothing open is Use and opens its panel (#319), presses Cross on the panel,
then Options twice: the first closes the panel, the second leaves). On the start screen Options
is START RUN ([`holding.md`](holding.md) §6), so the press that left the holding must be let go before the next one
starts a run.

**The start screen's guard** (GAME DESIGN, Controls → Menu, decided 2026-12-11 and widened to LOG OUT 2026-12-12;
#299, #310, #343). Letting go is not enough: a double-tap of Options on the holding would leave and then start a run,
and a double-tap of Esc or Circle (both "back" on the holding) would leave and then end the session. So for
`ui.startGuardMs` (600, `controls.json`; a client number, not part of a run's tuning) after the start screen opens,
its two guarded presses do nothing: START RUN by Shift+Enter or the pad's Start / Options (one button,
standard-mapping 9), and LOG OUT by Esc or Circle. A press inside the guard is dropped, not queued: nothing happens
when the guard ends, and the next press after it counts. A click or a tap on the START RUN or the LOG OUT button is
never guarded (it is aimed), and neither is anything else on the screen (HOLDING by Enter or Cross, Triangle's
controls screen, Square's inventory, NEW SEED, and the D-pad on the ENCOUNTER row, #316): each is one press from
undone, and a step on the row starts nothing, shows at once and the other direction undoes it; no screen that leads
here is left by the D-pad. The guard runs from every arrival, whichever screen it came from. The rule above stays
beside it: a button held on arrival counts only after its release, guard or no guard, so a Circle held from the
holding does nothing when let go inside the guard, and a held Esc's key repeats are not presses. Every key and pad
press on the screen takes one path, `guardStartPress` (`StartGuard` and `GUARDED_START_PRESSES` in
`game/startGuard.ts`, tested with a fake clock in `game/startGuard.test.ts`).

**The page** (`apps/client/index.html`): no browser gestures over the game (`touch-action: none`,
`overscroll-behavior: none`, no long-press callout or text selection, no tap flash), the form inputs opting back
in so typing, selecting and pasting work. **Landscape only:** on a touch screen held upright the game waits under
one line, "Turn your phone sideways." (GAME DESIGN's), BitmapText on the Hollow, every running scene paused under
it and the form inputs hidden (`ui/portrait.ts`); turning back resumes them where they were. A request's answer
that comes while its screen is paused under the line is taken, not dropped (`answerLands` in
`game/sceneLife.ts`: paused is not stopped), or the screen would wait for good after the turn: the gate goes on to
the form or the start screen, START RUN starts its run, LOG OUT and the sleep screen reach the form, the inventory
fills (#615, #618). What such an answer starts on the scene's clock waits for the first frame after the turn
(`Landing`, the same file): a paused scene's clock stands still and then jumps over the whole pause, so the
creation screen's closing line and an inventory refusal's line would be over, unread, before the screen showed
again (#618, #620). Held by `scenes/openings.test.ts` and `game/sceneLife.test.ts`; in a browser by
`tools/screenshots-618.mjs` and `tools/screenshots-620.mjs`, and in the smoke, whose last leg opens the page
upright, answers the gate under the line and wants the sign-in form running after the turn (#620). On the first touch on
the canvas the page asks for full screen where the browser allows it (Android), then locks to landscape where
full screen allows it; a refusal is ignored. iOS Safari has none for pages: the web app manifest
(`public/manifest.webmanifest`: `display: fullscreen`, `orientation: landscape`, the Hollow's background) and the
`apple-mobile-web-app-capable` and status-bar meta tags make "Add to Home Screen" open the game full screen. The
home-screen icon is ART's (#140): the manifest lists `icons/icon-192.png` and `icon-512.png` (the 64 px drawing ×3 and
×8, `any maskable`, the Kindled and the island's top inside the centre 80 % circle), and iOS takes
`icons/apple-touch-icon-180.png` (the 60 px drawing ×3) from the `apple-touch-icon` link; the 1× sources are in
`art/clean/app-icon/`. The page covers the whole screen (`viewport-fit=cover`,
status bar `black-translucent`) and keeps the game inside the safe area itself: `#game` is padded by the
`safe-area-inset-*` values and the canvas is sized to what is left (`safeWindow` in `render/cameras.ts`), the Hollow
filling the notch, status-bar and home-indicator strips. (The M2 Task 10 default viewport with an opaque status bar
left a blank status-bar-high band above the game once a home-screen app was turned upright and back: an iOS bug,
David's playtest of 2026-10-21.)

**Tests:** `activeDevice.test.ts` (touch), `touchLayout.test.ts` (the four test screens, 844 × 390 @ 3,
915 × 412 @ 2.6, 1180 × 820 @ 2 and 667 × 375 @ 2, in both modes against the HUD's own panel rectangles,
`runHudRects` and `hudRects`; the sizes; the zones; the stick; a tap and a drag), `touchInput.test.ts` (when each
button fires, the soft-locked aim of a tap, the aim of a drag, HEAVY's hold), `path.test.ts` (holding.md §6),
`orientation.test.ts`, `manifest.test.ts`. `tools/screenshots-m2-10.mjs` plays it on an emulated phone (Playwright
`hasTouch`, several fingers as TouchEvents on the canvas); shots: `docs/screenshots/m2-10/`.
