"""Αναγνώστες των πηγών: μετατρέπουν τη σελίδα ή το feed ενός επίσημου ιστότοπου σε εγγραφές προγραμμάτων.

Κάθε αναγνώστης παίρνει την πηγή (ένα στοιχείο της SOURCES), μια συνάρτηση fetch(url) -> (status, text) και την τωρινή ώρα
της Ελλάδας, και επιστρέφει λίστα εγγραφών (πριν από core.norm_item). Οτιδήποτε διαβάζεται είναι κείμενο: καθαρίζεται με
core.clean και δεν εκτελείται ποτέ. Αν μια πηγή αλλάξει σελίδα και ο αναγνώστης δεν βρει τίποτα, η πηγή αναφέρεται ως
προβληματική (status.json) αντί να δώσει άδεια λίστα που θα έσβηνε τις προηγούμενες εγγραφές."""
import datetime
import json
import re
import xml.etree.ElementTree as ET

import core
from net import FetchError

# Σειρά σημασίας: ό,τι έρχεται πρώτο κερδίζει όταν η ίδια πρόσκληση υπάρχει σε δύο πηγές.
SOURCES = [
    dict(id="opske", name="ΟΠΣΚΕ: προσκλήσεις κρατικών ενισχύσεων (ΕΣΠΑ)", type="opske", url="https://opske.gr/el/calendar",
         provider="ΟΠΣΚΕ", cats=["epix"]),
    dict(id="antag", name="Πρόγραμμα «Ανταγωνιστικότητα» 2021-2027", type="wp_antag",
         url="https://21-27.antagonistikotita.gr/wp-json/wp/v2/posts?per_page=40&_fields=id,date,link,title,excerpt,content,class_list",
         provider="Πρόγραμμα «Ανταγωνιστικότητα»", cats=["epix"]),
    dict(id="opeka", name="ΟΠΕΚΑ: ανακοινώσεις", type="news", provider="ΟΠΕΚΑ", cats=["epidomata"], max=15,
         feeds=[("wp", "https://opeka.gov.gr/wp-json/wp/v2/posts?per_page=20&_fields=id,date,link,title,excerpt"),
                ("rss", "https://opeka.gov.gr/feed/")]),
    dict(id="mindev", name="Υπουργείο Ανάπτυξης: ανακοινώσεις", type="news", provider="Υπουργείο Ανάπτυξης", cats=["epix"], max=10,
         match=r"προσκληση|προκηρυξ|επιδοτ|χρηματοδοτ|αναπτυξιακ|κρατικ\w+ ενισχυσ|voucher|κινητρ|πλατφορμα υποβολ|ανοιγει|προγραμμα ενισχυσ|εσπα",
         feeds=[("rss", "https://www.mindev.gov.gr/feed/")]),
    dict(id="minscfa", name="Υπουργείο Κοινωνικής Συνοχής: ανακοινώσεις", type="news", provider="Υπουργείο Κοινωνικής Συνοχής και Οικογένειας",
         cats=["epidomata"], max=8, match=r"επισιτιστ|επιδομα|voucher|προσκληση|προγραμμα|παροχ",
         feeds=[("rss", "https://minscfa.gov.gr/feed/")]),
    dict(id="agro", name="Αγροτική Ανάπτυξη: ανακοινώσεις", type="news", provider="Υπουργείο Αγροτικής Ανάπτυξης", cats=["agrotes"], max=8,
         match=r"προκηρυξ|προσκληση|σχεδια βελτιωσ|νεων γεωργων|νεοι γεωργοι|νεων αγροτων|ενιαια αιτηση|πληρωμ|ενισχυσ|αιτησ",
         feeds=[("rss", "https://agrotikianaptixi.gr/feed/")]),
]


# ---------------------------------------------------------------- ΟΠΣΚΕ

def parse_calendar(page):
    """Τα γεγονότα του ημερολογίου προσκλήσεων: η σελίδα τα έχει μέσα στο JSON των ρυθμίσεων του Drupal (FullCalendar)."""
    m = re.search(r'<script[^>]+data-drupal-selector="drupal-settings-json"[^>]*>(.*?)</script>', page, re.S)
    if not m:
        raise ValueError("το ημερολόγιο δεν έχει πια τα δεδομένα του")
    settings = json.loads(m.group(1))
    fc = settings["fullCalendarView"]
    fc = fc[0] if isinstance(fc, list) else fc
    opts = json.loads(fc["calendar_options"]) if isinstance(fc["calendar_options"], str) else fc["calendar_options"]
    return [e for e in opts["events"] if isinstance(e, dict)]


