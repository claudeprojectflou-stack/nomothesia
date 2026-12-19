#!/usr/bin/env python3
"""Tests of summaries.py and summaries_manual.py (no network, no corpus needed).  Run:  python3 -I pipeline/summaries_test.py"""
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import summaries as S                                    # noqa: E402
import summaries_manual as M                             # noqa: E402

N = [0]
FAILED = []


def check(cond, msg):
    N[0] += 1
    if not cond:
        FAILED.append(msg)
        print("FAIL:", msg)


def eq(got, want, msg):
    N[0] += 1
    if got != want:
        FAILED.append(msg)
        print("FAIL:", msg, "\n   got :", repr(got), "\n   want:", repr(want))


def rec(kind, no="1", date="2010-05-01", fek="Α 100/2010", title="x", ident="FEK-A-100-2010"):
    return [ident, kind, no, date, fek, title, "", 0, "", "", {}, {}, 0, "", "", "", "", 0, 0]


# ---------------------------------------------------------------------------------------------------------------------------
# hand-written entries
# ---------------------------------------------------------------------------------------------------------------------------
def test_manual():
    for k, v in M.BY_ID.items():
        check(k.startswith("code:"), "manual id " + k)
    for k in M.BY_LAW:
        check(isinstance(k, int) and 1 <= k <= 9999, "manual law key %r" % (k,))
    for k in M.BY_PD:
        check(isinstance(k, tuple) and len(k) == 2 and all(isinstance(x, int) for x in k), "manual pd key %r" % (k,))
    for table in (M.BY_ID, M.BY_LAW, M.BY_PD):
        for k, (short, long_) in table.items():
            check(isinstance(short, str) and 8 <= len(short) <= S.SHORT_MAX, "manual short length %r (%d)" % (k, len(short)))
            check(isinstance(long_, str) and 20 <= len(long_) <= S.LONG_MAX, "manual long length %r (%d)" % (k, len(long_)))
            check("?" not in short + long_ and "~" not in short + long_, "manual artefacts %r" % (k,))
            check(short == short.strip() and long_ == long_.strip(), "manual spaces %r" % (k,))
            check(not re.search(r"\s{2,}", short + long_), "manual double spaces %r" % (k,))
            check(long_.endswith((".", "…", ")")), "manual long ends with a stop %r" % (k,))
            # nothing that would claim legal force, rates or dates of application
            check(not re.search(r"σε ισχύ|ισχύει|\d+\s*%|από\s+1\s+Ιανουαρίου", short + " " + long_), "manual makes a claim about validity or rates %r" % (k,))
    check(len(M.BY_ID) == 18, "all 18 codes have a text")
    check(len(M.BY_LAW) >= 60, "at least 60 well-known laws have a text")
    eq(S.manual_for(rec("CODE", "", "", "", "Αστικός", "code:AK"))[0], "Αστικός Κώδικας", "manual by code id")
    eq(S.manual_for(rec("N", "4412", "2016-08-08", "Α 147/2016"))[0].startswith("Δημόσιες συμβάσεις"), True, "manual by law number")
    eq(S.manual_for(rec("N", "999999")), None, "no manual text for an unknown law")
    eq(S.manual_for(rec("PD", "12", "2016-03-02")), None, "no manual text for a decree that has none")
    eq(S.manual_for(rec("AP", "12")), None, "no manual text for other kinds")


# ---------------------------------------------------------------------------------------------------------------------------
# short labels
# ---------------------------------------------------------------------------------------------------------------------------
def test_lc_first():
    eq(S.lc_first("Τεχνικής Συμφωνίας"), "τεχνικής Συμφωνίας", "an ordinary word is lower-cased")
    eq(S.lc_first("Π.Ν.Π. «Μέτρα»"), "Π.Ν.Π. «Μέτρα»", "a dotted acronym keeps its capitals")
    eq(S.lc_first("ΝΑΤΟ και"), "ΝΑΤΟ και", "an acronym in capitals keeps its capitals")
    eq(S.lc_first("Ν. 4172/2013"), "ν. 4172/2013", "the abbreviation of a law is lower-cased as before")
    eq(S.lc_first(""), "", "empty text")


