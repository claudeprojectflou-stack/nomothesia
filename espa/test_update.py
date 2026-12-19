import datetime
import json
import os
import re
import shutil
import tempfile
import unittest
import xml.etree.ElementTree as ET

import testutil
import adapters
import core
import update
from net import FetchError

NOW = testutil.NOW
CAL = "https://opske.gr/el/calendar"
ANTAG = "https://21-27.antagonistikotita.gr/wp-json/wp/v2/posts?per_page=40&_fields=id,date,link,title,excerpt,content,class_list"


def calendar_with(add=(), edit=None):
    """Το ημερολόγιο του δείγματος, με επιπλέον ή αλλαγμένα γεγονότα."""
    page = testutil.fixture("opske_calendar.html")
    m = re.search(r'(<script[^>]+data-drupal-selector="drupal-settings-json"[^>]*>)(.*?)(</script>)', page, re.S)
    settings = json.loads(m.group(2))
    fc = settings["fullCalendarView"][0]
    opts = json.loads(fc["calendar_options"])
    opts["events"] = opts["events"] + [dict(e) for e in add]
    if edit:
        for e in opts["events"]:
            edit(e)
    fc["calendar_options"] = json.dumps(opts, ensure_ascii=False)
    return page[:m.start(2)] + json.dumps(settings, ensure_ascii=False) + page[m.end(2):]


def new_event(eid=999, title="Νέα πρόσκληση επιδότησης ψηφιακού μετασχηματισμού", start="2026-12-20T13:00:00", end="2027-03-01T15:00:00"):
    return {"title": title, "id": str(eid), "eid": str(eid), "url": "/el/call/nea-prosklisi-%d" % eid, "des": "", "start": start, "end": end}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="espa-test-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)

    def run_update(self, name, prev=None, routes=None, now=NOW, offline=False, sources=None):
        out = os.path.join(self.tmp, name)
        st = update.run(out, os.path.join(self.tmp, prev) if prev else None, offline, now, testutil.make_fetch(routes), sources)
        return out, st

    def read(self, out, name):
        with open(os.path.join(out, name), encoding="utf-8") as f:
            return json.load(f)


class FirstRun(Base):
    def test_baseline_makes_files_but_no_events(self):
        out, st = self.run_update("a")
        for n in ("programs.json", "changes.json", "feed.xml", "status.json"):
            self.assertTrue(os.path.exists(os.path.join(out, n)), n)
        self.assertEqual(self.read(out, "changes.json")["events"], [])
        p = self.read(out, "programs.json")
        self.assertEqual(p["v"], 1)
        self.assertEqual(p["today"], "2026-12-19")
        self.assertEqual(sorted(p["meta"]["baselined"]), sorted(s["id"] for s in adapters.SOURCES))
        self.assertGreater(len(p["items"]), 20)
        ET.parse(os.path.join(out, "feed.xml"))

    def test_every_item_is_valid_and_safe(self):
        out, _ = self.run_update("a")
        ids = set()
        for it in self.read(out, "programs.json")["items"]:
            self.assertEqual(core.norm_item(dict(it)), {k: v for k, v in it.items()}, it["id"])
            self.assertNotIn(it["id"], ids)
            ids.add(it["id"])
            self.assertTrue(it["url"].startswith("https://"))
            for k in ("title", "summary", "provider"):
                self.assertNotRegex(it.get(k, ""), r"[<>]", (it["id"], k))
            for cat in it["cats"]:
                self.assertIn(cat, core.CAT_KEYS)

    def test_same_call_on_two_sites_appears_once(self):
        out, _ = self.run_update("a")
        items = [i for i in self.read(out, "programs.json")["items"] if "AI SKILLS" in i["title"]]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["source"], "opske")
        self.assertTrue(any("antagonistikotita.gr" in m["u"] for m in items[0].get("more", [])))

    def test_tepix_comes_only_from_the_programme_site(self):
        out, _ = self.run_update("a")
        t = [i for i in self.read(out, "programs.json")["items"] if "ΤΕΠΙΧ" in i["title"]]
        self.assertEqual([i["source"] for i in t], ["antag"])

    def test_status_counts_and_curated_items_present(self):
        out, st = self.run_update("a")
        self.assertGreaterEqual(st["counts"].get("open", 0), 2)
        self.assertGreaterEqual(st["counts"].get("ongoing", 0), 5)
        curated = [i for i in self.read(out, "programs.json")["items"] if i["origin"] == "curated"]
        self.assertGreaterEqual(len(curated), 15)


