"""Κοινά εργαλεία για τα προγράμματα ΕΣΠΑ, επιδοτήσεων και επιδομάτων.

Εδώ είναι ό,τι δεν εξαρτάται από κάποια συγκεκριμένη πηγή: καθαρισμός κειμένου (οτιδήποτε έρχεται από το διαδίκτυο
είναι απλό κείμενο, ποτέ markup), ημερομηνίες και ποσά στα ελληνικά, ταξινόμηση σε κατηγορίες, κατάσταση (ανοιχτό / σύντομα /
έληξε) στην ώρα της Ελλάδας, έλεγχος συνδέσμων (μόνο https σε επίσημους ιστότοπους) και η σύγκριση δύο εκδόσεων που βγάζει τα
γεγονότα για τις ειδοποιήσεις (νέο πρόγραμμα, παράταση, αλλαγή).

Δεν κάνει καμία κλήση στο δίκτυο."""
import datetime
import hashlib
import html
import json
import re
import unicodedata
import urllib.parse
from zoneinfo import ZoneInfo

ATHENS = ZoneInfo("Europe/Athens")

CATS = [
    ("epix", "Επιχειρήσεις & επενδύσεις"),
    ("neoi", "Νέοι & νέα επιχειρηματικότητα"),
    ("anergoi", "Άνεργοι & εργασία"),
    ("epidomata", "Επιδόματα & παροχές"),
    ("stegasi", "Στέγαση & ενέργεια"),
    ("agrotes", "Αγρότες & αλιεία"),
    ("foreis", "Φορείς & ΟΤΑ"),
]
CAT_KEYS = [k for k, _ in CATS]
KINDS = {"call": "Πρόσκληση", "program": "Πρόγραμμα", "benefit": "Επίδομα / παροχή", "news": "Ανακοίνωση"}
HINTS = ("open", "soon", "ongoing", "seasonal", "closed")

# Οι μόνοι ιστότοποι στους οποίους δείχνει σύνδεσμος της σελίδας. Ό,τι άλλο βρεθεί σε πηγή απορρίπτεται.
HOST_SUFFIXES = ("gov.gr", "espa.gr", "opske.gr", "antagonistikotita.gr", "agrotikianaptixi.gr", "epidomastegasis.gr",
                 "idika.gr", "hdb.gr", "aade.gr", "opeka.gr", "efka.gr")


# ---------------------------------------------------------------- κείμενο

_SCRIPT = re.compile(r"(?is)<(script|style)\b.*?</\1\s*>")
_BREAKS = re.compile(r"(?i)<br\s*/?>|</p>|</li>|</div>|</tr>|</h\d>")
_TAG = re.compile(r"<[^>]*>")
_CTRL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]")
_WS = re.compile(r"\s+")


def clean(s, limit=None):
    """Απλό κείμενο από HTML: χωρίς ετικέτες, χωρίς χαρακτήρες ελέγχου, με συμπτυγμένα κενά."""
    if s is None:
        return ""
    s = _SCRIPT.sub(" ", str(s))
    s = _BREAKS.sub(" ", s)
    s = _TAG.sub(" ", s)
    for _ in range(2):          # διπλά escaped (&amp;amp;) το βλέπουμε σε μερικά feed
        s = html.unescape(s)
    s = _TAG.sub(" ", s)        # ετικέτες που ήταν escaped
    s = s.replace("\xa0", " ")
    s = _CTRL.sub("", s)
    s = _WS.sub(" ", s).strip()
    return cut(s, limit) if limit else s


def cut(s, limit):
    s = s or ""
    if len(s) <= limit:
        return s
    t = s[:limit - 1]
    sp = t.rfind(" ")
    if sp > limit * 0.6:
        t = t[:sp]
    return t.rstrip(" ,;:.-–—") + "…"


def fold(s):
    """Πεζά, χωρίς τόνους και διαλυτικά, με ένα σίγμα: για αναζήτηση λέξεων-κλειδιών."""
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return s.lower().replace("ς", "σ")


