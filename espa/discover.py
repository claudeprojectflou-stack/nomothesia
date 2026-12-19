#!/usr/bin/env python3
"""Δοκιμή των πηγών προγραμμάτων (ΕΣΠΑ, ΔΥΠΑ, ΟΠΕΚΑ κ.ά.): ανοίγει μια λίστα από λινκ και γράφει, για το καθένα,
αν απαντάει από το GitHub Actions, τι είδους σελίδα είναι (HTML, RSS/Atom, άλλο), πόσα λινκ και ημερομηνίες έχει και
ένα κομμένο δείγμα του περιεχομένου. Το δείγμα χρησιμεύει για να γράφονται οι αναγνώστες πάνω σε πραγματικές σελίδες.

Σέβεται το robots.txt (αν δεν επιτρέπει τη διαδρομή, δεν την ανοίγει) και κάνει ένα αίτημα τη φορά ανά διακομιστή.
Δεν εκτελεί τίποτα από ό,τι κατεβάζει: μόνο το διαβάζει ως κείμενο.

Usage: python3 -I espa/discover.py <out_dir> [candidates.json]
Γράφει <out_dir>/report.json και <out_dir>/samples/<id>.txt"""
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser

UA = "nomothesia-espa/1.0 (+https://github.com/claudeprojectflou-stack/nomothesia)"
TIMEOUT = 30
MAX_BYTES = 2_500_000      # διαβάζουμε το πολύ τόσο από κάθε σελίδα
SAMPLE_BYTES = 220_000     # και κρατάμε τόσο ως δείγμα
PAUSE = 1.2                # δευτερόλεπτα ανάμεσα σε αιτήματα προς τον ίδιο διακομιστή

# (id, λινκ). Όποιο δεν απαντάει καταγράφεται και δεν σταματά τίποτα.
CANDIDATES = [
    # δεύτερος γύρος: ό,τι δεν απάντησε ή δεν είχε δοκιμαστεί (ΔΥΠΑ, mitos, ΑΑΔΕ, Αναπτυξιακός, ΟΠΕΚΑ, ΕΦΚΑ)
    ("dypa1-home", "https://www1.dypa.gov.gr/"),
    ("dypa-apex", "https://dypa.gov.gr/"),
    ("dypa-apex-rss", "https://dypa.gov.gr/rss.xml"),
    ("mitos-home", "https://mitos.gov.gr/"),
    ("mitos-neoi", "https://mitos.gov.gr/index.php/ΔΔ:Ενίσχυση_της_επιχειρηματικότητας_για_ανέργους_ηλικίας_18-29_ετών"),
    ("mitos-taktiki", "https://mitos.gov.gr/index.php/ΔΔ:Τακτική_Επιδότηση_Ανεργίας"),
    ("aade-mythermansi", "https://www.aade.gr/mythermansi"),
    ("espa-apex-proc", "https://espa.gr/el/pages/Proclamations.aspx"),
    ("espa-apex-item", "https://espa.gr/el/pages/ProclamationsFS.aspx?item=6704"),
    ("ependyseis-prok", "https://ependyseis.mindev.gov.gr/el/idiotikes/prokirikseis"),
    ("ependyseis-anak", "https://ependyseis.mindev.gov.gr/el/stratigikes/anakoinoseis"),
    ("antag-programmatismos", "https://21-27.antagonistikotita.gr/programmatismos-epikeimenon-proskliseon/"),
    ("opeka-gov-feed", "https://opeka.gov.gr/feed/"),
    ("efka-deltia", "https://www.e-efka.gov.gr/el/deltia-typoy"),
    ("agro-paa", "https://www.agrotikianaptixi.gr/parembaseis-sskap-pa/agrotiki-anaptyxi/"),
]

