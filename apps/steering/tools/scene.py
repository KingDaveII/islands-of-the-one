"""The steering app's ground: the edge of an island, sand, and the foggy Hollow beyond it.

    python3 apps/steering/tools/scene.py [preview.svg]

writes `apps/steering/src/client/scene.svg`, the markup the client's build puts into every page
(vite.config.ts), with its motion in data attributes (played by src/client/ground.ts), and
`scene.css` beside it, the scene's colours; and, if a path is given, a standalone preview with
the colours written in.

The picture is 960 x 540 units, drawn with rectangles and five two-unit dithers only. In the
app's markup no colour is written: each colour is a class (`l`, `v`, `d`, `b`, `k`, `s`, `f`,
`a`, `g`, and `pl`, `pv`, `pd`, `pf`, `pb` for the dithers, which scene.css gives their tokens),
and each layer is one path per colour, so the page holds a few dozen elements, not two thousand
rectangles. What moves: the four fog layers
(`fog-a` to `fog-d`, each drawn at x 0 to 960, wrapped, and drawn again 960 units on, so that
sliding one width left loops without a seam), three groups of shards (`hang1` to `hang3`), one
grain (`fall`) and one glint (`glint`). The fog's second copy is drawn out, not a `<use>`: the
page's CSS does not reach into a `<use>` copy, which would paint it black.

Change this script and rerun it rather than editing the output by hand. It is deterministic
(seeded), so a rerun without a change writes the same bytes.
"""

import math
import random
import sys
from pathlib import Path

random.seed(11)
W, H = 960, 540
CLIENT = Path(__file__).resolve().parent.parent / 'src' / 'client'
OUT, CSS_OUT = CLIENT / 'scene.svg', CLIENT / 'scene.css'

# The palette (docs/design-system/tokens.json), by the class the app's CSS gives each colour.
COLOURS = {
    'l': '#f4efe6',  # hollow-light
    'v': '#d9d2e9',  # hollow-lavender
    'd': '#a99fc4',  # hollow-dusk
    'b': '#5b5478',  # hollow-below
    'k': '#2a2540',  # hollow-deep
    's': '#e3c29e',  # sleeper-soil
    'f': '#c98f78',  # sleeper-flesh
    'a': '#f2b65a',  # spark-amber
    'g': '#ffe7a3',  # spark-glow
}
# The five dithers: every other unit of one colour, the rest left clear (drawn by dither_rows).
PATTERNS = {'pl': 'l', 'pv': 'v', 'pd': 'd', 'pf': 'f', 'pb': 'b'}
L, V, D, B, K, S, F, A, G = COLOURS
PL, PV, PD, PF, PB = PATTERNS


class Layer:
    """Rectangles in drawing order, kept as runs of one fill so a run becomes one path.

    A rectangle joins the latest earlier run of its fill when nothing drawn since overlaps it, so
    what is painted over what stays exactly as drawn.
    """

    def __init__(self):
        self.runs = []  # [fill, [(x, y, w, h), ...]]

    def r(self, x, y, w, h, fill):
        x, y, w, h = int(x), int(y), int(w), int(h)
        if w <= 0 or h <= 0:
            return
        new = (x, y, w, h)
        for run in reversed(self.runs):
            if run[0] == fill:
                run[1].append(new)
                return
            if any(overlap(new, o) for o in run[1]):
                break
        self.runs.append([fill, [new]])

    def wrapped(self, x, y, w, h, fill):
        """A fog rectangle folded into 0..960, so two copies 960 apart loop without a seam."""
        x, w = int(x), int(w)
        if w >= W:
            self.r(0, y, W, h, fill)
            return
        x %= W
        self.r(x, y, min(w, W - x), h, fill)
        if x + w > W:
            self.r(0, y, x + w - W, h, fill)

    def svg(self, mode):
        out = []
        for fill, rects in self.runs:
            if fill in PATTERNS:
                d = ''.join(dither_rows(*rect) for rect in rects)
                out.append(f'<path {paint(fill, mode)} fill="none" stroke-width="1" stroke-dasharray="1 1" d="{d}"/>')
            else:
                d = ''.join(f'M{x} {y}h{w}v{h}h{-w}z' for x, y, w, h in rects)
                out.append(f'<path {paint(fill, mode)} d="{d}"/>')
        return ''.join(out)


