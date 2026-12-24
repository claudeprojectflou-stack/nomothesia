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
# «Σε τι αναφέρεται»: a short label and, where the text allows, a longer description for every document (summaries.py writes
# v3/sum-1.json and names it in the manifest). If it fails the page still works: it shows the titles instead.
echo "::group::summaries: «σε τι αναφέρεται» of every document"
python3 -I "$HERE/summaries.py" "$CORPUS" "$WORK/out/features.csv" "$SITE/v3" || echo "::warning title=summaries::the summaries were not written: the page shows the titles instead"
python3 -I "$HERE/summaries_test.py" | tail -n 1 || echo "::warning title=summaries::the tests of the summaries failed"
# the diagram of the law network (netview.js): its logic and layout tested on its own and on real laws of this build
if command -v node >/dev/null 2>&1; then NETVIEW_V3="$SITE/v3" node "$HERE/netview.test.js" | tail -n 1 || echo "::warning title=network::the tests of the law network diagram failed"; fi
echo "::endgroup::"
# «Οδηγοί διαδικασιών» (pipeline/guides/*.json): the tests of the checkers on made-up texts and of the screen's logic, then the check of every
# reference of the guides against the law texts of THIS build (the phrases a guide relies on must be in the article; newer amending laws are
# searched for). Nothing here stops the build: a reference that fails is marked on the page («χρειάζεται επανέλεγχο») and the log names it.
echo "::group::guides: tests and check against the law texts"
python3 -I "$HERE/guides_test.py" | tail -n 1 || echo "::warning title=guides::the tests of the guides checker failed"
python3 -I "$HERE/guides_stale_test.py" | tail -n 1 || echo "::warning title=guides::the tests of the check for amended articles failed"
GUIDES_LOG="$WORK/out/guides.log"
if python3 -I "$HERE/guides.py" "$CORPUS" "$HERE/guides" "$SITE/v3" > "$GUIDES_LOG" 2>&1; then
  cat "$GUIDES_LOG"
  if grep -q "^  ΠΡΟΣΟΧΗ\|^  ΠΑΛΙΟ ΚΕΙΜΕΝΟ\|^ΣΦΑΛΜΑ οδηγών" "$GUIDES_LOG"; then
    echo "::warning title=Οδηγοί διαδικασιών::κάποιες παραπομπές των οδηγών χρειάζονται επανέλεγχο (δείτε το log): η σελίδα τις σημειώνει στον χρήστη"
  fi
else
  cat "$GUIDES_LOG"
  echo "::warning title=Οδηγοί διαδικασιών::οι οδηγοί δεν γράφτηκαν: η σελίδα θα δείχνει ότι δεν φόρτωσαν"
fi
if command -v node >/dev/null 2>&1; then node "$HERE/guides.test.js" "$SITE/v3/odigoi-1.json" | tail -n 1 || echo "::warning title=guides::the tests of the guides screen logic failed"; fi
echo "::endgroup::"
# «Μισθωτήρια» (pipeline/rules/misthotiria.json): the tests of the templates' logic and of their checker, then the check of every reference of
# the templates against the law texts of THIS build, with the same tools as the guides (the phrases a note relies on must be in the article;
# newer amending laws are searched for). Nothing here stops the build: a reference that fails is marked on the page («⚠», «χρειάζεται
# επανέλεγχο») and the log names it.
echo "::group::leases: tests and check against the law texts"
if command -v node >/dev/null 2>&1; then node "$HERE/leases.test.js" | tail -n 1 || echo "::warning title=leases::the tests of the lease templates failed"; fi
python3 -I "$HERE/leases_check_test.py" | tail -n 1 || echo "::warning title=leases::the tests of the lease templates checker failed"
LEASES_STATUS="$WORK/out/leases_status.json"
LEASES_LOG="$WORK/out/leases.log"
rm -f "$LEASES_STATUS"
if python3 -I "$HERE/leases_check.py" "$CORPUS" "$SITE/v3" "$LEASES_STATUS" > "$LEASES_LOG" 2>&1; then
  cat "$LEASES_LOG"
  if grep -q "^  ΠΡΟΣΟΧΗ\|^  ΠΑΛΙΟ ΚΕΙΜΕΝΟ\|^ΣΦΑΛΜΑ μισθωτηρίων" "$LEASES_LOG"; then
    echo "::warning title=Μισθωτήρια::κάποιες παραπομπές των προτύπων χρειάζονται επανέλεγχο (δείτε το log): η σελίδα τις σημειώνει στον χρήστη"
  fi
