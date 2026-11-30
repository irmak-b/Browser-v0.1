#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/build-simulator}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
DIAGNOSTICS="$OUT/diagnostics"
mkdir -p "$DIAGNOSTICS"
if ! xcodebuild -project BrowserCore.xcodeproj -target BrowserCore -configuration Debug -sdk iphonesimulator CONFIGURATION_BUILD_DIR="$OUT" CODE_SIGNING_ALLOWED=NO SWIFT_ACTIVE_COMPILATION_CONDITIONS=DEBUG build > "$OUT/xcode.log" 2>&1; then
  tail -n 120 "$OUT/xcode.log"
  grep 'error:' "$OUT/xcode.log" | head -n 12 | while IFS= read -r line; do printf '::error::%s\n' "$line"; done || true
  cp "$OUT/xcode.log" "$DIAGNOSTICS/simulator-xcode.log"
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
vtool -show-build "$APP/$EXECUTABLE" > "$DIAGNOSTICS/executable-build.txt" 2>&1 || true
nm "$APP/$EXECUTABLE" | grep ' _main$' > "$DIAGNOSTICS/executable-main.txt" || true
otool -L "$APP/$EXECUTABLE" > "$DIAGNOSTICS/executable-libraries.txt" 2>&1 || true
otool -l "$APP/$EXECUTABLE" | grep -A 4 'cmd LC_RPATH' > "$DIAGNOSTICS/executable-rpaths.txt" || true
DEVICE="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin); print(next(x["udid"] for group in d["devices"].values() for x in group if x["name"].startswith("iPhone")))')"
xcrun simctl boot "$DEVICE" || true
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$OUT/BrowserCore.app"
xcrun simctl spawn "$DEVICE" defaults write com.browsercore.mobile filterSmokeReady -bool NO
LAUNCH_OUTPUT="$(SIMCTL_CHILD_BROWSERCORE_SMOKE=1 xcrun simctl launch "$DEVICE" com.browsercore.mobile --browsercore-smoke 2> "$DIAGNOSTICS/launch.stderr")"
printf '%s\n' "$LAUNCH_OUTPUT" | tee "$DIAGNOSTICS/launch.stdout"
APP_PID="$(printf '%s\n' "$LAUNCH_OUTPUT" | sed -n 's/.*: \([0-9][0-9]*\)$/\1/p' | tail -n 1)"
CONTAINER="$(xcrun simctl get_app_container "$DEVICE" com.browsercore.mobile data)"
PLIST="$CONTAINER/Library/Preferences/com.browsercore.mobile.plist"
STATUS="$CONTAINER/Documents/filter-smoke-status.txt"
for attempt in $(seq 1 15); do
  if [ -f "$STATUS" ]; then break; fi
  if [ -n "$APP_PID" ] && ! xcrun simctl spawn "$DEVICE" launchctl list | awk -v pid="$APP_PID" '$1 == pid {found=1} END {exit !found}'; then
    echo "Simulator app exited before writing smoke startup status (PID $APP_PID)." >&2
    break
  fi
  sleep 1
done
if [ ! -f "$STATUS" ]; then
  xcrun simctl spawn "$DEVICE" log show --last 5m --style compact --predicate 'process == "BrowserCore" OR process == "ReportCrash" OR eventMessage CONTAINS[c] "BrowserCore" OR subsystem == "com.browsercore.mobile"' 2>/dev/null | tail -n 300 | tee "$DIAGNOSTICS/launch-crash.log" || true
  DEVICE_REPORTS="$HOME/Library/Developer/CoreSimulator/Devices/$DEVICE/data/Library/Logs/CrashReporter"
  for report in "$DEVICE_REPORTS"/BrowserCore*.ips "$DEVICE_REPORTS"/BrowserCore*.crash "$HOME"/Library/Logs/DiagnosticReports/BrowserCore*.ips "$HOME"/Library/Logs/DiagnosticReports/BrowserCore*.crash; do
    if [ -f "$report" ]; then cp "$report" "$DIAGNOSTICS/"; fi
  done
  exit 1
fi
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
if [ -f "$STATUS" ]; then cp "$STATUS" "$DIAGNOSTICS/filter-smoke-status.txt"; fi
echo "Simulator app process state:"
xcrun simctl spawn "$DEVICE" launchctl list | grep -F 'com.browsercore.mobile' | tee "$DIAGNOSTICS/launchctl.txt" || true
echo "App debug startup/status keys:"
/usr/libexec/PlistBuddy -c 'Print :filterSmokeStartup' "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c 'Print :filterSmokeStatus' "$PLIST" 2>/dev/null || true
echo "Recent app launch/crash logs:"
xcrun simctl spawn "$DEVICE" log show --last 5m --style compact --predicate 'process == "BrowserCore" OR process == "ReportCrash" OR eventMessage CONTAINS[c] "BrowserCore" OR subsystem == "com.browsercore.mobile"' 2>/dev/null | tail -n 300 | tee "$DIAGNOSTICS/launch-crash.log" || true
DEVICE_REPORTS="$HOME/Library/Developer/CoreSimulator/Devices/$DEVICE/data/Library/Logs/CrashReporter"
for report in "$DEVICE_REPORTS"/BrowserCore*.ips "$DEVICE_REPORTS"/BrowserCore*.crash "$HOME"/Library/Logs/DiagnosticReports/BrowserCore*.ips "$HOME"/Library/Logs/DiagnosticReports/BrowserCore*.crash; do
  if [ -f "$report" ]; then cp "$report" "$DIAGNOSTICS/"; fi
done
echo "WebKit filter fixture did not complete successfully" >&2
exit 1
