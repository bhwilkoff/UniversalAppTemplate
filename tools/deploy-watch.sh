#!/bin/sh
# Deploy the watch Edge Function with its pure logic beside it
# (assets/watch-lib.js). verify_jwt is off: the caller is Supabase Cron, which
# sends x-reminders-key.
set -e
cd "$(dirname "$0")/.."
F=supabase/functions/watch
cp assets/watch-lib.js "$F/"
trap 'rm -f "$F/watch-lib.js"' EXIT
SUPABASE_ACCESS_TOKEN="$("$(dirname "$0")/hs-key.sh" get supabase-token | tr -d '\n\r ')" \
  npx -y supabase@latest functions deploy watch --project-ref bifrieqzkihuxfzttgvd --no-verify-jwt --use-api --yes
