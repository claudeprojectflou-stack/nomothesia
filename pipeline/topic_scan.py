#!/usr/bin/env python3
"""Count topic keywords in every law body. Usage: python3 -I topic_scan.py <repo> <features_csv> <out_csv>"""
import csv, json, os, re, sys
csv.field_size_limit(10**9)
repo, feat, out = sys.argv[1:4]
TABLE = str.maketrans("άέήίόύώϊϋΐΰςabehikmnoptuvxyz", "αεηιουωιυιυσαβεηικμνορτυνχυζ")
norm = lambda s: s.lower().translate(TABLE)
B = {
 "ergatika": ["δωρο χριστουγεννων", "δωρου χριστουγεννων", "δωρο πασχα", "δωρου πασχα", "επιδομα αδειασ", "επιδοματοσ αδειασ",
              "κατωτατοσ μισθοσ", "κατωτατου μισθου", "κατωτατων μισθων", "αδεια μητροτητασ", "αδειασ μητροτητασ", "αδεια πατροτητασ",
              "αδειασ πατροτητασ", "γονικη αδεια", "γονικησ αδειασ", "ετησια αδεια", "ετησιασ αδειασ", "αδεια αναψυχησ",
              "συλλογικη συμβαση εργασιασ", "συλλογικησ συμβασεωσ εργασιασ", "συλλογικεσ συμβασεισ εργασιασ", "συλλογικων συμβασεων εργασιασ",
              "καταγγελια τησ συμβασεωσ εργασιασ", "καταγγελιασ τησ συμβασεωσ εργασιασ", "αποζημιωση απολυσησ", "αποζημιωσησ απολυσησ",
              "ομαδικεσ απολυσεισ", "ομαδικων απολυσεων", "υπερωρι", "χρονοσ εργασιασ", "χρονου εργασιασ", "ωραριο εργασιασ",
              "ωραριου εργασιασ", "τηλεργασ", "μερικη απασχολη", "αδηλωτη εργασια", "αδηλωτησ εργασιασ", "επιθεωρηση εργασιασ",
              "επιθεωρησησ εργασιασ", "κωδικασ ατομικου εργατικου δικαιου", "κωδικα ατομικου εργατικου δικαιου"],
 "ktimatologio": ["κτηματολογ", "κτηματογραφ", "υποθηκοφυλακ", "δασικου χαρτη", "δασικων χαρτων", "πρωτων εγγραφων", "ανακριβ"],
 "foroi": ["φορολογ", "φορου εισοδηματοσ", "προστιθεμενησ αξιασ", "φ.π.α", "ενφια", "φορου μεταβιβασησ", "τελη κυκλοφοριασ", "ειδικου φορου καταναλωσησ"],
 "paravaseis": ["παραβασ", "προστιμ", "διοικητικεσ κυρωσεισ", "διοικητικων κυρωσεων"],
 "psifiaka": ["κρυπτοστοιχ", "κρυπτονομισ", "εικονικων νομισματων", "εικονικα νομισματα", "κατανεμημενου καθολικου", "ψηφιακων πορτοφολ", "ηλεκτρονικου εμποριου", "υπηρεσιων τησ κοινωνιασ τησ πληροφοριασ", "ψηφιακων υπηρεσιων", "ψηφιακου περιεχομενου", "διαχειριστεσ πλατφορμ", "διαχειριστων πλατφορμ", "επιγραμμικων πλατφορμ", "επιγραμμικεσ πλατφορμ", "κυβερνοασφαλει", "υπηρεσιων πληρωμων", "ηλεκτρονικου χρηματοσ", "πληθοχρηματοδοτ", "νομιμοποιησησ εσοδων", "διασυνοριακων μετατροπ", "διασυνοριακων συγχωνευσ", "διασυνοριακεσ μετατροπ", "διασυνοριακεσ συγχωνευσ", "νεοφυ", "ψηφιακων νομαδων", "ψηφιακοι νομαδεσ", "τεχνητησ νοημοσυνησ", "ελαχιστου επιπεδου φορολογ", "προσβασιμοτητ"],
 "epidomata": ["επιδομα παιδι", "επιδοματοσ παιδι", "επιδομα στεγασ", "επιδοματοσ στεγασ", "επιδομα γεννησ", "επιδοματοσ γεννησ", "επιδομα ανεργ", "επιδοματοσ ανεργ", "επιδομα θερμανσ", "επιδοματοσ θερμανσ", "εγγυημενο εισοδημα", "εγγυημενου εισοδηματοσ", "κοινωνικο εισοδημα", "κοινωνικου εισοδηματοσ", "προνοιακ", "οπεκα", "αναπηρικ", "ατομα με αναπηρια", "ατομων με αναπηρια", "αποζημιωση ειδικου σκοπου", "αποζημιωσησ ειδικου σκοπου", "κοινωνικο μερισμα", "κοινωνικου μερισματοσ", "επιδομα μητροτ", "επιδοματοσ μητροτ"],
}
# more topics: the body stems live in pipeline/topics/<topic>.json, next to the rest of the topic (see build_site.py)
TOPIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "topics")
if os.path.isdir(TOPIC_DIR):
    for fn in sorted(os.listdir(TOPIC_DIR)):
        if fn.endswith(".json") and not fn.startswith("_"):
            with open(os.path.join(TOPIC_DIR, fn), encoding="utf-8") as fh:
                t = json.load(fh)
            if t.get("body"):
                B[t["key"]] = [norm(x) for x in t["body"]]
# --only a,b: count just these topics and keep the other columns of an earlier run (for working on one topic)
only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
old = {}
if only and os.path.exists(out):
    with open(out, encoding="utf-8") as fh:
        old = {r["identifier"]: r for r in csv.DictReader(fh)}
scan = [k for k in B if only is None or k in only]
RX = {k: re.compile(r"(?<![α-ωa-z0-9])(?:" + "|".join(re.escape(s) for s in B[k]) + ")") for k in scan}
rows = [r for r in csv.DictReader(open(feat, encoding="utf-8")) if r["rank"] in ("nomos", "pnp")]
with open(out, "w", encoding="utf-8", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(["identifier", "chars"] + list(B))
    for r in rows:
        t = open(os.path.join(repo, "gr", r["identifier"] + ".md"), encoding="utf-8", errors="replace").read()
        nb = norm(t)
        prev = old.get(r["identifier"], {})
        w.writerow([r["identifier"], r["chars"]] + [len(RX[k].findall(nb)) if k in RX else int(prev.get(k) or 0) for k in B])
print("scanned", len(rows), "| topics:", len(scan))
