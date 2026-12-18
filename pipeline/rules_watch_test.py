"""Tests of pipeline/rules_watch.py on made-up ΦΕΚ (nothing from the real corpus is needed).
Usage: python3 -I pipeline/rules_watch_test.py
"""
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
WATCH = os.path.join(HERE, "rules_watch.py")

CODE = "Κώδικα Εργατικού Δικαίου (π.δ. 62/2025, Α΄ 121)"


def fek(n, date, body, year=2026, amends=""):
    return ("---\ntitle: \"Νόμοι — ΦΕΚ A' %d/%d\"\nidentifier: \"FEK-A-%d-%d\"\npublication_date: \"%s\"\nfek_number: \"%d\"\n"
            "fek_label: \"Α %d/%d\"\namends: \"%s\"\n---\n# Νόμοι — ΦΕΚ A' %d/%d\n\n%s\n" % (n, year, n, year, date, n, n, year, amends, n, year, body))


# name -> (publication date, number, text, expected level)
CASES = {
    "title-form amendment of 141": ("2026-12-17", 300, "##### Άρθρο 1\nΤροποποίηση άρθρου 141 Κώδικα Εργατικού Δικαίου\n\n##### Άρθρο 1\nΤροποποίηση άρθρου 141 Κώδικα Εργατικού Δικαίου\n"
                                    "Το άρθρο 141 του " + CODE + " αντικαθίσταται ως εξής: «Άρθρο 141 ...»", "high"),
    "body-form amendment of 150": ("2026-12-17", 301, "##### Άρθρο 5\nΣτο άρθρο 150 του " + CODE + ", περί επιδόματος αδείας, επέρχονται οι ακόλουθες τροποποιήσεις: α) ...", "high"),
    "letter suffix 141Α": ("2026-12-18", 302, "##### Άρθρο 2\nΠροσθήκη άρθρου 141Α στον Κώδικα Εργατικού Δικαίου\nΤο άρθρο 141Α του " + CODE + " τροποποιείται ως εξής", "high"),
    "new article next to a watched one (141 Β)": ("2026-12-18", 303, "##### Άρθρο 3\nΠροσθήκη άρθρου 141Β στον Κώδικα Εργατικού Δικαίου\n", "high"),
    "range of articles 142 έως 145": ("2026-12-18", 304, "##### Άρθρο 4\nΤα άρθρα 142 έως 145 του " + CODE + " αντικαθίστανται ως εξής: «...»", "high"),
    "list of changes without articles": ("2026-12-18", 305, "##### Άρθρο 6\nΣτον Κώδικα Εργατικού Δικαίου (π.δ. 62/2025, Α΄ 121) επέρχονται οι ακόλουθες τροποποιήσεις: α) Το άρθρο 143 αντικαθίσταται.", "high"),
    "change of ν. 5239/2025 art. 7": ("2026-12-18", 306, "##### Άρθρο 7\nΤο άρθρο 7 του ν. 5239/2025 (Α΄ 178) αντικαθίσταται ως εξής: «...»", "high"),
    "reference only": ("2026-12-17", 307, "##### Άρθρο 8\nΟ εργαζόμενος λαμβάνει αποδοχές σύμφωνα με το άρθρο 141 του " + CODE + ". Η παρούσα ρύθμιση ισχύει από την 1η Ιανουαρίου.", "medium"),
    "reference to a range of dismissal articles": ("2026-12-17", 308, "##### Άρθρο 9\nΣύμφωνα με τα άρθρα 323 έως 351 του " + CODE + ". Στην περίπτωση αυτήν υποβάλλεται αίτημα.", "medium"),
    "quoted inside an amendment of another law": ("2026-12-17", 309, "##### Άρθρο 10\nΣτην περ. α) οι λέξεις «άρθρων 134 του Κώδικα Ατομικού Εργατικού Δικαίου» αντικαθίστανται από τις λέξεις «άρθρων 141 του " + CODE + "», και προστίθεται παράγραφος.", "medium"),
    "past tense is a reference": ("2026-12-17", 310, "##### Άρθρο 11\nΕφαρμόζεται το άρθρο 194 του Κώδικα Εργατικού Δικαίου, το οποίο τροποποιήθηκε με το άρθρο 7 του ν. 5239/2025.", "medium"),
    "other article of the Code": ("2026-12-17", 311, "##### Άρθρο 12\nΤροποποίηση άρθρου 322 Κώδικα Εργατικού Δικαίου\nΣτο άρθρο 322 του " + CODE + " επέρχονται οι ακόλουθες τροποποιήσεις: α) ...", "medium"),
    "directive articles are not the Code's": ("2026-12-17", 312, "##### Άρθρο 13\nΤροποποίηση άρθρου 37 Κώδικα Εργατικού Δικαίου (άρθρα 4, 6, 8 και 11 Οδηγίας (ΕΕ) 2023/970)", "medium"),
    "other code, article 141": ("2026-12-17", 313, "##### Άρθρο 14\nΤο άρθρο 141 του Κώδικα Ποινικής Δικονομίας αντικαθίσταται ως εξής: «...»", None),
    "vocabulary only": ("2026-12-18", 314, "##### Άρθρο 15\nΤο επίδομα εορτών και το δώρο Χριστουγέννων δεν υπολογίζονται στον κατώτατο μισθό.", "low"),
    "nothing to do with it": ("2026-12-18", 315, "##### Άρθρο 16\nΚυρώνεται ο προϋπολογισμός του έτους 2027.", None),
    "long row of numbers (speed)": ("2026-12-18", 316, "##### Άρθρο 17\nΤα άρθρα " + " ".join(str(1000000 + i) for i in range(4000)) + " και " + ", ".join(str(i) for i in range(1, 900)) + " του πίνακα.", None),
    # published before the review: not looked at, even if it amends 141
    "old law": ("2026-12-10", 250, "##### Άρθρο 1\nΤροποποίηση άρθρου 141 Κώδικα Εργατικού Δικαίου\n", "OLD"),
    # the day of the last review: only a ΦΕΚ numbered after the last one that was reviewed (Α 216/2026)
    "same day, already reviewed": ("2026-12-16", 216, "##### Άρθρο 1\nΤροποποίηση άρθρου 141 Κώδικα Εργατικού Δικαίου\n", "OLD"),
    "same day, later number": ("2026-12-16", 217, "##### Άρθρο 1\nΤροποποίηση άρθρου 142 Κώδικα Εργατικού Δικαίου\n", "high"),
}