def slug(s, n=40):
    t = re.sub(r"[^a-z0-9]+", "-", fold(s).encode("ascii", "ignore").decode()).strip("-")
    return t[:n].strip("-")


def short_hash(s, n=10):
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:n]


def title_key(s):
    """Κλειδί για να αναγνωρίζεται η ίδια πρόσκληση σε δύο ιστότοπους (χωρίς τόνους, σημεία και κενά)."""
    return re.sub(r"[^a-zα-ω0-9]+", "", fold(clean(s)))[:120]


# ---------------------------------------------------------------- ημερομηνίες

MONTHS = [("ιανουαρ", 1), ("φεβρουαρ", 2), ("μαρτ", 3), ("απριλ", 4), ("μαι", 5), ("ιουν", 6), ("ιουλ", 7),
          ("αυγουστ", 8), ("σεπτεμβρ", 9), ("οκτωβρ", 10), ("νοεμβρ", 11), ("δεκεμβρ", 12)]
_NUM_DATE = re.compile(r"(?<![\d/.\-])(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d{2})(?![\d/])")
_TXT_DATE = re.compile(r"(?<!\d)(\d{1,2})\s+([α-ω]{3,12})\s+(20\d{2})(?!\d)")
_TIME_AFTER = re.compile(r"^[\s,\-–]*(?:και\s+)?(?:ωρα\s*)?(?:στισ\s*)?([01]?\d|2[0-3]):([0-5]\d)(?!\d)")


def _month(word):
    for stem, n in MONTHS:
        if word.startswith(stem):
            return n
    return None


def find_dates(text):
    """Ημερομηνίες σε ΦΥΛΛΟ (fold) κείμενο: [(iso, αρχή, τέλος)]. Το iso είναι 'ΕΕΕΕ-ΜΜ-ΗΗ' ή 'ΕΕΕΕ-ΜΜ-ΗΗTΩΩ:ΛΛ'."""
    found = []
    for m in _NUM_DATE.finditer(text):
        found.append((int(m.group(3)), int(m.group(2)), int(m.group(1)), m.start(), m.end()))
    for m in _TXT_DATE.finditer(text):
        mo = _month(m.group(2))
        if mo:
            found.append((int(m.group(3)), mo, int(m.group(1)), m.start(), m.end()))
    found.sort(key=lambda x: x[3])
    out = []
    for i, (y, mo, d, a, b) in enumerate(found):
        try:
            datetime.date(y, mo, d)
        except ValueError:
            continue
        nxt = found[i + 1][3] if i + 1 < len(found) else len(text)
        iso = "%04d-%02d-%02d" % (y, mo, d)
        tm = _TIME_AFTER.match(text[b:min(nxt, b + 24)])
        if tm:
            iso += "T%02d:%02d" % (int(tm.group(1)), int(tm.group(2)))
        out.append((iso, a, b))
    return out


def first_date(s):
    d = find_dates(fold(s or ""))
    return d[0][0] if d else None


_OPEN_CTX = re.compile(fold(r"(πρωτη ημερα|εναρξη|ξεκιν|αρχιζ|ανοιγει|απο (?:τις|την|τη)?)[^.;]{0,40}$"))
_CLOSE_CTX = re.compile(fold(r"(τελευταια ημερα|ληξη|προθεσμια|έως|μεχρι|ληγει)[^.;]{0,40}$"))


def window_from_text(raw):
    """Έναρξη και λήξη υποβολής από ελεύθερο κείμενο, μόνο όταν η ημερομηνία έχει δίπλα της την αντίστοιχη φράση.
    Επιστρέφει (opens, closes), καθένα μπορεί να είναι None."""
    t = fold(raw or "")
    opens = closes = None
    for iso, a, _b in find_dates(t):
        ctx = t[max(0, a - 70):a]
        sentence = re.split(r"[.;\n]", ctx)[-1]
        about = ("υποβολ" in sentence) or ("αιτησ" in sentence) or ("προθεσμ" in sentence)
        if not about:
            continue
        if _OPEN_CTX.search(sentence) and not opens:
            opens = iso
        elif _CLOSE_CTX.search(sentence):
            closes = iso
    return opens, closes


