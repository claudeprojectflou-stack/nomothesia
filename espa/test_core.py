import datetime
import json
import unittest
import xml.etree.ElementTree as ET

import testutil  # noqa: F401  (βάζει τον φάκελο στο sys.path)
import core

NOW = datetime.datetime(2026, 12, 19, 12, 0)
TODAY = NOW.date()


def item(**kw):
    base = {"id": "x-1", "title": "Πρόσκληση δοκιμής", "kind": "call", "url": "https://opske.gr/el/call/x", "cats": ["epix"], "source": "opske"}
    base.update(kw)
    return core.norm_item(base)


class Text(unittest.TestCase):
    def test_clean_strips_markup_and_scripts(self):
        s = core.clean('<p>Καλό&nbsp;<b>πρωί</b><script>alert(1)</script></p> &lt;img src=x onerror=alert(1)&gt;')
        self.assertNotIn("<", s)
        self.assertNotIn("alert(1)</", s)
        self.assertIn("Καλό", s)

    def test_clean_removes_control_and_bidi(self):
        self.assertEqual(core.clean("α\u202eβ\x00γ\u200b δ"), "αβγ δ")

    def test_cut_ends_on_word(self):
        out = core.cut("λέξη " * 100, 50)
        self.assertLessEqual(len(out), 51)
        self.assertTrue(out.endswith("…"))

    def test_fold_final_sigma(self):
        self.assertEqual(core.fold("ΕΡΓΑΣΙΑΣ Άνεργοι"), "εργασιασ ανεργοι".replace("ασ ", "ασ "))
        self.assertEqual(core.fold("Στις"), "στισ")

    def test_title_key_matches_across_sites(self):
        a = core.title_key("AI SKILLS – Αξιοποίηση της Τεχνητής Νοημοσύνης στις ΜμΕ")
        b = core.title_key("AI SKILLS &#8211; Αξιοποίηση της Τεχνητής Νοημοσύνης στις ΜμΕ")
        self.assertEqual(a, b)


class Dates(unittest.TestCase):
    def test_numeric_with_time(self):
        d = core.find_dates(core.fold("Πρώτη ημέρα υποβολής: 11/12/2026 και ώρα 08:00"))
        self.assertEqual(d[0][0], "2026-12-11T08:00")

    def test_text_month_with_weekday_and_time(self):
        d = core.find_dates(core.fold("έως την Πέμπτη 25 Φεβρουαρίου 2027 και ώρα 15:00"))
        self.assertEqual(d[0][0], "2027-02-25T15:00")

    def test_month_genitive(self):
        d = core.find_dates(core.fold("στις 29 Μαΐου 2027 στις 9:30"))
        self.assertEqual(d[0][0], "2027-05-29T09:30")

    def test_window_from_text(self):
        o, c = core.window_from_text("Πρώτη ημέρα υποβολής: 11/12/2026 και ώρα 08:00 Τελευταία ημέρα υποβολής: 21/12/2026 και ώρα 15:00")
        self.assertEqual((o, c), ("2026-12-11T08:00", "2026-12-21T15:00"))

    def test_invalid_dates_are_ignored(self):
        self.assertEqual(core.find_dates(core.fold("31/02/2026")), [])
        self.assertFalse(core.valid_iso("2026-13-01"))
        self.assertFalse(core.valid_iso("2026-12-01T25:00"))
        self.assertTrue(core.valid_iso("2026-12-01T09:05"))

    def test_rfc822_to_athens(self):
        # 23:30 UTC του Δεκεμβρίου είναι ήδη επόμενη μέρα στην Ελλάδα
        self.assertEqual(core.rfc822_date("Thu, 17 Dec 2026 23:30:00 +0000"), "2026-12-18")
        self.assertIsNone(core.rfc822_date("όχι ημερομηνία"))

    def test_iso_utc_to_athens(self):
        self.assertEqual(core.iso_utc_date("2026-12-16T20:36:05Z"), "2026-12-16")
        self.assertEqual(core.iso_utc_date("2026-12-16T22:36:05Z"), "2026-12-17")

    def test_fmt_date(self):
        self.assertEqual(core.fmt_date("2027-02-25T15:00"), "25/02/2027 15:00")
        self.assertEqual(core.fmt_date("2027-02-25"), "25/02/2027")


