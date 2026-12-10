#!/bin/bash
# see.sh <app name> [window title substring] [out.png]
# Look at ONE app's window on the Mac, whatever is in front, by window id
# (tools/mac_window_shot.swift, "winshot"). Prints the path, or exits 1 and
# says why. A blank (all dark) capture is a failure, never a picture: it means
# the harness is wrong, not that the screen is locked.
#
# Why not the screenshot tool: computer-use screenshots show only the apps
# granted to the session, so with another app in front (or a full-screen app in
# its own Space) they came back black (measured, December 10, 2026), and twice
# that was read as "the screen is locked". It was not.
set -euo pipefail
D=$(cd "$(dirname "$0")/../.." && pwd)
BIN=${TMPDIR:-/tmp}/hs-bin; mkdir -p "$BIN"
[ "$BIN/winshot" -nt "$D/tools/mac_window_shot.swift" ] || swiftc -O "$D/tools/mac_window_shot.swift" -o "$BIN/winshot"
APP=${1:?app name, e.g. Zoom}; TITLE=${2:-}; OUT=${3:-${TMPDIR:-/tmp}/see-$(echo "$APP" | tr -cd 'A-Za-z0-9').png}
"$BIN/winshot" "$APP" "$TITLE" "$OUT" --min-width 300 >&2
# Blank check: shrink to 16x16 and read the pixels; all near-black fails.
sips -s format bmp -Z 16 "$OUT" --out "$OUT.bmp" >/dev/null
ok=0; python3 - "$OUT.bmp" <<'PY' || ok=1
import sys
b = open(sys.argv[1], 'rb').read()
off = int.from_bytes(b[10:14], 'little'); px = b[off:]
mx = max(px) if px else 0
sys.exit(0 if mx > 24 else 1)
PY
rm -f "$OUT.bmp"
[ $ok -eq 0 ] || { echo "blank capture of $APP: fix the harness before going on" >&2; exit 1; }
echo "$OUT"