# σελίδες λεπτομερειών που ανοίγουμε από κάθε λίστα, για να δούμε και τη δομή τους: (id λίστας) -> [(regex στο href, regex στο κείμενο, πόσες)]
FOLLOW = {
    "espa-calls": [(r"ProclamationsFS\.aspx\?item=\d+", None, 4), (r"Proclamations\.aspx\?", None, 2)],
    "espa-home": [(r"Proclamations", None, 2)],
    "opske-calls-el": [(r"/el/call/", None, 4)],
    "opske-calls-en": [(r"/en/call/", None, 2)],
    "opske-ann": [(r"/el/announcement/", None, 2)],
    "opske-calendar": [(r"/el/call/", None, 2)],
    "dypa-en-policies": [(None, r"σύνδεσμος|link", 4)],
    "dypa-policies": [(None, r"σύνδεσμος|link|Περισσότερα|Λεπτομέρειες", 4)],
    "ependyseis": [(r"/(prokiryxi|prokiryxeis|kathestota|proskliseis)", None, 3), (r"\.pdf", None, 1)],
    "antag2127-home": [(r"/20\d\d/\d\d/", None, 2)],
    "opeka-home": [(r"/20\d\d/\d\d/|/news|/nea|/epidom", None, 3)],
    "efka-home": [(None, r"επίδομα|Επίδομα|πρόγραμμα|Πρόγραμμα", 3)],
    "ependyseis-prok": [(r"prokirikseis/", None, 3)],
    "dypa1-home": [(None, r"Πρόγραμμα|πρόγραμμα|Προκήρυξη|προκήρυξη", 3)],
    "dypa-apex": [(None, r"Πρόγραμμα|πρόγραμμα|Προκήρυξη|προκήρυξη", 3)],
    "mitos-home": [(r"index.php/", r"Ενίσχυση|Επίδομα|Επιδότηση|Βοήθημα", 3)],
}
FOLLOW_TOTAL_MAX = 40       # πόσες σελίδες λεπτομερειών το πολύ σε όλο το τρέξιμο
RSS_FOLLOW = 2              # πόσους συνδέσμους «RSS» ακολουθούμε ανά σελίδα

DATE_RE = re.compile(r"\b(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d{2})\b|\b(\d{1,2})\s+(Ιανουαρίου|Φεβρουαρίου|Μαρτίου|Απριλίου|Μαΐου|Μαϊου|Ιουνίου|Ιουλίου|Αυγούστου|Σεπτεμβρίου|Οκτωβρίου|Νοεμβρίου|Δεκεμβρίου)\s+(20\d{2})\b", re.I)
BLOCK_MARKERS = ("access denied", "request blocked", "just a moment", "attention required", "captcha", "forbidden", "αποκλείστηκε",
                 "cloudflare", "incapsula", "akamai", "sucuri", "bot detection", "unusual traffic")


def decode(raw, ctype):
    m = re.search(r"charset=([\w\-]+)", ctype or "", re.I)
    cands = [m.group(1)] if m else []
    head = raw[:4000].decode("ascii", "ignore")
    m2 = re.search(r'<meta[^>]+charset=["\']?([\w\-]+)', head, re.I) or re.search(r'encoding=["\']([\w\-]+)', head, re.I)
    if m2:
        cands.append(m2.group(1))
    cands += ["utf-8", "windows-1253"]
    for c in cands:
        try:
            return raw.decode(c), c
        except (UnicodeDecodeError, LookupError):
            continue
    return raw.decode("utf-8", "replace"), "utf-8?"


_robots = {}


def robots_ok(url):
    p = urllib.parse.urlsplit(url)
    key = p.scheme + "://" + p.netloc
    if key not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        state = "ok"
        try:
            req = urllib.request.Request(key + "/robots.txt", headers={"User-Agent": UA, "Accept": "text/plain,*/*", "Accept-Encoding": "identity"})
            with urllib.request.urlopen(req, timeout=15) as r:
                rp.parse(r.read(300_000).decode("utf-8", "replace").splitlines())
        except urllib.error.HTTPError as e:
            if e.code >= 500:
                state = "robots-5xx"       # δεν ξέρουμε τι επιτρέπεται: δεν ανοίγουμε
            else:
                rp.parse([])               # 4xx: δεν υπάρχει robots.txt, επιτρέπονται όλα
        except Exception as e:  # noqa: BLE001
            state = "robots-unreachable: " + type(e).__name__
        _robots[key] = (rp, state)
    rp, state = _robots[key]
    if state != "ok":
        return False, state
    return rp.can_fetch(UA, url), "robots.txt"