class Money(unittest.TestCase):
    def test_budget_picks_program_budget(self):
        self.assertEqual(core.budget_from_text("Προϋπολογισμός Δράσης: 40.000.000€ ... ενίσχυση έως 12.000 €"), 40000000.0)
        self.assertEqual(core.budget_from_text("Προϋπολογισμός: 34.000.000,00€"), 34000000.0)

    def test_no_budget(self):
        self.assertIsNone(core.budget_from_text("Χωρίς ποσά"))

    def test_fmt_eur(self):
        self.assertEqual(core.fmt_eur(40000000), "40 εκατ. €")
        self.assertEqual(core.fmt_eur(17500), "17.500 €")

    def test_laws(self):
        self.assertEqual(core.laws_from_text("σύμφωνα με τον ν. 4887/2022 και το Ν. 5217/2025"), [{"no": 4887, "y": 2022}, {"no": 5217, "y": 2025}])


class Classify(unittest.TestCase):
    def test_benefit(self):
        self.assertEqual(core.classify("Επίδομα παιδιού", "", ["epidomata"]), ["epidomata"])

    def test_default_when_nothing_matches(self):
        self.assertEqual(core.classify("Ανακοίνωση", "", ["epix"]), ["epix"])

    def test_greek_final_sigma_patterns_work(self):
        self.assertIn("anergoi", core.classify("Πρόγραμμα για ανέργους", "", ["epix"]))
        self.assertIn("agrotes", core.classify("Σχέδια Βελτίωσης για νέους αγρότες", "", ["epix"]))

    def test_leader_calls_belong_to_farmers_first(self):
        t = "Στήριξη για Τοπική Ανάπτυξη Μέσω του LEADER ΤΑΠΤΟΚ στο Τοπικό Πρόγραμμα Ν. Ημαθίας για Πράξεις Ιδιωτικού Χαρακτήρα"
        self.assertEqual(core.classify(t, "", ["epix"])[0], "agrotes")
        self.assertEqual(core.classify("Ενίσχυση επενδυτικών σχεδίων νέων ΜΜΕ", "", ["epix"])[0], "epix")

    def test_at_most_three(self):
        self.assertLessEqual(len(core.classify("Επιδότηση ανέργων αγροτών επιχειρήσεων δήμων νέων επιδόματα στέγασης", "", ["epix"])), 3)


class Urls(unittest.TestCase):
    def test_accepts_official(self):
        self.assertEqual(core.safe_url("http://opske.gr/el/call/x"), "https://opske.gr/el/call/x")
        self.assertTrue(core.safe_url("https://www.aade.gr/mythermansi"))
        self.assertTrue(core.safe_url("https://www.espa.gr/el/Pages/Proclamations.aspx"))

    def test_greek_path_is_encoded(self):
        u = core.safe_url("https://mitos.gov.gr/index.php/ΔΔ:Τακτική_Επιδότηση_Ανεργίας")
        self.assertTrue(u.startswith("https://mitos.gov.gr/index.php/%CE%94"))
        self.assertTrue(u.isascii())

    def test_rejects_unofficial_or_dangerous(self):
        for bad in ("https://evil.example/x", "javascript:alert(1)", "https://opske.gr.evil.com/x", "https://user:pw@opske.gr/x",
                    "https://opske.gr:8443/x", "ftp://opske.gr/x", "data:text/html,x", "//opske.gr/x", "", None, "https://xn--opske-9ya.gr/"):
            self.assertIsNone(core.safe_url(bad), bad)

    def test_url_key_ignores_scheme_www_and_slash(self):
        self.assertEqual(core.url_key("https://www.opske.gr/el/call/x/"), core.url_key("http://opske.gr/el/call/x"))


