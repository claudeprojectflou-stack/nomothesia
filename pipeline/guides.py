"""«Οδηγοί διαδικασιών»: έλεγχος και συναρμολόγηση των οδηγών του pipeline/guides/*.json.

Κάθε οδηγός είναι γραμμένος από άνθρωπο (ή από τον Claude, όταν του το ζητήσουν) με βάση το κείμενο του νόμου και επίσημες πηγές.
Εδώ ΔΕΝ γράφεται τίποτα νέο: κάθε δήλωση του οδηγού που στηρίζεται σε άρθρο έχει παραπομπή (refs) με τις φράσεις
(must) που πρέπει να υπάρχουν στο κείμενο του άρθρου. Το build ελέγχει ότι οι φράσεις υπάρχουν· αν όχι (π.χ. ένας νέος νόμος άλλαξε
το άρθρο ή η βάση ενημερώθηκε), η παραπομπή σημειώνεται ως «χρειάζεται επανέλεγχο» και η σελίδα το δείχνει στον χρήστη.

Έλεγχος «παλιού κειμένου»: οι κώδικες της βάσης είναι ενοποιημένα κείμενα μιας ημερομηνίας και τα ΦΕΚ είναι «όπως δημοσιεύθηκαν».
Για κάθε παραπομπή το build ψάχνει νεότερους νόμους που τροποποιούν το ίδιο άρθρο (guides_stale.py). Αν βρεθεί, ο συντάκτης πρέπει είτε
να στρέψει την παραπομπή στο άρθρο του νεότερου νόμου που τυπώνει ολόκληρο το νέο κείμενο και να δηλώσει `about` (το άρθρο που τροποποιείται),
είτε να δώσει `ack` {ΦΕΚ-id: λόγος} (γιατί η τροποποίηση δεν αλλάζει όσα λέει ο οδηγός). Ό,τι δεν καλύπτεται σημαίνεται «χρειάζεται επανέλεγχο».

Η σελίδα δεν δίνει νομικές συμβουλές: ο οδηγός γράφει ότι είναι γενική πληροφόρηση και στέλνει σε δικηγόρο όπου η εκπροσώπηση είναι υποχρεωτική.

Χρήση: python3 -I guides.py <corpus_dir> <guides_dir> <site_v3_dir> [--strict]
   γράφει <site_v3_dir>/odigoi-1.json και το βάζει στο manifest (manifest-3.json, κλειδί «guides»)
   --strict: τερματίζει με σφάλμα (1) αν κάποια παραπομπή δεν επαληθεύεται ή ο οδηγός είναι ελλιπής (για τα τεστ)
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guides_stale as gst  # noqa: E402

_PLAIN = {"ά": "α", "έ": "ε", "ή": "η", "ί": "ι", "ό": "ο", "ύ": "υ", "ώ": "ω", "ϊ": "ι", "ϋ": "υ", "ΐ": "ι", "ΰ": "υ", "ς": "σ"}
FOLD = str.maketrans(_PLAIN)
# Επικεφαλίδα άρθρου στα αρχεία του corpus: «##### Άρθρο 5», «##### Άρθρο 12Α», με κενό ή NBSP (\xa0) πριν από τον αριθμό και το γράμμα
HEAD = re.compile(r"^#{5} Άρθρο[ \xa0]+(\d+(?:[ \xa0]?[Α-ΩA-Z]{1,2}(?![Α-Ωα-ωά-ώA-Za-z]))?)\s*(.*)$")


def fold(s):
    """Πεζά και χωρίς τόνους, με το ΙΔΙΟ μήκος (οι θέσεις του αρχικού κειμένου μένουν σωστές)."""
    return s.lower().translate(FOLD)


def articles(text):
    """[(«Άρθρο 5», σώμα)]. Στα ΦΕΚ οι τίτλοι μπορεί να προηγούνται των σωμάτων· οι τίτλοι χωρίς σώμα απλώς δεν δίνουν τίποτα."""
    out, label, buf = [], None, []
    for line in text.split("\n"):
        m = HEAD.match(line)
        if m:
            if label and buf:
                out.append((label, "\n".join(buf)))
            label, buf = "Άρθρο " + re.sub(r"[ \xa0]+", "", m.group(1)), [m.group(2)] if m.group(2) else []
            continue
        if line.startswith("#"):
            if label and buf:
                out.append((label, "\n".join(buf)))
            label, buf = None, []
            continue
        if label is not None:
            buf.append(line)
    if label and buf:
        out.append((label, "\n".join(buf)))
    return out

CODE_NAMES = {
    "KPolD": r"Κώδικα\s+Πολιτικής\s+Δικονομίας|Κ\.\s?Πολ\.\s?Δ",
    "AK": r"Αστικού\s+Κώδικα|Αστικό\s+Κώδικα",
    "KPoinD": r"Κώδικα\s+Ποινικής\s+Δικονομίας|Κ\.\s?Ποιν\.\s?Δ",
    "PK": r"Ποινικού\s+Κώδικα",
    "KD": r"Κώδικα\s+Δικηγόρων|ν\.\s*4194/2013",
}
AMEND_VERBS = re.compile(r"Τροποποίηση|Αντικατάσταση|Προσθήκη|Κατάργηση|αντικαθίσταται|τροποποιείται|προστίθεται|προστίθενται|καταργείται|καταργούνται|αντικαθίστανται|διαμορφώνεται")
ART_LIST = re.compile(r"άρθρ(?:ο|ου|α|ων)\s+((?:\d{1,4}[Α-Ωα-ω]?\s*(?:,|και|έως|-)?\s*)+)")
CODE_SINCE = "2025-01-01"     # οι κώδικες της βάσης είναι ενοποιημένοι στις 9/2025· ξεκινάμε νωρίτερα για ασφάλεια

LIST_FIELDS = ("notes", "steps", "limits", "cost")      # λίστες από {t, d, r}
TEXT_FIELDS = ("docs", "win", "mistakes", "after")   # λίστες από κείμενα
REQUIRED = ("id", "group", "title", "short", "lead", "lawyer", "steps", "win", "mistakes", "links", "checked", "refs", "profs")


HYPHEN_Q = re.compile(r"(?<=[A-Za-zΑ-Ωα-ωΆ-Ώά-ώϊΐϋΰ])\?(?=[A-Za-zΑ-Ωα-ωΆ-Ώά-ώϊΐϋΰ])")


def norm(s):
    """Για σύγκριση φράσεων: πεζά, χωρίς τόνους, μόνο γράμματα και ψηφία, ένα κενό ανάμεσα.
    Στα παλιά ΦΕΚ (π.χ. 2004) η παύλα αλλαγής γραμμής έγινε «?» μέσα στη λέξη («εισο?δήματος»): την αφαιρούμε, ώστε η λέξη να ξανακολλήσει."""
    return " " + re.sub(r"[^0-9a-zα-ω]+", " ", fold(HYPHEN_Q.sub("", s))).strip() + " "


def strip_front(t):
    if t.startswith("---"):
        e = t.find("\n---", 3)
        if e > 0:
            return t[e + 4:]
    return t


ANCHOR_WINDOW = 3500


def article_text(corpus, doc, art, anchor=None):
    """Το κείμενο ενός άρθρου από το corpus: κώδικες (code:KPolD) από τα αρχεία τους, ΦΕΚ από το ίδιο το ΦΕΚ. None αν δεν βρεθεί.
    Με `anchor` (ΦΕΚ μόνο): το κομμάτι του κειμένου που ξεκινά από τη φράση-άγκυρα. Χρειάζεται όταν η διάταξη βρίσκεται μέσα σε άρθρο
    που περιέχει εισαγωγικά με δικές του επικεφαλίδες «Άρθρο», οπότε ο αριθμός άρθρου από την επικεφαλίδα του αρχείου δεν είναι αξιόπιστος."""
    if anchor:
        p = os.path.join(corpus, "gr", doc + ".md")
        if not os.path.isfile(p):
            return None
        with open(p, encoding="utf-8") as fh:
            flat = re.sub(r"\s+", " ", fh.read())
        i = flat.find(re.sub(r"\s+", " ", anchor))
        return flat[max(0, i - 300): i + ANCHOR_WINDOW] if i >= 0 else None
    if doc.startswith("code:"):
        code = doc[5:]
        folder = os.path.join(corpus, "codes", code)
        m = re.match(r"^(\d+)", str(art))
        if not m or not os.path.isdir(folder):
            return None
        p = os.path.join(folder, "%s-%04d.md" % (code, int(m.group(1))))
        if not os.path.isfile(p):
            return None
        with open(p, encoding="utf-8") as fh:
            return strip_front(fh.read())
    p = os.path.join(corpus, "gr", doc + ".md")
    if not os.path.isfile(p):
        return None
    with open(p, encoding="utf-8") as fh:
        text = fh.read()
    want = "Άρθρο " + str(art)
    parts = [b for label, b in articles(text) if label == want and len(b.strip()) > 20]
    return "\n".join(parts) if parts else None


def check_ref(corpus, ref):
    """-> (ok, μήνυμα). ok αν το άρθρο βρέθηκε και κάθε φράση must υπάρχει στο κείμενό του. Οι εξωτερικές πηγές (ext) δεν ελέγχονται."""
    if ref.get("ext"):
        return True, ""
    txt = article_text(corpus, ref["doc"], ref.get("art", ""), ref.get("anchor"))
    if txt is None:
        return False, "δεν βρέθηκε το άρθρο %s του %s" % (ref.get("art") or ref.get("anchor"), ref["doc"])
    hay = norm(txt)
    missing = [m for m in ref.get("must", []) if norm(m) not in hay]
    if missing:
        return False, "λείπει από το κείμενο: " + " | ".join(missing)
    return True, ""


def validate(g, ids, prof_keys):
    errs = []
    for k in REQUIRED:
        if k not in g or g[k] in ("", None):
            errs.append("λείπει το πεδίο «%s»" % k)
    for k in LIST_FIELDS:
        for it in g.get(k, []):
            if not it.get("t") or not it.get("d"):
                errs.append("στο «%s» υπάρχει στοιχείο χωρίς t/d" % k)
            for r in it.get("r", []):
                if r not in g.get("refs", {}):
                    errs.append("άγνωστη παραπομπή «%s» στο «%s»" % (r, k))
    for rid, r in g.get("refs", {}).items():
        if r.get("ext"):
            # πηγή εκτός βάσης (π.χ. υπουργική απόφαση, σελίδα φορέα): δεν ελέγχεται αυτόματα, εμφανίζεται ως σύνδεσμος με σήμανση
            if not r.get("label") or not str(r["ext"]).startswith("https://"):
                errs.append("η εξωτερική παραπομπή %s θέλει label και https σύνδεσμο" % rid)
            continue
        for f in ("doc", "label", "must"):
            if f not in r or not r[f]:
                errs.append("η παραπομπή %s δεν έχει «%s»" % (rid, f))
        if not r.get("art") and not r.get("anchor"):
            errs.append("η παραπομπή %s δεν έχει ούτε «art» ούτε «anchor»" % rid)
        for d, why in (r.get("ack") or {}).items():
            if not str(why).strip():
                errs.append("η παραπομπή %s έχει ack για «%s» χωρίς λόγο" % (rid, d))
        if r.get("about") and not (r["about"].get("doc") and r["about"].get("art")):
            errs.append("η παραπομπή %s έχει about χωρίς doc/art" % rid)
    for p in g.get("profs", []):
        if prof_keys and p not in prof_keys:
            errs.append("άγνωστος κλάδος «%s»" % p)
    for s in g.get("see", []):
        if s not in ids:
            errs.append("ο σχετικός οδηγός «%s» δεν υπάρχει" % s)
    for lk in g.get("links", []):
        if not str(lk.get("u", "")).startswith("https://"):
            errs.append("ο σύνδεσμος «%s» δεν είναι https" % lk.get("t"))
    if not g.get("steps"):
        errs.append("δεν έχει βήματα")
    return errs


def build(corpus, gdir, prof_keys=None, catalog=None, log=print):
    groups, guides, problems = [], [], []
    for path in sorted(glob.glob(os.path.join(gdir, "*.json"))):
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        groups.extend(data.get("groups", []))
        for g in data.get("guides", []):
            g["file"] = os.path.basename(path)
            guides.append(g)
    ids = {g.get("id") for g in guides}
    if len(ids) != len(guides):
        problems.append("υπάρχουν οδηγοί με το ίδιο id")
    gids = {x["id"] for x in groups}
    out = []
    for g in guides:
        for e in validate(g, ids, prof_keys):
            problems.append("%s: %s" % (g.get("id"), e))
        if g.get("group") not in gids:
            problems.append("%s: άγνωστη ομάδα «%s»" % (g.get("id"), g.get("group")))
        bad = []
        for rid, ref in g.get("refs", {}).items():
            ok, why = check_ref(corpus, ref)
            ref["ok"] = ok
            if not ok:
                bad.append(rid)
                log("  ΠΡΟΣΟΧΗ %s %s (%s): %s" % (g["id"], rid, ref.get("label"), why))
        g["bad"] = bad
        out.append(g)
    if catalog:
        specs, refinfo = gst.collect_specs(corpus, out, catalog)
        found = gst.scan(corpus, catalog, specs)
        for g in out:
            g["stale"] = []
            for rid, ref in g.get("refs", {}).items():
                if ref.get("ext"):
                    ref["stale"] = []
                    continue
                st = gst.stale_for(refinfo[(g["id"], rid)], found, ref.get("ack"))
                ref["stale"] = st
                if st:
                    g["stale"].append(rid)
                    log("  ΠΑΛΙΟ ΚΕΙΜΕΝΟ %s %s (%s): %s" % (g["id"], rid, ref.get("label"),
                        "; ".join("%s ν.%s %s" % (x["fek"], x["no"], x["art"]) for x in st)))
    for i, g in enumerate(out):
        pub = {k: v for k, v in g.items() if k not in ("file",)}
        pub["refs"] = {rid: dict({k: v for k, v in r.items() if k not in ("must", "ack", "about", "anchor")}, art=r.get("art", ""))
                       for rid, r in g.get("refs", {}).items()}
        out[i] = pub
    by_doc = {}
    for g in out:
        for r in g["refs"].values():
            if not r.get("doc"):
                continue
            by_doc.setdefault(r["doc"], [])
            if g["id"] not in by_doc[r["doc"]]:
                by_doc[r["doc"]].append(g["id"])
    return {"v": 1, "groups": groups, "guides": out, "byDoc": by_doc}, problems


def main():
    corpus, gdir, v3 = sys.argv[1], sys.argv[2], sys.argv[3]
    man_path = os.path.join(v3, "manifest-3.json")
    man = {}
    if os.path.isfile(man_path):
        with open(man_path, encoding="utf-8") as fh:
            man = json.load(fh)
    prof_keys = set(man.get("profs", {}).keys()) if isinstance(man.get("profs"), dict) else None
    cat_path = os.path.join(v3, "catalog-3.json")
    catalog = None
    if os.path.isfile(cat_path):
        with open(cat_path, encoding="utf-8") as fh:
            catalog = json.load(fh)
    res, problems = build(corpus, gdir, prof_keys, catalog)
    nstale = sum(len(g.get("stale", [])) for g in res["guides"])
    nbad = sum(len(g["bad"]) for g in res["guides"])
    nref = sum(len(g["refs"]) for g in res["guides"])
    for p in problems:
        print("ΣΦΑΛΜΑ οδηγών:", p)
    path = os.path.join(v3, "odigoi-1.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(res, fh, ensure_ascii=False, separators=(",", ":"))
    if man:
        man["guides"] = ["v3/odigoi-1.json", os.path.getsize(path)]
        with open(man_path, "w", encoding="utf-8") as fh:
            json.dump(man, fh, ensure_ascii=False, indent=1)
    print("guides: %d οδηγοί, %d παραπομπές, %d με φράση που λείπει, %d με νεότερη τροποποίηση, %d σφάλματα δομής (%d KB)"
          % (len(res["guides"]), nref, nbad, nstale, len(problems), os.path.getsize(path) // 1024))
    if "--strict" in sys.argv and (nbad or nstale or problems):
        sys.exit(1)


if __name__ == "__main__":
    main()
