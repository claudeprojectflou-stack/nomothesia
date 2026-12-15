#!/usr/bin/env bash
# Builds the search page and its data from a corpus folder (gr/ + codes/, the layout of legalize-gr).
# Usage: pipeline/build_all.sh <corpus_dir> <work_dir> <site_out_dir>
# The corpus is only read as text; nothing from it is executed (python -I).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
CORPUS=$1; WORK=$2; SITE=$3
mkdir -p "$WORK/out" "$WORK/pkg" "$SITE"
step() { echo "::group::$1"; local t=$SECONDS; shift; "$@"; echo "($((SECONDS - t)) s)"; echo "::endgroup::"; }
step "1/7 titles and features"      python3 -I "$HERE/classify2.py" "$CORPUS" "$WORK/out/features.csv"
step "2/7 professions"              python3 -I "$HERE/select_domains.py" "$WORK/out/features.csv" "$WORK/out/selected.csv"
step "3/7 index"                    python3 -I "$HERE/build_package.py" "$CORPUS" "$WORK/out/selected.csv" "$WORK/pkg"
PKG=$(dirname "$(find "$WORK/pkg" -name 'INDEX_ALL_*_FEK_A.csv' | head -1)")
step "4/7 topics"                   python3 -I "$HERE/topic_scan.py" "$CORPUS" "$WORK/out/features.csv" "$WORK/out/topic_counts.csv"
step "5/7 references and events"    python3 -I "$HERE/net_scan.py" "$CORPUS" "$PKG" "$WORK/out/net_scan.json"
step "6/7 search data"              python3 -I "$HERE/build_site.py" "$CORPUS" "$PKG" "$WORK/out/features.csv" "$SITE"
step "7/7 page"                     python3 -I "$HERE/make_page.py" "$SITE/index.html"
mkdir -p "$SITE/fonts" && cp "$HERE"/fonts/*.woff2 "$SITE/fonts/"
echo "site ready: $SITE ($(du -sh "$SITE" | cut -f1))"