def test_labels():
    cases = [
        ("N", "Κύρωση της Συμφωνίας μεταξύ της Κυβέρνησης της Ελληνικής Δημοκρατίας και της Κυβέρνησης της Δημοκρατίας του Λιβάνου για συνεργασία στον τομέα του τουρισμού",
         "Συμφωνία Ελλάδας–Λιβάνου για συνεργασία στον τομέα του τουρισμού"),
        ("N", "Κύρωση του Μνημονίου Κατανόησης για Συνεργασία στον τομέα του Τουρισμού μεταξύ της Κυβέρνησης της Ελληνικής Δημοκρατίας και της Κυβέρνησης της Αραβικής Δημοκρατίας της Αιγύπτου",
         "Μνημόνιο Κατανόησης Ελλάδας–Αιγύπτου για Συνεργασία στον τομέα…"),
        ("N", "Κύρωση της από 19 Απριλίου 2002 Πράξης^Νομοθετικού Περιεχομένου «Απαγόρευση πραγματοποίησης δοκι?μασιών ή προσ?ομοιώσεων»",
         "Κύρωση ΠΝΠ: Απαγόρευση πραγματοποίησης δοκιμασιών ή προσομοιώσεων"),
        ("N", "Κύρωση του Κρατικού Προϋπολογισμού οικονομικού έτους 2012", "Κρατικός Προϋπολογισμός οικονομικού έτους 2012"),
        # the abbreviation Π.Ν.Π. is an acronym: it is not lower-cased and the label is the same as for the written-out form
        ("N", "Κύρωση της από 24.07.2019 Π.Ν.Π. «Λήψη μέτρων για κινδύνους»", "Κύρωση ΠΝΠ: Λήψη μέτρων για κινδύνους"),
        ("N", "Κύρωση: α) της από 13.4.2020 Π.Ν.Π. «Μέτρα για τον περιορισμό» και β) της από 20.4.2020 Π.Ν.Π. «Άλλες διατάξεις»",
         "Κύρωση ΠΝΠ: Μέτρα για τον περιορισμό (+1 ακόμη)"),
        ("N", "Κύρωση του Απολογισμού του Κράτους οικονομικού έτους 2011", "Απολογισμός οικονομικού έτους 2011"),
        ("N", "Θέματα ειδικών επιδοτήσεων ανεργίας και άλλες διατάξεις", "Θέματα ειδικών επιδοτήσεων ανεργίας"),
        ("N", "Δήλωση και έλεγχος περιουσιακής κατάστασης βουλευτών, δη?μόσιων λειτουργών και υπαλλήλων, ιδιοκτητών μέσων μαζικής ενημέρωσης",
         "Δήλωση και έλεγχος περιουσιακής κατάστασης βουλευτών"),
        ("DS", "ΔΙΟΡΘΩΣΕΙΣ ΣΦΑΛΜΑΤΩΝ Στο ν. 4546/2018, που δημοσιεύθηκε στο ΦΕΚ", "Διόρθωση σφαλμάτων στον Ν. 4546/2018"),
        ("PNP", "Αναστολή των πλειστηριασμών από πιστωτικά ιδρύματα και άλλους πιστωτές.", "Αναστολή των πλειστηριασμών από πιστωτικά ιδρύματα και άλλους…"),
    ]
    for kind, title, want in cases:
        eq(S.doc_short(rec(kind), title, None), want, "label of " + title[:50])
    # titles that cannot be read: the label says what the document is
    eq(S.doc_short(rec("PD", "12", "2016-03-02", "Α 22/2016"), "Έχοντας υπ’ όψιν: 1. Την παρ. 2 του άρθρου 9", None), "Προεδρικό διάταγμα 12/2016", "preamble -> generic label")
    eq(S.fallback(rec("KAN", "", "2026-02-05", "Α 14/2026")), "Κανονισμός της Εκκλησίας της Ελλάδος · ΦΕΚ Α΄ 14/2026", "fallback of a church regulation")
    check(S.doc_short(rec("PD"), "ΚΑΠΟΔΙΣΤΡΙΟΥ 34 ΤΗΛ. 210 TELEX 123 FAX 456", None).startswith("Προεδρικό διάταγμα"), "page header with TELEX/FAX -> generic")
    # a correction names the document it corrects and, when known, its subject
    topic = lambda kind, no, year: "Ρύθμιση οφειλών" if (kind, no, year) == ("N", 4611, 2019) else ""      # noqa: E731
    r = S.doc_short(rec("DS"), "ΔΙΟΡΘΩΣΕΙΣ ΣΦΑΛΜΑΤΩΝ Στον ν. 4611/2019, που δημοσιεύθηκε στο ΦΕΚ", topic)
    eq(r, "Διόρθωση σφαλμάτων στον Ν. 4611/2019 – Ρύθμιση οφειλών", "correction with the subject of the corrected law")
    # an amendment gets the subject of the law it amends
    r = S.doc_short(rec("N"), "Τροποποίηση του ν. 4611/2019", topic)
    check("Ρύθμιση οφειλών" in r and "4611/2019" in r, "amendment with the subject of the amended law: " + r)
    # several items in one gazette: the first and the count
    r = S.doc_short(rec("AP"), "1. Έγκριση του Πρωτοκόλλου της 1ης Συνόδου | 2. Έγκριση του Πρωτοκόλλου της 2ης Συνόδου", None)
    check(r.endswith("(+1 ακόμη)"), "several items: " + r)


