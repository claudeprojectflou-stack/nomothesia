#!/usr/bin/env python3
"""Fetch the ΦΕΚ Α΄ issues published after the newest one in the corpus and write them as Markdown, in the
same layout as the legalize-gr files (front matter + text, articles as '##### Άρθρο N' headings).

Usage:
  python3 ingest/fetch_fek.py <corpus_dir> <extra_dir> [--max N]     fetch new issues from the official storage
  python3 ingest/fetch_fek.py --pdf <file.pdf> --id FEK-A-58-2026    convert one local PDF and print the Markdown

PDFs are only parsed as data with pdftotext; nothing in them is executed.
Writes each new issue to <extra_dir>/gr/ and to <corpus_dir>/gr/, and reports 'changed' and 'count' to
$GITHUB_OUTPUT when it is set.
"""
import datetime
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

# Από πού κατεβαίνουν τα PDF των ΦΕΚ: το λινκ είναι στο μητρώο πηγών (pipeline/sources.json), όπου αλλάζει χωρίς να πειραχτεί ο κώδικας.
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pipeline"))
try:
    import srcreg
    BASE = srcreg.fek_pdf_template()
except Exception as _e:  # noqa: BLE001  (η ενημέρωση δεν πρέπει να σταματά επειδή χάλασε το μητρώο)
    print("::warning title=Μητρώο πηγών::%s — προεπιλεγμένο λινκ ΦΕΚ" % _e, file=sys.stderr)
    BASE = "https://ia37rg02wpsa01.blob.core.windows.net/fek/01/{y}/{y}01{n:05d}.pdf"
UA = "nomothesia-updater/1.0 (+https://github.com/claudeprojectflou-stack/nomothesia)"
MISSES_TO_STOP = 12          # consecutive missing numbers before we decide the newest issue was reached
MIN_CHARS = 400              # less text than this means a scanned or empty PDF: skip it

LAT_UP = str.maketrans("ABEHIKMNOPTXYZ", "ΑΒΕΗΙΚΜΝΟΡΤΧΥΖ")   # Latin capitals that look Greek, for matching only
GEN_MONTHS = ["Ιανουαρίου", "Φεβρουαρίου", "Μαρτίου", "Απριλίου", "Μαΐου", "Ιουνίου", "Ιουλίου", "Αυγούστου",
              "Σεπτεμβρίου", "Οκτωβρίου", "Νοεμβρίου", "Δεκεμβρίου"]
MONTHS = {"ιανουαριου": 1, "φεβρουαριου": 2, "μαρτιου": 3, "απριλιου": 4, "μαιου": 5, "ιουνιου": 6,
          "ιουλιου": 7, "αυγουστου": 8, "σεπτεμβριου": 9, "οκτωβριου": 10, "νοεμβριου": 11, "δεκεμβριου": 12}
ACC = str.maketrans("άέήίόύώϊϋΐΰΆΈΉΊΌΎΏΪΫ", "αεηιουωιυιυΑΕΗΙΟΥΩΙΥ")
LAT = str.maketrans("ABEHIKMNOPTXYZabehikmnoptxyz", "ΑΒΕΗΙΚΜΝΟΡΤΧΥΖαβεηικμνορτχυζ")


def norm(s):
    return s.translate(LAT).translate(ACC).lower().replace("ς", "σ")


# ---------------------------------------------------------------- download
def get(url, tries=3):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (404, 403, 400):
                return None
            err = e
        except Exception as e:  # network hiccup: wait and retry
            err = e
        time.sleep(3 * (k + 1))
    raise RuntimeError(f"{url}: {err}")


def known_numbers(*dirs):
    have = {}
    for d in dirs:
        g = os.path.join(d, "gr")
        if not os.path.isdir(g):
            continue
        for f in os.listdir(g):
            m = re.match(r"FEK-A-(\d+)-(\d{4})\.md$", f)
            if m:
                have.setdefault(int(m.group(2)), set()).add(int(m.group(1)))
    return have


