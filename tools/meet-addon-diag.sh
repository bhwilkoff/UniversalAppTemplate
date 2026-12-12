#!/bin/bash
# Seeing inside a Meet add-on's frames while building and testing it (skill google-meet-addon,
# "Seeing inside the frames"). Generic: the add-on and a Worker route of yours do the work; this
# is only the operator's side. Claude in Chrome cannot reach Meet's cross-site frames, so each frame
# reports to your Worker while one call is switched on with a key kept in the login Keychain; the key
# moves only through pipes, never echoed and never on a command line.
#
# Environment (required): DIAG_URL   your Worker's origin, e.g. https://your-rooms.example.workers.dev
#                         DIAG_WORKER_DIR  the Worker folder for `cf.sh wrangler --dir` (keygen only)
# Optional: DIAG_ACCOUNT / DIAG_ITEM name the Keychain item (default account "app", item "app:DIAG_KEY").
# Your Worker answers /diag/<code> with op=switch, op=ask, op=read (Bearer DIAG_KEY) and keeps entries about an hour.
#
#   tools/meet-addon-diag.sh keygen               make DIAG_KEY: into the Keychain and the Worker
#   tools/meet-addon-diag.sh on abc-defg-hij [60] switch that call on for N minutes (at most 120)
#   tools/meet-addon-diag.sh off abc-defg-hij     switch it off
#   tools/meet-addon-diag.sh snap abc-defg-hij    ask every frame in the call for a snapshot of what it shows
#   tools/meet-addon-diag.sh read abc-defg-hij [since]   what the frames sent, as JSON lines
set -euo pipefail
W="${DIAG_URL:?set DIAG_URL to your Worker origin}"
ACCOUNT="${DIAG_ACCOUNT:-app}"; ITEM="${DIAG_ITEM:-app:DIAG_KEY}"
DIR="$(cd "$(dirname "$0")" && pwd)"
die() { echo "diag: $*" >&2; exit 1; }
key_header() { printf 'Authorization: Bearer %s\n' "$(security find-generic-password -a "$ACCOUNT" -s "$ITEM" -w)"; }
call() { key_header | curl -sf -X "$1" -H @- "$W/diag/$2?$3"; }
code_ok() { [[ "${1:-}" =~ ^[a-z]{3}-[a-z]{4}-[a-z]{3}$ ]] || die "a Meet code, like abc-defg-hij"; }
case "${1:-}" in
  keygen)
    v="$(openssl rand -hex 24)"
    printf 'add-generic-password -U -a %s -s %s -w %s\n' "$ACCOUNT" "$ITEM" "$v" | security -i >/dev/null
    printf "%s" "$v" | "$DIR/cf.sh" wrangler --dir "${DIAG_WORKER_DIR:?set DIAG_WORKER_DIR}" secret put DIAG_KEY >/dev/null
    v=""; echo "DIAG_KEY is in the Keychain and the Worker." ;;
  on) code_ok "${2:-}"; call POST "$2" "op=switch&minutes=${3:-60}"; echo ;;
  off) code_ok "${2:-}"; call POST "$2" "op=switch&minutes=0"; echo ;;
  snap) code_ok "${2:-}"; call POST "$2" "op=ask"; echo ;;
  read) code_ok "${2:-}"; call GET "$2" "op=read&since=${3:-0}" | python3 -c '
import json, sys, datetime
d = json.load(sys.stdin)
print("on" if d["on"] else "off", "| entries up to", d["seq"])
for e in d["entries"]:
    t = datetime.datetime.fromtimestamp(e["t"] / 1000).strftime("%H:%M:%S")
    print(e["n"], t, e["f"] + "/" + e["id"], e["k"], e["m"] if e["k"] != "snap" else "(snapshot, " + str(len(e["m"])) + " chars: tools/meet-addon-diag.sh snapshot CODE " + str(e["n"]) + ")")
' ;;
  snapshot) code_ok "${2:-}"; call GET "$2" "op=read&since=$(( ${3:?the entry number} - 1 ))" | python3 -c '
import json, sys
e = json.load(sys.stdin)["entries"][0]
print(json.dumps(json.loads(e["m"]), indent=1)[:60000])' ;;
  *) sed -n 2,22p "$0"; exit 1 ;;
esac
