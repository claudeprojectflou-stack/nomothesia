#!/usr/bin/env python3
"""Tests of pipeline/guides_stale.py (the «παλιό κείμενο» check of the procedure guides) on made-up texts.   Run:  python3 -I pipeline/guides_stale_test.py

ΟΛΑ τα κείμενα νόμων εδώ είναι ΔΟΚΙΜΑΣΤΙΚΑ (φτιαγμένα για το τεστ): οι αριθμοί νόμων 9001–9010/2030 δεν υπάρχουν, και οι «τροποποιήσεις» δεν είναι πραγματικές.
"""
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guides as G  # noqa: E402
import guides_stale as S  # noqa: E402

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


def fek(ident, date, body):
    return '---\ntitle: "ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ"\nidentifier: "%s"\npublication_date: "%s"\n---\n# ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ\n\n%s\n' % (ident, date, body)


def row(n, date, typ="N", title="ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ"):
    return ["FEK-A-%d-%s" % (n, date[:4]), typ, n, date, "Α %d/%s" % (n, date[:4]), title, "", 0]


KPOLD = "Κώδικα Πολιτικής Δικονομίας"


def make_corpus(d):
    for art in ("0209", "0215", "0216", "0217", "0218"):
        write(os.path.join(d, "codes", "KPolD", "KPolD-%s.md" % art), '---\nlast_updated: "2025-09-30"\n---\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ άρθρου %s.\n' % art)
    write(os.path.join(d, "codes", "EN", "EN-0001.md"), '---\npublication_date: "2025-01-02"\n---\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ χωρίς last_updated.\n')
    write(os.path.join(d, "codes", "EN", "EN-0002.md"), '---\nlast_updated: "2025-09-30"\n---\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.\n')
    write(os.path.join(d, "gr", "FEK-A-9001-2030.md"), fek("FEK-A-9001-2030", "2030-01-10", "##### Άρθρο 3\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ: η προθεσμία είναι τριάντα ημέρες από την επίδοση.\n"))
    # 9002: τροποποιεί ΚΠολΔ 215 (το 216 μέσα στα εισαγωγικά ΔΕΝ είναι στόχος), τα 207-210, προσθέτει το 215Α, αναφέρει το 216 χωρίς τροποποίηση,
    # και τροποποιεί το 215 του ΑΣΤΙΚΟΥ κώδικα (άλλος κώδικας, ίδιος αριθμός)
    write(os.path.join(d, "gr", "FEK-A-9002-2030.md"), fek("FEK-A-9002-2030", "2030-02-02",
        "##### Άρθρο 1\nΣτο άρθρο 215 του " + KPOLD + " η παράγραφος 1 αντικαθίσταται ως εξής: «Η αγωγή ασκείται με κατάθεση δικογράφου, όπως ορίζεται στο άρθρο 216 του " + KPOLD + ".»\n"
        "##### Άρθρο 2\nΤα άρθρα 207 έως 210 του " + KPOLD + " αντικαθίστανται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.»\n"
        "##### Άρθρο 3\nΣύμφωνα με το άρθρο 216 του " + KPOLD + " ισχύουν τα ήδη οριζόμενα.\n"
        "##### Άρθρο 4\nΠροσθήκη άρθρου 215Α στον " + KPOLD + ".\n"
        "##### Άρθρο 5\nΣτο άρθρο 215 του Αστικού Κώδικα η παράγραφος 2 αντικαθίσταται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.»\n"))
    # 9004: επικεφαλίδα με NBSP· και τίτλος στην ίδια γραμμή που ονομάζει τον κώδικα και το άρθρο
    write(os.path.join(d, "gr", "FEK-A-9004-2030.md"), fek("FEK-A-9004-2030", "2030-03-04",
        "##### Άρθρο%s5\nΤο άρθρο 3 του ν. 9001/2030 (Α΄ 9001) αντικαθίσταται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ νέο κείμενο.»\n"
        "##### Άρθρο 6 Τροποποίηση του άρθρου 216 του %s\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ: το περιεχόμενο εξηγείται παρακάτω.\n" % (NBSP, KPOLD)))
    write(os.path.join(d, "gr", "FEK-A-9007-2030.md"), fek("FEK-A-9007-2030", "2030-05-05", "##### Άρθρο 1\nΤο άρθρο 215 του " + KPOLD + " τροποποιείται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.»\n"))
    # 9011: ο αριθμός του άρθρου είναι στον τίτλο και το όνομα του κώδικα πολύ πιο κάτω (πάνω από 85 χαρακτήρες): το πιάνει μόνο ο έλεγχος της επικεφαλίδας
    write(os.path.join(d, "gr", "FEK-A-9011-2030.md"), fek("FEK-A-9011-2030", "2030-08-08",
        "##### Άρθρο 1 Τροποποίηση του άρθρου 217\nΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ " + "γέμισμα " * 20 + "και μετά η αναφορά στον " + KPOLD + ".\n"))
    # δεν μετρούν: πριν από τη βάση του κώδικα (2019)· ΚΥΑ (όχι νόμος)· «τροποποίηση» του 9001 που είναι ΠΡΙΝ δημοσιευθεί ο 9001
    write(os.path.join(d, "gr", "FEK-A-9006-2018.md"), fek("FEK-A-9006-2018", "2018-06-01", "##### Άρθρο 1\nΤο άρθρο 215 του " + KPOLD + " αντικαθίσταται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.»\n"))
    write(os.path.join(d, "gr", "FEK-B-9009-2030.md"), fek("FEK-B-9009-2030", "2030-06-06", "##### Άρθρο 1\nΤο άρθρο 215 του " + KPOLD + " αντικαθίσταται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.»\n"))
    write(os.path.join(d, "gr", "FEK-A-9008-2030.md"), fek("FEK-A-9008-2030", "2030-01-05", "##### Άρθρο 1\nΤο άρθρο 3 του ν. 9001/2030 αντικαθίσταται ως εξής: «ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ.»\n"))


