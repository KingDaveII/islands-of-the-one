# #615: #613's USE guard, played in a browser on the holding

Made by `tools/screenshots-615.mjs` against the dev stack (server and client in dev mode, on Postgres), session
2026-12-30-0207. An emulated phone: headless Chrome through Playwright with `hasTouch`, 844 x 390 CSS px at 3 device
px (the shots are 2532 x 1170). The fingers are those of `tools/lib/touch-fingers.mjs`: touch events built in the
page on the game's canvas, so one finger can lift while another stays down.

The rule (GAME DESIGN, 2026-12-30, #612; `docs/design/controls.md` section 6; built in #613): USE acts on its
release, and a USE that no longer shows when its finger lifts presses no Interact.

## What the script did

1. A new account with a Kindled, the holding opened from the start screen by taps.
2. A tap on the stone outcrop: the Kindled walks to it and its panel opens. A tap outside closes the panel. The
   prompt and the USE button then show.
3. The control: one finger pressed on USE and lifted, nothing else touched. The panel opened on the lift (not on
   the press). So the point the script holds is USE, and its lift is a Use while the prompt shows. Closed again by a
   tap outside.
4. The case: finger 1 down on USE and held; finger 2 taps the outcrop; the panel opens (`01`); the script reads
   that USE no longer shows; finger 1 lifts; 600 ms later `02` is taken and the script reads the open panel.

## The pictures

| Shot | When | What is in it |
|---|---|---|
| `01-use-held-panel-open.png` | Finger 1 still down where USE was, 300 ms after finger 2's tap opened the panel. | The STONE OUTCROP panel is open (its three lines, WORK HERE lit, TAKE ALL) over the Kindled and the outcrop, which it covers. No USE button and no prompt are drawn: they left when the panel opened. The gear, the purse, PACK 0/20 and the waiting line's chip are drawn. |
| `02-use-lifted.png` | 600 ms after finger 1 lifted, on the code as committed (with #613's guard). | The same panel, still open. The file is byte for byte the same as `01`: the lift changed nothing on the screen. |
| `03-use-lifted-guard-undone.png` | The same script and steps, same account, with the guard undone locally and not committed (`TouchControls` calling `this.input.up(...)` without `{ showing }`, as before #613), 600 ms after finger 1 lifted. | The panel is gone. The Kindled stands left of the outcrop, the USE prompt is over the outcrop and the USE button is back, bottom right. |

With the guard the script ended with "the panel stayed open". With the guard undone it stopped with
`the panel stays open after the lift: panel null`: the old code closes the panel on that lift, as #613 said, and the
script fails on it. Its `01` in that run showed the open panel as here (not kept: the same picture).

## What was not shown

- No finger is drawn in any picture: a headless browser draws no touch points, and the game draws nothing under a
  finger held on a button that no longer shows. That finger 1 was down in `01` and up in `02` is known from the
  script's own events only, and from the control in step 3 (the same point, pressed and lifted, is a Use).
- The pressed look of USE before the tap (finger 1 down, the panel not yet open) was not photographed.
- One station only (the stone outcrop). The talk box (Kesh), the Writ post, the rack and a plot's panel under a
  held USE were not played, nor USE in a run.
- An emulated phone in headless Chrome, with touch events dispatched by script; no real phone.
- Nothing here reads the pixels: the checks are the holding's snapshot (`window.__iot.holding().panel`) and the
  touch layer's `showing('use')`; the pictures were looked at by eye.