# ---------------------------------------------------------------- text
APOS = "’'΄`´ʹ"
HDR_TOKEN = re.compile(r"ΕΦΗΜΕΡΙ[ΣΔ]\w*\s+ΤΗΣ\s+ΚΥΒΕΡΝΗΣΕΩΣ(?:\s+ΤΗΣ\s+ΕΛΛΗΝΙΚΗΣ\s+ΔΗΜΟΚΡΑΤΙΑΣ)?"
                       r"|(?:ΤΕΥΧΟΣ|Τεύχος)\s+(?:Α|A)[" + APOS + r"]?\s*\d+\s*/\s*\d{1,2}\s*\.\s*\d{1,2}\s*\.\s*\d{4}")
PAGE_NO = re.compile(r"^(?:\d{1,5}|[EΕ])$")
BARCODE = re.compile(r"^\*\d{10,}\*$")
MAST_RE = re.compile(r"^ΤΗΣ\s+ΕΛΛΗΝΙΚΗΣ\s+ΔΗΜΟΚΡΑΤΙΑΣ$")
DATE_LINE = re.compile(r"^\d{1,2}\s+[Α-ΩΆ-Ώα-ωά-ώ]+\s+\d{4}$")
# the first page's masthead and the digital-signature stamp, one item per line
STAMP = re.compile(r"^(?:\d{2}\.\d{2}\.\d{4}\s+\d{2}:\d{2}:\d{2}|ΨΗΦΙΑΚΑ|ΥΠΟΓΕΓΡΑΜΜΕΝΟ|ΕΦΗΜΕΡΙ[ΣΔ]Α?|"
                   r"ΤΗΣ\s+ΚΥΒΕΡΝΗΣΕΩΣ|ΤΕΥΧΟΣ\s+ΠΡΩΤΟ|Αρ\.?\s*Φύλλου\s+\d+)$")
TAIL_START = re.compile(r"^[ \t]*(?:ΕΘΝΙΚΟ\s+ΤΥΠΟΓΡΑΦΕΙΟ\b|Καποδιστρίου\s+34\b|Το\s+Εθνικό\s+Τυπογραφείο\s+αποτελεί\b)", re.M)
ART_LINE = re.compile(r"^(?:Άρθρο|ΑΡΘΡΟ|Αρθρο|ΆΡΘΡΟ|Άρθρον)\s+(\d{1,4})(?:\s*([Α-ΩA-Zα-ω])(?!\w))?(?:\s+(\S.*))?$")
WORDNUM = ("πρώτο", "δεύτερο", "τρίτο", "τέταρτο", "πέμπτο", "έκτο", "έβδομο", "όγδοο", "ένατο", "δέκατο",
           "ενδέκατο", "δωδέκατο", "μόνο")
ART_WORD_LINE = re.compile(r"^(?:Άρθρο|ΑΡΘΡΟ|Αρθρο)\s+(" + "|".join(WORDNUM) + r"|[α-ωά-ώ]+[οό]\s+[α-ωά-ώ]+[οό])(?:\s+(\S.*))?$",
                           re.I)
CHAP_LINE = re.compile(r"^(ΜΕΡΟΣ|ΒΙΒΛΙΟ|ΤΙΤΛΟΣ|ΚΕΦΑΛΑΙΟ|ΤΜΗΜΑ|ΕΝΟΤΗΤΑ)\s+([Α-Ω]{1,4}|[IVX]{1,5}|\d{1,2})[" + APOS + r"]?"
                       r"(?:\s*[:.\-–]?\s*(\S.*))?$")
