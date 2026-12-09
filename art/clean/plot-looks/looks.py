"""ART: the rest of M2 Task 5's looks: the unnamed plot and Kesh's clay tile (the panel is drawn by code, see
docs/design-system/m2-ui-kit.md "Plot sentence"). Hand-made in code, no generations; deterministic.

One cell sheet in the engine sheets' format (packages/shared/assets/plot-looks.png + plot-looks.json, meta
version 2, 1 world px per px, untinted):

- `clay-tile`, `clay-tile-tilt`, `clay-tile-edge` (12x9, 12x9, 4x9): the word tile Kesh tosses, flat, turning,
  on edge. Fired clay (sleeper-soil face lit top-left, sleeper-flesh below-right) in a hollow-deep outline, a
  pressed sleeper-ochre mark: half a stroke, "a clay tile with half a letter on it" (Lore), no real letter.
- `corner` (12x12, north-west; the client flips it for the other three), `dash` (8x2, horizontal; rotate or
  draw 2x8 for the sides): the unnamed plot's outline: a small cairn of grey stones at each corner and dashes
  of hollow-dusk between them, replacing the placeholder dotted line (`plotOutline`).
- `pebbles` (64x64, seamless, transparent): a few stones lying in the bare ground inside an unnamed plot,
  tiled over its rect: "Ground, but not yet ground for anything."

Light from the top left, no dither, no alpha, only whitelist colours.

    python3 art/clean/plot-looks/looks.py
"""
import json
import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
OUT_PNG = ROOT / "packages/shared/assets/plot-looks.png"
OUT_JSON = ROOT / "packages/shared/assets/plot-looks.json"
REVIEW = ROOT / "art/review/plot-looks.png"


def hx(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


T = {k: hx(v) for k, v in {
    "deep": "#2a2540", "below": "#5b5478", "dusk": "#a99fc4", "ochre": "#9c5b4a", "flesh": "#c98f78",
    "soil": "#e3c29e", "stone": "#7d8794", "iron": "#4a4e57",
}.items()}

SHEET_W, SHEET_H = 64, 96


def put(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), T[c])


def tile(rows):
    """rows: strings, '.' empty, d deep, s soil, f flesh, o ochre."""
    key = {"d": "deep", "s": "soil", "f": "flesh", "o": "ochre"}
    im = Image.new("RGBA", (len(rows[0]), len(rows)))
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch in key:
                put(im, x, y, key[ch])
    return im


CLAY = tile([
    ".dddddddddd.",
    "dssssssssssd",
    "dsssooooosfd",
    "dssosssssffd",
    "dssososssffd",
    "dssosssssffd",
    "dsssssssfffd",
    "dffffffffffd",
    ".dddddddddd.",
])
# turning: narrower, the right side nearer (taller by a pixel), the mark foreshortened
TILT = tile([
    "..dddddddd..",
    ".dsssssssfd.",
    ".dssoooosfd.",
    ".dsosssssfd.",
    ".dsosssssfd.",
    ".dsosssssfd.",
    ".dssssssffd.",
    ".dffffffffd.",
    "..dddddddd..",
])
EDGE = tile([
    ".dd.",
    "dfdd",
    "dfod",
    "dfod",
    "dfod",
    "dfod",
    "dfod",
    "dffd",
    ".dd.",
])


def corner():
    """North-west corner of an unnamed plot: a small cairn, then dashes running east and south."""
    im = Image.new("RGBA", (12, 12))
    # the cairn: three stones, lit top-left, 1 px outline
    stones = [(0, 0, 4, 3), (3, 2, 4, 3), (0, 3, 3, 3)]
    for x0, y0, w, h in stones:
        for y in range(y0 - 0, y0 + h):
            for x in range(x0, x0 + w):
                edge = x in (x0, x0 + w - 1) or y in (y0, y0 + h - 1)
                put(im, x, y, "deep" if edge and (x, y) not in ((x0, y0),) and False else "stone")
    for x0, y0, w, h in stones:  # light on the top-left, iron under the bottom-right
        for x in range(x0, x0 + w):
            put(im, x, y0, "dusk")
        put(im, x0, y0 + 1, "dusk")
        for x in range(x0 + 1, x0 + w):
            put(im, x, y0 + h - 1, "iron")
        put(im, x0 + w - 1, y0 + h - 2, "iron")
    # dashes: five on, two off, along the top row pair (rows 0-1) and the left column pair (cols 0-1)
    for x in range(8, 12):
        put(im, x, 0, "dusk")
        put(im, x, 1, "below")
    for y in range(8, 12):
        put(im, 0, y, "dusk")
        put(im, 1, y, "below")
    return im


