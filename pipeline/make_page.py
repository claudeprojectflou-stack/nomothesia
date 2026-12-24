"""Assemble index.html from page.html + core.js (+ the card definitions of the law-branch topics in topics/*.json)
+ the «Δικαιώματα εργαζομένου» calculator (rules/ergasia.json, rights.js, rights_ui.js, and the weekly check of new
legislation produced by rules_watch.py).
+ the «Έλεγχος σύμβασης εργασίας» screen: the rules (rules/symvaseis.json), the engine (contract.js), the screen (contract_ui.js) and the
  status of its weekly check (rules_watch.py run on the same rules file).
+ the registry of source links (sources.json, srcreg.py) with the result of its last check (sources_check.py).
+ the «ΕΣΠΑ και επιδοτήσεις» screen: its logic and screen (espa.js, espa_ui.js) and the snapshot of the programmes that the
  build found (programs.json, changes.json, from the branch espa-data); the page loads the live data at run time.
+ the «Οδηγοί διαδικασιών» screen: its logic and screen (guides.js, guides_ui.js); the guides themselves (v3/odigoi-1.json) are data
  files written by guides.py and loaded by the page when they are needed.
+ the «Μισθωτήρια» screen: the lease templates (rules/misthotiria.json), the logic (leases.js), the screen (leases_ui.js) and the result of
  the check of the templates against the law texts of this build (leases_check.py).
Usage: python3 -I make_page.py <out_index.html> [rules_status.json] [sources_status.json] [espa_dir] [contract_status.json] [leases_status.json]"""
import glob
import json
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)   # -I leaves the script's own folder out; srcreg.py is ours
import srcreg  # noqa: E402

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


def js_data(s):
    """JSON that comes from the internet, written into a <script>: neither «</script» nor «<!--» may survive (inside a string,
    «<\\!--» is the same text)."""
    return json.dumps(s, ensure_ascii=False).replace("</", "<\\/").replace("<!--", "<\\!--")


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
# the links of the calculator's sources come from the registry of sources (sources.json), which wins over rules/ergasia.json
registry = srcreg.load()
rurl = srcreg.rules_urls(registry)
client["sources"] = [dict(src, url=rurl.get(i, src["url"])) for i, src in enumerate(rules["sources"])]
for i, src in enumerate(rules["sources"]):
    if rurl.get(i, src["url"]) != src["url"]:
        print("source %d of the calculator: sources.json overrides rules/ergasia.json (%s)" % (i + 1, rurl[i]))

# the sources screen of the administrator's settings: the registry and the result of its last check
sstatus = {"checked": None, "items": {}}
if len(sys.argv) > 3 and os.path.exists(sys.argv[3]):
    try:
        with open(sys.argv[3], encoding="utf-8") as fh:
            sstatus = json.load(fh)
        assert isinstance(sstatus, dict) and isinstance(sstatus.get("items", {}), dict)
    except Exception as e:   # a broken status file must not stop the page; the page then says that the check did not run
        print("sources status unreadable:", e)
        sstatus = {"checked": None, "items": {}}
KEEP = ("id", "title", "desc", "url", "kind", "scope", "group", "index", "sample")
sdata = {   # the same keys, in the same order, as the file: the page can write the file back byte for byte
    "version": registry.get("version", 0),
    "about": registry.get("about", ""),
    "repo": registry.get("repo", ""),
    "file": registry.get("file", "pipeline/sources.json"),
    "sources": [{k: v for k, v in src.items() if k in KEEP} for src in registry.get("sources", [])],
    "checked": sstatus.get("checked"),
    "items": sstatus.get("items", {}),
}
assert out.count("/*__SOURCES__*/") == 1
out = out.replace("/*__SOURCES__*/", "const SOURCES_DATA = %s;" % js(sdata))
block = "const RULES = %s;\nconst RULES_STATUS = %s;\n%s\n%s\n" % (js(client), js(status), parts[0], parts[1])
out = out.replace("/*__RIGHTS__*/", block)
assert "/*__RIGHTS__*/" not in out

# the contract checker: the rules (data), the status of its weekly check, the engine and the screen
assert out.count("/*__CONTRACT__*/") == 1
with open(os.path.join(here, "rules", "symvaseis.json"), encoding="utf-8") as fh:
    crules = json.load(fh)
cstatus = {}
if len(sys.argv) > 5 and os.path.exists(sys.argv[5]):
    try:
        with open(sys.argv[5], encoding="utf-8") as fh:
            cstatus = json.load(fh)
        assert isinstance(cstatus, dict)
    except Exception as e:   # a broken status file must not stop the page; the page then says that the check did not run
        print("contract status unreadable:", e)
        cstatus = {"failed": True}
cparts = []
for name in ("contract.js", "contract_ui.js"):
    with open(os.path.join(here, name), encoding="utf-8") as fh:
        code = fh.read()
    assert "</script" not in code.lower() and "<!--" not in code, name
    cparts.append(code)
# the page needs only these from the watch settings; the regexes and the fingerprints stay in the pipeline
cclient = dict(crules)
cclient["watch"] = {k: crules["watch"][k] for k in ("reviewedThrough", "reviewedFek", "codeAmendedBy") if k in crules["watch"]}
cblock = "const CRULES = %s;\nconst CRULES_STATUS = %s;\n%s\n%s\n" % (js_data(cclient), js_data(cstatus), cparts[0], cparts[1])
assert "</script" not in cblock.lower() and "<!--" not in cblock
out = out.replace("/*__CONTRACT__*/", cblock)
assert "/*__CONTRACT__*/" not in out

