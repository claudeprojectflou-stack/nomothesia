#!/usr/bin/env python3
"""Build the delivery tree + zip from selected.csv.

Usage: python3 -I build_package.py <repo_dir> <selected_csv> <out_dir>
Only copies text files out of the (untrusted) repo; nothing from it is executed.
"""
import csv
import os
import re
import shutil
import sys
import zipfile

repo, sel_csv, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
TABLE = str.maketrans("άέήίόύώϊϋΐΰςabehikmnoptuvxyz", "αεηιουωιυιυσαβεηικμνορτυνχυζ")


def norm(s):
    return s.lower().translate(TABLE)


ROOT_NAME = "nomothesia_gr_2026-12-14"
root = os.path.join(out_dir, ROOT_NAME)
if os.path.exists(root):
    shutil.rmtree(root)
os.makedirs(root)

FOLDERS = {
    "logistika": "1_logistika_forologia",
    "dikigoroi": "2_dikigoroi",
    "michanikoi": "3_michanikoi",
    "poleodomia": "4_poleodomia_chorotaxia",
    "archaiologika": "5_archaiologika_politismos",
}
LABELS = {
    "logistika": "Λογιστικά / Φορολογικά",
    "dikigoroi": "Δικηγορικά / Δικαιοσύνη",
    "michanikoi": "Μηχανικοί / Τεχνικά έργα",
    "poleodomia": "Πολεοδομία / Χωροταξία / Ακίνητα",
    "archaiologika": "Αρχαιολογικά / Πολιτιστική κληρονομιά",
}

# (law number, publication year, fragment that must occur in the normalized title)
KEYSTONE = {
    "logistika": [
        (4172, 2013, "φορολογια εισοδηματοσ"), (4174, 2013, "φορολογικεσ διαδικασιεσ"),
        (4987, 2022, "φορολογικησ διαδικασιασ"), (2859, 2000, "προστιθεμενησ αξιασ"),
        (4308, 2014, "λογιστικα προτυπα"), (4646, 2019, "φορολογικη μεταρρυθμιση"),
        (4714, 2020, "φορολογικεσ παρεμβασεισ"), (5073, 2023, "φοροδιαφυγη"),
        (4223, 2013, "ιδιοκτησιασ ακινητων"), (2961, 2001, "κληρονομι"),
        (2960, 2001, "τελωνειακοσ"), (4449, 2017, "ελεγχοσ"),
        (4548, 2018, "ανωνυμων εταιρειων"), (4601, 2019, "εταιρικοι μετασχηματισμοι"),
        (4738, 2020, "οφειλων"), (5222, 2025, "τελωνειακοσ"),
        (3419, 2005, "γενικο εμπορικο μητρωο"), (3193, 2003, "τιμολογησησ"),
        (4072, 2012, "επιχειρηματικου περιβαλλοντοσ"), (3943, 2011, "φοροδιαφυγησ"),
        (3842, 2010, "φορολογικησ δικαιοσυνησ"),
    ],
    "dikigoroi": [
        (4194, 2013, "κωδικασ δικηγορων"), (2830, 2000, "συμβολαιογραφων"),
        (4619, 2019, "ποινικου κωδικα"), (4620, 2019, "ποινικησ δικονομιασ"),
        (3588, 2007, "πτωχευτικοσ"), (4335, 2015, "4334"),
        (5134, 2024, "πολιτικησ δικονομιασ"), (4842, 2021, "πολιτικη δικη"),
        (5221, 2025, "πολιτικησ δικονομιασ"), (4640, 2019, "διαμεσολαβηση"),
        (3869, 2010, "υπερχρεωμεν"), (5108, 2024, "δικαιοδοσιασ"),
        (4938, 2022, "οργανισμου δικαστηριων"), (4446, 2016, "πτωχευτικοσ"),
        (4356, 2015, "συμβιωσησ"), (4182, 2013, "κοινωφελων περιουσιων"),
        (4274, 2014, "σωφρονιστικου"), (3068, 2002, "συμμορφωση"), (5095, 2024, "δικηγορικησ υλησ"),
    ],
    "michanikoi": [
        (4412, 2016, "δημοσιεσ συμβασεισ"), (4782, 2021, "ρυθμιστικου πλαισιου"),
        (3669, 2008, "δημοσιων εργων"), (4122, 2013, "ενεργειακη αποδοση"),
        (4067, 2012, "οικοδομικοσ κανονισμοσ"), (4030, 2011, "αδειων δομησησ"),
        (4178, 2013, "αυθαιρετησ"), (4014, 2011, "περιβαλλοντικη αδειοδοτηση"),
        (4495, 2017, "δομημενου περιβαλλοντοσ"), (3468, 2006, "ανανεωσιμεσ"),
        (4414, 2016, "ανανεωσιμεσ"), (2941, 2001, "ανανεωσιμων"),
        (12, 2020, "τεχνικου επιμελητηριου"), (4759, 2020, "χωροταξικησ"),
        (3316, 2005, "μελετων"), (3263, 2004, "μειοδοτικο"),
        (4155, 2013, "ηλεκτρονικων δημοσιων συμβασεων"), (3518, 2006, "μηχανικων"),
        (4951, 2022, "ανανεωσιμων"),
    ],
    "poleodomia": [
        (4759, 2020, "χωροταξικησ"), (4495, 2017, "δομημενου περιβαλλοντοσ"),
        (4067, 2012, "οικοδομικοσ κανονισμοσ"), (4178, 2013, "αυθαιρετησ"),
        (4315, 2014, "ρυμοτομικεσ"), (3843, 2010, "ταυτοτητα κτιριων"),
        (4258, 2014, "υδατορεματα"), (4447, 2016, "χωρικοσ σχεδιασμοσ"),
        (4030, 2011, "αδειων δομησησ"), (4014, 2011, "περιβαλλοντικη αδειοδοτηση"),
        (3889, 2010, "δασικων χαρτων"), (3044, 2002, "συντελεστη δομησησ"),
        (2971, 2001, "αιγιαλοσ"), (3481, 2006, "κτηματολογιο"),
        (4821, 2021, "κτηματολογιου"), (4164, 2013, "κτηματολογιου"),
        (3212, 2003, "αδεια δομησησ"),
        (4280, 2014, "ιδιωτικη πολεοδομηση"), (4467, 2017, "δασικησ νομοθεσιασ"),
    ],
    "archaiologika": [
        (3028, 2002, "αρχαιοτητων"), (3658, 2008, "πολιτιστικων αγαθων"),
        (5021, 2023, "μουσειακησ"), (5103, 2024, "αυλησ πολιτιστικησ"),
        (5271, 2026, "εργων τεχνησ"), (3525, 2007, "πολιτιστικη χορηγια"),
    ],
}
AUTO_KEYSTONE_MIN_AMENDMENTS = 10**9   # keystone list is curated only (verified against the dataset)

