import unittest

import testutil  # noqa: F401
import notify_issue as n


def ev(**kw):
    base = {"id": "new:x", "t": "new", "ts": "2026-12-19", "item": "x", "title": "Πρόσκληση", "kind": "call", "cats": ["epix"],
            "url": "https://opske.gr/el/call/x", "d": "Έναρξη: 20/12/2026 13:00"}
    base.update(kw)
    return base


class Comment(unittest.TestCase):
    def test_basic(self):
        t = n.build_comment([ev(), ev(t="ext", title="Άλλη", d="Νέα προθεσμία: 15/04/2027")], "2026-12-19")
        self.assertIn("Νέο: Πρόσκληση (Έναρξη: 20/12/2026 13:00) https://opske.gr/el/call/x", t)
        self.assertIn("Παράταση: Άλλη", t)
        self.assertIn("19/12/2026", t)

    def test_nothing_to_say(self):
        self.assertIsNone(n.build_comment([], "2026-12-19"))
        self.assertIsNone(n.build_comment([ev(t="news")], "2026-12-19"))

    def test_hostile_text_is_neutralised(self):
        t = n.build_comment([ev(title="@everyone δείτε #1 και [εδώ](https://evil.example) <img src=x> `code`", d="@owner #2 **bold**")], "2026-12-19")
        body = t.split("\n", 2)[2]
        for ch in "@#[]<>`*":
            self.assertNotIn(ch, body.split(" https://")[0], ch)
        self.assertNotIn("evil.example", t)

    def test_foreign_links_are_not_posted(self):
        t = n.build_comment([ev(url="https://evil.example/x")], "2026-12-19")
        self.assertNotIn("evil.example", t)

    def test_line_cap(self):
        t = n.build_comment([ev(id="new:%d" % i, title="Π %d" % i) for i in range(80)], "2026-12-19")
        self.assertEqual(sum(1 for l in t.split("\n") if l.startswith("- ")), n.MAX_LINES)


if __name__ == "__main__":
    unittest.main()