else
  cat "$LEASES_LOG"
  rm -f "$LEASES_STATUS"
  echo "::warning title=Μισθωτήρια::ο έλεγχος των προτύπων απέναντι στους νόμους δεν έτρεξε: η σελίδα δείχνει τα πρότυπα χωρίς ημερομηνία σύγκρισης"
fi
echo "::endgroup::"
# «Δικαιώματα εργαζομένου»: the calculator's own tests, then the check of the new ΦΕΚ against its rules (rules_watch.py).
# Neither stops the build: a failure goes to the log and to the page, which tells its users that the check did not run.
echo "::group::rules: tests and check of new legislation"
RULES_TESTS=""
if command -v node >/dev/null 2>&1; then
  if node "$HERE/rights.test.js" > "$WORK/out/rights_test.log" 2>&1; then RULES_TESTS=1; else RULES_TESTS=0; tail -n 25 "$WORK/out/rights_test.log"; fi
  tail -n 1 "$WORK/out/rights_test.log"
fi
python3 -I "$HERE/rules_watch_test.py" || echo "::warning title=rules_watch::the tests of the legislation check failed"
RULES_STATUS="$WORK/out/rules_status.json"
if ! python3 -I "$HERE/rules_watch.py" "$CORPUS" "$HERE/rules/ergasia.json" "$RULES_STATUS" ${RULES_TESTS:+--tests "$RULES_TESTS"}; then
  echo "::warning title=Έλεγχος νομοθεσίας::ο έλεγχος νέων νόμων για τον υπολογιστή δικαιωμάτων δεν ολοκληρώθηκε"
  echo '{"failed": true}' > "$RULES_STATUS"
fi
echo "::endgroup::"
# «Έλεγχος σύμβασης εργασίας»: the engine's own tests (the rules on many wordings), then the same check of new ΦΕΚ against ITS rules
# (rules/symvaseis.json). As above, neither stops the build: a failure goes to the log and to the page.
echo "::group::contract checker: tests and check of new legislation"
CONTRACT_TESTS=""
if command -v node >/dev/null 2>&1; then
  if node "$HERE/contract.test.js" > "$WORK/out/contract_test.log" 2>&1; then CONTRACT_TESTS=1; else CONTRACT_TESTS=0; tail -n 25 "$WORK/out/contract_test.log"; fi
  tail -n 1 "$WORK/out/contract_test.log"
fi
CONTRACT_STATUS="$WORK/out/contract_status.json"
if ! python3 -I "$HERE/rules_watch.py" "$CORPUS" "$HERE/rules/symvaseis.json" "$CONTRACT_STATUS" ${CONTRACT_TESTS:+--tests "$CONTRACT_TESTS"}; then
  echo "::warning title=Έλεγχος νομοθεσίας::ο έλεγχος νέων νόμων για τον έλεγχο συμβάσεων εργασίας δεν ολοκληρώθηκε"
  echo '{"failed": true}' > "$CONTRACT_STATUS"