def analyse(text, ctype):
    out = {}
    head = text[:3000].lstrip()
    if head[:1] in "{[":
        try:
            data = json.loads(text)
            out["kind"] = "json"
            first = data[0] if isinstance(data, list) and data else data
            out["items"] = len(data) if isinstance(data, list) else None
            out["keys"] = sorted(first.keys())[:25] if isinstance(first, dict) else []
            if isinstance(data, list) and data and isinstance(data[0], dict):
                t = data[0].get("title")
                out["first_title"] = (t.get("rendered") if isinstance(t, dict) else str(t))[:140] if t else ""
                out["first_date"] = str(data[0].get("date") or data[0].get("modified") or "")[:30]
            return out
        except ValueError:
            pass
    if re.match(r"(<\?xml[^>]*>\s*)?<(urlset|sitemapindex)\b", head, re.I):
        locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", text)
        out["kind"] = "sitemap"
        out["locs"] = len(locs)
        out["first_locs"] = locs[:8]
        out["lastmods"] = len(re.findall(r"<lastmod>", text))
        return out
    is_xml = head.startswith("<?xml") or re.match(r"<(rss|feed|rdf:RDF)\b", head, re.I)
    if is_xml and re.search(r"<(rss|feed|rdf:RDF)\b", text[:4000], re.I):
        out["kind"] = "feed"
        out["items"] = len(re.findall(r"<(item|entry)[\s>]", text, re.I))
        out["titles"] = [re.sub(r"\s+", " ", re.sub(r"<!\[CDATA\[|\]\]>|<[^>]+>", "", m)).strip()[:140] for m in re.findall(r"<title[^>]*>(.*?)</title>", text, re.S | re.I)[1:7]]
        out["dates"] = re.findall(r"<(?:pubDate|updated|published|dc:date)>([^<]+)<", text)[:5]
        return out
    out["kind"] = "html" if re.search(r"<html|<!doctype html|<body", text[:6000], re.I) else "other"
    m = re.search(r"<title[^>]*>(.*?)</title>", text, re.S | re.I)
    out["title"] = re.sub(r"\s+", " ", m.group(1)).strip()[:160] if m else ""
    low = text[:200_000].lower()
    out["blocked_hint"] = [k for k in BLOCK_MARKERS if k in low and len(text) < 60_000][:3]
    anchors = re.findall(r'<a\s[^>]*?href=["\']([^"\'#][^"\']*)["\'][^>]*>(.*?)</a>', text, re.S | re.I)
    out["links"] = len(anchors)
    long_ones = []
    for href, inner in anchors:
        t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", inner)).strip()
        if len(t) >= 28:
            long_ones.append((t[:140], href[:160]))
    out["long_anchor_count"] = len(long_ones)
    out["long_anchors"] = long_ones[:14]
    out["rss_anchors"] = [h[:200] for h, inner in anchors if re.search(r"rss|feed|atom|\.xml", h, re.I) or re.fullmatch(r"\s*RSS\s*", re.sub(r"<[^>]+>", "", inner))][:8]
    out["feeds"] = re.findall(r'<link[^>]+type=["\']application/(?:rss|atom)\+xml["\'][^>]*href=["\']([^"\']+)', text, re.I)[:6] \
        + re.findall(r'<link[^>]+href=["\']([^"\']+)["\'][^>]+type=["\']application/(?:rss|atom)\+xml', text, re.I)[:6]
    out["alternates"] = re.findall(r'<link[^>]+hreflang=["\']([\w\-]+)["\'][^>]*href=["\']([^"\']+)', text, re.I)[:6]
    out["dates_found"] = len(DATE_RE.findall(text))
    out["calls_words"] = len(re.findall(r"Πρόσκληση|Προκήρυξη|Προσκλήσεις|Προκηρύξεις", text))
    out["labels"] = {k: len(re.findall(k, text)) for k in ("Περίοδος υποβολής", "Επιχειρησιακό πρόγραμμα", "Προϋπολογισμός", "Deadlines for Submission",
                                                          "Προθεσμ", "Ημερομηνία", "Αναμένεται", "Open program", "Closed program", "Ανοιχτό", "Έχει λήξει")}
    out["generator"] = (re.findall(r'<meta[^>]+name=["\']generator["\'][^>]+content=["\']([^"\']+)', text, re.I) or [""])[0][:60]
    return out


def follow_links(cid, base, text):
    """Οι σελίδες λεπτομερειών και οι σύνδεσμοι «RSS» που αξίζει να ανοίξουμε από μια σελίδα."""
    anchors = re.findall(r'<a\s[^>]*?href=["\']([^"\'#][^"\']*)["\'][^>]*>(.*?)</a>', text, re.S | re.I)
    host = urllib.parse.urlsplit(base).netloc.lower()
    seen, picks = set(), []

    def ok(href):
        try:
            u = urllib.parse.urljoin(base, href.strip().replace("&amp;", "&"))
            p = urllib.parse.urlsplit(u)
        except ValueError:
            return None
        if p.scheme not in ("http", "https") or p.username or p.password or p.netloc.lower() != host:
            return None
        u = urllib.parse.urlunsplit((p.scheme, p.netloc, urllib.parse.quote(p.path, safe="/%:@!$&'()*+,;=~-._"), p.query, ""))
        return None if u in seen or u == base else u

    for hre, tre, n in FOLLOW.get(cid, []):
        got = 0
        for href, inner in anchors:
            if got >= n:
                break
            t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", inner)).strip()
            if (hre and not re.search(hre, href)) or (tre and not re.search(tre, t)):
                continue
            u = ok(href)
            if u:
                seen.add(u)
                picks.append(("f", u))
                got += 1
    got = 0
    for href, inner in anchors:
        if got >= RSS_FOLLOW:
            break
        if re.search(r"rss|atom|/feed", href, re.I) or re.fullmatch(r"\s*RSS\s*", re.sub(r"<[^>]+>", "", inner)):
            u = ok(href)
            if u:
                seen.add(u)
                picks.append(("r", u))
                got += 1
    return picks


