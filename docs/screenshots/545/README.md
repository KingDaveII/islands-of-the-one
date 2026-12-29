# #545 The unsown field says "Kesh has seeds for you." while his seeds are due

Made by `tools/screenshots-545.mjs` against the dev stack (`pnpm dev`), session 2026-12-24-0207: a new account and
Kindled, the island named, Kesh's word taken and the north-west plot named a field through the API, then the page
reloaded, so his seeds are due and his talk never opened (a talk that was missed); whole-page shots at 1280 x 720,
deviceScaleFactor 2. The field's panel is opened as a player opens it (walk up, Use). The script checks each state
through the scene's snapshot (`panelLines.waiting`, `result`, `panelBox`) and in the rows the scene draws, and fails
on the first that is not as described (16 checks, all passing on this commit). One register per run (the server
allows 10 an hour per process).

| Shot | What it shows |
|---|---|
| `01-seeds-due-none-held` | The seeds due, no grey seed in the pack or the store: "Kesh has seeds for you." one row under "Not sown yet.", in muted ink, with no press on SOW and no refusal line. |
| `02-sow-refused-as-before` | SOW pressed without a seed: its refusal is the line it always was ("You don't have that many.") in the result row; Kesh's line stays; no talk opens. |
| `03-seeds-given-line-gone` | The seeds asked of Kesh (`POST /api/kesh/seeds`, what Talk sends) and the scene's next read: the line is gone, the panel one row shorter, "Not sown yet." and SOW as before. |

Not shot: a seed held while his are still due (it needs the grant CLI); `holdingView.test.ts` covers it, for the pack
and for the store.