def test_directives():
    cases = [
        ("Ενσωμάτωση στο εθνικό δίκαιο της Οδηγίας 2003/ 51/ΕΚ του Ευρωπαϊκού Κοινοβουλίου και του Συμβουλίου της 18ης Ιουνίου 2003 «για την τροποποίηση των Οδηγιών του Συμβουλίου 78/660/ΕΟΚ, 83/349/ ΕΟΚ και 91/674/ΕΟΚ σχετικά με τους ετήσιους και τους ενοποιημένους λογαριασμούς»",
         "Οδηγία 2003/51/ΕΚ: ετήσιους και τους ενοποιημένους λογαριασμούς"),
        ("Προσαρμογή της ελληνικής νομοθεσίας προς τις διατάξεις της Οδηγίας 2002/87/ΕΚ του Ευρωπαϊκού Κοινοβουλίου και του Συμβουλίου σχετικά με τη συμπληρωματική εποπτεία πιστωτικών ιδρυμάτων, ασφαλιστικών επιχειρήσεων και επιχειρήσεων επενδύσεων",
         "Οδηγία 2002/87/ΕΚ: συμπληρωματική εποπτεία πιστωτικών ιδρυμάτων"),
        ("Ενσωμάτωση στην ελληνική νομοθεσία των Οδηγιών 2016/797, 2016/798 και 2016/2370 του Ευρωπαϊκού Κοινοβουλίου και του Συμβουλίου και άλλες διατάξεις.",
         "Οδηγίες 2016/797, 2016/798 και 2016/2370"),
        ("Ενσωμάτωση στην ελληνική νομοθεσία της Οδηγίας 2015/637/ΕΕ του Συμβουλίου της 20ής Απριλίου 2015 (EEL 106/24.4.2015) και άλλες διατάξεις.",
         "Οδηγία 2015/637/ΕΕ και άλλες διατάξεις"),
        ("Ενσωμάτωση στην εθνική έννομη τάξη της Οδηγίας (ΕΕ) 2019/884 του Ευρωπαϊκού Κοινοβουλίου και του Συμβουλίου της 17ης Απριλίου 2019 για την τροποποίηση της απόφασης - πλαισίου 2009/315/ΔΕΥ του Συμβουλίου όσον αφορά την ανταλλαγή πληροφοριών για υπηκόους τρίτων χωρών",
         "Οδηγία 2019/884: ανταλλαγή πληροφοριών για υπηκόους τρίτων χωρών"),
    ]
    for title, want in cases:
        eq(S.directive_short(S.fix_artifacts(title)), want, "directive label of " + title[:60])
    eq(S.directive_short("Τροποποίηση του ν. 3016/2002"), None, "not a transposition law")
    eq(S.directive_short("Ενσωμάτωση του προτύπου νόμου του 1997 για τη Διασυνοριακή πτώχευση"), None, "no directive in the title")
    for title, _ in cases:
        r = S.directive_short(S.fix_artifacts(title))
        check(len(r) <= S.SHORT_MAX, "directive label length")


