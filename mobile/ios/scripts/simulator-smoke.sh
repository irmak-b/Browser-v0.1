#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/build-simulator}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
if ! xcodebuild -project BrowserCore.xcodeproj -target BrowserCore -configuration Debug -sdk iphonesimulator CONFIGURATION_BUILD_DIR="$OUT" CODE_SIGNING_ALLOWED=NO SWIFT_ACTIVE_COMPILATION_CONDITIONS=DEBUG build > "$OUT/xcode.log" 2>&1; then
  tail -n 120 "$OUT/xcode.log"
  grep 'error:' "$OUT/xcode.log" | head -n 12 | while IFS= read -r line; do printf '::error::%s\n' "$line"; done || true
  exit 1
fi
APP="$OUT/BrowserCore.app"
test ! -d "$APP/Resources"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist"
EXECUTABLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Info.plist")"
test -x "$APP/$EXECUTABLE"
SIM_ARCHS="$(xcrun lipo -archs "$APP/$EXECUTABLE")"
echo "Simulator architectures: $SIM_ARCHS"
case " $SIM_ARCHS " in *" $(uname -m) "*) ;; *) echo "Simulator executable missing host architecture" >&2; exit 1 ;; esac
for file in Sources/BrowserCore/Resources/*; do cmp "$file" "$APP/FilterData/$(basename "$file")"; done
codesign --force --sign - --timestamp=none "$APP"
codesign --verify --strict "$APP"
DEVICE="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin); print(next(x["udid"] for group in d["devices"].values() for x in group if x["name"].startswith("iPhone")))')"
xcrun simctl boot "$DEVICE" || true
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$OUT/BrowserCore.app"
xcrun simctl spawn "$DEVICE" defaults write com.browsercore.mobile filterSmokeReady -bool NO
SIMCTL_CHILD_BROWSERCORE_SMOKE=1 xcrun simctl launch "$DEVICE" com.browsercore.mobile --browsercore-smoke
CONTAINER="$(xcrun simctl get_app_container "$DEVICE" com.browsercore.mobile data)"
PLIST="$CONTAINER/Library/Preferences/com.browsercore.mobile.plist"
STATUS="$CONTAINER/Documents/filter-smoke-status.txt"
for attempt in $(seq 1 90); do
  if [ -f "$STATUS" ] && grep -qx "fixture-success" "$STATUS"; then
    cat "$STATUS"
    echo "WebKit CSS filter and site exception smoke check passed"
    exit 0
  fi
  sleep 2
done
xcrun simctl spawn "$DEVICE" defaults read com.browsercore.mobile filterSmokeStatus || true
echo "Fixture status file:"
if [ -f "$STATUS" ]; then cat "$STATUS"; else echo "No app status file"; fi
DIAGNOSTICS="$OUT/diagnostics"
mkdir -p "$DIAGNOSTICS"
if [ -f "$STATUS" ]; then cp "$STATUS" "$DIAGNOSTICS/filter-smoke-status.txt"; fi
echo "Simulator app process state:"
xcrun simctl spawn "$DEVICE" launchctl list | grep -F 'com.browsercore.mobile' | tee "$DIAGNOSTICS/launchctl.txt" || true
echo "App debug startup/status keys:"
/usr/libexec/PlistBuddy -c 'Print :filterSmokeStartup' "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c 'Print :filterSmokeStatus' "$PLIST" 2>/dev/null || true
echo "Recent app launch/crash logs:"
xcrun simctl spawn "$DEVICE" log show --last 5m --style compact --predicate 'process == "BrowserCore" OR process == "ReportCrash" OR eventMessage CONTAINS[c] "BrowserCore"' 2>/dev/null | tail -n 300 | tee "$DIAGNOSTICS/launch-crash.log" || true
for report in "$HOME"/Library/Logs/DiagnosticReports/BrowserCore*.ips "$HOME"/Library/Logs/DiagnosticReports/BrowserCore*.crash; do
  if [ -f "$report" ]; then cp "$report" "$DIAGNOSTICS/"; fi
done
echo "WebKit filter fixture did not complete successfully" >&2
exit 1
