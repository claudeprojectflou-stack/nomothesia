"""Weekly check of new legislation against the rules of the «Δικαιώματα εργαζομένου» calculator.

The calculator (pipeline/rights.js) takes its numbers and articles from pipeline/rules/ergasia.json. The law texts of the
database are "as published", so a later ΦΕΚ that changes the Labour Code (π.δ. 62/2025, Α΄ 121) does not edit the Code's
article in the database: it is a new ΦΕΚ that has to be noticed. This script reads every ΦΕΚ Α΄ published after the last
review (watch.reviewedThrough) and sorts the ones that touch the Code:

  high    amends (title «Τροποποίηση άρθρου N Κώδικα Εργατικού Δικαίου», or «Το άρθρο N του Κώδικα … αντικαθίσταται») one
          of the articles the calculator uses (watch.articles, watch.laws), or amends the Code through a list of changes
          without naming the articles;
  medium  only cites the Code (a reference, or other articles): written to the log, not shown to the users;
  low     only uses the vocabulary of the calculator (≥3 different terms of watch.weak): written to the log.

It also fingerprints the text of every article the calculator cites (refs) and reports the ones whose text is not the same
as when the rules were last reviewed (--stamp records the fingerprints after a review).

Nothing is changed in the rules automatically: a «high» flag means that a person (or Claude, when asked) has to read the
new law and update ergasia.json and rights.js, then move watch.reviewedThrough forward. The result goes to <out_status.json>,
which make_page.py embeds in the page: the calculator shows the «high» flags to the users until then.

Usage: python3 -I rules_watch.py <corpus_dir> <rules.json> <out_status.json> [--since YYYY-MM-DD] [--tests 0|1] [--stamp]
  --since  scan from this date instead of watch.reviewedThrough (to try the check on older laws)
  --tests  result of the calculator's own tests (1 = passed); the page warns when they failed
  --stamp  write the fingerprints of the cited articles into <rules.json> (do this after reviewing the new laws)
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys

FRONT_KEYS = ("title", "identifier", "publication_date", "fek_number", "fek_label", "amends")


def front(path):
    """The few front-matter fields we need, read from the head of the file (no YAML library: keys are `key: "value"`)."""
    with open(path, encoding="utf-8") as fh:
        head = fh.read(4000)
    out = {}
    for k in FRONT_KEYS:
        m = re.search(r'^%s:\s*"(.*)"\s*$' % k, head, re.M)
        out[k] = m.group(1) if m else ""
    return out


HEAD_PLAIN = re.compile(r"^#{5} Άρθρο (\d+(?: [Α-Ω]+)?)\s*$")
# the amending laws added later write the title in the heading («##### Άρθρο 6 Καθορισμός …»): a ref that says
# "titled": true is read with this pattern, every other ref keeps the strict one (so the old fingerprints stay valid)
HEAD_TITLED = re.compile(r"^#{5} Άρθρο (\d+(?: [Α-Ω]+(?![Α-Ωα-ωά-ώ]))?)(?:\s+\S.*)?$")


def bodies(text, titled=False):
    """article label -> list of texts (a ΦΕΚ lists the headings first, then the bodies)."""
    res, cur, buf = {}, None, []
    head = HEAD_TITLED if titled else HEAD_PLAIN
    for line in text.split("\n"):
        m = head.match(line)
        if m:
            if cur is not None:
                res.setdefault(cur, []).append("\n".join(buf))
            cur, buf = m.group(1), []
            continue
        if re.match(r"^#{1,6} ", line) and cur is not None:
            res.setdefault(cur, []).append("\n".join(buf))
            cur, buf = None, []
            continue
        if cur is not None:
            buf.append(line)
    if cur is not None:
        res.setdefault(cur, []).append("\n".join(buf))
    return res


def fingerprint(text):
    return hashlib.sha256(re.sub(r"\s+", " ", text).strip().encode("utf-8")).hexdigest()


def article_text(corpus, doc, art, titled=False):
    path = os.path.join(corpus, "gr", doc + ".md")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as fh:
        parts = [p for p in bodies(fh.read(), titled).get(art, []) if len(p.strip()) > 20]
    return parts[0] if parts else None


# ---- reading the amending laws ----------------------------------------------------------------------------------------
# «141», «141 Α», «141Α και 142», «323 έως 351»
#  (numbers are separated by a comma, «και», «έως»…: without that a long row of digits can be split in too many ways)
NUM = r"\d{1,3}(?!\d)(?:\s?[Α-Ω]\b)?"
LIST = NUM + r"(?:\s*(?:,|και|έως|ως|–|-)\s*" + NUM + r")*"
ITEM = re.compile(r"(\d{1,3})(?!\d)(?:\s?([Α-Ω])\b)?(?:\s*(?:έως|ως|–|-)\s*(\d{1,3})(?!\d))?")
# an amendment names the article right before the law: «άρθρο 141 του Κώδικα Εργατικού Δικαίου», «άρθρου 402 Κώδικα …»
CONNECT = r"\s*(?:του\s+|στον\s+|στο\s+|της\s+)?"
# the title of an amending article: «Τροποποίηση παρ. 4 άρθρου 402 Κώδικα Εργατικού Δικαίου», «Προσθήκη άρθρου 56Α στον Κώδικα …»
TITLE_AMEND = re.compile(r"(?:Τροποποίηση|Τροποποιήσεις|Αντικατάσταση|Προσθήκη|Κατάργηση|Συμπλήρωση|Διαγραφή|Αναδιατύπωση)[^\n#«»]{0,90}$")
# present tense only: «τροποποιήθηκε» is a reference to an earlier change
VERB_AMEND = re.compile(
    r"αντικαθ[ιί]στα(?:ται|νται)|αντικαθ[ιί]σταται|τροποποιε[ιί]ται|τροποποιο[υύ]νται|προστ[ιί]θε(?:ται|νται)|"
    r"καταργε[ιί]ται|καταργο[υύ]νται|διαγρ[αά]φεται|διαγρ[αά]φονται|συμπληρ[ωώ]νεται|επ[εέ]ρχονται|αναριθμε[ιί]ται|διαμορφ[ωώ]νεται")
# a list of changes under the Code's name, without the articles: «Στον Κώδικα Εργατικού Δικαίου … επέρχονται οι εξής τροποποιήσεις»
LIST_STYLE = re.compile(
    r"(?:Στον|Στο)\s+(?:«)?Κώδικα\s+Εργατικού\s+Δικαίου\s*(?:\([^)]{0,80}\))?[^.;]{0,160}?"
    r"(?:επ[εέ]ρχονται|τροποποιε[ιί]ται|τροποποιο[υύ]νται|προστ[ιί]θενται|αντικαθ[ιί]σταται)")


def expand(list_text):
    """«141 και 141Α», «323 έως 351» -> {'141', '141 Α', ...}"""
    found = set()
    for n, letter, end in ITEM.findall(list_text):
        if end and 0 < int(end) - int(n) <= 60:
            found.update(str(k) for k in range(int(n), int(end) + 1))
        else:
            found.add("%s %s" % (n, letter) if letter else n)
    return found


def numeric(art):
    return art.split()[0]


def inside_quotes(text, pos):
    """True when `pos` is inside «…» of the amending article (words quoted from, or inserted into, another text)."""
    seg = text[max(text.rfind("\n#", 0, pos), 0):pos]
    return seg.count("«") > seg.count("»")


class Target:
    """One law whose articles the calculator uses: the Code, and ν. 5239/2025 that changed some of them."""

    def __init__(self, name, pattern, articles):
        self.name = name
        self.articles = set(articles)
        self.numbers = {numeric(a) for a in articles}  # «141 Β» is next to «141»: watched too
        self.mention = re.compile(pattern)
        self.attached = re.compile(r"άρθρ(?:ο|ου|α|ων)\s+(" + LIST + r")" + CONNECT + r"(?:" + pattern + r")")

    def watched(self, arts):
        return {a for a in arts if a in self.articles or numeric(a) in self.numbers}


def targets(watch):
    code = Target("Κώδικα Εργατικού Δικαίου", "(?:" + "|".join(watch["strong"]) + ")", watch["articles"])
    return [code] + [Target(law["name"], law["pattern"], law["articles"]) for law in watch.get("laws", [])]


def judge(text, watch, tgts):
    """(level, why) for one ΦΕΚ, or (None, '') when it has nothing to do with the calculator."""
    amended, cited, mentions = {}, {}, 0
    for t in tgts:
        mentions += len(t.mention.findall(text))
        for m in t.attached.finditer(text):
            hit = t.watched(expand(m.group(1)))
            if not hit:
                continue
            before = text[max(0, m.start() - 110):m.start()]
            after = text[m.end():m.end() + 260]
            title_form = bool(TITLE_AMEND.search(before))
            body_form = bool(VERB_AMEND.search(after)) and not inside_quotes(text, m.start())
            (amended if title_form or body_form else cited).setdefault(t.name, set()).update(hit)

    def fmt(by_law):
        parts = []
        for name, arts in by_law.items():
            ordered = sorted(arts, key=lambda a: (int(numeric(a)), a))
            parts.append("%s του %s" % (", ".join(ordered), name))
        return " και ".join(parts)

    if amended:
        return "high", "τροποποιεί τα άρθρα " + fmt(amended)
    if mentions and LIST_STYLE.search(text):
        return "high", "τροποποιεί τον Κώδικα Εργατικού Δικαίου με λίστα αλλαγών (έλεγξε ποια άρθρα)"
    if cited:
        return "medium", "παραπέμπει στα άρθρα " + fmt(cited) + " (δεν φαίνεται να τα αλλάζει)"
    if mentions:
        return "medium", "αναφέρεται στον Κώδικα Εργατικού Δικαίου (%d φορές)" % mentions
    low = text.casefold()
    terms = sorted({w for w in watch["weak"] if w.casefold() in low})
    if len(terms) >= 3:
        return "low", "όροι του υπολογιστή: " + "· ".join(terms[:4])
    return None, ""


def stamp(path, prints):
    """Write the fingerprints into the rules file, touching nothing else (the file is formatted by hand)."""
    with open(path, encoding="utf-8") as fh:
        raw = fh.read()
    body = ",\n".join("      %s: %s" % (json.dumps(k), json.dumps(v)) for k, v in sorted(prints.items()))
    block = '"fingerprints": {\n%s\n    }' % body if prints else '"fingerprints": {}'
    new, n = re.subn(r'"fingerprints"\s*:\s*\{[^{}]*\}', lambda m: block, raw, count=1)
    if n != 1:
        sys.exit('rules_watch: no "fingerprints" object in ' + path)
    json.loads(new)  # still valid
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(new)
    print("stamped %d fingerprints into %s" % (len(prints), path))


DEFAULT_MSG = {
    "file": "pipeline/rules/ergasia.json",
    "warn": "Νέα νομοθεσία για τον υπολογιστή δικαιωμάτων",
    "testsTitle": "Δοκιμές υπολογιστή δικαιωμάτων",
    "testsText": "Οι αυτόματοι έλεγχοι του υπολογιστή απέτυχαν· η σελίδα θα προειδοποιεί τους χρήστες.",
    "testsLine": "οι έλεγχοι του υπολογιστή ΑΠΟΤΥΧΑΝ",
    "heading": "Έλεγχος νομοθεσίας για τον υπολογιστή «Δικαιώματα εργαζομένου»",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("corpus")
    ap.add_argument("rules")
    ap.add_argument("out")
    ap.add_argument("--since")
    ap.add_argument("--tests", choices=("0", "1"))
    ap.add_argument("--stamp", action="store_true")
    a = ap.parse_args()

    with open(a.rules, encoding="utf-8") as fh:
        rules = json.load(fh)
    watch = rules["watch"]
    since = a.since or watch["reviewedThrough"]
    ry = rn = 0
    m = re.match(r"^Α\s*(\d+)/(\d{4})$", watch.get("reviewedFek", ""))
    if m and not a.since:
        rn, ry = int(m.group(1)), int(m.group(2))
    tgts = targets(watch)

    gr = os.path.join(a.corpus, "gr")
    metas = []
    for f in os.listdir(gr):
        if f.startswith("FEK-A-") and f.endswith(".md"):
            meta = front(os.path.join(gr, f))
            meta["file"] = f
            metas.append(meta)

    def number(meta):
        return int(meta["fek_number"]) if meta["fek_number"].isdigit() else 0

    def is_new(meta):
        d = meta["publication_date"]
        if not d:
            return False
        if d > since:
            return True
        # the same day as the last review: only the ΦΕΚ with a higher number than the last one reviewed
        return d == since and ry and str(ry) == d[:4] and number(meta) > rn

    new = sorted((x for x in metas if is_new(x)), key=lambda x: (x["publication_date"], number(x)))
    flags, others = [], []
    for meta in new:
        with open(os.path.join(gr, meta["file"]), encoding="utf-8") as fh:
            text = fh.read()
        level, why = judge(text, watch, tgts)
        if not level:
            continue
        row = {"fek": meta["fek_label"], "id": meta["identifier"], "title": re.sub(r"\s+", " ", meta["title"]).strip()[:160],
               "date": meta["publication_date"], "level": level, "why": why}
        (flags if level == "high" else others).append(row)

    # the text of every article the calculator cites, against the fingerprints recorded at the last review
    current, changed = {}, []
    for key, ref in rules["refs"].items():
        t = article_text(a.corpus, ref["doc"], ref["art"], bool(ref.get("titled")))
        current[key] = fingerprint(t) if t else None
        known = watch.get("fingerprints", {}).get(key)
        if known and current[key] != known:
            changed.append({"art": ref["label"], "doc": ref["doc"], "why": "λείπει από τη βάση" if current[key] is None else "άλλαξε το κείμενο"})

    newest = max(metas, key=lambda x: (x["publication_date"], number(x)), default=None)
    status = {
        "checked": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "rulesVerified": rules["verified"],
        "reviewedThrough": since,
        "scanned": len(new),
        "newest": {"fek": newest["fek_label"], "date": newest["publication_date"]} if newest else None,
        "flags": flags,  # only «high»: these are shown to the users
        "otherCount": len(others),
        "changed": changed,
        "tests": None if a.tests is None else a.tests == "1",
    }
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as fh:
        json.dump(status, fh, ensure_ascii=False, indent=1)

    # log for the build (and the summary of the GitHub run)
    msg = dict(DEFAULT_MSG, **watch.get("messages", {}))  # another rules file (e.g. the contract check) brings its own wording
    lines = ["rules check: %d new ΦΕΚ since %s; %d to review, %d other mentions of the Code or terms, %d changed articles; newest %s" % (
        len(new), since, len(flags), len(others), len(changed), (status["newest"] or {}).get("fek", "-"))]
    for f in flags:
        lines.append("  [high] %s  %s  %s" % (f["fek"], f["date"], f["why"]))
        print("::warning title=%s::ΦΕΚ %s: %s. Έλεγξε και ενημέρωσε το %s (και μετά το watch.reviewedThrough)." % (msg["warn"], f["fek"], f["why"], msg["file"]))
    for f in others:
        lines.append("  [%s] %s  %s  %s" % (f["level"], f["fek"], f["date"], f["why"]))
    for c in changed:
        lines.append("  [changed] %s (%s): %s" % (c["art"], c["doc"], c["why"]))
        print("::warning title=Άλλαξε το κείμενο άρθρου στη βάση::%s (%s)" % (c["art"], c["doc"]))
    if a.tests == "0":
        lines.append("  [tests] " + msg["testsLine"])
        print("::error title=%s::%s" % (msg["testsTitle"], msg["testsText"]))
    print("\n".join(lines))
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write("### " + msg["heading"] + "\n\n```\n" + "\n".join(lines) + "\n```\n")

    if a.stamp:
        stamp(a.rules, {k: v for k, v in current.items() if v})


if __name__ == "__main__":
    sys.exit(main())
