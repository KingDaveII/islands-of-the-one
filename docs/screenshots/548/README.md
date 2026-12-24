# #548 A world hover tip shows only inside the world view

Made by `tools/screenshots-548.mjs` against the dev stack (`pnpm dev`), session 2026-12-24-0207: a new account, an Ash
Kindled, the island named, Kesh's first word, the north-west plot a sown field; whole-page shots in a 1280 x 720
window, where the world view is 960 x 540 with a margin of the Hollow around it (160 px left and right, 90 px above
and below). The mouse is Playwright's (its shots do not draw the pointer), touch is its `hasTouch` taps. The script
checks every state through the scene's snapshot (`plotTip`, `plotTipAt`) and fails on the first that is not as
described (17 checks, all passing on this commit).

Before the fix (the same script with `SOFT=1` on the code as it was) three checks failed, the first of them read from
the code by ART (#547) and reproduced here: the mouse in the margin above the world view, where the world camera would
put the north-east plot's ground if it drew there, got that plot's tip (`00-`); a tap there left a tip; and a tapped
spot the camera scrolled into the margin kept its tip, since #538 tested a finger's spot against the whole screen.

| Shot | What it shows |
|---|---|
| `00-before-the-fix-mouse-in-the-margin-tip` | The code as it was: the mouse in the top margin (about 830, 40), over no drawn ground, and the unnamed plot's line in the Hollow. |
| `01-mouse-on-a-plot-inside-the-view-tip` | The mouse on the north-east plot inside the world view: its tip, as before. |
| `02-mouse-in-the-margin-no-tip` | The mouse where it was in `00-`: no tip. |
| `03-mouse-just-inside-the-edge-tip-box-in-the-margin` | The mouse on the plot just inside the view's top edge: the tip shows, and its box reaches up into the margin (only the point is asked). |
| `04-tap-in-the-margin-no-tip` | Touch. A tap at the same margin point: no tip. (The tap still walks the Kindled toward that ground, as before; see the hand-back of #548.) |
| `05-tap-on-a-plot-inside-the-view-tip` | From nearer, the same tile is inside the view; a tap on it: its tip. |
| `06-tapped-ground-scrolled-into-the-margin-no-tip` | The Kindled walked south and the camera scrolled the tapped ground across the view's top edge, still on the screen: no tip. |
| `07-back-inside-the-view-tip-again` | Walked back: the tip is on the same ground again. |
