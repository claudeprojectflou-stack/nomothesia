#!/usr/bin/env python3
"""Tests of pipeline/leases_check.py.   Run:  python3 -I pipeline/leases_check_test.py [corpus_dir site_v3_dir]

Without arguments: the structure of the real templates file (rules/misthotiria.json) and the checker on made-up texts.
ΟΛΑ τα κείμενα νόμων που φτιάχνει το τεστ είναι ΔΟΚΙΜΑΣΤΙΚΑ: δεν είναι πραγματικές διατάξεις και δεν πρέπει να χρησιμοποιηθούν πουθενά.
With a corpus and the folder of the catalogue: also the real templates against the real law texts (every reference must verify).
"""
import copy
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import leases_check as LC  # noqa: E402

N = [0]
FAILED = []


def check(cond, msg):
    N[0] += 1
    if not cond:
        FAILED.append(msg)
        print("FAIL:", msg)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def fek(body, ident, date):
    return '---\ntitle: "ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ"\nidentifier: "%s"\npublication_date: "%s"\n---\n# ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ\n\n%s\n' % (ident, date, body)


def real():
    with open(LC.RULES, encoding="utf-8") as fh:
        return json.load(fh)


def test_structure_of_the_real_file():
    data = real()
    check(LC.structure(data) == [], "the real templates have no structural problem: %r" % LC.structure(data)[:3])
    check(len(data["templates"]) == 3 and {t["id"] for t in data["templates"]} == {"katoikia", "epaggelmatiki", "agrotemachio"}, "three templates")
    for rid, r in data["refs"].items():
        check(bool(r.get("ext")) != bool(r.get("doc")), "reference %s is either a law of the base or an outside source" % rid)
        for fid, why in (r.get("ack") or {}).items():
            check(fid.startswith("FEK-") and len(why) > 20, "reference %s: an acknowledged amendment names its ΦΕΚ and says why (%s)" % (rid, fid))

    d = copy.deepcopy(data)
    d["refs"]["ak597"].pop("must")
    check(any("ak597" in p and "must" in p for p in LC.structure(d)), "a law reference without phrases to check is reported")
    d = copy.deepcopy(data)
    d["refs"]["aade"]["ext"] = "http://example.org/x"
    check(any("aade" in p and "https" in p for p in LC.structure(d)), "an outside source that is not https is reported")
    d = copy.deepcopy(data)
    d["lib"]["notes"]["aade"]["r"].append("den-yparxei")
    check(any("den-yparxei" in p for p in LC.structure(d)), "a note pointing to an unknown reference is reported")
    d = copy.deepcopy(data)
    d["refs"]["peritto"] = {"ext": "https://example.org/x", "label": "Δοκιμαστική"}
    check(any("peritto" in p and "δεν χρησιμοποιείται" in p for p in LC.structure(d)), "a reference that no note uses is reported")
    d = copy.deepcopy(data)
    d["lib"]["clauses"]["eggyisi"]["x"] += " {{agnosto_pedio}}"
    check(any("agnosto_pedio" in p for p in LC.structure(d)), "a clause asking for a field that the form does not have is reported")
    d = copy.deepcopy(data)
    d["templates"][0]["clauses"].append("den-yparxei-oros")
    check(any("den-yparxei-oros" in p for p in LC.structure(d)), "an unknown clause is reported")


