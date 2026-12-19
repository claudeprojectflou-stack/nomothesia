import json
import unittest
import xml.etree.ElementTree as ET

import testutil
import adapters
import core
from net import FetchError

NOW = testutil.NOW
SRC = {s["id"]: s for s in adapters.SOURCES}


class OpskeCalendar(unittest.TestCase):
    def test_reads_events_from_drupal_settings(self):
        ev = adapters.parse_calendar(testutil.fixture("opske_calendar.html"))
        self.assertEqual(len(ev), 7)
        self.assertTrue(all("start" in e and "url" in e for e in ev))

    def test_page_without_data_is_an_error_not_an_empty_list(self):
        with self.assertRaises(ValueError):
            adapters.parse_calendar("<html><body>Συντήρηση</body></html>")

    def test_items(self):
        notes = []
        items = adapters.opske_items(SRC["opske"], testutil.make_fetch(), NOW, notes)
        by = {i["id"]: i for i in items}
        ai = next(i for i in items if "AI SKILLS" in i["title"])
        self.assertEqual((ai["opens"], ai["closes"]), ("2027-01-14T13:00", "2027-02-25T15:00"))
        self.assertEqual(ai["budget"], 40000000.0)
        self.assertEqual(ai["regions"], ["Όλη η επικράτεια"])
        self.assertTrue(ai["docs"][0]["u"].startswith("https://opske.gr/sites/default/files/calls/"))
        self.assertTrue(ai["url"].startswith("https://opske.gr/el/call/"))
        self.assertEqual(ai["kind"], "call")
        # τίτλοι με διπλά escaped οντότητες καθαρίζουν
        self.assertTrue(all("&amp;" not in i["title"] and "&#" not in i["title"] for i in items))
        # η πολύ παλιά πρόσκληση (έληξε από καιρό) δεν μπαίνει
        self.assertFalse(any("ΠΡΑΣΙΝΑ ΣΤΗΝ ΚΡΗΤΗ" in i["title"] for i in items))
        self.assertEqual(len(by), len(items))

    def test_details_fetched_only_for_open_or_future_calls(self):
        log = []
        adapters.opske_items(SRC["opske"], testutil.make_fetch(log=log), NOW, [])
        self.assertEqual(log[0], "https://opske.gr/el/calendar")
        self.assertGreaterEqual(len(log), 2)

    def test_open_ended_call_has_no_closing_date(self):
        items = adapters.opske_items(SRC["opske"], testutil.make_fetch(), NOW, [])
        it = core.norm_item(next(i for i in items if i["title"].startswith("Ανοικτό πρόγραμμα επιδότησης")))
        self.assertNotIn("closes", it)
        self.assertEqual(core.status_of(it, NOW), "rolling")

    def test_inconsistent_source_dates_do_not_show_as_closed(self):
        items = adapters.opske_items(SRC["opske"], testutil.make_fetch(), NOW, [])
        kalo = core.norm_item(next(i for i in items if "Ενίσχυση/επιχορήγηση κοινωνικών επιχειρήσεων" in i["title"]))
        self.assertEqual(core.status_of(kalo, NOW), "unknown")
        self.assertIn("δεν συμφωνούν", kalo["note"])

    def test_old_contradictory_calls_are_dropped_but_recent_ones_kept(self):
        import test_update
        old = test_update.new_event(eid=777, title="Παλιά πρόσκληση με λάθος ημερομηνίες", start="2025-10-13T13:00:00", end="2025-02-06T15:00:00")
        recent = test_update.new_event(eid=778, title="Πρόσφατη πρόσκληση με λάθος έτος λήξης", start="2026-10-16T14:00:00", end="2026-05-14T18:00:00")
        page = test_update.calendar_with([old, recent])
        items = adapters.opske_items(SRC["opske"], testutil.make_fetch({"https://opske.gr/el/calendar": page}), NOW, [])
        titles = [i["title"] for i in items]
        self.assertNotIn("Παλιά πρόσκληση με λάθος ημερομηνίες", titles)
        self.assertIn("Πρόσφατη πρόσκληση με λάθος έτος λήξης", titles)

    def test_detail_failure_keeps_the_calendar_data(self):
        notes = []
        items = adapters.opske_items(SRC["opske"], testutil.make_fetch(), NOW, notes)
        self.assertTrue(notes)                                  # οι σελίδες που λείπουν δηλώνονται ως προειδοποιήσεις
        self.assertTrue(any(i["opens"] for i in items))


class OpskeCallPage(unittest.TestCase):
    def test_ai_skills(self):
        d = adapters.parse_opske_call(testutil.fixture("opske_call_ai_skills.html"))
        self.assertEqual((d["opens"], d["closes"]), ("2027-01-14T13:00", "2027-02-25T15:00"))
        self.assertEqual(d["budget"], 40000000.0)
        self.assertEqual(d["aid"], "Επιχορήγηση / Επιδότηση")
        self.assertTrue(d["summary"].startswith("Σκοπός"))
        self.assertTrue(d["who"])

    def test_women(self):
        d = adapters.parse_opske_call(testutil.fixture("opske_call_women.html"))
        self.assertEqual(d["budget"], 2500000.0)
        self.assertEqual(d["regions"], ["Κεντρική Μακεδονία"])
        self.assertEqual(d["docs"][0]["t"], "1η Τροποποίηση Πρόσκλησης")

    def test_foreign_document_links_are_dropped(self):
        page = testutil.fixture("opske_call_women.html").replace("/sites/default/files/calls/", "https://evil.example/files/calls/")
        d = adapters.parse_opske_call(page)
        self.assertEqual(d["docs"], [])