_ISO = re.compile(r"^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$")


def _dt(iso, end=False):
    if len(iso) == 10:
        return datetime.datetime.combine(datetime.date.fromisoformat(iso), datetime.time(23, 59, 59) if end else datetime.time(0, 0))
    return datetime.datetime.fromisoformat(iso)


def valid_iso(s):
    if not isinstance(s, str) or not _ISO.match(s):
        return False
    try:
        _dt(s)
        return True
    except ValueError:
        return False


def now_athens():
    return datetime.datetime.now(ATHENS).replace(tzinfo=None)


def to_athens_date(dt_aware):
    return dt_aware.astimezone(ATHENS).date().isoformat()


def rfc822_date(s):
    """«Thu, 17 Dec 2026 10:40:25 +0000» -> '2026-12-17' (ώρα Ελλάδας), αλλιώς None."""
    from email.utils import parsedate_to_datetime
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError, IndexError):
        return None
    if d is None:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=datetime.timezone.utc)
    return to_athens_date(d)


def iso_utc_date(s):
    """«2026-12-16T20:36:05Z» -> '2026-12-16' (ώρα Ελλάδας)."""
    try:
        d = datetime.datetime.fromisoformat((s or "").replace("Z", "+00:00"))
    except ValueError:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=datetime.timezone.utc)
    return to_athens_date(d)


def fmt_date(iso):
    """'2027-02-25T15:00' -> '25/02/2027 15:00'."""
    if not iso:
        return ""
    d = iso[:10].split("-")
    out = "%s/%s/%s" % (d[2], d[1], d[0])
    if len(iso) > 10:
        out += " " + iso[11:16]
    return out


# ---------------------------------------------------------------- ποσά και νόμοι

_EUR = r"(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)"
_MONEY = re.compile(_EUR + r"\s*(εκατ\.?|εκατομμυρι\w*|δισ\.?|δισεκατομμυρι\w*)?\s*(€|ευρω)", re.I)


def _num(s):
    return float(s.replace(".", "").replace(",", "."))


def money_after(text, start, span=110):
    t = text[start:start + span]
    for m in _MONEY.finditer(t):
        v = _num(m.group(1))
        mult = (m.group(2) or "").lower()
        if mult.startswith("εκατ"):
            v *= 1e6
        elif mult.startswith("δισ"):
            v *= 1e9
        yield v


def budget_from_text(raw):
    """Ο προϋπολογισμός της πρόσκλησης (όχι το όριο ανά έργο): το πρώτο ποσό ≥ 100.000 € μετά τη λέξη «προϋπολογισμός»."""
    t = fold(raw or "")
    for m in re.finditer(r"προυπολογισμ", t):
        for v in money_after(t, m.end()):
            if v >= 100_000:
                return round(v, 2)
    return None


def fmt_eur(n):
    if n is None:
        return ""
    if n >= 1e6:
        x = n / 1e6
        s = ("%.1f" % x).rstrip("0").rstrip(".").replace(".", ",")
        return s + " εκατ. €"
    return "{:,.0f}".format(n).replace(",", ".") + " €"


_LAW = re.compile(r"(?:\bν\.|\bΝ\.|\bνόμο(?:υ|ς)?|\bΝόμο(?:υ|ς)?|\bν\.\s*)\s*(\d{3,4})\s*/\s*(20\d{2}|19\d{2})(?!\d)")


def laws_from_text(raw, limit=4):
    out, seen = [], set()
    for m in _LAW.finditer(clean(raw)):
        no, y = int(m.group(1)), int(m.group(2))
        if 100 <= no <= 9999 and (no, y) not in seen:
            seen.add((no, y))
            out.append({"no": no, "y": y})
        if len(out) >= limit:
            break
    return out


# ---------------------------------------------------------------- κατηγορίες