class SecondRun(Base):
    def test_unchanged_sources_make_no_events(self):
        a, _ = self.run_update("a")
        b, st = self.run_update("b", prev="a")
        self.assertEqual(st["events_new"], 0)
        self.assertEqual(self.read(b, "changes.json")["events"], [])

    def test_new_call_makes_one_event(self):
        a, _ = self.run_update("a")
        b, st = self.run_update("b", prev="a", routes={CAL: calendar_with([new_event()])}, now=NOW + datetime.timedelta(hours=8))
        ev = self.read(b, "changes.json")["events"]
        self.assertEqual([(e["t"], e["item"]) for e in ev], [("new", "opske-999")])
        self.assertIn("ψηφιακού μετασχηματισμού", ev[0]["title"])
        self.assertIn("Έναρξη: 20/12/2026 13:00", ev[0]["d"])
        # τρίτη εκτέλεση χωρίς αλλαγή: ίδιο γεγονός, κανένα νέο
        c, st3 = self.run_update("c", prev="b", routes={CAL: calendar_with([new_event()])}, now=NOW + datetime.timedelta(hours=20))
        self.assertEqual(st3["events_new"], 0)
        self.assertEqual([e["id"] for e in self.read(c, "changes.json")["events"]], [e["id"] for e in ev])
        self.assertIn("opske-999", open(os.path.join(c, "feed.xml"), encoding="utf-8").read())

    def test_extension_makes_an_event(self):
        a, _ = self.run_update("a", routes={CAL: calendar_with([new_event()])})

        def extend(e):
            if e["eid"] == "999":
                e["end"] = "2027-04-15T15:00:00"
        b, _ = self.run_update("b", prev="a", routes={CAL: calendar_with([new_event()], edit=extend)})
        ev = self.read(b, "changes.json")["events"]
        self.assertEqual([e["t"] for e in ev], ["ext"])
        self.assertIn("15/04/2027", ev[0]["d"])

    def test_closed_call_makes_no_event(self):
        a, _ = self.run_update("a")
        old = new_event(998, "Παλιά πρόσκληση που έκλεισε", "2026-11-01T13:00:00", "2026-12-10T15:00:00")
        b, st = self.run_update("b", prev="a", routes={CAL: calendar_with([old])})
        self.assertEqual(self.read(b, "changes.json")["events"], [])

    def test_failed_source_keeps_items_and_is_reported(self):
        a, _ = self.run_update("a")
        n = len(self.read(a, "programs.json")["items"])
        b, st = self.run_update("b", prev="a", routes={CAL: FetchError("HTTP 403", 403)})
        p = self.read(b, "programs.json")
        self.assertEqual(len(p["items"]), n)
        s = {x["id"]: x for x in p["sources"]}
        self.assertFalse(s["opske"]["ok"])
        self.assertTrue(s["antag"]["ok"])
        self.assertEqual(self.read(b, "changes.json")["events"], [])
        self.assertTrue(any(not x["ok"] for x in st["sources"]))

    def test_fallback_source_returning_does_not_flood(self):
        # η πηγή opske αποτυγχάνει στην πρώτη εκτέλεση· όταν επιστρέψει δεν γίνονται δεκάδες «νέα» γεγονότα
        a, _ = self.run_update("a", routes={CAL: FetchError("HTTP 503", 503)})
        self.assertNotIn("opske", self.read(a, "programs.json")["meta"]["baselined"])
        b, st = self.run_update("b", prev="a")
        self.assertEqual(self.read(b, "changes.json")["events"], [])
        self.assertIn("opske", self.read(b, "programs.json")["meta"]["baselined"])
        c, st = self.run_update("c", prev="b", routes={CAL: calendar_with([new_event()])})
        self.assertEqual([e["item"] for e in self.read(c, "changes.json")["events"]], ["opske-999"])

    def test_event_flood_is_capped(self):
        a, _ = self.run_update("a")
        many = [new_event(1000 + n, "Πρόσκληση νούμερο %d επιδότησης" % n) for n in range(60)]
        b, st = self.run_update("b", prev="a", routes={CAL: calendar_with(many)})
        self.assertLessEqual(len(self.read(b, "changes.json")["events"]), update.MAX_EVENTS_PER_RUN)

    def test_dedupe_survives_the_first_source_being_down(self):
        a, _ = self.run_update("a")
        b, _ = self.run_update("b", prev="a", routes={CAL: FetchError("HTTP 500", 500)})
        items = [i for i in self.read(b, "programs.json")["items"] if "AI SKILLS" in i["title"]]
        self.assertEqual(len(items), 1)


