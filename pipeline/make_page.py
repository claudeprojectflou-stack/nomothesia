"""Assemble index.html from page.html + core.js.
Usage: python3 -I make_page.py <out_index.html>"""
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
page = open(os.path.join(here, "page.html"), encoding="utf-8").read()
core = open(os.path.join(here, "core.js"), encoding="utf-8").read()
assert page.count("/*__CORE__*/") == 1
assert "</script" not in core
out = page.replace("/*__CORE__*/", core)
open(sys.argv[1], "w", encoding="utf-8").write(out)
print("wrote", sys.argv[1], len(out.encode()), "bytes")