CHAP_LEVEL = {"ΜΕΡΟΣ": 2, "ΒΙΒΛΙΟ": 2, "ΤΙΤΛΟΣ": 3, "ΚΕΦΑΛΑΙΟ": 4, "ΤΜΗΜΑ": 4, "ΕΝΟΤΗΤΑ": 4}
MARKER = re.compile(r"^(?:\d{1,3}[.)](?:\s|$)|[α-ωάέήίόύώ]{1,3}[).]\s|[-•–]\s|«|\(\w{1,4}\)\s)")
HEAD_RES = [
    (re.compile(r"^ΝΟΜΟΣ\s+ΥΠ.{0,3}\s*ΑΡΙΘ[ΜM]?\.?\s*(\d+)", re.I), "nomos"),
    (re.compile(r"^ΠΡΟΕΔΡΙΚΟ\s+ΔΙΑΤΑΓΜΑ\s+ΥΠ.{0,3}\s*ΑΡΙΘ[ΜM]?\.?\s*(\d+)", re.I), "proedriko_diatagma"),
    (re.compile(r"^ΠΡΑΞΗ\s+ΝΟΜΟΘΕΤΙΚΟΥ\s+ΠΕΡΙΕΧΟΜΕΝΟΥ", re.I), "pnp"),
    (re.compile(r"^ΠΡΑΞ(?:Η|ΕΙΣ)\s+(?:ΤΟΥ\s+)?ΥΠΟΥΡΓΙΚΟΥ\s+ΣΥΜΒΟΥΛΙΟΥ", re.I), "praxi_ypourgikou_symvouliou"),
    (re.compile(r"^ΚΑΝΟΝΙΣΜΟΣ\s+ΥΠ.{0,3}\s*ΑΡΙΘ", re.I), "kanonismos"),
    (re.compile(r"^ΑΠΟΦΑΣ(?:Η|ΕΙΣ)\b", re.I), "apofasi"),
]
RANK_TITLE = {"nomos": "Νόμοι", "proedriko_diatagma": "Προεδρικά Διατάγματα",
              "pnp": "Πράξεις Νομοθετικού Περιεχομένου", "apofasi": "Αποφάσεις - Ανακοινώσεις",
              "praxi_ypourgikou_symvouliou": "Πράξεις Υπουργικού Συμβουλίου",
              "kanonismos": "Διατάξεις - Κανονισμοί - Πράξεις της Διαρκούς Ιεράς Συνόδου"}
# amendment verbs, matched on norm()-ed text (no accents, lower case)
AMEND_VERB = re.compile(r"τροποποι|αντικαθιστα|προστιθετ|καταργει|καταργουν|συμπληρων|αναριθμει|διαγραφ")
REF_RE = re.compile(r"(?:ν\.|ν\.δ\.|π\.δ\.|π\.δ/τος|νόμου|νόμο|διατάγματος)\s*(\d{1,4})\s*/\s*(\d{4})\s*\(\s*(?:ΦΕΚ\s*)?"
                    r"(?:Α|A)\s*[" + APOS + r"]?\s*(\d{1,4})\s*\)")


def pdf_text(pdf_path):
    out = subprocess.run(["pdftotext", "-enc", "UTF-8", "-nopgbrk", pdf_path, "-"], capture_output=True, timeout=300)
    return out.stdout.decode("utf-8", "replace")


def pdf_pages(pdf_path):
    out = subprocess.run(["pdfinfo", pdf_path], capture_output=True, timeout=60).stdout.decode("utf-8", "replace")
    m = re.search(r"^Pages:\s+(\d+)", out, re.M)
    return m.group(1) if m else ""


def is_header(s, prev):
    """Running heads, page numbers and barcodes that pdftotext leaves between the lines of the text."""
    if PAGE_NO.match(s) or BARCODE.match(s):
        return True
    if HDR_TOKEN.search(s):
        return re.sub(r"\d{1,5}", "", HDR_TOKEN.sub("", s)).strip(" |-–") == ""
    return bool(MAST_RE.match(s)) and bool(re.match(r"ΕΦΗΜΕΡΙ[ΣΔ]\w*\s+ΤΗΣ\s+ΚΥΒΕΡΝΗΣΕΩΣ$", prev))


