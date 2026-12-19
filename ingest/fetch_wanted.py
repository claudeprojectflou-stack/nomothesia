#!/usr/bin/env python3
"""Φέρνει τους παλιούς νόμους που ζητά το ingest/wanted.json και λείπουν από τη βάση legalize-gr
(η βάση αρχίζει στις 19.1.2000, ενώ π.χ. ο Στρατιωτικός Ποινικός Κώδικας είναι του 1995).

Για κάθε νόμο της λίστας που δεν υπάρχει ήδη στο corpus ή στο corpus-extra:
  1. κατεβάζει το PDF του ΦΕΚ από το Εθνικό Τυπογραφείο (το λινκ είναι στο pipeline/sources.json),
  2. αν το PDF έχει αξιόπιστο ψηφιακό κείμενο, το μετατρέπει όπως τα νέα ΦΕΚ (fetch_fek.convert),
  3. αλλιώς (σαρωμένο ΦΕΚ ή κείμενο με λάθη αναγνώρισης χαρακτήρων) γράφει κάρτα αναφοράς: τίτλος, ΦΕΚ,
     ημερομηνία και σύνδεσμος στο PDF. Η σελίδα τη δείχνει με την ένδειξη «Ελλιπές κείμενο: δες το PDF».
     Κείμενο νόμου από κακή αναγνώριση χαρακτήρων δεν μπαίνει ποτέ ως νόμος.
Αν το PDF δεν κατέβει, δεν γράφεται τίποτα και η επόμενη εβδομάδα το ξαναδοκιμάζει.

Usage: python3 -I ingest/fetch_wanted.py <corpus_dir> <extra_dir> [--wanted FILE]
Writes each new file to <extra_dir>/gr/ and <corpus_dir>/gr/; reports 'changed' and 'count' to $GITHUB_OUTPUT and
the written paths to $NEW_LIST (for ingest/gh_commit.py --list), the same way fetch_fek.py does.
It never fails the run: a problem is printed as a ::warning and the law is tried again next time.
"""
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)            # python3 -I drops the script's own folder from the path
import fetch_fek as FF              # download, text extraction, conversion and the address of the printing office

ID_RE = re.compile(r"^FEK-A-(\d{1,4})-(\d{4})$")
DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
RANKS = ("nomos", "proedriko_diatagma", "pnp")
STUB_MARK = "κάρτα αναφοράς"           # in converted_by: tells a reference card from a converted law
MIN_CHARS_PER_PAGE = 1500               # a born-digital ΦΕΚ page has several thousand characters
MIN_GREEK = 0.9                         # share of Greek letters among the letters of the text
MIN_GREEK_WORDS = 0.9                   # share of words made only of Greek letters (OCR noise breaks this)
MIN_ARTICLES = 3
BIG_IMAGE = 600_000                     # pixels: a scanned page is one image of about this size or more
UA_NOTE = "nomothesia/ingest-wanted"


def warn(msg):
    print("::warning title=Παλιοί νόμοι::%s" % msg, flush=True)


# ---------------------------------------------------------------- the list
def problems(item):
    """What is wrong with one entry of wanted.json (an empty list when it is fine)."""
    p = []
    m = ID_RE.match(str(item.get("id", "")))
    if not m:
        p.append("id: μορφή FEK-A-<αριθμός>-<έτος>")
    d = DATE_RE.match(str(item.get("date", "")))
    if not d:
        p.append("date: μορφή ΕΕΕΕ-ΜΜ-ΗΗ")
    else:
        try:
            datetime.date(int(d.group(1)), int(d.group(2)), int(d.group(3)))
        except ValueError:
            p.append("date: δεν υπάρχει αυτή η ημερομηνία")
        if m and d.group(1) != m.group(2):
            p.append("date: το έτος δεν ταιριάζει με το id")
    if not re.match(r"^\d{1,5}$", str(item.get("law", ""))):
        p.append("law: ο αριθμός του νόμου")
    if item.get("rank") not in RANKS:
        p.append("rank: ένα από " + ", ".join(RANKS))
    t = item.get("title")
    if not isinstance(t, str) or not (5 <= len(t.strip()) <= 300) or re.search(r"[\x00-\x1f\"]", t):
        p.append("title: κείμενο 5–300 χαρακτήρων χωρίς εισαγωγικά")
    return p


