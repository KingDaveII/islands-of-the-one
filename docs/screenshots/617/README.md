# #617: what closes the While you were away card, played in a browser

Made by `tools/screenshots-617.mjs` against the dev stack (server and client in dev mode, on Postgres), session
2026-12-30-0207. Headless Chrome through Playwright: a desktop page of 1280 x 720 (keyboard, mouse and a pad the
script puts in `navigator.getGamepads`), then an emulated phone (`hasTouch`, 844 x 390 CSS px at 3, so its shots
are 2532 x 1170; the fingers of `tools/lib/touch-fingers.mjs`) on the same account.

The rule (GAME DESIGN, 2026-12-30, #616; `docs/design/holding.md` section 13, "Dismissing"): the card closes only
on a new press or a new push of the left stick from rest, on every device, and the press that closes it does
nothing else.

The card needs 30 minutes away. The script raises it under a session that is already playing: the server's own CLI
hook `holding:away <username> 2` moves the Kindled's clocks back two hours in the dev database, and the scene's
heartbeat (`refresh()`, called by the script instead of waited for) brings the card with its answer. No server rule
and no game data was changed. The account: new, an Ash Kindled, the island named, the stone outcrop worked.

## What the script did, and what it read

Every check reads the holding's snapshot (`window.__iot.holding()`: `away`, `panel`, `promptLabel`, `walking`, the
position), not the pixels. All 27 passed on the code as committed.

1. **E beside the outcrop.** The Kindled stands at the outcrop's interact point, the card is raised (`01`). E: the
   card closes, and 600 ms later no panel is open and the USE prompt is back (`02`). A second E opens the
   outcrop's panel (`03`).
2. **A held key's repeat.** Z (bound to nothing) is pressed and held before the card is raised; eight more
   `keydown`s of the held key follow (Playwright sends them with `repeat: true`); the card is still up (`04`).
   Z released: still up. Z pressed anew: it closes.
3. **Walking under the card.** From the start point, D held (the Kindled walks right); the card is raised and the
   Kindled stops; eight repeats of D leave the card up and the Kindled where it stopped (`05`). Z pressed closes
   the card, and with D still down the Kindled walks on (its x grew over the next 400 ms).
4. **The left stick.** Pushed right (0.9) before the card is raised and held: the card stays (`06`). Swung through
   down-right to down without coming to rest: stays. Brought to (0.2, 0.1): stays. Pushed up: it closes. Then the
   stick at rest as the card is raised: it stays, and the first push (left) closes it.
5. **The mouse.** The left button pressed on bare ground and held, the card raised: it stays. The button released:
   it stays (`07`). A click: it closes, no panel opens, and the action is still running (`08`).
6. **Touch (the phone).** Beside the outcrop, the card raised (`10`). A tap on the outcrop itself, which in reach
   is a Use: the card closes, no panel opens and no walk starts (`11`); a second tap there opens the panel. Then a
   finger put down on bare ground and held, the card raised: it stays; the finger lifted: it stays (`12`); a tap
   closes it and starts no walk.

## Seen failing first

The same script was run three times while the scene was being changed, one fix at a time:

- On the scene as it was (none of the three fixes): it stopped at step 1 with
  `E closed the card and opened nothing: got "stone-outcrop", want null`. Its `02` from that run is kept as `09`.
- With only the E fix: step 1 passed and it stopped at step 2 with
  `Z held as the card opened, repeating: the card stays: got false, want true`.
- With the E and the key fixes: steps 1 to 3 passed and it stopped at step 4 with
  `pushed right as the card opened and held: the card stays: got false, want true`.

Steps 5 and 6 (mouse, touch) were only run with all three fixes in. The fixes do not touch their path (the pointer
handlers and the touch layer are unchanged), so they are taken to have held before; that was not run.

## The pictures

