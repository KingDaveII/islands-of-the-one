"""ART: concept pictures of the five enemies of the Unwritten (issue #322), drawn by script (Pillow, no PixelLab).

These are CONCEPT pictures for understanding the spec and the lore, not shippable sheets: the sprites are
sketched at the style sheet's size (64 x 64 canvas, soles on row 53, hollow-deep outline, whitelist colours)
and shown at whole-number scales (nothing is resampled). Each PNG has three panels:
  A) game scale: the player (art/anchors/kindled-ash-s-64.png, 45 px) beside the enemy on a 32 px tile grid, 4x;
  B) the read at a glance: the enemy alone, large (whole-number scale);
  C) the telegraph or ring the spec gives, on the ground, with the enemy and the player at the same scale
     (1 sim px = 2 world px; the pink is the telegraph rule, readability 2b; the Chorister's ring is NOT pink).
Spec numbers are read from docs/design-book/game-design.md (the Unwritten). Settled things only; the open
tickets (#216 Frayed, #217/#218 the Scratcher, #222 the Figurehead's hold) are not drawn as decided.
David's #370 answer (2026-12-14): the missing pixels show Hollow colour (lavender and dusk), as fray() draws them, for
all five. How many edge pixels go per age (the rates below are the concept's) and which hollow tokens the bleed uses
(here hollow-dusk 60 %, hollow-lavender 40 %) are still ART's to settle when the real sprites are drawn (EN-02b).

    python3 art/clean/concepts/unwritten.py
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "docs/design-book/media"

H = lambda s: tuple(int(s[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
LIGHT, LAV, DUSK, BELOW, DEEP = H("#f4efe6"), H("#d9d2e9"), H("#a99fc4"), H("#5b5478"), H("#2a2540")
AMBER, EMBER = H("#f2b65a"), H("#c9733a")
IRON, STONE = H("#4a4e57"), H("#7d8794")
BRONZE, BRASS, BRASSD = H("#a8743a"), H("#c79a3e"), H("#8a6420")
PATINA, EYE = H("#2f7f7a"), H("#e9e4d4")
FLESH, OCHRE, SOIL = H("#c98f78"), H("#9c5b4a"), H("#e3c29e")
SHELL, SAIL, TAR = H("#e8e2d6"), H("#8c7f6e"), H("#5e5448")
GOLD, PAPER = H("#d8b24a"), H("#fbf8f0")
PINK, PINKD = H("#e0457b"), H("#8e2550")
NIGHT = H("#1c2147")
CLEAR = (0, 0, 0, 0)
FOOT = 53


def canvas():
    return Image.new("RGBA", (64, 64), CLEAR)


def outline(img):
    """1 px hollow-deep round every opaque pixel."""
    px = img.load()
    add = []
    for y in range(64):
        for x in range(64):
            if px[x, y][3] == 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < 64 and 0 <= ny < 64 and px[nx, ny][3] and px[nx, ny] != DEEP:
                        add.append((x, y))
                        break
    for p in add:
        px[p] = DEEP
    return img


def fray(img, seed, rate):
    """Missing pixels: edge pixels go, and some show the Hollow through (dusk / lavender)."""
    rng = random.Random(seed)
    px = img.load()
    edge = []
    for y in range(64):
        for x in range(64):
            if px[x, y][3] and any(
                not (0 <= x + dx < 64 and 0 <= y + dy < 64) or px[x + dx, y + dy][3] == 0
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
            ):
                edge.append((x, y))
    for x, y in edge:
        if y >= FOOT:
            continue
        r = rng.random()
        if r < rate:
            px[x, y] = CLEAR
        elif r < rate * 1.5:
            px[x, y] = DUSK if rng.random() < 0.6 else LAV
    return img


def sprite(fn, seed=0, fray_rate=0.0):
    img = canvas()
    d = ImageDraw.Draw(img)
    fn(d, img)
    outline(img)
    if fray_rate:
        fray(img, seed, fray_rate)
    return img


def R(d, x0, y0, x1, y1, c):
    d.rectangle([x0, y0, x1, y1], fill=c)


def E(d, x0, y0, x1, y1, c):
    d.ellipse([x0, y0, x1, y1], fill=c)


def P(d, pts, c):
    d.polygon(pts, fill=c)


def L(d, pts, c, w=1):
    d.line(pts, fill=c, width=w)


# ---- the five sketches (south view, light from the top left) ----------------------------------------

def scratcher(d, img):  # 28 px: top row 26. Hunched boarding thief, hook, knife, a glass pouch.
    R(d, 28, 48, 30, 53, TAR); R(d, 34, 48, 36, 53, TAR)                      # legs
    R(d, 27, 52, 31, 53, DEEP); R(d, 33, 52, 37, 53, DEEP)                    # boots
    P(d, [(26, 38), (37, 38), (39, 49), (24, 49)], SAIL)                      # ragged tunic
    R(d, 33, 40, 38, 48, TAR)                                                 # shade
    R(d, 26, 45, 37, 46, BRASSD)                                              # belt
    E(d, 26, 27, 37, 37, SAIL); E(d, 30, 31, 37, 37, TAR)                     # hood
    R(d, 29, 32, 34, 36, BELOW); d.point([(30, 34), (33, 34)], fill=LIGHT)    # face in shadow, two eyes
    R(d, 21, 38, 25, 40, SAIL); R(d, 20, 40, 22, 45, SAIL)                    # left arm, out front
    L(d, [(19, 40), (19, 34), (22, 32)], STONE, 1); d.point([(22, 33)], fill=LIGHT)  # the hook
    R(d, 39, 39, 41, 46, SAIL)                                                # right arm
    L(d, [(42, 38), (42, 45)], LIGHT, 1); d.point([(42, 46)], fill=BRONZE)    # knife
    E(d, 38, 46, 43, 51, BRONZE); d.point([(40, 48), (41, 49)], fill=AMBER)   # pouch, a glint of glass


def veil_cutter(d, img):  # 30 px: top row 24. Lean flanker with a long curved blade and shroud scraps.
    R(d, 28, 48, 30, 53, TAR); R(d, 34, 48, 36, 53, TAR)
    R(d, 27, 52, 31, 53, DEEP); R(d, 33, 52, 37, 53, DEEP)
    P(d, [(27, 36), (36, 36), (38, 50), (25, 50)], TAR)                       # shroud-cloth coat
    P(d, [(27, 36), (31, 36), (29, 50), (25, 50)], SAIL)
    for x in (26, 29, 33, 36):                                                # torn strips
        R(d, x, 50, x, 52, SAIL)
    R(d, 26, 44, 37, 45, IRON)
    E(d, 27, 25, 36, 36, TAR); E(d, 27, 25, 34, 33, SAIL)                     # cowl
    R(d, 29, 30, 34, 34, BELOW); d.point([(30, 32), (33, 32)], fill=LIGHT)
    R(d, 38, 38, 40, 44, SAIL); R(d, 24, 38, 26, 44, SAIL)
    L(d, [(41, 41), (46, 36), (49, 30), (49, 25), (47, 21)], STONE, 2)        # the curved blade, held out and up
    L(d, [(42, 40), (47, 35), (50, 30), (50, 25)], LIGHT, 1)
    R(d, 39, 40, 42, 43, BRONZE)                                              # grip, in the fist


def chorister(d, img):  # 30 px: top row 24. Robed chanter, mouth open, arms out, a struck tablet on a cord.
    P(d, [(27, 36), (36, 36), (40, 53), (23, 53)], SAIL)                      # long robe
    P(d, [(33, 38), (36, 38), (40, 53), (34, 53)], TAR)
    R(d, 27, 44, 36, 44, TAR)
    E(d, 27, 25, 36, 36, SAIL); E(d, 31, 26, 36, 36, TAR)                     # hood
    R(d, 29, 29, 34, 35, BELOW)
    E(d, 30, 32, 33, 35, DEEP)                                                # open mouth
    d.point([(30, 30), (33, 30)], fill=LIGHT)
    P(d, [(27, 38), (21, 36), (19, 40), (26, 43)], SAIL)                      # arms out
    P(d, [(36, 38), (42, 36), (44, 40), (37, 43)], SAIL)
    E(d, 43, 33, 47, 37, TAR)                                                 # a lump of scrap in the hand
    L(d, [(30, 38), (30, 41)], BRASSD); R(d, 29, 41, 33, 46, BRONZE)          # tablet on a cord
    L(d, [(29, 42), (33, 45)], DEEP); L(d, [(33, 42), (29, 45)], DEEP)        # struck through (no letters)


def figurehead(d, img):  # 44 px: top row 10. Carved saint on rope legs, an arm of rope.
    R(d, 20, 44, 27, 53, BRASSD); R(d, 36, 44, 43, 53, BRASSD)                # rope-and-timber legs
    for y in range(45, 53, 2):
        R(d, 20, y, 27, y, BRONZE); R(d, 36, y, 43, y, BRONZE)               # rope coils
    d.point([(22, 48), (25, 50), (38, 47), (41, 51), (24, 46)], fill=SHELL)   # barnacles
    R(d, 19, 52, 28, 53, DEEP); R(d, 35, 52, 44, 53, DEEP)
    P(d, [(22, 24), (41, 24), (45, 46), (18, 46)], PATINA)                    # carved robe
    P(d, [(33, 26), (41, 24), (45, 46), (36, 46)], H("#3e5c7a"))              # shade
    for x in (25, 29, 33):
        L(d, [(x, 28), (x - 1, 45)], H("#24305a"))                            # carved folds
    R(d, 21, 36, 41, 37, GOLD)                                                # painted sash, flaking
    E(d, 24, 11, 39, 27, BRONZE); E(d, 24, 11, 36, 24, BRASS)                 # carved head
    E(d, 27, 15, 36, 25, PAPER)                                               # painted face
    d.point([(29, 19), (34, 19)], fill=DEEP); L(d, [(30, 22), (33, 22)], OCHRE)
    d.arc([22, 3, 41, 15], 180, 360, fill=GOLD, width=2)                      # halo, cracked
    d.point([(26, 6), (37, 5)], fill=CLEAR)
    P(d, [(18, 28), (22, 26), (22, 38), (14, 40)], BRONZE)                    # left arm, carved wood
    # the arm of rope: a thick coil reaching out to the right, ending in a loop
    P(d, [(41, 28), (47, 30), (56, 34), (57, 38), (50, 38), (42, 36)], BRASSD)
    for x in range(44, 56, 3):
        L(d, [(x, 30 + (x - 44) // 3), (x - 1, 37)], BRONZE)
    d.ellipse([53, 33, 61, 41], outline=BRONZE, width=2)                      # the loop
    L(d, [(16, 40), (14, 46), (16, 49)], STONE); d.point([(15, 47)], fill=STONE)  # a chain dangling


def captain(d, img):  # 36 px: top row 18. Duelist in a long coat, a smooth clay face, a cutlass, a horn.
    R(d, 28, 50, 30, 53, TAR); R(d, 34, 50, 36, 53, TAR)
    R(d, 27, 52, 31, 53, DEEP); R(d, 33, 52, 37, 53, DEEP)
    P(d, [(26, 32), (37, 32), (41, 51), (22, 51)], TAR)                       # long coat
    P(d, [(26, 32), (31, 32), (28, 51), (22, 51)], SAIL)
    R(d, 31, 34, 32, 51, DEEP)                                                # coat edge
    for y in (37, 41, 45):
        d.point([(29, y), (34, y)], fill=BRASSD)                              # buttons
    R(d, 26, 40, 37, 41, IRON)
    R(d, 24, 32, 39, 35, SAIL)                                                # shoulders
    E(d, 27, 18, 36, 31, SOIL); E(d, 28, 19, 35, 28, H("#e3c29e"))            # the face: smooth clay, no features
    R(d, 28, 23, 35, 23, OCHRE)                                               # brow band (the pressed mark, not drawn as letters)
    d.point([(30, 22), (31, 22), (33, 22), (34, 22)], fill=TAR)
    E(d, 26, 17, 37, 22, TAR)                                                 # hat brim
    R(d, 40, 34, 42, 42, SAIL)                                                # sword arm
    L(d, [(43, 40), (52, 28)], LIGHT, 1); L(d, [(43, 41), (52, 29)], STONE, 1)  # cutlass
    R(d, 40, 41, 44, 43, BRASSD)
    P(d, [(22, 43), (26, 41), (27, 46), (23, 47)], BRONZE)                    # the horn at the belt
    d.point([(23, 44)], fill=BRASS)


ENEMIES = {
    # key: (name, fn, fray rate, seed, blurb for the header, telegraph kind)
    "scratcher": ("Scratcher", scratcher, 0.06, 3, "light, 28 px: grunt and thief", "snatch"),
    "veil-cutter": ("Veil-Cutter", veil_cutter, 0.08, 5, "light, 30 px: flanker, the X-cut", "cut"),
    "chorister": ("Chorister of the Fled", chorister, 0.10, 7, "light, 30 px: chants 'Unsung'", "chant"),
    "figurehead": ("Figurehead", figurehead, 0.0, 9, "heavy, 44 px: carved saint on rope legs", "grab"),
    "blank-captain": ("Blank Captain", captain, 0.14, 11, "medium, 36 px: the three-stroke duel", "strokes"),
}

# ---- composition -------------------------------------------------------------------------------------

FONT = ImageFont.load_default(size=11)
FONT_B = ImageFont.load_default(size=14)
BG = DEEP
PANEL = (0x34, 0x2e, 0x4f, 255)


def scaled(img, s):
    return img.resize((img.width * s, img.height * s), Image.NEAREST)


def bbox_crop(img, pad=2):
    x0, y0, x1, y1 = img.getbbox()
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(64, x1 + pad), min(64, y1 + pad)))


def floor(w, h, s, ox=0, oy=0):
    f = Image.new("RGBA", (w, h), LAV)
    d = ImageDraw.Draw(f)
    step = 32 * s
    for x in range(ox % step, w, step):
        d.line([(x, 0), (x, h)], fill=DUSK)
    for y in range(oy % step, h, step):
        d.line([(0, y), (w, y)], fill=DUSK)
    return f


def dashed_circle(d, cx, cy, r, c, dots=True):
    n = max(24, int(r * 0.5))
    for i in range(n):
        if i % 2 == 0:
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            d.line([(cx + r * math.cos(a0), cy + r * math.sin(a0)), (cx + r * math.cos(a1), cy + r * math.sin(a1))],
                   fill=c, width=3)
    if dots:  # the hollow-dusk dither inside the ring: a sparse checker
        for y in range(int(cy - r), int(cy + r), 6):
            for x in range(int(cx - r) + (y // 6 % 2) * 3, int(cx + r), 6):
                if (x - cx) ** 2 + (y - cy) ** 2 < (r - 4) ** 2:
                    d.point((x, y), fill=DUSK)


def pie(d, cx, cy, reach, aim_deg, arc_deg, fill, outline_c):
    d.pieslice([cx - reach, cy - reach, cx + reach, cy + reach], aim_deg - arc_deg / 2, aim_deg + arc_deg / 2,
               fill=fill, outline=outline_c, width=2)


def telegraph_panel(kind, spr, player, W, Hh):
    """Panel C: the ground shape, to scale (1 sim px = 2 world px), the enemy and the player."""
    # scale: whole number of device px per world px that fits the shape
    ext = {"snatch": 120, "cut": 70, "chant": 200, "grab": 120, "strokes": 80}[kind]
    s = max(1, min(4, (min(W, Hh) // 2 - 6) // ext))
    img = floor(W, Hh, s, W // 2, Hh // 2)
    d = ImageDraw.Draw(img)
    cx, cy = W // 2, Hh // 2 + 20
    es, ps = scaled(spr, s), scaled(player, s)

    def put(sp, x, y):  # sole row (53) at y, sprite centre at x
        img.alpha_composite(sp, (int(x - sp.width // 2), int(y - FOOT * s)))

    note = ""
    if kind == "cut":  # X of two strokes, 100 deg arc, reach 32 sim = 64 world, aimed at the player (to the east)
        reach = 64 * s
        put(es, cx - 40 * s, cy)
        ex, ey = cx - 40 * s, cy - 14 * s
        pie(d, ex, ey, reach, 0, 100, None, PINKD)                            # the 100 deg arc, outline only
        a, b = math.radians(-50), math.radians(50)
        for (r0, t0), (r1, t1) in (((1.0, a), (0.35, b)), ((1.0, b), (0.35, a))):  # the two strokes cross
            d.line([(ex + reach * r0 * math.cos(t0), ey + reach * r0 * math.sin(t0)),
                    (ex + reach * r1 * math.cos(t1), ey + reach * r1 * math.sin(t1))], fill=PINK, width=max(3, 2 * s))
        note = "Cut: two crossed strokes drawn as one telegraph, 100 deg, reach 32 px (64 world px); pink, 520 ms"
        put(ps, cx + 60 * s, cy)
    elif kind == "strokes":  # a 110 deg arc, reach 36 sim = 72 world; three strokes, so three marks
        reach = 72 * s
        ex, ey = cx - 40 * s, cy - 14 * s
        put(es, cx - 40 * s, cy)
        pie(d, ex, ey, reach, 0, 110, PINK, PINKD)
        d.arc([ex - reach - 8 * s, ey - reach - 8 * s, ex + reach + 8 * s, ey + reach + 8 * s], -55, 55, fill=PINKD, width=2)
        note = "each of 3 strokes: 110 deg arc, reach 36 px (72 world px), 520 ms wind-up; shown once"
        put(ps, cx + 70 * s, cy)
    elif kind == "grab":  # pink line 56 sim = 112 world, follows 320 ms then locks
        put(es, cx - 60 * s, cy)
        y0 = cy - 12 * s
        d.rectangle([cx - 40 * s, y0 - 2 * s, cx - 40 * s + 112 * s, y0 + 2 * s], fill=PINK, outline=PINKD)
        note = "Grab: a pink line 56 px (112 world px), follows 320 ms then locks, 800 ms wind-up"
        put(ps, cx + 80 * s, cy)
        d.rectangle([W - 8 * s, 0, W, Hh], fill=BELOW)  # the rail
    elif kind == "chant":  # ring radius 96 sim = 192 world, dashed hollow-below, hollow-dusk dither; not pink
        rr = 96 * 2 * s
        put(es, cx, cy)
        dashed_circle(d, cx, cy - 10 * s, rr, BELOW)
        note = "Unsung: ring of 96 px (192 world px) filling in over 1,200 ms; NOT pink (does no damage)"
        put(ps, cx + 150 * s, cy + 20 * s)
    else:  # snatch: a short lunge; the spec gives no ground shape, only a pink crouch pose
        put(es, cx - 30 * s, cy)
        note = "Snatch: no ground shape in the spec (a 450 ms crouch, one arm out, pink pose; short lunge)"
        d.line([(cx - 10 * s, cy - 10 * s), (cx + 40 * s, cy - 10 * s)], fill=DUSK, width=2)
        put(ps, cx + 60 * s, cy)
    return img, s, note


def make(key):
    name, fn, rate, seed, blurb, kind = ENEMIES[key]
    spr = sprite(fn, seed, rate)
    player = Image.open(ROOT / "art/anchors/kindled-ash-s-64.png").convert("RGBA")
    # A: game scale 4x, player left, enemy right, 32 px grid
    a_w, a_h, s = 96, 64, 4
    A = floor(a_w * s, a_h * s, s)
    strip = Image.new("RGBA", (a_w, a_h), CLEAR)
    strip.alpha_composite(player, (-8, 0)); strip.alpha_composite(spr, (32, 0))
    A.alpha_composite(scaled(strip, s))
    # B: the read, whole-number scale from the sprite's bbox
    crop = bbox_crop(spr)
    sb = max(3, min(9, 300 // max(crop.width, crop.height)))
    Bimg = scaled(crop, sb)
    # C: telegraph
    Cw, Ch = 400, (400 if kind == "chant" else 300)
    C, cs, note = telegraph_panel(kind, spr, player, Cw, Ch)
    W, Hh = 24 + A.width + 16 + 320 + 16 + Cw + 24, 70 + max(A.height, Ch, 330) + 100
    page = Image.new("RGBA", (W, Hh), BG)
    d = ImageDraw.Draw(page)
    d.text((24, 12), f"{name}   (the Unwritten): {blurb}", font=FONT_B, fill=LIGHT)
    d.text((24, 36), "CONCEPT PICTURE, drawn by script to understand the spec and the lore. Not a shippable sheet; "
           "it is not the final sprite.", font=FONT, fill=DUSK)
    y = 66
    page.alpha_composite(A, (24, y))
    d.text((24, y + A.height + 4), "A  game scale, 4x: the Kindled (45 px) beside it; grid = one 32 px tile", font=FONT, fill=LIGHT)
    bx = 24 + A.width + 16
    pb = Image.new("RGBA", (320, 330), LAV)
    pb.alpha_composite(Bimg, ((320 - Bimg.width) // 2, (330 - Bimg.height) // 2))
    page.alpha_composite(pb, (bx, y))
    d.text((bx, y + 336), f"B  the read at a glance, {sb}x", font=FONT, fill=LIGHT)
    cx0 = bx + 320 + 16
    page.alpha_composite(C, (cx0, y))
    d.text((cx0, y + Ch + 4), f"C  on the ground, {cs}x (1 px of spec = 2 world px)", font=FONT, fill=LIGHT)
    import textwrap
    for i, line in enumerate(textwrap.wrap(note, 62)):
        d.text((cx0, y + Ch + 20 + 14 * i), line, font=FONT, fill=DUSK)
    page.convert("RGB").save(OUT / f"unwritten-{key}.png")
    return spr


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for k in ENEMIES:
        make(k)
        print("wrote", OUT / f"unwritten-{k}.png")