class Antagonistikotita(unittest.TestCase):
    def test_only_active_calls(self):
        items = adapters.antag_calls(SRC["antag"], testutil.fixture("antag_posts.json"), NOW)
        self.assertEqual(len(items), 3)
        self.assertTrue(all(i["kind"] == "call" and i["id"].startswith("antag-") for i in items))

    def test_tepix_window_and_budget(self):
        items = adapters.antag_calls(SRC["antag"], testutil.fixture("antag_posts.json"), NOW)
        t = core.norm_item(next(i for i in items if "ΤΕΠΙΧ" in i["title"]))
        self.assertEqual((t["opens"], t["closes"]), ("2026-12-11T08:00", "2026-12-21T15:00"))
        self.assertEqual(t["budget"], 34000000.0)
        self.assertNotIn("&#8211;", t["title"])
        self.assertEqual(core.status_of(t, NOW), "open")

    def test_missing_categories_is_an_error(self):
        data = json.loads(testutil.fixture("antag_posts.json"))
        for p in data:
            p.pop("class_list")
        with self.assertRaises(ValueError):
            adapters.antag_calls(SRC["antag"], json.dumps(data), NOW)

    def test_not_a_list_is_an_error(self):
        with self.assertRaises(ValueError):
            adapters.antag_calls(SRC["antag"], '{"code":"rest_no_route"}', NOW)


class Feeds(unittest.TestCase):
    def test_all_fixture_feeds_parse(self):
        for n in ("opeka_feed.xml", "mindev_feed.xml", "minscfa_feed.xml", "agro_feed.xml"):
            items = adapters.parse_feed(testutil.fixture(n))
            self.assertTrue(items, n)
            self.assertTrue(all(i["date"] for i in items), n)

    def test_entities_are_refused(self):
        with self.assertRaises(ValueError):
            adapters.parse_feed('<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x "boom">]><rss><channel><item><title>&x;</title></item></channel></rss>')

    def test_atom(self):
        xml = ('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Α</title><link href="https://opeka.gov.gr/a/"/>'
               '<updated>2026-12-17T23:30:00Z</updated><summary>σ</summary></entry></feed>')
        f = adapters.parse_feed(xml)
        self.assertEqual((f[0]["title"], f[0]["link"], f[0]["date"]), ("Α", "https://opeka.gov.gr/a/", "2026-12-18"))

    def test_news_fall_back_from_wp_to_rss(self):
        notes = []
        items = adapters.news_items(SRC["opeka"], testutil.make_fetch(), NOW, notes)
        self.assertTrue(items)
        self.assertTrue(notes)
        self.assertTrue(all(i["kind"] == "news" and i["url"].startswith("https://opeka.gov.gr/") for i in items))
        self.assertEqual(items, sorted(items, key=lambda i: i["date"], reverse=True))

    def test_news_relevance_filter(self):
        items = adapters.news_items(SRC["mindev"], testutil.make_fetch(), NOW, [])
        for i in items:
            self.assertRegex(core.fold(i["title"]), core.fold(SRC["mindev"]["match"]))

    def test_hostile_titles_are_neutralised(self):
        feed = ('<rss><channel><item><title>&lt;script&gt;alert(1)&lt;/script&gt;Ανοιχτή πρόσκληση</title>'
                '<link>https://opeka.gov.gr/x/</link><pubDate>Fri, 18 Dec 2026 10:59:14 +0000</pubDate>'
                '<description><![CDATA[<img src=x onerror=alert(1)>Κείμενο]]></description></item>'
                '<item><title>Εξωτερικός σύνδεσμος</title><link>https://evil.example/x</link><pubDate>Fri, 18 Dec 2026 10:59:14 +0000</pubDate></item>'
                '</channel></rss>')
        r = adapters.rss_news(SRC["opeka"], feed, NOW)
        self.assertEqual(len(r), 1)                              # ο εξωτερικός σύνδεσμος δεν περνά
        self.assertNotIn("<", r[0]["title"] + r[0]["summary"])
        self.assertNotIn("onerror", r[0]["summary"])


class RunSource(unittest.TestCase):
    def test_failure_is_reported_not_raised(self):
        fetch = testutil.make_fetch({"https://opske.gr/el/calendar": FetchError("HTTP 403", 403)})
        items, st = adapters.run_source(SRC["opske"], fetch, NOW)
        self.assertEqual(items, [])
        self.assertFalse(st["ok"])
        self.assertEqual(st["http"], 403)

    def test_changed_page_is_a_failure(self):
        fetch = testutil.make_fetch({"https://opske.gr/el/calendar": "<html>νέα σελίδα</html>"})
        items, st = adapters.run_source(SRC["opske"], fetch, NOW)
        self.assertFalse(st["ok"])
        self.assertIn("ValueError", st["note"])

    def test_good_source(self):
        items, st = adapters.run_source(SRC["antag"], testutil.make_fetch(), NOW)
        self.assertTrue(st["ok"])
        self.assertEqual(st["items"], 3)


if __name__ == "__main__":
    unittest.main()