def _h4_sections(page):
    parts = re.split(r"(?is)<h4[^>]*>(.*?)</h4>", page)
    secs = {}
    for i in range(1, len(parts) - 1, 2):
        secs.setdefault(core.fold(core.clean(parts[i])), parts[i + 1])
    return secs


def _sec(secs, label):
    pf = core.fold(label)
    for k, v in secs.items():
        if k.startswith(pf):
            return v
    return ""


def _li(body, limit=80):
    return [x for x in (core.clean(t, limit) for t in re.findall(r"(?is)<li[^>]*>(.*?)</li>", body)) if x]


def parse_opske_call(page, base="https://opske.gr"):
    secs = _h4_sections(page)
    out = {}
    summary = core.clean(_sec(secs, "Περίληψη"), 1200)
    fund = core.clean(_sec(secs, "Τι χρηματοδοτείται"), 600)
    who = core.clean(_sec(secs, "Σε ποιους απευθύνεται"), 600)
    regime = core.clean(_sec(secs, "Καθεστώς Ενίσχυσης"), 400)
    out["summary"] = summary or fund
    out["who"] = who
    out["text"] = " ".join(x for x in (summary, fund, who, regime, core.clean(_sec(secs, "Προϋπολογισμός"), 500)) if x)
    window = core.find_dates(core.fold(core.clean(_sec(secs, "Προθεσμίες Υποβολής"))))
    if window:
        out["opens"] = window[0][0]
        if len(window) > 1:
            out["closes"] = window[1][0]
    bud = core.clean(_sec(secs, "Προϋπολογισμός Προγράμματος"))
    m = re.search(r"(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*€", bud)
    if m:
        out["budget"] = core._num(m.group(1))
    elif core.budget_from_text(out["text"]):
        out["budget"] = core.budget_from_text(out["text"])
    out["aid"] = ", ".join(_li(_sec(secs, "Είδος Ενίσχυσης"), 60))[:80]
    out["regions"] = _li(_sec(secs, "Περιοχές Εφαρμογής"), 40)
    docs = []
    for href, label in re.findall(r'(?is)<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', _sec(secs, "Έγγραφα Πρόσκλησης")):
        href = href.strip()
        if href.startswith("/"):
            href = base + href
        u = core.safe_url(href)
        t = core.clean(label, 90)
        if u and t and core.url_key(u).startswith("opske.gr/sites/"):
            docs.append({"t": t, "u": u})
    out["docs"] = docs[:4]
    m = re.search(r"Πρόγραμμα(?:τος)?\s*[«\"“]([^»\"”]{3,70})[»\"”]", out["text"])
    if m:
        out["program"] = core.clean(m.group(1), 70)
    return out