def clean_lines(txt):
    # soft hyphens, non-breaking spaces, and the micro sign that some PDFs use for «μ» (it would split words in search)
    txt = txt.replace("\r", "").replace("\u00ad", "").replace("\f", "\n").replace("\u00a0", " ").replace("\u00b5", "\u03bc")
    for m in TAIL_START.finditer(txt):         # the printing office's box on the last page
        if m.start() > len(txt) * 0.6:
            txt = txt[:m.start()]
            break
    raw, top, prev = txt.split("\n"), [], ""
    for i, ln in enumerate(txt.split("\n")[:45]):  # masthead and signature stamp: replaced by one line later
        t = ln.strip()
        drop = bool(t) and (STAMP.match(t) or DATE_LINE.match(t) or (t == "ΑΠΟ" and prev == "ΥΠΟΓΕΓΡΑΜΜΕΝΟ")
                            or (prev == "ΑΠΟ" and re.fullmatch(r"[A-ZΑ-Ω .'-]{3,60}", t))
                            or (MAST_RE.match(t) and (prev == "ΤΗΣ ΚΥΒΕΡΝΗΣΕΩΣ" or prev.startswith("ΕΦΗΜΕΡΙ")))) 
        if t:
            prev = t
        if not drop:
            top.append(ln)
    raw = top + raw[45:]
    lines, prev = [], ""
    for ln in raw:
        s = re.sub(r"[ \t]+", " ", ln).strip()
        if s and is_header(s, prev):
            prev = s
            continue
        if s:
            prev = s
        lines.append(s)
    return lines


def typical_len(lines):
    lens = sorted(len(s) for s in lines if len(s) >= 25)
    return lens[int(len(lens) * 0.8)] if len(lens) >= 20 else 60


def next_line(lines, k):
    while k < len(lines) and not lines[k]:
        k += 1
    return lines[k] if k < len(lines) else ""


def is_break(s):
    return bool(MARKER.match(s) or ART_LINE.match(s) or ART_WORD_LINE.match(s) or CHAP_LINE.match(s))


def take_title(lines, k, inline, width):
    """The article title under an 'Άρθρο N' line: short centred lines up to the first short one, never body text."""
    parts = [inline] if inline else []
    if inline and len(inline) < 0.6 * width:
        return inline, k
    start = k
    while k < len(lines) and len(parts) < 4:
        s = lines[k]
        if not s:
            if parts:
                break
            k += 1
            continue
        if is_break(s):
            break
        parts.append(s)
        k += 1
        nxt = next_line(lines, k)
        mid_phrase = bool(re.search(r"[-–,]$|\b(?:και|του|της|των|τον|την|το|τα|για|σε|στο|στη|στην|στον|με|από|ή|κατά|περί)$", s))
        if len(s) < 0.8 * width and not mid_phrase and not (nxt[:1].islower() and not is_break(nxt)):
            break
    title = re.sub(r"\s+", " ", " ".join(parts)).strip()
    if not inline and (re.search(r"[.:;·]$", title) or len(title) > 300):
        return "", start                  # running text, not a title: leave it to the body
    return title, k