CATALOG = [row(9001, "2030-01-10"), row(9002, "2030-02-02"), row(9004, "2030-03-04"), row(9006, "2018-06-01"), row(9007, "2030-05-05"),
           row(9008, "2030-01-05"), row(9011, "2030-08-08"), ["FEK-B-9009-2030", "YA", 9009, "2030-06-06", "Β 9009/2030", "ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ", "", 0], row(9010, "2030-07-07")]   # το 9010: χωρίς αρχείο


def ref(doc, art, **kw):
    return dict({"doc": doc, "art": art, "label": doc + " " + art, "must": ["ΔΟΚΙΜΑΣΤΙΚΟ ΚΕΙΜΕΝΟ"]}, **kw)


GUIDES = [{"id": "g1", "refs": {
    "r1": ref("code:KPolD", "215"), "r2": ref("FEK-A-9001-2030", "3"), "r3": ref("code:KPolD", "209"), "r4": ref("code:KPolD", "216"),
    "r5": ref("FEK-A-9004-2030", "5", about={"doc": "code:KPolD", "art": "215"}),
    "r6": ref("code:KPolD", "215", ack={"FEK-A-9002-2030": "δεν αλλάζει όσα λέει ο οδηγός"}),
    "r7": ref("code:KPolD", "217"), "r8": ref("code:KPolD", "218"), "x": {"ext": "https://example.org/x", "label": "Εκτός βάσης"}}}]


def test_small_helpers():
    check(S.canon("12a") == "12Α" and S.canon(" 215 Α ") == "215Α" and S.canon(5) == "5", "canon turns Latin look-alike letters into Greek ones: %r %r" % (S.canon("12a"), S.canon(" 215 Α ")))
    check(S.parse_list("237 και 238") == {"237", "238"}, "list with «και»")
    check(S.parse_list("207 έως 210") == {"207", "208", "209", "210"} and S.parse_list("5-7") == {"5", "6", "7"}, "ranges are expanded")
    check(S.parse_list("1 έως 500") == {"1", "500"}, "a range wider than 200 is not expanded (probably a different kind of number)")
    check(S.parse_list("12Α, 13") == {"12Α", "13"} and S.parse_list("12Α έως 12Γ") == {"12Α", "12Γ"}, "lettered articles are kept as they are")
    check(S.LIST_RE.search("Το άρθρο 215 και 216 του").group(1).strip() == "215 και 216", "LIST_RE reads «άρθρο 215 και 216»")
    check(S.LIST_RE.search("Τα άρθρα 207 έως 210 του") is not None and S.LIST_RE.search("Άρθρο 215") is None, "plural form yes; the heading «Άρθρο» (capital) is not a reference")
    check(S.LIST_RE.search("σύμφωνα με το άρθρο 4194/2013") is None, "a law number «4194/2013» is not an article number")
    check(S.minus_days("2025-09-30", 400) == "2024-08-26", "minus_days: %s" % S.minus_days("2025-09-30", 400))
    with tempfile.TemporaryDirectory() as d:
        make_corpus(d)
        check(S.code_snapshot(d, "KPolD", "215") == "2025-09-30" and S.code_snapshot(d, "KPolD", "215Α") == "2025-09-30", "the snapshot date is read from last_updated")
        check(S.code_snapshot(d, "EN", "1") == "2025-01-02", "publication_date is the second choice")
        check(S.code_snapshot(d, "KPolD", "999") is None and S.code_snapshot(d, "KPolD", "Α") is None, "no file or no number gives None")
        check(S.covered_date(d, ref("code:KPolD", "215"), {}) == "2019-01-01", "a code with a known base date is covered from that date, not from the snapshot")
        check(S.covered_date(d, ref("code:EN", "2"), {}) == "2024-08-26", "another code: the snapshot minus %d days" % S.MARGIN_DAYS)
        check(S.covered_date(d, ref("code:KPolD", "999"), {}) == "0000-00-00", "a code article without a snapshot is covered from nowhere (everything counts)")
        rows = {r[0]: r for r in CATALOG}
        check(S.covered_date(d, ref("FEK-A-9001-2030", "3"), rows) == "2030-01-10", "a ΦΕΚ is covered up to its own date")
        check(S.covered_date(d, ref("FEK-A-9004-2030", "5", about={"doc": "code:KPolD", "art": "215"}), rows) == "2030-03-04", "a ref that reads a newer law is covered up to that law")
        check(S.covered_date(d, ref("FEK-A-0000-2030", "1"), rows) == "9999-12-31", "a ΦΕΚ that is not in the catalog is never reported as old")


