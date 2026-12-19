#!/usr/bin/env python3
"""Short «σε τι αναφέρεται» summaries for every document of the catalog.

Usage: python3 -I summaries.py <corpus_dir> <features.csv> <site_v3_dir>

Reads  <site_v3_dir>/catalog-3.json (ids, kinds, numbers) and <features.csv> (full titles, written by classify2.py), plus the
       Markdown of every law of the corpus (only to find the stated purpose and the chapter titles).
Writes <site_v3_dir>/sum-1.json:  {"v": 1, "s": [short label, ...], "d": [longer text or "", ...], "m": {statistics}}
       Both lists follow the order of the catalog.

The summaries are produced by rules from the official title and from the text of the law itself. Nothing is invented:
  s  a short label (at most ~66 characters) that names the subject, e.g. «Σύμβαση Ελλάδας–Μαρόκου για την αποφυγή της διπλής
     φορολογίας», to be shown in the nodes of the network and in lists;
  d  only when the text adds something to the title: the purpose the law states about itself («Σκοπός: …») and the titles of its
     chapters («Περιεχόμενα: …»), or a hand-checked explanation for the best known laws and codes.
The corpus is untrusted data: the files are only read, never executed.
"""
import csv
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))     # python3 -I does not add the folder of the script
from summaries_manual import BY_ID, BY_LAW, BY_PD                  # noqa: E402

# ---------------------------------------------------------------------------------------------------------------------------
# text clean-up
# ---------------------------------------------------------------------------------------------------------------------------
GL = "Α-Ωα-ωά-ώΐΰϊϋΆ-ΏΪΫ"          # Greek letters (with accents)
GLOW = "α-ωά-ώΐΰϊϋ"
GUP = "Α-ΩΆ-ΏΪΫ"

SHORT_MAX = 66                      # longest short label
LONG_MAX = 420                      # longest long text

# words of the page headers of the Government Gazette that stand in front of the real title (compared without accents/case)
BANNER_WORDS = {
    "αποφασεισ", "αποφασις", "ανακοινωσεισ", "ανακοινωση", "περιεχομενα", "διορθωσεισ", "σφαλματων", "πραξεισ", "πραξη", "υπουργικου",
    "συμβουλιου", "τησ", "ολομελειασ", "βουλησ", "κανονισμοι", "κανονισμοσ", "νομοι", "προεδρικα", "διαταγματα", "διαταγμα", "νομοσ",
    "ψηφισματα", "ψηφισμα", "βουλη", "υπουργεια", "δελτιο", "πρακτικα", "εγκριση", "των", "και", "ελληνεσ", "ονομασια", "της",
}
_FROM = "άέήίόύώϊϋΐΰςabehikmnoptuvxyz"
_TO = "αεηιουωιυιυσαβεηικμνορτυνχυζ"
TRANS = str.maketrans(_FROM, _TO)


def fold(s):
    return s.lower().translate(TRANS)


