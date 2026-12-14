"""ART: redraws the four D-pad direction cells (ps_dpad_up, ps_dpad_down, ps_dpad_left, ps_dpad_right) in
packages/shared/assets/controller-glyphs-12px.png (white on transparent, tinted at draw time, like every glyph
there). #373, readability.md section 4 "Pad glyphs beside a control": a left and a right D-pad glyph must differ
by their filled arm at 1x. The cells did fill the pressed arm, but only its 2x2 hollow (4 px of 44), so a pair
read as one plus shape twice. Now the pressed arm is a solid 5x4 block that reaches the cell's edge and takes
the arm's wall into the cross, and the other three arms stay the outline of ps_dpad_neutral: the weight sits
on one side. One drawing (left), mirrored for right and turned for up and down, so the four stay one family.
The cells keep their names and places; the JSON is read, never written.

    python3 art/clean/controller-glyphs/dpad.py
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
ASSETS = ROOT / "packages/shared/assets"
LEFT = [
    "............",
    "....####....",
    "....#..#....",
    "....#..#....",
    "#####...###.",
    "#####.....#.",
    "#####.....#.",
    "#####...###.",
    "....#..#....",
    "....#..#....",
    "....####....",
    "............",
]
RIGHT = [row[::-1] for row in LEFT]
UP = ["".join(LEFT[x][y] for x in range(12)) for y in range(12)]
DOWN = UP[::-1]
CELLS = {"ps_dpad_left": LEFT, "ps_dpad_right": RIGHT, "ps_dpad_up": UP, "ps_dpad_down": DOWN}

sheet = json.loads((ASSETS / "controller-glyphs.json").read_text())
img = Image.open(ASSETS / sheet["image"]).convert("RGBA")
for name, rows in CELLS.items():
    cell = next(c for c in sheet["cells"] if c["name"] == name)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            img.putpixel((cell["x"] + x, cell["y"] + y), (255, 255, 255, 255) if ch == "#" else (0, 0, 0, 0))
img.save(ASSETS / sheet["image"])
