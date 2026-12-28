# #580 No text pulses or fades by alpha; a written-out key stands 4 px clear of its verb

Made by `tools/screenshots-580.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-27-0207: a new
account and Kindled, the start screen, the controls screen with the keys (C) and with a pad, then a short run the
sim's autopilot plays (seed 580, the default encounter) to its results screen. Shots are whole-page at 960 x 540
(2 device px per UI px); the `-4x` ones are a crop of the shot before them, each device px drawn 4 x 4. A headless
browser has no pad, so the script puts a fake standard-mapping DualSense on `navigator.getGamepads`, as
`tools/screenshots-572.mjs` does. The script watches each screen for 90 frames (1.5 s, more than a whole swing of the
old 600 and 700 ms pulses) and reads every object the scene draws, and everything inside its containers: 19 checks,
all passing on that tree. The rules are ART's (`docs/design/readability.md` §4 "No alpha fades on text", §6).

A still cannot show that nothing pulses: that is the script's 90 frames (no object under alpha 1, no tween running
in the scene) and the lint rule in `eslint.config.js`. What the stills show is each text at its full ink.

| Shot | What it shows |
|---|---|
| `01-start-holding-button-solid` | The start screen. HOLDING is solid, like the buttons beside it (it pulsed to 75%); its amber face is what marks it as the main action. The seed's caret is on in this frame: it now goes on and off in whole steps every 400 ms (it faded to nothing and back), and the script saw it both shown and hidden. |
| `02-start-buttons-4x` | The button row of `01-`, enlarged. |
| `03-controls-keys-footer-solid` | The controls screen with the keys. The footer is solid (it pulsed to 30%), still at y 254 and centred. |
| `04-controls-keys-footer-4x` | The footer of `03-`, enlarged: 4 UI px of clear ground from LEFT to RIGHT and 4 from RIGHT to "switch" (it was 3), measured by the script on the shot's pixels (LEFT x 185 to 202, RIGHT 207 to 230, "switch" 235 to 256). |
| `05-controls-dualsense-footer-solid` | The same with a DualSense: glyphs and words, solid. |
| `06-controls-dualsense-footer-4x` | The footer of `05-`, enlarged: a glyph and a word keep the row's 2 px, as before; nothing in it moved. |
| `07-results-hint-solid` | The results screen: the hint "or click to continue" after the Enter glyph is solid (it pulsed to 30%), at y 234. |
| `08-results-hint-4x` | The hint of `07-`, enlarged. |

What went with the pulses: the results hint and the controls footer no longer move, so nothing on those two screens
draws the eye to the way on; HOLDING no longer breathes, and its amber face alone says it is the main action.
`readability.md` names no other cue for these, so none was added.

The gap's rule is held by `apps/client/src/render/startHints.test.ts` ("a written-out key stands 4 px of ink clear
of its verb"), which also checks that no hint line of the start screen holds a written-out key before a word, so
none of its rows moved. `tools/screenshots-559.mjs`, `-572.mjs` and `-575.mjs` were run again on this tree (135, 136
and 41 checks, all passing), and `-351.mjs`, whose checks pin the start screen's hint panel.