RANK_PREFIX = {"nomos": "N", "proedriko_diatagma": "PD", "pnp": "PNP"}

rows = list(csv.DictReader(open(sel_csv, encoding="utf-8")))
by_id = {r["identifier"]: r for r in rows}


def find(no, year, must):
    best = None
    for r in rows:
        if r["law_no"] != str(no) or r["rank"] not in ("nomos", "proedriko_diatagma"):
            continue
        try:
            y = int(r["publication_date"][:4])
        except ValueError:
            continue
        if abs(y - year) > 1 or must not in norm(r["title"]):
            continue
        if best is None or int(r["chars"]) > int(best["chars"]):
            best = r
    return best


tier = {d: {} for d in FOLDERS}      # domain -> identifier -> 'K'|'A'|'B'
missing_keystones = []
for d, lst in KEYSTONE.items():
    for no, yr, must in lst:
        r = find(no, yr, must)
        if r is None:
            missing_keystones.append((d, no, yr))
        else:
            tier[d][r["identifier"]] = "K"
for r in rows:
    for d in FOLDERS:
        if r["identifier"] in tier[d]:
            continue
        a = d in r["tier_a"].split(";")
        b = d in r["tier_b"].split(";")
        if a and r["rank"] == "nomos" and int(r["amended_by_count"] or 0) >= AUTO_KEYSTONE_MIN_AMENDMENTS \
                and r["text_status"] == "ok":
            tier[d][r["identifier"]] = "K"
        elif a:
            tier[d][r["identifier"]] = "A"
        elif b:
            tier[d][r["identifier"]] = "B"

TIER_DIR = {"K": "0_KEYSTONE_kyries_nomothesies", "A": "A_core_titlos_tairiazei",
            "B": "B_related_sxetika_i_polynomosxedia"}


def fname(r):
    pre = RANK_PREFIX.get(r["rank"], r["rank"][:3].upper())
    no = r["law_no"] if r["law_no"].isdigit() else ""
    return f"{r['publication_date']}_{pre}{no}_{r['identifier']}.md"


