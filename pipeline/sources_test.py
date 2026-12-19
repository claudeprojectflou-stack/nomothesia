"""Δοκιμές του μητρώου πηγών (srcreg.py, sources.json) και του ελέγχου λινκ (sources_check.py).
Τρέχουν με:  python3 -I pipeline/sources_test.py   (χωρίς δίκτυο)"""
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import srcreg  # noqa: E402
import sources_check as sc  # noqa: E402

fails = 0
n = 0


def ok(c, m):
    global fails, n
    n += 1
    if not c:
        fails += 1
        print("  ✗", m)


def eq(a, b, m):
    ok(a == b, "%s: βγήκε %r, περίμενα %r" % (m, a, b))


def raises(f, m):
    global fails, n
    n += 1
    try:
        f()
    except ValueError:
        return
    fails += 1
    print("  ✗", m, "(έπρεπε να αποτύχει)")


print("• το αρχείο sources.json")
with open(os.path.join(HERE, "sources.json"), encoding="utf-8") as fh:
    REG = json.load(fh)
eq(srcreg.check(REG), [], "το μητρώο είναι σωστό")
ids = [s["id"] for s in REG["sources"]]
eq(len(ids), len(set(ids)), "τα id είναι μοναδικά")
for need in srcreg.DEFAULTS:
    ok(need in ids, "υπάρχει η πηγή " + need)
eq(srcreg.url("corpus", REG), srcreg.DEFAULTS["corpus"], "το legalize-gr όπως πριν")
eq(srcreg.url("fek_pdf", REG), srcreg.DEFAULTS["fek_pdf"], "ο χώρος των ΦΕΚ όπως πριν")
eq(srcreg.fek_pdf_template(REG).format(y=2024, n=50), "https://ia37rg02wpsa01.blob.core.windows.net/fek/01/2024/20240100050.pdf", "λινκ ΦΕΚ")
eq(srcreg.fek_pdf_template(REG).format(y=1995, n=20), "https://ia37rg02wpsa01.blob.core.windows.net/fek/01/1995/19950100020.pdf", "λινκ ΦΕΚ του 1995")

print("• οι πηγές του υπολογιστή δικαιωμάτων συμφωνούν με το rules/ergasia.json")
with open(os.path.join(HERE, "rules", "ergasia.json"), encoding="utf-8") as fh:
    RULES = json.load(fh)
ru = srcreg.rules_urls(REG)
eq(sorted(ru), list(range(len(RULES["sources"]))), "μία πηγή του μητρώου για κάθε πηγή του υπολογιστή")
for i, s in enumerate(RULES["sources"]):
    eq(ru.get(i), s["url"], "ίδιο λινκ για το «%s»" % s["label"])

print("• έλεγχος λινκ (οι ίδιες περιπτώσεις τις δοκιμάζει και η σελίδα: sources_cases.json)")
with open(os.path.join(HERE, "sources_cases.json"), encoding="utf-8") as fh:
    CASES = json.load(fh)
for inp, kind, exp in CASES:
    try:
        got = srcreg.clean_url(inp, base=(kind == "base"))
    except ValueError:
        got = None
    eq(got, exp, "λινκ " + json.dumps(inp, ensure_ascii=False)[:50])
raises(lambda: srcreg.clean_url(None), "None απορρίπτεται")
raises(lambda: srcreg.clean_url(5), "αριθμός απορρίπτεται")

print("• χαλασμένο μητρώο: προεπιλογές, όχι κατάρρευση")
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, "s.json")
    for bad in ["{", "[]", '{"sources": 5}', '{"sources": [{"id": "corpus", "url": "http://x.gr"}]}']:
        with open(p, "w", encoding="utf-8") as fh:
            fh.write(bad)
        r = srcreg.load(p)
        eq(srcreg.url("corpus", r), srcreg.DEFAULTS["corpus"], "προεπιλογή για " + bad[:25])
    eq(srcreg.load(os.path.join(d, "none.json"))["version"], 0, "αρχείο που λείπει")
    # ένα λινκ μέσα στο μητρώο που χάλασε: η προεπιλογή του
    reg = {"sources": [{"id": "corpus", "kind": "repo", "url": "http://bad"}]}
    eq(srcreg.url("corpus", reg), srcreg.DEFAULTS["corpus"], "χαλασμένο λινκ → προεπιλογή")
    raises(lambda: srcreg.url("kepea-9", reg), "άγνωστη πηγή χωρίς προεπιλογή")