def fix_artifacts(s):
    """Repair what the PDF to text step left in the titles: «?» for a soft hyphen inside a word, «~» for the accent of «Α΄»."""
    if not s:
        return ""
    s = s.replace("\u00ad", "")
    s = re.sub("(?<=[" + GLOW + "])\\?(?=[" + GUP + "])", "-", s)       # Ελληνο?Αιγυπτιακής -> Ελληνο-Αιγυπτιακής
    s = re.sub("(?<=[" + GL + "])\\?(?=[" + GL + "])", "", s)         # Ελληνι?κής -> Ελληνικής
    s = re.sub("(?<=[Α-ΩA-Z])~", "΄", s)                                # Α~194 -> Α΄194
    s = s.replace("~", "")
    s = re.sub(r"(?<=\d)\s*/\s+(?=[\dΑ-ΩA-Z])", "/", s)                 # 2003/ 51/ΕΚ -> 2003/51/ΕΚ
    s = re.sub(r"[*#_^]+", " ", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


SIGN_RX = re.compile(
    r"\s+(?:Ο|Η|ΟΙ|ΤΟ|ΤΑ)\s+(?:ΑΝΑΠΛΗΡΩΤ\w*\s+|ΥΦΥΠΟΥΡΓ\w*\s+|ΔΙΑΡΚΗΣ\s+)?(?:ΥΠΟΥΡΓ\w*|ΠΡΟΕΔΡ\w*|ΠΡΩΘΥΠΟΥΡΓ\w*|ΙΕΡΑ\s+ΣΥΝΟΔΟΣ|ΙΕΡΑ\s+ΕΠΑΡΧΙΑΚΗ|ΓΕΝΙΚ\w*\s+ΓΡΑΜΜΑΤ\w*|ΔΙΟΙΚΗΤ\w*|ΥΠΟΥΡΓΙΚΟ)\b.*$"
    "|\\s+(?:Έχοντες|Έχουσα|Έχοντας|Λαβούσα|Λαβόντες)\\s+υπ.{0,3}\\s*όψ.*$"
)


BANNER_PHRASES = [
    "ΠΡΑΞΕΙΣ ΥΠΟΥΡΓΙΚΟΥ ΣΥΜΒΟΥΛΙΟΥ", "ΠΡΑΞΕΙΣ ΝΟΜΟΘΕΤΙΚΟΥ ΠΕΡΙΕΧΟΜΕΝΟΥ", "ΑΠΟΦΑΣΕΙΣ ΤΗΣ ΟΛΟΜΕΛΕΙΑΣ ΤΗΣ ΒΟΥΛΗΣ", "ΥΠΟΥΡΓΙΚΕΣ ΑΠΟΦΑΣΕΙΣ",
    "ΑΠΟΦΑΣΕΙΣ", "ΑΝΑΚΟΙΝΩΣΕΙΣ", "ΠΕΡΙΕΧΟΜΕΝΑ", "ΠΕΡ ΙΕΧΟΜΕΝΑ", "ΔΙΟΡΘΩΣΕΙΣ ΣΦΑΛΜΑΤΩΝ", "ΣΥΜΒΑΣΕΙΣ", "ΝΟΜΟΙ", "ΠΡΟΕΔΡΙΚΑ ΔΙΑΤΑΓΜΑΤΑ", "ΚΑΝΟΝΙΣΜΟΙ",
    "ΔΙΑΤΑΞΕΙΣ", "ΛΟΙΠΑ", "ΥΠΟΥΡΓΙΚΗ ΑΝΑΚΟΙΝΩΣΗ", "ΤΡΑΠΕΖΑ ΤΗΣ ΕΛΛΑΔΟΣ", "ΠΡΑΞΗ", "ΠΡΑΞΕΙΣ", "ΑΠΟΦΑΣΕΙΣ ΤΗΣ ΒΟΥΛΗΣ",
]
BANNER_FOLDED = sorted((fold(x) for x in BANNER_PHRASES), key=lambda x: -len(x))
HEADER_RX = re.compile(
    r"^\s*(?:(?:N|Ν)(?:O|Ο)(?:M|Μ)(?:O|Ο)Σ|ΠΡΟΕΔΡΙΚΟ\s+ΔΙΑΤΑΓΜΑ|ΠΡΑΞΗ\s+ΝΟΜΟΘΕΤΙΚΟΥ\s+ΠΕΡΙΕΧΟΜΕΝΟΥ|ΚΑΝΟΝΙΣΜΟΣ|ΚΑΝΟΝΙΣΤΙΚΗ\s+ΑΠΟΦΑΣΗ|ΔΙΟΙΚΗΤΗ)\s+(?:ΥΠ.{0,3}\s*)?ΑΡ(?:ΙΘΜ?)?\.?\s*\.?\s*[\d/.\-]+\s*",
    re.I,
)
LEAD_RXS = [
    re.compile(r"^\s*[^.—]{0,70}?[—–]\s*ΦΕΚ\s+[AΑBΒΓΔ][΄'’]?\s*\d+\s*/\s*\d{4}\s*"),            # «Λοιπά — ΦΕΚ A' 211/2019»
    re.compile(r"^\s*ΦΕΚ\s+[AΑBΒΓΔ][΄'’]?\s*\d+\s*/\s*\d{4}\s*"),
    re.compile(r"^\s*[΄'’`´]+(?=[" + GL + "])"),                                                    # ΄Ιδρυση
    re.compile(r"^\s*\(\d{1,3}\)\s*"),                                                                 # (1) Τροποποίηση
    re.compile(r"^\s*(?:Αρ\.?\s*Πράξης|ΑΡ\.?\s*ΠΡΑΞΗΣ|Πράξη)\s*\d{1,3}\s*(?:της\s*|/\s*)?[\d.\-]{6,12}\s*", re.I),   # «Αρ. Πράξης 32 της 1.11.2013»
    re.compile(r"^\s*\d{1,3}\s+της\s+\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4}\s+"),                      # «7 της 28.2.2012»
    re.compile(r"^\s*/\d{1,5}(?:/[\d.\-]+)?\s+"),                                                    # «/557/7.5.1996»
    re.compile(r"^\s*\d{1,4}\s*[.)]?\s+(?=[" + GUP + "])"),                                              # «4885 Έγκριση», «25. Ειδική Πράξη»
    re.compile(r"^\s*(?:Aριθμ?|Αριθμ?|Aριθ|Αριθ)\.?\s*", re.I),
]
CODE_TOKEN = re.compile(r"^[\dA-ZΑ-Ω.\-/()Φ:ΑΣΜ]+$")


def strip_banners(t):
    """Remove the headers of the gazette (ΑΠΟΦΑΣΕΙΣ, ΠΕΡΙΕΧΟΜΕΝΑ, «Αριθμ. Φ.1234/ΑΣ 5»...) and the signatures at the end."""
    for _ in range(12):
        before = t
        t = t.strip()
        t = HEADER_RX.sub("", t)
        for rx in LEAD_RXS:
            m = rx.match(t)
            if m:
                if rx.pattern.startswith("^\\s*(?:Aριθμ"):
                    rest = t[m.end():].split(" ")
                    k = 0
                    while k < len(rest) and (CODE_TOKEN.match(rest[k]) or rest[k] in ("Πρωτ.", "Διεκπ.", "Φ.", "Φ:")):
                        k += 1
                    t = " ".join(rest[k:])
                else:
                    t = t[m.end():]
        f = fold(t)
        for ph in BANNER_FOLDED:
            if f.startswith(ph) and (len(f) == len(ph) or not f[len(ph)].isalpha()):
                t = t[len(ph):]
                break
        t = t.lstrip(" .:—–-|")
        if t == before:
            break
    t = SIGN_RX.sub("", t)
    t = re.sub(r"\.{4,}\s*\d*", " | ", t)                               # dotted leaders of a table of contents
    t = re.sub(r"\s+", " ", t).strip(" |-–—:;,")
    return t


def sentence_case(t):
    return t[:1].upper() + t[1:] if t else t


def balanced_upto(s, i):
    """True when the text before position i has no open bracket or guillemet."""
    p = s[:i]
    return p.count("(") <= p.count(")") and p.count("«") <= p.count("»") and p.count("“") <= p.count("”") and p.count('"') % 2 == 0


STRONG_CUT = re.compile(r"(?:, | – | - |: | \(| «)")
WEAK_CUT = re.compile(r"(?: και | για | σχετικά | περί | με τον | με την | ως | κατά | σύμφωνα | σε εκτέλεση )")


FUNCTION_WORDS = {
    "της", "του", "των", "τη", "την", "το", "τον", "τα", "τις", "τους", "ο", "η", "οι", "για", "και", "με", "σε", "στο", "στη", "στην", "στον",
    "στα", "στις", "στους", "από", "ως", "προς", "κατά", "περί", "εις", "ή", "ότι", "που", "των", "επί", "προ", "μετά", "δια", "υπό", "σχετικά",
    "αλλά", "καθώς", "ώστε", "ενώ", "είτε", "ούτε", "όπως", "όταν", "μέσω", "σύμφωνα", "βάσει", "δυνάμει", "λόγω", "έναντι", "ανά", "χωρίς",
    "ήτοι", "όσον", "αν", "όσο", "ως", "μεταξύ", "εντός", "εκτός", "πλην", "υπέρ", "κατ", "μετ", "αντί", "ίδια",
}


def _trim_tail(w):
    while True:
        parts = w.rsplit(" ", 1)
        last = parts[1].strip("(«\"“,;:").lower() if len(parts) == 2 else ""
        if len(parts) == 2 and (last in FUNCTION_WORDS or (len(last) <= 4 and last[-1:] in "’'")):
            w = parts[0]
        else:
            return w


def smart_cut(s, n=SHORT_MAX):
    """Shorten to at most n characters at the last natural boundary (comma, bracket; a conjunction only when it comes late), else at a word end."""
    s = re.sub(r"\s+([,;.])", r"\1", s.strip())
    if len(s) <= n:
        return s
    best = -1
    for rx, lo in ((STRONG_CUT, 0.7), (WEAK_CUT, 0.8)):
        for m in rx.finditer(s[: n + 1]):
            i = m.start()
            if i >= n * lo and balanced_upto(s, i):
                best = max(best, i)
    if best > 0:
        return _trim_tail(s[:best].rstrip(" ,;:-–(«"))
    w = s[: n - 1].rsplit(" ", 1)[0]
    w = w if len(w) >= n * 0.5 else s[: n - 1]
    w = _trim_tail(w.rstrip(" ,;:-–(«"))
    return w + "…"


def lc_first(t):
    """Lower-case the first letter unless the word is an acronym or a proper name written in capitals."""
    dotted = len(t) > 2 and t[1] == "." and t[2].isalpha()  # Π.Ν.Π., Π.Δ., Ν.Α.Τ.Ο.
    if t and t[0].isupper() and not (len(t) > 1 and t[1].isupper()) and not dotted:
        return t[0].lower() + t[1:]
    return t


# ---------------------------------------------------------------------------------------------------------------------------
# references to other laws in a title
# ---------------------------------------------------------------------------------------------------------------------------
REF_N = re.compile("(?<![" + GL + "])(?:ν|Ν|νόμου|νόμο|Νόμου|Νόμος|νόμος)\\s*\\.?\\s*(\\d{1,4})\\s*/\\s*(\\d{2,4})")
REF_PD = re.compile("(?<![" + GL + "])(?:π|Π)\\s*\\.?\\s*(?:δ|Δ)\\s*\\.?\\s*(?:/τος|/τ\\.?)?\\s*(?:υπ.\\s*αριθμ?\\.?\\s*)?(\\d{1,4})\\s*/\\s*(\\d{2,4})")


def year4(y):
    y = int(y)
    return y if y > 99 else (1900 + y if y >= 30 else 2000 + y)


def refs_in(t):
    out = []
    for m in REF_N.finditer(t):
        out.append(("N", int(m.group(1)), year4(m.group(2)), m.start(), m.end()))
    for m in REF_PD.finditer(t):
        out.append(("PD", int(m.group(1)), year4(m.group(2)), m.start(), m.end()))
    out.sort(key=lambda x: x[3])
    return out


KIND_ABBR = {"N": "Ν.", "PD": "Π.Δ."}

# ---------------------------------------------------------------------------------------------------------------------------
# international agreements and other ratifications («Κύρωση …»)
# ---------------------------------------------------------------------------------------------------------------------------
RATIF_HEAD = re.compile(r"^\s*(?:[-–—/:]\s*)?(?:[α-ω]\)\s*)?[ΚKκk]ύρωση(?:\s+και\s+εφαρμογή)?\s*:?\s*(?:[α-ω]\)\s*)?", re.I)

# genitive of the instrument -> nominative (adjectives in front of the noun are listed explicitly: no guessing of endings)
INSTR = [
    ("Τροποποιητικού Πρωτοκόλλου", "Τροποποιητικό Πρωτόκολλο"), ("Πρόσθετου Πρωτοκόλλου", "Πρόσθετο Πρωτόκολλο"),
    ("Προσθέτου Πρωτοκόλλου", "Πρόσθετο Πρωτόκολλο"), ("Προαιρετικού Πρωτοκόλλου", "Προαιρετικό Πρωτόκολλο"),
    ("Δεύτερου Πρόσθετου Πρωτοκόλλου", "Δεύτερο Πρόσθετο Πρωτόκολλο"), ("Πρωτοκόλλου", "Πρωτόκολλο"),
    ("Διεθνούς Σύμβασης", "Διεθνής Σύμβαση"), ("Πολυμερούς Συμφωνίας", "Πολυμερής Συμφωνία"),
    ("Συνολικής Τεχνικής Συμφωνίας", "Συνολική Τεχνική Συμφωνία"), ("Τροποποιητικής Συμφωνίας", "Τροποποιητική Συμφωνία"),
    ("Ευρωμεσογειακής Συμφωνίας", "Ευρωμεσογειακή Συμφωνία"), ("Διακυβερνητικής Συμφωνίας", "Διακυβερνητική Συμφωνία"),
    ("Σύμβασης Δωρεάς", "Σύμβαση Δωρεάς"), ("Σύμβασης δωρεάς", "Σύμβαση δωρεάς"), ("Σύμβασης Παραχώρησης", "Σύμβαση Παραχώρησης"),
    ("Σύμβασης", "Σύμβαση"), ("Συμβάσεως", "Σύμβαση"), ("Συμφωνίας", "Συμφωνία"), ("Συμφωνιών", "Συμφωνίες"),
    ("Μνημονίου Κατανόησης", "Μνημόνιο Κατανόησης"), ("Μνημονίου Συνεργασίας", "Μνημόνιο Συνεργασίας"),
    ("Μνημονίου Συμφωνίας", "Μνημόνιο Συμφωνίας"), ("Μνημονίου", "Μνημόνιο"), ("Συνθήκης", "Συνθήκη"),
    ("Τεχνικής Διευθέτησης", "Τεχνική Διευθέτηση"), ("Διευθέτησης", "Διευθέτηση"), ("Διακανονισμού", "Διακανονισμός"),
    ("Προγράμματος", "Πρόγραμμα"), ("Καταστατικού", "Καταστατικό"), ("Χάρτη", "Χάρτης"), ("Δήλωσης", "Δήλωση"),
    ("Κώδικα", "Κώδικας"), ("Κανονισμού", "Κανονισμός"), ("Διακήρυξης", "Διακήρυξη"), ("Κρατικού Ισολογισμού", "Κρατικός Ισολογισμός"),
    ("Ισολογισμού", "Ισολογισμός"), ("Απολογισμού", "Απολογισμός"), ("Προϋπολογισμού", "Προϋπολογισμός"),
    ("Κρατικού Προϋπολογισμού", "Κρατικός Προϋπολογισμός"), ("Τροποποίησης", "Τροποποίηση"), ("τροποποίησης", "Τροποποίηση"),
    ("τροποποιήσεων", "Τροποποιήσεις"), ("Τροποποιήσεων", "Τροποποιήσεις"),
]
INSTR.sort(key=lambda x: -len(x[0]))
STATE_NOUN = r"(?:Δημοκρατίας|Βασιλείου|Κράτους|Ομοσπονδίας|Ηγεμονίας|Πριγκιπάτου|Εμιράτων|Σουλτανείας|Συνομοσπονδίας|Δουκάτου|Χανάτου)"
CAPW = "[" + GUP + "][" + GL + "\\-]+"
COUNTRY_RX = re.compile(STATE_NOUN + r"\s+(?:του|της|των)\s+(" + CAPW + r"(?:\s+(?:της\s+)?" + CAPW + r"){0,2})")
ADJ_STATE_RX = re.compile(r"([" + GUP + "][" + GLOW + r"]+(?:ικής|ανικής|αϊκής|ινής))\s+(?:Δημοκρατίας|Ομοσπονδίας|Συνομοσπονδίας)")
TAIL_COUNTRY_RX = re.compile(r"(?:του|της|των)\s+(" + CAPW + r"(?:\s+" + CAPW + r")?)\s*$")
SUBJ_START = re.compile(
    r"^\s*(?:,\s*)?((?:για|σχετικά\s+με|σχετικώς\s+με|περί|αναφορικά\s+με|όσον\s+αφορά|που\s+αφορά|αφορώσα)\b.*)$", re.S
)
GREEK_SIDE = re.compile(r"Ελληνικ|Ελλάδ|Ελλην")
ARTICLE_FIX = {"στη": "τη", "στην": "την", "στο": "το", "στον": "τον", "στους": "τους", "στις": "τις", "στα": "τα"}


ALIASES = [
    (re.compile(r"Ηνωμένων\s+Πολιτειών(?:\s+της\s+Αμερικής)?"), "ΗΠΑ"),
    (re.compile(r"Ηνωμένων\s+Αραβικών\s+Εμιράτων"), "Ηνωμένων Αραβικών Εμιράτων"),
    (re.compile(r"Ηνωμένου\s+Βασιλείου"), "Ηνωμένου Βασιλείου"),
]
NOT_A_COUNTRY = ("υπουργ", "υπηρεσ", "οργαν", "επιτροπ", "συμβουλ", "αρχη", "εταιρ", "ιδρυμ", "κυβερν", "ενωσ", "κοινοτητ", "ταμει", "τραπεζ", "ομοσπονδ", "ενωση")


def counterpart(after):
    """The foreign party of an agreement: a country in the genitive, or None when it is not clear."""
    cands = []
    for rx_alias, name in ALIASES:
        m = rx_alias.search(after)
        if m:
            return name
    for m in COUNTRY_RX.finditer(after):
        c = re.sub(r"\s+", " ", m.group(1)).strip()
        if not GREEK_SIDE.search(c) and c not in [x[1] for x in cands]:
            cands.append((m.start(), c))
    if not cands:
        for m in ADJ_STATE_RX.finditer(after):
            c = re.sub(r"\s+", " ", m.group(0)).strip()
            if not GREEK_SIDE.search(c) and c not in [x[1] for x in cands]:
                cands.append((m.start(), c))
    if not cands:
        # «του Υπουργείου Εξωτερικών της Γεωργίας»: the name of the country is the last word group of the party
        for part in re.split(r"\s+και\s+(?=(?:του|της|των)\s)", after):
            part = re.split(r"\s+(?:για|σχετικά|περί|που\s+αφορά)\b", part)[0].strip(" ,")
            m = TAIL_COUNTRY_RX.search(part)
            if m and not GREEK_SIDE.search(part) and not any(w in fold(m.group(1)) for w in NOT_A_COUNTRY):
                cands.append((0, m.group(1)))
    names = []
    for _, c in sorted(cands):
        if c not in names:
            names.append(c)
    return names[0] if len(names) == 1 else None


def subject_clause(txt):
    """Normalise «που αφορά στη συνεργασία …» to «σχετικά με τη συνεργασία …»."""
    m = SUBJ_START.match(txt)
    if not m:
        return None
    c = m.group(1).strip(" ,.;")
    c = re.sub(r"^(?:που\s+αφορά|όσον\s+αφορά|αφορώσα)\s+(?:(στ(?:η|ην|ο|ον|ους|ις|α))\s+)?", lambda mm: "σχετικά με " + (ARTICLE_FIX[mm.group(1)] + " " if mm.group(1) else ""), c)
    c = re.sub(r"\s*\((?:[^()]*)\)\s*$", "", c).strip(" ,.;")
    c = re.sub(r"\s+και\s+(?:άλλες|λοιπές)\s+διατάξεις.*$", "", c)
    return c


def strip_date(t):
    """«της από 24.2.2026 Σύμβασης», «της από 30 Ιουνίου 2000 Πράξης»: the date of the act is not part of its name."""
    t = re.sub(r"^(?:της|του|των)\s+", "", t.strip())
    return re.sub(r"^από\s+(?:\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*\d{2,4}|\d{1,2}(?:ης|η|ου|ο)?\s+[Α-Ωα-ωά-ώ]+\s+\d{4})\s+", "", t)


VERBATIM = ("Τροποποίηση", "Τροποποιήσεις")


def parse_intl(title):
    """Parse «Κύρωση της Συμφωνίας μεταξύ … και … για …» -> (instrument, Greek-side counterpart (genitive) or None, rest of the text, subject clause or None)."""
    m = RATIF_HEAD.match(title)
    if not m:
        return None
    rest = title[m.end():].strip()
    rest = re.sub(r"^(?:της|του|των|τις|τους|το|τη|την)\s+", "", rest, flags=re.I)
    rest = strip_date(rest)
    instr = None
    for gen, nom in INSTR:
        if rest.lower().startswith(gen.lower()) and not re.match("[" + GL + "]", rest[len(gen): len(gen) + 1] or " "):
            instr, rest = nom, rest[len(gen):].strip()
            break
    if instr is None:
        return None
    # the complement of the name of the instrument: «Συμφωνία σύνδεσης», «Συμφωνία Στρατιωτικής Συνεργασίας»
    stop = r"(?:μεταξύ|για|σχετικά|σχετικώς|περί|που|της|του|των|μετά|με|από|αναφορικά|όσον|στον|στο|στην|στη|στους|στις|στα|σε|και|κατά|ως|επί)"
    comp = re.match(r"^((?:(?!" + stop + r"\b)[" + GL + r"\-]+\s*){1,3})", rest)
    if comp and fold(comp.group(1).split()[0]).endswith(("ησ", "ασ", "ου", "ων", "εωσ")):
        instr = instr + " " + comp.group(1).strip()
        rest = rest[comp.end():].strip()
    if rest[:1] in "-−–" and rest[1:2].isalpha():
        m2 = re.match(r"^[-−–]([" + GL + r"]+)\s*", rest)
        instr = instr + "-" + m2.group(1)
        rest = rest[m2.end():].strip()
    rest = re.sub(r"^\((?:[A-Za-zΑ-Ωα-ω.\- ]{2,14})\)\s*", "", rest)           # «(MoA)»
    mt = re.search(r"\bμεταξύ\b", rest)
    country, subj = None, None
    if mt:
        before, after = rest[: mt.start()].strip(" ,"), rest[mt.end():].strip()
        if before:
            subj = subject_clause(before) or before
        two = GREEK_SIDE.search(after[:240]) is not None
        if two:
            country = counterpart(after[:420])
        if subj is None:
            # the subject follows the second party: cut the text after the last party name
            mm = re.search(r"\s+(?:για|σχετικά\s+με|σχετικώς\s+με|περί|αναφορικά\s+με|όσον\s+αφορά|που\s+αφορά|αφορώσα)\s+", " " + after)
            if mm and mm.start() > 20:
                subj = subject_clause(after[mm.start():])
    else:
        subj = subject_clause(rest)
    return instr, country, rest, subj, bool(mt)


def ratif_short(title):
    p = parse_intl(title)
    if not p:
        return None
    instr, country, rest, subj, has_parties = p
    if instr in VERBATIM:
        return smart_cut(instr + (" " + rest if rest else ""))
    m = re.search(r"(?:οικονομικού\s+)?έτους\s+(\d{4})", rest)
    if instr in ("Κρατικός Προϋπολογισμός", "Προϋπολογισμός", "Απολογισμός", "Κρατικός Ισολογισμός", "Ισολογισμός") and m:
        return smart_cut(instr + " οικονομικού έτους " + m.group(1))
    if instr.lower().startswith("σύμβαση δωρεάς"):
        q = re.search(r"[«\"“]([^»\"”]{4,90})[»\"”]", rest)
        return smart_cut("Σύμβαση Δωρεάς" + (" – «" + q.group(1).strip() + "»" if q else ""))
    head = instr + (" Ελλάδας–" + country if country else "")
    if subj:
        return smart_cut(head + " " + subj)
    if has_parties and not country:
        return smart_cut(instr + " " + rest)
    if has_parties:
        return smart_cut(head)
    return smart_cut(instr + (" " + rest if rest else ""))


# ---------------------------------------------------------------------------------------------------------------------------
# hand-checked entries for the best known laws and codes (kind, number, year) -> (short label, explanation)
# ---------------------------------------------------------------------------------------------------------------------------
def manual_for(rec):
    """Hand-written (short, long) for a record, or None. Laws by number, decrees by (number, year of the gazette), codes by id."""
    if rec[0] in BY_ID:
        return BY_ID[rec[0]]
    if str(rec[2]).isdigit():
        if rec[1] == "N":
            return BY_LAW.get(int(rec[2]))
        if rec[1] == "PD":
            return BY_PD.get((int(rec[2]), int(str(rec[3])[:4]) if rec[3] else 0))
    return None


# ---------------------------------------------------------------------------------------------------------------------------
# the other families of titles
# ---------------------------------------------------------------------------------------------------------------------------
AMEND_RX = re.compile(
    r"^(Τροποποίηση(?:\s+και\s+συμπλήρωση|\s*[-–]\s*[Σσ]υμπλήρωση)?|Τροποποιήσεις|Συμπλήρωση|Αντικατάσταση|Κατάργηση|Προσθήκη|Συμπλήρωση\s+και\s+τροποποίηση)\b",
    re.I,
)
TAIL_RX = re.compile(
    r"\s*[,;-]?\s*(?:και\s+(?:άλλες|λοιπές|διάφορες|συναφείς|άλλα)(?:\s+(?:επείγουσες|κατεπείγουσες|συναφείς|σχετικές))?\s+(?:διατάξεις|ρυθμίσεις|θέματα)"
    r"(?:\s+.*)?|και\s+ρύθμιση\s+(?:λοιπών|άλλων)\s+θεμάτων.*|και\s+άλλα\s+θέματα.*)\s*$",
    re.I,
)


def omnibus(t):
    return bool(TAIL_RX.search(t))


def clean_title(t):
    t = fix_artifacts(t)
    t = strip_banners(t)
    t = re.sub(r"\s*\((?:ΦΕΚ|Φ\.Ε\.Κ\.?)[^()]*\)", "", t)              # (ΦΕΚ Α΄ 300)
    t = re.sub(r"\s*\((?:Α|A|Β|Γ|Δ)\s*΄\s*\d+[^()]*\)\s*", " ", t)      # (Α΄ 45)
    t = re.sub(r"\s+", " ", t).strip(" .;,|")
    return t


def first_item(t):
    """In a table of contents («1 Τίτλος … 2 Τίτλος …») the first item and the number of items."""
    items = [x.strip(" .") for x in re.split(r"\s*\|\s*", t) if x.strip(" .")]
    items = [re.sub(r"^\d{1,3}\s*[.)]?\s+", "", x) for x in items]
    n = len(re.findall(r"(?:^|\s)\d{1,2}\s+(?=[" + GUP + "])", t)) or len(items)
    return (items[0] if items else t), max(n, len(items))


def generic_short(t):
    t = TAIL_RX.sub("", t).strip(" ,.;")
    t = sentence_case(t)
    return smart_cut(t)


DIR_HEAD = re.compile(r"^\s*(?:Ενσωμάτωση|Προσαρμογή|Εναρμόνιση|Συμμόρφωση)\b")
DIR_NUM = r"\d{2,4}\s*/\s*\d{1,4}(?:\s*/?\s*(?:ΕΕ|ΕΚ|ΕΟΚ|Ε\.\s?Ε\.|Ε\.\s?Κ\.))?"
DIR_RUN = re.compile("Οδηγ[" + GLOW + "]+\\s*(?:\\(\\s*(?:ΕΕ|ΕΚ)\\s*\\)\\s*)?(?:αριθ\\.?\\s*)?(" + DIR_NUM + "(?:\\s*(?:,|και)\\s*" + DIR_NUM + ")*)")
DIR_ONE = re.compile(r"(\d{2,4})\s*/\s*(\d{1,4})(?:\s*/?\s*(ΕΕ|ΕΚ|ΕΟΚ|Ε\.\s?Ε\.|Ε\.\s?Κ\.))?")
DIR_SUFFIX = re.compile(r"(?<![\d/])(\d{2,4})\s*/\s*(\d{1,4})\s*/?\s*(ΕΕ|ΕΚ|ΕΟΚ|Ε\.\s?Ε\.|Ε\.\s?Κ\.)(?![" + GL + "])")
DIR_CONNECT = re.compile(r"(?:σχετικά\s+με|όσον\s+αφορά|περί|για)\s+", re.I)
DIR_SKIP = re.compile(r"^(?:την|τη)\s+(?:τροποποίηση|κατάργηση|αντικατάσταση)", re.I)
DIR_END = re.compile(r"\s+και\s+άλλες\s+διατάξεις|,\s*(?:κύρωση|ρύθμιση|λήψη|τροποποίηση|καθώς)|\s*\((?:L|EEL|ΕΕ\s+L)\b|[;»]|\.\s|\.$|\s+της\s+\d{1,2}ης\s", re.I)
LEAD_ARTICLE = re.compile(r"^(?:τον|την|το|τους|τις|τα|τη|του|της|των|ένα|μια|μία)\s+", re.I)
LEAD_FILLER = re.compile(r"^(?:της\s+)?εφαρμογής\s+(?:των|της|του)?\s*", re.I)


def _dir_norm(m):
    suf = re.sub(r"[.\s]", "", m.group(3) or "")
    return m.group(1) + "/" + m.group(2) + ("/" + suf if suf else "")


def directive_short(t):
    """«Ενσωμάτωση … της Οδηγίας 2013/33/ΕΕ … σχετικά με τις απαιτήσεις …» -> «Οδηγία 2013/33/ΕΕ: απαιτήσεις …»."""
    if not DIR_HEAD.match(t) or "Οδηγ" not in t:
        return None
    head = t[:700]
    i0 = head.index("Οδηγ")
    cm = DIR_CONNECT.search(head, i0)
    window = head[i0: cm.start()] if cm else head[i0: i0 + 250]
    found = {}                                   # base number -> (position, best spelling)
    run = DIR_RUN.search(window)
    if run:
        for m in DIR_ONE.finditer(run.group(1)):
            found.setdefault(m.group(1) + "/" + m.group(2), (run.start(1) + m.start(), _dir_norm(m)))
    for m in DIR_SUFFIX.finditer(window):
        base = m.group(1) + "/" + m.group(2)
        found[base] = (found[base][0] if base in found else m.start(), _dir_norm(m))
    if not found:
        return None
    nums = [v[1] for v in sorted(found.values())][:3]
    tail = head[cm.start():] if cm else ""
    subject = ""
    for m in DIR_CONNECT.finditer(tail):
        rest = tail[m.end():]
        if DIR_SKIP.match(rest):
            continue
        cut = DIR_END.search(rest)
        subject = (rest[: cut.start()] if cut else rest).strip(" ,:-–«»\"")
        break
    subject = LEAD_ARTICLE.sub("", LEAD_FILLER.sub("", LEAD_ARTICLE.sub("", subject)))
    subject = re.sub(r"\s*[«»]\s*", " ", subject).strip()
    if len(nums) == 1:
        label = "Οδηγία " + nums[0]
    else:
        label = "Οδηγίες " + ", ".join(nums[:-1]) + " και " + nums[-1]
    if len(subject) >= 12:
        return smart_cut(label + ": " + subject)
    return label + (" και άλλες διατάξεις" if re.search(r"και\s+άλλες\s+διατάξεις", t) and len(label) < 40 else "")


CORR_RX = re.compile(r"ΔΙΟΡΘΩΣΕΙΣ\s+ΣΦΑΛΜΑΤΩΝ|Διόρθωση\s+σφάλματος|Διορθώσεις\s+σφαλμάτων|εσφαλμένο|διορθώνεται|διορθώνονται|επιφέρονται\s+οι\s+εξής", re.I)
JUNK_RX = re.compile(r"\bTELEX\b|\bFAX\b|e-?mail|webmaster|www\.|ΗΛΕΚΤΡΟΝΙΚΗ\s+ΔΙΕΥΘΥΝΣΗ", re.I)
PREAMBLE_RX = re.compile(
    r"^(?:Έχουσα|Έχοντας|Έχοντες|Λαμβάνοντας|Λαβούσα|Την\s+παρ|Τις\s+διατάξεις|Τας\s+διατάξεις|Στην\s+Αθήνα\s+σήμερα|Το\s+άρθρο|Των\s+άρθρων|Ο\s+Πρόεδρος|Έχοντας\s+υπόψη|Που\s+δημοσιεύθηκε|Το\s+οποίο\s+δημοσιεύθηκε|Όπως\s+δημοσιεύθηκε)\b",
    re.I,
)
KIND_LABEL = {
    "N": "Νόμος", "PD": "Προεδρικό διάταγμα", "PNP": "Πράξη νομοθετικού περιεχομένου", "KAN": "Κανονισμός της Εκκλησίας της Ελλάδος",
    "PYS": "Πράξη Υπουργικού Συμβουλίου", "AP": "Υπουργική απόφαση", "DS": "Δημοσίευμα ΦΕΚ", "CODE": "Κώδικας",
}


def fek_label(rec):
    """«Α 211/2019» -> «ΦΕΚ Α΄ 211/2019»."""
    f = re.sub(r"^([ΑΒΓΔ])\s+", "\\1΄ ", (rec[4] or "").strip())
    return ("ΦΕΚ " + f) if f else ""


def fallback(rec):
    """A label for documents whose title could not be read (page headers, fragments)."""
    base = KIND_LABEL.get(rec[1], "Έγγραφο")
    if rec[1] in ("N", "PD") and rec[2]:
        return base + " " + str(rec[2]) + "/" + str(rec[3])[:4]
    f = fek_label(rec)
    return base + (" · " + f if f else "")


def correction_short(t, label_of=None):
    rs = refs_in(t[:300])
    q = re.search(r"[«\"“]([^»\"”]{6,120})[»\"”]", t[:400])
    if rs:
        k, n, y = rs[0][:3]
        base = "Διόρθωση σφαλμάτων " + ("στον Ν. " if k == "N" else "στο Π.Δ. ") + "%s/%s" % (n, y)
        topic = label_of(k, n, y) if label_of else ""
        if topic:
            return smart_cut(base + " – " + topic)
        return base
    if q:
        return smart_cut("Διόρθωση σφαλμάτων: «" + q.group(1).strip() + "»")
    return "Διόρθωση σφαλμάτων σε προηγούμενο ΦΕΚ"


def doc_short(rec, full_title, label_of=None):
    """The short label of one document. rec = catalog record, label_of(kind, no, year) -> label of another document or None."""
    kind, no = rec[1], rec[2]
    t = clean_title(full_title)
    if not t or JUNK_RX.search(t[:200]) or PREAMBLE_RX.match(t):
        return fallback(rec)
    if (CORR_RX.search(full_title[:700]) and not re.search(r"\|", t)) or re.match(r"^(?:Διορθώσεις|Διόρθωση)\b", t, re.I):
        return correction_short(t, label_of)
    if "|" in t or re.match(r"^\d{1,2}\s+[" + GUP + "]", t):
        it, n = first_item(t)
        it = clean_title(it)
        if re.match(r"^Στ(?:ο|ον|ην|η|α)\s", it) and re.search(r"δημοσιεύθηκε|διορθ", it):
            base = smart_cut(correction_short(it, label_of), SHORT_MAX - 12 if n > 1 else SHORT_MAX)
            return base + (" (+%d ακόμη)" % (n - 1) if n > 1 else "")
        base = smart_cut(sentence_case(it), SHORT_MAX - 12 if n > 1 else SHORT_MAX)
        return base + (" (+%d ακόμη)" % (n - 1) if n > 1 else "")
    r = ratif_short(t)
    if r:
        return r
    if RATIF_HEAD.match(t):
        inner = strip_date(RATIF_HEAD.sub("", t))
        if re.match(r"^(?:(?:Πράξης|Πράξεων|Πράξη|Πράξεις)\s+Νομοθετικού\s+Περιεχομένου|Π\.\s?Ν\.\s?Π\b)", inner):
            quoted = re.findall(r"[«\"“]([^»\"”]{8,400})[»\"”]", t)
            if quoted:
                more = len(quoted) - 1
                return smart_cut("Κύρωση ΠΝΠ: " + sentence_case(quoted[0].strip()), SHORT_MAX - (12 if more else 0)) + (" (+%d ακόμη)" % more if more else "")
            return "Κύρωση πράξης νομοθετικού περιεχομένου"
        return smart_cut("Κύρωση " + lc_first(inner))
    if AMEND_RX.match(t):
        rs = refs_in(t[:160])
        t2 = t
        if rs and label_of:
            k, n, y = rs[0][:3]
            topic = label_of(k, n, y)
            if topic and len(t) <= SHORT_MAX - 6 and topic.lower() not in t.lower():
                t2 = t + " – " + topic
            elif topic and len(t) > SHORT_MAX - 6 and not re.search(r"[«\"“]", t):
                head = AMEND_RX.match(t).group(1)
                t2 = head + " " + KIND_ABBR[k] + " " + str(n) + "/" + str(y) + " – " + topic
        return smart_cut(sentence_case(TAIL_RX.sub("", t2)))
    d = directive_short(t)
    if d:
        return d
    return generic_short(t)


# ---------------------------------------------------------------------------------------------------------------------------
# text of the law: stated purpose and chapter titles
# ---------------------------------------------------------------------------------------------------------------------------
ART_RX = re.compile(r"^#{3,6}\s*Άρθρο\s+(\S+)\s*$", re.M)
CHAP_RX = re.compile(r"^#{3,5}\s*(?:ΚΕΦΑΛΑΙΟ|ΜΕΡΟΣ|ΤΜΗΜΑ|ΒΙΒΛΙΟ|ΤΙΤΛΟΣ)\s+([^\n]{1,12})\s*\n+([^\n#]{3,160})", re.M)
PURPOSE_RX = re.compile(
    r"\b(?:Σκοπός|Στόχος|Αντικείμενο|Σκοπός\s+και\s+αντικείμενο|Αντικείμενο\s+και\s+σκοπός)\s+(?:του|των|της)\s+[^.:;]{0,90}?\s+(?:είναι|αποτελεί|αποτελούν|ορίζεται)\b"
    r"\s*(?:η|ο|το|οι|τα|:)?\s*",
    re.S,
)
WITH_RX = re.compile(
    r"((?:Με\s+(?:τον\s+παρόντα\s+νόμο|το\s+παρόν\s+(?:διάταγμα|κεφάλαιο|μέρος)|τις\s+διατάξεις\s+του\s+παρόντος(?:\s+(?:νόμου|κεφαλαίου|μέρους))?)|Ο\s+παρών\s+νόμος|Το\s+παρόν\s+(?:διάταγμα|κεφάλαιο))\s+)"
    r"((?:ενσωματώνει|ενσωματώνεται|ρυθμίζει|ρυθμίζονται|θεσπίζει|θεσπίζονται|καθορίζει|καθορίζονται|προσαρμόζει|εισάγει|θεσπίζεται|καθιερώνει|ορίζει|ορίζονται|επιδιώκεται|αποσκοπεί|αφορά|ρυθμίζεται|καθορίζεται|επιβάλλεται|προβλέπεται|προβλέπονται)\b)",
    re.S,
)
ABBREV = {
    "παρ", "περ", "εδ", "αρ", "αριθ", "αρθρ", "άρθρ", "υποπαρ", "κ", "κα", "π", "δ", "ν", "φεκ", "σελ", "τ", "επ", "βλ", "δηλ", "κλπ", "μ", "υπ",
    "πδ", "ε", "οδηγ", "τεύχ", "τευχ", "ισχ", "αρθ", "σχ", "πχ", "κ.ά", "π.χ", "π.δ", "ν.δ", "κ.λπ", "ήτοι", "λ.χ", "υποπερ", "κεφ", "εφεξής",
}


def sentence_end(s, limit=420):
    """Index of the end of the first sentence of s: a full stop that is not an abbreviation, a number, a dotted acronym or an
    initial, and that is not inside brackets or quotation marks."""
    i = 0
    while True:
        j = s.find(".", i)
        if j == -1 or j > limit + 260:
            return min(len(s), limit)
        before = s[:j].rstrip()
        tok = re.split(r"[\s(«\"“]", before)[-1].strip("().«»").lower()
        nxt = s[j + 1:].lstrip()[:1]
        opened = before.count("(") - before.count(")") > 0 or before.count("«") - before.count("»") > 0
        if opened or len(tok) <= 2 or "." in tok or tok in ABBREV or (nxt and (nxt.islower() or nxt.isdigit())):
            i = j + 1
            continue
        return j


def tidy_list(t):
    t = re.sub(r"^(?:[-–]\s*)?[α-ω]\)\s+(?=\S)", "", t.strip())       # «α) η ενίσχυση …» -> «η ενίσχυση …»
    t = re.sub(r"\s+[-–]\s+(?=[α-ωa-z]{1,2}\))", " ", t)
    return re.sub(r"\s+", " ", t).strip(" ,;:-–")


def scan_text(txt):
    """-> (purpose clause or '', list of chapter titles, number of articles) from the Markdown of a law."""
    arts = list(ART_RX.finditer(txt))
    purpose = ""
    if arts:
        a0 = arts[0].end()
        a1 = arts[1].start() if len(arts) > 1 else min(len(txt), a0 + 3000)
        blk = re.sub(r"\s+", " ", fix_artifacts(txt[a0: min(a1, a0 + 2500)]))
        m = PURPOSE_RX.search(blk)
        if m:
            tail = blk[m.end():]
            sent = tidy_list(tail[: sentence_end(tail)])
            if len(sent) >= 20:
                purpose = "Σκοπός: " + sent
        else:
            m = WITH_RX.search(blk)
            if m:
                tail = blk[m.start(2):]
                sent = tidy_list(tail[: sentence_end(tail)])
                if len(sent) >= 25:
                    lead = re.sub(r"\s*παρ(?:όντα|ών|όν)\s+", " ", m.group(1))
                    lead = re.sub(r"του\s+παρόντος\s+(?=(?:νόμου|κεφαλαίου|μέρους))", "του ", lead)
                    lead = re.sub(r"του\s+παρόντος\b", "του νόμου", lead)
                    lead = re.sub(r"\s+", " ", lead).strip()
                    purpose = lead + " " + sent
    chapters = []
    seen = set()
    for m in CHAP_RX.finditer(txt):
        title = fix_artifacts(m.group(2)).strip(" .")
        if len(title) < 4 or title in seen or re.match(r"^(?:Άρθρο|ΑΡΘΡΟ)", title):
            continue
        seen.add(title)
        chapters.append(title)
    return purpose, chapters, len(arts)


GENERIC_WORDS = {
    "γενικεσ", "γενικο", "γενικα", "διαταξεισ", "διαταξη", "λοιπεσ", "λοιπα", "τελικεσ", "μεταβατικεσ", "μεταβατικη", "τελικη", "ορισμοι",
    "σκοποσ", "πεδιο", "εφαρμογησ", "αντικειμενο", "εναρξη", "ισχυοσ", "καταργουμενεσ", "καταργουμενων", "καταργησεισ", "εξουσιοδοτικεσ",
    "αρχεσ", "και", "ειδικο", "μεροσ", "ρυθμισεισ", "θεματα", "αλλεσ", "επειγουσεσ", "εισαγωγικεσ", "εισαγωγη", "κοινεσ", "συμπληρωματικεσ",
    "τροποποιησεισ", "ισχυουσεσ", "νομοθεσιασ", "ηλ", "αλλα", "ζητηματα", "ειδικεσ", "σχετικα", "με", "την", "τη", "το", "του", "των", "της",
}
VOCAB_CHARS = 150000
WORD_RX = re.compile("[" + GL + "]+")
FUNC_WORDS = (
    "με τις των για και την του της σε ως το τα τη τον από στα στη στο στην στον στις στους προς επί κατά περί υπό ανά μετά χωρίς πλην "
    "μέχρι που ότι όπως αν δεν θα ενός μιας ένα μια αλλά ή οι τους είναι όσον αφορά μη δια"
).split()
FUNC_MAP = {fold(w): w for w in FUNC_WORDS}


def update_vocab(vocab, txt):
    """Counts the words of the ordinary text (headings in capitals carry no accents and are left out)."""
    for w in WORD_RX.findall(txt[:VOCAB_CHARS]):
        if len(w) < 3 or w == w.upper():
            continue
        w = w.lower()
        vocab[w] = vocab.get(w, 0) + 1


def accent_dict(vocab):
    """Folded word -> (its most frequent accented spelling in the laws themselves, its count)."""
    best = {}
    for w, n in vocab.items():
        k = fold(w)
        if k not in best or n > best[k][1]:
            best[k] = (w, n)
    return best


def restore_accents(title, acc):
    """Chapter titles are partly typeset in capitals, which carry no accents: «Ρυθμίσεις ΓΙΑ ΤΑ ΛΑΪΚΩΝ αγορών» ->
    «Ρυθμίσεις για τα λαϊκών αγορών»; the accented spelling is looked up in the text of the laws; short unknown words in capitals
    (acronyms) stay as they are."""
    letters = [ch for ch in title if ch.isalpha()]
    all_caps = bool(letters) and not any(ch.islower() for ch in letters)

    def rep(m):
        w = m.group(0)
        if w == w.lower():
            return w
        if not all_caps and w[0].isupper() and w[1:] == w[1:].lower():
            return w                                       # an ordinary capitalised word
        if m.start() > 0 and title[m.start() - 1].isdigit():
            return w.lower()                               # 12ΗΣ -> 12ης
        key = fold(w)
        if key in FUNC_MAP:
            return FUNC_MAP[key]
        got = acc.get(key)
        if got and ((got[1] >= 2 and len(key) >= 5) or got[1] >= 20):
            return got[0]
        if len(w) <= 5 and w == w.upper():
            return w                                       # acronym
        return w.lower()

    out = WORD_RX.sub(rep, title)
    return out[:1].upper() + out[1:]


def is_generic(chapter):
    words = fold(re.sub(r"[^" + GL + r"\s]", " ", chapter)).split()
    return not words or all(w in GENERIC_WORDS for w in words)


def words_of(t):
    return set(w for w in fold(re.sub(r"[^" + GL + r"\s]", " ", t)).split() if len(w) > 2)


def compose_long(purpose, chapters, acc=None, title=""):
    parts = []
    if purpose:
        p = smart_cut(purpose, 240)
        if len(p) < len(purpose) and not p.endswith("…"):
            p += "…"
        parts.append(p if p.endswith(("…", ".", ";", ":")) else p + ".")
    tw = words_of(title)
    infos = []
    for c in chapters:
        cw = words_of(c)
        if is_generic(c) or (len(cw) >= 3 and tw and len(cw & tw) / len(cw) >= 0.75):
            continue
        infos.append(restore_accents(c, acc or {}))
    if len(infos) >= 2:
        out, size = [], 0
        for c in infos:
            if size + len(c) > 190 and out:
                break
            out.append(c)
            size += len(c) + 3
        more = len(infos) - len(out)
        parts.append("Περιεχόμενα: " + " · ".join(out) + (" (+%d ακόμη)" % more if more > 0 else ""))
    return " ".join(parts)[:LONG_MAX]


# ---------------------------------------------------------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------------------------------------------------------
def build(catalog, titles, corpus_dir, log=print):
    """catalog: list of records; titles: id -> full title. -> dict for sum-1.json"""
    by = {}
    for i, r in enumerate(catalog):
        if r[1] in ("N", "PD") and r[2]:
            try:
                by[(r[1], int(r[2]), int(str(r[3])[:4]))] = i
            except ValueError:
                pass
    short = [""] * len(catalog)
    longt = [""] * len(catalog)

    # pass 1: labels that do not depend on other documents
    for i, r in enumerate(catalog):
        full = titles.get(r[0]) or r[5] or ""
        short[i] = doc_short(r, full, None) or fallback(r)

    def label_of(k, n, y):
        j = by.get((k, n, y))
        if j is None:
            return ""
        s = short[j]
        return s if s and not AMEND_RX.match(s) and not RATIF_HEAD.match(s) else ""

    # pass 2: amendments get the subject of the law they amend
    for i, r in enumerate(catalog):
        full = titles.get(r[0]) or r[5] or ""
        t = clean_title(full)
        if AMEND_RX.match(t) or (CORR_RX.search(full[:700]) and "|" not in t):
            short[i] = doc_short(r, full, label_of)

    stats = {"purpose": 0, "chapters": 0, "manual": 0}
    vocab, scanned = {}, {}
    for i, r in enumerate(catalog):
        man = manual_for(r)
        if man:
            short[i], longt[i] = man
            stats["manual"] += 1
            continue
        if r[1] not in ("N", "PNP") or RATIF_HEAD.match(clean_title(titles.get(r[0]) or r[5] or "")):
            continue
        path = os.path.join(corpus_dir, "gr", r[0] + ".md")
        if not os.path.isfile(path):
            continue
        try:
            with open(path, encoding="utf-8", errors="replace") as f:
                txt = f.read()
        except OSError:
            continue
        update_vocab(vocab, txt)
        purpose, chapters, _ = scan_text(txt)
        scanned[i] = (purpose, chapters, clean_title(titles.get(r[0]) or r[5] or ""))
    acc = accent_dict(vocab)
    for i, (purpose, chapters, title) in scanned.items():
        longt[i] = compose_long(purpose, chapters, acc, title)
        stats["purpose"] += 1 if purpose else 0
        stats["chapters"] += 1 if "Περιεχόμενα:" in longt[i] else 0
    return {"v": 1, "s": short, "d": longt, "m": stats}


def main():
    corpus, feats, v3 = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(os.path.join(v3, "catalog-3.json"), encoding="utf-8") as f:
        catalog = json.load(f)
    titles = {}
    with open(feats, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            titles[row["identifier"]] = row.get("title", "")
    out = build(catalog, titles, corpus)
    path = os.path.join(v3, "sum-1.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    # the page finds the file through the manifest (make_pwa.py then gives it a content hash like every other data file)
    man_path = os.path.join(v3, "manifest-3.json")
    if os.path.isfile(man_path):
        with open(man_path, encoding="utf-8") as f:
            man = json.load(f)
        man["sum"] = ["v3/sum-1.json", os.path.getsize(path)]
        with open(man_path, "w", encoding="utf-8") as f:
            json.dump(man, f, ensure_ascii=False, indent=1)
    n = len(catalog)
    empty = sum(1 for s in out["s"] if not s)
    longer = sum(1 for d in out["d"] if d)
    print("summaries: %d documents | %d without label | %d with longer text | %s" % (n, empty, longer, out["m"]))


if __name__ == "__main__":
    main()
