"""Λήψη σελίδων για τα προγράμματα ΕΣΠΑ: ευγενικά και χωρίς εκτέλεση οτιδήποτε κατεβάζει.

Ένα αίτημα τη φορά ανά διακομιστή, με παύση ανάμεσά τους· σεβασμός στο robots.txt· όριο στο μέγεθος· ο σύνδεσμος στον οποίο
καταλήγουμε μετά από ανακατεύθυνση πρέπει κι αυτός να είναι επίσημος ιστότοπος (core.safe_url)."""
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser

import core

UA = "nomothesia-espa/1.0 (+https://github.com/claudeprojectflou-stack/nomothesia)"


class FetchError(Exception):
    def __init__(self, reason, status=None):
        super().__init__(reason)
        self.reason = reason
        self.status = status


def decode(raw, ctype=""):
    m = re.search(r"charset=([\w\-]+)", ctype or "", re.I)
    cands = [m.group(1)] if m else []
    head = raw[:4000].decode("ascii", "ignore")
    m2 = re.search(r'<meta[^>]+charset=["\']?([\w\-]+)', head, re.I) or re.search(r'encoding=["\']([\w\-]+)', head, re.I)
    if m2:
        cands.append(m2.group(1))
    cands += ["utf-8", "windows-1253"]
    for c in cands:
        try:
            return raw.decode(c)
        except (UnicodeDecodeError, LookupError):
            continue
    return raw.decode("utf-8", "replace")


class Fetcher:
    def __init__(self, pause=1.2, timeout=30, max_bytes=3_000_000):
        self.pause, self.timeout, self.max_bytes = pause, timeout, max_bytes
        self._last = {}
        self._robots = {}

    def _wait(self, host):
        gap = self._last.get(host, 0) + self.pause - time.time()
        if gap > 0:
            time.sleep(gap)
        self._last[host] = time.time()

    def _allowed(self, url):
        p = urllib.parse.urlsplit(url)
        key = p.scheme + "://" + p.netloc
        if key not in self._robots:
            rp = urllib.robotparser.RobotFileParser()
            state = "ok"
            self._wait(p.netloc)
            try:
                req = urllib.request.Request(key + "/robots.txt", headers={"User-Agent": UA, "Accept": "text/plain,*/*", "Accept-Encoding": "identity"})
                with urllib.request.urlopen(req, timeout=15) as r:
                    rp.parse(r.read(300_000).decode("utf-8", "replace").splitlines())
            except urllib.error.HTTPError as e:
                if e.code >= 500:
                    state = "robots-5xx"
                else:
                    rp.parse([])
            except Exception as e:  # noqa: BLE001
                state = "robots-unreachable: " + type(e).__name__
            self._robots[key] = (rp, state)
        rp, state = self._robots[key]
        if state != "ok":
            raise FetchError(state)
        if not rp.can_fetch(UA, url):
            raise FetchError("robots.txt δεν το επιτρέπει")

    def get(self, url, accept="text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.5"):
        url = core.safe_url(url)
        if not url:
            raise FetchError("ο σύνδεσμος δεν είναι επίσημος ιστότοπος")
        self._allowed(url)
        self._wait(urllib.parse.urlsplit(url).netloc)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept, "Accept-Language": "el,en;q=0.5", "Accept-Encoding": "identity"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                raw = r.read(self.max_bytes + 1)
                final = r.geturl()
                ctype = r.headers.get("Content-Type", "")
                status = r.status
        except urllib.error.HTTPError as e:
            raise FetchError("HTTP %s" % e.code, e.code)
        except Exception as e:  # noqa: BLE001
            raise FetchError("%s: %s" % (type(e).__name__, str(e)[:120]))
        if len(raw) > self.max_bytes:
            raise FetchError("η σελίδα είναι πολύ μεγάλη")
        if not core.safe_url(final):
            raise FetchError("ανακατεύθυνση σε μη επίσημο ιστότοπο")
        return status, decode(raw, ctype)
