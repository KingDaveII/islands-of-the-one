"""ART: concept pictures of the four enemies of the Choirs (issue #323), drawn by script (Pillow, no PixelLab).

Same format as art/clean/concepts/unwritten.py (which this reuses: sprite helpers, floor grid, scaling, the pink and
the ring drawing). CONCEPT pictures for understanding the spec and the lore, not shippable sheets. Three panels:
  A) game scale: the player (art/anchors/kindled-ash-s-64.png, 45 px) beside the enemy on a 32 px tile grid, 4x;
  B) the read at a glance: the enemy large (whole-number scale); the Ophan's eye states, the Seraph's three phases and
     the Cherub's four faces are shown side by side, since the spec's read is in them;
  C) the ground shapes the spec gives, to scale (1 world px = 1 device px, 1 sim px = 2 world px), pink only where
     readability 2b makes it pink (wind-ups, beam lines, dive and lion/eagle lines; the sword, the rings' bodies and the
     Malakh's 48 px trigger are not pink).
The heights are David's (#371, 2026-12-14): Malakh 39, Ophan 44, Seraph 51, Cherub 57 px (each 5 px over the first
concept's 34/39/46/52); the wings and the Ophan's rings scale up with them. The sketches were drawn at the old heights
and are redrawn through Sc (below): every shape's coordinates scale about the sprite's centre line and the soles, the
1 px details stay 1 px, nothing is resampled. Width and canvas: the Seraph's spread wings (phase 3) are 72 px wide with their
outline and the Cherub is 57 tall (more than the 54 rows above the soles of a 64 x 64 canvas), so those two (and the
Mahaway, dream_spawn.py) are drawn on an 80 x 72 canvas, soles on row 63, centre line at x 39.5; the Malakh and the Ophan keep the 64 x 64 canvas. Not hitboxes: none is changed. Settled things only:
#220 (where the Cherub guards) is not drawn (no door, no seal), #221 (audio on the 600 ms beat) is not drawn, and no
letters are drawn (the Choir hand waits on DS-01; the Seraph's Greek is too small at this size).

    python3 art/clean/concepts/choirs.py
"""
import math
import sys
import textwrap
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from PIL import Image, ImageDraw  # noqa: E402

import unwritten as U  # noqa: E402
from unwritten import (BELOW, BRASS, BRASSD, CLEAR, DEEP, DUSK, EYE, FONT, FONT_B, GOLD, LAV, LIGHT, PAPER,  # noqa: E402
                       PINK, PINKD, ROOT, SHELL, STONE, BRONZE, OCHRE, AMBER, sprite, scaled, bbox_crop, floor,
                       dashed_circle, FOOT, R, E, P, L)

OUT = U.OUT
KFIX = {"seraph": 1.02}
FLAME, FLAMED = U.H("#f07a3a"), U.H("#b5402e")
CORE = U.H("#fff4c7")


# ---- scaling a sketch drawn for the 64 x 64 canvas (soles row 53, centre line x 31.5) --------------------------

class Sc:
    """Wraps an ImageDraw: every coordinate is scaled by k about the centre line and the soles, then placed on a
    canvas (w, h) with its soles on row h - 11. Shapes grow; points and line widths stay 1 px. Pillow's box
    coordinates are inclusive, so a box maps its edges (x0, x1 + 1) and takes one off the far one."""

    def __init__(self, d, k, w, h):
        self.d, self.k, self.w, self.h = d, k, w, h
        self.cx, self.foot = w / 2 - 0.5, h - 11

    def X(self, x):
        return self.cx + (x - 31.5) * self.k

    def Y(self, y):
        return self.foot + (y - 53) * self.k

    def pt(self, p):
        return (round(self.X(p[0])), round(self.Y(p[1])))

    def box(self, b):
        x0, y0, x1, y1 = b
        a0, a1 = math.floor(self.X(x0 - .5) + .5), math.floor(self.X(x1 + .5) + .5) - 1
        b0, b1 = math.floor(self.Y(y0 - .5) + .5), math.floor(self.Y(y1 + .5) + .5) - 1
        return [a0, b0, max(a0, a1), max(b0, b1)]

    def rectangle(self, b, fill=None, outline=None):
        self.d.rectangle(self.box(b), fill=fill, outline=outline)

    def ellipse(self, b, fill=None, outline=None):
        self.d.ellipse(self.box(b), fill=fill, outline=outline)

    def arc(self, b, a0, a1, fill=None, width=1):
        self.d.arc(self.box(b), a0, a1, fill=fill, width=width)

    def polygon(self, pts, fill=None, outline=None):
        self.d.polygon([self.pt(p) for p in pts], fill=fill, outline=outline)

    def line(self, pts, fill=None, width=1):
        self.d.line([self.pt(p) for p in pts], fill=fill, width=width)

    def point(self, pts, fill=None):
        self.d.point([self.pt(p) for p in pts], fill=fill)


