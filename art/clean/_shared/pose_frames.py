"""ART #276: the `sit` and `lie_down` frames of a Remembrance's sheathed Kindled (Clay, Tide, Wing), from
art/raw/sit-lie-down-kindled-<rem>. No generations here; each sheet's own script,
art/clean/kindled-<rem>-sheathed/_scripts/sit_lie.py, holds its Config (the same one clean.py cleans the
roaming rows with) and calls run().

Raw: PixelLab states of the Remembrance's own character (sit, lean, lie, prop2; rotations south, west), 64 x 64.
Every raw frame goes through the same material pass as the roaming rows (sheathed.classify / materials / render:
outline, hair, cloth ramp, skin only where it is skin, one eye-white per eye, the freckle), so the pose frames
carry the sheet's own tokens. Then it is placed on the 96 x 80 cell: the 64 x 64 canvas at (16, 10), moved so
its lowest row is row 53 of the canvas (the soles row; a lying body rests there too), and sideways so the body's
centre of mass is x 48.

    sit              = sit
    lie_down W 0..2  = lean, prop2, lie          (E is W mirrored, flipX in the recipe)
    lie_down S 0     = lean (south)
    lie_down S 1, 2  = prop2 W and lie W as drawn (the body along the cell's width, head to the east): the
                       generator's own S lying frames came back as the sit with the eyes shut (Ash's did too,
                       #168), and the W drawing turned a quarter turn (head up, feet to the viewer) read as a
                       figure standing, not lying; a lying body seen from the south is foreshortened, which
                       only a hand drawing does (Ash's S 1 and 2, lie_south.py), so these two lie sideways.
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from sheathed import classify, materials, render  # noqa: E402

SOLES = 53


def place(im):
    bb = im.getbbox()
    xs = [x for y in range(im.height) for x in range(im.width) if im.getpixel((x, y))[3]]
    cx = round(sum(xs) / len(xs))
    out = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
    out.alpha_composite(im, (16 + 32 - cx, 10 + SOLES - (bb[3] - 1)))
    return out


def run(cfg):
    raw = ROOT / f"art/raw/sit-lie-down-kindled-{cfg.rem}"
    out = cfg.out

    def clean(state, d):
        im = Image.open(raw / state / f"{d}.png").convert("RGBA")
        return render(cfg, materials(cfg, classify(cfg, im)), im.size)

    def save(anim, d, frames):
        folder = out / anim / d
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob("frame-*.png"):
            old.unlink()
        for i, im in enumerate(frames):
            place(im).save(folder / f"frame-{i}.png")

    save("sit", "south", [clean("sit", "south")])
    save("sit", "west", [clean("sit", "west")])
    west = [clean(s, "west") for s in ("lean", "prop2", "lie")]
    save("lie_down", "west", west)
    save("lie_down", "south", [clean("lean", "south")] + west[1:])
