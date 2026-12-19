"""Δοκιμές του ingest/fetch_wanted.py (παλιοί νόμοι που λείπουν από τη βάση).
Τρέχουν με:  python3 -I ingest/wanted_test.py   (χωρίς δίκτυο· θέλει reportlab, Pillow και poppler-utils)
Τα PDF είναι συνθετικά: ένα ψηφιακό ΦΕΚ, ένα σαρωμένο (εικόνες σελίδων, με και χωρίς κρυφό κείμενο OCR),
ένα με λάθη αναγνώρισης και ένα με άλλον νόμο· το κατέβασμα αντικαθίσταται από ψεύτικο."""
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
try:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen import canvas
    from PIL import Image, ImageDraw
except ImportError as e:  # noqa: BLE001
    print("wanted: παραλείπεται (λείπει το %s: pip install reportlab pillow)" % e.name)
    sys.exit(0)
import fetch_fek as FF  # noqa: E402
import fetch_wanted as FW  # noqa: E402

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
if not os.path.exists(FONT):
    print("wanted: παραλείπεται (δεν βρέθηκε η γραμματοσειρά DejaVu)")
    sys.exit(0)
pdfmetrics.registerFont(TTFont("DV", FONT))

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


# ---------------------------------------------------------------- synthetic PDFs
LINES = [
    "Ο στρατιώτης οφείλει να εκτελεί τα καθήκοντά του σύμφωνα με τις διατάξεις του παρόντος νόμου και του κώδικα.",
    "Οι αξιωματικοί και οι υπαξιωματικοί των ενόπλων δυνάμεων υπάγονται στη δικαιοδοσία των στρατιωτικών δικαστηρίων.",
    "Η ποινή που επιβάλλεται για το παραπάνω αδίκημα δεν μπορεί να υπερβαίνει τη φυλάκιση τριών ετών.",
    "Κατά τη διάρκεια του πολέμου εφαρμόζονται οι ειδικές διατάξεις του πέμπτου κεφαλαίου του πρώτου μέρους.",
]


