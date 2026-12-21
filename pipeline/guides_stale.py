"""Έλεγχος «παλιού κειμένου» για τους οδηγούς διαδικασιών.

Οι κώδικες της βάσης είναι ενοποιημένα κείμενα μιας ημερομηνίας (π.χ. ΚΠολΔ = 9/2025) και τα ΦΕΚ είναι «όπως δημοσιεύθηκαν».
Ένας οδηγός που στηρίζεται σε τέτοιο άρθρο μπορεί να γράφει προθεσμίες που έχουν αλλάξει. Εδώ ψάχνουμε, σε όλους τους νεότερους νόμους
του corpus, άρθρα που τροποποιούν το συγκεκριμένο άρθρο (π.χ. «Στο άρθρο 215 του Κώδικα Πολιτικής Δικονομίας … αντικαθίσταται»).

Είναι ευρετικός έλεγχος ασφαλείας (δεν αντικαθιστά τον νομικό έλεγχο): αν δεν βρει τροποποίηση δεν σημαίνει ότι δεν υπάρχει,
αν βρει κάτι που δεν αφορά το περιεχόμενο του οδηγού, ο συντάκτης το δηλώνει με `ack` και λόγο.

Χρήση από το guides.py:  specs = collect_specs(corpus, guides, catalog);  found = scan(corpus, catalog, specs);  stale_for(ref, found)
"""
import datetime
import os
import re

CODE_NAMES = {
    "KPolD": r"Κώδικα\s+Πολιτικής\s+Δικονομίας|Κ\.\s?Πολ\.\s?Δ\.?|ΚΠολΔ",
    "AK": r"Αστικού\s+Κώδικα|Αστικό\s+Κώδικα",
    "KPoinD": r"Κώδικα\s+Ποινικής\s+Δικονομίας|Κ\.\s?Ποιν\.\s?Δ\.?|ΚΠοινΔ",
    "PK": r"Ποινικού\s+Κώδικα|Ποινικό\s+Κώδικα",
    "KD": r"Κώδικα\s+Δικηγόρων|4194\s*/\s*2013",
}
LATIN = str.maketrans("ABEZHIKMNOPTYX", "ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ")
NUMTOK = r"\d{1,4}[Α-ΩA-Z]?(?![\d/Α-Ωα-ωA-Za-z])"
SEP = r"\s*(?:,|και|έως|-|–)\s*"
LIST_RE = re.compile(r"άρθρ(?:ο|ου|α|ων)\s+(" + NUMTOK + r"(?:" + SEP + NUMTOK + r")*)")
VERBS = re.compile(r"Τροποποίηση|Αντικατάσταση|Προσθήκη|Κατάργηση|αντικαθίσταται|τροποποιείται|προστίθεται|προστίθενται|"
                   r"καταργείται|καταργούνται|αντικαθίστανται|διαμορφώνεται|διαγράφεται|διαγράφονται")
QUOTE_RE = re.compile(r"«[^»]*»")
HEAD_RE = re.compile(r"(?:Τροποποίηση|Αντικατάσταση|Προσθήκη|Κατάργηση|Συμπλήρωση)\s+"
                     r"(?:(?:[^.«»]|(?<=παρ)\.|(?<=περ)\.|(?<=εδ)\.){0,60}?\s)?" + LIST_RE.pattern)