class Items(unittest.TestCase):
    def test_requires_id_title_kind_and_official_url(self):
        self.assertIsNone(core.norm_item({"id": "a", "title": "x", "kind": "call", "url": "https://opske.gr/"}))   # id πολύ μικρό
        self.assertIsNone(core.norm_item({"id": "ab", "title": "", "kind": "call", "url": "https://opske.gr/"}))
        self.assertIsNone(core.norm_item({"id": "ab", "title": "x", "kind": "magic", "url": "https://opske.gr/"}))
        self.assertIsNone(core.norm_item({"id": "ab", "title": "x", "kind": "call", "url": "https://evil.example/"}))
        self.assertIsNotNone(core.norm_item({"id": "ab", "title": "x", "kind": "call", "url": "https://opske.gr/"}))

    def test_text_fields_are_cleaned_and_limited(self):
        it = item(title="<b>Τίτλος</b><script>x</script>", summary="α" * 900)
        self.assertEqual(it["title"], "Τίτλος")
        self.assertLessEqual(len(it["summary"]), 321)

    def test_bad_links_and_laws_are_dropped(self):
        it = item(docs=[{"t": "ok", "u": "https://opske.gr/a.pdf"}, {"t": "bad", "u": "https://evil.example/a"}, {"t": "", "u": "https://opske.gr/b"}],
                  law=[{"no": 4887, "y": 2022}, {"no": "x", "y": 1}, {"no": 5, "y": 2022}])
        self.assertEqual(it["docs"], [{"t": "ok", "u": "https://opske.gr/a.pdf"}])
        self.assertEqual(it["law"], [{"no": 4887, "y": 2022}])

    def test_closing_before_opening_is_not_trusted(self):
        it = item(opens="2026-10-16T14:00", closes="2026-05-14T18:00", hint="open")
        self.assertNotIn("opens", it)
        self.assertNotIn("closes", it)
        self.assertIn("δεν συμφωνούν", it["note"])
        self.assertEqual(core.status_of(it, NOW), "unknown")

    def test_status(self):
        self.assertEqual(core.status_of(item(opens="2026-12-22T13:00", closes="2027-02-04T15:00"), NOW), "soon")
        self.assertEqual(core.status_of(item(opens="2026-12-11T08:00", closes="2026-12-21T15:00"), NOW), "open")
        self.assertEqual(core.status_of(item(opens="2026-11-01", closes="2026-12-18"), NOW), "closed")
        self.assertEqual(core.status_of(item(opens="2026-11-24T13:00"), NOW), "rolling")     # άνοιξε, η πηγή δεν δίνει λήξη
        self.assertEqual(core.status_of(item(hint="open"), NOW), "rolling")               # ενεργή χωρίς ημερομηνίες
        self.assertEqual(core.status_of(item(kind="program", hint="seasonal"), NOW), "seasonal")
        self.assertEqual(core.status_of(item(kind="benefit"), NOW), "ongoing")
        self.assertEqual(core.status_of(item(kind="call"), NOW), "unknown")
        self.assertEqual(core.status_of(item(kind="news", date="2026-12-01"), NOW), "news")

    def test_deadline_day_is_open_until_end_of_day(self):
        it = item(opens="2026-12-01", closes="2026-12-19")
        self.assertEqual(core.status_of(it, datetime.datetime(2026, 12, 19, 23, 0)), "open")
        self.assertEqual(core.status_of(it, datetime.datetime(2026, 12, 20, 0, 1)), "closed")

    def test_sort_puts_open_by_deadline_first(self):
        a = item(id="a-1", opens="2026-12-01", closes="2027-01-31")
        b = item(id="b-1", opens="2026-12-01", closes="2026-12-21")
        c = item(id="c-1", kind="program", hint="ongoing")
        d = item(id="d-1", opens="2027-01-05")
        ordered = sorted([c, d, a, b], key=lambda x: core.sort_key(x, NOW))
        self.assertEqual([x["id"] for x in ordered], ["b-1", "a-1", "d-1", "c-1"])

    def test_rolling_comes_after_dated_calls_and_before_programmes(self):
        r = item(id="r-1", opens="2025-01-10")
        p = item(id="p-1", kind="program", hint="ongoing")
        o = item(id="o-1", opens="2026-12-01", closes="2027-06-30")
        s = item(id="s-1", opens="2027-02-01")
        ordered = sorted([p, r, s, o], key=lambda x: core.sort_key(x, NOW))
        self.assertEqual([x["id"] for x in ordered], ["o-1", "s-1", "r-1", "p-1"])


