"""ART: concept pictures of the five enemies of the Dream-Spawn (issue #324), drawn by script (Pillow, no PixelLab).

Same format as art/clean/concepts/unwritten.py and choirs.py (which this reuses: the palette, the drawing helpers, the
floor grid, the pink dither and the beam). CONCEPT pictures for understanding the spec and the lore, not shippable
sheets. Three panels:
  A) game scale: the player (art/anchors/kindled-ash-s-64.png, 45 px) beside the enemy on a 32 px tile grid;
  B) the read at a glance: the enemy large (whole-number scale); where the spec's read is in a second state it is
     shown beside it (the Hungerling's bite, the Wraith's five steps of washing away, the Mahaway without his tablet,
     the Dream-lord's Yawn);
  C) the ground shapes the spec gives, to scale (1 sim px = 2 world px), pink only where readability 2b makes it pink.
The family's palette: the Sleeper flesh ramp (sleeper-soil, sleeper-flesh, sleeper-ochre) and night blue; every figure
casts TWO shadows that fall different ways, in dream-night (tokens.json: "Dream-Spawn doubled shadows"). The shadows
are the engine's to draw (the style sheet bakes none into a sheet); they are drawn here because they are the family's
mark. Outlines are hollow-deep, never dream-night.

Sizes. Settled: the Hungerling's 26 x 24 (Job 1's target) and the Gardener's 44 px (EN-04b). The spec gives the
Tablet-Wraith, the Mahaway and the Dream-lord a weight and a collider radius only. David's answers (#423,
2026-12-14): the Mahaway is bigger, 50-55 px (drawn at 52, ART's pick: it clears the Seraph's 51 and the Dream-lord's
87 stays far above, and 52 keeps the wings' 71 px span on an 80 x 72 canvas, soles row 63, as the Cherub and the Seraph
in choirs.py); the Dream-lord's 87 px stands; the Tablet-Wraith should be "slightly bigger" than 30 px with NO number,
so it was drawn at the concept's 30 px, and David then decided 30 (#423, 2026-12-14). Hitboxes and radii grow a bit
with the bigger sprites (David, #423); the amounts are GAME DESIGN's (#434), none is changed here. The Mahaway's wings stay night blue and feathered; his Dive line stays as wide as his
body (radius 11) and his three stacks stay spread through the room; the Reach circles stay in a row (all approved).
Not drawn, because the text does not settle it: any letters (the tablets carry streaks and scratches, not letters);
the re-dream mutations (engine tints and a scale, EN-04b); the Hungerling's fed sizes (1.25 x cannot be shown without
resampling); the Last Gardener and the Washed Scribe (the template's fight is the Unnamed Child's, Lore 6.6.4; the
other two get their own attacks at the Pillar dungeon pass).

    python3 art/clean/concepts/dream_spawn.py
"""
import math
import random
import sys
import textwrap
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from PIL import Image, ImageDraw  # noqa: E402

import unwritten as U  # noqa: E402
from unwritten import (AMBER, BELOW, BRONZE, BRASSD, CLEAR, DEEP, DUSK, EMBER, FLESH, FONT, FONT_B, IRON,  # noqa: E402
                       LAV, LIGHT, NIGHT, OCHRE, PATINA, PINK, PINKD, ROOT, SOIL, SHELL, STONE, TAR, scaled, floor,
                       R, E, P, L)
from choirs import beam, dashed, dither_shape, Sc  # noqa: E402

OUT = U.OUT
MK = 52 / 44      # the Mahaway: David's 50-55 px, ART's pick 52, drawn from the 44 px sketch
SNIGHT = U.H("#24305a")      # sleeper-night: the mouths, a hole of night
RAIN = U.H("#3e5c7a")        # watcher-rain: the drowned side's drips
FLAME = U.H("#f07a3a")


# ---- sprite helpers for any canvas size -----------------------------------------------------------------

def outline(img):
    """1 px hollow-deep round every opaque pixel."""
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


