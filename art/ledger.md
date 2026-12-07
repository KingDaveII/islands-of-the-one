# PixelLab ledger

Every paid PixelLab call made by a nightly session, one row each, appended by the nightly producer
from `.claude/state/pixellab-night.json` (written by the budget hook, `.claude/hooks/pixellab-budget.sh`).
Generations are the balance before the call minus the balance before the next one.

| Night | Tool | Generations | Asset | PR |
| --- | --- | --- | --- | --- |
