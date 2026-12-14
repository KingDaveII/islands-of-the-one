"""ART: concept pictures of the six Husks that have a spec (issue #325), drawn by script (Pillow, no PixelLab).

Same format as art/clean/concepts/unwritten.py, choirs.py and dream_spawn.py (which this reuses: the palette, the
drawing helpers, the floor grid, the pink dither and the beam). CONCEPT pictures for understanding the spec and the
lore, not shippable sheets. Three panels:
  A) game scale: the player (art/anchors/kindled-ash-s-64.png, 45 px) beside the enemy on a 32 px tile grid;
  B) the read at a glance: the enemy large (whole-number scale), with the states the spec's read is in;
  C) the ground shapes the spec gives, to scale (1 sim px = 2 world px), pink only where readability 2b makes it pink.

The Peeling and the Nutshell are NOT sketches: they are the frames of the sheets the game ships
(packages/shared/assets/sprites/husk-peeling.png and husk-nutshell.png), cut out and shown as they are.
The Storm-Husk, the Cloud-Husk, the Fire-Husk and the Glowing Shell are sketches from Lore 6.1, the spec
(game-design.md, The elite Husks) and the EN-01b row of the Art file: the pale shell ramp (husk-shell,
hollow-lavender, hollow-dusk), a hollow-deep outline, and one husk-core light with its hollow-deep ring.
No shadows are drawn: a Husk's is the engine's (readability 2).

Sizes. Settled: the two sheets, and "medium Husks, 36-44 px" for the elites (EN-01b); the heights picked inside
that band (Storm 40, Fire 44 shrinking to 30), the Cloud-Husk's core (22 px) and the Glowing Shell's 24 px are
David's (#424, 2026-12-14: "ART is more or less right with the guesses, I approve"), no longer guesses. The Glowing
Shell has no size in the spec: 24 px is read off read off "the size you carry in both arms" (CV2-I01).
Not drawn, because the text does not settle it: the Glowing Shell's attack (it has no spec: no weight, radius,
attack or telegraph); the Fire-Husk's 14 s clock ring (the spec says a ring fills slowly, readability 2b gives it
no look yet); the Rind-Eel and the Mourning Husk (Lore 6.1 names them, the spec has no entry for either).
The Cloud-Husk's bank is drawn at the text's "64 px across"; the proposed data says fogRadiusPx 64 (twice that),
shown as a dashed circle in panel C and left open.

    python3 art/clean/concepts/husks.py
"""
import math
import random
import sys
import textwrap
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from PIL import Image, ImageDraw  # noqa: E402

import unwritten as U  # noqa: E402
from unwritten import (AMBER, BELOW, CLEAR, DEEP, DUSK, EMBER, FONT, FONT_B, LAV, LIGHT, PINK, PINKD, ROOT,  # noqa: E402
                       SHELL, scaled, floor, R, E, P, L)
from choirs import beam, dashed, dither_shape  # noqa: E402

OUT = U.OUT
CORE = U.H("#fff4c7")        # husk-core
SPRITES = ROOT / "packages/shared/assets/sprites"


# ---- helpers ------------------------------------------------------------------------------------------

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


def sprite(fn, n=64, lined=True):
    img = Image.new("RGBA", (n, n), CLEAR)
    fn(ImageDraw.Draw(img), img)
    return outline(img) if lined else img


def crop(img, pad=1):
    x0, y0, x1, y1 = img.getbbox()
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)))


def frame(sheet, i):
    """Cell i of a shipped sheet (64 x 64 cells in one row), as it is."""
    im = Image.open(SPRITES / f"{sheet}.png").convert("RGBA")
    return im.crop((i * 64, 0, i * 64 + 64, 64))


def core(d, x, y, r=2):
    """The one light: husk-core with its 1 px hollow-deep ring (readability 2, Husk cores)."""
    R(d, x - r - 1, y - r - 1, x + r + 1, y + r + 1, DEEP)
    R(d, x - r, y - r, x + r, y + r, CORE)


