"""Runs one of ART's drawing scripts as `python3 <script>` would and records every file it opens.

    python3 trace.py <script> <out.json> [<served.json>]

`pnpm art:pin` (packages/art-pipeline/src/handDrawn.ts) uses it to learn what a script reads and writes:
an audit hook sees every open(), PIL's and imported modules' included. Imports are also taken from the
loaded modules when the script ends (their source files), and the run reads no bytecode cache: Python does
not open a module's source when a .pyc under __pycache__ looks fresh, so on a machine that had run the script
before the hook alone missed its imports, and a stale cache could be run in place of the source (#430).
The record is
{"reads": [...], "writes": [...], "unserved": [...]}, absolute paths, written even when the script fails.

<served.json> maps a file to the copy the script gets instead when it opens that file for reading:
{"<absolute path>": "<absolute path of the copy>"}. art:pin uses it for the lock's `jsonFields`: the copy
holds only the pinned part of a JSON input, so a script cannot draw from anything outside that part
without failing here. A read of such a file that did not come through open() (os.open, io.FileIO) got
the whole file; it is listed under "unserved" and art:pin refuses to pin the script.
"""
import builtins
import io
import json
import os
import runpy
import sys

script = os.path.abspath(sys.argv[1])
out = sys.argv[2]
reads, writes, unserved = set(), set(), set()
WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC

# real path of a served file -> (the path as art:pin named it, the copy to open instead)
served = {}
if len(sys.argv) > 3:
    with open(sys.argv[3]) as f:
        served = {os.path.realpath(k): (k, os.path.abspath(v)) for k, v in json.load(f).items()}
copies = {copy for _, copy in served.values()}
real_open = builtins.open


def serving_open(file, mode="r", *args, **kwargs):
    """open(), but a read of a served file opens its copy (pathlib's read_text() comes through here too)."""
    if isinstance(file, (str, bytes, os.PathLike)) and not any(c in mode for c in "wax+"):
        hit = served.get(os.path.realpath(os.fsdecode(file)))
        if hit:
            reads.add(hit[0])
            file = hit[1]
    return real_open(file, mode, *args, **kwargs)



def hook(event, args):
    if event != "open":
        return
    path, mode, flags = args
    if not isinstance(path, (str, bytes, os.PathLike)):
        return
    path = os.path.abspath(os.fsdecode(path))
    if path in copies:
        return
    written = (isinstance(mode, str) and any(c in mode for c in "wax+")) or (
        isinstance(flags, int) and bool(flags & WRITE_FLAGS)
    )
    (writes if written else reads).add(path)
    if served and not written:
        hit = served.get(os.path.realpath(path))
        if hit:
            unserved.add(hit[0])


sys.addaudithook(hook)
if served:
    builtins.open = io.open = serving_open
sys.argv = [script]
sys.path.insert(0, os.path.dirname(script))
sys.dont_write_bytecode = True
# No bytecode cache is read either: one compiled from an earlier text of a helper (same size, same second)
# would be run in place of the source art:pin hashes. An empty prefix folder holds no cache.
sys.pycache_prefix = os.path.join(os.path.dirname(os.path.abspath(out)), "no-pycache")
try:
    runpy.run_path(script, run_name="__main__")
finally:
    # imports: the source of every loaded module but this tracer (art:pin keeps the ones in the repo)
    for module in list(sys.modules.values()):
        source = getattr(module, "__file__", None)
        if isinstance(source, str) and source.endswith(".py") and module is not sys.modules["__main__"]:
            reads.add(os.path.abspath(source))
    with open(out, "w") as f:
        json.dump({"reads": sorted(reads), "writes": sorted(writes), "unserved": sorted(unserved)}, f)
