# #555 A row's card in build mode

Made by `tools/screenshots-555.mjs` against the dev stack on Postgres (`pnpm dev`), session 2026-12-25-0207: a new
account, an Ash Kindled, the island named, Kesh's first word, the north-west plot a sown field, the materials for two
pieces granted (`inv:grant`); whole-page shots at 1280 x 720 (the keys and the mouse) and at 480 x 270 (touch). The
mouse and the keys are Playwright's; touch is its `hasTouch` taps and, for a resting and a sliding finger, touch
events through the browser's debugging protocol. The script checks every state through the scene's snapshot
(`build.tip`, read every frame where it says "in any frame") and fails on the first that is not as described
(41 checks, all passing on this tree). The rule is ART's, `docs/design/readability.md` §3.

| Shot | What it shows |
|---|---|
| `01-keys-focused-row-card-no-ghost` | The keys, no ghost: the focused row's card beside the list. |
| `02-keys-ghost-up-no-card` | Enter picked the Clay channel: the ghost is up, the card is away (also after Up and Down with the ghost up). |
| `03-keys-ghost-dropped-card-stays-away` | Esc dropped the ghost: the card stays away, 40 frames on. The next Down brought it back on the row the focus moved to (checked, no shot). |
| `04-keys-built-card-stays-away` | Enter picked and Enter built the channel: no card in the 60 frames after, as the piece rises. The next Down brought it back (checked, no shot). |
| `05-mouse-on-a-row-card-with-the-ghost-up` | The Seed jars' ghost is up; the mouse is on the channel's row: that row's card, over the plot. It went when the mouse left the row; with the ghost dropped and the focused row's card away, the mouse on a row still showed that row's card (checked, no shot). |
| `06-touch-row-tapped-ghost-no-card` | Touch, 480 x 270; the focus ring is still on a row from the keys and shows no card. A quick tap on the Seed jars' row picked them: no card in any of the 40 frames around the tap, nor later. |
| `07-touch-turn-no-card` | TURN tapped: the ghost turned, no card in any frame. |
| `08-touch-tap-again-to-build-no-card` | A tap on the ground: "Tap again to build", no card in any frame. |
| `09-touch-finger-resting-on-a-row-card` | A finger resting on the standing channel's row (the press selected it on the way down): no card at 150 ms, its card once past 300 ms. |
| `10-touch-finger-lifted-no-card` | The finger lifted: the card is gone, and stays gone. A finger resting on the jars' row showed their card, and sliding off the row with the finger still down took it away (checked, no shot). |
| `11-touch-built-no-card` | Two taps on the ground built the jars: one request, no card in any frame. |

What Phaser sends a row's zone for a finger (printed by the script, Phaser 3 in headless Chrome): on the way down
`pointerdown` and `pointerover`; when it lifts on the row `pointerup` and `pointerout`; when it slides off the row
still down `pointerout`. So the zone's hover was not left stale by a lifted finger. The card that stayed before this
change was the focused row's: a press on a row moves the focus there, and it showed whenever the focus ring was on
(a key used earlier, or the pad), with the ghost up. The rule as built does not lean on these events for a finger: the
list reads the finger's own state and place each frame.

Not in the browser run:

- The pad. Its card is the keys' rule, `buildCardRow` and `buildFocusAway`, tested in
  `apps/client/src/game/buildCard.test.ts`, and this script does not play it. (This line used to say headless Chrome
  has none. It has none of its own, but a fake standard-mapping pad on `navigator.getGamepads` plays in it, as
  `tools/screenshots-554.mjs` does since #561: the pad was left out here, not impossible. Corrected in #569.)
- A real phone. The touch here is Chrome's emulated one.
- A mouse left on a row while touch is the device (unit-tested: no card).

As built, not ruled: a finger that slid off its row and back onto it without lifting shows no card (the script prints
it); the hold counts only on the row the finger went down on.
