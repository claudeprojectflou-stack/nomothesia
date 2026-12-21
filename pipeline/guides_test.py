#!/usr/bin/env python3
"""Tests of pipeline/guides.py on made-up texts (no real corpus needed).   Run:  python3 -I pipeline/guides_test.py

ΟΛΑ τα κείμενα νόμων εδώ είναι ΔΟΚΙΜΑΣΤΙΚΑ (φτιαγμένα για το τεστ): δεν είναι πραγματικές διατάξεις και δεν πρέπει να χρησιμοποιηθούν ως τέτοιες.
Ο έλεγχος «παλιού κειμένου» (guides_stale.py) έχει δικό του αρχείο τεστ: guides_stale_test.py.
"""
import copy
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guides as G  # noqa: E402

N = [0]
FAILED = []
NBSP = "\xa0"


def check(cond, msg):
    N[0] += 1
    if not cond:
        FAILED.append(msg)
        print("FAIL:", msg)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def fek(body, ident="FEK-A-9001-2030", date="2030-01-10"):
    return ('---\ntitle: "ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ"\nidentifier: "%s"\npublication_date: "%s"\n---\n# ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ\n\n%s\n' % (ident, date, body))


def test_text_helpers():
    check(G.fold("ΆΈΉΊΌΎΏ ΪΫ") == "αεηιουω ιυ", "fold removes accents, keeps length: " + G.fold("ΆΈΉΊΌΎΏ ΪΫ"))
    check(G.fold("ΣΟΦΟΣ") == "σοφοσ" and G.fold("σοφός") == "σοφοσ", "fold treats the final sigma like sigma")
    check(len(G.fold("Ένα ΐ ΰ ώ")) == len("Ένα ΐ ΰ ώ"), "fold keeps the length (positions of the original stay valid)")
    check(G.norm("Τα εισο?δήματα, ΤΟΥ Πολίτη;") == " τα εισοδηματα του πολιτη ", "norm: «?» inside a word is a PDF hyphen and disappears: %r" % G.norm("Τα εισο?δήματα, ΤΟΥ Πολίτη;"))
    check(G.norm("Τι? Ναι") == " τι ναι ", "norm: a real question mark is only punctuation")
    check(G.strip_front("---\na: b\n---\nΚείμενο").strip() == "Κείμενο", "strip_front removes the front matter")
    check(G.strip_front("Χωρίς front matter") == "Χωρίς front matter", "strip_front leaves other text alone")


def test_articles():
    text = ("# ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ\n"
            "##### Άρθρο 1\nΤίτλος Α\n"
            "##### Άρθρο 2 Τίτλος στην ίδια γραμμή\nΣώμα δύο\n"
            "##### Άρθρο%s3\nΣώμα με κενό NBSP στην επικεφαλίδα\n"
            "##### Άρθρο 12Α Τίτλος με γράμμα\nΣώμα δώδεκα Α\n"
            "##### Άρθρο 12 Β\nΣώμα δώδεκα Β με κενό πριν το γράμμα\n"
            "##### Άρθρο 13 Εκτός γράμματος\nΣώμα δεκατρία\n"
            "##### Άρθρο 20\n"
            "#### ΚΕΦΑΛΑΙΟ Β\nΚείμενο εκτός άρθρου\n"
            "##### Άρθρο 1\nΤίτλος Α\nΣώμα του άρθρου ένα, μετά τον πίνακα περιεχομένων\n" % NBSP)
    got = G.articles(text)
    labels = [a for a, _ in got]
    check(labels == ["Άρθρο 1", "Άρθρο 2", "Άρθρο 3", "Άρθρο 12Α", "Άρθρο 12Β", "Άρθρο 13", "Άρθρο 1"], "labels: %s" % labels)
    body = dict((a + "|" + str(i), b) for i, (a, b) in enumerate(got))
    check(got[1][1].startswith("Τίτλος στην ίδια γραμμή"), "the title on the same line is part of the body")
    check("NBSP" in got[2][1], "an article heading with a non-breaking space is read")
    check(all("εκτός άρθρου" not in b for _, b in got), "text under another heading (chapter) belongs to no article")
    check(all(a != "Άρθρο 20" for a in labels), "a heading without any body gives nothing")
    check("Σώμα του άρθρου ένα" in got[-1][1] and len(got[0][1]) < 20, "the contents-table heading is short, the real one is long: %r" % got[0][1])
    check(body and G.articles("") == [] and G.articles("Χωρίς επικεφαλίδες\nκανένα άρθρο") == [], "no headings, no articles")