def opske_items(src, fetch, now, notes):
    _, page = fetch(src["url"])
    events = parse_calendar(page)
    today = now.date().isoformat()
    cutoff = (now.date() - datetime.timedelta(days=45)).isoformat()
    cutoff_odd = (now.date() - datetime.timedelta(days=120)).isoformat()
    items, details = [], 0
    for e in events:
        try:
            eid = str(int(e.get("eid")))
        except (TypeError, ValueError):
            continue
        start, end = str(e.get("start") or "")[:16], str(e.get("end") or "")[:16]
        if not core.valid_iso(start) or start[:4] < "2015":
            continue
        end = end if core.valid_iso(end) else None
        inconsistent = bool(end and end < start)       # λήξη πριν από την έναρξη: δεν ξέρουμε ποιο είναι το λάθος
        if end and not inconsistent and end[:10] < cutoff:
            continue                                  # έληξε από καιρό
        if inconsistent and max(start, end)[:10] < cutoff_odd:
            continue                                  # αντιφατικές ημερομηνίες και στις δύο παλιές: σχεδόν σίγουρα έληξε
        title = core.clean(e.get("title"), 220)
        url = core.safe_url("https://opske.gr" + str(e.get("url") or ""))
        if not title or not url:
            continue
        it = dict(id="opske-" + eid, title=title, kind="call", url=url, opens=start, source=src["id"], origin="auto", provider=src["provider"])
        if end:
            it["closes"] = end
        text = title
        if (not end or inconsistent or end[:10] >= today) and details < 40:
            try:
                _, dpage = fetch(url)
                d = parse_opske_call(dpage)
                details += 1
                for k in ("summary", "who", "aid", "regions", "docs", "budget"):
                    if d.get(k):
                        it[k] = d[k]
                # οι ημερομηνίες του ημερολογίου είναι αυτές που βλέπει ο χρήστης· της σελίδας μόνο αν λείπουν ή αν η πηγή αντιφάσκει
                if not end and d.get("closes"):
                    it["closes"] = d["closes"]
                if inconsistent and d.get("opens") and d.get("closes") and d["closes"] >= d["opens"]:
                    it["opens"], it["closes"] = d["opens"], d["closes"]
                if d.get("program"):
                    it["provider"] = "Πρόγραμμα «%s»" % d["program"]
                text = d.get("text", title)
                it["law"] = core.laws_from_text(text)
            except (FetchError, ValueError) as ex:
                notes.append("%s: %s" % (url, ex))
        it["cats"] = core.classify(title, text, src["cats"])
        items.append(it)
    if not items:
        raise ValueError("το ημερολόγιο δεν έδωσε καμία πρόσκληση")
    return items


# ---------------------------------------------------------------- WordPress και RSS

def _wp_posts(text):
    data = json.loads(text)
    if not isinstance(data, list):
        raise ValueError("η απάντηση του WordPress δεν είναι λίστα")
    return [p for p in data if isinstance(p, dict)]


def _news(src, title, link, date, text):
    link = core.safe_url(link)
    title = core.clean(title, 220)
    if not link or not title:
        return None
    return dict(id="%s-%s" % (src["id"], core.short_hash(link)), title=title, kind="news", url=link, date=date, source=src["id"], origin="auto",
                provider=src["provider"], summary=core.clean(text, 300), cats=core.classify(title, text, src["cats"]))


def wp_news(src, text, now):
    out = []
    for p in _wp_posts(text):
        d = str(p.get("date") or "")[:10]
        if not core.valid_iso(d):
            continue
        it = _news(src, (p.get("title") or {}).get("rendered"), p.get("link"), d, (p.get("excerpt") or {}).get("rendered"))
        if it:
            out.append(it)
    return out


def antag_calls(src, text, now):
    """Ενεργές προσκλήσεις του Προγράμματος «Ανταγωνιστικότητα»: οι αναρτήσεις με την κατηγορία «ενεργές προσκλήσεις»."""
    out = []
    posts = _wp_posts(text)
    if posts and not any("class_list" in p for p in posts):
        raise ValueError("οι αναρτήσεις δεν έχουν πια κατηγορίες (class_list)")
    for p in posts:
        classes = [c for c in (p.get("class_list") or []) if isinstance(c, str)]
        active = "category-energes-proskliseis" in classes or any(c.startswith("actionstatus-energi") for c in classes)
        if not active:
            continue
        title = core.clean((p.get("title") or {}).get("rendered"), 220)
        link = core.safe_url(p.get("link"))
        body = core.clean((p.get("content") or {}).get("rendered"))
        exc = core.clean((p.get("excerpt") or {}).get("rendered"), 320)
        if not title or not link or not isinstance(p.get("id"), int):
            continue
        it = dict(id="antag-%d" % p["id"], title=title, kind="call", url=link, source=src["id"], origin="auto", provider=src["provider"],
                  summary=exc or core.cut(body, 300), hint="open", law=core.laws_from_text(body))
        o, c = core.window_from_text(body)
        if o:
            it["opens"] = o
        if c:
            it["closes"] = c
        b = core.budget_from_text(body)
        if b:
            it["budget"] = b
        it["cats"] = core.classify(title, body, src["cats"])
        out.append(it)
    return out