def shadows(n, foot, half, lift=0, h=None):
    """The family's mark: two flat dream-night shadows from under the figure, one falling left, one right."""
    img = Image.new("RGBA", (n, h or n), CLEAR)
    d = ImageDraw.Draw(img)
    cx = n // 2
    y = foot + lift
    hh = max(2, half // 4)
    d.ellipse([cx - half * 2, y - hh + 1, cx + half // 3, y + hh + 1], fill=NIGHT)           # falls left
    d.ellipse([cx - half // 3, y - hh + 3, cx + half * 2, y + hh + 2], fill=NIGHT)           # falls right, lower
    return img


def sprite(fn, n=64, foot=53, half=7, lift=0, post=None, k=None, h=None):
    """k: draw the sketch (made for 64 x 64, soles row 53) at scale k through choirs.Sc on an n x h canvas."""
    fig = Image.new("RGBA", (n, h or n), CLEAR)
    fn(Sc(ImageDraw.Draw(fig), k, n, h or n) if k else ImageDraw.Draw(fig), fig)
    outline(fig)
    if post:
        post(fig)
    img = shadows(n, foot, half, lift, h)
    img.alpha_composite(fig)
    return img


def crop(img, pad=2):
    x0, y0, x1, y1 = img.getbbox()
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)))


def mir(pts, n=64):
    return [(n - 1 - x, y) for x, y in pts]


# ---- the sketches (south view, light from the top left) ----------------------------------------------

def hungerling_fn(bite):
    """26 x 24: rows 30-53. A tiny giant: all head, mouth and belly on two stub legs. 'The appetite given legs.'"""
    def draw(d, img):
        R(d, 25, 50, 29, 53, OCHRE); R(d, 34, 50, 38, 53, OCHRE)                # stub legs
        R(d, 25, 52, 29, 53, FLESH); R(d, 34, 52, 38, 53, FLESH)
        E(d, 19, 38, 44, 52, OCHRE); E(d, 19, 38, 42, 50, FLESH)                # the belly, shade to the lower right
        E(d, 23, 41, 28, 45, SOIL)                                              # its shine
        d.point([(31, 49)], fill=OCHRE)                                         # navel
        E(d, 21, 30, 42, 43, OCHRE); E(d, 21, 30, 40, 42, FLESH)                # the head, no neck
        L(d, [(25, 31), (30, 30)], SOIL)
        R(d, 19, 42, 20, 46, FLESH); R(d, 43, 42, 44, 46, OCHRE)                # tiny arms
        d.point([(26, 33), (37, 33)], fill=DEEP)                                # two small eyes, set wide
        L(d, [(24, 32), (28, 31)], OCHRE); L(d, [(35, 31), (39, 32)], OCHRE)    # a giant's heavy brow
        if bite:                                                                # the wind-up: the jaw drawn, pink
            E(d, 21, 33, 42, 50, PINK)
            E(d, 23, 35, 40, 48, SNIGHT)
            for x in (25, 28, 31, 34, 37):
                R(d, x, 35, x + 1, 37, PINKD)
            for x in (26, 29, 32, 35):
                R(d, x, 46, x + 1, 47, PINKD)
        else:
            E(d, 24, 35, 39, 46, OCHRE)                                         # the lips
            E(d, 25, 36, 38, 45, SNIGHT)                                        # the mouth: oversized, a hole of night
            for x in (27, 30, 33, 36):
                R(d, x, 36, x + 1, 37, SOIL)                                    # milk teeth
            for x in (28, 31, 34):
                R(d, x, 44, x + 1, 44, SOIL)
    return draw


def gardener(d, img):
    """44 px: top row 10. Tall, gaunt, wrong-scaled (small head, long arms, one great hand); drowned down the
    viewer's left, burnt down the right; the pruning hook raised."""
    L(d, [(44, 8), (44, 51)], BRONZE, 2)                                        # the hook's pole
    P(d, [(45, 9), (45, 5), (41, 2), (36, 2), (32, 6), (32, 11), (35, 7), (38, 5), (41, 6), (43, 9)], STONE)   # the hooked blade
    L(d, [(32, 10), (35, 6), (38, 4), (41, 5)], LIGHT)                         # its edge, on the inside of the curve
    R(d, 27, 46, 29, 53, FLESH); R(d, 34, 46, 36, 53, TAR)                      # long thin legs: one wet, one charred
    R(d, 26, 52, 29, 53, OCHRE); R(d, 34, 52, 37, 53, DEEP)
    P(d, [(27, 20), (36, 20), (39, 47), (24, 47)], SOIL)                        # the long smock
    P(d, [(32, 20), (36, 20), (39, 47), (32, 47)], TAR)                         # the burnt half
    P(d, [(27, 20), (29, 20), (27, 47), (24, 47)], PATINA)                      # the drowned half: weed
    for x, y0, y1 in ((30, 21, 33), (28, 24, 40), (25, 38, 49), (31, 36, 44)):
        L(d, [(x, y0), (x, y1)], PATINA)                                        # kelp strands
    for p in ((33, 25), (36, 31), (34, 38), (38, 43), (35, 46), (37, 22)):
        d.point([p], fill=EMBER)                                                # the charred edges still glow
    d.point([(38, 36), (33, 31)], fill=FLAME)
    R(d, 30, 18, 33, 20, FLESH)                                                 # neck
    E(d, 28, 10, 35, 18, FLESH); R(d, 33, 12, 35, 17, OCHRE)                    # a head too small for the body
    d.point([(30, 14), (33, 14)], fill=DEEP); L(d, [(30, 17), (32, 17)], OCHRE)  # hollow eyes, gaunt
    R(d, 21, 21, 24, 42, FLESH); R(d, 21, 21, 21, 42, SOIL)                     # the long left arm, to the knee
    L(d, [(25, 22), (25, 41)], DEEP)                                            # parted from the smock
    E(d, 18, 41, 27, 50, FLESH); E(d, 19, 42, 23, 45, SOIL)                     # one great hand
    L(d, [(21, 50), (21, 51)], FLESH); L(d, [(24, 50), (24, 51)], FLESH)        # fingers
    for p in ((19, 52), (23, 53), (26, 50), (25, 51)):
        d.point([p], fill=RAIN)                                                 # it drips
    R(d, 37, 21, 40, 27, TAR); P(d, [(38, 27), (41, 27), (44, 23), (42, 21)], TAR)   # the right arm, up to the pole
    R(d, 42, 20, 45, 23, FLESH)                                                 # the fist on the pole
    d.point([(40, 25)], fill=EMBER)


def wraith_fn(step):
    """30 px figure, hovering 6 px: a pale, faceless thing holding a dripping clay tablet. step 0-4 = casts made:
    each cast washes 20% of it away (rows of marks leave the tablet, the body thins from the hem up)."""
    def draw(d, img):
        P(d, [(26, 27), (37, 27), (39, 39), (36, 47), (33, 42), (30, 48), (27, 42), (24, 39)], SHELL)   # the robe
        P(d, [(34, 28), (37, 27), (39, 39), (36, 47), (34, 42)], LAV)
        E(d, 27, 17, 36, 27, SHELL); R(d, 34, 20, 35, 25, LAV)                  # the head: smooth, no face
        L(d, [(29, 22), (30, 22)], LAV); L(d, [(33, 22), (34, 22)], LAV)        # two hollows where eyes would be
        R(d, 26, 30, 37, 41, DEEP)                                              # the tablet, held in front
        R(d, 27, 31, 36, 40, SOIL); R(d, 35, 32, 36, 40, FLESH)
        for i, y in enumerate((32, 34, 36, 38, 39)):                            # rows of marks (streaks, not letters)
            if i < 5 - step:
                for x in (28, 30, 31, 33):
                    d.point([(x, y)], fill=OCHRE)
        for x, y0, y1 in ((28, 41, 44), (32, 41, 46), (35, 41, 43)):
            L(d, [(x, y0), (x, y1)], OCHRE)                                     # what was written, running off
        R(d, 24, 34, 26, 37, SHELL); R(d, 37, 34, 39, 37, LAV)                  # the hands
        d.point([(30, 50), (36, 49)], fill=OCHRE)                               # drips

    def post(img):                                                              # washed away: whole pixels go
        if not step:
            return
        rng = random.Random(40 + step)
        px = img.load()
        for y in range(64):
            for x in range(64):
                if px[x, y][3] and not (26 <= x <= 37 and 30 <= y <= 41):
                    low = (y - 17) / 32                                         # the hem goes first
                    if rng.random() < step * 0.17 * (0.35 + low):
                        px[x, y] = CLEAR
    return draw, post


def mahaway_fn(tablet):
    """44 px figure, hovering 4 px, wingspan 60: the winged giant, the bearer's strap across his chest, a stack of
    stone tablets on his back and one held before him (his second poise layer, 24; refilled at a stack)."""
    def draw(d, img):
        wing = [(27, 22), (19, 10), (9, 6), (2, 11), (3, 20), (1, 28), (6, 34), (12, 32), (18, 35), (27, 32)]
        over = [(27, 22), (19, 10), (9, 6), (2, 11), (9, 13), (19, 19)]
        P(d, wing, SNIGHT); P(d, mir(wing), SNIGHT)                             # night-blue wings (the concept's choice)
        P(d, over, BELOW)                                                       # the lit wing; the other stays in shade
        for a, b in (((4, 20), (2, 27)), ((8, 21), (7, 33)), ((13, 22), (12, 31)), ((19, 24), (18, 34))):
            L(d, [a, b], BELOW); L(d, mir([a, b]), BELOW)                       # the long feathers
        for p in ((2, 28), (6, 34), (12, 32), (18, 35)):
            d.point([p], fill=DUSK); d.point(mir([p]), fill=DUSK)               # pale feather tips
        R(d, 37, 8, 46, 19, STONE)                                              # the stack on his back
        for y in (11, 14, 17):
            L(d, [(37, y), (46, y)], IRON)
        L(d, [(37, 8), (46, 8)], LIGHT)
        R(d, 25, 43, 29, 49, FLESH); R(d, 34, 43, 38, 49, OCHRE)                # legs, hanging
        R(d, 24, 48, 29, 49, OCHRE); R(d, 34, 48, 39, 49, OCHRE)
        P(d, [(24, 19), (39, 19), (41, 37), (22, 37)], FLESH)                   # a giant's torso
        P(d, [(34, 19), (39, 19), (41, 37), (35, 37)], OCHRE)
        P(d, [(22, 36), (41, 36), (42, 44), (21, 44)], SOIL); R(d, 36, 37, 41, 43, FLESH)   # the kilt
        L(d, [(25, 20), (39, 35)], BRONZE, 2)                                   # the bearer's strap
        E(d, 27, 6, 36, 18, FLESH); R(d, 34, 9, 35, 15, OCHRE)                  # the head
        R(d, 28, 14, 35, 19, OCHRE); R(d, 30, 19, 33, 21, OCHRE)                # the beard
        L(d, [(28, 10), (31, 10)], OCHRE); L(d, [(33, 10), (35, 10)], OCHRE)    # brow
        d.point([(29, 11), (34, 11)], fill=DEEP)
        R(d, 20, 20, 23, 31, FLESH); R(d, 40, 20, 43, 31, OCHRE)                # the arms
        if tablet:
            R(d, 23, 25, 40, 37, DEEP)
            R(d, 24, 26, 39, 36, STONE); L(d, [(24, 26), (39, 26)], LIGHT); L(d, [(24, 26), (24, 36)], LIGHT)
            R(d, 38, 27, 39, 36, IRON); L(d, [(25, 36), (39, 36)], IRON)
            for y in (29, 31, 33):
                L(d, [(27, y), (31, y)], IRON); L(d, [(33, y), (36, y)], IRON)   # scratches, not letters
            R(d, 20, 30, 24, 33, FLESH); R(d, 39, 30, 43, 33, OCHRE)            # hands round it
        else:
            R(d, 20, 31, 23, 35, FLESH); R(d, 40, 31, 43, 35, OCHRE)            # empty hands
            L(d, [(39, 35), (37, 40)], BRONZE)                                  # the strap hangs loose
    return draw


def child_fn(yawn):
    """The Dream-lord template as the Unnamed Child (Lore 6.6.4, whose fight is the template as written): a huge
    infant seated, one hand giant and the other tiny, the face smooth and blank, the mouth the only thing that
    moves. 128 canvas, soles on row 117, 87 px tall (the concept's size: collider radius 18 = 72 world px wide)."""
    def draw(d, img):
        E(d, 30, 62, 97, 114, OCHRE); E(d, 30, 62, 91, 109, FLESH)              # the body, seated
        E(d, 44, 76, 57, 88, SOIL); d.point([(63, 98), (64, 98)], fill=OCHRE)
        L(d, [(50, 92), (60, 95), (70, 94)], OCHRE)                             # a fold of baby fat
        for x0 in (40, 68):                                                     # the legs, splayed toward us: two soles
            E(d, x0 - 4, 92, x0 + 24, 114, OCHRE); E(d, x0 - 4, 92, x0 + 21, 111, FLESH)
            E(d, x0, 99, x0 + 19, 117, DEEP); E(d, x0 + 1, 100, x0 + 18, 116, SOIL)
            E(d, x0 + 6, 106, x0 + 16, 115, FLESH)
            for i in range(5):
                E(d, x0 + 1 + i * 4, 96, x0 + 4 + i * 4, 100, SOIL)             # toes
        P(d, [(40, 66), (30, 70), (14, 86), (26, 94), (44, 80)], FLESH)         # the arm to the giant hand
        E(d, 2, 82, 32, 106, OCHRE); E(d, 2, 82, 29, 103, FLESH); E(d, 7, 86, 17, 93, SOIL)   # the giant hand, palm down
        for x in (2, 9, 16, 23):
            R(d, x, 100, x + 6, 114, FLESH); E(d, x, 110, x + 6, 117, FLESH)    # four fingers
            L(d, [(x + 6, 102), (x + 6, 115)], DEEP)
            L(d, [(x + 2, 104), (x + 4, 104)], OCHRE)                           # knuckles
        E(d, 28, 88, 39, 97, FLESH); L(d, [(29, 97), (36, 97)], OCHRE)          # the thumb
        P(d, [(90, 70), (96, 72), (104, 82), (100, 85), (90, 78)], OCHRE)       # the thin arm
        E(d, 100, 82, 106, 88, FLESH)                                           # the tiny hand
        E(d, 33, 48, 40, 59, FLESH); E(d, 87, 48, 94, 59, OCHRE)                # ears
        E(d, 37, 30, 90, 72, OCHRE); E(d, 37, 30, 85, 68, FLESH)                # the head: huge, smooth, blank
        E(d, 45, 35, 62, 45, SOIL)
        if yawn:                                                                # Yawn's wind-up: the mouth, pink
            E(d, 50, 46, 77, 68, PINK); E(d, 53, 49, 74, 65, SNIGHT)
        else:
            E(d, 58, 56, 68, 61, OCHRE); E(d, 59, 57, 67, 60, SNIGHT)
    return draw


def glass(d, x, y, s):  # a dropped wild sliver
    P(d, [(x, y - 4 * s), (x + 3 * s, y), (x, y + 4 * s), (x - 3 * s, y)], AMBER)
    d.line([(x, y - 4 * s), (x + 3 * s, y), (x, y + 4 * s), (x - 3 * s, y), (x, y - 4 * s)], fill=DEEP)
    d.point([(x - s, y - s)], fill=LIGHT)


def tablet_shot(d, x, y):  # the Wraith's thrown tablet: sleeper-soil, an ochre drip, hollow-deep outline, never pink
    R(d, x - 6, y - 8, x + 6, y + 8, DEEP); R(d, x - 5, y - 7, x + 5, y + 7, SOIL); R(d, x + 3, y - 7, x + 5, y + 7, FLESH)
    for dy in (-4, 0):
        L(d, [(x - 3, y + dy), (x + 1, y + dy)], OCHRE)
    L(d, [(x - 2, y + 8), (x - 2, y + 13)], OCHRE); L(d, [(x + 2, y + 8), (x + 2, y + 10)], OCHRE)


def stack(d, x, y):  # a tablet stack in the room (three in the Mahaway's room)
    for i in range(4):
        yy = y - i * 7
        R(d, x - 17, yy - 7, x + 17, yy, DEEP); R(d, x - 16, yy - 6, x + 16, yy - 1, STONE)
        L(d, [(x - 16, yy - 6), (x + 16, yy - 6)], LIGHT); R(d, x + 12, yy - 5, x + 16, yy - 1, IRON)


def ring(img, d, cx, cy, r, col=PINK, edge=PINKD, step=2):
    dither_shape(img, lambda m: m.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255), col=col, step=step)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=edge)


