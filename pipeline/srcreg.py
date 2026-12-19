"""Μητρώο πηγών: το αρχείο pipeline/sources.json έχει όλα τα λινκ από όπου παίρνει η εφαρμογή τους νόμους.
Το διαβάζουν η εβδομαδιαία ενημέρωση (ingest/fetch_fek.py, .github/workflows), το build της σελίδας (build_site.py,
make_page.py) και ο έλεγχος των λινκ (sources_check.py). Αν το αρχείο λείπει ή είναι χαλασμένο, ισχύουν οι προεπιλογές
εδώ, ώστε να μη σταματήσει ποτέ η ενημέρωση για ένα λάθος σε ένα λινκ.

Χρήση από το κέλυφος:
  python3 pipeline/srcreg.py corpus            τυπώνει το λινκ της πηγής «corpus»
  python3 pipeline/srcreg.py --check           ελέγχει ότι το αρχείο είναι σωστό (κωδικός εξόδου 1 αν έχει λάθος)
"""
import json
import os
import re
import sys
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "sources.json")

# Οι προεπιλογές: ό,τι δούλευε πριν υπάρξει το μητρώο.
DEFAULTS = {
    "corpus": "https://github.com/lighteternal/legalize-gr",
    "fek_pdf": "https://ia37rg02wpsa01.blob.core.windows.net/fek/",
    "eurlex": "https://eur-lex.europa.eu/eli/",
}
# Η διαδρομή ενός ΦΕΚ μέσα στον αποθηκευτικό χώρο του Εθνικού Τυπογραφείου (σταθερή: αλλάζει μόνο ο διακομιστής).
FEK_PATH = "01/{y}/{y}01{n:05d}.pdf"
# Οι «βάσεις» τελειώνουν πάντα σε «/»: μετά τους κολλάμε διαδρομή.
BASE_KINDS = ("base",)
KINDS = ("repo", "base", "page")
SCOPES = ("both", "page", "ci")
MAX_LEN = 300


def clean_url(u, base=False):
    """Επιστρέφει το λινκ καθαρισμένο, ή σηκώνει ValueError με μήνυμα στα ελληνικά. Μόνο https, χωρίς κωδικούς μέσα στο λινκ."""
    if not isinstance(u, str):
        raise ValueError("Το λινκ λείπει.")
    u = u.strip()
    if not u:
        raise ValueError("Το λινκ είναι κενό.")
    if len(u) > MAX_LEN:
        raise ValueError("Το λινκ είναι υπερβολικά μεγάλο.")
    if re.search(r"\s|[\x00-\x1f\x7f<>\"'`\\]", u):
        raise ValueError("Το λινκ έχει κενά ή περίεργους χαρακτήρες.")
    try:
        p = urlsplit(u)
        host = p.hostname or ""
        p.port  # noqa: B018 (σηκώνει ValueError αν η θύρα είναι λάθος)
    except ValueError:
        raise ValueError("Το λινκ δεν είναι σωστό.") from None
    if p.scheme != "https":
        raise ValueError("Το λινκ πρέπει να αρχίζει με https://")
    if p.username or p.password or "@" in p.netloc:
        raise ValueError("Το λινκ δεν πρέπει να έχει όνομα χρήστη ή κωδικό μέσα.")
    if not re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+", host.lower()):
        raise ValueError("Το όνομα του διακομιστή δεν είναι σωστό.")
    if p.fragment and base:
        u = u.split("#", 1)[0]
    if base and not u.endswith("/"):
        if p.query:
            raise ValueError("Μια βάση δεν μπορεί να έχει παραμέτρους (με «?»): χρειάζεται διαδρομή που τελειώνει σε «/».")
        u += "/"
    return u


def load(path=None):
    """Το μητρώο ως λεξικό. Λάθος αρχείο: προειδοποίηση και προεπιλογές (ποτέ εξαίρεση)."""
    path = path or PATH
    try:
        with open(path, encoding="utf-8") as fh:
            reg = json.load(fh)
        problems = check(reg)
        if problems:
            raise ValueError("; ".join(problems[:3]))
        return reg
    except Exception as e:  # noqa: BLE001
        print("::warning title=Μητρώο πηγών::%s: %s — χρησιμοποιούνται οι προεπιλογές" % (os.path.basename(path), e), file=sys.stderr)
        return {"version": 0, "sources": [
            {"id": k, "url": v, "kind": "repo" if k == "corpus" else "base", "scope": "both", "group": "legislation"} for k, v in DEFAULTS.items()
        ]}


def check(reg):
    """Λίστα προβλημάτων (κενή = όλα εντάξει)."""
    out = []
    if not isinstance(reg, dict) or not isinstance(reg.get("sources"), list):
        return ["λείπει η λίστα «sources»"]
    seen = set()
    for i, s in enumerate(reg["sources"]):
        if not isinstance(s, dict):
            out.append("η πηγή %d δεν είναι αντικείμενο" % i)
            continue
        sid = s.get("id")
        if not isinstance(sid, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_\-]{0,40}", sid or ""):
            out.append("η πηγή %d δεν έχει σωστό id" % i)
            continue
        if sid in seen:
            out.append("διπλό id: " + sid)
        seen.add(sid)
        if s.get("kind", "page") not in KINDS:
            out.append("%s: άγνωστο είδος «%s»" % (sid, s.get("kind")))
        if s.get("scope", "both") not in SCOPES:
            out.append("%s: άγνωστο πεδίο «%s»" % (sid, s.get("scope")))
        try:
            clean_url(s.get("url"), base=s.get("kind") in BASE_KINDS)
        except ValueError as e:
            out.append("%s: %s" % (sid, e))
    for need in DEFAULTS:
        if need not in seen:
            out.append("λείπει η πηγή «%s»" % need)
    return out


def find(reg, sid):
    for s in reg.get("sources", []):
        if s.get("id") == sid:
            return s
    return None


def url(sid, reg=None):
    """Το λινκ της πηγής. Αν είναι χαλασμένο, η προεπιλογή (όχι εξαίρεση)."""
    reg = reg if reg is not None else load()
    s = find(reg, sid)
    base = bool(s and s.get("kind") in BASE_KINDS)
    try:
        return clean_url(s.get("url") if s else None, base=base)
    except ValueError:
        if sid in DEFAULTS:
            return DEFAULTS[sid]
        raise


def fek_pdf_template(reg=None):
    """Το πρότυπο λινκ ενός ΦΕΚ, με {y} για το έτος και {n} για τον αριθμό."""
    return url("fek_pdf", reg) + FEK_PATH


def rules_urls(reg=None):
    """{δείκτης στο rules/ergasia.json «sources»: λινκ} για τις πηγές του υπολογιστή δικαιωμάτων."""
    reg = reg if reg is not None else load()
    out = {}
    for s in reg.get("sources", []):
        if s.get("group") == "rules" and isinstance(s.get("index"), int):
            try:
                out[s["index"]] = clean_url(s.get("url"))
            except ValueError:
                pass
    return out


def main(argv):
    if len(argv) == 2 and argv[1] == "--check":
        try:
            with open(PATH, encoding="utf-8") as fh:
                problems = check(json.load(fh))
        except Exception as e:  # noqa: BLE001
            problems = [str(e)]
        for p in problems:
            print("✗", p)
        print("sources.json:", "OK" if not problems else "%d προβλήματα" % len(problems))
        return 1 if problems else 0
    if len(argv) == 2:
        try:
            print(url(argv[1]))
        except ValueError as e:
            print("Άγνωστη πηγή «%s»: %s" % (argv[1], e), file=sys.stderr)
            return 1
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
