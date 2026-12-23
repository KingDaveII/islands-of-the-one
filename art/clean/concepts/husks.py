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
(game-design.md, The elite Husks and The rest of the Husks) and the EN-01b row of the Art file: the pale shell ramp (husk-shell,
hollow-lavender, hollow-dusk), a hollow-deep outline, and one husk-core light with its hollow-deep ring.
No shadows are drawn: a Husk's is the engine's (readability 2).

Sizes. Settled: the two sheets, and "medium Husks, 36-44 px" for the elites (EN-01b); the heights picked inside
that band (Storm 40, Fire 44 shrinking to 30), the Cloud-Husk's core (22 px) and the Glowing Shell's 24 px are
David's (#424, 2026-12-14: "ART is more or less right with the guesses, I approve"), no longer guesses. The Glowing
Shell has no size in the spec: 24 px is read off "the size you carry in both arms" (CV2-I01).
#466 (2026-12-20): the Fire-Husk's clock ring is drawn as readability 2b rules it; the Glowing Shell is drawn awake
with its Flare (a 40 px ring on itself, 800 ms); the Rind-Eel is drawn as Lore 18.7 has it (a flat ribbon, not
jointed): surfaced, submerged (the ripple), winding up, stranded, with its Lash (56 px). The Cloud-Husk's bank is
64 px across (radius 32, the data now says so too), so the dashed "data" circle is gone. The Rind-Eel's height and
length above the floor are NOT ruled (not in the spec; Lore 18.7 gives only "about three people long").
Not drawn: the Mourning Husk (it waits for Layer 8 and has no spec).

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


# ---- #466: the Fire-Husk's clock ring (readability 2b), the pink wind-up body, the Rind-Eel ------------

def clock_ring(t, size=64, cx=32.0, cy=31.0):
    """The Fire-Husk's 14 s clock ring as readability 2b rules it (world px, no alpha): 14 slots, one per second,
    clockwise from 12 o'clock, 2 px gaps; a 2 px band (radius 27-29, 28 px out from the centre 22 px above the
    feet) of which t seconds are filled in spark-ember; the last 3 slots are 4 px thick (radius 26-30) and fill in
    spark-amber; unfilled slots are hollow-below; a 1 px hollow-deep outline on both sides."""
    img = Image.new("RGBA", (size, size), CLEAR)
    px = img.load()
    seg = 2 * math.pi / 14
    fill_to = min(t, 14) / 14 * 2 * math.pi
    for y in range(size):
        for x in range(size):
            dx, dy = x + 0.5 - cx, y + 0.5 - cy
            r = math.hypot(dx, dy)
            if not 25 <= r < 31:
                continue
            ang = math.atan2(dx, -dy) % (2 * math.pi)
            i = int(ang / seg)
            off = ang - i * seg
            if off < 1.0 / r or off > seg - 1.0 / r:
                continue
            thick = i >= 11
            lo, hi = (26, 30) if thick else (27, 29)
            if not lo <= r < hi:
                continue
            px[x, y] = (AMBER if thick else EMBER) if ang < fill_to else BELOW
    return outline(img)


def pink(img):
    """The wind-up body: the whole sprite telegraph pink (dark pink in the shade), as the Peeling's and the
    Nutshell's wind-up frames are (readability 2, Telegraphs). The core stays husk-core."""
    img = img.copy()
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            c = px[x, y]
            if c[3] == 0 or c in (DEEP, CORE):
                continue
            px[x, y] = PINKD if c in (DUSK, BELOW, EMBER) else PINK
    return img


def rind_path(t):
    return 32 + 7 * math.sin(t * 3.4), 53 - 36 * t