def test_helpers():
    eq(S.fix_artifacts("δη?μόσιων συνεργα?σία Ελληνο?Αιγυπτιακής"), "δημόσιων συνεργασία Ελληνο-Αιγυπτιακής", "? artefacts inside words")
    eq(S.fix_artifacts("Οδηγίας 2003/ 51/ΕΚ και 83/349/ ΕΟΚ"), "Οδηγίας 2003/51/ΕΚ και 83/349/ΕΟΚ", "space after a slash")
    eq(S.fix_artifacts("Πράξης^Νομοθετικού Α~194"), "Πράξης Νομοθετικού Α΄194", "^ and ~")
    # smart_cut never goes over the limit and never ends on a dangling word
    for text in ["Λέξη " * 30, "Ρύθμιση θεμάτων του Υπουργείου Οικονομικών και της Γενικής Γραμματείας Δημοσιονομικής Πολιτικής και των εποπτευόμενων φορέων",
                 "Έγκριση του Πρωτοκόλλου της 6ης Συνόδου της Μικτής Επιτροπής οικονομικής και τεχνικής συνεργασίας μεταξύ της Ελλάδος και της Τυνησίας"]:
        r = S.smart_cut(text)
        check(len(r) <= S.SHORT_MAX, "smart_cut length %d" % len(r))
        last = r.rstrip("…").split(" ")[-1].lower()
        check(last not in S.FUNCTION_WORDS, "smart_cut ends on a dangling word: " + r)
    eq(S.smart_cut("Σύντομος τίτλος"), "Σύντομος τίτλος", "short titles stay as they are")
    # accents of chapter titles typeset in capitals
    acc = {"λαικων": ("λαϊκών", 34), "προυποθεσεισ": ("προϋποθέσεις", 791), "ακαδημαικο": ("ακαδημαϊκό", 50)}
    eq(S.restore_accents("Ρυθμίσεις ΓΙΑ ΤΑ ΛΑΪΚΩΝ αγορών", acc), "Ρυθμίσεις για τα λαϊκών αγορών", "capitals inside a title")
    eq(S.restore_accents("Έννοια ΚΑΙ ΠΡΟΫποθέσεις προστασίας", acc), "Έννοια και προϋποθέσεις προστασίας", "capital diaeresis inside a word")
    eq(S.restore_accents("ΑΚΑΔΗΜΑΪΚΟ προσωπικό του ΕΣΠΑ", acc), "Ακαδημαϊκό προσωπικό του ΕΣΠΑ", "acronyms stay")
    eq(S.restore_accents("της 12ΗΣ Οκτωβρίου", acc), "Της 12ης Οκτωβρίου", "ordinal suffix")
    eq(S.restore_accents("Γενικές διατάξεις", acc), "Γενικές διατάξεις", "ordinary titles are not touched")
    check(S.is_generic("Σκοπός - αντικείμενο - πεδίο εφαρμογής"), "generic chapter 1")
    check(S.is_generic("Μεταβατικές και καταργούμενες διατάξεις"), "generic chapter 2")
    check(not S.is_generic("Αδειοδότηση μονάδων βιομεθανίου"), "specific chapter")
    # sentences: dotted acronyms, brackets and abbreviations do not end the clause
    t = "η ενίσχυση του Δημοκρίτειου Πανεπιστημίου Θράκης (Δ.Π.Θ.), σύμφωνα με την παρ. 2 του άρθρου 3, καθώς και η αναβάθμιση. Επόμενη πρόταση."
    eq(t[: S.sentence_end(t)].endswith("αναβάθμιση"), True, "sentence end")
    eq(S.sentence_end("Χωρίς τελεία"), len("Χωρίς τελεία"), "no full stop")


