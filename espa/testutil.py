"""Βοηθήματα για τις δοκιμές: ψεύτικη λήψη σελίδων από τα αρχεία του φακέλου fixtures (αποσπάσματα πραγματικών σελίδων)."""
import datetime
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from net import FetchError  # noqa: E402

FIX = os.path.join(HERE, "fixtures")
NOW = datetime.datetime(2026, 12, 19, 12, 0)


def fixture(name):
    with open(os.path.join(FIX, name), encoding="utf-8") as f:
        return f.read()


def default_routes():
    """url -> αρχείο (ή FetchError). Οι σελίδες προσκλήσεων που δεν έχουμε ως δείγμα απαντούν 404."""
    cal = fixture("opske_calendar.html")
    return {
        "https://opske.gr/el/calendar": cal,
        "https://21-27.antagonistikotita.gr/wp-json/wp/v2/posts?per_page=40&_fields=id,date,link,title,excerpt,content,class_list": fixture("antag_posts.json"),
        "https://opeka.gov.gr/wp-json/wp/v2/posts?per_page=20&_fields=id,date,link,title,excerpt": FetchError("HTTP 404", 404),
        "https://opeka.gov.gr/feed/": fixture("opeka_feed.xml"),
        "https://www.mindev.gov.gr/feed/": fixture("mindev_feed.xml"),
        "https://minscfa.gov.gr/feed/": fixture("minscfa_feed.xml"),
        "https://agrotikianaptixi.gr/feed/": fixture("agro_feed.xml"),
    }


def call_pages():
    """Οι δύο σελίδες προσκλήσεων που έχουμε ως δείγμα, με βάση το slug του συνδέσμου του ημερολογίου."""
    import adapters
    out = {}
    for ev in adapters.parse_calendar(fixture("opske_calendar.html")):
        t = ev["title"]
        if "AI SKILLS" in t:
            out["https://opske.gr" + ev["url"]] = fixture("opske_call_ai_skills.html")
        elif "Ενδυνάμωση γυναικών" in t:
            out["https://opske.gr" + ev["url"]] = fixture("opske_call_women.html")
    return out


def make_fetch(routes=None, log=None):
    r = dict(default_routes())
    r.update(call_pages())
    r.update(routes or {})

    def fetch(url):
        if log is not None:
            log.append(url)
        v = r.get(url)
        if v is None:
            raise FetchError("HTTP 404", 404)
        if isinstance(v, Exception):
            raise v
        return 200, v
    return fetch
