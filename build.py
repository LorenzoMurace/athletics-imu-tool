#!/usr/bin/env python3
"""Build the single-file page.

Joins src/template.html, src/core.js and the modules of src/ui/ (in the order of MODULES, inside
one closure), embeds the sample recording, and writes interface.html, which is the whole app:
open it in a browser or host it as is.

    python3 build.py                    # normal build -> interface.html
    python3 build.py --debug            # keeps the window.__viewer hook used by automated tests
    python3 build.py --debug --out P    # write somewhere else (the tests use build/viewer-test.html)

Never ship a --debug build as interface.html: the hook exposes internal state.
"""
import base64
import pathlib
import re
import sys

MODULES = ["util", "state", "plot", "controls", "steps", "jumps", "orientation", "velocity",
           "lifts", "legpress", "forcecurve", "analysis", "view3d", "files", "beep", "live", "day", "main"]

root = pathlib.Path(__file__).parent
argv = sys.argv[1:]
debug = "--debug" in argv
out = root / "interface.html"
if "--out" in argv:
    out = pathlib.Path(argv[argv.index("--out") + 1])
if len(argv) >= 2 and argv[0] == "test":        # older spelling, kept for scripts
    debug, out = True, pathlib.Path(argv[1])

template = (root / "src" / "template.html").read_text(encoding="utf-8")
core = (root / "src" / "core.js").read_text(encoding="utf-8")
ui = "(function () {\n  'use strict';\n\n" + "\n".join(
    (root / "src" / "ui" / f"{m}.js").read_text(encoding="utf-8").rstrip() + "\n" for m in MODULES) + "})();\n"
sample = root / "sample" / "sample-recording.wplay"

if not debug:
    ui = re.sub(r"\n\s*window\.__viewer = .*?\n", "\n", ui)
    core = re.sub(r"\nif \(typeof module.*?\n", "\n", core)

assert "</script>" not in core and "</script>" not in ui

page = (template
        .replace("/*__CORE__*/", core)
        .replace("/*__UI__*/", ui)
        .replace("__SAMPLE_NAME__", sample.name)
        .replace("__SAMPLE_B64__", base64.b64encode(sample.read_bytes()).decode()))

out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(page, encoding="utf-8")
print(f"wrote {out}, {len(page):,} characters")