| Shot | When | What is in it |
|---|---|---|
| `01-card-up-beside-the-outcrop.png` | The card just raised, the Kindled at the outcrop. | The card in the middle of the holding: the title WHILE YOU WERE AWAY, five lines ("Away 2 hours.", "Trees: 6 twisted logs, in the basket", "Outcrop: 1200 black stone, in the basket", "Mining 1 → 5", "Writ: about two days left"), a divider and, muted, "Press anything to wake." The card covers the Kindled, the outcrop and the rack; no prompt is drawn. Around it: the Writ's panel top left (BLACK ROCK, its Old Letters, "about two days"), the gear and the purse top right, the MINING 5 chip at the bottom, PACK 0/20, Kesh fishing bottom right. |
| `02-e-closed-the-card.png` | 600 ms after the E that closed the card. | No card and no panel. The Kindled stands left of the outcrop with the prompt "E USE" over it. The rack, the Writ post and the store are in view; the chip and the rest of the HUD as before. |
| `03-second-e-opens-the-panel.png` | After the second E. | The STONE OUTCROP panel: "You: 1 black stone every 6 s", "Basket: 1201 black stone", "Mining 5 · 4506 XP to next", STOP WORKING lit, TAKE ALL. It covers the Kindled and the outcrop. |
| `04-z-held-and-repeating-card-up.png` | Z held since before the card, after eight repeats. | The card, up: "Away 2 hours.", the Outcrop line, "Mining 5 → 6", the Writ line, "Press anything to wake." The chip reads MINING 6. |
| `05-d-held-card-up-kindled-stands.png` | D held since before the card, after eight repeats. | The card, up (Mining 6 → 7). The view has moved with the Kindled's walk (the plots sit higher and the island's lower edge shows); the Kindled is under the card and not seen. |
| `06-stick-pushed-as-the-card-opened.png` | The stick held right since before the card, 400 ms after it came up. | The card, up (Mining 7 → 8); the Kindled under it, not seen. |
| `07-mouse-released-card-up.png` | The left button held since before the card, then released. | The card, up: three lines (away, the Outcrop, the Writ). The chip reads MINING 9. No cursor is drawn in a headless shot. |
| `08-click-closed-the-card.png` | 400 ms after the click that closed the card. | No card, no panel. The Kindled left of the outcrop under "E USE"; the chip still MINING 9 with its ring. |
| `09-e-closed-the-card-fix-undone.png` | Step 1 on the scene as it was before #617, 600 ms after the one E. | The card is gone and the STONE OUTCROP panel is open (the same panel as `03`): that one E closed the card and used the outcrop. |
| `10-phone-card-up-beside-the-outcrop.png` | The phone, the card just raised beside the outcrop. | The card in the middle (away, the Outcrop, "Mining 9 → 10", the Writ, "Press anything to wake."), over the Kindled and the outcrop. The gear in its square top right, the purse beside it, MINING 10, PACK 0/20. No USE button and no stick. |
| `11-phone-tap-closed-the-card.png` | 600 ms after the tap on the outcrop that closed the card. | No card, no panel. The Kindled left of the outcrop, the word USE over it (no key glyph, as on touch), and the round USE button with its hand glyph bottom right. |
| `12-phone-finger-lifted-card-up.png` | A finger held since before the card, just lifted. | The card, up (away, the Outcrop, the Writ). No stick ring and no USE button are drawn. |

## What was not shown

- The Kindled is hidden in every shot with the card up: the card opens over the middle of the view,
  where the Kindled stands. That it stood still (step 3) and where it was are from the snapshot only.
- No finger, no mouse cursor and no stick position is in any picture; what was held and when is known from the
  script's own events.
- The pad is an object the script puts in `navigator.getGamepads`, not a real pad; no pad button was pressed in
  this script (a button's press under the card is `padEdges`, as before).
- Key repeat is Playwright's (`keyboard.down` on a key already down), not an operating system's own timing. The
  case of a key held from the start screen into the holding was not played.
- The touch stick dragged out and held as the card opens was not played (the finger in step 6 was down without a
  drag); nor USE held as the card opens (GAME DESIGN's #614).
- An emulated phone in headless Chrome; no real phone, no real pad. One station only (the stone outcrop); Kesh's
  Talk spot, the post, the rack and a plot were not stood beside.
- Mouse and touch were not run on the code before #617.
