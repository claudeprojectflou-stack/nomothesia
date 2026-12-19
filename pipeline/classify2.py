#!/usr/bin/env python3
"""Extract title/law number and per-domain keyword features from gr/*.md.

Usage: python3 -I classify2.py <repo_dir> <out_csv>
The repo is untrusted data: files are only read, never executed.
"""
import csv
import os
import re
import sys

repo, out_csv = sys.argv[1], sys.argv[2]
grdir = os.path.join(repo, "gr")

# 1:1 character map: strip accents/final sigma and fold Latin look-alikes (OCR/typing
# mixes e.g. a Latin "NOMO" with a Greek final sigma) into Greek letters.
TABLE = str.maketrans("άέήίόύώϊϋΐΰςabehikmnoptuvxyz", "αεηιουωιυιυσαβεηικμνορτυνχυζ")


def norm(s):
    return s.lower().translate(TABLE)


FM_RE = re.compile(r"\A---\n(.*?)\n---\n", re.S)
KV_RE = re.compile(r'^([A-Za-z_]+):\s*"(.*)"\s*$')

# heading patterns work on the normalized text (lowercase, no accents)
HEAD_RES = [
    re.compile(r"νομοσ\s+υπ.{0,3}\s*αριθ[μ]?\.?\s*(\d+)"),
    re.compile(r"προεδρικο\s+διαταγμα\s+υπ.{0,3}\s*αριθ[μ]?\.?\s*(\d+)"),
    re.compile(r"κανονισμοσ\s+υπ.{0,3}\s*αριθ[μ]?\.?\s*(\d+)"),
    re.compile(r"(πραξη\s+νομοθετικου\s+περιεχομενου)()"),
]
END_RE = re.compile(r"[οη]\s+προεδροσ|εχοντασ\s+υποψη|εκδιδομε|οπωσ\s+προβλεπεται|προεδροσ\s+τησ\s+δημοκρατιασ")
ISSUE_RE = re.compile(r"αρ\.?\s*φυλλου\s+\d+\s+\d+\s+\S+\s+\d{4}")


def parse_fm(txt):
    m = FM_RE.match(txt)
    if not m:
        return {}, txt
    fm = {}
    for line in m.group(1).split("\n"):
        k = KV_RE.match(line)
        if k:
            fm[k.group(1)] = k.group(2)
    return fm, txt[m.end():]


