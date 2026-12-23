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
    if [ -f "assets/$name" ]; then cp "assets/$name" "$d/"; else cp "supabase/functions/cohort-access/$name" "$d/"; fi
  done
done
cd "$W"
status=0
deno check --node-modules-dir=auto functions/*/index.ts || status=1
deno test --no-check --node-modules-dir=auto --allow-env --allow-read --allow-net refusals.test.ts || status=1
exit $status
