"""ART DIRECTION (issue #478): mock pictures of the Name screen's letter picker for a pad, on the UI grid
(480x270, 1x, no alpha, palette tokens only, the game's own bitmap fonts and glyph sheet). The rules are in
docs/design-system/m2-ui-kit.md "Name screen letter picker". The WORDS here (the counter, the hints, the
tab labels, NAME) are final as built: LORE ruled them on 2026-12-18 (#481, Lore section 16).

    python3 art/clean/name-picker/mock.py

Writes docs/design-system/assets/name-picker-{page1,page3,parts}.png (1x) and -3x copies (review only).
"""
import json
import unicodedata
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
A = ROOT / "packages/shared/assets"
OUT = ROOT / "docs/design-system/assets"
TOK = json.loads((A / "../data/palette.json").read_text())["tokens"]


def c(name):
    h = TOK[name].lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


DEEP, BELOW, DUSK, LAV, LIGHT = (c(n) for n in ("hollow-deep", "hollow-below", "hollow-dusk", "hollow-lavender", "hollow-light"))
NIGHT, AMBER, EMBER = c("dream-night"), c("spark-amber"), c("spark-ember")
# Role tokens used below: ui-ink = hollow-light (LIGHT: letters, glyphs, page glyph tint), ui-rim = spark-amber (AMBER: the panel corner marks).


class Font:
    def __init__(self, stem):
        d = json.loads((A / f"fonts/{stem}-8px.json").read_text())
        self.g = {g["ch"]: g for g in d["chars"]}
        self.img = Image.open(A / f"fonts/{stem}-8px.png").convert("RGBA")

    def width(self, s):
        return sum(self.g[ch]["adv"] for ch in s)

    def draw(self, im, x, y, s, col):
        for ch in s:
            g = self.g[ch]
            if g["w"]:
                cut = self.img.crop((g["x"], g["y"], g["x"] + g["w"], g["y"] + g["h"]))
                for py in range(g["h"]):
                    for px in range(g["w"]):
                        if cut.getpixel((px, py))[3] > 0:
                            im.putpixel((x + g["xo"] + px, y + g["yo"] + py), col)
            x += g["adv"]


SIL, TINY = Font("silkscreen"), Font("tiny5")
GL = json.loads((A / "controller-glyphs.json").read_text())
GIMG = Image.open(A / "controller-glyphs-12px.png").convert("RGBA")


def glyph(im, x, y, name, col=LIGHT):
    cell = next(k for k in GL["cells"] if k["name"] == name)
    for py in range(cell["h"]):
        for px in range(cell["w"]):
            if GIMG.getpixel((cell["x"] + px, cell["y"] + py))[3] > 0:
                im.putpixel((x + px, y + py), col)


def rect(im, x, y, w, h, col):
    ImageDraw.Draw(im).rectangle((x, y, x + w - 1, y + h - 1), fill=col)


def chamfer(im, x, y, w, h, outline, face):
    """The kit's frame: 1 px outline, chamfered corners (the corner pixel stays empty)."""
    corners = ((x, y), (x + w - 1, y), (x, y + h - 1), (x + w - 1, y + h - 1))
    under = [im.getpixel(p) for p in corners]
    rect(im, x, y, w, h, outline)
    rect(im, x + 1, y + 1, w - 2, h - 2, face)
    for p, col in zip(corners, under):  # the corner pixel shows what is behind the frame
        im.putpixel(p, col)


