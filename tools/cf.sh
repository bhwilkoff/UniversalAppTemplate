#!/bin/bash
# Deploying humanshaped.org's Cloudflare Workers without a login that runs out.
# wrangler's own login (OAuth, kept encrypted with a key in the Keychain) expires
# or is replaced, and then every deploy stops at "You are not authenticated"
# (November 30, 2026). A Cloudflare API token does not expire unless revoked, so
# it lives in the login Keychain and wrangler is handed it in its environment.
# The token moves only through pipes: never echoed, never on a command line.
#
#   pbpaste | tools/cf.sh store && pbcopy < /dev/null   the token you copied, into the Keychain
#   tools/cf.sh check                                  is the stored token active (says so, never shows it)
#   tools/cf.sh wrangler deploy                        wrangler in tools/rooms, with the token
#   tools/cf.sh wrangler secret put NAME < value       any wrangler command, the same way
set -euo pipefail
ACCOUNT="humanshaped"; ITEM="humanshaped:CLOUDFLARE_API_TOKEN"
DIR="$(cd "$(dirname "$0")" && pwd)"
die() { echo "cf: $*" >&2; exit 1; }
kc_get() { security find-generic-password -a "$ACCOUNT" -s "$ITEM" -w 2>/dev/null || die "no token in the Keychain yet: pbpaste | tools/cf.sh store"; }
case "${1:-}" in
  store)
    IFS= read -r v || true
    v="$(printf '%s' "$v" | tr -d '[:space:]')"
    [[ "$v" =~ ^[A-Za-z0-9_-]{30,80}$ ]] || die "that does not look like a Cloudflare API token (copy it again, then run this)"
    printf 'add-generic-password -U -a %s -s %s -w %s\n' "$ACCOUNT" "$ITEM" "$v" | security -i >/dev/null
    v=""; "$0" check ;;
  check)
    printf 'Authorization: Bearer %s\n' "$(kc_get)" | curl -s -H @- https://api.cloudflare.com/client/v4/user/tokens/verify \
      | python3 -c 'import json,sys; d=json.load(sys.stdin); r=d.get("result") or {}; print("Cloudflare token:", r.get("status","refused"), "| expires:", r.get("expires_on") or "never") if d.get("success") else (print("Cloudflare refused the stored token:", [e.get("message") for e in d.get("errors",[])]), sys.exit(1))' ;;
  wrangler)
    shift
    cd "$DIR/rooms"
    CLOUDFLARE_API_TOKEN="$(kc_get)" npx --yes wrangler "$@" ;;
  *) sed -n 2,14p "$0"; exit 1 ;;
esac