def test_names():
    rx = S.name_regex("code:KPolD", None)
    import re
    for s in ("Κώδικα  Πολιτικής\nΔικονομίας", "Κ.Πολ.Δ.", "ΚΠολΔ", "Κ. Πολ. Δ"):
        check(re.search(rx, s) is not None, "code name matches %r" % s)
    check(re.search(rx, "Αστικού Κώδικα") is None, "another code does not match")
    check(re.search(S.name_regex("code:ZZ", None), "ο κώδικας ZZ") is not None, "an unknown code is matched by its own key")
    r = row(9001, "2030-01-10", title="Κύρωση Κώδικα Δοκιμαστικού Δικαίου και άλλες διατάξεις")
    rx = S.name_regex("FEK-A-9001-2030", r)
    check(re.search(rx, "ν. 9001 / 2030") and re.search(rx, "του Κώδικα   Δοκιμαστικού\nΔικαίου") and re.search(rx, "9001/2030"), "a law is found by number/year and by the name of the code it ratifies")
    check(re.search(rx, "19001/2030") is None and re.search(rx, "9001/2031") is None, "wrong number or year is not matched")
    check(S.name_regex("FEK-A-9001-2030", None) is None and S.name_regex("FEK-A-9001-2030", None, ["ν. 9001/2030"]) is not None, "no row and no extra names gives None")
    check(len(list(S.blocks(fek("x", "2030-01-01", "##### Άρθρο 1\nα\n##### Άρθρο%s2 Τίτλος\nβ\n##### Άρθρο 3\nγ" % NBSP)))) == 3, "blocks: three articles")
    check([a for a, _ in S.blocks("##### Άρθρο%s2 Τίτλος\nβ\n##### Άρθρο 3\nγ" % NBSP)] == ["Άρθρο 2", "Άρθρο 3"], "blocks: NBSP and same-line titles give clean labels")


