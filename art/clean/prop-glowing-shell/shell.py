"""ART: the Glowing Shell as the first Pickup (#359): what stands in the room and what is left when it is taken.
Hand-drawn in code, no generations; deterministic. Consistent with the concept picture
(docs/design-book/media/husks-glowing-shell.png, art/clean/concepts/husks.py): a barrel of pearl, lamp-sized
("the size you carry in both arms"), the only Husk whose light shows through its whole body (Lore 6.1), so the body
is husk-core under a husk-shell rim in the Husks' 1 px hollow-deep ring.

- prop-glowing-shell, `idle`, 6 frames: the shell, 22 x 24 px (rows 30-53 of the 64 x 64 prop canvas, centred on
  x 32, its foot on row 53). It "sits lit from inside like a lamp, turning slowly" (Lore 14.17): the faint staves
  drift across the body, one step of the turn every 6 frames; the silhouette, the highlight and the shade hold
  still, so nothing shimmers at the edge. No glint, no amber, no glow: the light is the body's own colour.
- prop-glowing-shell-bare, `idle`, 1 frame: the bare cell. A shallow hollow where it rested, 14 x 6 px (columns
  25-38, rows 48-53): hollow-dusk, its top and left edge in hollow-below (the lip's shade, light from the top left), its
  bottom and right edge in hollow-light, and two flakes of pearl beside it. Flat on the floor: no outline and no
  husk-core (the light went with the Shell).

Also writes the review board art/review/glowing-shell.png (and the same picture as
docs/design-book/media/glowing-shell-pickup.png, for the Art file): the icon (art/clean/item-icons/icons.py), the six
frames and the bare cell at 1x, 2x and 6x on the cave floor (hollow-lavender) and on its shaded floor
(hollow-dusk), beside the Kindled, with the engine's prop shadow as readability.md 2 rules it.

    python3 art/clean/prop-glowing-shell/shell.py
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "husks"))
sys.path.insert(0, str(HERE.parent / "item-icons"))
from husk_lib import CLEAR, CORE, DUSK, LAV, LIGHT, OUTLINE, ROOT, SHELL, rgb, save  # noqa: E402
import icons  # noqa: E402

BELOW = rgb("hollow-below")
FRAMES = 6
CX, TOP, FOOT = 32, 30, 53          # the outlined shell: columns 21-42, rows 30-53


def shell(frame):
    img = Image.new("RGBA", (64, 64), CLEAR)
    d = ImageDraw.Draw(img)
    d.ellipse([21, 30, 42, 53], fill=OUTLINE)                # the ring
    d.ellipse([22, 31, 41, 52], fill=SHELL)                  # the pearl rim
    d.ellipse([24, 33, 41, 52], fill=LAV)                    # its shade, bottom right
    d.ellipse([24, 33, 39, 50], fill=CORE)                   # the light, through the whole body
    px = img.load()
    for y in range(TOP, FOOT + 1):                           # close the ring where the two ellipses leave a corner open
        for x in range(21, 43):
            if px[x, y] not in (CLEAR, OUTLINE) and any(px[x + i, y + j] == CLEAR for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                px[x, y] = OUTLINE
    body = {(x, y) for x in range(64) for y in range(64) if px[x, y] == CORE}
    # The staves: eight round the barrel, 45 degrees apart, seen from the side; the turn moves them east.
    for k in range(8):
        a = math.radians(k * 45 + frame * 45 / FRAMES)
        if math.cos(a) <= 0.2:                               # on the far side, or too near the edge to show
            continue
        x = int(round(31.5 + 7.6 * math.sin(a)))
        for y in range(TOP, FOOT + 1):
            if (x, y) in body and (x, y - 2) in body and (x, y + 2) in body:
                px[x, y] = SHELL
    for x, y in [(24, 38), (24, 37), (25, 36), (25, 35), (26, 34)]:      # the highlight, top left
        px[x, y] = LIGHT
    return img


BARE = [
    "....bbbbbbbb....",
    "..bbDDDDDDDDbb..",
    ".bDDDDDDDDDDDDL.",
    ".bDDDDDDDDDDDLL.",
    "..DDvvvvvvvvLL..",
    "....LLLLLLLL....",
]


def bare():
    img = Image.new("RGBA", (64, 64), CLEAR)
    k = {"b": BELOW, "D": DUSK, "L": LIGHT, "v": LAV}
    for y, row in enumerate(BARE):
        for x, ch in enumerate(row):
            if ch != ".":
                img.putpixel((CX - 8 + x, FOOT - 5 + y), k[ch])
    for x, y in [(19, 51), (20, 51), (45, 50), (46, 50)]:    # two flakes of pearl
        img.putpixel((x, y), SHELL)
    for x, y in [(20, 52), (46, 51)]:
        img.putpixel((x, y), DUSK)
    return img


# ---- the review board -----------------------------------------------------------------------------------

def shadow(frame):
    """The engine's prop shadow (readability.md 2): as wide as the widest of the frame's lowest 3 opaque rows
    plus 4, 6 high (3 when narrower than 16), a hollow-deep checker ellipse under the foot."""
    px = frame.load()
    rows = [y for y in range(64) if any(px[x, y][3] for x in range(64))]
    w = max(sum(1 for x in range(64) if px[x, y][3]) for y in rows[-3:]) + 4
    h = 6 if w >= 16 else 3
    out = Image.new("RGBA", (64, 64), CLEAR)
    cy = rows[-1] + 0.5
    for y in range(64):
        for x in range(64):
            if ((x + 0.5 - CX) / (w / 2)) ** 2 + ((y + 0.5 - cy) / (h / 2)) ** 2 <= 1 and (x + y) % 2 == 0:
                out.putpixel((x, y), OUTLINE)
    return out


def icon():
    img = Image.new("RGBA", (16, 16), CLEAR)
    for y, row in enumerate(icons.ICONS["glowing-shell"]):
        for x, ch in enumerate(row):
            if ch != ".":
                img.putpixel((x, y), icons.rgb(icons.K[ch]))
    return img


def board(frames, bare_frame):
    kindled = Image.open(ROOT / "art/anchors/kindled-ash-s-64.png").convert("RGBA")
    crop = (8, 4, 56, 60)                                    # the part of the 64 x 64 cell the board shows
    cw, ch = crop[2] - crop[0], crop[3] - crop[1]
    grounds = [LAV, DUSK]
    pad = 6
    # per ground: a row at 1x (kindled, 6 frames, bare), a row at 2x (the same), a row at 6x (frame 0, bare, icon)
    w1 = pad + 8 * (cw + pad)
    w2 = pad + 8 * (cw * 2 + pad)
    w6 = pad + 2 * (cw * 6 + pad) + 2 * (16 * 6 + pad) + 2 * (16 + pad)
    W = max(w1, w2, w6)
    H1, H2, H6 = ch + 2 * pad, ch * 2 + 2 * pad, ch * 6 + 2 * pad
    img = Image.new("RGBA", (W, (H1 + H2 + H6) * len(grounds)), OUTLINE)
    y = 0
    for g in grounds:
        def tile(sprite, with_shadow, scale, x, y0):
            t = Image.new("RGBA", (64, 64), g)
            if with_shadow:
                t.alpha_composite(shadow(sprite))
            t.alpha_composite(sprite)
            t = t.crop(crop).resize((cw * scale, ch * scale), Image.NEAREST)
            img.paste(t, (x, y0))
            return x + cw * scale + pad

        for scale, h in ((1, H1), (2, H2)):
            img.paste(Image.new("RGBA", (W, h), g), (0, y))
            x = tile(kindled, True, scale, pad, y + pad)
            for f in frames:
                x = tile(f, True, scale, x, y + pad)
            tile(bare_frame, False, scale, x, y + pad)
            y += h
        img.paste(Image.new("RGBA", (W, H6), g), (0, y))
        x = tile(frames[0], True, 6, pad, y + pad)
        x = tile(bare_frame, False, 6, x, y + pad)
        ic = icon()
        for slot in (BELOW, OUTLINE):                        # the lit and the sunken slot
            for scale in (6, 1):
                t = Image.new("RGBA", (16, 16), slot)
                t.alpha_composite(ic)
                img.paste(t.resize((16 * scale, 16 * scale), Image.NEAREST), (x, y + pad))
                x += 16 * scale + pad
        y += H6
    img = img.convert("RGB")
    img.save(ROOT / "art/review/glowing-shell.png")
    img.save(ROOT / "docs/design-book/media/glowing-shell-pickup.png")          # the same board, for the Art file


def main():
    frames = [shell(i) for i in range(FRAMES)]
    b = bare()
    save(HERE, "idle", frames)
    save(ROOT / "art/clean/prop-glowing-shell-bare", "idle", [b])
    board(frames, b)


if __name__ == "__main__":
    main()
