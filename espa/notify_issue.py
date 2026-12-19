#!/usr/bin/env python3
"""Ειδοποίηση του ιδιοκτήτη του αποθετηρίου μέσω GitHub: ένα σχόλιο στο ανοιχτό θέμα «ΕΣΠΑ: ειδοποιήσεις» με τις νέες
προσκλήσεις, τις παρατάσεις και τις αλλαγές της τελευταίας ανανέωσης. Το GitHub το στέλνει με email ή στην εφαρμογή του
όποιου παρακολουθεί (Watch) το αποθετήριο. Δεν χρειάζεται κανένα μυστικό πέρα από το GITHUB_TOKEN του ίδιου του τρεξίματος.

    python3 -I espa/notify_issue.py ΦΑΚΕΛΟΣ_ΕΞΟΔΟΥ

Τα κείμενα προέρχονται από ιστότοπους: καθαρίζονται ώστε να μην μπορούν να αναφέρουν χρήστες (@), να ανοίξουν άλλα θέματα (#123)
ή να βάλουν σύνδεσμο/HTML. Οι σύνδεσμοι είναι μόνο οι ήδη ελεγμένοι επίσημοι."""
import json
import os
import re
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import core  # noqa: E402

TITLE = "ΕΣΠΑ: ειδοποιήσεις"
LABELS = {"new": "Νέο", "ext": "Παράταση", "chg": "Αλλαγή"}
MAX_LINES = 25


def md_safe(s, limit=160):
    s = core.clean(s, limit)
    s = re.sub(r"(?i)\b(?:https?|ftp|mailto|javascript|data):\S*|\bwww\.\S*", " ", s)   # κανένας σύνδεσμος από κείμενο ιστοτόπου
    s = re.sub(r"[@`<>\[\]\\|*_~#]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def build_comment(events, today):
    lines = ["**ΕΣΠΑ και επιδόματα: ενημέρωση %s**" % core.fmt_date(today), ""]
    n = 0
    for e in events:
        if e.get("t") not in LABELS:
            continue
        if n >= MAX_LINES:
            break
        url = core.safe_url(e.get("url"))
        line = "- %s: %s" % (LABELS[e["t"]], md_safe(e.get("title")))
        d = md_safe(e.get("d"), 120)
        if d:
            line += " (%s)" % d
        if url:
            line += " " + url
        lines.append(line)
        n += 1
    if n == 0:
        return None
    lines += ["", "Δείτε όλα τα στοιχεία στην εφαρμογή, στην κατηγορία «ΕΣΠΑ». Οι ημερομηνίες και τα ποσά είναι ενδεικτικά: επιβεβαιώστε τα πάντα στην επίσημη πρόσκληση."]
    return "\n".join(lines)


def api(method, path, token, body=None):
    req = urllib.request.Request("https://api.github.com" + path, method=method,
                                 data=json.dumps(body).encode("utf-8") if body is not None else None,
                                 headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                                          "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "nomothesia-espa",
                                          "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8") or "null")


def main(out_dir):
    token = os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    with open(os.path.join(out_dir, "programs.json"), encoding="utf-8") as f:
        today = json.load(f)["today"]
    with open(os.path.join(out_dir, "changes.json"), encoding="utf-8") as f:
        events = [e for e in json.load(f)["events"] if e.get("ts") == today]
    body = build_comment(events, today)
    if not body:
        print("Καμία νέα ειδοποίηση σήμερα.")
        return 0
    if not token or not repo:
        print(body)
        print("(δεν υπάρχει GITHUB_TOKEN· δεν στάλθηκε)")
        return 0
    issues = api("GET", "/repos/%s/issues?state=open&per_page=100" % repo, token)
    issue = next((i for i in issues if i.get("title") == TITLE and "pull_request" not in i), None)
    if issue is None:
        issue = api("POST", "/repos/%s/issues" % repo, token, {
            "title": TITLE,
            "body": "Εδώ αναρτάται αυτόματα κάθε νέα πρόσκληση, παράταση ή αλλαγή που βρίσκει η ανανέωση των στοιχείων ΕΣΠΑ και επιδομάτων. "
                    "Αν παρακολουθείτε το αποθετήριο (Watch), το GitHub σας ειδοποιεί με email ή στην εφαρμογή του."})
    api("POST", "/repos/%s/issues/%d/comments" % (repo, issue["number"]), token, {"body": body})
    print("Στάλθηκε σχόλιο στο θέμα #%d" % issue["number"])
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("χρήση: notify_issue.py ΦΑΚΕΛΟΣ_ΕΞΟΔΟΥ")
    try:
        sys.exit(main(sys.argv[1]))
    except (urllib.error.URLError, OSError, ValueError, KeyError) as ex:
        print("::warning::Η ειδοποίηση μέσω GitHub δεν στάλθηκε: %s" % ex)
        sys.exit(0)
