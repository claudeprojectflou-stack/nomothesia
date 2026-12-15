#!/usr/bin/env python3
"""Commits files to a branch through the GitHub API, with the workflow's GITHUB_TOKEN. The commit is made by
github-actions itself, so the workflow needs no git identity of its own.

Usage:
  gh_commit.py [--list FILE] [--root DIR] [--orphan] BRANCH MESSAGE [PATH ...]

  PATH ...     files to add, each at the same path in the repository
  --list FILE  also add the paths listed in FILE, one per line
  --root DIR   add every file under DIR, at its path relative to DIR
  --orphan     make a commit with no history and force the branch to it (for throwaway branches)

Environment: GITHUB_TOKEN, GITHUB_REPOSITORY (both set in GitHub Actions)."""
import base64
import json
import os
import sys
import urllib.error
import urllib.request

API = "https://api.github.com/repos/" + os.environ.get("GITHUB_REPOSITORY", "")


def call(method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method, headers={
        "Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "nomothesia-updater",
    })
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        if e.code == 404 and method == "GET":
            return None
        raise SystemExit(f"{method} {path}: HTTP {e.code} {e.read()[:300]!r}")


def main(argv):
    args, files, orphan, i = [], [], False, 0
    while i < len(argv):
        a = argv[i]
        if a == "--orphan":
            orphan = True
        elif a == "--list":
            i += 1
            files += [(p, p) for p in open(argv[i], encoding="utf-8").read().split("\n") if p.strip()]
        elif a == "--root":
            i += 1
            root = argv[i]
            for d, _, names in os.walk(root):
                for n in sorted(names):
                    full = os.path.join(d, n)
                    files.append((full, os.path.relpath(full, root).replace(os.sep, "/")))
        else:
            args.append(a)
        i += 1
    branch, message = args[0], args[1]
    files += [(p, p) for p in args[2:]]
    if not files:
        print("nothing to commit")
        return 0

    parent = None
    if not orphan:
        ref = call("GET", f"/git/ref/heads/{branch}")
        parent = ref["object"]["sha"]
        base_tree = call("GET", f"/git/commits/{parent}")["tree"]["sha"]
    entries = []
    for local, path in files:
        with open(local, "rb") as f:
            blob = call("POST", "/git/blobs", {"content": base64.b64encode(f.read()).decode("ascii"), "encoding": "base64"})
        entries.append({"path": path, "mode": "100644", "type": "blob", "sha": blob["sha"]})
    tree_body = {"tree": entries}
    if parent:
        tree_body["base_tree"] = base_tree
    tree = call("POST", "/git/trees", tree_body)
    commit = call("POST", "/git/commits", {"message": message, "tree": tree["sha"], "parents": [parent] if parent else []})
    if orphan and call("GET", f"/git/ref/heads/{branch}") is None:
        call("POST", "/git/refs", {"ref": f"refs/heads/{branch}", "sha": commit["sha"]})
    else:
        call("PATCH", f"/git/refs/heads/{branch}", {"sha": commit["sha"], "force": orphan})
    print(f"{branch}: {commit['sha'][:10]} ({len(entries)} files) {message}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