def dither_rows(x, y, w, h):
    """A dithered rectangle: every unit whose x + y is even, one dashed line per row.

    Not a <pattern>: a browser draws a pattern's tile once and resamples it, so at any scale but a
    whole number of pixels per unit the dither blurs into colours outside the palette. A dashed
    line is geometry, so `crispEdges` keeps every unit a hard block of one colour at any scale.
    """
    out = []
    for row in range(y, y + h):
        start = x if (x + row) % 2 == 0 else x + 1
        if start < x + w:
            out.append(f'M{start} {row}.5h{x + w - start}')
    return ''.join(out)


def overlap(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah


def paint(fill, mode):
    """The colour of a run: a class in the app (scene.css gives it its token), a value in the preview."""
    if fill in PATTERNS:
        return f'stroke="{COLOURS[PATTERNS[fill]]}"' if mode == 'preview' else f'class="{fill}"'
    return f'fill="{COLOURS[fill]}"' if mode == 'preview' else f'class="{fill}"'


def rect(x, y, w, h, fill, mode, cls, extra):
    """One rectangle of its own: the pieces that move or blink by themselves."""
    classes = ' '.join(c for c in [cls, '' if mode == 'preview' else fill] if c)
    colour = f' fill="{COLOURS[fill]}"' if mode == 'preview' else ''
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}"{colour} class="{classes}" {extra}/>'


# --- the drawing --------------------------------------------------------------------------------