class Merge(unittest.TestCase):
    def test_new_item_creates_event_only_with_baseline(self):
        it = item()
        _, ev = core.merge([], [dict(it)], {"opske"}, TODAY, have_prev=False)
        self.assertEqual(ev, [])
        out, ev = core.merge([], [dict(it)], {"opske"}, TODAY, have_prev=True)
        self.assertEqual([e["t"] for e in ev], ["new"])
        self.assertEqual(out[0]["first_seen"], TODAY.isoformat())

    def test_unchanged_item_makes_no_event(self):
        it = item()
        prev, _ = core.merge([], [dict(it)], {"opske"}, TODAY - datetime.timedelta(days=3), have_prev=False)
        out, ev = core.merge(prev, [dict(it)], {"opske"}, TODAY)
        self.assertEqual(ev, [])
        self.assertEqual(out[0]["first_seen"], (TODAY - datetime.timedelta(days=3)).isoformat())

    def test_extended_deadline_is_an_extension_event(self):
        a = item(opens="2026-12-01", closes="2026-12-21T15:00")
        prev, _ = core.merge([], [dict(a)], {"opske"}, TODAY, have_prev=False)
        b = item(opens="2026-12-01", closes="2027-01-21T15:00")
        out, ev = core.merge(prev, [dict(b)], {"opske"}, TODAY)
        self.assertEqual([e["t"] for e in ev], ["ext"])
        self.assertIn("21/01/2027", ev[0]["d"])

    def test_other_change_is_a_change_event(self):
        a = item(budget=1000000)
        prev, _ = core.merge([], [dict(a)], {"opske"}, TODAY, have_prev=False)
        out, ev = core.merge(prev, [dict(item(budget=2000000))], {"opske"}, TODAY)
        self.assertEqual([e["t"] for e in ev], ["chg"])

    def test_failed_source_keeps_its_items(self):
        a = item()
        prev, _ = core.merge([], [dict(a)], {"opske"}, TODAY, have_prev=False)
        out, ev = core.merge(prev, [], set(), TODAY)
        self.assertEqual([i["id"] for i in out], ["x-1"])
        self.assertNotIn("miss", out[0])

    def test_vanished_item_is_dropped_after_three_good_runs(self):
        a = item()
        cur, _ = core.merge([], [dict(a)], {"opske"}, TODAY, have_prev=False)
        for n in range(2):
            cur, _ = core.merge(cur, [], {"opske"}, TODAY)
            self.assertEqual(len(cur), 1)
            self.assertEqual(cur[0]["miss"], n + 1)
        cur, _ = core.merge(cur, [], {"opske"}, TODAY)
        self.assertEqual(cur, [])

    def test_old_closed_items_and_news_are_pruned(self):
        old = item(id="old-1", opens="2026-01-01", closes="2026-02-01")
        news_old = item(id="n-old", kind="news", date="2026-01-01")
        news_new = item(id="n-new", kind="news", date="2026-12-10")
        out, _ = core.merge([], [old, news_old, news_new], {"opske"}, TODAY, have_prev=False)
        self.assertEqual(sorted(i["id"] for i in out), ["n-new"])

    def test_news_events_are_capped(self):
        news = [item(id="n-%02d" % n, kind="news", date="2026-12-18", title="Ανακοίνωση %d" % n) for n in range(30)]
        _, ev = core.merge([], news, {"opske"}, TODAY, have_prev=True)
        self.assertEqual(len(ev), 10)

    def test_event_ids_are_stable(self):
        a = item()
        _, e1 = core.merge([], [dict(a)], {"opske"}, TODAY, have_prev=True)
        _, e2 = core.merge([], [dict(a)], {"opske"}, TODAY + datetime.timedelta(days=1), have_prev=True)
        self.assertEqual(e1[0]["id"], e2[0]["id"])

    def test_merge_events_dedupes_and_expires(self):
        e = {"id": "new:x", "t": "new", "ts": TODAY.isoformat(), "item": "x", "title": "t", "kind": "call", "cats": ["epix"], "url": "https://opske.gr/", "d": ""}
        old = dict(e, id="new:old", ts="2026-01-01")
        out = core.merge_events([e, old], [dict(e)], TODAY)
        self.assertEqual([x["id"] for x in out], ["new:x"])


class AtomFeed(unittest.TestCase):
    def test_feed_is_well_formed_and_escapes(self):
        ev = [{"id": 'new:x"<&', "t": "new", "ts": "2026-12-19", "item": "x", "title": 'Τίτλος <b>&</b> "q"', "kind": "call", "cats": ["epix"],
               "url": "https://opske.gr/el/call/x?a=1&b=2", "d": "<script>x</script>"}]
        xml = core.atom(ev, "2026-12-19T12:00Z", "https://raw.githubusercontent.com/x/y/espa-data/feed.xml", "https://claudeprojectflou-stack.github.io/nomothesia/")
        root = ET.fromstring(xml)
        ns = {"a": "http://www.w3.org/2005/Atom"}
        self.assertEqual(len(root.findall("a:entry", ns)), 1)
        self.assertNotIn("<script>", xml)
        self.assertIn("Τίτλος", root.find("a:entry/a:title", ns).text)


if __name__ == "__main__":
    unittest.main()