# ---- the sketches (south view, light from the top left) -------------------------------------------------

def storm_fn(open_):
    """40 px: rows 14-53. Spinning: three arms of flakes wound into a spiral, the core hidden. Open (it has
    stopped to turn): the arms hang apart as curled plates and the core shows."""
    cx, cy = 32, 34

    def draw(d, img):
        rng = random.Random(11)
        if not open_:
            for k in range(3):
                for i in range(60):
                    t = i / 59
                    a = math.radians(k * 120 + t * 290)
                    r = 3 + t * 15.5
                    x, y = cx + r * math.cos(a), cy + r * math.sin(a)
                    w = 2.6 - 1.7 * t                                           # the arm thins to its tip
                    lit = (x - cx) + (y - cy) < 5
                    E(d, x - w, y - w, x + w, y + w, SHELL if lit else LAV)
                for i in range(18, 60, 3):                                      # the dark between the arms
                    t = i / 59
                    a = math.radians(k * 120 + t * 290 + 24)
                    r = 3 + t * 13
                    d.point([(cx + r * math.cos(a), cy + r * math.sin(a))], fill=DUSK)
            for _ in range(16):                                                 # flakes thrown off the rim
                a = rng.random() * 2 * math.pi
                r = 17 + rng.random() * 3.5
                x, y = int(cx + r * math.cos(a)), int(cy + r * math.sin(a))
                if y <= 53:
                    R(d, x, y, x + rng.randrange(2), y, SHELL)
            E(d, cx - 3, cy - 3, cx + 3, cy + 3, LAV)                           # the eye of it: shell, no light
            E(d, cx - 1, cy - 1, cx + 1, cy + 1, DUSK)
        else:
            for a0, a1, r in ((150, 250, 19), (285, 20, 19), (40, 125, 19)):    # three curled plates, parted
                d.arc([cx - r, cy - r, cx + r, cy + r], a0, a1, fill=SHELL, width=6)
                d.arc([cx - r + 4, cy - r + 4, cx + r - 4, cy + r - 4], a0 + 6, a1 - 6, fill=LAV, width=2)
            d.arc([cx - 19, cy - 19, cx + 19, cy + 19], 40, 125, fill=LAV, width=6)   # the low plate in shade
            d.arc([cx - 15, cy - 15, cx + 15, cy + 15], 46, 119, fill=DUSK, width=2)
            for x, y in ((22, 20), (44, 24), (18, 44), (45, 46)):
                d.point([(x, y)], fill=SHELL)
            E(d, cx - 8, cy - 8, cx + 8, cy + 8, BELOW)                         # the hollow it turns round
            core(d, cx, cy, 3)
    return draw


def bank(d, img):
    """The Cloud-Husk's bank, 128 world px across (the text's 64 px): the client's fog, a dithered husk-shell and
    hollow-dusk overlay (EN-01b), thick in the middle and flaking apart at the rim. No outline: it is fog."""
    rng = random.Random(5)
    puffs = [(64, 70, 40, 30), (38, 78, 26, 22), (92, 76, 28, 24), (52, 54, 24, 18), (80, 52, 26, 18),
             (64, 92, 44, 20), (24, 92, 18, 14), (104, 94, 18, 14)]
    m = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(m)
    for x, y, a, b in puffs:
        md.ellipse([x - a, y - b, x + a, y + b], fill=255)
    px, mp = img.load(), m.load()
    for y in range(img.height):
        for x in range(img.width):
            if not mp[x, y]:
                continue
            dist = math.hypot((x - 64) / 64, (y - 76) / 42)                     # 0 in the middle, 1 at the rim
            if dist > 0.72 and rng.random() < (dist - 0.72) * 2.6:
                continue                                                        # the rim flakes away
            low = (y - 76) / 42 + (x - 64) / 160                                # shade to the lower right
            if dist < 0.55:
                c = SHELL if (x + y) % 2 or low < 0.2 else LAV
            else:
                c = SHELL if (x + y) % 2 else (DUSK if low > 0.25 else LAV)
            if low > 0.55 and (x + 2 * y) % 3 == 0:
                c = DUSK
            px[x, y] = c
    for x, y, a, b in puffs[:5]:                                                # the puffs' lit tops
        d.arc([x - a + 3, y - b + 3, x + a - 3, y + b - 3], 200, 300, fill=LIGHT)