def cloud(layer, cx, y, w, h, c, under):
    """A lumpy bank: three flattened ellipses, one row per two units, a dithered underside."""
    lumps = [(cx - w * 0.22, w * 0.30, h * 0.85), (cx + w * 0.05, w * 0.34, h), (cx + w * 0.28, w * 0.24, h * 0.7)]
    rows = int(h // 2)
    last = None
    for i in range(rows):
        yy = i * 2
        lo, hi = 1e9, -1e9
        for lx, lw, lh in lumps:
            top = h - lh
            if yy < top:
                continue
            t = (yy - top) / lh  # 0 at the lump's top, 1 at its base
            half = lw * math.sqrt(max(0, 1 - (1 - t) ** 2)) * 1.6
            lo, hi = min(lo, lx - half), max(hi, lx + half)
        if hi < lo:
            continue
        lo, hi = round(lo / 2) * 2, round(hi / 2) * 2
        layer.wrapped(lo, y + yy, hi - lo, 2, c)
        last = (lo, hi)
    lo, hi = last
    layer.wrapped(lo + 6, y + rows * 2, hi - lo - 14, 2, c)
    if under:
        layer.wrapped(lo + 2, y + rows * 2 - 2, hi - lo - 4, 2, under)
        layer.wrapped(lo + 8, y + rows * 2, hi - lo - 18, 2, under)


def fog(items):
    """A fog layer, every rectangle of it twice: at x 0 to 960 and 960 units on."""
    layer = Layer()
    for it in items:
        cloud(layer, *it)
    for run in layer.runs:
        run[1] += [(x + W, y, w, h) for x, y, w, h in run[1]]
    return layer


def shard(x, y, w, body=D, top=V, tip=B):
    """A shard hanging in the Hollow: a lit top, a body narrowing in steps, a dark tip."""
    layer = Layer()
    layer.r(x, y, w, 2, top)
    n, ww = 0, w
    while ww > 4:
        n += 1
        cut = random.choice([2, 2, 4])
        x += cut
        ww -= cut * 2 + random.choice([0, 0, 2])
        layer.r(x, y + n * 2, ww, 2, body)
        if n % 3 == 0:
            layer.r(x + 2, y + n * 2, max(2, ww // 3), 2, top)
    layer.r(x + ww // 2, y + n * 2 + 2, 2, 4, tip)
    layer.r(x + ww // 2 - 4, y + n * 2 + 2, 2, 2, body)
    return layer


# The Hollow: the pale sky, lavender bands with dithered edges, two thin dusk lines.
sky = Layer()
sky.r(0, 0, W, H, L)
for y, h in [(60, 26), (150, 12), (244, 46), (352, 64)]:
    sky.r(0, y - 4, W, 4, PV)
    sky.r(0, y, W, h, V)
    sky.r(0, y + h, W, 4, PV)
for y in [206, 330]:
    sky.r(0, y, W, 2, D)
    sky.r(0, y + 2, W, 2, PD)

fog_a = fog([(90, 34, 150, 20, V, None), (330, 104, 120, 16, V, None), (560, 22, 190, 24, V, None),
                   (820, 112, 130, 16, V, None), (200, 176, 170, 20, L, PV), (690, 196, 140, 18, L, PV),
                   (460, 70, 110, 14, L, PV), (40, 120, 90, 12, V, None)])
# Five small shards in the distance (each bobs on its own), behind the nearer fog.
far_shards = [shard(668, 112, 58), shard(712, 150, 18), shard(846, 186, 34), shard(470, 84, 26), shard(150, 140, 22)]
fog_b = fog([(120, 262, 210, 26, L, PV), (430, 292, 150, 20, L, PV), (660, 266, 240, 28, L, PV),
                   (880, 300, 120, 18, L, PV), (280, 330, 130, 16, V, PD), (560, 340, 100, 14, V, PD)])
# One nearer shard, in dusk so dark text still reads on it, with sand caught on its top.
near = shard(742, 286, 96, body=D, top=S, tip=B)
near.r(760, 284, 18, 2, S)
near.r(800, 284, 10, 2, S)
fog_c = fog([(60, 396, 260, 26, L, PV), (360, 408, 190, 22, L, PV), (640, 392, 280, 28, L, PV),
                   (900, 414, 130, 18, L, PV)])

# The island: a sand plain whose shore runs from the upper left down to the lower right in one
# curve; a rim of rock, a shadow, and a face lost in fog follow the same curve.
Y0 = 196


def coast(y):
    t = max(0.0, (y - Y0) / (H - Y0))
    return -40 + 1100 * math.sqrt(t) + 10 * math.sin(y / 9.0) + 6 * math.sin(y / 3.7)


def e(y):
    return round(coast(y) / 2) * 2


island = Layer()
for y in range(Y0, H, 2):
    x0 = e(y)
    if x0 <= 0 and e(y + 6) + 8 <= 0:
        continue
    rim = max(x0 + 8, e(y + 6) + 8)
    sh = max(rim + 4, e(y + 10) + 12)
    f1 = max(sh + 10, e(y + 16) + 22)
    f2 = max(f1 + 10, e(y + 22) + 32)
    island.r(0, y, x0, 2, S)
    edge = max(0, e(y - 4) - 8)
    island.r(edge, y, x0 - edge, 2, PF)
    island.r(max(0, x0), y, rim - max(0, x0), 2, B)
    island.r(rim, y, sh - rim, 2, K)
    island.r(sh, y, f1 - sh, 2, PB)
    island.r(f1, y, f2 - f1, 2, PD)
    if (y // 2) % 4 == 0:
        island.r(max(0, x0) + 2, y, min(6, rim - max(0, x0) - 2), 2, D)


def onsand(x, y):
    return y > Y0 + 8 and x < coast(y) - 14


# Dunes: dithered shade under long low crests, a dithered light along each crest.
sand = Layer()
for cx, cy, w, h in [(120, 318, 200, 12), (300, 392, 280, 16), (110, 456, 220, 14), (520, 470, 260, 14),
                     (340, 516, 300, 12), (700, 522, 180, 10)]:
    for i in range(0, h, 2):
        half = w / 2 * math.sqrt(max(0, 1 - (i / h) ** 2))
        lo = max(0, round((cx - half) / 2) * 2)
        hi = min(round((cx + half) / 2) * 2, e(cy + i) - 16)
        sand.r(lo, cy + i, hi - lo, 2, PF)
    sand.r(max(0, cx - w / 2 + 30), cy - 2, min(w - 70, e(cy) - 30 - max(0, cx - w / 2 + 30)), 2, PL)
n = 0
while n < 110:  # ripples
    y = random.randrange(Y0 + 10, H - 2, 2)
    x = random.randrange(0, 940, 2)
    w = random.choice([6, 8, 10, 14, 18])
    if onsand(x + w, y):
        sand.r(x, y, w, 1, F)
        n += 1
n = 0
while n < 140:  # specks
    y = random.randrange(Y0 + 10, H - 1)
    x = random.randrange(0, 950)
    if onsand(x + 2, y):
        sand.r(x, y, random.choice([1, 2]), 1, random.choice([F, F, L, B]))
        n += 1
for x, y, w in [(96, 360, 8), (248, 424, 6), (404, 452, 10), (520, 504, 6), (60, 474, 6), (680, 524, 8),
                (300, 508, 6), (170, 296, 6), (596, 444, 8)]:  # stones
    if onsand(x + w, y):
        sand.r(x, y, w, 4, B)
        sand.r(x + 2, y - 2, w - 4, 2, B)
        sand.r(x + 2, y, w // 2, 2, D)
        sand.r(x + 2, y + 4, w, 2, PF)
# Sparkglass; the two marked catch the light now and then (`glint`), the others keep a highlight.
glints = []
for x, y, lit in [(132, 404, True), (420, 494, False), (600, 512, False), (236, 476, False), (66, 312, False),
                  (470, 414, True)]:
    if onsand(x + 8, y):
        sand.r(x, y + 2, 6, 8, A)
        sand.r(x + 2, y, 2, 2, A)
        sand.r(x + 2, y + 10, 2, 2, K)
        sand.r(x + 6, y + 10, 6, 2, PF)
        if lit:
            glints.append((x, y + 2))
        else:
            sand.r(x, y + 2, 2, 4, G)
assert len(glints) == 2, glints
# Five spots on the rim where a grain rests, then tips off and falls in an arc into the fog, one
# after another. The shore runs shallow (it moves right 1.6 to 5 units for each unit down), so a
# grain dropped straight down would land on sand of its own colour at once: it goes out over the
# face as it falls, and every step of its path is off the sand.
FALL_STEPS = 16


def fall_path(k):
    return 4 * k, round(k * k / 10)  # 64 units out, 26 down


grains = [(e(y) + 2, y) for y in [290, 306, 354, 402, 426]]
for gx, gy in grains:
    for k in range(2, FALL_STEPS + 1):
        dx, dy = fall_path(k)
        assert gx + dx > coast(gy + dy) + 2 and gx + dx + 2 < W, (gx, gy, k)

fog_d = fog([(e(236) + 60, 226, 170, 18, L, PV), (e(300) + 90, 290, 210, 24, L, PV),
                   (e(380) + 110, 372, 240, 28, V, PD), (e(450) + 60, 446, 220, 26, L, PV),
                   (e(510) + 40, 504, 200, 22, V, PD)])


# --- the motion ---------------------------------------------------------------------------------
#
# Stepped in whole units (one unit is one pixel of the picture), by `transform` and `visibility`
# only, and written into the markup for src/client/ground.ts to play (the format is read by
# src/shared/ground-motion.ts): `data-period` (ms) and `data-phase` (ms ahead), then either
# `data-steps="N dx dy"` (N even steps, the i-th at translate(i*dx, i*dy)) or `data-frames`,
# "at dx dy [v|h]" frames separated by ";", each held until the next.
#
# Not CSS animations: Chrome hands a transform animation of an SVG part to the compositor, which
# draws that part and everything over it at fractional pixel offsets and blurs the pixels into
# colours outside the palette, and it services every CSS animation each frame. A script that
# sets the attribute at each step costs only the steps and keeps every pixel hard.

FOGS = [('fog-a', 300), ('fog-b', 190), ('fog-c', 120), ('fog-d', 80)]  # seconds per loop
# The shards bob by two units in three groups, each on its own beat: (members, period s, phase s).
HANGS = [([0, 3], 3.2, 0), ([1, 2, 4], 4.4, 1.6), (['near'], 5.6, 2.6)]
FALL_S = 12  # one grain after another: 12 s for the five
GLINT_S = 13  # each of the two pieces of sparkglass glints once in 13 s


def ms(seconds):
    return round(seconds * 1000)


def frames(items):
    return ';'.join(' '.join(str(v) for v in item) for item in items)


def fog_motion(sec):
    return f'data-period="{ms(sec)}" data-steps="{W // 2} -2 0"'


def hang_motion(period, phase):
    return f'data-period="{ms(period)}" data-phase="{ms(phase)}" data-frames="{frames([(0, 0, 0), (ms(period / 2), 0, 2)])}"'


def fall_motion():
    """Each grain in turn: rests on the rim, falls along its path one step at a time, is gone."""
    gx, gy = grains[0]
    seg = FALL_S / len(grains)
    out = []
    for i, (x, y) in enumerate(grains):
        dx, dy, t = x - gx, y - gy, i * seg
        out.append((ms(t), dx, dy, 'v'))
        for k in range(1, FALL_STEPS + 1):
            fx, fy = fall_path(k)
            out.append((ms(t + seg * (0.3 + 0.5 * k / FALL_STEPS)), dx + fx, dy + fy))
        fx, fy = fall_path(FALL_STEPS)
        out.append((ms(t + seg * 0.85), dx + fx, dy + fy, 'h'))
    return f'data-period="{ms(FALL_S)}" data-frames="{frames(out)}"'


def glint_motion():
    """Hidden but for a moment over each piece in turn: the piece's highlight lights."""
    (ax, ay), (bx, by) = glints
    dx, dy = bx - ax, by - ay
    t = ms(GLINT_S)
    return (f'data-period="{t}" data-frames="'
            f'{frames([(0, 0, 0, "h"), (t * 30 // 100, 0, 0, "v"), (t * 33 // 100, 0, 0, "h"), (t * 70 // 100, dx, dy, "v"), (t * 73 // 100, dx, dy, "h")])}"')


TOKENS = {'l': 'hollow-light', 'v': 'hollow-lavender', 'd': 'hollow-dusk', 'b': 'hollow-below',
          'k': 'hollow-deep', 's': 'sleeper-soil', 'f': 'sleeper-flesh', 'a': 'spark-amber', 'g': 'spark-glow'}


def css():
    rules = [f'.ground .{c}{{fill:var(--{t})}}' for c, t in TOKENS.items()]
    rules += [f'.ground .{p}{{stroke:var(--{TOKENS[c]})}}' for p, c in PATTERNS.items()]
    return '\n'.join(rules)


# --- the output ---------------------------------------------------------------------------------

def scene(mode):
    def fog_layer(cls, layer):
        sec = dict(FOGS)[cls]
        return f'<g class="fog {cls}" {fog_motion(sec)}>{layer.svg(mode)}</g>'

    shards = {**dict(enumerate(far_shards)), 'near': near}

    def hang(i, members):
        _, period, phase = HANGS[i]
        return (f'<g class="hang hang{i + 1}" {hang_motion(period, phase)}>'
                + ''.join(shards[m].svg(mode) for m in members) + '</g>')

    (gx, gy), (lx, ly) = grains[0], glints[0]
    return [
        # still: the Hollow
        sky.svg(mode),
        # moving: the far fog and the shards
        fog_layer('fog-a', fog_a) + hang(0, HANGS[0][0]) + hang(1, HANGS[1][0]) + fog_layer('fog-b', fog_b)
        + hang(2, HANGS[2][0]) + fog_layer('fog-c', fog_c),
        # still: the island
        island.svg(mode) + sand.svg(mode),
        # moving: the glint, the grain, the near fog
        rect(lx, ly, 2, 4, G, mode, 'glint', f'visibility="hidden" {glint_motion()}')
        + rect(gx, gy, 2, 2, S, mode, 'fall', fall_motion()) + fog_layer('fog-d', fog_d),
    ]


HEAD = 'The ground, drawn by apps/steering/tools/scene.py: change that and rerun it, do not edit this.'
ATTRS = (f'viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" '
         'focusable="false"')
LAYERS = ['still', 'moving', 'still', 'moving']
body = ''.join(f'<svg class="{kind}" {ATTRS}>{b}</svg>' for kind, b in zip(LAYERS, scene('app')))
OUT.write_text(f'<!-- {HEAD} -->\n<div class="ground" aria-hidden="true">{body}</div>\n')
CSS_OUT.write_text(f'/* {HEAD} Its colours, by token. */\n{css()}\n')
if len(sys.argv) > 1:
    Path(sys.argv[1]).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W * 2}" height="{H * 2}" {ATTRS}>{"".join(scene("preview"))}</svg>\n'
    )
print(f'{OUT.name}: {len(body)} bytes, {body.count("<path") + body.count("<rect")} elements')
