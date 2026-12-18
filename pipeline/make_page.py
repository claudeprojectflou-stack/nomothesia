"""Assemble index.html from page.html + core.js (+ the card definitions of the law-branch topics in topics/*.json)
+ the «Δικαιώματα εργαζομένου» calculator (rules/ergasia.json, rights.js, rights_ui.js, and the weekly check of new
legislation produced by rules_watch.py).
Usage: python3 -I make_page.py <out_index.html> [rules_status.json]"""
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

# the employee-rights calculator: the rules (data), the status of the weekly check, the formulas and the screen
assert out.count("/*__RIGHTS__*/") == 1
with open(os.path.join(here, "rules", "ergasia.json"), encoding="utf-8") as fh:
    rules = json.load(fh)
status = {}
if len(sys.argv) > 2 and os.path.exists(sys.argv[2]):
    try:
        with open(sys.argv[2], encoding="utf-8") as fh:
            status = json.load(fh)
        assert isinstance(status, dict)
    except Exception as e:   # a broken status file must not stop the page; the page then says that the check did not run
        print("rules status unreadable:", e)
        status = {"failed": True}
parts = []
for name in ("rights.js", "rights_ui.js"):
    with open(os.path.join(here, name), encoding="utf-8") as fh:
        code = fh.read()
    assert "</script" not in code.lower() and "<!--" not in code, name
    parts.append(code)
# the page needs only these from the watch settings; the rest (regexes, fingerprints) stays in the pipeline
client = dict(rules)
client["watch"] = {k: rules["watch"][k] for k in ("reviewedThrough", "codeAmendedBy")}
block = "const RULES = %s;\nconst RULES_STATUS = %s;\n%s\n%s\n" % (js(client), js(status), parts[0], parts[1])
out = out.replace("/*__RIGHTS__*/", block)
assert "/*__RIGHTS__*/" not in out
open(sys.argv[1], "w", encoding="utf-8").write(out)
print("wrote", sys.argv[1], len(out.encode()), "bytes;", len(topics), "branch topics; rules verified", rules["verified"], "; watch flags", len(status.get("flags", [])))