def glint(d, x, y):
    """The pale spark: a 5 px husk-core plus with its 1 px hollow-deep ring (readability 2b, Cloud-Husk glint)."""
    for dx, dy in ((0, 0), (1, 0), (-1, 0), (2, 0), (-2, 0), (0, 1), (0, -1), (0, 2), (0, -2)):
        for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            d.point([(x + dx + ox, y + dy + oy)], fill=DEEP)
    for dx, dy in ((0, 0), (1, 0), (-1, 0), (2, 0), (-2, 0), (0, 1), (0, -1), (0, 2), (0, -2)):
        d.point([(x + dx, y + dy)], fill=CORE)


def bank_glint(d, img):
    bank(d, img)
    glint(d, 74, 72)


def cloud_core(d, img):
    """22 px: rows 32-53. What is left when the fog is blown away: the core in a ragged curl of grey shell."""
    P(d, [(23, 44), (24, 37), (29, 33), (36, 33), (41, 37), (42, 45), (39, 51), (33, 53), (27, 52)], SHELL)
    P(d, [(36, 33), (41, 37), (42, 45), (39, 51), (33, 53), (36, 46), (37, 39)], LAV)
    P(d, [(39, 51), (33, 53), (30, 52), (36, 48), (41, 46)], DUSK)
    E(d, 27, 38, 37, 48, BELOW)                                                 # the hollow
    core(d, 32, 43, 2)
    for x, y in ((21, 36), (44, 34), (45, 49), (20, 49), (25, 31)):
        d.point([(x, y)], fill=SHELL)                                           # scraps of the bank still on it
    L(d, [(26, 35), (29, 34)], LIGHT)


def fire_fn(h, cracks=0, thin=False):
    """A shell that burns inward: a flame-shaped shell whose three tongues curl in over its own core, singed with
    ember (spark-ember) at the edges. h = its height in px (44 full, 37 cracked, 30 thin: it shrinks)."""
    def draw(d, img):
        cx, by = 32, 53
        w = h * 0.84
        X = lambda f: cx + w * f
        Y = lambda f: by - h * f
        E(d, X(-0.5), Y(0.66), X(0.5), by, SHELL)                               # the body
        P(d, [(X(0.08), Y(0.66)), (X(0.5), Y(0.4)), (X(0.46), Y(0.12)), (X(0.1), Y(0.0)), (X(0.26), Y(0.3))], LAV)
        P(d, [(X(0.46), Y(0.16)), (X(0.1), Y(0.0)), (X(-0.1), Y(0.0)), (X(0.3), Y(0.12))], DUSK)
        tongues = (
            ([(-0.5, 0.4), (-0.44, 0.8), (-0.2, 1.0), (-0.02, 0.9), (-0.16, 0.84), (-0.24, 0.62)], SHELL),   # left
            ([(-0.12, 0.6), (-0.06, 0.82), (0.12, 0.92), (0.2, 0.8), (0.08, 0.78), (0.06, 0.6)], SHELL),     # middle
            ([(0.5, 0.4), (0.46, 0.72), (0.3, 0.86), (0.14, 0.76), (0.26, 0.72), (0.26, 0.56)], LAV),        # right
        )
        for pts, c in tongues:
            P(d, [(X(a), Y(b)) for a, b in pts], c)
        for (a, b) in ((-0.02, 0.9), (0.2, 0.8), (0.14, 0.76), (-0.2, 1.0), (0.12, 0.92), (0.3, 0.86)):
            d.point([(X(a), Y(b))], fill=EMBER)                                 # the tips: singed
        E(d, X(-0.24), Y(0.56), X(0.24), Y(0.14), BELOW)                        # the hollow it folds into
        if thin:
            E(d, X(-0.32), Y(0.62), X(0.32), Y(0.08), BELOW)
        core(d, cx, int(Y(0.35)), 3 if thin else 2)
        L(d, [(X(-0.38), Y(0.5)), (X(-0.3), Y(0.62))], LIGHT)                   # a lit edge
        rng = random.Random(h)
        for i in range(cracks):                                                 # cracks, glowing ember inside
            a = math.radians((-160, -20, -100, 150, 30)[i % 5])
            x0, y0 = X(0.26 * math.cos(a)), Y(0.35 - 0.24 * math.sin(a))
            x1, y1 = X(0.47 * math.cos(a)), Y(0.33 - 0.36 * math.sin(a))
            xm, ym = (x0 + x1) / 2 + rng.choice((-1, 1)), (y0 + y1) / 2 + 1
            L(d, [(x0, y0), (xm, ym), (x1, y1)], BELOW)
            d.point([(xm, ym)], fill=EMBER)
        for a, b in ((-0.44, 0.22), (0.4, 0.5), (-0.3, 0.06), (0.3, 0.03)):
            d.point([(X(a), Y(b))], fill=EMBER)
    return draw


