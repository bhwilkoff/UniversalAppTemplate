#!/bin/bash
# The operator keys for humanshaped.org, kept in the login Keychain (account
# "humanshaped", items "humanshaped:<name>"), never in the repository and no
# longer as files in ~/.humanshaped (Ben, December 10, 2026: "Move them to
# Keychain"). Values move only through pipes: never echoed to the terminal by
# hand, never on a command line, never written to a file.
#
#   tools/hs-key.sh get NAME          the value on stdout, for $( ) or a pipe
#   tools/hs-key.sh import NAME FILE  FILE into the Keychain, checked byte for
#                                     byte, then FILE goes to the Trash
#   tools/hs-key.sh has NAME          exit 0 if the Keychain holds it
#
# NAME: supabase-token, credential-key-1.json, cb-import-key, reminders-key.
# Values are stored base64-encoded so a multi-line key survives intact.
set -euo pipefail
ACCOUNT=humanshaped
NAMES=(supabase-token credential-key-1.json cb-import-key reminders-key)
die() { echo "hs-key: $*" >&2; exit 2; }
ok_name() { local n; for n in "${NAMES[@]}"; do [ "$n" = "$1" ] && return 0; done; die "unknown key name: $1"; }
item() { echo "$ACCOUNT:$1"; }
case "${1:-}" in
  get)
    ok_name "${2:-}"
    security find-generic-password -a "$ACCOUNT" -s "$(item "$2")" -w 2>/dev/null | base64 -D \
      || die "the Keychain has no $2 (tools/hs-key.sh import $2 FILE)" ;;
  has)
    ok_name "${2:-}"
    security find-generic-password -a "$ACCOUNT" -s "$(item "$2")" >/dev/null 2>&1 ;;
  import)
    ok_name "${2:-}"; f="${3:-}"; [ -s "$f" ] || die "no file at $f"
    v="$(base64 < "$f" | tr -d '\n')"
    printf 'add-generic-password -U -a %s -s %s -w %s\n' "$ACCOUNT" "$(item "$2")" "$v" | security -i >/dev/null
    v=""
    if cmp -s <("$0" get "$2") "$f"; then
      mv "$f" "$HOME/.Trash/$(basename "$f").moved-to-keychain-$(date +%Y%m%d%H%M%S)"
      echo "hs-key: $2 is in the Keychain (checked byte for byte); the file is in the Trash"
    else
      die "the Keychain copy of $2 does not match the file; the file stays where it is"
    fi ;;
  *) die "use: get NAME | has NAME | import NAME FILE" ;;
esac
