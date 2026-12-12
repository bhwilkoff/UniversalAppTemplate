#!/bin/bash
# serve.sh <device-udid> [bundle-id]   Start the device server on a real iPhone/iPad.
# It ends itself after HSD_IDLE_MIN idle minutes (default 10) or HSD_HOURS (default 2);
# end it sooner with ./hsd stop. The device shows "Automation Running" while it runs.
# Needs: xcodegen, Xcode, DEVICE_SERVER_TEAM (Apple team ID), HSD_PREFIX (reverse-DNS
# prefix you own). The first run on a device asks for its passcode once
# ("Enable UI Automation").
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); U=${1:?device udid}; B=${2:-com.apple.springboard}
: "${DEVICE_SERVER_TEAM:?set DEVICE_SERVER_TEAM to your Apple team ID}"
: "${HSD_PREFIX:?set HSD_PREFIX, e.g. com.yourname}"
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}
S=${TMPDIR:-/tmp}/hsd-$U; mkdir -p "$S"
if [ ! -d "$S/build/Build/Products" ] || [ "$D/UITests/DeviceServer.swift" -nt "$S/built" ]; then
  (cd "$D" && xcodegen generate --spec project.yml --project "$S" --quiet)
  xcodebuild build-for-testing -project "$S/DeviceServer.xcodeproj" -scheme DeviceServerUITests \
    -destination "id=$U" -derivedDataPath "$S/build" -allowProvisioningUpdates \
    DEVELOPMENT_TEAM="$DEVICE_SERVER_TEAM" HSD_PREFIX="$HSD_PREFIX" -quiet && touch "$S/built"
fi
pkill -f "hsd-$U/DeviceServer.xcodeproj" 2>/dev/null || true
: > "$S/log"
TEST_RUNNER_HSD_BUNDLE="$B" TEST_RUNNER_HSD_HOURS="${HSD_HOURS:-2}" TEST_RUNNER_HSD_IDLE_MIN="${HSD_IDLE_MIN:-10}" nohup xcodebuild test-without-building \
  -project "$S/DeviceServer.xcodeproj" -scheme DeviceServerUITests -destination "id=$U" \
  -derivedDataPath "$S/build" DEVELOPMENT_TEAM="$DEVICE_SERVER_TEAM" HSD_PREFIX="$HSD_PREFIX" >> "$S/log" 2>&1 &
for i in $(seq 1 120); do
  line=$(grep -m1 "HSD ready" "$S/log" | tr -d '\r' || true)
  if [ -n "$line" ]; then
    port=$(sed -E 's/.*port ([0-9]+).*/\1/' <<<"$line")
    for try in $(seq 1 30); do
      for ip in $(sed -E 's/.*ips //' <<<"$line" | tr ',' '\n' | sed 's/.*=//'); do
        if curl -s -m 2 "http://$ip:$port/ping" | grep -q pong; then echo "http://$ip:$port" > "$S/url"; echo "ready: http://$ip:$port"; exit 0; fi
      done
      sleep 1
    done
    echo "server up but no address answered: $line" >&2; exit 1
  fi
  grep -qE "TEST EXECUTE FAILED|error:" "$S/log" && { grep -E "error:|FAILED" "$S/log" | tail -5 >&2; exit 1; }
  sleep 1
done
echo "no ready line in 120s; see $S/log (a passcode prompt on the device?)" >&2; exit 1
