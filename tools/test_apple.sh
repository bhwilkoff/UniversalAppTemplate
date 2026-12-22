#!/bin/sh
# The Apple unit tests, on the Mac itself: no simulator, nothing signed, no window.
# CI runs this on a macOS runner (.github/workflows/apple-tests.yml).
set -e
cd "$(dirname "$0")/.."
command -v xcodegen >/dev/null || { echo "FAIL: install xcodegen (brew install xcodegen)"; exit 1; }
spec=project.yml
name=$(sed -n 's/^name: *//p' "$spec")
xcodegen generate --quiet
exec xcodebuild test -project "$name.xcodeproj" -scheme "$name" -destination 'platform=macOS' \
  -derivedDataPath "${DERIVED_DATA:-build/apple-tests}" CODE_SIGNING_ALLOWED=NO