fi
echo "::endgroup::"
# the registry of source links (sources.json): its tests, then the check that every link still answers.
# The check needs the internet, so it runs on GitHub Actions (or with SOURCES_ONLINE=1); elsewhere the page says that it did not run.
# Neither stops the build.
echo "::group::sources: tests and check of the links"
python3 -I "$HERE/sources_test.py" || echo "::warning title=sources::the tests of the registry of sources failed"
if command -v node >/dev/null 2>&1; then node "$HERE/sources_ui.test.js" | tail -n 1 || echo "::warning title=sources::the tests of the sources screen failed"; fi
SOURCES_STATUS="$WORK/out/sources_status.json"
if [ -n "${GITHUB_ACTIONS:-}" ] || [ -n "${SOURCES_ONLINE:-}" ]; then
  python3 -I "$HERE/sources_check.py" "$SOURCES_STATUS" || echo '{"checked": null, "items": {}}' > "$SOURCES_STATUS"
else
  python3 -I "$HERE/sources_check.py" "$SOURCES_STATUS" --offline
fi
echo "::endgroup::"
# «ΕΣΠΑ και επιδοτήσεις»: the tests of its logic, then the snapshot of the programmes that the page starts with. The live data come
# from the branch espa-data (espa/update.py, twice a day); the build takes its latest copy, so that the app has something to show
# offline and before its first update. Neither stops the build.
echo "::group::espa: tests and snapshot"
if command -v node >/dev/null 2>&1; then node "$HERE/espa.test.js" | tail -n 1 || echo "::warning title=espa::the tests of the ESPA screen failed"; fi
if command -v node >/dev/null 2>&1; then node "$HERE/espa_sw.test.js" | tail -n 1 || echo "::warning title=espa::the tests of the ESPA notifications (service worker) failed"; fi
ESPA_DIR="$WORK/espa"
mkdir -p "$ESPA_DIR"
if [ -n "${GITHUB_ACTIONS:-}" ] || [ -n "${ESPA_ONLINE:-}" ]; then
  ROOT=$(cd "$HERE/.." && pwd)
  if git -C "$ROOT" fetch --quiet --depth 1 origin espa-data 2>/dev/null; then
    git -C "$ROOT" show FETCH_HEAD:programs.json > "$ESPA_DIR/programs.json" 2>/dev/null || rm -f "$ESPA_DIR/programs.json"
    git -C "$ROOT" show FETCH_HEAD:changes.json > "$ESPA_DIR/changes.json" 2>/dev/null || rm -f "$ESPA_DIR/changes.json"
  else
    echo "::notice title=espa::no branch espa-data yet: the page starts without a snapshot and loads the live data"
  fi
fi
ls -l "$ESPA_DIR" | tail -n +2 || true
echo "::endgroup::"
step "7/7 page"                     python3 -I "$HERE/make_page.py" "$SITE/index.html" "$RULES_STATUS" "$SOURCES_STATUS" "$ESPA_DIR" "$CONTRACT_STATUS" "$LEASES_STATUS"
mkdir -p "$SITE/fonts" && cp "$HERE"/fonts/*.woff2 "$SITE/fonts/"
# document analysis (PDF, Word, photos read on the device): needs pipeline/ai/node_modules (npm ci)
if [ -d "$HERE/ai/node_modules/tesseract.js" ]; then
  step "documents: reader, pdf.js, OCR and QR" python3 -I "$HERE/doc/assets.py" "$SITE" "$HERE/ai/node_modules"
  if command -v node >/dev/null 2>&1; then node "$HERE/pdfw.test.mjs" | tail -n 1 || echo "::warning title=pdf::the tests of the PDF made from the text failed"; fi
fi
if [ -n "${AI_MODEL_DIR:-}" ]; then
  args=()
  [ -n "${AI_CACHE:-}" ] && args+=(--cache "$AI_CACHE")
  [ -n "${AI_CACHE_OUT:-}" ] && args+=(--cache-out "$AI_CACHE_OUT")
  step "AI: search by meaning"      python3 -I "$HERE/ai/embed.py" "$SITE" "$AI_MODEL_DIR" "$HERE/ai/node_modules" "${args[@]}"
fi
echo "site ready: $SITE ($(du -sh "$SITE" | cut -f1))"