def thorns(d, cx, cy, r):  # the bloom: the thorn sprite, wheel-patina, sleeper-ochre and hollow-deep
    rng = random.Random(7)
    for i in range(14):
        a = 2 * math.pi * i / 14 + rng.random() * 0.3
        rr = r * (0.35 + 0.5 * rng.random())
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a) * 0.8
        h = 16 + rng.randrange(14)
        P(d, [(x - 5, y), (x + 5, y), (x + 1, y - h)], PATINA)
        d.line([(x - 5, y), (x + 1, y - h), (x + 5, y), (x - 5, y)], fill=DEEP)
        d.line([(x + 2, y - 1), (x + 1, y - h + 3)], fill=OCHRE)


# key: (title, blurb, size note, [(label, sprite)] for B, index for A, panel-C kind)
def build():
    wr = [wraith_fn(k) for k in range(5)]
    return {
        "hungerling": ("Hungerling", "light (medium when fed 3 times), 26 x 24 px: a swarmer that eats dropped glass",
                       "", [("waiting", sprite(hungerling_fn(False), half=6)),
                            ("Bite, 420 ms: the jaw drawn, pink", sprite(hungerling_fn(True), half=6))], 0, "eat"),
        "felled-gardener": ("Felled Gardener", "medium, 44 px: zone control, the pruning hook and thorn beds",
                            "", [("", sprite(gardener, half=7))], 0, "prune"),
        "tablet-wraith": ("Tablet-Wraith", "light, 30 px (David, #423), hovering: a caster that washes away as it fights",
                          " Height decided: 30 px (David, #423, 2026-12-14).",
                          [(lab, sprite(fn, half=5, lift=2, post=post)) for lab, (fn, post) in
                           zip(("whole", "after 1 cast", "after 2", "after 3", "after 4; gone at 5"), wr)], 0, "cast"),
        "mahaway": ("Mahaway", "medium, 52 px (David, #423: 50-55, ART's pick 52), flies: the winged mini-boss who carries the tablets",
                    " The height is David's (50-55 px, #423); 52 is ART's pick inside it.",
                    [("with his tablet (the second layer, 24 poise)", sprite(mahaway_fn(True), 80, 63, int(MK * 8), int(MK * 3), k=MK, h=72)),
                     ("the tablet broken", sprite(mahaway_fn(False), 80, 63, int(MK * 8), int(MK * 3), k=MK, h=72))], 0, "mahaway"),
        "dream-lord": ("Dream-lord (the template, shown as the Unnamed Child)",
                       "heavy, concept height 87 px: a dungeon's boss, one per Sleeper",
                       " The size in px is the concept's, the spec gives a weight and a radius only.",
                       [("at rest", sprite(child_fn(False), 128, 117, 20)),
                        ("Yawn, 1,200 ms: the mouth, pink", sprite(child_fn(True), 128, 117, 20))], 0, "lord"),
    }