def key(im, x, y, w, label, state="rest", ctl=False, small=False):
    """A grid cell, w x 13. rest / cursor / picked. ctl = DEL, OK, SPACE (a lighter face)."""
    face = BELOW if ctl else DEEP
    ink, edge, dy = LIGHT, NIGHT, 0
    if state == "cursor":
        face, ink, edge = DUSK, DEEP, AMBER
    elif state == "picked":
        face, ink, edge, dy = LIGHT, DEEP, AMBER, 1
    chamfer(im, x, y, w, 13, edge, face)
    if state == "rest":
        rect(im, x + 1, y + 1, w - 2, 1, BELOW if not ctl else DUSK)  # the bevel's lit top edge
    f = SIL if ctl and len(label) > 1 else TINY
    lw = f.width(label) - 1 if f.g[label[-1]]["adv"] > f.g[label[-1]]["w"] else f.width(label)
    f.draw(im, x + (w - lw) // 2, y + 2 + dy, label, ink)


def letters_of(page):
    if page == 0:
        return [chr(i) for i in range(65, 91)]
    if page == 1:
        return [chr(i) for i in range(97, 123)]
    s = {g["ch"] for g in SIL.g.values()} & set(TINY.g)
    return [ch for ch in sorted(s) if ord(ch) >= 128 and unicodedata.category(ch).startswith("L")]


PX, PY = 190, 74  # grid origin, the picker column is 208 wide
TABS = ["ABC", "abc", "\u00c0\u00c9\u00d1"]


def grid(im, page, cursor, picked=None):
    """cursor: (col,row) on the grid, or None. Returns the row count."""
    ls = letters_of(page)
    rows = (len(ls) + 12) // 13
    for i, ch in enumerate(ls):
        col, row = i % 13, i // 13
        st = "rest"
        if cursor == (col, row):
            st = "picked" if picked else "cursor"
        key(im, PX + col * 16, PY + row * 14, 15, ch, st)
    r = rows
    spec = [("SPACE", 0, 5), ("-", 5, 1), ("'", 6, 1), ("DEL", 7, 3), ("OK", 10, 3)]
    for label, c0, n in spec:
        st = "cursor" if cursor == (c0, r) else "rest"
        key(im, PX + c0 * 16, PY + r * 14, n * 16 - 1, label, st, ctl=True)
    return rows + 1


def tabs(im, page):
    glyph(im, PX, 56, "ps_l1")
    glyph(im, PX + 196, 56, "ps_r1")
    for i, t in enumerate(TABS):
        x = PX + 15 + i * 60
        on = i == page
        chamfer(im, x, 56, 58, 12, NIGHT, BELOW if on else DEEP)
        if on:
            rect(im, x + 2, 66, 54, 2, AMBER)
        w = TINY.width(t) - 1
        TINY.draw(im, x + (58 - w) // 2, 56 + 2, t, LIGHT if on else DUSK)


def field(im, text, blink=True):
    chamfer(im, PX, 32, 208, 18, NIGHT, DEEP)
    rect(im, PX + 1, 33, 206, 1, BELOW)
    TINY.draw(im, PX + 5, 36, text, LIGHT)
    if blink:
        rect(im, PX + 5 + TINY.width(text), 36, 5, 9, LIGHT)  # the block cursor, drawn solid, blinks on/off
    n = f"{len(text)}/24"
    SIL.draw(im, PX + 203 - SIL.width(n) + 1, 37, n, EMBER if len(text) >= 24 else DUSK)


def confirm(im, on):
    chamfer(im, PX, 164, 208, 16, AMBER if on else NIGHT, DUSK if on else BELOW)
    if not on:
        rect(im, PX + 1, 165, 206, 1, DUSK)
    w = SIL.width("CONFIRM") - 1
    SIL.draw(im, PX + (208 - w) // 2, 168, "CONFIRM", DEEP if on else LIGHT)


def hints(im, on_button):
    rect(im, 82, 212, 316, 1, BELOW)
    x = 82
    items = [("ps_cross", "CONFIRM" if on_button else "PICK"), ("ps_dpad_up", "BACK")] if on_button else \
            [("ps_cross", "PICK"), ("ps_square", "DELETE"), ("ps_l1", ""), ("ps_r1", "PAGE")]
    for g, t in items:
        glyph(im, x, 218, g)
        x += 14
        if t:
            TINY.draw(im, x, 220, t.capitalize() if t != "CONFIRM" else "Confirm", LIGHT)
            x += TINY.width(t) + 8
    x = 82
    for g, t in (("ps_triangle", "Sleep"), ("ps_circle", "Close")):
        glyph(im, x, 232, g, DUSK)
        TINY.draw(im, x + 14, 234, t, DUSK)
        x += 14 + TINY.width(t) + 10


def screen(page, cursor, text, on_button=False, picked=False):
    im = Image.new("RGBA", (480, 270), NIGHT)
    chamfer(im, 70, 12, 340, 246, NIGHT, DEEP)
    rect(im, 71, 13, 338, 244, DEEP)
    for cx, cy in ((71, 13), (407, 13), (71, 254), (407, 254)):  # ui-rim (= spark-amber) at the corners
        rect(im, cx, cy, 2, 2, AMBER)
    SIL.draw(im, PX, 22, "NAME", DUSK)
    field(im, text)
    tabs(im, page)
    grid(im, page, None if on_button else cursor, picked)
    confirm(im, on_button)
    fig = Image.open(ROOT / "art/anchors/kindled-ash-s-64.png").convert("RGBA")
    ImageDraw.Draw(im).ellipse((106, 138, 154, 150), fill=NIGHT)
    im.alpha_composite(fig, (98, 84))
    hints(im, on_button)
    return im


def parts():
    im = Image.new("RGBA", (480, 270), DEEP)
    TINY.draw(im, 8, 6, "NAME PICKER PARTS (UI px, 1x; words final, #481)", LIGHT)
    lab = lambda x, y, t: TINY.draw(im, x, y, t, DUSK)
    lab(8, 22, "Cell 15x13: rest")
    key(im, 8, 34, 15, "A")
    lab(8, 52, "rest")
    key(im, 40, 34, 15, "A", "cursor")
    lab(40, 52, "cursor")
    key(im, 72, 34, 15, "A", "picked")
    lab(72, 52, "picked")
    lab(104, 22, "Control keys")
    key(im, 104, 34, 47, "DEL", "rest", ctl=True)
    key(im, 156, 34, 47, "DEL", "cursor", ctl=True)
    key(im, 208, 34, 31, "OK", "rest", ctl=True)
    key(im, 244, 34, 31, "OK", "cursor", ctl=True)
    key(im, 280, 34, 79, "SPACE", "rest", ctl=True)
    lab(280, 52, "rest / cursor, same frame")
    lab(8, 64, "Page tabs with L1 and R1: first active, second, third")
    for p in range(3):
        sub = Image.new("RGBA", (480, 80), (0, 0, 0, 0))
        t2 = Image.new("RGBA", (480, 270), DEEP)
        tabs(t2, p)
        im.alpha_composite(t2.crop((PX, 56, PX + 208, 68)), (8, 76 + p * 16))
    lab(8, 126, "Confirm button: rest, cursor on it")
    for i, on in enumerate((False, True)):
        t2 = Image.new("RGBA", (480, 270), DEEP)
        confirm(t2, on)
        im.alpha_composite(t2.crop((PX, 164, PX + 208, 180)), (8 + i * 216, 138))
    lab(8, 160, "Field: text, block cursor, counter; at 24 the counter rests in ember")
    for i, txt in enumerate(("Kesh-Ael", "Abcdefghijklmnopqrstuvwx")):
        t2 = Image.new("RGBA", (480, 270), DEEP)
        field(t2, txt, blink=(i == 0))
        im.alpha_composite(t2.crop((PX, 32, PX + 208, 50)), (8 + i * 216, 172))
    lab(8, 194, "Blink: cursor 500 ms on, 500 off, solid while a key is held. Past 24 a refused Cross hides the counter 100 ms.")
    lab(8, 208, "Picked: face light, letter 1 px lower, held 120 ms, then the cursor look. No fade, no signal colour.")
    glyph(im, 8, 224, "ps_l1")
    glyph(im, 24, 224, "ps_r1")
    lab(40, 226, "page glyphs (controller-glyphs sheet, 12 px, tinted ink)")
    return im


def save(im, name):
    im.save(OUT / f"{name}.png")
    im.resize((im.width * 3, im.height * 3), Image.NEAREST).save(OUT / f"{name}-3x.png")


if __name__ == "__main__":
    save(screen(0, (6, 0), "Kesh-Ael"), "name-picker-page1")
    save(screen(2, (3, 1), "Kesh-A\u00e9l", on_button=True), "name-picker-page3")
    save(parts(), "name-picker-parts")