def test_check_on_made_up_texts():
    with tempfile.TemporaryDirectory() as tmp:
        corpus = os.path.join(tmp, "corpus")
        write(os.path.join(corpus, "codes", "AK", "AK-0900.md"),
              '---\ntitle: "Άρθρο 900 - ΔΟΚΙΜΑΣΤΙΚΟΣ ΚΩΔΙΚΑΣ"\nlast_updated: "2029-01-01"\npublication_date: "2029-01-01"\n---\n\n# Άρθρο 900\n\nΟ δοκιμαστικός μισθωτής οφείλει να ποτίζει τη δοκιμαστική γλάστρα κάθε Τρίτη.\n')
        write(os.path.join(corpus, "gr", "FEK-A-9001-2030.md"),
              fek("##### Άρθρο 5 Δοκιμαστική διάταξη\nΤο δοκιμαστικό μίσθωμα καταβάλλεται σε δοκιμαστικά νομίσματα έως την πέμπτη ημέρα.\n", "FEK-A-9001-2030", "2030-01-10"))
        write(os.path.join(corpus, "gr", "FEK-A-9002-2031.md"),
              fek("##### Άρθρο 3 Τροποποίηση άρθρου 5 ν. 7001/2030\nΤο άρθρο 5 του ν. 7001/2030 (Α’ 9001) αντικαθίσταται ως εξής: «Το δοκιμαστικό μίσθωμα καταβάλλεται έως τη δέκατη ημέρα.»\n", "FEK-A-9002-2031", "2031-03-01"))
        catalog = [["FEK-A-9001-2030", "N", "7001", "2030-01-10", "Α 9001/2030", "ΔΟΚΙΜΑΣΤΙΚΟΣ ΝΟΜΟΣ"],
                   ["FEK-A-9002-2031", "N", "7002", "2031-03-01", "Α 9002/2031", "ΔΟΚΙΜΑΣΤΙΚΟΣ ΤΡΟΠΟΠΟΙΗΤΙΚΟΣ ΝΟΜΟΣ"]]
        data = {"refs": {
            "kodikas": {"doc": "code:AK", "art": "900", "label": "ΔΟΚ 900", "must": ["ποτίζει τη δοκιμαστική γλάστρα"]},
            "lathos": {"doc": "code:AK", "art": "900", "label": "ΔΟΚ 900 (λάθος φράση)", "must": ["κάθε Πέμπτη"]},
            "leipei": {"doc": "code:AK", "art": "901", "label": "ΔΟΚ 901", "must": ["οτιδήποτε"]},
            "nomos": {"doc": "FEK-A-9001-2030", "art": "5", "label": "ν. 7001/2030 άρθρο 5", "must": ["σε δοκιμαστικά νομίσματα"]},
            "exo": {"ext": "https://example.org/dokimi", "label": "Δοκιμαστική πηγή"}}}
        log = []
        res = LC.check(corpus, data, catalog, log=log.append)
        check(res["refs"] == 4 and res["stale_checked"] is True, "four law references were checked, the outside source is left alone: %r" % res)
        check(set(res["bad"]) == {"lathos", "leipei"}, "a missing phrase and a missing article are reported: %r" % res["bad"])
        check("κάθε Πέμπτη" in res["bad"]["lathos"] and "δεν βρέθηκε" in res["bad"]["leipei"], "the report says what is missing: %r" % res["bad"])
        check(set(res["stale"]) == {"nomos"} and res["stale"]["nomos"][0]["doc"] == "FEK-A-9002-2031" and res["stale"]["nomos"][0]["no"] == "7002",
              "a newer law that replaces the article is found: %r" % res["stale"])
        check(any("ΠΡΟΣΟΧΗ misthotiria lathos" in x for x in log) and any("ΠΑΛΙΟ ΚΕΙΜΕΝΟ misthotiria nomos" in x for x in log), "the log names the references: %r" % log)

        data["refs"]["nomos"]["ack"] = {"FEK-A-9002-2031": "Δοκιμαστικός λόγος: αλλάζει μόνο την ημέρα, που η σημείωση δεν αναφέρει."}
        check(LC.check(corpus, data, catalog, log=lambda x: None)["stale"] == {}, "an acknowledged amendment is not reported again")
        res = LC.check(corpus, data, None, log=lambda x: None)
        check(res["stale"] == {} and res["stale_checked"] is False and set(res["bad"]) == {"lathos", "leipei"}, "without the catalogue only the phrases are checked")


def test_main_writes_the_status():
    with tempfile.TemporaryDirectory() as tmp:
        status = os.path.join(tmp, "status.json")
        empty = os.path.join(tmp, "corpus")
        os.makedirs(os.path.join(empty, "gr"))
        r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "leases_check.py"), empty, "", status], capture_output=True, text=True)
        check(r.returncode == 0 and os.path.isfile(status), "the check never stops the build, even when no law text is there: %s%s" % (r.stdout[-300:], r.stderr[-300:]))
        with open(status, encoding="utf-8") as fh:
            st = json.load(fh)
        nlaw = sum(1 for x in real()["refs"].values() if not x.get("ext"))
        check(len(st["bad"]) == nlaw and st["stale_checked"] is False and st["problems"] == [] and len(st["checked"]) == 10,
              "with an empty corpus every law reference is marked, and the status says so: %d of %d" % (len(st["bad"]), nlaw))
        r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "leases_check.py"), empty, "", status, "--strict"], capture_output=True, text=True)
        check(r.returncode == 1, "--strict fails when something does not verify")


def test_real_templates_against_the_real_laws(corpus, v3):
    r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "leases_check.py"), corpus, v3, "--strict"], capture_output=True, text=True)
    check(r.returncode == 0 and "0 με φράση που λείπει, 0 με νεότερη τροποποίηση" in r.stdout, "every reference of the templates verifies against the law texts: %s" % r.stdout[-600:])


if __name__ == "__main__":
    test_structure_of_the_real_file()
    test_check_on_made_up_texts()
    test_main_writes_the_status()
    if len(sys.argv) > 2:
        test_real_templates_against_the_real_laws(sys.argv[1], sys.argv[2])
    print("leases_check_test: %d checks, %d failed" % (N[0], len(FAILED)))
    sys.exit(1 if FAILED else 0)
