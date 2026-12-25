#!/usr/bin/env bash
# Every Node test of the site. GitHub (tests.yml) and tools/preflight.py both run this file.
# A skipped test is not a pass.
#   bash tools/run_tests.sh
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [ -z "${CHROME:-}" ] && command -v google-chrome >/dev/null; then CHROME=$(command -v google-chrome); export CHROME; fi
# Some pages are built from the template, and are tested against its real files.
if [ -z "${TEMPLATE_DIR:-}" ] && [ ! -d ../UniversalAppTemplate ]; then
  mkdir "$tmp/template"
  git archive origin/main | tar x -C "$tmp/template"
  export TEMPLATE_DIR="$tmp/template"
fi
for d in tools/credential tools/board; do (cd "$d" && npm ci --no-audit --no-fund --silent); done
node --test --test-reporter=spec --test-reporter-destination=stdout \
  tools/test/*.test.mjs tools/credential/test/*.test.mjs \
  tools/meet-events/test/*.test.mjs tools/session-recorder/test/*.test.mjs | tee "$tmp/tests.txt"
grep -qx 'ℹ skipped 0' "$tmp/tests.txt" || { echo 'A test was skipped.'; grep -E '﹣|# SKIP' "$tmp/tests.txt"; exit 1; }
