#!/usr/bin/env python3
"""Assign laws to professional domains from features.csv (titles + body keyword counts).

Usage: python3 -I select_domains.py <features.csv> <out_csv>
Tier A = a strong stem appears in the law's title. Tier B = weak title stem plus some
body evidence, or heavy body evidence only (omnibus laws). Nothing is read from the repo.
"""
import csv
import re
import sys

feat, out_csv = sys.argv[1], sys.argv[2]
TABLE = str.maketrans("άέήίόύώϊϋΐΰςabehikmnoptuvxyz", "αεηιουωιυιυσαβεηικμνορτυνχυζ")


def norm(s):
    return s.lower().translate(TABLE)


RANKS = ("nomos", "proedriko_diatagma", "pnp")

STRONG = {
    "logistika": [
        "φορολογ", "φορου εισοδηματοσ", "προστιθεμενησ αξιασ", "φ.π.α", "λογιστ",
        "βιβλιων και στοιχειων", "τιμολογ", "ορκωτων ελεγκτων", "οικονομικο επιμελητηριο",
        "δημοσιων εσοδων", "τελωνει", "ενιαιοσ φοροσ", "χαρτοσημ", "τελοσ επιτηδευματοσ",
        "ανωνυμων εταιρειων", "γενικο εμπορικο μητρωο", "φοροδιαφυγ", "διεθνων λογιστικων",
        "ιδιωτικων κεφαλαιουχικων", "εταιρειων περιορισμενησ ευθυνησ", "νομικων προσωπων και νομικων οντοτητων",
    ],
    "dikigoroi": [
        "δικηγορ", "δικονομι", "συμβολαιογραφ", "ποινικ", "αστικου κωδικα", "πτωχευτικ",
        "διαμεσολαβ", "νομικησ βοηθειασ", "ανακριτ", "ειρηνοδικ", "πρωτοδικ", "αρειου παγου",
        "συμβουλιου τησ επικρατειασ", "διαζυγι", "πλειστηριασμ", "ασφαλιστικα μετρα",
        "ιδιωτικου διεθνουσ", "οργανισμου δικαστηριων", "δικαστικων", "δικαστων", "δικαστηρι",
        "εμπορικο δικαιο", "εργατικου δικαιου", "αναγκαστικη εκτελεσ", "κληρονομιων", "κληρονομικ", "κληρονομητηρι",
    ],
    "michanikoi": [
        "μηχανικ", "τεχνικο επιμελητηριο", "τεχνικου επιμελητηριου", "δημοσιων εργων",
        "δημοσια εργα", "δημοσιων συμβασεων", "συμβασεισ δημοσιων", "δημοσιεσ συμβασεισ", "εργοληπτ",
        "τεχνικων εργων", "αντισεισμικ", "κτιριοδομικ", "αδειεσ δομησησ", "ελεγκτων δομησησ",
        "ενεργειακη αποδοση", "ενεργειακησ αποδοσησ", "ανανεωσιμ", "φωτοβολταικ",
        "πυροπροστασ", "ανελκυστηρ", "ηλεκτρομηχανολογικ", "μελετητ", "μελετων εργων",
    ],
    "poleodomia": [
        "πολεοδομ", "χωροταξ", "αυθαιρετ", "ρυμοτομ", "χρησεισ γησ", "χρησεων γησ",
        "εκτοσ σχεδιου", "ελεγκτων δομησησ", "ταυτοτητα κτιριου", "ταυτοτητα ακινητου",
        "δομημενο περιβαλλον", "δομημενου περιβαλλοντοσ", "αδεια δομησησ", "αδειασ δομησησ",
        "αδειεσ δομησησ", "συντελεστ δομησησ", "οικοδομικ", "κτηματολογ", "δασικ", "αιγιαλο",
        "αρτιοτητα", "υποθηκοφυλακ", "δομηση", "δομησησ", "δομησεωσ", "οικοδομησ",
    ],
    "archaiologika": [
        "αρχαιοτητ", "αρχαιολογ", "μνημει", "πολιτιστικησ κληρονομιασ", "πολιτιστικη κληρονομια",
        "πολιτιστικων αγαθων", "διατηρητε", "αναστηλωσ", "ανασκαφ",
    ],
}
WEAK = {
    "logistika": ["εισφορ", "χρηματοοικονομικ", "οφειλων", "ρυθμιση οφειλων"],
    "dikigoroi": ["εισαγγελ", "οικογενειακ", "αναγκαστικ", "δικαιοσυνησ"],
    "michanikoi": ["μελετ", "δομησ", "οικοδομικ", "υδατων", "εκτιμητ", "ενεργειακ"],
    "poleodomia": ["οικισμ", "παραλια", "αναπλαση", "ανοικοδομηση", "περιβαλλοντικησ αδειοδοτησησ", "κτιριων", "ακινητ"],
    "archaiologika": ["μουσει", "πολιτιστικ", "πολιτισμου"],
}
EXCLUDE_TITLE = [
    "αποδοχη παραιτησησ", "ιδρυση ενοριασ", "μετονομασια", "κατανομη οργανικων θεσεων",
    "ανακατανομη", "χορηγηση ιθαγενειασ", "συγχωνευση του ειδικου", "συσταση ενοριασ",
]