def test_scan():
    with tempfile.TemporaryDirectory() as d:
        make_corpus(d)
        specs, info = S.collect_specs(d, GUIDES, CATALOG)
        check(set(specs) == {"code:KPolD", "FEK-A-9001-2030"}, "one spec per law that is cited or read: %s" % sorted(specs))
        check(specs["code:KPolD"]["arts"] == {"215", "209", "216", "217", "218"} and specs["code:KPolD"]["since"] == "2019-01-01", "KPolD spec: %s" % specs["code:KPolD"])
        check(info[("g1", "r5")] == ("code:KPolD", "215", "2030-03-04") and ("g1", "x") not in info, "about turns a reference into one about another article; ext refs are left out")
        found = S.scan(d, CATALOG, specs)
        k = found["code:KPolD"]
        check([x[1] for x in k.get("215", [])] == ["FEK-A-9002-2030", "FEK-A-9007-2030"], "KPolD 215: %s" % k.get("215"))
        check([(x[1], x[2]) for x in k.get("209", [])] == [("FEK-A-9002-2030", "Άρθρο 2")], "KPolD 209 is inside «άρθρα 207 έως 210»: %s" % k.get("209"))
        check([(x[1], x[2]) for x in k.get("216", [])] == [("FEK-A-9004-2030", "Άρθρο 6")], "KPolD 216 only where it is really amended (not in quotes, not in a plain reference): %s" % k.get("216"))
        check("218" not in k and "215Α" not in k, "an article that nobody touches, and 215Α is not 215")
        check([(x[1], x[2]) for x in k.get("217", [])] == [("FEK-A-9011-2030", "Άρθρο 1")], "the heading form finds an article whose code name is far away: %s" % k.get("217"))
        check(all(x[1] not in ("FEK-A-9006-2018", "FEK-B-9009-2030", "FEK-A-9010-2030") for v in k.values() for x in v), "too old, not a law (ΚΥΑ), no file: all ignored")
        f = found["FEK-A-9001-2030"]
        check(list(f) == ["3"] and f["3"] == [("2030-03-04", "FEK-A-9004-2030", "Άρθρο 5", "Α 9004/2030", 9004)], "a law that amends a ΦΕΚ is found through the NBSP heading: %s" % f)
        check(all(x[1] != "FEK-A-9008-2030" for x in f["3"]), "a text dated before the law it «amends» is ignored")
        i = lambda r: info[("g1", r)]
        got = lambda r, ack=None: [x["doc"] for x in S.stale_for(i(r), found, ack)]
        check(got("r1") == ["FEK-A-9002-2030", "FEK-A-9007-2030"], "r1 (snapshot): both amendments are newer than the covered date: %s" % got("r1"))
        check(got("r1", {"FEK-A-9002-2030": "λόγος"}) == ["FEK-A-9007-2030"], "ack removes only the acknowledged amendment")
        check(got("r5") == ["FEK-A-9007-2030"], "a reference that reads the newer law is covered up to its date: %s" % got("r5"))
        check(got("r2") == ["FEK-A-9004-2030"] and got("r3") == ["FEK-A-9002-2030"] and got("r4") == ["FEK-A-9004-2030"], "r2, r3, r4")
        check(got("r7") == ["FEK-A-9011-2030"] and got("r8") == [], "r7 comes from the heading form; an article that nobody amended (r8) is clean")
        st = S.stale_for(i("r2"), found)[0]
        check(st == {"doc": "FEK-A-9004-2030", "date": "2030-03-04", "art": "Άρθρο 5", "fek": "Α 9004/2030", "no": 9004}, "the report has what the page shows: %s" % st)
        check(S.scan(d, CATALOG, {}) == {} and S.scan(d, [], specs) == {"code:KPolD": {}, "FEK-A-9001-2030": {}}, "no specs or no catalog finds nothing")


def test_build_integration():
    with tempfile.TemporaryDirectory() as d:
        make_corpus(d)
        g = json.loads(json.dumps(GUIDES[0]))
        g.update({"group": "dikes", "title": "Δοκιμαστικός", "short": "Σύντομα", "lead": "Εισαγωγή", "lawyer": "Ναι", "win": ["Κάτι"], "mistakes": ["Κάτι"],
                  "links": [{"t": "Επίσημη σελίδα", "u": "https://example.org/"}], "checked": "2030-01-01", "profs": ["dikaio"],
                  "steps": [{"t": "Βήμα", "d": "Κείμενο", "r": ["r1", "r2"]}]})
        gdir = os.path.join(d, "guides")
        write(os.path.join(gdir, "a.json"), json.dumps({"groups": [{"id": "dikes", "title": "Δίκες"}], "guides": [g]}, ensure_ascii=False))
        res, problems = G.build(d, gdir, {"dikaio"}, CATALOG, log=lambda *a: None)
        out = res["guides"][0]
        check(problems == [] and out["bad"] == [], "the test guide is structurally fine: %s %s" % (problems, out["bad"]))
        check(out["stale"] == ["r1", "r2", "r3", "r4", "r5", "r6", "r7"], "the guide lists the references that need a new look: %s" % out["stale"])
        check([x["doc"] for x in out["refs"]["r1"]["stale"]] == ["FEK-A-9002-2030", "FEK-A-9007-2030"], "r1 stale on the page")
        check([x["doc"] for x in out["refs"]["r6"]["stale"]] == ["FEK-A-9007-2030"], "the author's ack is used: %s" % out["refs"]["r6"]["stale"])
        check(out["refs"]["r8"]["stale"] == [] and out["refs"]["x"]["stale"] == [], "clean and external references have an empty list")
        check("ack" not in out["refs"]["r6"] and "about" not in out["refs"]["r5"], "ack and about are for the build only, not for the page")
        res, _ = G.build(d, gdir, {"dikaio"}, None, log=lambda *a: None)
        check("stale" not in res["guides"][0], "without a catalog the check is not run (and nothing is claimed)")


if __name__ == "__main__":
    test_small_helpers()
    test_names()
    test_scan()
    test_build_integration()
    print("guides_stale_test: %d checks, %d failed" % (N[0], len(FAILED)))
    sys.exit(1 if FAILED else 0)