CAT_RULES = {
    "neoi": [r"νεων επιχειρηματι", r"νεα επιχειρηματικ", r"νεοι επιχειρηματ", r"νεες επιχειρησεις", r"νεοφυ", r"start-?up",
             r"νεων ελευθερων επαγγελματιων", r"νεων αγροτων", r"νεοι αγροτες", r"νεων γεωργων", r"νεοι γεωργοι",
             r"18\s*-\s*29", r"18 εως 29", r"νεανικ"],
    "anergoi": [r"ανεργ", r"προσληψ", r"θεσεων εργασιας", r"θεσεις εργασιας", r"κοινωφελ", r"καταρτισ", r"αγορα εργασιας",
                r"δυπα", r"εργαζομεν", r"επανενταξ", r"απασχολησ"],
    "epidomata": [r"επιδομα", r"βοηθημα", r"οπεκα", r"προνοιακ", r"αναπηρ", r"συνταξ", r"παροχη", r"παροχες", r"επισιτιστικ",
                  r"εγγυημενο εισοδημα", r"κοινωνικη αλληλεγγυη", r"voucher", r"δικαιουχ"],
    "stegasi": [r"στεγασ", r"ενοικι", r"θερμανσ", r"ενεργει", r"φωτοβολταικ", r"εξοικονομ", r"κατοικι", r"ανακαινισ"],
    "agrotes": [r"αγροτ", r"κτηνοτροφ", r"αλιε", r"αλιευτ", r"αγροδιατροφ", r"leader", r"βιολογικ", r"σχεδια βελτιωσης",
                r"μελισσοκομ", r"γεωργ"],
    "foreis": [r"\bοτα\b", r"δημοι\b", r"δημων", r"περιφερει", r"\bμκο\b", r"συνεταιρισμ", r"κοινωνικη οικονομια",
               r"νομικα προσωπα", r"φορεων"],
    "epix": [r"επιχειρ", r"\bμμε\b", r"επενδυσ", r"μεταποι", r"τουρισμ", r"αναπτυξιακος", r"κρατικες ενισχυσεις",
             r"ψηφιακ", r"καινοτομ", r"εξωστρεφ", r"ανταγωνιστικοτητα", r"δανει", r"εγγυησ", r"επιχορηγησ"],
}


CAT_RULES = {k: [fold(p) for p in v] for k, v in CAT_RULES.items()}

# λέξεις που, όταν υπάρχουν στον τίτλο, δείχνουν με σιγουριά την κατηγορία (τα LEADER/ΤΑΠΤΟΚ είναι προγράμματα της υπαίθρου)
CAT_TITLE_BOOST = {"agrotes": [fold(p) for p in (r"leader", r"ταπτοκ")]}


def classify(title, text="", default=("epix",)):
    """Μέχρι τρεις κατηγορίες, με βάση λέξεις-κλειδιά στον τίτλο (μετράει διπλά) και στο κείμενο."""
    t = fold((title or "") + " . " + (title or "") + " . " + (text or ""))
    scores = {}
    for k, pats in CAT_RULES.items():
        n = sum(len(re.findall(p, t)) for p in pats)
        if n:
            scores[k] = n
    ft = fold(title or "")
    for k, pats in CAT_TITLE_BOOST.items():
        if any(re.search(p, ft) for p in pats):
            scores[k] = scores.get(k, 0) + 4
    if not scores:
        return list(default)
    for d in default or ():
        if d in CAT_KEYS:
            scores[d] = scores.get(d, 0) + 2          # η κατηγορία της πηγής μετράει λίγο υπέρ της
    top = max(scores.values())
    keep = [k for k in scores if scores[k] >= max(1, top * 0.34)]
    keep.sort(key=lambda k: (-scores[k], CAT_KEYS.index(k)))
    return keep[:3]


# ---------------------------------------------------------------- σύνδεσμοι

_QUOTE_SAFE = "/:@!$&()*+,;=-._~%"