def load_list(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        laws = data["laws"]
        if not isinstance(laws, list):
            raise ValueError("laws")
    except (OSError, ValueError, KeyError, TypeError) as e:
        warn("δεν διαβάστηκε το %s (%s)" % (path, e))
        return []
    out, seen = [], set()
    for it in laws:
        if not isinstance(it, dict):
            warn("γραμμή που δεν είναι νόμος στο wanted.json")
            continue
        bad = problems(it)
        if bad:
            warn("%s: %s" % (it.get("id", "?"), "; ".join(bad)))
        elif it["id"] in seen:
            warn("%s: υπάρχει δύο φορές στη λίστα" % it["id"])
        else:
            seen.add(it["id"])
            out.append(it)
    return out


# ---------------------------------------------------------------- is the text layer of the PDF usable?
def scanned(pdf_path, pages):
    """True when most pages are one big picture (a scan, with or without a hidden OCR layer)."""
    try:
        out = subprocess.run(["pdfimages", "-list", pdf_path], capture_output=True, timeout=120).stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        return False                      # cannot tell: the text checks decide
    big = set()
    for line in out.splitlines()[2:]:
        c = line.split()
        if len(c) > 4 and c[0].isdigit() and c[2] == "image" and c[3].isdigit() and c[4].isdigit() and int(c[3]) * int(c[4]) >= BIG_IMAGE:
            big.add(int(c[0]))
    return len(big) * 2 >= max(1, pages)


def greek_stats(text):
    t = FF.norm(text)
    letters = [c for c in t if c.isalpha()]
    greek = sum(1 for c in letters if "\u0370" <= c <= "\u03ff" or "\u1f00" <= c <= "\u1fff")
    words = re.findall(r"[^\W\d_]{3,}", t)
    pure = sum(1 for w in words if all("\u0370" <= c <= "\u03ff" or "\u1f00" <= c <= "\u1fff" for c in w))
    return (greek / len(letters) if letters else 0.0), (pure / len(words) if words else 0.0)


def header_ok(text, item):
    """The first lines carry «ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. <number>» of the wanted law (the same rule fetch_fek uses to find the type)."""
    for rx, rk in FF.HEAD_RES:
        if rk != item["rank"]:
            continue
        for line in text[:6000].splitlines():
            m = rx.match(line.strip().translate(FF.LAT_UP))
            if m and m.lastindex and m.group(1) == str(int(item["law"])):
                return True
    return False


def usable_text(pdf_path, pages, item):
    """Returns (text, why_not): the text of the PDF when it can be trusted as the law, else None and the reason."""
    if scanned(pdf_path, pages):
        return None, "σαρωμένο ΦΕΚ (εικόνες σελίδων)"
    text = FF.pdf_text(pdf_path)
    if len(text.strip()) < max(FF.MIN_CHARS, MIN_CHARS_PER_PAGE * pages):
        return None, "ελάχιστο ή καθόλου κείμενο (%d χαρακτήρες σε %d σελίδες)" % (len(text.strip()), pages)
    g, w = greek_stats(text)
    if g < MIN_GREEK or w < MIN_GREEK_WORDS:
        return None, "κείμενο με λάθη αναγνώρισης (ελληνικά γράμματα %.0f%%, λέξεις %.0f%%)" % (100 * g, 100 * w)
    if not header_ok(text, item):
        return None, "δεν βρέθηκε η επικεφαλίδα «ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. %s»" % item["law"]
    return text, ""


# ---------------------------------------------------------------- the files
def q(v):
    return str(v).replace("\\", "\\\\").replace('"', '\\"')


def front_matter(fm):
    return "---\n" + "\n".join('%s: "%s"' % (k, q(v)) for k, v in fm.items()) + "\n---\n"


def reference_card(item, pages, url):
    """A ΦΕΚ with no usable text: title, ΦΕΚ, date and the PDF, and nothing that could be taken for the law's text."""
    m = ID_RE.match(item["id"])
    n, y = int(m.group(1)), int(m.group(2))
    prefix = FF.RANK_TITLE.get(item["rank"], "")
    title = (prefix + " — " if prefix else "") + "ΦΕΚ A' %d/%d" % (n, y)
    head = {"nomos": "ΝΟΜΟΣ", "proedriko_diatagma": "ΠΡΟΕΔΡΙΚΟ ΔΙΑΤΑΓΜΑ", "pnp": "ΠΡΑΞΗ ΝΟΜΟΘΕΤΙΚΟΥ ΠΕΡΙΕΧΟΜΕΝΟΥ"}[item["rank"]]
    fm = {
        "title": title, "identifier": item["id"], "country": "gr", "rank": item["rank"],
        "publication_date": item["date"], "last_updated": datetime.date.today().isoformat(), "status": "in_force",
        "source": url, "fek_number": str(n), "fek_issue_group": "1", "pages": str(pages),
        "fek_label": "Α %d/%d" % (n, y), "amends_count": "0", "amends": "",
        "converted_by": "%s (%s)" % (UA_NOTE, STUB_MARK),
    }
    body = "# %s\n\n%s ΥΠ' ΑΡΙΘ. %s\n\n%s\n\nΟ ΠΡΟΕΔΡΟΣ ΤΗΣ ΕΛΛΗΝΙΚΗΣ ΔΗΜΟΚΡΑΤΙΑΣ\n\n" % (title, head, int(item["law"]), item["title"].strip())
    body += ("Το ΦΕΚ αυτό (%d σελίδες) είναι σαρωμένο έγγραφο και δεν έχει αξιόπιστο ψηφιακό κείμενο, γι' αυτό η εφαρμογή δεν "
             "αναπαράγει το κείμενο του νόμου. Διάβασέ το από το PDF του Εθνικού Τυπογραφείου.\n" % pages)
    return front_matter(fm) + body


def converted(md, item):
    """The converted text with the facts we know: the date of the ΦΕΚ comes from the list, not from a guess."""
    return re.sub(r'^publication_date: ".*"$', 'publication_date: "%s"' % item["date"], md, count=1, flags=re.M)


def have(item, *dirs):
    return any(os.path.exists(os.path.join(d, "gr", item["id"] + ".md")) for d in dirs)


def fetch_one(item, corpus, extra):
    """Returns 'text', 'card', 'miss' (not downloadable) or 'skip' (already there)."""
    if have(item, corpus, extra):
        return "skip"
    m = ID_RE.match(item["id"])
    n, y = int(m.group(1)), int(m.group(2))
    url = FF.BASE.format(y=y, n=n)
    try:
        data = FF.get(url)
    except RuntimeError as e:
        warn("%s: %s" % (item["id"], e))
        return "miss"
    finally:
        time.sleep(0.3)
    if data is None or not data.startswith(b"%PDF"):
        warn("%s: το PDF δεν βρέθηκε στο %s" % (item["id"], url))
        return "miss"
    with tempfile.TemporaryDirectory() as td:
        pdf = os.path.join(td, "fek.pdf")
        with open(pdf, "wb") as f:
            f.write(data)
        try:
            pages = int(FF.pdf_pages(pdf) or 0)
        except ValueError:
            pages = 0
        if pages < 1:
            warn("%s: το PDF δεν διαβάζεται" % item["id"])
            return "miss"
        text, why = usable_text(pdf, pages, item)
        md = None
        if text:
            md = FF.convert(pdf, item["id"], url)
            if md:
                md = converted(md, item)
                if md.count("\n##### ") < MIN_ARTICLES:
                    md, why = None, "δεν βρέθηκαν άρθρα στο κείμενο"
            else:
                why = "το κείμενο δεν μετατράπηκε"
        kind = "text"
        if not md:
            if pages < 3:
                warn("%s: %s και είναι πολύ μικρό για κάρτα αναφοράς: βάλ' το χειροκίνητα" % (item["id"], why))
                return "miss"
            md, kind = reference_card(item, pages, url), "card"
            print("%s: κάρτα αναφοράς (%s)" % (item["id"], why), flush=True)
    for d in (extra, corpus):
        os.makedirs(os.path.join(d, "gr"), exist_ok=True)
        with open(os.path.join(d, "gr", item["id"] + ".md"), "w", encoding="utf-8") as f:
            f.write(md)
    print("new %s [%s] %s" % (item["id"], kind, item["title"][:70]), flush=True)
    return kind


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    corpus, extra = argv[1], argv[2]
    path = argv[argv.index("--wanted") + 1] if "--wanted" in argv else os.path.join(HERE, "wanted.json")
    new = []
    for item in load_list(path):
        try:
            if fetch_one(item, corpus, extra) in ("text", "card"):
                new.append("%s/gr/%s.md" % (extra, item["id"]))
        except Exception as e:  # noqa: BLE001  (ένας νόμος που χάλασε δεν σταματά τους άλλους ούτε την ενημέρωση)
            warn("%s: %s: %s" % (item.get("id", "?"), type(e).__name__, e))
    print("%d παλιοί νόμοι προστέθηκαν" % len(new))
    if os.environ.get("NEW_LIST"):
        with open(os.environ["NEW_LIST"], "w", encoding="utf-8") as f:
            f.write("\n".join(new) + ("\n" if new else ""))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write("changed=%s\ncount=%d\n" % ("true" if new else "false", len(new)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