# ---------------------------------------------------------------------------------------------------------------------------
# text of a law
# ---------------------------------------------------------------------------------------------------------------------------
LAW = """---
title: "Νόμος 4999/2020"
---
# Δοκιμαστικός νόμος

### ΚΕΦΑΛΑΙΟ Α΄

Σύσταση φορέα και αρμοδιότητες

### Άρθρο 1

Σκοπός του παρόντος νόμου είναι η ρύθμιση των δοκιμαστικών διαδικασιών (Δ.Δ.), σύμφωνα με την παρ. 2 του άρθρου 3, και η προστασία των πολιτών. Δεύτερη πρόταση.

### ΚΕΦΑΛΑΙΟ Β΄

Έλεγχοι και κυρώσεις

### Άρθρο 2

Κάτι άλλο.

### ΚΕΦΑΛΑΙΟ Γ΄

Τελικές διατάξεις

### Άρθρο 3

Ισχύς.
"""

LAW2 = """---
title: "Νόμος 4998/2020"
---
### Άρθρο 1

Με τον παρόντα νόμο ρυθμίζεται η λειτουργία του δοκιμαστικού μητρώου και ο τρόπος τήρησής του. Άλλη πρόταση.

### Άρθρο 2

Κάτι.
"""


def test_scan_and_build():
    purpose, chapters, n = S.scan_text(LAW)
    eq(purpose, "Σκοπός: ρύθμιση των δοκιμαστικών διαδικασιών (Δ.Δ.), σύμφωνα με την παρ. 2 του άρθρου 3, και η προστασία των πολιτών", "stated purpose")
    eq(chapters, ["Σύσταση φορέα και αρμοδιότητες", "Έλεγχοι και κυρώσεις", "Τελικές διατάξεις"], "chapter titles")
    eq(n, 3, "number of articles")
    p2, _, _ = S.scan_text(LAW2)
    eq(p2, "Με τον νόμο ρυθμίζεται η λειτουργία του δοκιμαστικού μητρώου και ο τρόπος τήρησής του", "purpose from «Με τον παρόντα νόμο …»")
    long_ = S.compose_long(purpose, chapters, {}, "Δοκιμαστικός νόμος")
    check(long_.startswith("Σκοπός: ρύθμιση"), "long text starts with the purpose")
    check("Περιεχόμενα: Σύσταση φορέα και αρμοδιότητες · Έλεγχοι και κυρώσεις" in long_ and "Τελικές" not in long_, "generic chapters are left out: " + long_)
    check(len(long_) <= S.LONG_MAX, "long text length")

    with tempfile.TemporaryDirectory() as tmp:
        os.makedirs(os.path.join(tmp, "corpus", "gr"))
        for ident, txt in (("FEK-A-1-2020", LAW), ("FEK-A-2-2020", LAW2)):
            with open(os.path.join(tmp, "corpus", "gr", ident + ".md"), "w", encoding="utf-8") as f:
                f.write(txt)
        catalog = [
            rec("N", "4999", "2020-01-10", "Α 1/2020", "Δοκιμαστικός νόμος", "FEK-A-1-2020"),
            rec("N", "4998", "2020-01-11", "Α 2/2020", "Άλλος νόμος", "FEK-A-2-2020"),
            rec("N", "4412", "2016-08-08", "Α 147/2016", "Δημόσιες Συμβάσεις", "FEK-A-147-2016"),
            rec("CODE", "", "", "", "Αστικός Κώδικας", "code:AK"),
            rec("PD", "12", "2016-03-02", "Α 22/2016", "Έχοντας υπ’ όψιν: 1. Την παρ. 2", "FEK-A-22-2016"),
            rec("N", "1", "2001-01-01", "Α 1/2001", "", "FEK-A-1-2001"),
        ]
        titles = {"FEK-A-1-2020": "Δοκιμαστικός νόμος", "FEK-A-2-2020": "Άλλος νόμος", "FEK-A-147-2016": "Δημόσιες Συμβάσεις"}
        out = S.build(catalog, titles, os.path.join(tmp, "corpus"), log=lambda *a: None)
        out2 = S.build(catalog, titles, os.path.join(tmp, "corpus"), log=lambda *a: None)
        eq(json.dumps(out, sort_keys=True), json.dumps(out2, sort_keys=True), "deterministic")
        eq(len(out["s"]), len(catalog), "labels follow the catalog")
        eq(len(out["d"]), len(catalog), "long texts follow the catalog")
        eq(out["s"][0], "Δοκιμαστικός νόμος", "label of a law")
        check(out["d"][0].startswith("Σκοπός:"), "long text of a law from its stated purpose")
        eq(out["s"][2], M.BY_LAW[4412][0], "manual label wins")
        eq(out["d"][2], M.BY_LAW[4412][1], "manual long text wins")
        eq(out["s"][3], M.BY_ID["code:AK"][0], "manual label of a code")
        eq(out["s"][4], "Προεδρικό διάταγμα 12/2016", "label of an unreadable decree")
        check(out["s"][5] != "", "a document without a title still has a label: " + out["s"][5])
        check(all(len(x) <= S.SHORT_MAX for x in out["s"]), "every label fits")
        check(all(len(x) <= S.LONG_MAX for x in out["d"]), "every long text fits")
        check(all(x.strip() for x in out["s"]), "no empty label")
        eq(out["m"]["manual"], 2, "statistics: manual")
        eq(out["m"]["purpose"], 2, "statistics: purpose")

        # the command line writes the file next to the catalog
        v3 = os.path.join(tmp, "v3")
        os.makedirs(v3)
        with open(os.path.join(v3, "catalog-3.json"), "w", encoding="utf-8") as f:
            json.dump(catalog, f, ensure_ascii=False)
        feat = os.path.join(tmp, "features.csv")
        with open(feat, "w", encoding="utf-8", newline="") as f:
            f.write("identifier,title\n")
            for k, v in titles.items():
                f.write("%s,%s\n" % (k, v))
        r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "summaries.py"), os.path.join(tmp, "corpus"), feat, v3],
                           capture_output=True, text=True, timeout=120)
        eq(r.returncode, 0, "command line exit code: " + r.stderr[-300:])
        with open(os.path.join(v3, "sum-1.json"), encoding="utf-8") as f:
            data = json.load(f)
        eq(sorted(data), ["d", "m", "s", "v"], "keys of sum-1.json")
        eq(data["v"], 1, "format version")
        eq(data["s"], out["s"], "file equals build()")
        eq(data["d"], out["d"], "file equals build() (long)")
        check("summaries: 6 documents" in r.stdout, "the command line prints the statistics: " + r.stdout)


if __name__ == "__main__":
    test_manual()
    test_lc_first()
    test_labels()
    test_directives()
    test_helpers()
    test_scan_and_build()
    print("summaries_test: %d checks, %d failed" % (N[0], len(FAILED)))
    sys.exit(1 if FAILED else 0)