def blocks(text, masthead=""):
    """Returns (blocks, rank, act number); a block is (kind, text) with kind h1 / art / chap<level> / p."""
    lines = clean_lines(text)
    width = typical_len(lines)
    out, cur, prev_short = ([("p", masthead)] if masthead else []), "", False
    rank, act_no, last = "otro", "", 0

    def flush():
        nonlocal cur
        if cur.strip():
            out.append(("p", re.sub(r"\s+", " ", cur).strip()))
        cur = ""

    i = 0
    while i < len(lines):
        s = lines[i]
        if not s:
            nxt = next_line(lines, i + 1)
            if cur and not re.search(r"[.:;·»!?]$", cur) and nxt[:1].islower():
                i += 1                          # a page break in the middle of a sentence
                continue
            flush()
            prev_short = False
            i += 1
            continue
        quoted = s.startswith("«") or s.startswith('"')
        g = s.translate(LAT_UP)                 # same length as s, so match positions carry over
        if not quoted and len(s) < 90:
            hit = next(((rk, m) for rx, rk in HEAD_RES for m in [rx.match(g)] if m), None)
            if hit:
                flush()
                if rank == "otro":
                    rank, act_no = hit[0], (hit[1].group(1) if hit[1].lastindex else "")
                out.append(("h1", s))
                last, prev_short = 0, True
                i += 1
                continue
        if not quoted and len(s) <= 400:
            m = ART_LINE.match(g)
            w = None if m else ART_WORD_LINE.match(g)
            if m or w:
                gi = 3 if m else 2                   # the title as printed, not the look-alike-fixed copy
                mm = m or w
                inline = (s[mm.start(gi):mm.end(gi)] if mm.group(gi) else "").strip()
                base = s[:m.end(2) if m and m.group(2) else (m.end(1) if m else w.end(1))].strip()
                title, k = take_title(lines, i + 1, inline, width)
                ok = True
                if m:
                    num = int(m.group(1))
                    # a bare 'Άρθρο N' line with a title under it is a heading whatever its number (quoted articles of
                    # other laws start with «); otherwise the number has to continue the numbering
                    ok = (not inline and bool(title)) or last == 0 or last <= num <= last + 3 or num == 1
                if ok:
                    flush()
                    out.append(("art", f"{base} {title}".strip()))
                    if m:
                        last = num
                    i, prev_short = k, True
                    continue
            c = CHAP_LINE.match(g) if len(s) <= 120 else None
            if c:
                parts, k = ([c.group(3)] if c.group(3) else []), i + 1
                while k < len(lines) and len(parts) < 3:
                    t = lines[k]
                    letters = [ch for ch in t if ch.isalpha()]
                    if not t or is_break(t) or not letters or sum(ch.isupper() for ch in t) < 0.8 * len(letters):
                        break
                    parts.append(t)
                    k += 1
                flush()
                head = s[:c.end(2) + (1 if c.end(2) < len(s) and s[c.end(2)] in APOS else 0)]
                out.append((f"chap{CHAP_LEVEL[c.group(1)]}", head + (": " + " ".join(parts) if parts else "")))
                i, prev_short = k, True
                continue
        if cur and re.search(r"[.:;·»]$", cur) and (prev_short or MARKER.match(s)):
            flush()
        if cur.endswith("-") and s[:1].islower():
            cur = cur[:-1] + s                # a word split at the end of the line
        else:
            cur = f"{cur} {s}" if cur else s
        prev_short = len(s) < 0.8 * width
        i += 1
    flush()
    return out, rank, act_no


def to_markdown(bl):
    md = []
    for kind, t in bl:
        if kind == "h1":
            md.append("# " + t)
        elif kind == "art":
            md.append("##### " + t)
        elif kind.startswith("chap"):
            md.append("#" * int(kind[4:]) + " " + t)
        else:
            md.append(t)
    return "\n\n".join(md) + "\n"


def pub_date(text, n, y):
    m = re.search(r"(?:Α|A)[" + APOS + r"]?\s*" + str(n) + r"\s*/\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})", text)
    if m and int(m.group(3)) == y:
        return f"{y}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    nh = norm(text[:8000])
    months = "|".join(MONTHS)
    for rx in (r"αρ\.?\s*φυλλου\s+" + str(n) + r"\D{0,60}?(\d{1,2})\s+(" + months + r")\s+(\d{4})",
               r"(\d{1,2})\s+(" + months + r")\s+(" + str(y) + r")"):
        m = re.search(rx, nh)
        if m and int(m.group(3)) == y:
            return f"{y}-{MONTHS[m.group(2)]:02d}-{int(m.group(1)):02d}"
    return datetime.date.today().isoformat()      # fetched within a week of publication


def amends(bl, self_label):
    labs = []
    for kind, t in bl:
        if kind not in ("p", "art"):
            continue
        head = t.split("«", 1)[0]          # the instruction, not the quoted new text
        if not AMEND_VERB.search(norm(head)):
            continue
        for m in REF_RE.finditer(head):
            lab = "Α %d/%s" % (int(m.group(3)), m.group(2))
            if lab != self_label and lab not in labs:
                labs.append(lab)
    return labs


