#!/usr/bin/env bash
# Every tools/test_*.py, found by name so a new one is never left out. In CI a skipped
# suite fails: a test that did not run is not a pass (docs/TESTING.md).
#   bash tools/test_tools.sh
# TOOLS_TESTS_LEAVE_OUT names suites that tools/preflight.json runs as checks of their own, because
# they need what a computer may not have. CI never sets it.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
for t in tools/test_*.py; do
  case " ${TOOLS_TESTS_LEAVE_OUT:-} " in *" $(basename "$t") "*) continue ;; esac
  out=$(python3 "$t" 2>&1); rc=$?
  last=$(printf '%s\n' "$out" | tail -1)
  case "$rc $last" in 75*|"0 "*SKIP\ *) skipped=1 ;; *) skipped=0 ;; esac
  if [ $rc -eq 0 ] && [ $skipped = 0 ]; then
    printf '  ok    %-34s %s\n' "$(basename "$t")" "$last"
  elif [ $skipped = 1 ]; then
    printf '  SKIP  %-34s %s\n' "$(basename "$t")" "$last"
    [ -n "${CI:-}" ] && fail=1
  else
    printf '  FAIL  %-34s\n' "$(basename "$t")"
    printf '%s\n' "$out" | tail -15 | sed 's/^/          /'
    fail=1
  fi
done
exit $fail