def outline_any(img):
    px = img.load()
    w, h = img.size
    add = []
    for y in range(h):
        for x in range(w):
            if px[x, y][3] == 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] and px[nx, ny] != DEEP:
                        add.append((x, y))
                        break
    for p in add:
        px[p] = DEEP
    return img


def sprite_k(fn, k, size=(64, 64)):
    """The sketch fn drawn at scale k on a (w, h) canvas, soles on row h - 11 (64 x 64: row 53; 80 x 72: row 63)."""
    w, h = size
    img = Image.new("RGBA", (w, h), CLEAR)
    fn(Sc(ImageDraw.Draw(img), k, w, h), img)
    return outline_any(img)


def bbox_any(img, pad=2):
    x0, y0, x1, y1 = img.getbbox()
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)))


def body_height(img):
    """Rows from the top of the art to the soles, outline left out (the concept's way of counting)."""
    y0 = img.getbbox()[1] + 1
    return img.height - 11 - y0 + 1


def mir(pts):
    return [(63 - x, y) for x, y in pts]


# ---- the four sketches (south view, light from the top left) ------------------------------------------

def malakh(d, img):  # 34 px: top row 20. Tall, thin, paper-white, faceless; linen, gold cord, halo disc, staff.
    # Plain pale halo disc, round and wider than the head, standing behind it. (Until 2026-12-14 it was a flat 10x4
    # ellipse on top of a head as wide as the linen, which read as a bottle with its cap at 4x: #383.)
    E(d, 25, 20, 38, 33, SHELL)
    P(d, [(27, 33), (36, 33), (38, 53), (25, 53)], PAPER)                    # long linen
    P(d, [(33, 34), (36, 33), (38, 53), (32, 53)], SHELL)                    # shade
    for x in (28, 30):
        L(d, [(x, 44), (x - 1, 52)], LAV)                                    # folds
    d.arc([25, 20, 38, 33], 20, 160, fill=LAV, width=1)                      # the disc's lower rim, over the shoulders
    E(d, 29, 23, 34, 30, PAPER); R(d, 30, 30, 33, 32, PAPER)                 # head and neck: smooth, no face
    L(d, [(34, 26), (34, 28)], LAV); L(d, [(33, 30), (33, 32)], LAV)         # the shaded side, so head reads off disc
    R(d, 27, 41, 36, 42, GOLD); d.point([(31, 43), (31, 44), (32, 45)], fill=GOLD)  # the gold cord, its only colour
    P(d, [(26, 35), (37, 35), (36, 40), (27, 40)], SHELL)                    # arms folded like closed wings
    L(d, [(27, 38), (36, 37)], LAV)
    R(d, 30, 36, 33, 40, PAPER); d.point([(31, 37), (32, 38), (31, 39)], fill=GOLD)  # the folded warning, pale-gold strokes
    L(d, [(41, 24), (41, 53)], BRASSD, 1); d.point([(40, 24), (42, 24), (41, 23)], fill=GOLD)  # the messenger's staff
    R(d, 38, 39, 40, 41, PAPER)                                              # the hand on the staff