def dash():
    im = Image.new("RGBA", (8, 2))
    for x in range(5):
        put(im, x, 0, "dusk")
        put(im, x, 1, "below")
    return im


def pebbles():
    rng = random.Random("plot-looks-pebbles")
    im = Image.new("RGBA", (64, 64))
    spots = set()
    while len(spots) < 12:
        spots.add((rng.randrange(64), rng.randrange(64)))
    for cx, cy in sorted(spots):
        w = rng.choice([2, 2, 3])
        for i in range(w):
            put_wrap(im, cx + i, cy, "dusk" if i == 0 else "stone")
            put_wrap(im, cx + i, cy + 1, "iron" if i else "stone")
    return im


def put_wrap(im, x, y, c):
    im.putpixel((x % 64, y % 64), T[c])


def main():
    sheet = Image.new("RGBA", (SHEET_W, SHEET_H))
    placed = [
        ("clay-tile", CLAY, 0, 0), ("clay-tile-tilt", TILT, 16, 0), ("clay-tile-edge", EDGE, 32, 0),
        ("corner", corner(), 0, 16), ("dash", dash(), 16, 16), ("pebbles", pebbles(), 0, 32),
    ]
    cells = []
    for name, im, x, y in placed:
        sheet.paste(im, (x, y))
        cells.append({"name": name, "x": x, "y": y, "w": im.width, "h": im.height})
    sheet.save(OUT_PNG)
    OUT_JSON.write_text(json.dumps({
        "image": OUT_PNG.name,
        "cell": 64,
        "meta": {"version": "2", "pixelScale": 1, "tinted": False},
        "cells": cells,
        "notes": "ART, M2 Task 5. clay-tile / clay-tile-tilt / clay-tile-edge: Kesh's word tile in the toss "
                 "(flat, turning, on edge). corner: the unnamed plot's north-west corner cairn (flip for the "
                 "others); dash: 8x2 dash of its outline (draw rotated for the sides); pebbles: 64 px seamless "
                 "scatter tiled over the bare plot. Made by art/clean/plot-looks/looks.py.",
    }, indent=2) + "\n")
    # review board: the sheet and a mock plot on holding ground, scaled 6x for looking only
    S = 6
    bg = Image.new("RGBA", (SHEET_W + 8 + 96, SHEET_H), T["soil"])
    bg.alpha_composite(sheet, (0, 0))
    plot = Image.new("RGBA", (96, 80), T["soil"])
    peb = sheet.crop((0, 32, 64, 96))
    for ox in (0, 64):
        for oy in (0, 64):
            plot.alpha_composite(peb, (ox, oy))
    plot = plot.crop((0, 0, 96, 80))
    c = sheet.crop((0, 16, 12, 28))
    for x in range(12, 84, 8):
        plot.alpha_composite(sheet.crop((16, 16, 24, 18)), (x, 0))
        plot.alpha_composite(sheet.crop((16, 16, 24, 18)).transpose(Image.Transpose.TRANSPOSE), (0, x - 4) if False else (0, 0)) if False else None
    for x in range(12, 84, 8):
        plot.alpha_composite(sheet.crop((16, 16, 24, 18)), (x, 78))
    for y in range(12, 68, 8):
        d = sheet.crop((16, 16, 24, 18)).transpose(Image.Transpose.TRANSPOSE)
        plot.alpha_composite(d, (0, y))
        plot.alpha_composite(d, (94, y))
    plot.alpha_composite(c, (0, 0))
    plot.alpha_composite(c.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (84, 0))
    plot.alpha_composite(c.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (0, 68))
    plot.alpha_composite(c.transpose(Image.Transpose.ROTATE_180), (84, 68))
    bg.alpha_composite(plot, (SHEET_W + 8, 0))
    REVIEW.parent.mkdir(parents=True, exist_ok=True)
    bg.resize((bg.width * S, bg.height * S), Image.NEAREST).save(REVIEW)


if __name__ == "__main__":
    main()
