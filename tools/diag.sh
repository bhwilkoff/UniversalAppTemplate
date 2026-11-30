#!/bin/bash
# Seeing inside the Meet add-on while building and testing it (ADDON-DESIGN.md,
# "Seeing inside the add-on"). One call at a time, switched on with a key kept
# in the login Keychain; the key moves only through pipes, never echoed and
# never on a command line.
#
#   tools/diag.sh keygen               make DIAG_KEY: into the Keychain and the rooms worker
#   tools/diag.sh on abc-defg-hij [60] switch that call on for N minutes (at most 120)
#   tools/diag.sh off abc-defg-hij     switch it off (erased an hour later)
#   tools/diag.sh snap abc-defg-hij    ask every frame in the call for a snapshot of what it shows
#   tools/diag.sh read abc-defg-hij [since]   what the frames sent, as JSON lines
set -euo pipefail
W="https://humanshaped-rooms.benwilkoff.workers.dev"
ACCOUNT="humanshaped"; ITEM="humanshaped:DIAG_KEY"
DIR="$(cd "$(dirname "$0")" && pwd)"
die() { echo "diag: $*" >&2; exit 1; }
key_header() { printf 'Authorization: Bearer %s\n' "$(security find-generic-password -a "$ACCOUNT" -s "$ITEM" -w)"; }
call() { key_header | curl -sf -X "$1" -H @- "$W/diag/$2?$3"; }
code_ok() { [[ "${1:-}" =~ ^[a-z]{3}-[a-z]{4}-[a-z]{3}$ ]] || die "a Meet code, like abc-defg-hij"; }
case "${1:-}" in
  keygen)
    v="$(openssl rand -hex 24)"
    printf 'add-generic-password -U -a %s -s %s -w %s\n' "$ACCOUNT" "$ITEM" "$v" | security -i >/dev/null
    printf '%s' "$v" | (cd "$DIR/rooms" && npx --yes wrangler@4 secret put DIAG_KEY >/dev/null)
    v=""; echo "DIAG_KEY is in the Keychain and the rooms worker." ;;
  on) code_ok "${2:-}"; call POST "$2" "op=switch&minutes=${3:-60}"; echo ;;
  off) code_ok "${2:-}"; call POST "$2" "op=switch&minutes=0"; echo ;;
  snap) code_ok "${2:-}"; call POST "$2" "op=ask"; echo ;;
  read) code_ok "${2:-}"; call GET "$2" "op=read&since=${3:-0}" | python3 -c '
import json, sys, datetime
d = json.load(sys.stdin)
print("on" if d["on"] else "off", "| entries up to", d["seq"])
for e in d["entries"]:
    t = datetime.datetime.fromtimestamp(e["t"] / 1000).strftime("%H:%M:%S")
    print(e["n"], t, e["f"] + "/" + e["id"], e["k"], e["m"] if e["k"] != "snap" else "(snapshot, " + str(len(e["m"])) + " chars: tools/diag.sh snapshot CODE " + str(e["n"]) + ")")
' ;;
  snapshot) code_ok "${2:-}"; call GET "$2" "op=read&since=$(( ${3:?the entry number} - 1 ))" | python3 -c '
import json, sys
e = json.load(sys.stdin)["entries"][0]
print(json.dumps(json.loads(e["m"]), indent=1)[:60000])' ;;
  *) sed -n 2,13p "$0"; exit 1 ;;
esac