def bare_core(d, img):
    """After the Burst: the shell is gone, the Husk fights on as a bare core."""
    for x, y in ((27, 47), (37, 46), (29, 53), (36, 53), (25, 51)):
        d.point([(x, y)], fill=EMBER)                                           # embers of the shell
    P(d, [(28, 52), (30, 49), (34, 49), (36, 52), (33, 53), (30, 53)], DUSK)    # a crumb of shell under it
    core(d, 32, 46, 3)


def glowing(d, img):
    """24 px (the concept's): rows 30-53. 'A barrel of pearl lit from inside' (CV2-I01); translucent, the only
    Husk whose light shows through its whole body (Lore 6.1), so the body is husk-core under a pearl rim."""
    E(d, 21, 30, 42, 53, SHELL)                                                 # the pearl rim
    E(d, 23, 32, 42, 53, LAV)
    E(d, 23, 32, 40, 51, CORE)                                                  # the light, through the whole body
    for x in (26, 29, 34, 37):                                                  # the barrel's staves, faint
        L(d, [(x, 34 if x in (26, 37) else 33), (x, 49 if x in (26, 37) else 50)], SHELL)
    L(d, [(24, 37), (26, 34)], LIGHT)
    L(d, [(38, 48), (39, 45)], SHELL)


def stand_down(img, cx, top):
    """The stand-down mark of a non-hostile enemy (readability 3): a 5 x 3 hollow-deep V, hollow-dusk outline on
    the outside only, its outline's bottom row 3 px above the sprite's top opaque row."""
    px = img.load()
    y0 = top - 3 - 4                                                            # the V's top row
    v = [(-2, 0), (2, 0), (-1, 1), (1, 1), (0, 2)]
    ring = set()
    for x, y in v:
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                ring.add((x + dx, y + dy))
    ring -= set(v)
    ring -= {(-1, 0), (0, 0), (1, 0), (-1, -1), (0, -1), (1, -1), (0, 1)}       # the notch stays open
    for x, y in ring:
        px[cx + x, y0 + y] = DUSK
    for x, y in v:
        px[cx + x, y0 + y] = DEEP
    return img