def ophan_fn(eyes):
    """A wheel of two rings, 39 px. eyes: (N, E, S, W) each 'pink' | 'open' | 'closed' | 'shut'."""
    def draw(d, img):
        cx, cy = 32, 34
        E(d, cx - 19, cy - 19, cx + 19, cy + 19, GOLD)                       # outer ring
        E(d, cx - 16, cy - 16, cx + 16, cy + 16, BRASS)
        E(d, cx - 14, cy - 14, cx + 14, cy + 14, BELOW)                      # the gap between the rings
        E(d, cx - 11, cy - 11, cx + 11, cy + 11, GOLD)                       # the wheel within the wheel
        E(d, cx - 9, cy - 9, cx + 9, cy + 9, BRASSD)
        E(d, cx - 6, cy - 6, cx + 6, cy + 6, PAPER)                          # the hub: a halo of light
        E(d, cx - 3, cy - 3, cx + 3, cy + 3, U.LIGHT)
        d.arc([cx - 19, cy - 19, cx + 19, cy + 19], 200, 280, fill=U.LIGHT, width=1)
        for dx, dy in ((-12, -12), (12, -12), (-12, 12), (12, 12), (-17, -6), (17, 6)):   # more eyes on the rims
            d.point([(cx + dx, cy + dy)], fill=EYE)
        for (ex, ey), st in zip(((cx, cy - 17), (cx + 17, cy), (cx, cy + 17), (cx - 17, cy)), eyes):
            horiz = ex == cx
            box = [ex - 3, ey - 1, ex + 3, ey + 1] if horiz else [ex - 1, ey - 3, ex + 1, ey + 3]
            if st == "closed":
                d.rectangle(box, fill=DEEP)
            elif st == "shut":
                d.rectangle(box, fill=BELOW)                                 # a hollow-below scar, 9 s
            else:
                d.ellipse([ex - 3, ey - 2, ex + 3, ey + 2] if horiz else [ex - 2, ey - 3, ex + 2, ey + 3],
                          fill=PINK if st == "pink" else EYE)
                d.point([(ex, ey)], fill=PINKD if st == "pink" else CORE)
    return draw


def seraph_fn(phase):
    """46 px: six wings of flame. 1 two wings over the face; 2 two wings over the feet; 3 spread, hovering."""
    def wing_fan(d, pts, shade):
        P(d, pts, FLAME)
        P(d, shade, FLAMED)

    def draw(d, img):
        dy = -8 if phase == 3 else 0
        # shadow on the floor
        if phase == 3:
            d.ellipse([24, 51, 39, 53], fill=BELOW)
        # back wings: the pair that flies, folded narrow behind in 1 and 2, wide in 3
        if phase == 3:
            left = [(26, 24), (14, 11), (1, 13), (4, 21), (9, 25), (1, 29), (11, 33), (26, 33)]
            shade = [(26, 29), (11, 33), (1, 29), (9, 25), (14, 28)]
        else:
            left = [(26, 24 + dy), (19, 14), (16, 30), (21, 44), (26, 40)]
            shade = [(26, 32), (21, 44), (16, 30), (20, 30)]
        wing_fan(d, left, shade); wing_fan(d, mir(left), mir(shade))
        for x, y in ((2, 14), (5, 18), (3, 24)) if phase == 3 else ():
            d.point([(x, y), (63 - x, y)], fill=GOLD)                        # gold feather tips
        # the body: paper robe and head
        by = dy
        P(d, [(27, 24 + by), (37, 24 + by), (39, 48 + by), (25, 48 + by)], PAPER)
        P(d, [(33, 25 + by), (37, 24 + by), (39, 48 + by), (33, 48 + by)], SHELL)
        R(d, 26, 36 + by, 37, 37 + by, GOLD)
        E(d, 27, 12 + by, 36, 25 + by, PAPER); R(d, 33, 15 + by, 35, 23 + by, SHELL)
        if phase != 1:                                                        # the face plating: a paper mask, two slits
            d.line([(29, 19 + by), (31, 19 + by)], fill=DEEP); d.line([(33, 19 + by), (35, 19 + by)], fill=DEEP)
        if phase == 3:
            for x in (28, 31, 34):
                L(d, [(x, 49 + by), (x, 51 + by)], FLAME)                    # trailing flame under the hem
        else:
            R(d, 27, 49, 36, 53, PAPER); R(d, 33, 49, 36, 53, SHELL)        # feet
        if phase == 1:                                                        # two wings cover the face
            w = [(24, 27), (23, 14), (31, 9), (31, 25)]
            s = [(28, 26), (28, 12), (31, 9), (31, 25)]
            wing_fan(d, w, s); wing_fan(d, mir(w), mir(s))
        if phase == 2:                                                        # two wings cover the feet
            w = [(26, 34), (32, 42), (32, 53), (21, 53), (20, 44)]
            s = [(26, 44), (32, 44), (32, 53), (21, 53)]
            wing_fan(d, w, s); wing_fan(d, mir(w), mir(s))
            R(d, 31, 42, 32, 53, GOLD)
    return draw