def rules_file(d):
    rules = {
        "verified": "2026-12-18",
        "refs": {"k141": {"doc": "FEK-A-121-2025", "art": "141", "label": "ΚΕΔ 141", "title": "t"}},
        "watch": {
            "reviewedThrough": "2026-12-16", "reviewedFek": "Α 216/2026",
            "strong": ["Κώδικ(?:α|ας)\\s+Εργατικού\\s+Δικαίου", "π\\.\\s?δ\\.\\s*62\\s*/\\s*2025"],
            "laws": [{"name": "ν. 5239/2025", "pattern": "ν\\.\\s*5239\\s*/\\s*2025", "articles": ["7"]}],
            "weak": ["επίδομα εορτών", "δώρο Χριστουγέννων", "κατώτατο μισθό"],
            "articles": ["10", "11", "141", "141 Α", "142", "143", "144", "145", "150", "194", "402"],
            "fingerprints": {},
        },
    }
    p = os.path.join(d, "ergasia.json")
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(rules, fh, ensure_ascii=False, indent=2)
    return p


def run(corpus, rules, out, *extra):
    t = time.time()
    # the test runs must not write into the summary of the real GitHub run
    env = dict(os.environ, GITHUB_STEP_SUMMARY="")
    r = subprocess.run([sys.executable, "-I", WATCH, corpus, rules, out, *extra], capture_output=True, text=True, encoding="utf-8", env=env)
    return r, time.time() - t