LAW_TYPES = ("N", "PD", "PNP")
MARGIN_DAYS = 400          # ο κώδικας μπορεί να μην περιέχει νόμους που δημοσιεύθηκαν έως ~13 μήνες πριν τη βάση (αναβαλλόμενη ισχύς)
# Τα «ενοποιημένα» κείμενα των κωδίκων της βάσης ΔΕΝ περιέχουν πάντα όλες τις τροποποιήσεις: π.χ. ο ΚΠΔ έχει ακόμη παράβολο 250 € για την προσφυγή του
# άρθρου 52, ενώ ο ν. 5090/2024 (Φεβ. 2024) το έκανε 350 €. Γι' αυτό για κάθε κώδικα ψάχνουμε τροποποιήσεις από ΜΙΑ σταθερή, παλιά ημερομηνία
# (ισχύς του κώδικα ή 1/1/2019) και όχι μόνο από την ημερομηνία του στιγμιοτύπου. Κάθε τροποποίηση που βρεθεί πρέπει είτε να διαβαστεί (ref στον νεότερο
# νόμο, με `about`) είτε να δηλωθεί με `ack` και λόγο.
CODE_BASE = {
    "KPolD": "2019-01-01",
    "AK": "2019-01-01",
    "KD": "2019-01-01",
    "KPoinD": "2019-06-12",     # ν. 4620/2019
    "PK": "2019-06-06",         # ν. 4619/2019
}


def canon(a):
    return str(a).strip().upper().translate(LATIN).replace(" ", "")


def parse_list(chunk):
    """«237 και 238» -> {237, 238}· «207 έως 210» -> {207..210}."""
    toks = re.findall(NUMTOK + r"|έως|-|–", chunk)
    out, prev, rng = set(), None, False
    for t in toks:
        if t in ("έως", "-", "–"):
            rng = prev is not None
            continue
        c = canon(t)
        out.add(c)
        if rng and prev is not None and prev.isdigit() and c.isdigit() and 0 < int(c) - int(prev) <= 200:
            out.update(str(i) for i in range(int(prev), int(c) + 1))
        rng, prev = False, c
    return out


def minus_days(date, n):
    d = datetime.date.fromisoformat(date) - datetime.timedelta(days=n)
    return d.isoformat()


def code_snapshot(corpus, code, art):
    """Η ημερομηνία του ενοποιημένου κειμένου (front matter last_updated) ή None."""
    m = re.match(r"^(\d+)", str(art))
    if not m:
        return None
    p = os.path.join(corpus, "codes", code, "%s-%04d.md" % (code, int(m.group(1))))
    try:
        with open(p, encoding="utf-8") as fh:
            head = fh.read(900)
    except OSError:
        return None
    mm = re.search(r'last_updated:\s*"(\d{4}-\d{2}-\d{2})"', head) or re.search(r'publication_date:\s*"(\d{4}-\d{2}-\d{2})"', head)
    return mm.group(1) if mm else None


def name_regex(doc, row, extra=None):
    """Πώς αναφέρεται ο νόμος/κώδικας στους τροποποιητικούς νόμους."""
    parts = list(extra or [])
    if doc.startswith("code:"):
        parts.append(CODE_NAMES.get(doc[5:], re.escape(doc[5:])))
    elif row:
        no, year = row[2], row[3][:4]
        parts.append(r"(?<![\d])%s\s*/\s*%s" % (re.escape(str(no)), year))
        mt = re.match(r"^Κύρωση\s+(Κώδικα\s+[^,;]+?)(?:\s+και\s+|\s*$)", row[5] or "")
        if mt:
            parts.append(r"\s+".join(re.escape(w) for w in mt.group(1).split()))
    return "|".join("(?:%s)" % p for p in parts) if parts else None


def covered_date(corpus, ref, row_by_id):
    """Έως ποια ημερομηνία το κείμενο που διαβάζουμε στηρίζεται σε γνωστές τροποποιήσεις."""
    d = ref["doc"]
    about = ref.get("about")
    if about and about["doc"] != d:                 # το ref διαβάζει νεότερο νόμο που τυπώνει ολόκληρο το νέο άρθρο
        row = row_by_id.get(d)
        return row[3] if row else "9999-12-31"
    if d.startswith("code:"):
        snap = code_snapshot(corpus, d[5:], ref["art"])
        cov = minus_days(snap, MARGIN_DAYS) if snap else "0000-00-00"
        base = CODE_BASE.get(d[5:])
        return min(cov, base) if base else cov
    row = row_by_id.get(d)
    return row[3] if row else "9999-12-31"


