#!/usr/bin/env bash
# Builds the search page and its data from a corpus folder (gr/ + codes/, the layout of legalize-gr).
# Usage: pipeline/build_all.sh <corpus_dir> <work_dir> <site_out_dir>
# The corpus is only read as text; nothing from it is executed (python -I).
# With pipeline/ai/node_modules installed (npm ci --prefix pipeline/ai) it also adds the document analysis
# (doc/: pdf.js, the OCR and the QR reader, see pipeline/doc/assets.py).
# With AI_MODEL_DIR set (the trimmed model of pipeline/ai/trim_model.py) it also adds the search by meaning:
# vectors for every article, the model and its libraries (pipeline/ai/node_modules, from npm ci).
# AI_CACHE / AI_CACHE_OUT: vectors of an earlier build, so that only new articles are embedded again.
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
# document analysis (PDF, Word, photos read on the device): needs pipeline/ai/node_modules (npm ci)
if [ -d "$HERE/ai/node_modules/tesseract.js" ]; then
  step "documents: reader, pdf.js, OCR and QR" python3 -I "$HERE/doc/assets.py" "$SITE" "$HERE/ai/node_modules"
fi
if [ -n "${AI_MODEL_DIR:-}" ]; then
  args=()
  [ -n "${AI_CACHE:-}" ] && args+=(--cache "$AI_CACHE")
  [ -n "${AI_CACHE_OUT:-}" ] && args+=(--cache-out "$AI_CACHE_OUT")
  step "AI: search by meaning"      python3 -I "$HERE/ai/embed.py" "$SITE" "$AI_MODEL_DIR" "$HERE/ai/node_modules" "${args[@]}"
fi
echo "site ready: $SITE ($(du -sh "$SITE" | cut -f1))"