def make_corpus(d):
    write(os.path.join(d, "codes", "KPolD", "KPolD-0215.md"), '---\nlast_updated: "2025-09-30"\n---\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ: η αγωγή ασκείται με κατάθεση δικογράφου στη γραμματεία του δικαστηρίου.\n')
    write(os.path.join(d, "gr", "FEK-A-9001-2030.md"), fek(
        "##### Άρθρο 3\nΤίτλος του άρθρου\n\n##### Άρθρο 3\nΤίτλος του άρθρου\nΗ προθεσμία για την ανακοπή είναι τριάντα ημέρες και τα εισο?δήματα δεν μετρούν.\n"
        "##### Άρθρο 4\nΜέσα σε αυτό υπάρχει παράθεμα: «##### Άρθρο 99\nΗ ειδική διάταξη του παραθέματος ορίζει προθεσμία πέντε ημερών.»\n"))
    write(os.path.join(d, "gr", "FEK-A-9002-2030.md"), fek("##### Άρθρο 1\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ" + " " + "γέμισμα " * 600 + "\nΗ τελευταία φράση βρίσκεται πολύ μακριά.\n",
                                                           "FEK-A-9002-2030", "2030-02-02"))


def test_article_text_and_check_ref():
    with tempfile.TemporaryDirectory() as d:
        make_corpus(d)
        t = G.article_text(d, "code:KPolD", "215")
        check(t and "κατάθεση δικογράφου" in t and "last_updated" not in t, "code article is read without its front matter")
        check(G.article_text(d, "code:KPolD", "999") is None and G.article_text(d, "code:NOPE", "1") is None, "missing code article gives None")
        t = G.article_text(d, "FEK-A-9001-2030", "3")
        check(t and "τριάντα ημέρες" in t and t.count("Τίτλος του άρθρου") == 1, "only the real body of the article is used, not the contents-table entry: %r" % t)
        check(G.article_text(d, "FEK-A-9001-2030", "77") is None and G.article_text(d, "FEK-A-0000-2030", "1") is None, "missing article or document gives None")
        t = G.article_text(d, "FEK-A-9001-2030", "99", anchor="Η ειδική διάταξη του παραθέματος")
        check(t and "προθεσμία πέντε ημερών" in t, "an anchor finds a provision inside a quotation")
        check(G.article_text(d, "FEK-A-9001-2030", "", anchor="φράση που δεν υπάρχει") is None, "an anchor that is missing gives None")

        ok, why = G.check_ref(d, {"doc": "code:KPolD", "art": "215", "must": ["ασκείται με κατάθεση δικογράφου"]})
        check(ok and why == "", "phrases that exist pass: " + why)
        ok, why = G.check_ref(d, {"doc": "code:KPolD", "art": "215", "must": ["ασκείται με κατάθεση", "δεκαπέντε ημέρες"]})
        check(not ok and "δεκαπέντε ημέρες" in why and "ασκείται με κατάθεση" not in why, "only the missing phrase is reported: " + why)
        ok, why = G.check_ref(d, {"doc": "code:KPolD", "art": "215", "must": ["κατάθεση δικογράφ"]})
        check(not ok, "a phrase must be made of whole words (half a word does not pass)")
        ok, why = G.check_ref(d, {"doc": "FEK-A-9001-2030", "art": "3", "must": ["τα εισοδήματα δεν μετρούν"]})
        check(ok, "the PDF hyphen «?» inside a word does not break the check: " + why)
        ok, why = G.check_ref(d, {"doc": "FEK-A-9001-2030", "art": "3", "must": ["ΤΡΙΑΝΤΑ ημερών"]})
        check(not ok, "another word form does not pass (the author must write the real words)")
        ok, why = G.check_ref(d, {"doc": "FEK-A-9001-2030", "art": "77", "must": ["x"]})
        check(not ok and "77" in why, "a missing article is reported: " + why)
        ok, why = G.check_ref(d, {"ext": "https://example.org/x", "label": "Εκτός βάσης"})
        check(ok, "external sources are not checked")
        ok, why = G.check_ref(d, {"doc": "FEK-A-9001-2030", "anchor": "Η ειδική διάταξη του παραθέματος", "must": ["προθεσμία πέντε ημερών"]})
        check(ok, "a reference by anchor is checked in the text after the anchor: " + why)
        ok, why = G.check_ref(d, {"doc": "FEK-A-9002-2030", "anchor": "ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ γέμισμα", "must": ["βρίσκεται πολύ μακριά"]})
        check(not ok, "a phrase beyond the anchor window (%d characters) is not accepted" % G.ANCHOR_WINDOW)


