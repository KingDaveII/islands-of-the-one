"""ART DIRECTION (issue #489): the amber floats on the pale floor, as the client draws them.

Silkscreen 8 px atlas, one font px = one UI px; `shadowed` draws a dream-night copy at (0, 1) under the ink
(TEXT_SHADOW_OFFSET). Rows compare the built drawing with a diagonal copy (1, 1), a dark ink word and a
double-offset variant. Hand-drawn, pinned in the lock (pnpm art:pin art/clean/amber-floats); no PixelLab. Run: python3 art/clean/amber-floats/render.py
Writes art/review/amber-floats.png (UI px 1x on the left, 3x on the right, for looking only).
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
A = ROOT / "packages/shared/assets/fonts"
TOK = json.loads((ROOT / "packages/shared/data/palette.json").read_text())["tokens"]


def c(n):
    h = TOK[n].lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


d = json.loads((A / "silkscreen-8px.json").read_text())
G = {g["ch"]: g for g in d["chars"]}
IMG = Image.open(A / "silkscreen-8px.png").convert("RGBA")


def draw(im, x, y, s, col):
    for ch in s:
        g = G[ch]
        for py in range(g["h"]):
            for px in range(g["w"]):
                if IMG.getpixel((g["x"] + px, g["y"] + py))[3] > 0:
                    im.putpixel((x + g["xo"] + px, y + g["yo"] + py), col)
        x += g["adv"]


FLOOR, AMBER, NIGHT, DEEP, EMBER = c("hollow-lavender"), c("spark-amber"), c("dream-night"), c("hollow-deep"), c("spark-ember")
WORDS = [("+1 RATION", AMBER), ("PERFECT +5", AMBER), ("-3 SPARKGLASS", EMBER), ("2 STOLEN", EMBER)]
VARIANTS = [
    ("built: shadow (0,1)", [((0, 1), NIGHT)], None),
    ("diagonal: shadow (1,1)", [((1, 1), NIGHT)], None),
    ("two copies (0,1)+(1,0)", [((0, 1), NIGHT), ((1, 0), NIGHT)], None),
    ("dark ink, no shadow", [], DEEP),
]
W, ROW = 130, 14
im = Image.new("RGBA", (len(WORDS) * W, len(VARIANTS) * ROW + 4), FLOOR)
for r, (_, shadows, override) in enumerate(VARIANTS):
    for i, (t, col) in enumerate(WORDS):
        for (dx, dy), sc in shadows:
            draw(im, 4 + i * W + dx, 4 + r * ROW + dy, t, sc)
        draw(im, 4 + i * W, 4 + r * ROW, t, override or col)
out = Image.new("RGBA", (im.width + 4 + im.width * 3, im.height * 3), FLOOR)
out.alpha_composite(im, (0, 0))
out.alpha_composite(im.resize((im.width * 3, im.height * 3), Image.NEAREST), (im.width + 4, 0))
out.save(ROOT / "art/review/amber-floats.png")
im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(ROOT / "art/review/amber-floats-4x.png")