# the programmes and subsidies screen: the data of the build is only a starting point (and what the app shows offline)
assert out.count("/*__ESPA__*/") == 1
snap = {"programs": None, "changes": None}
if len(sys.argv) > 4:
    for key, name in (("programs", "programs.json"), ("changes", "changes.json")):
        f = os.path.join(sys.argv[4], name)
        if os.path.exists(f):
            try:
                with open(f, encoding="utf-8") as fh:
                    snap[key] = json.load(fh)
                assert isinstance(snap[key], dict)
            except Exception as e:   # a broken file must not stop the page; the page then loads the live data
                print("espa snapshot unreadable:", name, e)
                snap[key] = None
eparts = []
for name in ("espa.js", "espa_ui.js"):
    with open(os.path.join(here, name), encoding="utf-8") as fh:
        code = fh.read()
    assert "</script" not in code.lower() and "<!--" not in code, name
    eparts.append(code)
eblock = "const ESPA_SNAP = %s;\n%s\n%s\n" % (js_data(snap), eparts[0], eparts[1])
assert "</script" not in eblock.lower() and "<!--" not in eblock
out = out.replace("/*__ESPA__*/", eblock)
assert "/*__ESPA__*/" not in out

# the guides to procedures: the logic (guides.js, tested on its own) and the screen (guides_ui.js). The data (v3/odigoi-1.json) is
# written by guides.py and loaded by the page when it is needed
assert out.count("/*__GUIDES__*/") == 1
gparts = []
for name in ("guides.js", "guides_ui.js"):
    with open(os.path.join(here, name), encoding="utf-8") as fh:
        code = fh.read()
    assert "</script" not in code.lower() and "<!--" not in code, name
    gparts.append(code)
assert "const GUIDES = " in gparts[0] and "const GD = " in gparts[1]
out = out.replace("/*__GUIDES__*/", "%s\n%s\n" % (gparts[0], gparts[1]))
assert "/*__GUIDES__*/" not in out

# the lease templates: the templates (rules/misthotiria.json, data), the logic (leases.js, tested on its own) and the screen (leases_ui.js)
assert out.count("/*__LEASES__*/") == 1
with open(os.path.join(here, "rules", "misthotiria.json"), encoding="utf-8") as fh:
    leases = json.load(fh)
lparts = []
for name in ("leases.js", "leases_ui.js"):
    with open(os.path.join(here, name), encoding="utf-8") as fh:
        code = fh.read()
    assert "</script" not in code.lower() and "<!--" not in code, name
    lparts.append(code)
assert "const LEASES = " in lparts[0] and "const LU = " in lparts[1]
# the page does not need what only the build uses: the phrases checked in the laws (must), the amendments already reviewed (ack), where a
# replaced provision is read from (about, anchor), nor the notes for whoever edits the file (the top-level about)
lclient = {k: v for k, v in leases.items() if k != "about"}
lclient["refs"] = {k: {x: y for x, y in r.items() if x not in ("must", "ack", "about", "anchor")} for k, r in leases["refs"].items()}
# the result of the check of the templates against the law texts of this build (leases_check.py): which references need a second look
lstatus = {}
if len(sys.argv) > 6 and os.path.exists(sys.argv[6]):
    try:
        with open(sys.argv[6], encoding="utf-8") as fh:
            lstatus = json.load(fh)
    except (OSError, ValueError):
        lstatus = {}
if not isinstance(lstatus, dict):
    lstatus = {}
lbad = lstatus.get("bad") if isinstance(lstatus.get("bad"), dict) else {}
lstale = lstatus.get("stale") if isinstance(lstatus.get("stale"), dict) else {}
lclient["status"] = {
    "ran": bool(lstatus.get("checked")),
    "checked": str(lstatus.get("checked", "")),
    "bad": sorted(k for k in lbad if k in leases["refs"]),
    "stale": {k: ["ν. %s (ΦΕΚ %s), %s" % (x.get("no", ""), x.get("fek", ""), x.get("art", "")) for x in v if isinstance(x, dict)]
              for k, v in lstale.items() if k in leases["refs"] and isinstance(v, list)},
}
lblock = "const LEASES_DATA = %s;\n%s\n%s\n" % (js_data(lclient), lparts[0], lparts[1])
assert "</script" not in lblock.lower() and "<!--" not in lblock
out = out.replace("/*__LEASES__*/", lblock)
assert "/*__LEASES__*/" not in out

# the law network: the logic, the layout and the drawing of the diagram live in netview.js (tested on its own, without a page)
assert out.count("/*__NETVIEW__*/") == 1
with open(os.path.join(here, "netview.js"), encoding="utf-8") as fh:
    ncode = fh.read()
assert "</script" not in ncode.lower() and "<!--" not in ncode, "netview.js"
assert "const NETVIEW = " in ncode
out = out.replace("/*__NETVIEW__*/", ncode)
assert "/*__NETVIEW__*/" not in out
open(sys.argv[1], "w", encoding="utf-8").write(out)
print("wrote", sys.argv[1], len(out.encode()), "bytes;", len(topics), "branch topics; rules verified", rules["verified"], "; contract rules verified", crules["verified"], "; watch flags", len(status.get("flags", [])), "; espa snapshot", len((snap["programs"] or {}).get("items", [])), "items")
