#!/usr/bin/env python3
"""Ανανέωση των στοιχείων «ΕΣΠΑ και επιδόματα».

    python3 -I espa/update.py --out ΦΑΚΕΛΟΣ [--prev ΦΑΚΕΛΟΣ] [--offline] [--now 2026-12-19T12:00]

Διαβάζει τις επίσημες πηγές (adapters.SOURCES), προσθέτει τις επιμελημένες εγγραφές (curated.json), τις συγκρίνει με την
προηγούμενη έκδοση (--prev: ο φάκελος με το προηγούμενο programs.json και changes.json) και γράφει στον --out:

    programs.json   οι εγγραφές που δείχνει η εφαρμογή
    changes.json    τα γεγονότα που τροφοδοτούν τις ειδοποιήσεις (νέες προσκλήσεις, παρατάσεις, αλλαγές)
    feed.xml        το ίδιο ως Atom feed
    status.json     τι έγινε με κάθε πηγή (για έλεγχο· δεν το διαβάζει η εφαρμογή)

Με --offline δεν ανοίγει καμία σελίδα: κρατά τα προηγούμενα στοιχεία και ξαναδιαβάζει μόνο το curated.json (έτσι φτιάχνεται
το στιγμιότυπο που μπαίνει στην εφαρμογή κατά την κατασκευή). Η πρώτη πλήρης εκτέλεση δεν παράγει γεγονότα: μόνο
καταγράφει την αρχική κατάσταση, για να μην πλημμυρίσουν οι ειδοποιήσεις με ό,τι υπήρχε ήδη."""
import argparse
import datetime
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import adapters  # noqa: E402
import core  # noqa: E402
from net import Fetcher  # noqa: E402

REPO = "claudeprojectflou-stack/nomothesia"
RAW = "https://raw.githubusercontent.com/%s/espa-data/" % REPO
SITE = "https://claudeprojectflou-stack.github.io/nomothesia/"
MAX_EVENTS_PER_RUN = 30


def load_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def dump(path, obj):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


def dedupe(items):
    """Η ίδια πρόσκληση σε δύο ιστότοπους μένει μία φορά: κερδίζει η πηγή που προηγείται στη λίστα, ο σύνδεσμος της άλλης
    μπαίνει στα «περισσότερα» και ό,τι λείπει συμπληρώνεται."""
    by_title, by_url, out = {}, {}, []
    for it in items:
        tk, uk = core.title_key(it["title"]), core.url_key(it["url"])
        first = by_url.get(uk) or by_title.get(tk)
        if first is None:
            by_title[tk] = by_url[uk] = it
            out.append(it)
            continue
        if core.url_key(first["url"]) != uk:
            more = first.setdefault("more", [])
            if len(more) < 4 and not any(m["u"] == it["url"] for m in more):
                more.append({"t": "Ίδια πρόσκληση στον ιστότοπο: " + (it.get("provider") or "άλλη πηγή"), "u": it["url"]})
        for k in ("summary", "who", "aid", "budget", "opens", "closes", "law", "regions", "docs"):
            if not first.get(k) and it.get(k):
                first[k] = it[k]
    return out


def curated_items(path, prev_by_id, today):
    doc = load_json(path, {})
    out = []
    for raw in doc.get("items", []):
        it = core.norm_item(dict(raw, origin="curated", source="curated"))
        if not it:
            print("::warning::curated.json: μη έγκυρη εγγραφή %r" % (raw.get("id") if isinstance(raw, dict) else raw))
            continue
        old = prev_by_id.get(it["id"])
        it["first_seen"] = (old or {}).get("first_seen", today.isoformat())
        it["last_changed"] = (old or {}).get("last_changed", today.isoformat())
        if old and core.fingerprint(old) != core.fingerprint(it):
            it["last_changed"] = today.isoformat()
        out.append(it)
    return out