def collect_specs(corpus, guides, catalog):
    """-> (specs, refinfo). specs[key] = {name, since, arts}· refinfo[(guide_id, ref_id)] = (key, art, covered)."""
    row_by_id = {r[0]: r for r in catalog}
    specs, refinfo = {}, {}
    for g in guides:
        for rid, ref in g.get("refs", {}).items():
            if ref.get("ext"):
                continue
            about = ref.get("about") or {"doc": ref["doc"], "art": ref.get("art", "")}
            key = about["doc"]
            cov = covered_date(corpus, ref, row_by_id)
            sp = specs.setdefault(key, {"name": None, "since": "9999-12-31", "arts": set(), "extra": []})
            sp["arts"].add(canon(about["art"]))
            sp["since"] = min(sp["since"], cov)
            sp["extra"] += about.get("names", [])
            refinfo[(g["id"], rid)] = (key, canon(about["art"]), cov)
    for key, sp in specs.items():
        sp["name"] = name_regex(key, row_by_id.get(key), sp["extra"])
        sp["re"] = re.compile(sp["name"]) if sp["name"] else None
    return specs, refinfo


def blocks(text):
    """Κάθε άρθρο ενός ΦΕΚ. Ο τίτλος μπορεί να είναι στην ίδια γραμμή με τον αριθμό («##### Άρθρο 82 Διόρθωση …») ή στην επόμενη."""
    for p in re.split(r"\n(?=##### Άρθρο[ \xa0])", text):
        m = re.match(r"##### (Άρθρο[ \xa0]+\S+)", p)
        if m:
            yield re.sub(r"\s+", " ", m.group(1)), p


def scan(corpus, catalog, specs, log=print):
    """-> found[key][art] = [(date, doc_id, article_label, fek_label, no)] για τροποποιητικούς νόμους μετά το `since`."""
    found = {k: {} for k in specs}
    live = {k: s for k, s in specs.items() if s["re"]}
    if not live:
        return found
    first = min(s["since"] for s in live.values())
    rows = [r for r in catalog if r[1] in LAW_TYPES and r[3] > first]
    for r in rows:
        p = os.path.join(corpus, "gr", r[0] + ".md")
        try:
            with open(p, encoding="utf-8") as fh:
                text = fh.read()
        except OSError:
            continue
        active = [(k, s) for k, s in live.items() if r[3] > s["since"] and r[0] != k and s["re"].search(text)]
        if not active:
            continue
        for label, blk in blocks(text):
            flat = re.sub(r"\s+", " ", blk)
            if not VERBS.search(flat):
                continue
            instr = QUOTE_RE.sub(" ", flat)       # τα εισαγωγικά « » περιέχουν το νέο κείμενο· εκεί οι αναφορές σε άρθρα δεν είναι στόχοι
            for k, s in active:
                nums = set()
                for m in LIST_RE.finditer(instr):
                    tail = instr[m.end(): m.end() + 130]      # «του Κώδικα Εναλλακτικής Επίλυσης Διαφορών (ν. 5344/2026»: ~55 χαρ.
                    if re.match(r"(?:(?!άρθρ).){0,85}?(?:%s)" % s["name"], tail):
                        nums |= parse_list(m.group(1))
                head = instr[:450]
                if s["re"].search(head):
                    for m in HEAD_RE.finditer(head):
                        nums |= parse_list(m.group(1))
                for a in nums & s["arts"]:
                    found[k].setdefault(a, [])
                    item = (r[3], r[0], label, r[4], r[2])
                    if item not in found[k][a]:
                        found[k][a].append(item)
    for k in found:
        for a in found[k]:
            found[k][a].sort()
    return found


def stale_for(info, found, ack=None):
    """-> λίστα τροποποιήσεων μετά την κάλυψη που δεν έχουν δηλωθεί (ack)."""
    key, art, cov = info
    ack = ack or {}
    out = []
    for date, doc, label, fek, no in found.get(key, {}).get(art, []):
        if date > cov and doc not in ack:
            out.append({"doc": doc, "date": date, "art": label, "fek": fek, "no": no})
    return out