dup = json.loads(json.dumps(REG))
dup["sources"].append(dict(dup["sources"][0]))
ok(any("διπλό" in p for p in srcreg.check(dup)), "διπλό id βρίσκεται")
miss = {"sources": [s for s in REG["sources"] if s["id"] != "fek_pdf"]}
ok(any("fek_pdf" in p for p in srcreg.check(miss)), "λείπει η βασική πηγή")

print("• sources_check με ψεύτικο δίκτυο")
eq(sc.classify(200)[0], True, "200")
eq(sc.classify(206)[0], True, "206")
eq(sc.classify(302)[0], True, "302")
eq(sc.classify(403)[0], None, "403 = αρνείται τον έλεγχο")
eq(sc.classify(429)[0], None, "429")
eq(sc.classify(404)[0], False, "404")
eq(sc.classify(503)[0], False, "503")
seen = []


def fake(u):
    seen.append(u)
    if "kepea.gr/doro-pascha" in u:
        return 404, ""
    if "kepea.gr/epidoma-astheneias" in u:
        raise OSError("ECONNRESET")
    if "eur-lex" in u:
        return 403, ""
    return 200, ""


res = sc.check_all(REG, fetch=fake, sleep=lambda s: None)
eq(res["corpus"]["ok"], True, "corpus ok")
eq(res["fek_pdf"]["ok"], True, "fek_pdf ok")
ok("https://ia37rg02wpsa01.blob.core.windows.net/fek/01/2024/20240100050.pdf" in seen, "η βάση ελέγχεται με το δείγμα της")
ok("https://eur-lex.europa.eu/eli/reg/2016/679/oj" in seen, "το EUR-Lex ελέγχεται με το δείγμα του")
eq(res["eurlex"]["ok"], None, "403 = ?")
eq(res["kepea-6"]["ok"], False, "σφάλμα δικτύου = ΛΑΘΟΣ")
eq(res["kepea-5"]["ok"], False, "404 = ΛΑΘΟΣ")
eq(res["kepea-1"]["ok"], True, "ΚΕΠΕΑ ok")
eq(len(res), len(REG["sources"]), "κάθε πηγή έχει αποτέλεσμα")
# ξαναδοκιμάζει μία φορά όταν ο διακομιστής σκάει, και το λάθος σταματά εκεί
calls = []


def flaky(u):
    calls.append(u)
    if len(calls) == 1:
        return 503, ""
    return 200, ""


r2 = sc.check_all({"sources": [{"id": "corpus", "kind": "repo", "url": "https://github.com/x/y"}]}, fetch=flaky, sleep=lambda s: None)
eq(r2["corpus"]["ok"], True, "το 503 ξαναδοκιμάζεται και περνά")
eq(len(calls), 2, "δύο προσπάθειες")
r3 = sc.check_all({"sources": [{"id": "corpus", "kind": "repo", "url": "http://nope"}]}, fetch=flaky, sleep=lambda s: None)
eq(r3["corpus"]["ok"], False, "μη έγκυρο λινκ δεν ανοίγεται")

print("• αρχείο εξόδου (offline)")
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, "st.json")
    eq(sc.main(["x", p, "--offline"]), 0, "offline τελειώνει")
    st = json.load(open(p, encoding="utf-8"))
    eq(st, {"checked": None, "items": {}}, "γράφει «δεν ελέγχθηκε»")

print("\nsources: %d έλεγχοι, %s" % (n, "ΟΛΑ ΕΝΤΑΞΕΙ" if not fails else "%d ΑΠΟΤΥΧΙΕΣ" % fails))
sys.exit(1 if fails else 0)