def cherub_fn(face):
    """52 px: four faces (one toward you at a time), four wings, the orbiting sword is NOT in the sprite."""
    def draw(d, img):
        wl = [(27, 30), (17, 20), (7, 22), (9, 36), (16, 44), (27, 42)]       # the upper pair, raised
        wl2 = [(27, 42), (17, 46), (13, 53), (25, 53)]                       # the lower pair, drooped
        for w in (wl, wl2):
            P(d, w, PAPER); P(d, mir(w), PAPER)
        for x, y in ((10, 24), (9, 30), (12, 38)):
            d.point([(x, y), (63 - x, y)], fill=GOLD)
        L(d, [(10, 26), (22, 40)], SHELL); L(d, [(53, 26), (41, 40)], SHELL)
        P(d, [(24, 27), (39, 27), (43, 53), (20, 53)], PAPER)                 # robe
        P(d, [(33, 28), (39, 27), (43, 53), (33, 53)], SHELL)
        R(d, 24, 40, 39, 41, GOLD)
        E(d, 23, 3, 40, 28, PAPER); R(d, 35, 8, 39, 24, SHELL)                 # the face plate, big
        # mandorla-like rim of the plate: gold
        d.arc([22, 2, 41, 29], 200, 340, fill=GOLD, width=1)
        if face == "human":
            d.point([(28, 14), (35, 14)], fill=DEEP); L(d, [(31, 15), (32, 19)], SHELL); L(d, [(30, 22), (33, 22)], OCHRE)
        elif face == "lion":
            E(d, 22, 5, 41, 27, BRASS); E(d, 26, 9, 37, 25, PAPER)             # the mane round a pale plate
            d.point([(29, 15), (34, 15)], fill=DEEP); R(d, 30, 19, 33, 21, SHELL); L(d, [(29, 23), (34, 23)], DEEP)
        elif face == "ox":
            L(d, [(24, 8), (20, 4), (21, 2)], LIGHT, 2); L(d, [(39, 8), (43, 4), (42, 2)], LIGHT, 2)   # horns
            d.point([(28, 14), (35, 14)], fill=DEEP); E(d, 28, 19, 35, 25, SHELL); d.point([(30, 22), (33, 22)], fill=DEEP)
        else:  # eagle
            d.point([(28, 13), (35, 13)], fill=DEEP); L(d, [(27, 11), (31, 12)], BRASSD); L(d, [(36, 11), (32, 12)], BRASSD)
            P(d, [(30, 16), (34, 16), (33, 24), (31, 22)], GOLD)               # the hooked beak
            d.point([(31, 23)], fill=BRASSD)
    return draw


# name: (title, blurb, [(label, fn)] for B, A's fn index, fray, panel-C kind)
ENEMIES = {
    "malakh": ("Malakh", "light, 39 px (David, #371): herald, warns or fights if struck",
               [("", malakh)], 0, "trigger", 39, (64, 64)),
    "ophan": ("Ophan", "heavy, 44 px (David, #371): a wheel of two rings, four to a formation",
              [("eye opening (pink), eye open, eye closed, eye shut", ophan_fn(("pink", "closed", "shut", "open")))],
              0, "grid", 44, (64, 64)),
    "seraph": ("Seraph", "heavy, 51 px (David, #371): three phases, announced by the chant",
               [("1 face veiled", seraph_fn(1)), ("2 grounded", seraph_fn(2)), ("3 winged, hovering", seraph_fn(3))],
               1, "seraph", 51, (80, 72)),
    "cherub": ("Cherub", "heavy, boss-tier, 57 px (David, #371): four faces, the turning sword",
               [("human", cherub_fn("human")), ("lion", cherub_fn("lion")), ("ox", cherub_fn("ox")),
                ("eagle", cherub_fn("eagle"))], 0, "cherub", 57, (80, 72)),
}