GOOD = {
    "id": "g1", "group": "dikes", "title": "Δοκιμαστικός οδηγός", "short": "Σύντομα", "lead": "Εισαγωγή", "lawyer": "Ναι",
    "steps": [{"t": "Βήμα 1", "d": "Κάνε κάτι", "r": ["a"]}], "win": ["Κάτι"], "mistakes": ["Κάτι άλλο"],
    "links": [{"t": "Επίσημη σελίδα", "u": "https://example.org/"}], "checked": "2030-01-01", "profs": ["dikaio"],
    "refs": {"a": {"doc": "code:KPolD", "art": "215", "label": "ΚΠολΔ 215", "must": ["κατάθεση δικογράφου"]}},
}


def errs(mut=None, ids=("g1",), profs=("dikaio",)):
    g = copy.deepcopy(GOOD)
    if mut:
        mut(g)
    return G.validate(g, set(ids), set(profs))


def test_validate():
    check(errs() == [], "a complete guide has no errors: %s" % errs())
    for f in G.REQUIRED:
        e = errs(lambda g, f=f: g.pop(f))
        check(any("«%s»" % f in x for x in e), "missing field %s is reported: %s" % (f, e))
    check(any("t/d" in x for x in errs(lambda g: g["steps"].append({"t": "Μόνο τίτλος"}))), "a step without text is reported")
    check(any("άγνωστη παραπομπή" in x for x in errs(lambda g: g["steps"][0].__setitem__("r", ["zzz"]))), "a step that cites an unknown reference is reported")
    check(any("δεν έχει βήματα" in x for x in errs(lambda g: g.__setitem__("steps", []))), "no steps is an error")
    check(any("https" in x for x in errs(lambda g: g["links"].append({"t": "Κακός", "u": "http://example.org"}))), "a non-https link is reported")
    check(any("άγνωστος κλάδος" in x for x in errs(lambda g: g.__setitem__("profs", ["xyz"]))), "an unknown profession key is reported")
    check(errs(lambda g: g.__setitem__("profs", ["xyz"]), profs=()) == [], "without a list of professions the keys are not checked")
    check(any("δεν υπάρχει" in x for x in errs(lambda g: g.__setitem__("see", ["g404"]))), "a «see also» guide that does not exist is reported")
    check(errs(lambda g: g.__setitem__("see", ["g1"])) == [], "a «see also» guide that exists is fine")
    check(any("art" in x and "anchor" in x for x in errs(lambda g: g["refs"]["a"].pop("art"))), "a reference needs art or anchor")
    check(errs(lambda g: (g["refs"]["a"].pop("art"), g["refs"]["a"].__setitem__("anchor", "κάτι"))) == [], "an anchor can replace art")
    check(any("must" in x for x in errs(lambda g: g["refs"]["a"].pop("must"))), "a reference needs phrases to check")
    check(any("ack" in x for x in errs(lambda g: g["refs"]["a"].__setitem__("ack", {"FEK-A-1-2030": "  "}))), "an ack without a reason is reported")
    check(any("about" in x for x in errs(lambda g: g["refs"]["a"].__setitem__("about", {"doc": "code:KPolD"}))), "about needs doc and art")
    check(any("label" in x for x in errs(lambda g: g["refs"].__setitem__("e", {"ext": "https://example.org/x"}))), "an external reference needs a label")
    check(any("https" in x for x in errs(lambda g: g["refs"].__setitem__("e", {"ext": "http://example.org/x", "label": "Χ"}))), "an external reference must be https")
    check(errs(lambda g: g["refs"].__setitem__("e", {"ext": "https://example.org/x", "label": "Χ"})) == [], "a good external reference passes without doc and must")