def safe_url(u):
    """Επιστρέφει τον σύνδεσμο ως https σε επίσημο ιστότοπο (με τα ελληνικά του κωδικοποιημένα), αλλιώς None."""
    if not u or not isinstance(u, str):
        return None
    u = u.strip()
    if len(u) > 600:
        return None
    try:
        p = urllib.parse.urlsplit(u.replace(" ", "%20"))
    except ValueError:
        return None
    if p.scheme not in ("https", "http") or not p.hostname or p.username or p.password:
        return None
    host = p.hostname.lower().rstrip(".")
    try:
        host.encode("ascii")
    except UnicodeEncodeError:
        return None
    try:
        port = p.port
    except ValueError:
        return None
    if port not in (None, 80, 443):
        return None
    if not any(host == s or host.endswith("." + s) for s in HOST_SUFFIXES):
        return None
    path = urllib.parse.quote(urllib.parse.unquote(p.path), safe=_QUOTE_SAFE)
    query = urllib.parse.quote(urllib.parse.unquote(p.query), safe="=&%+:/?-._~")
    out = urllib.parse.urlunsplit(("https", host, path or "/", query, ""))
    return out if len(out) <= 600 else None


def url_key(u):
    p = urllib.parse.urlsplit(u or "")
    return (p.hostname or "").lower().removeprefix("www.") + p.path.rstrip("/").lower()


# ---------------------------------------------------------------- εγγραφές

_ID = re.compile(r"^[a-z0-9][a-z0-9\-_.]{1,70}$")


def _links(v, n=5):
    out = []
    for x in v or []:
        if isinstance(x, dict):
            u = safe_url(x.get("u"))
            t = clean(x.get("t"), 90)
            if u and t:
                out.append({"t": t, "u": u})
    return out[:n]


def norm_item(raw):
    """Φέρνει μια εγγραφή στο σχήμα του αρχείου. Επιστρέφει None αν λείπει κάτι ουσιώδες (id, τίτλος, επίσημος σύνδεσμος)."""
    if not isinstance(raw, dict):
        return None
    iid = str(raw.get("id") or "")
    url = safe_url(raw.get("url"))
    title = clean(raw.get("title"), 220)
    kind = raw.get("kind")
    if not _ID.match(iid) or not url or not title or kind not in KINDS:
        return None
    it = {"id": iid, "title": title, "kind": kind, "url": url}
    cats = [c for c in (raw.get("cats") or []) if c in CAT_KEYS][:3]
    it["cats"] = cats or ["epix"]
    it["provider"] = clean(raw.get("provider"), 90)
    it["summary"] = clean(raw.get("summary"), 320)
    for k, n in (("who", 240), ("aid", 80), ("amount", 70), ("note", 260)):
        v = clean(raw.get(k), n)
        if v:
            it[k] = v
    for k in ("opens", "closes", "date"):
        if valid_iso(raw.get(k)):
            it[k] = raw[k]
    b = raw.get("budget")
    if isinstance(b, (int, float)) and not isinstance(b, bool) and 0 < b < 1e11:
        it["budget"] = round(float(b), 2)
    regions = [clean(x, 40) for x in (raw.get("regions") or []) if clean(x, 40)][:6]
    if regions:
        it["regions"] = regions
    for k in ("docs", "more"):
        v = _links(raw.get(k), 5 if k == "docs" else 4)
        if v:
            it[k] = v
    laws = []
    for x in raw.get("law") or []:
        if isinstance(x, dict) and isinstance(x.get("no"), int) and isinstance(x.get("y"), int) and 100 <= x["no"] <= 9999 and 1990 <= x["y"] <= 2035:
            laws.append({"no": x["no"], "y": x["y"]})
    if laws:
        it["law"] = laws[:4]
    if raw.get("hint") in HINTS:
        it["hint"] = raw["hint"]
    if it.get("opens") and it.get("closes") and _dt(it["closes"], end=True) < _dt(it["opens"]):
        # η πηγή έχει λήξη πριν από την έναρξη: δεν μαντεύουμε ποια από τις δύο είναι λάθος
        it["note"] = ("Οι ημερομηνίες στην πηγή δεν συμφωνούν (έναρξη %s, λήξη %s). Δείτε τις στην ίδια την πρόσκληση."
                      % (fmt_date(it["opens"]), fmt_date(it["closes"])))
        del it["opens"], it["closes"]
        it.pop("hint", None)
    it["source"] = clean(raw.get("source"), 30) or "?"
    it["origin"] = "curated" if raw.get("origin") == "curated" else "auto"
    for k in ("first_seen", "last_changed", "verified"):
        v = raw.get(k)
        if isinstance(v, str) and re.match(r"^\d{4}-\d\d-\d\d$", v):
            it[k] = v
    miss = raw.get("miss")
    if isinstance(miss, int) and 0 < miss < 20:
        it["miss"] = miss
    return it


