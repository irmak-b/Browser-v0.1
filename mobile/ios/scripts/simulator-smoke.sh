#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/build-simulator}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
if ! xcodebuild -project BrowserCore.xcodeproj -target BrowserCore -configuration Debug -sdk iphonesimulator CONFIGURATION_BUILD_DIR="$OUT" CODE_SIGNING_ALLOWED=NO build > "$OUT/xcode.log" 2>&1; then
  tail -n 120 "$OUT/xcode.log"
  grep 'error:' "$OUT/xcode.log" | head -n 12 | while IFS= read -r line; do printf '::error::%s\n' "$line"; done || true
  exit 1
fi
APP="$OUT/BrowserCore.app"
test ! -d "$APP/Resources"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist"
EXECUTABLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Info.plist")"
test -x "$APP/$EXECUTABLE"
lipo -info "$APP/$EXECUTABLE"
for file in Sources/BrowserCore/Resources/*; do cmp "$file" "$APP/FilterData/$(basename "$file")"; done
DEVICE="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin); print(next(x["udid"] for group in d["devices"].values() for x in group if x["name"].startswith("iPhone")))')"
xcrun simctl boot "$DEVICE" || true
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$OUT/BrowserCore.app"
xcrun simctl spawn "$DEVICE" defaults write com.browsercore.mobile filterSmokeReady -bool NO
SIMCTL_CHILD_BROWSERCORE_SMOKE=1 xcrun simctl launch "$DEVICE" com.browsercore.mobile
CONTAINER="$(xcrun simctl get_app_container "$DEVICE" com.browsercore.mobile data)"
PLIST="$CONTAINER/Library/Preferences/com.browsercore.mobile.plist"
for attempt in $(seq 1 90); do
  if [ -f "$PLIST" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :filterSmokeReady' "$PLIST" 2>/dev/null || true)" = true ]; then
    echo "WebKit CSS filter and site exception smoke check passed"
    exit 0
  fi
  sleep 2
done
echo "Filter compilation did not complete successfully" >&2
exit 1