def sliver(d, x, y, s):  # a dropped wild sliver
    P(d, [(x, y - 4 * s), (x + 3 * s, y), (x, y + 4 * s), (x - 3 * s, y)], AMBER)
    d.line([(x, y - 4 * s), (x + 3 * s, y), (x, y + 4 * s), (x - 3 * s, y), (x, y - 4 * s)], fill=DEEP)
    d.point([(x - s, y - s)], fill=LIGHT)


def ring(img, d, cx, cy, r, col=PINK, edge=PINKD, step=2):
    dither_shape(img, lambda m: m.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255), col=col, step=step)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=edge)


# key: (title, blurb, note under the header, [(label, sprite)] for B, sprite for A, panel-C kind)
def build():
    pe, nu = "husk-peeling", "husk-nutshell"
    shell = sprite(glowing)
    shell_m = stand_down(shell.copy(), 32, 29)
    bank_s = sprite(bank, 128, lined=False)
    fire = [sprite(fire_fn(44)), sprite(fire_fn(37, 3)), sprite(fire_fn(30, 5, True)), sprite(bare_core)]
    drawn = " This one is the game's own sheet (husk-%s.png), shown as it ships."
    concept = " The size in px is David's (#424), inside EN-01b's 36-44 px for a medium Husk."
    return {
        "peeling": ("Peeling", "light, 22 x 18 px: a curled flake, the swarmer", drawn % "peeling",
                    [("idle", frame(pe, 4)), ("wind-up, 450 ms: all pink", frame(pe, 7)), ("the lunge", frame(pe, 9)),
                     ("shell broken (8 poise)", frame(pe, 12))], frame(pe, 4), "lunge"),
        "nutshell": ("Nutshell", "heavy, 40 x 33 px: a shell with a shell inside it, crack it twice",
                     drawn % "nutshell",
                     [("idle", frame(nu, 4)), ("wind-up, 900 ms: all pink", frame(nu, 11)),
                      ("outer shell (30) broken: the inner one (20), regrows in 8 s", frame(nu, 15)),
                      ("both broken: the core is bare", frame(nu, 16))],
                     frame(nu, 4), "slam"),
        "storm-husk": ("Storm-Husk", "medium, 40 px (David, #424): air; it pulls you in and flings Peelings", concept,
                       [("spinning: the core cannot be hit", sprite(storm_fn(False))),
                        ("stopped to turn, 1,200 ms: the open window", sprite(storm_fn(True)))],
                       sprite(storm_fn(False)), "storm"),
        "cloud-husk": ("Cloud-Husk", "medium, a bank 64 px across (128 world px): water; it hides the room",
                       " The core's size (22 px) is David's (#424); the bank's is the text's (the data says twice that).",
                       [("the bank, the glint 600 ms before the Strike", sprite(bank_glint, 128, lined=False)),
                        ("shell broken: the fog blown away for 5 s", sprite(cloud_core))], bank_s, "cloud"),
        "fire-husk": ("Fire-Husk", "medium, 44 px shrinking (David, #424): fire; it bursts at 14 s if not broken",
                      concept,
                      [("it wakes", fire[0]), ("shrinking, faster", fire[1]), ("near 14 s", fire[2]),
                       ("after the Burst: a bare core", fire[3])], fire[0], "fire"),
        "glowing-shell": ("Glowing Shell", "24 px (David, #424): slow to anger; the light shows through its whole body",
                          " It has no spec yet: no weight, size or attack. The size, 24 px, is David's (#424).",
                          [("unstruck: not hostile, the stand-down mark over it", shell_m)], shell_m, "shell"),
    }


# ---- panel C: the ground shapes -----------------------------------------------------------------------