def status_of(it, now):
    """open / soon / rolling / closed / ongoing / seasonal / unknown / news, στην ώρα της Ελλάδας (now: naive datetime)."""
    if it.get("kind") == "news":
        return "news"
    o, c = it.get("opens"), it.get("closes")
    if o and now < _dt(o):
        return "soon"
    if c and now > _dt(c, end=True):
        return "closed"
    if c:
        return "open"
    if o:
        return "rolling"          # άνοιξε και η πηγή δεν δίνει λήξη: ίσως ισχύει ακόμη, χρειάζεται έλεγχος στην πρόσκληση
    h = it.get("hint")
    if h == "open":
        return "rolling"          # η πηγή τη λέει ενεργή αλλά χωρίς ημερομηνίες
    if h in HINTS:
        return h
    return "ongoing" if it.get("kind") in ("program", "benefit") else "unknown"


_ORDER = {"open": 0, "soon": 1, "rolling": 2, "seasonal": 3, "ongoing": 4, "unknown": 5, "closed": 6, "news": 7}


def sort_key(it, now):
    st = status_of(it, now)
    c = it.get("closes") or "9999-12-31"
    o = it.get("opens") or "9999-12-31"
    if st == "open":
        return (0, c, it["title"])
    if st == "soon":
        return (1, o, it["title"])
    if st == "rolling":
        return (2, "", it["title"])
    if st == "news":
        return (7, "".join(reversed(it.get("date", "0000"))), it["title"])
    return (_ORDER.get(st, 5), c, it["title"])


# ---------------------------------------------------------------- σύγκριση και γεγονότα

def fingerprint(it):
    keys = ("title", "opens", "closes", "budget", "hint", "url")
    return short_hash(json.dumps([it.get(k) for k in keys], ensure_ascii=False, sort_keys=True))


def _detail_new(it):
    bits = []
    if it.get("opens"):
        bits.append("Έναρξη: " + fmt_date(it["opens"]))
    if it.get("closes"):
        bits.append("Λήξη: " + fmt_date(it["closes"]))
    if it.get("budget"):
        bits.append("Προϋπολογισμός: " + fmt_eur(it["budget"]))
    return " · ".join(bits) or it.get("provider", "")


def _event(t, it, ts, detail):
    suffix = ""
    if t == "ext":
        suffix = ":" + (it.get("closes") or "")
    elif t == "chg":
        suffix = ":" + fingerprint(it)
    return {"id": "%s:%s%s" % (t, it["id"], suffix), "t": t, "ts": ts, "item": it["id"], "title": it["title"],
            "kind": it["kind"], "cats": it["cats"], "url": it["url"], "d": cut(detail or "", 200)}