# ---- panel C: the ground shapes -----------------------------------------------------------------------

def panel_c(kind, sprs, player):
    spr = sprs[0][1]
    foot = 117 if spr.width == 128 else (63 if spr.width == 80 else 53)

    def canvas(W, Hh, s):
        img = floor(W, Hh, s, W // 2, Hh // 2)
        return img, ImageDraw.Draw(img)

    def put(img, sp, x, y, s=1, ft=53):
        sp = scaled(sp, s)
        img.alpha_composite(sp, (int(x - sp.width // 2), int(y - ft * s)))

    if kind == "eat":
        s = 2
        img, d = canvas(400, 400, s)
        gx, gy = 200, 190
        dashed(d, gx, gy, 14 * 2 * s, BELOW)                                    # eatRangePx 14: not pink, it hurts nothing
        glass(d, gx, gy, s)
        put(img, spr, 120, 222, s)
        put(img, player, 320, 300, s)
        note = ("It goes for DROPPED Sparkglass before it goes for you: within 14 px (28 world px, the dashed "
                "hollow-below ring, not pink) it eats it, +25% damage and radius a meal, three at most; the "
                "meals COMPOUND (David, #423): 1.25 x 1.25 x 1.25 = about +95%, not +75%. Bite has no ground shape "
                "(approved; a 420 ms wind-up, the jaw pink, panel B); none is drawn. The fed sizes are not drawn "
                "(1.25 x needs a redraw, not a scale).")
        return img, s, note
    if kind == "prune":
        s = 2
        img, d = canvas(560, 560, s)
        gx, gy = 190, 300
        cx, cy, r = gx, gy - 22 * s, 36 * 2 * s                                 # 180 degrees, 36 px: the half disc in front
        dither_shape(img, lambda m: m.pieslice([cx - r, cy - r, cx + r, cy + r], -90, 90, fill=255))
        d.arc([cx - r, cy - r, cx + r, cy + r], -90, 90, fill=PINKD)
        d.line([(cx, cy - r), (cx, cy + r)], fill=PINKD)
        br = 20 * 2 * s
        b1, b2, b3 = (110, 100), (440, 110), (440, 450)
        ring(img, d, *b1, br, col=OCHRE, edge=OCHRE, step=4)                    # a bed growing: sleeper-ochre, not pink
        ring(img, d, *b2, br)                                                   # its last 1,000 ms: pink
        d.ellipse([b3[0] - br, b3[1] - br, b3[0] + br, b3[1] + br], outline=OCHRE)
        thorns(d, b3[0], b3[1] + 10, br)                                        # the bloom, 200 ms
        put(img, spr, gx, gy, s)
        put(img, player, gx + 100, gy + 30, s)
        note = ("Prune: a 180 degree cleave, 36 px reach (72 world px), the half disc in front of it, flat edge across "
                "its centre; pink, 650 ms. Sow: a bed is a 20 px ring (40 world px), up to three. Top left: growing "
                "(3 s, sleeper-ochre, not pink). Top right: its last second (pink). Bottom right: the bloom, thorns "
                "for 200 ms. One strike on a bed before the bloom wilts it.")
        return img, s, note
    s = 1
    if kind == "cast":
        img, d = canvas(560, 560, s)
        wx, wy = 150, 280
        dashed(d, wx, wy, 220, BELOW)                                           # keeps 110 px away
        dashed(d, wx, wy, 140, DUSK)                                            # backs off inside 70 px
        for deg in (-12, 0, 12):                                                # three tablets, a 24 degree fan, 150 px
            a = math.radians(deg)
            ex, ey = wx + 300 * math.cos(a), wy + 300 * math.sin(a)
            for t in range(10, 300, 8):
                d.point([(wx + t * math.cos(a), wy + t * math.sin(a))], fill=BELOW)
            d.line([(ex - 3, ey - 3), (ex + 3, ey + 3)], fill=BELOW); d.line([(ex - 3, ey + 3), (ex + 3, ey - 3)], fill=BELOW)
            tablet_shot(d, int(wx + 120 * math.cos(a)), int(wy + 120 * math.sin(a)))
        put(img, spr, wx, wy + 28)
        put(img, player, wx + 220, wy + 60)
        note = ("Cast: three tablets in a 24 degree fan, 110 px/s, out to 150 px (300 world px, the dotted paths end "
                "at the crosses). The tablets are sleeper-soil with an ochre drip, never pink. The spec and "
                "readability 2b give the 600 ms wind-up no ground decal, so none is drawn. Dashed rings: it keeps "
                "110 px away (outer) and backs off inside 70 px (inner); neither is drawn in the game.")
        return img, s, note
    if kind == "mahaway":
        img, d = canvas(560, 560, s)
        for p in ((480, 110), (70, 330), (490, 520)):
            stack(d, *p)
        mx, my = 110, 130
        beam(img, d, mx, my, mx + 240, my, 44)                                  # Dive: a 120 px line
        for x, y in ((150, 420), (222, 392), (296, 430), (368, 398), (440, 432)):
            ring(img, d, x, y, 28)                                              # Tablet rain: five 14 px circles
        put(img, spr, mx, my + 26, 1, 63)
        put(img, player, mx + 230, my + 24)
        put(img, player, 296, 452)
        note = ("Two telegraphs, never at once (the Kindled is drawn in each). Dive: a 120 px line (240 world px), "
                "pink, 800 ms, follows 400 ms; its width is drawn as his body's (radius 11), the spec gives none. "
                "Tablet rain: five 14 px circles (28 world px) in a loose line over 1,200 ms, each marked 900 ms "
                "ahead, none overlapping. The three tablet stacks: he lands at one for 1,500 ms to refill his "
                "tablet layer, open to a stagger. Where the stacks stand in the room is not in the spec.")
        return img, s, note
    # the Dream-lord
    img, d = canvas(640, 600, s)
    lx, ly = 300, 190
    cx, cy, r = lx, ly - 40, 200                                                # Yawn: a 90 degree cone, 100 px
    dither_shape(img, lambda m: m.pieslice([cx - r, cy - r, cx + r, cy + r], 45, 135, fill=255))
    d.arc([cx - r, cy - r, cx + r, cy + r], 45, 135, fill=PINKD)
    for a in (45, 135):
        d.line([(cx, cy), (cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)))], fill=PINKD)
    for i, x in enumerate((120, 290, 460)):                                     # Reach: three 36 px circles, 700 ms apart
        ring(img, d, x, 500, 72, step=2 + 2 * i)
        d.text((x - 3, 432), str(i + 1), font=FONT_B, fill=PINKD)
    hl = build_hungerling()
    for x, y in ((540, 110), (590, 190), (520, 250)):
        put(img, hl, x, y)                                                      # the three Hungerlings it calls
    put(img, spr, lx, ly, 1, foot)
    put(img, player, 120, 520)
    put(img, player, 330, 330)
    note = ("Overlaid, never at once (the Kindled is drawn in each). Yawn: a 90 degree cone, 100 px (200 world px), "
            "pink, 1,200 ms, follows 500 ms, pushes you 40 px. Reach: a giant hand, a 36 px circle (72 world px) marked "
            "1,000 ms ahead, three of them 700 ms apart (1, 2, 3; the next fills in as the last one lands). The spec "
            "does not say where each circle is placed; a row is the concept's guess. Right: the three Hungerlings "
            "it calls. The arena's re-dream at 66% and 33% core is not drawn.")
    return img, s, note


def build_hungerling():
    return sprite(hungerling_fn(False), half=6)


# ---- composition ----------------------------------------------------------------------------------------

def make(key, spec):
    name, blurb, size_note, sprs, a_index, kind = spec
    player = Image.open(ROOT / "art/anchors/kindled-ash-s-64.png").convert("RGBA")
    spr = sprs[a_index][1]
    big = spr.width == 128
    wide = spr.width == 80
    # A: the player and the enemy on one ground line
    if big:
        s, a_w, a_h = 3, 168, 104
        strip = Image.new("RGBA", (a_w, a_h), CLEAR)
        strip.alpha_composite(player, (-8, a_h - 12 - 53)); strip.alpha_composite(spr, (40, a_h - 12 - 117))
    elif wide:
        s, a_w, a_h = 4, 112, 72
        strip = Image.new("RGBA", (a_w, a_h), CLEAR)
        strip.alpha_composite(player, (-8, 10)); strip.alpha_composite(spr, (32, 0))
    else:
        s, a_w, a_h = 4, 96, 64
        strip = Image.new("RGBA", (a_w, a_h), CLEAR)
        strip.alpha_composite(player, (-8, 0)); strip.alpha_composite(spr, (32, 0))
    A = floor(a_w * s, a_h * s, s)
    A.alpha_composite(scaled(strip, s))
    # B: crops side by side at one whole-number scale
    crops = [crop(sp, 1) for _, sp in sprs]
    BH = 360
    tot = sum(c.width for c in crops) + 4 * (len(crops) - 1)
    BW = 340 if len(crops) == 1 else (520 if len(crops) == 2 else 640)
    sb = max(2, min(7, (BW - 20) // tot, (BH - 50) // max(c.height for c in crops)))
    pb = Image.new("RGBA", (BW, BH), LAV)
    pbd = ImageDraw.Draw(pb)
    x = (BW - tot * sb) // 2
    base = (BH - 30 + max(c.height for c in crops) * sb) // 2 + 6
    for i, ((lab, _), c) in enumerate(zip(sprs, crops)):
        pb.alpha_composite(scaled(c, sb), (x, base - c.height * sb))
        if lab:
            for j, ln in enumerate(textwrap.wrap(lab, max(8, (c.width * sb) // 6))):
                pbd.text((x, BH - 30 + 12 * j - (12 if len(lab) * 6 > c.width * sb else 0)), ln, font=FONT, fill=DEEP)
        x += (c.width + 4) * sb
    C, cs, note = panel_c(kind, sprs, player)
    Cw, Ch = C.size
    top = 66
    lines = textwrap.wrap(note, max(60, Cw // 6 - 4))
    W = 24 + A.width + 16 + BW + 16 + Cw + 24
    Hh = top + max(A.height + 40, BH + 20, Ch + 24 + 14 * len(lines)) + 30
    page = Image.new("RGBA", (W, Hh), U.BG)
    d = ImageDraw.Draw(page)
    d.text((24, 12), f"{name}   (the Dream-Spawn): {blurb}", font=FONT_B, fill=LIGHT)
    d.text((24, 36), "CONCEPT PICTURE, drawn by script to understand the spec and the lore. Not a shippable sheet; "
           "it is not the final sprite." + size_note, font=FONT, fill=DUSK)
    page.alpha_composite(A, (24, top))
    d.text((24, top + A.height + 4), f"A  game scale, {s}x: the Kindled (45 px) beside it; grid = one 32 px tile",
           font=FONT, fill=LIGHT)
    d.text((24, top + A.height + 20), "Two shadows that fall different ways (dream-night): the family's mark.",
           font=FONT, fill=DUSK)
    bx = 24 + A.width + 16
    page.alpha_composite(pb, (bx, top))
    d.text((bx, top + BH + 4), f"B  the read at a glance, {sb}x", font=FONT, fill=LIGHT)
    cx0 = bx + BW + 16
    page.alpha_composite(C, (cx0, top))
    d.text((cx0, top + Ch + 4), f"C  on the ground, {cs}x (1 px of spec = 2 world px)", font=FONT, fill=LIGHT)
    for i, line in enumerate(lines):
        d.text((cx0, top + Ch + 20 + 14 * i), line, font=FONT, fill=DUSK)
    page.convert("RGB").save(OUT / f"dream-spawn-{key}.png")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for k, spec in build().items():
        make(k, spec)
        print("wrote", OUT / f"dream-spawn-{k}.png")