def rind_surfaced(d, img):
    """The Rind-Eel up out of its crack (Lore 18.7): a FLAT RIBBON of mottled grey rind, not jointed and not
    plated: fine cross-creases like a pressed ribbon, a frilled edge, a dim light down its middle. Only the part
    above the floor is drawn; its whole length (about three people) is not ruled."""
    L(d, [(21, 53), (26, 51), (30, 53), (35, 51), (40, 53), (44, 52)], BELOW)   # the crack it rises from
    rng = random.Random(3)
    n = 120
    for k in range(n + 1):
        t = k / n
        x, y = rind_path(t)
        w = 3.6 - 1.4 * t
        lit = (k // 7) % 3 != 2                                                 # mottled: pale and grey patches
        E(d, x - w, y - 1.6, x + w, y + 1.6, SHELL if lit else LAV)
    for k in range(0, n, 4):                                                    # the frilled edge
        t = k / n
        x, y = rind_path(t)
        w = 3.6 - 1.4 * t
        d.point([(x - w - 1, y), (x + w + 1, y + 1)], fill=SHELL if k % 8 else LAV)
    for k in range(3, n, 5):                                                    # the cross-creases
        t = k / n
        x, y = rind_path(t)
        w = 3.6 - 1.4 * t
        L(d, [(x - w + 1, y), (x + w - 1, y)], DUSK)
    for k in range(2, n - 6, 3):                                                # the dim light down its middle
        x, y = rind_path(k / n)
        d.point([(x, y)], fill=CORE if k % 6 == 2 else LIGHT)
    x, y = rind_path(1.0)
    E(d, x - 2, y - 2, x + 2, y + 1, SHELL)
    d.point([(x, y - 1)], fill=CORE)


def rind_submerged(d, img):
    """Submerged: untargetable and harmless; not drawn except as a faint ripple of its light at the crack."""
    L(d, [(21, 53), (26, 51), (30, 53), (35, 51), (40, 53), (44, 52)], BELOW)
    for rx, ry, c in ((9, 3, DUSK), (15, 5, BELOW)):                            # two broken rings, no fill
        for k in range(20):
            if k % 3 == 2:
                continue
            a = 2 * math.pi * k / 20
            d.point([(33 + rx * math.cos(a), 52 + ry * math.sin(a))], fill=c)
    for x, y in ((29, 51), (35, 52), (32, 50)):
        d.point([(x, y)], fill=CORE)


def rind_stranded(d, img):
    """Hooked out of its crack (more than 24 px from it): lying out on the floor, no crack under it, it cannot sink."""
    n = 120
    for k in range(n + 1):
        t = k / n
        x, y = 8 + 48 * t, 44 + 4 * math.sin(t * 6.0)
        w = 3.0
        E(d, x - 1.6, y - w, x + 1.6, y + w, SHELL if (k // 7) % 3 != 2 else LAV)
    for k in range(3, n, 5):
        t = k / n
        x, y = 8 + 48 * t, 44 + 4 * math.sin(t * 6.0)
        L(d, [(x, y - 2), (x, y + 2)], DUSK)
    for k in range(2, n, 3):
        t = k / n
        d.point([(8 + 48 * t, 44 + 4 * math.sin(t * 6.0))], fill=CORE if k % 6 == 2 else LIGHT)
    for k in range(0, n, 4):
        t = k / n
        x, y = 8 + 48 * t, 44 + 4 * math.sin(t * 6.0)
        d.point([(x, y - 4), (x + 1, y + 4)], fill=SHELL)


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
    ringed = []
    for im, t in zip(fire[:3], (0.5, 7.5, 12.2)):                               # the clock ring, as 2b rules it
        im = im.copy()
        im.alpha_composite(clock_ring(t))
        ringed.append(im)
    shell_awake = sprite(glowing)                                               # the mark is gone: it is awake
    rind = sprite(rind_surfaced)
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
        "cloud-husk": ("Cloud-Husk", "medium, a bank 64 px across (radius 32; 128 world px): water; it hides the room",
                       " The core's size (22 px) is David's (#424); the bank's, 64 px across, is the text's and the data's.",
                       [("the bank, the glint 600 ms before the Strike", sprite(bank_glint, 128, lined=False)),
                        ("shell broken: the fog blown away for 5 s", sprite(cloud_core))], bank_s, "cloud"),
        "fire-husk": ("Fire-Husk", "medium, 44 px shrinking (David, #424): fire; it bursts at 14 s if not broken",
                      concept,
                      [("it wakes (0.5 s): the ring is nearly empty", ringed[0]),
                       ("7.5 s: half the ring is filled", ringed[1]),
                       ("12.2 s: the last 3 s are the thick amber slots", ringed[2]),
                       ("shell broken or Burst done: no ring", fire[3])], fire[0], "fire"),
        "glowing-shell": ("Glowing Shell", "24 px (David, #424): slow to anger; the light shows through its whole body",
                          " Its spec is in game-design.md (medium, one Flare). The size, 24 px, is David's (#424).",
                          [("asleep: not hostile, the stand-down mark over it", shell_m),
                           ("awake (struck, or you carry over 20 glass): no mark", shell_awake),
                           ("Flare wind-up, 800 ms: the body pink", pink(shell_awake))], shell_m, "shell"),
        "rind-eel": ("Rind-Eel", "light: a flat ribbon of mottled rind that ambushes from a crack (Lore 18.7)",
                     " Its height above the floor and its length are not ruled; the ribbon is not jointed and not plated.",
                     [("submerged: only a ripple of its light", sprite(rind_submerged)),
                      ("surfaced: visible, hittable", rind),
                      ("Lash wind-up, 450 ms: the body pink", pink(rind)),
                      ("hooked out of its crack: it cannot sink", sprite(rind_stranded))], rind, "rind"),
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
        R(d, x0, y0 - s, x0 + n - 1, y0 + s - 1, PINK)                          # the solid 2 px line, from its centre
        R(d, x0 + n - s, y0 - 2 * s + s // 2, x0 + n + 2 * s - 1, y0 + s + s // 2 - 1, PINKD)   # the 3 x 3 end mark
        put(img, frame("husk-peeling", 7), x0, y0 + 8 * s, s)
        put(img, player, x0 + n + 40, y0 + 22 * s, s)
        note = ("Lunge: a solid telegraph-pink line, 2 px wide, from its centre along the aim, with a dark-pink "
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
        beam(img, d, gx, gy, gx + 180, gy, 36)                                  # the Strike: a 90 px line
        d2 = ImageDraw.Draw(img)
        glint(d2, gx, gy)
        put(img, peel, bx - 30, by + 16)                                        # a Peeling hatched from the bank
        put(img, sprite(cloud_core), gx + 180, gy + 10)                         # where the core lands, in the open
        put(img, player, gx + 230, gy + 40)
        note = ("The bank is drawn 64 px across (radius 32, fogRadiusPx 32; 128 world px across), as the text and the "
                "data say. Inside it the glint (a 5 px husk-core "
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
        ringimg = scaled(clock_ring(12.2), s)                                   # the clock ring, over the sprite
        img.alpha_composite(ringimg, (cx - ringimg.width // 2, cy + 20 * s - 53 * s + (31 - 32) * s))
        put(img, player, cx + 120, cy + 40, s)
        note = ("Overlaid, never at once. Scorch: a 90 degree cleave, 40 px reach (80 world px), pink, 600 ms, "
                "follows 300 ms then locks; 14 damage. Burst, once, if the shell (34) is unbroken at 14 s: a ring of "
                "60 px (120 world px) round it, pink, filling for 1,200 ms; 20 damage, then the core is open for "
                "900 ms. The 14 s clock ring (at 12.2 s here, over the sprite): "
                "28 px out from a point 22 px above its feet (56 world px across, under a quarter of the Burst's 240), 14 "
                "one-second slots filling clockwise from 12 o'clock in spark-ember, the last 3 slots 4 px thick and "
                "filling in spark-amber, unfilled slots hollow-below. Never pink, never white, never the dodge glow.")
        return img, s, note
    if kind == "rind":
        s = 2
        img, d = canvas(620, 300, s)
        x0, y0 = 80, 170                                                        # the crack
        rr = 24 * 2 * s                                                         # a hook beyond 24 px strands it
        dashed(d, x0, y0, rr, BELOW, 8, 8)
        beam(img, d, x0, y0, x0 + 56 * 2 * s, y0, 20 * s)                       # the Lash: 56 px long, 10 px wide (#513)
        d2 = ImageDraw.Draw(img)
        put(img, sprite(rind_submerged), 90, 250, s)
        put(img, spr, x0, y0 + 10 * s, s)
        put(img, player, x0 + 56 * 2 * s + 50, y0 + 22 * s, s)
        put(img, sprite(rind_stranded), 380, 250, s)
        note = ("Lash: a straight line of 56 px (112 world px) from the crack, 450 ms, pink (dark-pink edge, dither "
                "filling), follows 280 ms then locks; 10 damage. It is 10 px (20 world px) wide, as ruled in #513 "
                "after the Ophan's beam (ophan.beam.widthPx 10) and the Cherub's Eagle line (cherub.eagle.widthPx 10), "
                "both proposed in game-design.md's Choir tuning block. The dashed circle is the 24 px a hook must pull it out of (the circle is mine, a concept "
                "aid, not a decal). Below: submerged (the ripple at the crack, nothing to hit) and stranded, out of "
                "its crack, lying flat on the floor, it Lashes every 1,800 ms until it dies. Whole length: about "
                "three people (Lore 18.7), not ruled here.")
        return img, s, note
    if kind == "shell":
        s = 2
        img, d = canvas(520, 380, s)
        cx, cy = 190, 190
        ring(img, d, cx, cy, 40 * 2 * s, step=4)                                # the Flare: 40 px round itself
        put(img, spr, cx, cy + 12 * s, s)
        put(img, player, 430, 300, s)
        for x, y in ((450, 60), (480, 95), (446, 120), (482, 150)):
            sliver(d, x, y, s)
        note = ("Awake and winding up: the Flare, a ring of 40 px (80 world px) centred on the Shell itself, 800 ms, "
                "pink (dark-pink edge, dither filling; it does not track, so it never turns), 120 ms active, 10 "
                "damage. The sprite here is the awake one (no stand-down mark); the pink body is the third state in "
                "B. Dodging means leaving the ring or passing through it at the right moment. Broken, it drops 4 "
                "slivers of wild glass (right). The 24 px size is David's (#424).")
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