def digital(path, law="2287", pages=6, articles=8, extra_head=True):
    c = canvas.Canvas(path, pagesize=A4)
    for pg in range(pages):
        y = 800
        c.setFont("DV", 8)
        if pg == 0:
            for t in (["ΕΦΗΜΕΡΙΣ ΤΗΣ ΚΥΒΕΡΝΗΣΕΩΣ", "ΤΗΣ ΕΛΛΗΝΙΚΗΣ ΔΗΜΟΚΡΑΤΙΑΣ", "ΤΕΥΧΟΣ ΠΡΩΤΟ", "Αρ. Φύλλου 20", "1 Φεβρουαρίου 1995"]
                      if extra_head else []) + ["ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. %s" % law, "Στρατιωτικός Ποινικός Κώδικας",
                                                 "Ο ΠΡΟΕΔΡΟΣ ΤΗΣ ΕΛΛΗΝΙΚΗΣ ΔΗΜΟΚΡΑΤΙΑΣ",
                                                 "Εκδίδομε τον ακόλουθο νόμο που ψήφισε η Βουλή:"]:
                c.drawString(40, y, t)
                y -= 11
        a_per_page = max(1, articles // pages) if articles else 0
        for k in range(a_per_page):
            c.drawString(40, y, "Άρθρο %d" % (pg * a_per_page + k + 1))
            y -= 11
            for i in range(9):
                c.drawString(40, y, LINES[(pg + k + i) % len(LINES)])
                y -= 11
        while y > 60:
            c.drawString(40, y, LINES[(pg + int(y)) % len(LINES)])
            y -= 11
        c.showPage()
    c.save()


def page_image(path, w=1654, h=2339):
    im = Image.new("L", (w, h), 255)
    d = ImageDraw.Draw(im)
    for yy in range(100, h - 100, 40):
        d.line([(120, yy), (w - 120, yy)], fill=40, width=3)
    im.save(path)


def scan(path, pages=6, hidden_text=False):
    img = path + ".png"
    page_image(img)
    c = canvas.Canvas(path, pagesize=A4)
    for pg in range(pages):
        c.drawImage(img, 0, 0, width=A4[0], height=A4[1])
        if hidden_text:                       # an OCR layer under the scan: invisible but extractable
            t = c.beginText(40, 800)
            t.setFont("DV", 8)
            t.setTextRenderMode(3)
            for i in range(60):
                t.textLine(LINES[(pg + i) % len(LINES)])
            if pg == 0:
                t.textLine("ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. 2287")
            c.drawText(t)
        c.showPage()
    c.save()
    os.remove(img)


def garbled(path, pages=6):
    """A text layer full of recognition errors: Latin and digits inside the words, headline intact."""
    c = canvas.Canvas(path, pagesize=A4)
    for pg in range(pages):
        y = 800
        c.setFont("DV", 8)
        if pg == 0:
            c.drawString(40, y, "ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. 2287")
            y -= 11
        while y > 60:
            c.drawString(40, y, "Ο στρ4τιώτης ο1είλει ν3 εκτελ3ί τ4 κ4θήκοντ4 τ0υ σύμ1ωνα με τιs δι4τάξειs του π4ρόντοs")
            y -= 11
        c.showPage()
    c.save()


def read(p):
    with open(p, "rb") as f:
        return f.read()


ITEM = {"id": "FEK-A-20-1995", "law": "2287", "rank": "nomos", "date": "1995-02-01", "title": "Στρατιωτικός Ποινικός Κώδικας"}
ITEM2 = {"id": "FEK-A-83-1995", "law": "2304", "rank": "nomos", "date": "1995-05-11",
         "title": "Κύρωση του Κώδικα Δικαστικού Σώματος Ενόπλων Δυνάμεων"}
ITEM3 = {"id": "FEK-A-35-1995", "law": "2292", "rank": "nomos", "date": "1995-02-15",
         "title": "Οργάνωση και λειτουργία Υπουργείου Εθνικής Άμυνας, διοίκηση και έλεγχος των Ενόπλων Δυνάμεων και άλλες διατάξεις"}


class Net:
    """A fake printing office: url -> bytes, None (not found) or an exception."""
    def __init__(self, files):
        self.files, self.asked = files, []

    def get(self, url, tries=3):
        self.asked.append(url)
        v = self.files.get(url)
        if isinstance(v, Exception):
            raise v
        return v


def run(td, items, files, env=None):
    """Runs the whole script on a fresh corpus and extra folder. Returns (rc, corpus, extra, net, env_files)."""
    wanted = os.path.join(td, "wanted.json")
    with open(wanted, "w", encoding="utf-8") as f:
        json.dump({"about": "δοκιμή", "laws": items}, f)
    corpus, extra = os.path.join(td, "corpus"), os.path.join(td, "extra")
    return again(td, wanted, corpus, extra, files)


def again(td, wanted, corpus, extra, files):
    os.makedirs(os.path.join(corpus, "gr"), exist_ok=True)
    os.makedirs(os.path.join(extra, "gr"), exist_ok=True)
    nl, go = os.path.join(td, "new.txt"), os.path.join(td, "out.txt")
    for p in (nl, go):
        if os.path.exists(p):
            os.remove(p)
    os.environ["NEW_LIST"], os.environ["GITHUB_OUTPUT"] = nl, go
    net = Net(files)
    FF.get = net.get
    rc = FW.main(["x", corpus, extra, "--wanted", wanted])
    lst = open(nl, encoding="utf-8").read().split() if os.path.exists(nl) else None
    out = dict(l.split("=", 1) for l in open(go).read().split()) if os.path.exists(go) else {}
    return rc, corpus, extra, net, lst, out


def url(item):
    m = FW.ID_RE.match(item["id"])
    return FF.BASE.format(y=int(m.group(2)), n=int(m.group(1)))


FW.time.sleep = lambda s: None
FF.time.sleep = lambda s: None

with tempfile.TemporaryDirectory() as td:
    P = {k: os.path.join(td, k + ".pdf") for k in ("dig", "scan", "scan_ocr", "garb", "other", "short_scan", "dig_noart")}
    digital(P["dig"])
    scan(P["scan"])
    scan(P["scan_ocr"], hidden_text=True)
    garbled(P["garb"])
    digital(P["other"], law="1234")
    scan(P["short_scan"], pages=2)
    digital(P["dig_noart"], articles=0)

    print("• ψηφιακό ΦΕΚ γίνεται νόμος με πλήρες κείμενο")
    sub = os.path.join(td, "t1"); os.makedirs(sub)
    rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P["dig"])})
    eq(rc, 0, "τελειώνει χωρίς σφάλμα")
    md = open(os.path.join(extra, "gr", ITEM["id"] + ".md"), encoding="utf-8").read()
    ok(os.path.exists(os.path.join(corpus, "gr", ITEM["id"] + ".md")), "γράφεται και στο corpus")
    ok('publication_date: "1995-02-01"' in md, "η ημερομηνία είναι αυτή της λίστας")
    ok('identifier: "FEK-A-20-1995"' in md and 'rank: "nomos"' in md and 'fek_label: "Α 20/1995"' in md, "κεφαλίδα: id, είδος, ΦΕΚ")
    ok(md.count("\n##### Άρθρο") >= 3, "βρέθηκαν άρθρα (%d)" % md.count("\n##### Άρθρο"))
    ok("ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. 2287" in md, "έχει την επικεφαλίδα του νόμου")
    ok("κάρτα αναφοράς" not in md, "δεν είναι κάρτα")
    eq(lst, [os.path.join(extra, "gr", ITEM["id"] + ".md")], "NEW_LIST έχει το αρχείο")
    eq(out, {"changed": "true", "count": "1"}, "GITHUB_OUTPUT")
    eq(net.asked, [url(ITEM)], "ζητήθηκε ένα PDF από το λινκ του μητρώου")

    print("• ξανά με το αρχείο στη θέση του: δεν κατεβάζει τίποτα")
    rc, _, _, net, lst, out = again(sub, os.path.join(sub, "wanted.json"), corpus, extra, {url(ITEM): read(P["dig"])})
    eq(net.asked, [], "καμία αίτηση")
    eq(lst, [], "NEW_LIST άδειο")
    eq(out, {"changed": "false", "count": "0"}, "GITHUB_OUTPUT: τίποτα νέο")

    print("• ήδη στη βάση (legalize-gr): παραλείπεται")
    sub = os.path.join(td, "t1b"); os.makedirs(os.path.join(sub, "corpus", "gr"))
    open(os.path.join(sub, "corpus", "gr", ITEM["id"] + ".md"), "w").write("---\n---\nκείμενο\n")
    rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P["dig"])})
    eq(net.asked, [], "δεν κατεβαίνει όταν υπάρχει ήδη στο corpus")
    ok(not os.path.exists(os.path.join(extra, "gr", ITEM["id"] + ".md")), "και δεν αντιγράφεται στο extra")

    print("• σαρωμένο ΦΕΚ (και με κρυφό OCR) γίνεται κάρτα αναφοράς")
    for key in ("scan", "scan_ocr"):
        sub = os.path.join(td, "t2" + key); os.makedirs(sub)
        rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P[key])})
        md = open(os.path.join(extra, "gr", ITEM["id"] + ".md"), encoding="utf-8").read()
        ok("κάρτα αναφοράς" in md, "%s: σημειώνεται ως κάρτα" % key)
        ok('pages: "6"' in md, "%s: με τον πραγματικό αριθμό σελίδων" % key)
        ok("ΝΟΜΟΣ ΥΠ' ΑΡΙΘ. 2287" in md and "Στρατιωτικός Ποινικός Κώδικας" in md and "Ο ΠΡΟΕΔΡΟΣ ΤΗΣ ΕΛΛΗΝΙΚΗΣ ΔΗΜΟΚΡΑΤΙΑΣ" in md,
           "%s: επικεφαλίδα και τίτλος" % key)
        ok("##### " not in md, "%s: δεν έχει άρθρα" % key)
        ok("στρατιώτης οφείλει" not in md, "%s: κανένα κείμενο από το PDF δεν περνά" % key)
        eq(out.get("changed"), "true", "%s: αναφέρεται ως νέο" % key)

    print("• κείμενο με λάθη αναγνώρισης: κάρτα, όχι νόμος")
    sub = os.path.join(td, "t3"); os.makedirs(sub)
    rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P["garb"])})
    md = open(os.path.join(extra, "gr", ITEM["id"] + ".md"), encoding="utf-8").read()
    ok("κάρτα αναφοράς" in md and "ο1είλει" not in md, "κάρτα χωρίς το χαλασμένο κείμενο")

    print("• ψηφιακό αλλά άλλος νόμος (λάθος ΦΕΚ): κάρτα με τον δικό μας τίτλο, όχι το κείμενο του άλλου")
    sub = os.path.join(td, "t4"); os.makedirs(sub)
    rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P["other"])})
    md = open(os.path.join(extra, "gr", ITEM["id"] + ".md"), encoding="utf-8").read()
    ok("κάρτα αναφοράς" in md and "ΑΡΙΘ. 1234" not in md, "δεν χρησιμοποιείται το PDF με άλλο νόμο")

    print("• ψηφιακό αλλά χωρίς άρθρα: κάρτα")
    sub = os.path.join(td, "t4b"); os.makedirs(sub)
    rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P["dig_noart"])})
    md = open(os.path.join(extra, "gr", ITEM["id"] + ".md"), encoding="utf-8").read()
    ok("κάρτα αναφοράς" in md, "λιγότερα από %d άρθρα δεν περνούν ως νόμος" % FW.MIN_ARTICLES)

    print("• το PDF δεν κατεβαίνει: τίποτα δεν γράφεται")
    for label, files in (("404", {}), ("σφάλμα δικτύου", {url(ITEM): RuntimeError("timeout")}),
                         ("δεν είναι PDF", {url(ITEM): b"<html>Not found</html>"})):
        sub = os.path.join(td, "t5" + label[:2]); os.makedirs(sub)
        rc, corpus, extra, net, lst, out = run(sub, [ITEM], files)
        eq(rc, 0, "%s: δεν αποτυγχάνει η ενημέρωση" % label)
        ok(not os.listdir(os.path.join(extra, "gr")) and not os.listdir(os.path.join(corpus, "gr")), "%s: κανένα αρχείο" % label)
        eq(out, {"changed": "false", "count": "0"}, "%s: καμία αλλαγή" % label)

    print("• πολύ μικρό σαρωμένο ΦΕΚ (2 σελίδες): δεν γίνεται κάρτα")
    sub = os.path.join(td, "t6"); os.makedirs(sub)
    rc, corpus, extra, net, lst, out = run(sub, [ITEM], {url(ITEM): read(P["short_scan"])})
    ok(not os.listdir(os.path.join(extra, "gr")), "τίποτα δεν γράφεται")

    print("• πολλοί νόμοι μαζί, ένας χαλασμένος δεν σταματά τους άλλους")
    sub = os.path.join(td, "t7"); os.makedirs(sub)
    rc, corpus, extra, net, lst, out = run(sub, [ITEM, ITEM2, ITEM3], {
        url(ITEM): read(P["dig"]), url(ITEM2): RuntimeError("boom"), url(ITEM3): read(P["scan"])})
    eq(sorted(os.listdir(os.path.join(extra, "gr"))), ["FEK-A-20-1995.md", "FEK-A-35-1995.md"], "γράφονται οι δύο που κατέβηκαν")
    eq(out, {"changed": "true", "count": "2"}, "μετρά μόνο τους νέους")

    print("• λάθη στο wanted.json")
    sub = os.path.join(td, "t8"); os.makedirs(sub)
    bad = [dict(ITEM, id="FEK-20-1995"), dict(ITEM, date="1995-13-01"), dict(ITEM, date="1996-02-01"), dict(ITEM, law="x"),
           dict(ITEM, rank="apofasi"), dict(ITEM, title='με "εισαγωγικά"'), dict(ITEM, title="Α"), "όχι λεξικό", dict(ITEM), dict(ITEM)]
    rc, corpus, extra, net, lst, out = run(sub, bad, {url(ITEM): read(P["scan"])})
    eq(rc, 0, "δεν αποτυγχάνει")
    eq(os.listdir(os.path.join(extra, "gr")), ["FEK-A-20-1995.md"], "περνά μόνο η σωστή γραμμή, μία φορά")
    eq(net.asked, [url(ITEM)], "το διπλότυπο δεν ξανακατεβαίνει")
    with open(os.path.join(sub, "broken.json"), "w") as f:
        f.write("{όχι json")
    rc, *_ = again(sub, os.path.join(sub, "broken.json"), os.path.join(sub, "c2"), os.path.join(sub, "e2"), {})
    eq(rc, 0, "χαλασμένο wanted.json δεν σταματά την ενημέρωση")

    print("• το πραγματικό wanted.json του αποθετηρίου")
    items = FW.load_list(os.path.join(HERE, "wanted.json"))
    ok(len(items) >= 3, "έχει τουλάχιστον τρεις νόμους (%d)" % len(items))
    ids = {i["id"] for i in items}
    ok({"FEK-A-20-1995", "FEK-A-83-1995", "FEK-A-35-1995"} <= ids, "ΣΠΚ, ΚΔΣΕΔ και ν. 2292/1995")
    for it in items:
        ok(FF.BASE.format(y=int(it["id"].split("-")[3]), n=int(it["id"].split("-")[2])).endswith(
            "01/%s/%s01%05d.pdf" % (it["id"].split("-")[3], it["id"].split("-")[3], int(it["id"].split("-")[2]))), "%s: διεύθυνση PDF" % it["id"])

print("\nwanted: %d έλεγχοι, %s" % (n, "ΟΛΑ ΕΝΤΑΞΕΙ" if not fails else "%d ΑΠΟΤΥΧΙΕΣ" % fails))
sys.exit(1 if fails else 0)
