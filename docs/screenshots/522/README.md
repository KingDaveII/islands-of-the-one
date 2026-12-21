# #522 Nothing leaves the holding during the seal or the sleep's sit

Made by `tools/screenshots-522.mjs` against the dev stack (`pnpm dev`), session 2026-12-21-0207: a new account, an
Ash Kindled, the island named and Kesh's first word through the API; whole-page shots at 1280 x 720. The script
checks every state through the scene's snapshot and fails on the first that is not as described; on the scene as it
was before #522 it fails at the first press (Esc during the seal leaves for the start screen).

| Shot | What it shows |
|---|---|
| `01-seal-playing-after-the-presses` | The first plot's seal scene (slowed through the tuning), still drawing its ring after Esc, the inventory's key, a click on the gear, a click on the pack button, the pad's Options and the pad's Circle: the holding is up, no inventory, no start screen. |
| `02-kesh-after-the-seal` | The seal played out and Kesh's `afterFirstPlot` talk opened after it, as designed for a first naming. |
| `03-sitting-after-the-presses` | SLEEP pressed: the Kindled lying down by the post (`lie_down`) after the same six presses during the sit. |
| `04-sleep-screen` | The sleep screen follows the sit. |
| `05-logged-out` | The log-out follows: the sign-in form, `GET /api/me` answers 401. |

After the seal the script also checks the presses behave as before: Esc closes Kesh's talk box and stays, the
inventory's key opens the inventory and Esc comes back, Esc with nothing open leaves for the start screen.