def panel_c(kind, spec, player):
    spr = spec[4]

    def canvas(W, Hh, s):
        img = floor(W, Hh, s, W // 2, Hh // 2)
        return img, ImageDraw.Draw(img)

    def put(img, sp, x, y, s=1, ft=53):
        sp = scaled(sp, s)
        img.alpha_composite(sp, (int(x - sp.width // 2), int(y - ft * s)))

    peel = frame("husk-peeling", 4)
    if kind == "lunge":
        s = 2
        img, d = canvas(400, 300, s)
        x0, y0 = 90, 150
        n = 44 * 2 * s                                                          # lungeSpeed 260 x 170 ms = 44 px
        for t in range(12 * s, n, 6 * s):                                       # the dotted 2 px line, from its centre
            R(d, x0 + t, y0 - s, x0 + t + 3 * s - 1, y0 + s - 1, PINK)
        R(d, x0 + n - s, y0 - 2 * s + s // 2, x0 + n + 2 * s - 1, y0 + s + s // 2 - 1, PINKD)   # the 3 x 3 end mark
        put(img, frame("husk-peeling", 7), x0, y0 + 8 * s, s)
        put(img, player, x0 + n + 40, y0 + 22 * s, s)
        note = ("Lunge: a dotted telegraph-pink line, 2 px wide, from its centre along the aim, with a dark-pink "
                "3 x 3 mark at the lunge's full reach (260 px/s for 170 ms = 44 px, 88 world px). It follows you for "
                "280 ms, then locks. As built in the game (readability 2).")
        return img, s, note
    if kind == "slam":
        s = 2
        img, d = canvas(480, 440, s)
        nx, ny = 180, 230
        cx, cy, r = nx + 12 * 2 * s, ny - 16 * s, 40 * 2 * s                    # slamRadiusPx 40, slamOffsetPx 12
        ring(img, d, cx, cy, r)
        put(img, frame("husk-nutshell", 11), nx, ny, s)
        put(img, player, cx + 96, cy + 70, s)
        note = ("Slam: a circle of 40 px (80 world px), its centre 12 px in front of the Nutshell: a dark-pink 1 px "
                "circle with a pink dither that fills in over the 900 ms wind-up. It follows you for 360 ms, then "
                "locks. 24 damage, the heaviest hit in the family. As built in the game (readability 2).")
        return img, s, note
    if kind == "storm":
        s = 2
        img, d = canvas(640, 640, s)
        cx, cy = 320, 320
        rr = 72 * 2 * s                                                         # the Draw: 72 px
        dither_shape(img, lambda m: m.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=255), col=DUSK, step=4)
        for w in (0, 1):
            dashed(d, cx, cy, rr - w, BELOW, 8, 8)
        for k in range(8):                                                      # inward chevrons at 8 compass points
            a = math.radians(k * 45)
            for j in (0, 1):
                r0 = rr - 26 - j * 16
                px_, py_ = cx + r0 * math.cos(a), cy + r0 * math.sin(a)
                for sgn in (-1, 1):                                             # the point toward the centre
                    b = a + sgn * math.radians(42)
                    d.line([(px_, py_), (px_ + 10 * math.cos(b), py_ + 10 * math.sin(b))], fill=BELOW, width=2)
        wr = 36 * 2 * s                                                         # the Whirl: 36 px, pink
        ring(img, d, cx, cy, wr)
        for a_deg in (200, 20):                                                 # the two Peelings it flings
            a = math.radians(a_deg)
            ex, ey = cx + 215 * math.cos(a), cy + 215 * math.sin(a)
            for t in range(110, 190, 12):
                d.line([(cx + t * math.cos(a), cy + t * math.sin(a)),
                        (cx + (t + 6) * math.cos(a), cy + (t + 6) * math.sin(a))], fill=BELOW, width=2)
            put(img, peel, ex, ey + 9 * s, s)
        put(img, spr, cx, cy + 19 * s, s)
        put(img, player, cx - 170, cy + 170, s)
        note = ("Overlaid; the Draw comes first, the Whirl straight after. Draw: a ring of 72 px (144 world px), NOT "
                "pink, it hurts nothing: a dashed hollow-below circle, a hollow-dusk dither filling over 1,000 ms, and "
                "inward chevrons while it pulls (700 ms, 40 px/s; the Kindled walks out at 100). When the pull ends "
                "it flings 2 Peelings outward (the dashed paths). Whirl: a ring of 36 px (72 world px) round itself, "
                "pink, 500 ms, 16 damage; then it stands open for 1,200 ms.")
        return img, s, note
    if kind == "cloud":
        s = 1
        img, d = canvas(600, 340, s)
        bx, by = 200, 210                                                       # the bank's foot
        gx, gy = bx + 10, by - 45                                               # the core inside it
        put(img, spr, bx, by, 1, 117)                                           # the fog, under the decals
        dashed(d, bx, by - 41, 128, BELOW)                                      # fogRadiusPx 64 in the proposed data
        beam(img, d, gx, gy, gx + 180, gy, 36)                                  # the Strike: a 90 px line
        d2 = ImageDraw.Draw(img)
        glint(d2, gx, gy)
        put(img, peel, bx - 30, by + 16)                                        # a Peeling hatched from the bank
        put(img, sprite(cloud_core), gx + 180, gy + 10)                         # where the core lands, in the open
        put(img, player, gx + 230, gy + 40)
        note = ("The bank is drawn 64 px across (128 world px), as the text says; the dashed circle is the proposed "
                "data's fogRadiusPx 64 (256 world px across), twice that: open. Inside it the glint (a 5 px husk-core "
                "plus, never white or pink) blinks for 600 ms, then the core darts out along a 90 px line (180 world "
                "px; pink for the last 400 ms, drawn over the fog; its width is drawn as the body's, radius 9, the "
                "spec gives none) and stands in the open for 900 ms. A Peeling hatches from the bank every 6 s, three "
                "alive at most.")
        return img, s, note
    if kind == "fire":
        s = 2
        img, d = canvas(600, 580, s)
        cx, cy = 280, 290
        br = 60 * 2 * s                                                         # the Burst: 60 px
        ring(img, d, cx, cy, br, step=4)
        sr = 40 * 2 * s                                                         # Scorch: 90 degrees, 40 px
        dither_shape(img, lambda m: m.pieslice([cx - sr, cy - sr, cx + sr, cy + sr], -45, 45, fill=255))
        d.arc([cx - sr, cy - sr, cx + sr, cy + sr], -45, 45, fill=PINKD)
        for a in (-45, 45):
            d.line([(cx, cy), (cx + sr * math.cos(math.radians(a)), cy + sr * math.sin(math.radians(a)))], fill=PINKD)
        put(img, spr, cx, cy + 20 * s, s)
        put(img, player, cx + 120, cy + 40, s)
        note = ("Overlaid, never at once. Scorch: a 90 degree cleave, 40 px reach (80 world px), pink, 600 ms, "
                "follows 300 ms then locks; 14 damage. Burst, once, if the shell (34) is unbroken at 14 s: a ring of "
                "60 px (120 world px) round it, pink, filling for 1,200 ms; 20 damage, then the core is open for "
                "900 ms. Not drawn: the 14 s clock ring (the spec says a ring fills slowly round it the whole fight; "
                "its look is not in readability 2b yet, and it may not be pink before the Burst's wind-up).")
        return img, s, note
    # the Glowing Shell: nothing on the ground is specified
    s = 2
    img, d = canvas(440, 300, s)
    put(img, spr, 110, 170, s)
    put(img, player, 210, 190, s)
    for x, y in ((320, 120), (350, 150), (316, 176), (352, 200)):
        sliver(d, x, y, s)
    note = ("No ground shape: the Glowing Shell has no attack in the spec. Settled and shown: unstruck it is not "
            "hostile (the stand-down mark, no poise bar), it can be lifted and carried out whole, and broken it "
            "drops 4 slivers of wild glass (right). It attacks only when struck or when you carry more than 20 "
            "wild glass; what that attack is, its weight, its poise and its size are not written, so no wind-up "
            "and no telegraph is drawn.")
    return img, s, note


# ---- composition ----------------------------------------------------------------------------------------

def make(key, spec):
    name, blurb, size_note, sprs, spr, kind = spec
    player = Image.open(ROOT / "art/anchors/kindled-ash-s-64.png").convert("RGBA")
    big = spr.width == 128
    if big:                                                                     # A: one ground line for both
        s, a_w, a_h = 3, 176, 132
        strip = Image.new("RGBA", (a_w, a_h), CLEAR)
        strip.alpha_composite(spr, (48, a_h - 10 - 117)); strip.alpha_composite(player, (-12, a_h - 10 - 53))
    else:
        s, a_w, a_h = 4, 96, 64
        strip = Image.new("RGBA", (a_w, a_h), CLEAR)
        strip.alpha_composite(player, (-8, 0)); strip.alpha_composite(spr, (32, 0))
    A = floor(a_w * s, a_h * s, s)
    A.alpha_composite(scaled(strip, s))
    crops = [crop(sp, 1) for _, sp in sprs]                                     # B: crops at one whole-number scale
    BH = 360
    gap = 6
    tot = sum(c.width for c in crops) + gap * (len(crops) - 1)
    BW = 340 if len(crops) == 1 else (520 if len(crops) == 2 else 640)
    sb = max(2, min(7, (BW - 20) // tot, (BH - 84) // max(c.height for c in crops)))
    pb = Image.new("RGBA", (BW, BH), LAV)
    pbd = ImageDraw.Draw(pb)
    x = (BW - tot * sb) // 2
    base = (BH - 58 + max(c.height for c in crops) * sb) // 2 + 4
    for (lab, _), c in zip(sprs, crops):
        pb.alpha_composite(scaled(c, sb), (x, base - c.height * sb))
        cell = (c.width + gap) * sb
        for j, ln in enumerate(textwrap.wrap(lab, max(10, cell // 6 - 1))[:4]):
            pbd.text((x, BH - 58 + 13 * j), ln, font=FONT, fill=DEEP)
        x += cell
    C, cs, note = panel_c(kind, spec, player)
    Cw, Ch = C.size
    top = 66
    lines = textwrap.wrap(note, max(60, Cw // 6 - 4))
    W = 24 + A.width + 16 + BW + 16 + Cw + 24
    Hh = top + max(A.height + 40, BH + 20, Ch + 24 + 14 * len(lines)) + 30
    page = Image.new("RGBA", (W, Hh), U.BG)
    d = ImageDraw.Draw(page)
    d.text((24, 12), f"{name}   (the Husks): {blurb}", font=FONT_B, fill=LIGHT)
    d.text((24, 36), "CONCEPT PICTURE, drawn by script to understand the spec and the lore. Not a shippable sheet; "
           "it is not the final sprite." + size_note, font=FONT, fill=DUSK)
    page.alpha_composite(A, (24, top))
    d.text((24, top + A.height + 4), f"A  game scale, {s}x: the Kindled (45 px) beside it; grid = one 32 px tile",
           font=FONT, fill=LIGHT)
    bx = 24 + A.width + 16
    page.alpha_composite(pb, (bx, top))
    d.text((bx, top + BH + 4), f"B  the read at a glance, {sb}x", font=FONT, fill=LIGHT)
    cx0 = bx + BW + 16
    page.alpha_composite(C, (cx0, top))
    d.text((cx0, top + Ch + 4), f"C  on the ground, {cs}x (1 px of spec = 2 world px)", font=FONT, fill=LIGHT)
    for i, line in enumerate(lines):
        d.text((cx0, top + Ch + 20 + 14 * i), line, font=FONT, fill=DUSK)
    page.convert("RGB").save(OUT / f"husks-{key}.png")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for k, spec in build().items():
        make(k, spec)
        print("wrote", OUT / f"husks-{k}.png")
