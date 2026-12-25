#!/usr/bin/env bash
# Every tools/test_*.py, found by name so a new one is never left out. In CI a skipped
# suite fails: a test that did not run is not a pass (docs/TESTING.md). Elsewhere a suite
# that exits 75 (the computer is busy) makes this exit 75, so it is not taken for a pass.
#   bash tools/test_tools.sh
# TOOLS_TESTS_LEAVE_OUT names suites that tools/preflight.json runs as checks of their own, because
# they need what a computer may not have. CI never sets it.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
busy=0
skips=""
for t in tools/test_*.py; do
  case " ${TOOLS_TESTS_LEAVE_OUT:-} " in *" $(basename "$t") "*) continue ;; esac
  out=$(python3 "$t" 2>&1); rc=$?
  last=$(printf '%s\n' "$out" | tail -1)
  case "$rc $last" in 75*|"0 "*SKIP\ *) skipped=1 ;; *) skipped=0 ;; esac
  if [ $rc -eq 0 ] && [ $skipped = 0 ]; then
    printf '  ok    %-34s %s\n' "$(basename "$t")" "$last"
  elif [ $skipped = 1 ]; then
    printf '  SKIP  %-34s %s\n' "$(basename "$t")" "$last"
    skips="$skips$(printf '  SKIP  %-34s %s' "$(basename "$t")" "$last")"$'\n'
    [ $rc -eq 75 ] && busy=1
    [ -n "${CI:-}" ] && fail=1
  else
    printf '  FAIL  %-34s\n' "$(basename "$t")"
    printf '%s\n' "$out" | tail -15 | sed 's/^/          /'
    fail=1
  fi
done
printf '%s' "$skips"      # again at the end, where whoever reads only the end still sees them
if [ $fail = 0 ] && [ $busy = 1 ] && [ -z "${CI:-}" ]; then
  echo "SKIPPED: a suite could not run on this computer now; its own line above says why"
  exit 75
fi
exit $fail