FIELDS = ["tier", "file", "fek_label", "publication_date", "rank", "law_no", "title",
          "amended_by_count", "text_status", "chars_per_page", "source_pdf"]
in_package = {}
counts = {}
for d, folder in FOLDERS.items():
    ids = tier[d]
    drows = []
    for ident, t in ids.items():
        r = by_id[ident]
        sub = os.path.join(root, folder, TIER_DIR[t])
        os.makedirs(sub, exist_ok=True)
        fn = fname(r)
        shutil.copyfile(os.path.join(repo, r["path"]), os.path.join(sub, fn))
        rel = f"{folder}/{TIER_DIR[t]}/{fn}"
        in_package.setdefault(ident, []).append(rel)
        drows.append({"tier": t, "file": rel, "fek_label": r["fek_label"],
                      "publication_date": r["publication_date"], "rank": r["rank"],
                      "law_no": r["law_no"], "title": r["title"][:300],
                      "amended_by_count": r["amended_by_count"], "text_status": r["text_status"],
                      "chars_per_page": r["chars_per_page"], "source_pdf": r["source_pdf"]})
    order = {"K": 0, "A": 1, "B": 2}
    drows.sort(key=lambda x: (order[x["tier"]], -int(x["amended_by_count"] or 0), x["publication_date"]))
    with open(os.path.join(root, folder, "index.csv"), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(drows)
    counts[d] = {t: sum(1 for x in drows if x["tier"] == t) for t in "KAB"}
    counts[d]["ellipes"] = sum(1 for x in drows if x["text_status"] == "ellipes")

# global index of every ΦΕΚ Α' file in the dataset
ALL_FIELDS = ["identifier", "fek_label", "publication_date", "rank", "law_no", "title", "pages",
              "chars", "chars_per_page", "text_status", "amended_by_count", "status", "source_pdf",
              "logistika", "dikigoroi", "michanikoi", "poleodomia", "archaiologika", "in_package"]
with open(os.path.join(root, "INDEX_ALL_6804_FEK_A.csv"), "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=ALL_FIELDS)
    w.writeheader()
    for r in rows:
        o = {k: r.get(k, "") for k in ALL_FIELDS if k in r}
        o["title"] = r["title"][:300]
        for d in FOLDERS:
            o[d] = tier[d].get(r["identifier"], "")
        o["in_package"] = ";".join(in_package.get(r["identifier"], []))
        w.writerow(o)

# consolidated codes (per article) from lawspot - licence caveat
CODES = {
    "dikigoroi": ["AK", "KPolD", "KPoinD", "PK", "PtK", "KD", "EN", "SYNTAGMA"],
    "logistika": ["AE2", "IKE", "EPE", "AE", "KFE", "KFD"],
    "michanikoi": ["KYAE"],
}
codes_root = os.path.join(root, "kodikes_MONO_MI_EMPORIKI_XRISI")
code_rows = []
for d, lst in CODES.items():
    for c in lst:
        src = os.path.join(repo, "codes", c)
        if not os.path.isdir(src):
            continue
        dst = os.path.join(codes_root, c)
        shutil.copytree(src, dst)
        names = sorted(os.listdir(src))
        head = open(os.path.join(src, names[0]), encoding="utf-8", errors="replace").read(1500)
        m = re.search(r'^code_name:\s*"(.*)"', head, re.M)
        lu = sorted({re.search(r'^last_updated:\s*"(.*)"', open(os.path.join(src, n), encoding="utf-8", errors="replace").read(1500), re.M).group(1)[:7]
                     for n in names if re.search(r'^last_updated:\s*"(.*)"', open(os.path.join(src, n), encoding="utf-8", errors="replace").read(1500), re.M)})
        code_rows.append({"domain": d, "folder": c, "code_name": m.group(1) if m else c,
                          "articles_files": len(names), "last_updated_values": " / ".join(lu)})
with open(os.path.join(codes_root, "CODES_LIST.csv"), "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["domain", "folder", "code_name", "articles_files", "last_updated_values"])
    w.writeheader()
    w.writerows(code_rows)

summary = {"counts": counts, "missing_keystones": missing_keystones,
           "codes": [(c["folder"], c["articles_files"], c["last_updated_values"]) for c in code_rows]}
import json
with open(os.path.join(out_dir, "build_summary.json"), "w", encoding="utf-8") as f:
    json.dump(summary, f, ensure_ascii=False, indent=1)
print(json.dumps(summary, ensure_ascii=False, indent=1))