def test_build_and_main():
    with tempfile.TemporaryDirectory() as d:
        make_corpus(d)
        gdir = os.path.join(d, "guides")
        g2 = copy.deepcopy(GOOD)
        g2.update({"id": "g2", "see": ["g1"]})
        g2["refs"] = {"b": {"doc": "FEK-A-9001-2030", "art": "3", "label": "ν. 9001/2030 άρθρο 3", "must": ["τριάντα ημέρες"]},
                      "x": {"ext": "https://example.org/x", "label": "Εκτός βάσης"}}
        g2["steps"] = [{"t": "Βήμα", "d": "Κείμενο", "r": ["b", "x"]}]
        write(os.path.join(gdir, "a.json"), json.dumps({"groups": [{"id": "dikes", "title": "Δίκες"}], "guides": [copy.deepcopy(GOOD), g2]}, ensure_ascii=False))
        res, problems = G.build(d, gdir, {"dikaio"}, None, log=lambda *a: None)
        check(problems == [], "a good set of guides has no problems: %s" % problems)
        check([g["id"] for g in res["guides"]] == ["g1", "g2"] and res["v"] == 1, "guides come out in file order")
        check(res["byDoc"] == {"code:KPolD": ["g1"], "FEK-A-9001-2030": ["g2"]}, "byDoc lists the guides that cite each law: %s" % res["byDoc"])
        r = res["guides"][0]["refs"]["a"]
        check("must" not in r and "ack" not in r and "about" not in r and r["ok"] is True and r["art"] == "215", "the page gets no checking data (must/ack/about): %s" % r)
        check(res["guides"][0]["bad"] == [] and "file" not in res["guides"][0], "bad list is empty and the source file name is not published")

        broken = copy.deepcopy(GOOD)
        broken["id"] = "g3"
        broken["refs"]["a"]["must"] = ["φράση που δεν υπάρχει στο άρθρο"]
        broken["group"] = "nowhere"
        write(os.path.join(gdir, "b.json"), json.dumps({"guides": [broken, copy.deepcopy(GOOD)]}, ensure_ascii=False))
        res, problems = G.build(d, gdir, {"dikaio"}, None, log=lambda *a: None)
        check(any("ίδιο id" in p for p in problems), "two guides with the same id are reported: %s" % problems)
        check(any("g3" in p and "nowhere" in p for p in problems), "an unknown group is reported")
        g3 = [g for g in res["guides"] if g["id"] == "g3"][0]
        check(g3["bad"] == ["a"] and g3["refs"]["a"]["ok"] is False, "a reference whose phrase is missing is marked, not dropped")
        os.remove(os.path.join(gdir, "b.json"))

        v3 = os.path.join(d, "v3")
        write(os.path.join(v3, "manifest-3.json"), json.dumps({"profs": {"dikaio": {}}, "x": 1}))
        cmd = [sys.executable, "-I", os.path.join(HERE, "guides.py"), d, gdir, v3]
        r = subprocess.run(cmd + ["--strict"], capture_output=True, text=True)
        check(r.returncode == 0 and "2 οδηγοί, 3 παραπομπές, 0 με φράση που λείπει" in r.stdout, "command line, clean run: %s %s" % (r.returncode, r.stdout + r.stderr))
        out = json.load(open(os.path.join(v3, "odigoi-1.json"), encoding="utf-8"))
        man = json.load(open(os.path.join(v3, "manifest-3.json"), encoding="utf-8"))
        check(len(out["guides"]) == 2 and man["guides"][0] == "v3/odigoi-1.json" and man["guides"][1] == os.path.getsize(os.path.join(v3, "odigoi-1.json")) and man["x"] == 1,
              "odigoi-1.json is written and the manifest points to it without losing other keys: %s" % man)

        bad = copy.deepcopy(GOOD)
        bad["refs"]["a"]["must"] = ["ασκείται με κατάθεση δικογράφου", "δέκα ημέρες"]
        write(os.path.join(gdir, "a.json"), json.dumps({"groups": [{"id": "dikes", "title": "Δίκες"}], "guides": [bad]}, ensure_ascii=False))
        r = subprocess.run(cmd, capture_output=True, text=True)
        check(r.returncode == 0 and "ΠΡΟΣΟΧΗ g1 a" in r.stdout and "1 με φράση που λείπει" in r.stdout, "without --strict a missing phrase is only reported: %s" % r.stdout)
        r = subprocess.run(cmd + ["--strict"], capture_output=True, text=True)
        check(r.returncode == 1, "with --strict a missing phrase stops the build")
        bad["profs"] = ["xyz"]
        bad["refs"]["a"]["must"] = ["ασκείται με κατάθεση δικογράφου"]
        write(os.path.join(gdir, "a.json"), json.dumps({"groups": [{"id": "dikes", "title": "Δίκες"}], "guides": [bad]}, ensure_ascii=False))
        r = subprocess.run(cmd + ["--strict"], capture_output=True, text=True)
        check(r.returncode == 1 and "ΣΦΑΛΜΑ οδηγών" in r.stdout and "xyz" in r.stdout, "a structural error stops --strict: %s" % r.stdout)


if __name__ == "__main__":
    test_text_helpers()
    test_articles()
    test_article_text_and_check_ref()
    test_validate()
    test_build_and_main()
    print("guides_test: %d checks, %d failed" % (N[0], len(FAILED)))
    sys.exit(1 if FAILED else 0)