def norm_url(url):
    p = urllib.parse.urlsplit(url)
    return urllib.parse.urlunsplit((p.scheme, p.netloc.encode("idna").decode("ascii"), urllib.parse.quote(p.path, safe="/:@!$&'()*+,;=-._~%"),
                                    urllib.parse.quote(p.query, safe="=&%+:/?-._~"), ""))


def fetch(cid, url):
    url = norm_url(url)
    rec = {"id": cid, "url": url, "when": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")}
    ok, why = robots_ok(url)
    rec["robots"] = why if ok else "ΑΠΑΓΟΡΕΥΕΤΑΙ (" + why + ")"
    if not ok:
        rec["status"] = "skipped"
        return rec, None
    t0 = time.time()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.5",
                                               "Accept-Language": "el,en;q=0.5", "Accept-Encoding": "identity"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            raw = r.read(MAX_BYTES + 1)
            rec.update(status=r.status, final=r.geturl()[:200], ctype=r.headers.get("Content-Type", ""), server=r.headers.get("Server", ""),
                       bytes=len(raw), truncated=len(raw) > MAX_BYTES)
    except urllib.error.HTTPError as e:
        raw = e.read(200_000) if hasattr(e, "read") else b""
        rec.update(status=e.code, ctype=e.headers.get("Content-Type", "") if e.headers else "", server=e.headers.get("Server", "") if e.headers else "", bytes=len(raw))
    except Exception as e:  # noqa: BLE001
        rec.update(status="error", error="%s: %s" % (type(e).__name__, str(e)[:160]))
        rec["seconds"] = round(time.time() - t0, 1)
        return rec, None
    rec["seconds"] = round(time.time() - t0, 1)
    text, enc = decode(raw, rec.get("ctype", ""))
    rec["encoding"] = enc
    rec["analysis"] = analyse(text, rec.get("ctype", ""))
    return rec, text


def main(argv):
    out = argv[1]
    cands = CANDIDATES
    if len(argv) > 2:
        with open(argv[2], encoding="utf-8") as f:
            cands = [tuple(x) for x in json.load(f)]
    os.makedirs(os.path.join(out, "samples"), exist_ok=True)
    report, last, followed = [], {}, 0
    queue = list(cands)
    seen_urls = {u for _, u in queue}
    while queue:
        cid, url = queue.pop(0)
        host = urllib.parse.urlsplit(url).netloc
        wait = PAUSE - (time.time() - last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        rec, text = fetch(cid, url)
        last[host] = time.time()
        report.append(rec)
        if text is not None:
            with open(os.path.join(out, "samples", cid + ".txt"), "w", encoding="utf-8") as f:
                f.write(text[:SAMPLE_BYTES])
            a = rec.get("analysis") or {}
            if a.get("kind") == "html" and rec.get("status") == 200 and "--" not in cid:
                n = 0
                for how, u in follow_links(cid, rec.get("final") or url, text):
                    if u in seen_urls or followed >= FOLLOW_TOTAL_MAX:
                        continue
                    seen_urls.add(u)
                    n += 1
                    followed += 1
                    queue.append(("%s--%s%d" % (cid, how, n), u))
        a = rec.get("analysis") or {}
        print("%-22s %-8s %-8s %7s B  %s  %s" % (cid, rec.get("status"), a.get("kind", "-"), rec.get("bytes", "-"), rec.get("robots", ""), (a.get("title") or a.get("first_title") or rec.get("error") or "")[:70]), flush=True)
    sitemaps = {k: v[0].site_maps() for k, v in _robots.items() if v[1] == "ok" and v[0].site_maps()}
    with open(os.path.join(out, "report.json"), "w", encoding="utf-8") as f:
        json.dump({"sources": report, "robots_sitemaps": sitemaps}, f, ensure_ascii=False, indent=1)
    print("ok:", sum(1 for r in report if r.get("status") == 200), "από", len(report), "· robots sitemaps:", sitemaps)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
