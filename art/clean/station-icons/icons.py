"""ART: the station icons for the holding HUD's active-action chip (#243), 16 x 16 UI px each, drawn by
hand as pixel maps in the style of the item icons (art/clean/item-icons/icons.py: a dream-night outline,
flat 2-3 step shading, light from the top left), in colour (never tinted). No generations.

One cell per station that has an active action, named by its kind: `field` (the plot kind of
stations.json), `trees` and `outcrop` (station kinds), and `forge` (the plot kind of pieces.json that has
no Ground word yet; drawn now so the sheet need not change when it comes). The post, the store and the rack
have no action, so no chip and no icon.

Writes packages/shared/assets/station-icons-16px.png and station-icons.json.

    python3 art/clean/station-icons/icons.py
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
T = json.loads((ROOT / "packages/shared/data/palette.json").read_text())["tokens"]
K = {
    "o": "dream-night", "P": "choir-paper", "A": "spark-amber", "e": "spark-ember", "G": "choir-gold",
    "b": "wheel-brass-dark", "s": "sleeper-soil", "q": "sleeper-ochre", "i": "watcher-iron",
    "t": "watcher-stone", "D": "hollow-dusk", "v": "hollow-lavender", "u": "hollow-below",
    "d": "hollow-deep", "E": "wheel-eye",
}
S = 16

ICONS = {
    # three grain heads standing over two furrows of tilled soil
    "field": [
        "................",
        "..oo...oo...oo..",
        ".oPEo.oPEo.oPEo.",
        ".oEso.oEso.oEso.",
        ".oEso.oEso.oEso.",
        "..oo...oo...oo..",
        "...b....b...b...",
        "...b....b...b...",
        "..bb...bb..bb...",
        "oooooooooooooooo",
        "osqsqsqsqsqsqsso",
        "osssssssssssssso",
        "oqsqsqsqsqsqsqso",
        "osssssssssssssso",
        "oooooooooooooooo",
        "................",
    ],
    # a twisted tree: a dusk crown on a bent trunk
    "trees": [
        "................",
        "......oooo......",
        "...oooDvvDooo...",
        "..oDDvvvvvDDDo..",
        ".oDvvvvDDvvvDDo.",
        ".oDvvDDDDDvvvDo.",
        "..oDDDuuuDDDDo..",
        ".....oosqso.....",
        "......osqo......",
        ".....osqqo......",
        "......osso......",
        "......osqo......",
        ".....osqsso.....",
        "....osqsqsso....",
        "....oooooooo....",
        "................",
    ],
    # a jagged block of black stone with one ember fleck
    "outcrop": [
        "................",
        "................",
        "................",
        "................",
        "......ooo.......",
        ".....ottio......",
        "....ottiiio.oo..",
        "...ottiiiiooto..",
        "..ottiiiiiioiido",
        "..otiiiiiiiiiido",
        "..oiiiieiiiiddo.",
        "..oiiiiiiiidddo.",
        "...ooiiiiddooo..",
        ".....oooooo.....",
        "................",
        "................",
    ],
    # an anvil with a hot bar on its face and sparks over it
    "forge": [
        "................",
        "................",
        ".....A....e.....",
        "...e....A....G..",
        "......G....A....",
        "...ooooooooooo..",
        "..otiAAAAiiiiido",
        ".ootiiiiiiiiddo.",
        "...oootiiiddoo..",
        ".....otiiddo....",
        ".....oiiiddo....",
        "....otiiiiddo...",
        "...otttiiiiddo..",
        "...oooooooooooo.",
        "................",
        "................",
    ],
}
ORDER = ["field", "trees", "outcrop", "forge"]


def rgb(name):
    h = T[name]
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


def main():
    img = Image.new("RGBA", (S * len(ORDER), S), (0, 0, 0, 0))
    cells = []
    for i, name in enumerate(ORDER):
        rows = ICONS[name]
        assert len(rows) == S and all(len(r) == S for r in rows), (name, [len(r) for r in rows])
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if ch != ".":
                    img.putpixel((i * S + x, y), rgb(K[ch]))
        cells.append({"name": name, "x": i * S, "y": 0, "w": S, "h": S})
    out = ROOT / "packages/shared/assets"
    img.save(out / "station-icons-16px.png")
    sheet = {
        "image": "station-icons-16px.png",
        "cell": S,
        "meta": {"version": "2", "pixelScale": 1, "tinted": False},
        "cells": cells,
        "notes": "ART's station icons for the active-action chip (#243), 16 x 16 UI px, drawn in colour (never tinted), one cell per station with an active action, named by its kind: field (plot kind), trees and outcrop (station kinds), forge (plot kind, later). The post, store and rack have none. Draw at 1 UI px per px, centred in the chip's icon box.",
    }
    (out / "station-icons.json").write_text(json.dumps(sheet, indent=1) + "\n")


if __name__ == "__main__":
    main()
