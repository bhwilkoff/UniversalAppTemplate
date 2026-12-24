#!/usr/bin/env bash
# The newest Xcode on the image that is NOT a beta (owner, 2026-10-08: "always build for the
# current version of Xcode that is publicly available (never the betas)"; a Release Candidate
# counts as final). Version names such as Xcode_27.1.app can be links to a beta, so the
# resolved path is what is judged. The runner label is in reusable-apple-runner.yml.
set -euo pipefail
apps="${XCODE_APPS_DIR:-/Applications}"   # tests point this at a made-up folder
XC=""
# The owner's own Mac (mac-runner): use the Xcode it has, without sudo, and still never a beta.
if [ "${RUNNER_ENVIRONMENT:-}" = self-hosted ]; then
  XC="$(cd "$(xcode-select -p)/../.." && pwd -P)"
  case "$(basename "$XC")" in *[Bb]eta*) echo "::error::this Mac's Xcode is a beta"; exit 1 ;; esac
  echo "DEVELOPER_DIR=$XC/Contents/Developer" >> "$GITHUB_ENV"
  "$XC/Contents/Developer/usr/bin/xcodebuild" -version
  exit 0
fi
while IFS= read -r app; do
  real="$(cd "$app" && pwd -P)"
  case "$(basename "$real")" in *[Bb]eta*) continue ;; esac
  XC="$real"
done < <(ls -d "$apps"/Xcode_*.app 2>/dev/null | sort -V)
[ -n "$XC" ] || { echo "::error::no non-beta Xcode on this image"; exit 1; }
echo "Selected Xcode: $XC"
sudo xcode-select -s "$XC"
echo "DEVELOPER_DIR=$XC/Contents/Developer" >> "$GITHUB_ENV"
"$XC/Contents/Developer/usr/bin/xcodebuild" -version
# An SDK older than iOS 27.1 runs an app boxed on the iPhone Duo, and nothing else would say so.
SDK="$("$XC/Contents/Developer/usr/bin/xcodebuild" -showsdks | grep -o 'iphoneos[0-9.]*' | sort -V | tail -1 || true)"
echo "iOS SDK: ${SDK:-none}"
case "$SDK" in
  iphoneos27.[1-9]*|iphoneos2[89]*|iphoneos[3-9][0-9]*) ;;
  *) echo "::warning::${SDK:-no iOS SDK} predates iOS 27.1: on iPhone Duo the app runs boxed." ;;
esac
