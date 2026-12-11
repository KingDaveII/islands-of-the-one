"""ART #277: the hand-drawn lie_down S frames 1 and 2 of kindled-ash-sheathed (no generations).

The generator's S frames 1 and 2 (sit_lie.py) drew the body from the feet end, reading as sitting with the
cloak spread. These two are drawn here, pixel by pixel, in the sheet's own colours: the body lying along the
cell's vertical, the head up (towards the post), the feet towards the viewer, soles on the cell's row 63 (row 53 of the
64 x 64 canvas that sits at y 10; #292 moved the drawing down 10 rows, it had been drawn on cell row 53 and floated).

    lie_down S 1 = halfway down: head and shoulders still raised and a little forward, eyes open, the near
                   hand propping at the side, left knee drawn up (shorter leg)
    lie_down S 2 = lying: head back, eyes shut, arms by the sides, both legs straight, held

Frame 0 stays sit_lie.py's. Rerun sit_lie.py first if its inputs change (it writes frames 0..2), then this.

    python3 art/clean/kindled-ash-sheathed/_scripts/lie_south.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "art/clean/kindled-ash-sheathed/lie_down/south"
C = {"o": "#1c2147", "d": "#2a2540", "h": "#4a4e57", "t": "#7d8794", "p": "#5b5478", "s": "#8c7f6e",
     "k": "#5e5448", "w": "#e8e2d6", "a": "#d8b24a", "b": "#a8743a"}
CX = 48
DROP = 10  # the drawing's coordinates are the canvas's (soles row 53); the cell's soles row is 63
N4 = ((1, 0), (-1, 0), (0, 1), (0, -1))


class Canvas:
    def __init__(self):
        self.g = {}

    def put(self, x, y, c):
        self.g[(x, y)] = c

    def part(self, spans, fill, outline="o"):
        """spans: {y: (x0, x1)} inclusive, x relative to CX. Paints a 1 px outline round it, then the fill."""
        cells = {(CX + x, y) for y, (a, b) in spans.items() for x in range(a, b + 1)}
        for (x, y) in cells:
            for dx, dy in N4:
                if (x + dx, y + dy) not in cells:
                    self.g[(x + dx, y + dy)] = outline
        for c in cells:
            self.g[c] = fill

    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.g[(CX + x, y)] = c

    def px(self, pts, c):
        for x, y in pts:
            self.g[(CX + x, y)] = c

    def save(self, path):
        im = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
        for (x, y), k in self.g.items():
            h = C[k]
            im.putpixel((x, y + DROP), tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,))
        assert im.getbbox()[3] == 64, im.getbbox()
        im.save(path)


def head(cv, top, eyes_open, tilt):
    """A hood 16 wide, 15 tall from row `top`; the face an oval in it. tilt shifts the face down a row (chin lifted)."""
    spans = {}
    for i in range(13):
        y = top + i
        w = [4, 6, 7, 7, 8, 8, 8, 8, 8, 7, 7, 6, 5][i]
        spans[y] = (-w, w - 1)
    cv.part(spans, "h")
    # hood shadow along the inside of the rim
    cv.px([(-5, top + 2), (-4, top + 1), (3, top + 1), (4, top + 2)], "d")
    for y in range(top + 3, top + 10):
        cv.px([(-6, y), (5, y)], "d")
    f = top + 3 + tilt
    face = {f: (-3, 2), f + 1: (-4, 3), f + 2: (-4, 3), f + 3: (-4, 3), f + 4: (-4, 3), f + 5: (-3, 2), f + 6: (-2, 1)}
    cv.part(face, "s", "d")
    cv.rect(-3, f + 5, 2, f + 5, "k")        # the jaw in shade
    cv.rect(-2, f + 6, 1, f + 6, "k")
    ey = f + 2
    if eyes_open:
        cv.px([(-3, ey), (-2, ey), (1, ey), (2, ey)], "d")
        cv.px([(-3, ey + 1), (2, ey + 1)], "w")
    else:
        cv.px([(-3, ey + 1), (-2, ey + 1), (1, ey + 1), (2, ey + 1)], "d")
    cv.px([(-1, ey + 2), (0, ey + 2)], "k")  # mouth
    

def boots(cv, x0, top):
    cv.part({y: (x0, x0 + 5) for y in range(top, 53)}, "h")
    cv.rect(x0, 52, x0 + 5, 52, "d")


def spread(cv, y0, y1, wmax):
    """The cloak lying open on the ground under the body: a wide flat oval, shaded dark at its rim, trim below."""
    spans = {}
    n = y1 - y0
    for y in range(y0, y1 + 1):
        t = (y - y0) / n
        w = round(wmax * (1 - (2 * t - 1) ** 4) ** 0.5) if 0 < t < 1 else 3
        spans[y] = (-max(w, 3), max(w, 3) - 1)
    cv.part(spans, "h")
    for y, (a, b) in spans.items():
        cv.px([(a, y), (a + 1, y), (b, y), (b - 1, y)], "d")
    for y in range(y1 - 5, y1 + 1):
        a, b = spans[y]
        cv.px([(a, y), (b, y)], "b")
    cv.px([(spans[y1 - 3][0] + 1, y1 - 3), (spans[y1 - 3][1] - 1, y1 - 3)], "a")


def body(cv, top, knee):
    """Torso, folded hands, legs and boots below a head whose hood starts at row `top`."""
    sh = top + 11                      # the shoulders' row
    cv.part({y: (-6, 5) for y in range(sh, sh + 10)}, "t")
    for y in range(sh + 1, sh + 10):
        cv.px([(-6, y), (5, y)], "p")
    cv.px([(-1, sh), (0, sh), (-2, sh + 1), (1, sh + 1)], "s")            # the neckline
    belt = sh + 7
    cv.rect(-6, belt, 5, belt, "o")
    cv.rect(-1, belt, 0, belt, "w")
    # hands folded on the chest
    cv.part({sh + 4: (-3, 2), sh + 5: (-3, 2), sh + 6: (-2, 1)}, "s", "o")
    cv.px([(-1, sh + 5), (0, sh + 5)], "k")
    hips = sh + 10
    legs = 52 - hips
    cv.part({y: (-6, -1) for y in range(hips, 52)}, "d")
    cv.part({y: (0, 5) for y in range(hips, 52)}, "d")
    if knee:
        cv.px([(-5, hips + 1), (-4, hips + 1), (-3, hips + 1), (1, hips + 1), (2, hips + 1)], "p")
    boots(cv, -6, 48)
    boots(cv, 0, 48)
    cv.px([(-5, 50), (-4, 50), (1, 50), (2, 50)], "t")


def frame2():
    cv = Canvas()
    spread(cv, 26, 50, 14)
    body(cv, 24, False)
    head(cv, 24, False, 0)
    cv.save(OUT / "frame-2.png")


def frame1():
    cv = Canvas()
    spread(cv, 22, 50, 14)
    body(cv, 18, True)
    head(cv, 18, True, 0)
    cv.save(OUT / "frame-1.png")


if __name__ == "__main__":
    frame1()
    frame2()
