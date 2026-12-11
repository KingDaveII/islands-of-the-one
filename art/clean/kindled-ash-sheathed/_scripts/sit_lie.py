"""ART #168: the sit and lie_down frames of kindled-ash-sheathed, from art/raw/sit-lie-down-kindled-ash.

Raw: five PixelLab states of SS-01's Ash character (sit, lean2, prop2, lie; rotations south, east, west),
64 x 64. Each raw pixel snaps to the nearest colour the finished Ash sheathed sheet already uses (RGB
distance, no new colours), then the frame is placed on the 96 x 80 cell: the 64 x 64 canvas at (16, 10),
moved so its lowest row is row 53 of the canvas (the soles row; a lying body rests there too), and
sideways so the body's centre of mass (the hips' column for a sit, the middle of a lying body) is x 48.

    sit              = raw sit
    lie_down 0..2    = lean2, prop2, lie
lie_down S 1 and 2 are hand-drawn (lie_south.py), not made here.
E is the west drawing mirrored (flipX in the recipe), so the script writes west for E.

    python3 art/clean/kindled-ash-sheathed/_scripts/sit_lie.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
RAW = ROOT / "art/raw/sit-lie-down-kindled-ash"
OUT = ROOT / "art/clean/kindled-ash-sheathed"
PAL = ["#4a4e57", "#1c2147", "#2a2540", "#7d8794", "#8c7f6e", "#5e5448", "#5b5478", "#f07a3a", "#24305a",
       "#9c5b4a", "#e8e2d6", "#f2b65a", "#8a6420", "#d8b24a", "#c9733a", "#a8743a", "#e3c29e", "#c79a3e"]
PAL = [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in PAL]
SKIN = {(0x8c, 0x7f, 0x6e), (0x5e, 0x54, 0x48)}
SOLES = 53
FRAMES = {"sit": ["sit"], "lie_down": ["lean2", "prop2", "lie"]}
FACES = {"south": "south", "west": "west"}


def snap(im):
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            if p[3] < 128:
                px[x, y] = (0, 0, 0, 0)
            else:
                px[x, y] = min(PAL, key=lambda c: sum((a - b) ** 2 for a, b in zip(p[:3], c))) + (255,)
    return im


def mask_rules(im):
    """The skin ramp is for skin only and a skin region needs one light pixel (art-pipeline.md, step 10): a
    region of the two skin colours with no unwritten-sail pixel is a speck of 3 px or fewer (a pupil, the
    mouth's shade, a freckle's edge) -> hollow-deep, or else a piece of skin in shade (a hand, a foot) that
    gets one light pixel."""
    px = im.load()
    sail, tar = (0x8c, 0x7f, 0x6e), (0x5e, 0x54, 0x48)
    cells = {(x, y) for y in range(im.height) for x in range(im.width) if px[x, y][:3] in SKIN and px[x, y][3]}
    seen = set()
    for st in sorted(cells):
        if st in seen:
            continue
        comp, stack = [], [st]
        seen.add(st)
        while stack:
            x, y = stack.pop()
            comp.append((x, y))
            for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                n = (x + d[0], y + d[1])
                if n in cells and n not in seen:
                    seen.add(n)
                    stack.append(n)
        if any(px[c][:3] == sail for c in comp):
            continue
        if len(comp) <= 3:
            for c in comp:
                px[c] = (0x2a, 0x25, 0x40, 255)
        else:
            px[min(comp, key=lambda c: (c[1], c[0]))] = sail + (255,)
    return im


def place(im):
    bb = im.getbbox()
    xs = [x for y in range(im.height) for x in range(im.width) if im.getpixel((x, y))[3]]
    cx = round(sum(xs) / len(xs))
    out = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
    out.alpha_composite(im, (16 + 32 - cx, 10 + SOLES - (bb[3] - 1)))
    return out


def main():
    for anim, states in FRAMES.items():
        for d in FACES:
            for n, s in enumerate(states):
                if anim == "lie_down" and d == "south" and n in (1, 2):
                    continue   # drawn by hand: lie_south.py (ART #277)
                im = mask_rules(snap(Image.open(RAW / s / f"{d}.png").convert("RGBA")))
                dst = OUT / anim / d
                dst.mkdir(parents=True, exist_ok=True)
                f = place(im)
                f.save(dst / f"frame-{n}.png")
                print(anim, d, n, f.getbbox())


if __name__ == "__main__":
    main()
