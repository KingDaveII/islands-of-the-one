# #525 The Touchpad, the chip and the HUD's hand, the away card and SLEEP under the sit and the seal

Made by `tools/screenshots-525.mjs` against the dev stack (`pnpm dev`, on Postgres), session 2026-12-21-0207: a new
account, an Ash Kindled, the island named, Kesh's first word, one wild sliver granted into the store (`inv:grant`);
whole-page shots at 1280 x 720. The script checks every state through the scene's snapshot, the canvas's CSS cursor
and the requests the page sent, and fails on the first that is not as described. With each fix taken out in turn it
fails at that fix's check (the chip that came back, the cursor over the chip during the seal, the away card under the
seal, SLEEP during a feed); on the scene as it was before #525 it fails at the first press (the Touchpad).

| Shot | What it shows |
|---|---|
| `01-touchpad-opened-the-inventory` | The pad's Touchpad opened the inventory over the holding with nothing open. The Touchpad closes it again and does not reopen it; over the Writ panel it does nothing, as the I key; over a station panel it closes the panel and opens the inventory. |
| `02-chip-working` | Working the outcrop a second time: the chip that came back after a stop, the hand cursor over it (a click stops the action again). |
| `03-seal-chip-clicked-no-card` | The first plot's seal scene (slowed through the tuning) after a click on the chip (no stop sent, the action still running), a click on the gear, the Touchpad, a heartbeat whose answer carries an away card (not opened) and a click on the pack button; the cursor over all three controls was the default arrow. |
| `04-away-card-after-the-seal` | The seal over (the hand back over the pack button, the mouse not moved) and Kesh's talk closed: the next heartbeat opened the card that was kept. |
| `05-first-feeding-talk-not-under-a-sit` | SLEEP pressed while the first feed was with the server (its answer held back 1.5 s by the script): the press was dropped, and Kesh's `afterFirstFeeding` talk opened over a Kindled that is not sitting. |
| `06-sit-chip-clicked-no-card` | SLEEP: the Kindled at the post (the scene's clock slowed so the 1.6 s can be checked) after the same presses and heartbeat as during the seal; the chip still draws and counts. |

After the sit the script checks that the sleep screen and the log-out follow, and, logging in again through the API,
that the action is still running on the server: two stops were sent in all, both outside the seal and the sit.
