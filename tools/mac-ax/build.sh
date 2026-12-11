#!/bin/bash
# Build the background-UI helpers into ${OUT:-$TMPDIR}. Run once per machine.
#   axdrive  read/press a Mac app's controls through Accessibility (no focus change)
#   axat     describe/press the element at a screen point
#   axnth    press the Nth button whose label is exactly X
#   axfocus  focus a text field by its label; typepid types into it
#   axset    set a field's value at a point (does not fire input events)
#   keymod   one key with modifiers to one app; keypid plain keys to one app
#   movepid  a pointer move posted to one app
set -e
OUT="${OUT:-${TMPDIR:-/tmp}}"
cd "$(dirname "$0")"
for f in axdrive axat axnth axfocus axset keymod keypid movepid typepid; do
  [ -f "$f.swift" ] && swiftc -O "$f.swift" -o "$OUT/$f" && echo "built $f"
done
