"""«Μισθωτήρια»: έλεγχος των προτύπων (rules/misthotiria.json) απέναντι στα κείμενα των νόμων αυτού του build.

Τα πρότυπα είναι γραμμένα με βάση το κείμενο του νόμου και ελεγμένα από άνθρωπο. Εδώ ΔΕΝ γράφεται τίποτα νέο. Κάθε σημείωση των προτύπων
που στηρίζεται σε άρθρο έχει παραπομπή (refs) με τις φράσεις (must) που πρέπει να υπάρχουν στο κείμενο του άρθρου. Ο έλεγχος κάνει δύο πράγματα,
με τα ίδια εργαλεία που ελέγχουν τους «Οδηγούς διαδικασιών» (guides.py, guides_stale.py):
  1. βρίσκει το άρθρο στη βάση και ελέγχει ότι οι φράσεις υπάρχουν ακόμη·
  2. ψάχνει νεότερους νόμους που τροποποιούν το ίδιο άρθρο. Όποια τροποποίηση έχει ήδη ληφθεί υπόψη δηλώνεται στο ref με
     `ack` {ΦΕΚ-id: γιατί δεν αλλάζει όσα λέει το πρότυπο}.
Ό,τι δεν επαληθεύεται γράφεται στο αρχείο κατάστασης· η σελίδα το δείχνει στον χρήστη πάνω στη σημείωση («χρειάζεται επανέλεγχο»).
Τίποτα εδώ δεν σταματά το build.

Χρήση: python3 -I leases_check.py <corpus_dir> [<site_v3_dir>] [<status.json>] [--strict]
   <site_v3_dir>: για τον κατάλογο των ΦΕΚ (catalog-3.json)· χωρίς αυτόν δεν γίνεται ο έλεγχος 2
   --strict: τερματίζει με σφάλμα (1) αν κάτι δεν επαληθεύεται (για τα τεστ)
"""
import datetime
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guides  # noqa: E402
import guides_stale as gst  # noqa: E402

RULES = os.path.join(HERE, "rules", "misthotiria.json")
VAR = re.compile(r"\{\{([A-Za-z0-9_]+)(?:\|[^|{}]*\|[^|{}]*)?\}\}|\[\[([A-Za-z0-9_]+)\|")


def structure(data):
    """Λάθη δομής του αρχείου των προτύπων (ανεξάρτητα από τους νόμους)."""
    out = []
    refs, lib = data.get("refs", {}), data.get("lib", {})
    for rid, r in refs.items():
        if not r.get("label"):
            out.append("παραπομπή %s χωρίς label" % rid)
        if r.get("ext"):
            if not str(r["ext"]).startswith("https://"):
                out.append("παραπομπή %s: η εξωτερική πηγή δεν είναι https" % rid)
        elif not (r.get("doc") and r.get("art") and r.get("must")):
            out.append("παραπομπή %s: θέλει doc, art και must" % rid)
    used = set()
    for t in data.get("templates", []):
        tid = t.get("id", "?")
        fields = set()
        for g in t.get("groups", []):
            G = lib.get("groups", {}).get(g) if isinstance(g, str) else g
            if not G:
                out.append("%s: άγνωστη ομάδα πεδίων %r" % (tid, g))
                continue
            for f in G.get("fields", []):
                F = lib.get("fields", {}).get(f) if isinstance(f, str) else f
                if not F:
                    out.append("%s: άγνωστο πεδίο %r" % (tid, f))
                else:
                    fields.add(F["id"])
        texts = []
        for o in t.get("options", []):
            O = lib.get("options", {}).get(o) if isinstance(o, str) else o
            if not O:
                out.append("%s: άγνωστος προαιρετικός όρος %r" % (tid, o))
                continue
            for f in O.get("fields", []):
                F = lib.get("fields", {}).get(f) if isinstance(f, str) else f
                if F:
                    fields.add(F["id"])
            texts.append(("προαιρετικός όρος " + O.get("id", "?"), O.get("x", "")))
        for c in list(t.get("clauses", [])) + list(t.get("end", [])):
            C = lib.get("clauses", {}).get(c) if isinstance(c, str) else c
            if not C:
                out.append("%s: άγνωστος όρος %r" % (tid, c))
            else:
                texts.append(("όρος " + C.get("id", "?"), C.get("x", "")))
        for s in t.get("intro", []):
            texts.append(("εισαγωγή", lib.get("text", {}).get(s[1:], "") if s.startswith("@") else s))
        for where, x in texts:
            for m in VAR.finditer(x):
                name = m.group(1) or m.group(2)
                if name not in fields:
                    out.append("%s, %s: το κείμενο ζητά το πεδίο «%s» που δεν υπάρχει στη φόρμα" % (tid, where, name))
        for n in t.get("notes", []):
            N = lib.get("notes", {}).get(n) if isinstance(n, str) else n
            if not N:
                out.append("%s: άγνωστη σημείωση %r" % (tid, n))
                continue
            for rid in N.get("r", []):
                used.add(rid)
                if rid not in refs:
                    out.append("%s: η σημείωση «%s» παραπέμπει στο άγνωστο %s" % (tid, N.get("t"), rid))
    for rid in refs:
        if rid not in used:
            out.append("η παραπομπή %s δεν χρησιμοποιείται σε καμία σημείωση" % rid)
    return out


