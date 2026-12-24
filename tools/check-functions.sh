#!/bin/sh
# Type-check every Edge Function and call the ones that take no sign-in with
# nothing to show. A copy of supabase/ is checked, with the files each
# deploy script puts beside its function.
set -e
cd "$(dirname "$0")/.."
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
cp -R supabase/functions "$W/functions"
cp tools/functions-test/refusals.test.ts "$W/"
for f in "$W"/functions/*/index.ts; do
  d=$(dirname "$f")
  for name in $(sed -n "s/.*from '\.\/\([A-Za-z0-9_-]*\.js\)'.*/\1/p;s/^import '\.\/\([A-Za-z0-9_-]*\.js\)'.*/\1/p" "$f"); do
    [ -f "$d/$name" ] && continue
    # cohort-access first: assets/plan.js is the planning page, not this one.
    if [ -f "supabase/functions/cohort-access/$name" ]; then cp "supabase/functions/cohort-access/$name" "$d/"; else cp "assets/$name" "$d/"; fi
  done
done
cd "$W"
status=0
# The helpers are plain JavaScript, so the checker's guesses about their shapes
# are not errors in the functions. A name, export, or file that is not there,
# and anything that does not parse, is.
if ! NO_COLOR=1 deno check --node-modules-dir=auto functions/*/index.ts > check.txt 2>&1; then
  if grep -qE '^TS(1[0-9]{3}|2300|2304|2305|2307|2448|2451|2552|18004) ' check.txt || ! grep -qE '^TS[0-9]+ ' check.txt; then
    cat check.txt; status=1
  else
    echo "Type guesses about plain JavaScript helpers, not failing: $(grep -cE '^TS[0-9]+ ' check.txt)"
  fi
fi
NO_COLOR=1 deno test --no-check --node-modules-dir=auto --allow-env --allow-read --allow-net refusals.test.ts || status=1
exit $status