def _declare_prefixes(text):
    """Μερικά feeds (π.χ. του Υπουργείου Κοινωνικής Συνοχής) χρησιμοποιούν πρόθεμα που δεν δηλώνουν: το δηλώνουμε εμείς."""
    used = set(re.findall(r"</?([A-Za-z_][\w.\-]*):[A-Za-z_]", text))
    declared = set(re.findall(r"xmlns:([A-Za-z_][\w.\-]*)\s*=", text))
    missing = sorted(used - declared - {"xml", "xmlns"})
    if not missing:
        return text
    decl = " ".join('xmlns:%s="urn:undeclared:%s"' % (p, p) for p in missing)
    return re.sub(r"<(rss|feed|rdf:RDF)\b", lambda m: m.group(0) + " " + decl, text, count=1)


def parse_feed(text):
    """RSS 2.0 ή Atom: [{title, link, date, text}]. Απορρίπτει έγγραφα με ορισμούς οντοτήτων (<!ENTITY)."""
    if re.search(r"<!ENTITY|<!DOCTYPE[^>]*\[", text, re.I):
        raise ValueError("το feed έχει ορισμούς οντοτήτων")
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        root = ET.fromstring(_declare_prefixes(text))
    out = []

    def local(el):
        return el.tag.rsplit("}", 1)[-1]

    for el in root.iter():
        if local(el) not in ("item", "entry"):
            continue
        f = {}
        for ch in el:
            n = local(ch)
            if n == "link":
                f.setdefault("link", (ch.get("href") or ch.text or "").strip())
            elif n in ("title", "pubDate", "published", "updated", "description", "summary", "encoded", "content"):
                f.setdefault(n, ch.text or "")
        date = None
        if f.get("pubDate"):
            date = core.rfc822_date(f["pubDate"])
        for k in ("published", "updated"):
            if not date and f.get(k):
                date = core.iso_utc_date(f[k])
        out.append(dict(title=f.get("title", ""), link=f.get("link", ""), date=date,
                        text=f.get("description") or f.get("summary") or f.get("encoded") or f.get("content") or ""))
    return out


def rss_news(src, text, now):
    out = []
    for f in parse_feed(text):
        if not f["date"]:
            continue
        it = _news(src, f["title"], f["link"], f["date"], f["text"])
        if it:
            out.append(it)
    return out


def news_items(src, fetch, now, notes):
    last = None
    for fmt, url in src["feeds"]:
        try:
            _, text = fetch(url)
            items = wp_news(src, text, now) if fmt == "wp" else rss_news(src, text, now)
            if items:
                break
            last = "καμία ανάρτηση στο " + url
        except (FetchError, ValueError, ET.ParseError) as ex:
            last = "%s: %s" % (url, ex)
            notes.append(last)
    else:
        raise ValueError(last or "καμία πηγή δεν απάντησε")
    if src.get("match"):
        rx = re.compile(core.fold(src["match"]))
        items = [i for i in items if rx.search(core.fold(i["title"]))]
    items.sort(key=lambda i: i["date"], reverse=True)
    return items[:src.get("max", 10)]


# ---------------------------------------------------------------- εκτέλεση μιας πηγής

def run_source(src, fetch, now):
    """(εγγραφές, κατάσταση). Μια πηγή που αποτυγχάνει δεν σταματά τις άλλες· η αιτία γράφεται στην κατάσταση."""
    import time
    t0 = time.time()
    notes = []
    st = {"id": src["id"], "name": src["name"], "ok": False, "items": 0, "note": ""}
    try:
        if src["type"] == "opske":
            items = opske_items(src, fetch, now, notes)
        elif src["type"] == "wp_antag":
            _, text = fetch(src["url"])
            items = antag_calls(src, text, now)
        elif src["type"] == "news":
            items = news_items(src, fetch, now, notes)
        else:
            raise ValueError("άγνωστος τύπος πηγής")
        st["ok"] = True
        st["items"] = len(items)
    except FetchError as ex:
        items = []
        st["note"] = str(ex)
        st["http"] = ex.status
    except (ValueError, KeyError, TypeError, ET.ParseError, json.JSONDecodeError) as ex:
        items = []
        st["note"] = "%s: %s" % (type(ex).__name__, str(ex)[:160])
    if notes:
        st["warnings"] = notes[:6]
    st["ms"] = int((time.time() - t0) * 1000)
    return items, st