def check(corpus, data, catalog=None, log=print):
    """-> {checked, refs, bad: {rid: γιατί}, stale: {rid: [{doc, date, art, fek, no}]}}"""
    refs = data.get("refs", {})
    bad, stale = {}, {}
    for rid, ref in refs.items():
        ok, why = guides.check_ref(corpus, ref)
        if not ok:
            bad[rid] = why
            log("  ΠΡΟΣΟΧΗ misthotiria %s (%s): %s" % (rid, ref.get("label"), why))
    if catalog:
        g = [{"id": "misthotiria", "refs": refs}]
        specs, refinfo = gst.collect_specs(corpus, g, catalog)
        found = gst.scan(corpus, catalog, specs)
        for rid, ref in refs.items():
            if ref.get("ext"):
                continue
            st = gst.stale_for(refinfo[("misthotiria", rid)], found, ref.get("ack"))
            if st:
                stale[rid] = st
                log("  ΠΑΛΙΟ ΚΕΙΜΕΝΟ misthotiria %s (%s): %s" % (rid, ref.get("label"),
                    "; ".join("%s ν.%s %s" % (x["fek"], x["no"], x["art"]) for x in st)))
    return {"checked": datetime.date.today().isoformat(), "refs": sum(1 for r in refs.values() if not r.get("ext")),
            "stale_checked": bool(catalog), "bad": bad, "stale": stale}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    corpus = args[0]
    v3 = args[1] if len(args) > 1 else ""
    status_path = args[2] if len(args) > 2 else ""
    with open(RULES, encoding="utf-8") as fh:
        data = json.load(fh)
    problems = structure(data)
    for p in problems:
        print("ΣΦΑΛΜΑ μισθωτηρίων:", p)
    catalog = None
    cat_path = os.path.join(v3, "catalog-3.json") if v3 else ""
    if cat_path and os.path.isfile(cat_path):
        with open(cat_path, encoding="utf-8") as fh:
            catalog = json.load(fh)
    res = check(corpus, data, catalog)
    res["problems"] = problems
    if status_path:
        with open(status_path, "w", encoding="utf-8") as fh:
            json.dump(res, fh, ensure_ascii=False, indent=1)
    print("leases: %d πρότυπα, %d παραπομπές σε άρθρα, %d με φράση που λείπει, %d με νεότερη τροποποίηση%s, %d σφάλματα δομής"
          % (len(data.get("templates", [])), res["refs"], len(res["bad"]), len(res["stale"]),
             "" if catalog else " (ο έλεγχος δεν έγινε: λείπει ο κατάλογος)", len(problems)))
    if "--strict" in sys.argv and (res["bad"] or res["stale"] or problems):
        sys.exit(1)


if __name__ == "__main__":
    main()