def convert(pdf_path, ident, url=""):
    m = re.match(r"FEK-A-(\d+)-(\d{4})$", ident)
    n, y = int(m.group(1)), int(m.group(2))
    text = pdf_text(pdf_path)
    if len(text.strip()) < MIN_CHARS:
        return None
    date = pub_date(text, n, y)
    yy, mm, dd = (int(x) for x in date.split("-"))
    bl, rank, _ = blocks(text, f"ΤΕΥΧΟΣ ΠΡΩΤΟ, Αρ. Φύλλου {n} {dd} {GEN_MONTHS[mm - 1]} {yy}")
    label = "Α %d/%d" % (n, y)
    am = amends(bl, label)
    prefix = RANK_TITLE.get(rank, "")
    if not prefix and re.search(r"ΔΙΟΡΘΩΣ(?:Η|ΕΙΣ)\s+ΣΦΑΛΜΑΤ", text[:6000]):
        prefix = "Διορθώσεις Σφαλμάτων"
    title = (prefix + " — " if prefix else "") + f"ΦΕΚ A' {n}/{y}"
    q = lambda v: v.replace("\\", "\\\\").replace('"', '\\"')
    fm = {
        "title": title,
        "identifier": ident,
        "country": "gr",
        "rank": rank,
        "publication_date": date,
        "last_updated": datetime.date.today().isoformat(),
        "status": "in_force",
        "source": url or BASE.format(y=y, n=n),
        "fek_number": str(n),
        "fek_issue_group": "1",
        "pages": pdf_pages(pdf_path),
        "fek_label": label,
        "amends_count": str(len(am)),
        "amends": ",".join(am),
        "converted_by": "nomothesia/ingest",
    }
    head = "---\n" + "\n".join(f'{k}: "{q(v)}"' for k, v in fm.items()) + "\n---\n"
    return head + f"# {title}\n\n" + to_markdown(bl)


# ---------------------------------------------------------------- main
def fetch_one(y, n, corpus, extra):
    """Downloads and converts ΦΕΚ Α΄ n/y. Returns 'new', 'skip' (no text) or 'miss' (not published yet)."""
    ident, url = f"FEK-A-{n}-{y}", BASE.format(y=y, n=n)
    try:
        data = get(url)
    except RuntimeError as e:
        print("warning:", e, flush=True)
        return "miss"
    finally:
        time.sleep(0.3)                   # be gentle with the printing office's storage
    if data is None or not data.startswith(b"%PDF"):
        return "miss"
    with tempfile.NamedTemporaryFile(suffix=".pdf") as tf:
        tf.write(data)
        tf.flush()
        md = convert(tf.name, ident, url)
    if not md:
        print("skipped (no text)", ident, flush=True)
        return "skip"
    for d in (extra, corpus):
        with open(os.path.join(d, "gr", ident + ".md"), "w", encoding="utf-8") as f:
            f.write(md)
    print("new", ident, md.split("\n# ", 2)[-1][:100].replace("\n", " "), flush=True)
    return "new"


def main(argv):
    if "--pdf" in argv:
        pdf = argv[argv.index("--pdf") + 1]
        ident = argv[argv.index("--id") + 1]
        md = convert(pdf, ident)
        sys.stdout.write(md or "(no text)\n")
        return 0
    corpus, extra = argv[1], argv[2]
    limit = int(argv[argv.index("--max") + 1]) if "--max" in argv else 400
    os.makedirs(os.path.join(extra, "gr"), exist_ok=True)
    have = known_numbers(corpus, extra)
    have_extra = known_numbers(extra)
    today = datetime.date.today()
    years = [today.year - 1, today.year] if today.month <= 2 else [today.year]
    new = []
    for y in years:
        got = have.get(y, set())
        top = max(got) if got else 0
        floor = min(have_extra[y]) if have_extra.get(y) else top + 1
        # numbers an earlier run could not fetch, then everything after the newest issue
        for n in [k for k in range(floor, top + 1) if k not in got]:
            if len(new) < limit and fetch_one(y, n, corpus, extra) == "new":
                new.append(f"{extra}/gr/FEK-A-{n}-{y}.md")
        n, misses = top + 1, 0
        while misses < MISSES_TO_STOP and len(new) < limit:
            r = fetch_one(y, n, corpus, extra)
            misses = misses + 1 if r == "miss" else 0
            if r == "new":
                new.append(f"{extra}/gr/FEK-A-{n}-{y}.md")
            n += 1
    print(f"{len(new)} new ΦΕΚ Α΄")
    if os.environ.get("NEW_LIST"):              # for ingest/gh_commit.py --list
        with open(os.environ["NEW_LIST"], "w", encoding="utf-8") as f:
            f.write("\n".join(new) + ("\n" if new else ""))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"changed={'true' if new else 'false'}\ncount={len(new)}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