def merge(prev_items, fresh, ok_sources, today, have_prev=True, drop_after=3):
    """Ενώνει την προηγούμενη έκδοση με τα φρέσκα. Επιστρέφει (items, events).

    prev_items: λίστα εγγραφών της προηγούμενης έκδοσης (ή []). fresh: φρέσκες εγγραφές. ok_sources: τα id των πηγών που
    απάντησαν κανονικά. Μια εγγραφή που λείπει από πηγή που απάντησε χάνεται μετά από drop_after συνεχόμενα τρεξίματα· αν η
    πηγή δεν απάντησε, μένει όπως ήταν (δεν σβήνουμε τίποτα επειδή έπεσε ένας ιστότοπος)."""
    ts = today.isoformat()
    prev = {p["id"]: p for p in prev_items if isinstance(p, dict) and "id" in p}
    out, events, seen = [], [], set()
    new_news = 0
    for it in fresh:
        if it["id"] in seen:
            continue
        seen.add(it["id"])
        old = prev.get(it["id"])
        if old:
            it["first_seen"] = old.get("first_seen", ts)
            if fingerprint(old) != fingerprint(it):
                it["last_changed"] = ts
                if it["kind"] != "news":
                    o_c, n_c = old.get("closes"), it.get("closes")
                    if n_c and o_c and n_c > o_c:
                        events.append(_event("ext", it, ts, "Νέα προθεσμία: " + fmt_date(n_c)))
                    else:
                        events.append(_event("chg", it, ts, _detail_new(it)))
            else:
                it["last_changed"] = old.get("last_changed", ts)
        else:
            it["first_seen"] = it["last_changed"] = ts
            if have_prev:
                if it["kind"] == "news":
                    if new_news < 10:
                        events.append(_event("news", it, ts, it.get("date", "")))
                        new_news += 1
                else:
                    events.append(_event("new", it, ts, _detail_new(it)))
        it.pop("miss", None)
        out.append(it)
    for pid, old in prev.items():
        if pid in seen or old.get("origin") == "curated":
            continue
        if old.get("source") in ok_sources:
            miss = int(old.get("miss", 0)) + 1
            if miss >= drop_after:
                continue
            old = dict(old, miss=miss)
        out.append(old)
    # ηλικία: τα έληξαν από παλιά και οι παλιές ανακοινώσεις φεύγουν
    kept, news = [], []
    for it in out:
        if it["kind"] == "news":
            d = it.get("date") or it.get("first_seen") or ts
            if (today - datetime.date.fromisoformat(d)).days <= 45:
                news.append(it)
            continue
        c = it.get("closes")
        if c and it.get("origin") != "curated" and (today - datetime.date.fromisoformat(c[:10])).days > 60:
            continue
        kept.append(it)
    news.sort(key=lambda x: x.get("date", ""), reverse=True)
    return kept + news[:40], events


def merge_events(prev_events, new_events, today, keep_days=90, cap=300):
    by_id = {}
    for e in list(prev_events or []) + list(new_events or []):
        if isinstance(e, dict) and isinstance(e.get("id"), str) and isinstance(e.get("ts"), str):
            by_id.setdefault(e["id"], e)
    out = []
    for e in by_id.values():
        try:
            age = (today - datetime.date.fromisoformat(e["ts"])).days
        except ValueError:
            continue
        if age <= keep_days:
            out.append(e)
    out.sort(key=lambda e: (e["ts"], e["id"]), reverse=True)
    return out[:cap]


def atom(events, updated_iso, self_url, site_url, title="Νομοθεσία: ΕΣΠΑ, επιδοτήσεις και επιδόματα"):
    from xml.sax.saxutils import escape
    labels = {"new": "Νέο", "ext": "Παράταση", "chg": "Αλλαγή", "news": "Ανακοίνωση"}
    parts = ['<?xml version="1.0" encoding="utf-8"?>', '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="el">',
             "<title>%s</title>" % escape(title), '<id>tag:nomothesia.espa,2026:feed</id>', "<updated>%s</updated>" % escape(updated_iso),
             '<link rel="self" href="%s"/>' % escape(self_url, {'"': "&quot;"}), '<link href="%s"/>' % escape(site_url, {'"': "&quot;"}),
             "<author><name>Νομοθεσία ανά επάγγελμα</name></author>"]
    for e in events[:50]:
        text = "%s: %s" % (labels.get(e["t"], "Ενημέρωση"), e["title"])
        parts.append("<entry><title>%s</title><id>tag:nomothesia.espa,2026:%s</id><updated>%sT12:00:00+02:00</updated>"
                     '<link href="%s"/><summary>%s</summary></entry>' % (
                         escape(text), escape(e["id"]), escape(e["ts"]), escape(e["url"], {'"': "&quot;"}), escape(e.get("d", ""))))
    parts.append("</feed>")
    return "\n".join(parts) + "\n"
