"""ART: the hung-weapon sprites (#158): the rack's three weapons as they hang from its pegs. Hand-made in code, no
generations; deterministic.

One strip in the engine sheets' format (packages/shared/assets/hung-weapons.png + .json, meta version 2, 1 world
px per px, untinted): a 16 x 24 cell per weapon, in roster order (`hookblade`, `sling`, `keelmaul`). Each cell holds
the weapon seen hanging from a peg, a rope loop at the top; the named point `hang` is the loop's top pixel, the
spot that sits on the peg tip (`peg_0`..`peg_2` of `prop-weapon-rack`): draw the cell at
`rack origin + peg - hang`. The weapon hangs down over the rack's top rail and is drawn after the rack.

Light from the top left, no dither, no alpha, only whitelist colours, none of the reserved signal colours.

    python3 art/clean/hung-weapons/hung.py
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
OUT_PNG = ROOT / "packages/shared/assets/hung-weapons.png"
OUT_JSON = ROOT / "packages/shared/assets/hung-weapons.json"
REVIEW = ROOT / "art/review/hung-weapons.png"
RACK = ROOT / "art/clean/prop-weapon-rack/idle/frame-0.png"


def hx(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


KEY = {k: hx(v) for k, v in {
    "d": "#2a2540",  # hollow-deep outline
    "r": "#9c5b4a", "f": "#c98f78",  # rope: sleeper-ochre, sleeper-flesh
    "b": "#a8743a", "l": "#c79a3e", "k": "#8a6420",  # wood: bronze, brass, brass-dark
    "s": "#e8e2d6", "t": "#7d8794", "i": "#4a4e57",  # steel: shell, stone, iron
    "p": "#8c7f6e", "q": "#5e5448",  # leather: lit, shade
    "c": "#e3c29e",  # clay pellet
}.items()}

CW, CH = 16, 24
HANG = (7, 1)  # the loop's top pixel in every cell

HOOKBLADE = [  # cord loop, hilt wrapped in cord, guard, curved blade, hook on the back
    ".......ddd......",
    "......dfrrd.....",
    "......dr.fd.....",
    "......dfrrd.....",
    ".......ddd......",
    "......dlbkd.....",
    "......dfrrd.....",
    "......drfrd.....",
    ".....dddddddd...",
    ".....dtsssstd...",
    ".....dtsssstd...",
    "......dtssstd...",
    "......dtsstd.d..",
    "......dtsstdd...",
    "......dtsstd.d..",
    ".......dtstd.d..",
    ".......dtsttdd..",
    ".......dtsstd...",
    "........dtsd....",
    "........ditd....",
    ".........dd.....",
    "................",
    "................",
    "................",
]

SLING = [  # strap draped over the peg, two cords, a small leather pouch with a clay pellet showing
    ".......ddd......",
    "......dfrrd.....",
    "......dr.fd.....",
    "......dfrrd.....",
    ".....drdrdrd....",
    ".....drd.drd....",
    ".....dfd.dfd....",
    ".....drd.drd....",
    "......drdrd.....",
    "......dddddd....",
    "......dppppd....",
    "......dpccqd....",
    "......dppqqd....",
    "......dpqqqd....",
    ".......dqqd.....",
    ".......dddd.....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
]

KEELMAUL = [  # cord loop on the handle, a handle, a heavy keel-wood head banded in iron (9 px, clear of the Sling)
    ".......ddd......",
    "......dfrrd.....",
    "......dr.fd.....",
    "......dfrrd.....",
    ".......ddd......",
    "......dlbkd.....",
    "......dlbkd.....",
    "......dlbkd.....",
    "...ddddddddddd..",
    "...dtiilbbkitd..",
    "...dtiibbbkitd..",
    "...dtiibbkkitd..",
    "...dtiibkkkitd..",
    "...dtiikkkkitd..",
    "...ddddddddddd..",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
]

WEAPONS = [("hookblade", HOOKBLADE), ("sling", SLING), ("keelmaul", KEELMAUL)]


def cell(rows):
    assert len(rows) == CH and all(len(r) == CW for r in rows), "cell shape"
    im = Image.new("RGBA", (CW, CH))
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != ".":
                im.putpixel((x, y), KEY[ch])
    return im


def main():
    sheet = Image.new("RGBA", (CW * len(WEAPONS), CH))
    cells = []
    for i, (name, rows) in enumerate(WEAPONS):
        sheet.paste(cell(rows), (i * CW, 0))
        cells.append({"name": name, "x": i * CW, "y": 0, "w": CW, "h": CH, "points": {"hang": list(HANG)}})
    sheet.save(OUT_PNG)
    OUT_JSON.write_text(json.dumps({
        "image": OUT_PNG.name,
        "cell": {"w": CW, "h": CH},
        "meta": {"version": "2", "pixelScale": 1, "tinted": False},
        "cells": cells,
        "rack": {
            "sheet": "prop-weapon-rack",
            "pegs": ["peg_0", "peg_1", "peg_2"],
            "note": "Weapon i of the roster (weaponOrder, owned ones only) hangs from peg_i; draw its cell at "
                    "(rack frame x + peg.x - hang.x, rack frame y + peg.y - hang.y), after the rack. "
                    "A peg whose weapon is out with the Kindled (taken) stays bare.",
        },
        "notes": "ART, #158. One 16 x 24 cell per rack weapon, in roster order. `hang` is the cord loop's top "
                 "pixel, the spot on the peg tip. Made by art/clean/hung-weapons/hung.py.",
    }, indent=2) + "\n")
    # review board (looking only, 8x): each cell on its own, then the rack with all three hung, and with the middle one taken
    rack = Image.open(RACK).convert("RGBA")
    pegs = [(27, 24), (37, 24), (45, 23)]

    def hung(skip=None):
        r = rack.copy()
        for i, (name, _) in enumerate(WEAPONS):
            if i != skip:
                r.alpha_composite(sheet.crop((i * CW, 0, i * CW + CW, CH)), (pegs[i][0] - HANG[0], pegs[i][1] - HANG[1]))
        return r.crop((10, 14, 58, 62))

    bg = Image.new("RGBA", (sheet.width + 4 + 48 + 4 + 48, 48), hx("#e3c29e"))
    bg.alpha_composite(sheet, (0, 0))
    bg.alpha_composite(hung(), (sheet.width + 4, 0))
    bg.alpha_composite(hung(skip=1), (sheet.width + 4 + 52, 0))
    REVIEW.parent.mkdir(parents=True, exist_ok=True)
    bg.resize((bg.width * 8, bg.height * 8), Image.NEAREST).save(REVIEW)


if __name__ == "__main__":
    main()