def clean(s):
    s = re.sub(r"[*#]+", " ", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


DOMAINS = {
    "logistika": {
        "title": [
            "φορολογ", "φορου εισοδηματοσ", "προστιθεμενησ αξιασ", "φ.π.α", "λογιστ",
            "βιβλιων και στοιχειων", "τιμολογ", "ορκωτων ελεγκτων", "ελεγκτικ",
            "οικονομικο επιμελητηριο", "δημοσιων εσοδων", "τελωνει", "ενιαιοσ φοροσ",
            "χαρτοσημ", "ανωνυμων εταιρειων", "γενικο εμπορικο μητρωο",
            "τελοσ επιτηδευματοσ", "αποφυγη διπλησ φορολογιασ",
            "αποφυγησ τησ διπλησ", "διπλησ φορολογιασ",
        ],
        "body": [
            "φορολογιασ εισοδηματοσ", "φορολογικησ διαδικασιασ", "προστιθεμενησ αξιασ",
            "λογιστικ", "βιβλιων και στοιχειων", "τιμολογ", "φορου εισοδηματοσ",
            "ελληνικα λογιστικα προτυπα", "ααδε", "αρχη δημοσιων εσοδων", "φορολογουμεν",
        ],
    },
    "dikigoroi": {
        "title": [
            "δικηγορ", "δικαστικ", "δικονομι", "δικαστηρι", "συμβολαιογραφ", "ποινικ",
            "αστικου κωδικα", "πτωχευτικ", "διαμεσολαβ", "νομικησ βοηθειασ", "ανακριτ",
            "εισαγγελ", "δικαστων", "ειρηνοδικ", "πρωτοδικ", "αρειου παγου",
            "συμβουλιου τησ επικρατειασ", "κληρονομικ", "οικογενειακ", "διαζυγι",
            "δικαιοσυνησ", "αναγκαστικ", "πλειστηριασμ", "ασφαλιστικα μετρα",
            "ιδιωτικου διεθνουσ", "κωδικασ", "κωδικα", "κωδικοποιηση",
        ],
        "body": [
            "δικηγορ", "δικονομι", "συμβολαιογραφ", "ποινικοσ κωδικασ", "αστικοσ κωδικασ",
            "κωδικασ πολιτικησ δικονομιασ", "κωδικασ ποινικησ δικονομιασ",
        ],
    },
    "michanikoi": {
        "title": [
            "μηχανικ", "τεχνικο επιμελητηριο", "τεχνικου επιμελητηριου", "δημοσιων εργων",
            "δημοσια εργα", "δημοσιων συμβασεων", "συμβασεισ δημοσιων", "μελετ",
            "εργοληπτ", "εργολαβ", "τεχνικων εργων", "ενεργειακ", "αντισεισμικ",
            "κτιριοδομικ", "οικοδομικ", "αδειεσ δομησησ", "ελεγκτων δομησησ", "ανανεωσιμ",
            "φωτοβολταικ", "υδατων", "πυροπροστασ", "ανελκυστηρ", "εκτιμητ",
            "ηλεκτρομηχανολογικ", "τεχνικων επαγγελματων", "δομησ",
        ],
        "body": [
            "μηχανικ", "τεχνικο επιμελητηριο", "δημοσιων εργων", "δημοσιων συμβασεων",
            "μελετησ", "μελετων", "εργοληπτ", "αδεια δομησησ", "ελεγκτ δομησησ",
        ],
    },
    "poleodomia": {
        "title": [
            "πολεοδομ", "χωροταξ", "οικοδομικ", "δομηση", "δομησησ", "αυθαιρετ", "ρυμοτομ",
            "οικισμ", "χρησεισ γησ", "χρησεων γησ", "εκτοσ σχεδιου", "ελεγκτων δομησησ", "κτηματολογ",
            "δασικ", "αιγιαλο", "παραλια", "δομημενο περιβαλλον", "δομημενου περιβαλλοντοσ",
            "αναπλαση", "ανοικοδομηση", "ταυτοτητα κτιριου", "ταυτοτητα ακινητου", "συντελεστ δομησησ",
            "αρτιοτητα", "υποθηκοφυλακ", "περιβαλλοντικησ αδειοδοτησησ", "κτιριων",
        ],
        "body": [
            "πολεοδομ", "χωροταξ", "αυθαιρετ", "οικοδομικησ αδειασ", "αδεια δομησησ",
            "δομησησ", "δομησεωσ", "ρυμοτομ", "οικοδομικ", "ελεγκτ δομησησ", "εκτοσ σχεδιου",
            "κτηματολογ",
        ],
    },
    "archaiologika": {
        "title": [
            "αρχαιοτητ", "αρχαιολογ", "μνημει", "πολιτιστικησ κληρονομιασ",
            "πολιτιστικη κληρονομια", "πολιτιστικων αγαθων", "διατηρητε", "μουσει",
            "πολιτιστικ", "πολιτισμου", "αναστηλωσ", "ανασκαφ", "υποβρυχι",
        ],
        "body": [
            "αρχαιοτητ", "αρχαιολογικ", "μνημει", "πολιτιστικησ κληρονομιασ",
            "κεντρικο αρχαιολογικο συμβουλιο", "εφορεια αρχαιοτητων", "πολιτιστικων αγαθων",
        ],
    },
}

rows = []
files = sorted(f for f in os.listdir(grdir) if f.endswith(".md"))
for name in files:
    path = os.path.join(grdir, name)
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            txt = f.read()
    except OSError:
        continue
    fm, body = parse_fm(txt)
    head = body[:9000]
    low = norm(head)
    aligned = len(low) == len(head)
    offs = None
    if not aligned:
        # a stray «İ» (dotted capital I) lowercases to two characters, so `low` is longer than `head`: map every position of
        # `low` back to the character of `head` that produced it, to cut the title from the original text (with its accents
        # and capitals) and not from the normalised one
        offs = []
        for j, ch in enumerate(head):
            offs.extend([j] * len(ch.lower()))
        if len(offs) != len(low):
            offs = None

    def cut(a, b):
        if aligned:
            return head[a:b]
        if offs is None:
            return low[a:b]
        return head[offs[a] if a < len(offs) else len(head):offs[b] if b < len(offs) else len(head)]

    law_no, title = "", ""
    for rx in HEAD_RES:
        m = rx.search(low)
        if m:
            law_no = m.group(1) if m.lastindex and m.group(1) else ""
            start = m.end()
            e = END_RE.search(low, start)
            end = e.start() if e else min(start + 700, len(low))
            title = clean(cut(start, end))[:500]
            break
    if not title:
        mi = ISSUE_RE.search(low)
        start = mi.end() if mi else 0
        title = clean(cut(start, start + 500))[:300]
    nt = norm(title)
    nb = norm(body)
    chars = len(body)
    row = {
        "identifier": fm.get("identifier", name[:-3]),
        "fek_label": fm.get("fek_label", ""),
        "publication_date": fm.get("publication_date", ""),
        "rank": fm.get("rank", ""),
        "law_no": law_no,
        "title": title,
        "pages": fm.get("pages", ""),
        "status": fm.get("status", ""),
        "amended_by_count": fm.get("amended_by_count", ""),
        "source_pdf": fm.get("source", ""),
        "path": "gr/" + name,
        "chars": chars,
    }
    for dom, spec in DOMAINS.items():
        row["t_" + dom] = sum(1 for s in spec["title"] if s in nt)
        row["b_" + dom] = sum(nb.count(s) for s in spec["body"])
    rows.append(row)

with open(out_csv, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
notitle = sum(1 for r in rows if len(r["title"]) < 15)
nolaw = sum(1 for r in rows if r["rank"] in ("nomos", "proedriko_diatagma") and not r["law_no"])
print("rows:", len(rows), "| very short titles:", notitle, "| nomos/PD without number:", nolaw)