# ---- panel C: the ground shapes -----------------------------------------------------------------------


def dither_mask(img, mask, col, step=2, cell=2):
    """A checker of `cell` x `cell` image px (cell 2 = one world px at the boards' 2x), so it reads as a dither at 2x
    zoom instead of as a near-solid fill (#429)."""
    px, mp = img.load(), mask.load()
    for y in range(img.height):
        for x in range(img.width):
            if mp[x, y] and (x // cell + y // cell) % step == 0:
                px[x, y] = col


def dither_shape(img, draw_fn, col=PINK, edge=PINKD, step=2):
    m = Image.new("L", img.size, 0)
    draw_fn(ImageDraw.Draw(m))
    dither_mask(img, m, col, step)


def dashed(d, cx, cy, r, col, on=4, off=4):
    n = int(2 * math.pi * r / (on + off))
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + on / (on + off)) / n
        d.line([(cx + r * math.cos(a0), cy + r * math.sin(a0)), (cx + r * math.cos(a1), cy + r * math.sin(a1))],
               fill=col, width=1)


def beam(img, d, x0, y0, x1, y1, w):
    """A beam / line on the ground: dithered pink inside, dashed dark-pink 1 px edges (6 on, 2 off)."""
    xa, xb = sorted((x0, x1)); ya, yb = sorted((y0, y1))
    horiz = ya == yb
    rect = [xa, ya - w // 2, xb, ya + w // 2] if horiz else [xa - w // 2, ya, xa + w // 2, yb]
    dither_shape(img, lambda m: m.rectangle(rect, fill=255))
    n = (rect[2] - rect[0]) if horiz else (rect[3] - rect[1])
    for t in range(0, n, 8):
        for off in range(6):
            if t + off > n:
                break
            if horiz:
                d.point([(rect[0] + t + off, rect[1]), (rect[0] + t + off, rect[3])], fill=PINKD)
            else:
                d.point([(rect[0], rect[1] + t + off), (rect[2], rect[1] + t + off)], fill=PINKD)


def panel_c(kind, spr, player, sfoot=FOOT):
    S = 560
    d_note = ""
    if kind == "trigger":
        W = Hh = 400
        s = 2
        img = floor(W, Hh, s, W // 2, Hh // 2)
        d = ImageDraw.Draw(img)
        cx, cy = W // 2, Hh // 2 + 20
        es, ps = scaled(spr, s), scaled(player, s)
        dashed_circle(d, cx, cy - 10 * s, 96 * s, BELOW)                         # 48 sim px = 96 world px; not pink
        img.alpha_composite(es, (cx - es.width // 2, cy - sfoot * s))
        img.alpha_composite(ps, (cx + 70 * s - ps.width // 2, cy - FOOT * s + 40 * s))
        d_note = ("Wakes within 48 px (96 world px), or when struck: the dashed hollow-below ring, NOT pink (it does "
                  "nothing, a delivering Malakh is not hostile). Strike has no ground shape in the spec (a 600 ms "
                  "raised staff, pink, warning glyphs flare); none is drawn.")
        return img, s, d_note
    W = Hh = S
    s = 1
    img = floor(W, Hh, s, W // 2, Hh // 2)
    d = ImageDraw.Draw(img)
    cx = cy = W // 2

    def put(sp, x, y, foot=FOOT):
        img.alpha_composite(sp, (int(x - sp.width // 2), int(y - foot)))

    if kind == "grid":
        # four wheels in a 2 x 2 square 80 sim px (160 world) apart; each shows a different open eye (one opens per beat).
        pos = {"nw": (cx - 80, cy - 80), "ne": (cx + 80, cy - 80), "se": (cx + 80, cy + 80), "sw": (cx - 80, cy + 80)}
        L_ = 320                                                              # 160 sim px of beam
        beam(img, d, pos["nw"][0], pos["nw"][1], pos["nw"][0] + L_, pos["nw"][1], 20)   # east
        beam(img, d, pos["ne"][0], pos["ne"][1], pos["ne"][0], pos["ne"][1] + L_, 20)   # south
        beam(img, d, pos["se"][0] - L_, pos["se"][1], pos["se"][0], pos["se"][1], 20)   # west
        beam(img, d, pos["sw"][0], pos["sw"][1] - L_, pos["sw"][0], pos["sw"][1], 20)   # north
        for p in pos.values():
            put(spr, p[0], p[1] + 19)                                          # wheel centre at row 34 -> foot row 53
        put(player, cx, cy + 22)
        d_note = ("A formation: 4 wheels in a 2 x 2 square 80 px apart; one snapshot, each wheel with a different eye "
                  "opening (the spec staggers them so one eye opens each beat). Beams 10 x 160 px, the line drawn at "
                  "once, dithered pink; the undithered square between them is the safe cell, the Kindled stands in it.")
    elif kind == "seraph":
        es = scaled(spr, 1)
        dither_shape(img, lambda m: m.ellipse([cx - 144, cy - 144, cx + 144, cy + 144], fill=255), step=4)   # the chant pulse, 72 px
        dashed(d, cx, cy, 144, PINKD)
        dashed(d, cx, cy, 240, PINKD)                                           # Ring of fire, final radius 120 px
        beam(img, d, cx, cy, cx + 280, cy, 24)                                   # Dive, 140 px
        put(es, cx, cy + sfoot - 45, sfoot)
        put(player, cx - 190, cy + 120)
        d_note = ("Three telegraphs overlaid (they never run at once): the chant pulse ring (72 px, pink from 1,200 ms), "
                  "Ring of fire (dashed, to its final 120 px) and the Dive line (140 px, pink). The flame ring body "
                  "itself is choir-flame, not drawn here.")
    else:  # cherub
        es = scaled(spr, 1)
        # the sword's sweep: a band 40..76 px of reach (80..152 world), the blade at one place, 8 px (16 world) wide
        dither_shape(img, lambda m: (m.ellipse([cx - 152, cy - 152, cx + 152, cy + 152], fill=255),
                                     m.ellipse([cx - 80, cy - 80, cx + 80, cy + 80], fill=0)), col=DUSK, step=3)
        dashed(d, cx, cy, 260, PINKD)                                           # the Ox ring, to 130 px
        beam(img, d, cx, cy, cx + 280, cy, 20)                                   # the Lion's line, 140 px
        beam(img, d, cx, cy - 224, cx, cy, 20)                                   # the Eagle's thrown sword, out 112 px
        ang = math.radians(-40)
        pts = []
        for r, w in ((80, 8), (152, 8)):
            pass
        ca, sa = math.cos(ang), math.sin(ang)
        blade = [(cx + 80 * ca - 8 * sa, cy + 80 * sa + 8 * ca), (cx + 152 * ca - 8 * sa, cy + 152 * sa + 8 * ca),
                 (cx + 152 * ca + 8 * sa, cy + 152 * sa - 8 * ca), (cx + 80 * ca + 8 * sa, cy + 80 * sa - 8 * ca)]
        d.polygon(blade, fill=FLAME, outline=GOLD)
        for k in (1, 2, 3):                                                      # afterimage dashes behind the blade
            a2 = ang - math.radians(10 * k)
            d.line([(cx + 100 * math.cos(a2), cy + 100 * math.sin(a2)), (cx + 140 * math.cos(a2), cy + 140 * math.sin(a2))],
                   fill=FLAMED, width=1)
        put(es, cx, cy + sfoot - 26, sfoot)
        put(player, cx - 200, cy + 200)
        d_note = ("Overlaid, never at once: the sword's sweep (40-76 px of reach, 8 px wide; flame and gold, never pink), "
                  "the Lion's line (140 px), the Eagle's thrown sword (112 px out) and the Ox ring (to 130 px). The "
                  "face showing decides which one is live. No door or seal is drawn (#220 is open).")
    return img, s, d_note


# ---- composition ----------------------------------------------------------------------------------------


def make(key):
    name, blurb, variants, a_index, kind, height, n = ENEMIES[key]
    k0 = {"malakh": 34, "ophan": 39, "seraph": 46, "cherub": 52}[key]     # the height each sketch was drawn at
    k = height / k0 * KFIX.get(key, 1.0)
    sprs = [(lab, sprite_k(fn, k, n)) for lab, fn in variants]
    foot = n[1] - 11
    player = Image.open(ROOT / "art/anchors/kindled-ash-s-64.png").convert("RGBA")
    spr = sprs[a_index][1]
    a_w, a_h, s = 32 + n[0], n[1], 4
    A = floor(a_w * s, a_h * s, s)
    strip = Image.new("RGBA", (a_w, a_h), CLEAR)
    strip.alpha_composite(player, (-8, foot - 53)); strip.alpha_composite(spr, (32, 0))
    A.alpha_composite(scaled(strip, s))
    # B: crops side by side at one whole-number scale
    crops = [bbox_any(sp, 1) for _, sp in sprs]
    BW = 340 if len(crops) == 1 else 640
    BH = 360
    tot = sum(c.width for c in crops) + 3 * (len(crops) - 1)
    sb = max(2, min(8, (BW - 20) // tot, (BH - 50) // max(c.height for c in crops)))
    pb = Image.new("RGBA", (BW, BH), LAV)
    pbd = ImageDraw.Draw(pb)
    x = (BW - (tot * sb)) // 2
    for (lab, _), c in zip(sprs, crops):
        pb.alpha_composite(scaled(c, sb), (x, (BH - 30 - c.height * sb) // 2 + 6))
        if lab and len(crops) > 1:
            pbd.text((x, BH - 22), lab, font=FONT, fill=DEEP)
        x += (c.width + 3) * sb
    if len(crops) == 1 and sprs[0][0]:
        pbd.text((10, BH - 22), sprs[0][0], font=FONT, fill=DEEP)
    C, cs, note = panel_c(kind, spr, player, foot)
    Cw, Ch = C.size
    top = 66
    W = 24 + A.width + 16 + BW + 16 + Cw + 24
    Hh = top + max(A.height + 40, BH + 20, Ch + 24 + 14 * 5) + 40
    page = Image.new("RGBA", (W, Hh), U.BG)
    d = ImageDraw.Draw(page)
    d.text((24, 12), f"{name}   (the Choirs): {blurb}", font=FONT_B, fill=LIGHT)
    d.text((24, 36), "CONCEPT PICTURE, drawn by script to understand the spec and the lore. Not a shippable sheet; "
           "it is not the final sprite. The heights are David's (#371); the sketch is a concept.", font=FONT, fill=DUSK)
    page.alpha_composite(A, (24, top))
    d.text((24, top + A.height + 4), "A  game scale, 4x: the Kindled (45 px) beside it; grid = one 32 px tile", font=FONT, fill=LIGHT)
    bx = 24 + A.width + 16
    page.alpha_composite(pb, (bx, top))
    d.text((bx, top + BH + 4), f"B  the read at a glance, {sb}x", font=FONT, fill=LIGHT)
    cx0 = bx + BW + 16
    page.alpha_composite(C, (cx0, top))
    d.text((cx0, top + Ch + 4), f"C  on the ground, {cs}x (1 px of spec = 2 world px)", font=FONT, fill=LIGHT)
    for i, line in enumerate(textwrap.wrap(note, 72)):
        d.text((cx0, top + Ch + 20 + 14 * i), line, font=FONT, fill=DUSK)
    page.convert("RGB").save(OUT / f"choirs-{key}.png")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for k in ENEMIES:
        make(k)
        print("wrote", OUT / f"choirs-{k}.png")
