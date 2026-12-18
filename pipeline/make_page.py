"""Assemble index.html from page.html + core.js (+ the card definitions of the law-branch topics in topics/*.json).
Usage: python3 -I make_page.py <out_index.html>"""
import glob
import json
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
page = open(os.path.join(here, "page.html"), encoding="utf-8").read()
core = open(os.path.join(here, "core.js"), encoding="utf-8").read()
assert page.count("/*__CORE__*/") == 1
assert "</script" not in core

# cards of the topics defined as data (pipeline/topics/<key>.json), in the same order as build_site.py
topics = []
for f in glob.glob(os.path.join(here, "topics", "*.json")):
    if os.path.basename(f).startswith("_"):
        continue
    with open(f, encoding="utf-8") as fh:
        topics.append(json.load(fh))
topics.sort(key=lambda t: (t.get("order", 0), t["key"]))


def js(s):
    return json.dumps(s, ensure_ascii=False).replace("</", "<\\/")


profs, ex = "", ""
for t in topics:
    for k in ("key", "hash", "label", "short", "desc", "icon", "examples"):
        assert t.get(k), (t.get("key"), k)
    profs += "    { key: %s, hash: %s, label: %s, short: %s, desc: %s, group: %s,\n      g: %s },\n" % (
        js(t["key"]), js(t["hash"]), js(t["label"]), js(t["short"]), js(t["desc"]), js(t.get("group", "branch")), js(t["icon"]))
    ex += "    %s: %s,\n" % (t["key"], js(t["examples"]))
for mark in ("/*__BRANCH_PROFS__*/", "/*__BRANCH_EX__*/"):
    assert page.count(mark) == 1, mark
page = page.replace("    /*__BRANCH_PROFS__*/\n", profs).replace("    /*__BRANCH_EX__*/\n", ex)
out = page.replace("/*__CORE__*/", core)
assert "/*__BRANCH" not in out
open(sys.argv[1], "w", encoding="utf-8").write(out)
print("wrote", sys.argv[1], len(out.encode()), "bytes;", len(topics), "branch topics")