class Offline(Base):
    def test_offline_keeps_previous_data_and_curated(self):
        a, _ = self.run_update("a")
        b, st = self.run_update("b", prev="a", offline=True)
        pa, pb = self.read(a, "programs.json"), self.read(b, "programs.json")
        self.assertEqual(sorted(i["id"] for i in pa["items"]), sorted(i["id"] for i in pb["items"]))
        self.assertEqual(pa["checked"], pb["checked"])
        self.assertEqual(self.read(b, "changes.json")["events"], [])

    def test_offline_without_previous_is_curated_only(self):
        out, st = self.run_update("a", offline=True)
        p = self.read(out, "programs.json")
        self.assertTrue(p["items"])
        self.assertTrue(all(i["origin"] == "curated" for i in p["items"]))

    def test_offline_never_fetches(self):
        log = []
        update.run(os.path.join(self.tmp, "x"), None, True, NOW, testutil.make_fetch(log=log))
        self.assertEqual(log, [])


class Curated(unittest.TestCase):
    def test_curated_entries(self):
        with open(os.path.join(testutil.HERE, "curated.json"), encoding="utf-8") as f:
            doc = json.load(f)
        ids = set()
        for raw in doc["items"]:
            it = core.norm_item(dict(raw))
            self.assertIsNotNone(it, raw.get("id"))
            self.assertNotIn(it["id"], ids)
            ids.add(it["id"])
            self.assertEqual(it["origin"], "curated")
            self.assertTrue(it.get("verified"), it["id"])
            self.assertTrue(it["summary"], it["id"])
            self.assertIn(it.get("hint"), ("ongoing", "seasonal"), it["id"])
        self.assertGreaterEqual(len(ids), 15)

    def test_curated_laws_exist_in_the_catalog_format(self):
        with open(os.path.join(testutil.HERE, "curated.json"), encoding="utf-8") as f:
            doc = json.load(f)
        for it in doc["items"]:
            for law in it.get("law", []):
                self.assertTrue(1990 <= law["y"] <= 2030 and 100 <= law["no"] <= 9999)


class Exit(Base):
    def test_all_sources_down_fails_the_run(self):
        down = {u: FetchError("HTTP 503", 503) for u in (CAL, ANTAG, "https://opeka.gov.gr/feed/", "https://www.mindev.gov.gr/feed/",
                                                         "https://minscfa.gov.gr/feed/", "https://agrotikianaptixi.gr/feed/")}
        out, st = self.run_update("a", routes=down)
        self.assertFalse(any(s["ok"] for s in st["sources"]))


if __name__ == "__main__":
    unittest.main()