def main():
    bad = 0
    ok = 0

    def check(cond, what):
        nonlocal bad, ok
        if cond:
            ok += 1
        else:
            bad += 1
            print("ΑΠΟΤΥΧΙΑ:", what)

    with tempfile.TemporaryDirectory() as d:
        gr = os.path.join(d, "corpus", "gr")
        os.makedirs(gr)
        # the Code itself, with one article, for the fingerprints
        with open(os.path.join(gr, "FEK-A-121-2025.md"), "w", encoding="utf-8") as fh:
            fh.write(fek(121, "2025-07-11", "##### Άρθρο 141\n\n##### Άρθρο 141\nΟ κατώτατος μισθός καθορίζεται ως εξής: ... (αρκετό κείμενο για τον έλεγχο).\n", 2025))
        for name, (date, n, body, _) in CASES.items():
            with open(os.path.join(gr, "FEK-A-%d-2026.md" % n), "w", encoding="utf-8") as fh:
                fh.write(fek(n, date, body))
        rules = rules_file(d)
        out = os.path.join(d, "status.json")

        r, secs = run(os.path.join(d, "corpus"), rules, out, "--tests", "1")
        check(r.returncode == 0, "exit code %s: %s" % (r.returncode, r.stderr[-300:]))
        check(secs < 10, "too slow: %.1f s" % secs)
        st = json.load(open(out, encoding="utf-8"))
        check(st["tests"] is True and st["reviewedThrough"] == "2026-12-16", "status header")
        high = {f["id"]: f for f in st["flags"]}
        log = r.stdout
        for name, (date, n, body, want) in CASES.items():
            ident = "FEK-A-%d-2026" % n
            got = "high" if ident in high else None
            if got is None:
                for lvl in ("medium", "low"):
                    if "[%s] Α %d/2026" % (lvl, n) in log:
                        got = lvl
            if want == "OLD":
                want = None
            check(got == want, "%s: περίμενα %s, βρήκα %s" % (name, want, got))
        check(all(f["level"] == "high" for f in st["flags"]), "μόνο high στη σελίδα")
        check(st["otherCount"] == 7, "otherCount %s (6 medium + 1 low)" % st["otherCount"])
        check(st["newest"]["fek"] == "Α 316/2026" and st["newest"]["date"] == "2026-12-18", "newest %s" % st["newest"])
        check("::warning" in log, "σημείωση για το GitHub Actions")

        # changed text of a cited article is noticed after a stamp
        r, _ = run(os.path.join(d, "corpus"), rules, out, "--stamp")
        check("stamped 1 fingerprints" in r.stdout, "stamp: " + r.stdout[-200:])
        stamped = json.load(open(rules, encoding="utf-8"))
        check(len(stamped["watch"]["fingerprints"]) == 1, "fingerprint saved")
        r, _ = run(os.path.join(d, "corpus"), rules, out)
        check(json.load(open(out, encoding="utf-8"))["changed"] == [], "no change right after the stamp")
        with open(os.path.join(gr, "FEK-A-121-2025.md"), "w", encoding="utf-8") as fh:
            fh.write(fek(121, "2025-07-11", "##### Άρθρο 141\n\n##### Άρθρο 141\nΟ κατώτατος μισθός καθορίζεται ως εξής: ... ΑΛΛΑΓΜΕΝΟ κείμενο για τον έλεγχο.\n", 2025))
        r, _ = run(os.path.join(d, "corpus"), rules, out)
        ch = json.load(open(out, encoding="utf-8"))["changed"]
        check(len(ch) == 1 and ch[0]["art"] == "ΚΕΔ 141", "changed article is reported: %s" % ch)
        check("[changed]" in r.stdout, "changed in the log")

        # a failed test run is passed on to the page
        r, _ = run(os.path.join(d, "corpus"), rules, out, "--tests", "0")
        check(json.load(open(out, encoding="utf-8"))["tests"] is False and "::error" in r.stdout, "tests=0")

        # nothing new: no flags
        for name, (date, n, body, want) in CASES.items():
            os.remove(os.path.join(gr, "FEK-A-%d-2026.md" % n))
        r, _ = run(os.path.join(d, "corpus"), rules, out)
        st = json.load(open(out, encoding="utf-8"))
        check(st["flags"] == [] and st["scanned"] == 0, "empty corpus after the review")

    print("ΟΚ: %d έλεγχοι" % ok if not bad else "ΑΠΟΤΥΧΙΕΣ: %d, ΟΚ: %d" % (bad, ok))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