# body-only threshold for omnibus laws (absolute hits + density per 10k characters)
BODY_HITS_MIN = {"logistika": 60, "dikigoroi": 60, "michanikoi": 60, "poleodomia": 40, "archaiologika": 15}
EXCLUDE_DOMAIN = {"poleodomia": ["δικαστηρι"]}   # e.g. "χωροταξικη αναδιαρθρωση των δικαστηριων"
BODY_DENS_MIN = 6.0
WEAK_BODY_MIN = 3

LETTER = "α-ω"
def compile_stems(stems):
    return [(s, re.compile(r"(?<![" + LETTER + "])" + re.escape(s))) for s in stems]

C_STRONG = {d: compile_stems(v) for d, v in STRONG.items()}
C_WEAK = {d: compile_stems(v) for d, v in WEAK.items()}
# ministry names inside titles ("... αρμοδιοτητας Υπουργειου Περιβαλλοντος, Χωροταξιασ ...") are not subject matter
MIN_RE = re.compile(r"υπουργει(?:ου|α|ων)\s+[^.;:»(]{0,110}")

rows = list(csv.DictReader(open(feat, encoding="utf-8")))
out_rows = []
for r in rows:
    r2 = dict(r)
    nt = MIN_RE.sub(" ", norm(r["title"]))
    excluded = any(s in nt for s in EXCLUDE_TITLE)
    chars = max(int(r["chars"]), 1)
    domains_a, domains_b = [], []
    if r["rank"] in RANKS and not excluded:
        for d in STRONG:
            if any(x in nt for x in EXCLUDE_DOMAIN.get(d, [])):
                continue
            strong = [s for s, rx in C_STRONG[d] if rx.search(nt)]
            weak = [s for s, rx in C_WEAK[d] if rx.search(nt)]
            hits = int(r["b_" + d])
            dens = hits / (chars / 10000)
            if strong:
                domains_a.append(d)
            elif weak and hits >= WEAK_BODY_MIN:
                domains_b.append(d)
            elif hits >= BODY_HITS_MIN[d] and dens >= BODY_DENS_MIN:
                domains_b.append(d)
    try:
        pages = int(r["pages"])
    except ValueError:
        pages = 0
    cpp = chars / pages if pages else 0
    r2["chars_per_page"] = round(cpp)
    r2["text_status"] = "ellipes" if (pages >= 3 and cpp < 800) else "ok"
    r2["tier_a"] = ";".join(domains_a)
    r2["tier_b"] = ";".join(domains_b)
    out_rows.append(r2)

with open(out_csv, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()))
    w.writeheader()
    w.writerows(out_rows)

for d in STRONG:
    a = [r for r in out_rows if d in r["tier_a"].split(";")]
    b = [r for r in out_rows if d in r["tier_b"].split(";")]
    mb = sum(int(r["chars"]) for r in a + b) / 1e6
    print(f"{d:14s} A={len(a):4d}  B={len(b):4d}  ~{mb:5.1f} MB text")