def run(out_dir, prev_dir=None, offline=False, now=None, fetch=None, sources=None):
    now = now or core.now_athens()
    today = now.date()
    os.makedirs(out_dir, exist_ok=True)
    prev = load_json(os.path.join(prev_dir, "programs.json"), {}) if prev_dir else {}
    prev_items = [i for i in prev.get("items", []) if isinstance(i, dict)]
    prev_by_id = {i["id"]: i for i in prev_items if "id" in i}
    prev_events = load_json(os.path.join(prev_dir, "changes.json"), {}).get("events", []) if prev_dir else []
    baselined = set((prev.get("meta") or {}).get("baselined") or [])

    status = {"started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "mode": "offline" if offline else "update", "sources": []}
    fresh, ok_ids, src_public = [], set(), []

    if not offline:
        fetcher = None
        if fetch is None:
            fetcher = Fetcher()
            fetch = fetcher.get
        for src in sources if sources is not None else adapters.SOURCES:
            items, st = adapters.run_source(src, fetch, now)
            good = []
            for raw in items:
                it = core.norm_item(raw)
                if it:
                    good.append(it)
            st["items"] = len(good)
            if st["ok"] and not good and src["type"] != "news":
                st["ok"] = False
                st["note"] = (st.get("note") or "") + " Δεν βρέθηκε καμία έγκυρη εγγραφή."
            status["sources"].append(st)
            if st["ok"]:
                ok_ids.add(src["id"])
                fresh.extend(good)
            src_public.append({"id": src["id"], "name": src["name"], "ok": bool(st["ok"]), "items": len(good)})
        # η ίδια πρόσκληση σε δύο πηγές μένει μία, και όταν η πρώτη πηγή δεν απάντησε τώρα (κρατάμε ό,τι είχαμε από αυτήν)
        order = {s["id"]: n for n, s in enumerate(sources if sources is not None else adapters.SOURCES)}
        carry = [i for i in prev_items if i.get("origin") != "curated" and i.get("source") not in ok_ids]
        pool = sorted(fresh + carry, key=lambda i: order.get(i.get("source"), 99))
        fresh = [i for i in dedupe(pool) if i.get("source") in ok_ids]
        checked = time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime())
    else:
        checked = prev.get("checked") or ""
        src_public = prev.get("sources") or []

    # ό,τι ήρθε από πηγή που δεν απάντησε μένει όπως ήταν (merge)· στο offline μένουν όλα
    if offline:
        auto = [i for i in prev_items if i.get("origin") != "curated"]
        events = []
    else:
        have_prev = bool(baselined)
        auto, events = core.merge([i for i in prev_items if i.get("origin") != "curated"], fresh, ok_ids, today, have_prev=have_prev)
        by_id = {i["id"]: i for i in auto}
        # γεγονότα μόνο από πηγές που είχαν ήδη καταγραφεί σε προηγούμενη εκτέλεση, και όχι για ό,τι έχει ήδη λήξει
        events = [e for e in events if (by_id.get(e["item"]) or {}).get("source") in baselined
                  and core.status_of(by_id[e["item"]], now) not in ("closed",)]
        events.sort(key=lambda e: (e["t"] != "new", e.get("d", "")))
        events = events[:MAX_EVENTS_PER_RUN]
        baselined |= ok_ids

    items = auto + curated_items(os.path.join(HERE, "curated.json"), prev_by_id, today)
    items.sort(key=lambda i: i["id"])
    all_events = core.merge_events(prev_events, events, today)

    counts = {}
    for it in items:
        counts[core.status_of(it, now)] = counts.get(core.status_of(it, now), 0) + 1
    programs = {"v": 1, "checked": checked, "today": today.isoformat(), "meta": {"baselined": sorted(baselined)},
                "sources": src_public, "items": items}
    dump(os.path.join(out_dir, "programs.json"), programs)
    dump(os.path.join(out_dir, "changes.json"), {"v": 1, "events": all_events})
    with open(os.path.join(out_dir, "feed.xml"), "w", encoding="utf-8", newline="\n") as f:
        f.write(core.atom(all_events, (checked or now.strftime("%Y-%m-%dT%H:%MZ")), RAW + "feed.xml", SITE))
    status["counts"] = counts
    status["items"] = len(items)
    status["events_new"] = len(events)
    dump(os.path.join(out_dir, "status.json"), status)
    return status


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--prev")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--now", help="ώρα Ελλάδας, π.χ. 2026-12-19T12:00 (για δοκιμές)")
    a = ap.parse_args(argv)
    now = datetime.datetime.fromisoformat(a.now) if a.now else None
    st = run(a.out, a.prev, a.offline, now)
    print("::group::Πηγές")
    for s in st["sources"]:
        print("%-8s %-3s %3d  %s" % (s["id"], "ok" if s["ok"] else "ΣΦΑΛΜΑ", s["items"], s.get("note", "")))
        for w in s.get("warnings", []):
            print("    ! " + w)
    print("::endgroup::")
    print("εγγραφές: %d · νέα γεγονότα: %d · %s" % (st["items"], st["events_new"], json.dumps(st["counts"], ensure_ascii=False)))
    if st["sources"] and not any(s["ok"] for s in st["sources"]):
        print("::error::Καμία πηγή δεν απάντησε")
        return 1
    bad = [s["id"] for s in st["sources"] if not s["ok"]]
    if bad:
        print("::warning::Πηγές με πρόβλημα: " + ", ".join(bad))
    return 0


if __name__ == "__main__":
    sys.exit(main())
