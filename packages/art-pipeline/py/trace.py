"""Runs one of ART's drawing scripts as `python3 <script>` would and records every file it opens.

    python3 trace.py <script> <out.json>

`pnpm art:pin` (packages/art-pipeline/src/handDrawn.ts) uses it to learn what a script reads and writes:
an audit hook sees every open(), PIL's and imported modules' included. The record is
{"reads": [...], "writes": [...]}, absolute paths, written even when the script fails.
"""
import json
import os
import runpy
import sys

script = os.path.abspath(sys.argv[1])
out = sys.argv[2]
reads, writes = set(), set()
WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC


def hook(event, args):
    if event != "open":
        return
    path, mode, flags = args
    if not isinstance(path, (str, bytes, os.PathLike)):
        return
    path = os.path.abspath(os.fsdecode(path))
    written = (isinstance(mode, str) and any(c in mode for c in "wax+")) or (
        isinstance(flags, int) and bool(flags & WRITE_FLAGS)
    )
    (writes if written else reads).add(path)


sys.addaudithook(hook)
sys.argv = [script]
sys.path.insert(0, os.path.dirname(script))
sys.dont_write_bytecode = True
try:
    runpy.run_path(script, run_name="__main__")
finally:
    with open(out, "w") as f:
        json.dump({"reads": sorted(reads), "writes": sorted(writes)}, f)
