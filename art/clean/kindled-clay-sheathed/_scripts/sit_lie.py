"""ART #276: the sit and lie_down frames of kindled-clay-sheathed; the work is art/clean/_shared/pose_frames.py (read it
first), the Config is clean.py's.

    python3 art/clean/kindled-clay-sheathed/_scripts/sit_lie.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1] / "_shared"))
from clean import CLAY as CFG  # noqa: E402
from pose_frames import run  # noqa: E402

if __name__ == "__main__":
    run(CFG)
