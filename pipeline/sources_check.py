"""Έλεγχος των λινκ του μητρώου πηγών (pipeline/sources.json): ανοίγει το καθένα και γράφει αν απαντάει.
Το αποτέλεσμα μπαίνει στη σελίδα (Ρυθμίσεις διαχειριστή → Πηγές) και, όταν κάτι δεν απαντάει, στις προειδοποιήσεις του
GitHub Actions, ώστε να φαίνεται πριν χαλάσει η ενημέρωση.

Usage: python3 -I sources_check.py <out.json> [--offline]
  --offline  δεν ανοίγει τίποτα: γράφει «δεν ελέγχθηκε» (τοπικό build χωρίς internet)
Γράφει: {"checked": "<ημερομηνία ώρα UTC>" ή null, "items": {id: {"ok": true|false|null, "code": 200, "note": "..."}}}
  ok true   απαντάει
  ok false  δεν βρέθηκε ή δεν απαντάει
  ok null   ο διακομιστής αρνείται τον αυτόματο έλεγχο (403/429): δεν σημαίνει ότι χάλασε, άνοιξέ το με το χέρι
Δεν σταματά ποτέ το build: το πολύ γράφει ότι δεν ελέγχθηκε."""
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # -I leaves the script's own folder out; srcreg.py is ours
import srcreg  # noqa: E402

UA = "nomothesia-updater/1.0 (+https://github.com/claudeprojectflou-stack/nomothesia)"
TIMEOUT = 25
OK_HEAD_FALLBACK = (400, 403, 405, 406, 501)   # servers that do not like HEAD: ask for the first byte with GET


def real_fetch(url):
    """(κωδικός HTTP, σημείωση) ή εξαίρεση OSError για πρόβλημα δικτύου."""
    last = None
    for method in ("HEAD", "GET"):
        req = urllib.request.Request(url, method=method, headers={"User-Agent": UA, "Accept": "*/*"})
        if method == "GET":
            req.add_header("Range", "bytes=0-0")
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                return r.status, ""
        except urllib.error.HTTPError as e:
            last = e.code
            if method == "HEAD" and e.code in OK_HEAD_FALLBACK:
                continue
            return e.code, ""
    return last or 0, ""


def target(s):
    """Το λινκ που ελέγχεται: μια βάση παίρνει το δείγμα της, όπως θα το έφτιαχνε το πρόγραμμα."""
    u = srcreg.clean_url(s.get("url"), base=s.get("kind") in srcreg.BASE_KINDS)
    return u + str(s.get("sample") or "") if s.get("kind") in srcreg.BASE_KINDS else u


def classify(code):
    if 200 <= code < 400:
        return True, "απαντάει"
    if code in (401, 403, 429):
        return None, "ο διακομιστής αρνείται τον αυτόματο έλεγχο (HTTP %d): άνοιξέ το με το χέρι" % code
    if code in (404, 410):
        return False, "δεν βρέθηκε (HTTP %d)" % code
    if code >= 500:
        return False, "σφάλμα στον διακομιστή (HTTP %d)" % code
    return False, "απροσδόκητη απάντηση (HTTP %d)" % code


def check_all(reg, fetch=real_fetch, sleep=time.sleep):
    items = {}
    for s in reg.get("sources", []):
        sid = s.get("id")
        try:
            u = target(s)
        except ValueError as e:
            items[sid] = {"ok": False, "code": 0, "note": str(e)}
            continue
        res = None
        for attempt in (1, 2):
            try:
                code, _ = fetch(u)
            except OSError as e:
                res = {"ok": False, "code": 0, "note": "δεν απαντάει (%s)" % (str(e) or e.__class__.__name__)[:80]}
                if attempt == 1:
                    sleep(3)
                continue
            ok, note = classify(code)
            res = {"ok": ok, "code": code, "note": note}
            if ok is not False or code in (404, 410):
                break
            if attempt == 1:
                sleep(3)
        items[sid] = res
    return items


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    out = argv[1]
    offline = "--offline" in argv
    status = {"checked": None, "items": {}}
    if not offline:
        reg = srcreg.load()
        status["items"] = check_all(reg)
        status["checked"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M")
        titles = {s.get("id"): s.get("title") or s.get("id") for s in reg.get("sources", [])}
        for sid, r in status["items"].items():
            tag = {True: "ok", None: "?", False: "ΛΑΘΟΣ"}[r["ok"]]
            print("%-9s %-14s %s" % (tag, sid, r["note"]))
            if r["ok"] is False:
                print("::warning title=Πηγή «%s» δεν απαντάει::%s — δες το pipeline/sources.json (ή Ρυθμίσεις διαχειριστή → Πηγές)" % (titles.get(sid), r["note"]))
    else:
        print("sources check: offline, δεν ελέγχθηκε τίποτα")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(status, fh, ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except Exception as e:  # noqa: BLE001  (ο έλεγχος δεν πρέπει ποτέ να σταματά το build)
        print("::warning title=Έλεγχος πηγών::δεν ολοκληρώθηκε: %s" % e)
        if len(sys.argv) > 1:
            with open(sys.argv[1], "w", encoding="utf-8") as fh:
                json.dump({"checked": None, "items": {}}, fh)
        sys.exit(0)
