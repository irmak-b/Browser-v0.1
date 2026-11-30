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
FIXTURE_LOG="$DIAGNOSTICS/fixture-server.log"
node scripts/fixture-server.mjs > "$FIXTURE_LOG" 2>&1 &
FIXTURE_PID=$!
cleanup_fixture_server() {
  kill "$FIXTURE_PID" 2>/dev/null || true
  wait "$FIXTURE_PID" 2>/dev/null || true
}
trap cleanup_fixture_server EXIT
for attempt in $(seq 1 40); do
  if grep -q '^READY [0-9][0-9]*$' "$FIXTURE_LOG"; then break; fi
  if ! kill -0 "$FIXTURE_PID" 2>/dev/null; then cat "$FIXTURE_LOG"; exit 1; fi
  sleep 0.25
done
PORT="$(sed -n 's/^READY \([0-9][0-9]*\)$/\1/p' "$FIXTURE_LOG" | head -n 1)"
if [ -z "$PORT" ]; then echo "Loopback fixture server failed to start" >&2; cat "$FIXTURE_LOG"; exit 1; fi
SMOKE_URL="http://localhost:$PORT/fixture?stage=initial"
printf 'Loopback WebKit fixture: %s\n' "$SMOKE_URL" | tee "$DIAGNOSTICS/fixture-url.txt"
SIMULATOR_INFO="$(python3 - <<'PY'
import json
import subprocess

devices = json.loads(subprocess.check_output(["xcrun", "simctl", "list", "devices", "available", "-j"], text=True))
runtimes = json.loads(subprocess.check_output(["xcrun", "simctl", "list", "runtimes", "-j"], text=True))["runtimes"]
for runtime_id, entries in devices["devices"].items():
    device = next((entry for entry in entries if entry["name"].startswith("iPhone")), None)
    runtime = next((entry for entry in runtimes if entry["identifier"] == runtime_id and entry.get("isAvailable")), None)
    if device and runtime:
        print(device["udid"], runtime["version"], runtime.get("bundlePath", ""), sep="\t")
        break
else:
    raise SystemExit("No available iPhone simulator runtime was found")
PY
)"
IFS=$'\t' read -r DEVICE SIMULATOR_VERSION SIMULATOR_RUNTIME_PATH <<< "$SIMULATOR_INFO"
printf 'Simulator runtime: iOS %s (%s)\n' "$SIMULATOR_VERSION" "$SIMULATOR_RUNTIME_PATH" | tee "$DIAGNOSTICS/runtime.txt"
xcrun simctl boot "$DEVICE" || true
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$OUT/BrowserCore.app"
xcrun simctl terminate "$DEVICE" com.browsercore.mobile || true
xcrun simctl spawn "$DEVICE" defaults write com.browsercore.mobile filterSmokeReady -bool NO
SWIFT_FALLBACK="$SIMULATOR_RUNTIME_PATH/Contents/Resources/RuntimeRoot/System/Cryptexes/OS/usr/lib/swift"
if [ "$SIMULATOR_VERSION" = "18.5" ] && [ -f "$SWIFT_FALLBACK/libswiftWebKit.dylib" ]; then
  LAUNCH_OUTPUT="$(SIMCTL_CHILD_DYLD_FALLBACK_LIBRARY_PATH="$SWIFT_FALLBACK" SIMCTL_CHILD_BROWSERCORE_SMOKE=1 SIMCTL_CHILD_BROWSERCORE_SMOKE_URL="$SMOKE_URL" xcrun simctl launch "$DEVICE" com.browsercore.mobile --browsercore-smoke "$SMOKE_URL" 2> "$DIAGNOSTICS/launch.stderr")"
else
  LAUNCH_OUTPUT="$(SIMCTL_CHILD_BROWSERCORE_SMOKE=1 SIMCTL_CHILD_BROWSERCORE_SMOKE_URL="$SMOKE_URL" xcrun simctl launch "$DEVICE" com.browsercore.mobile --browsercore-smoke "$SMOKE_URL" 2> "$DIAGNOSTICS/launch.stderr")"
fi
printf '%s\n' "$LAUNCH_OUTPUT" | tee "$DIAGNOSTICS/launch.stdout"
APP_PID="$(printf '%s\n' "$LAUNCH_OUTPUT" | sed -n 's/.*: \([0-9][0-9]*\)$/\1/p' | tail -n 1)"
CONTAINER="$(xcrun simctl get_app_container "$DEVICE" com.browsercore.mobile data)"
PLIST="$CONTAINER/Library/Preferences/com.browsercore.mobile.plist"
STATUS="$CONTAINER/Documents/filter-smoke-status.txt"
for attempt in $(seq 1 15); do
  if [ -f "$STATUS" ]; then break; fi
  if [ -n "$APP_PID" ] && ! xcrun simctl spawn "$DEVICE" ps -p "$APP_PID" > "$DIAGNOSTICS/process.txt" 2>&1; then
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
    STATS="$(curl --max-time 5 -fsS "http://127.0.0.1:$PORT/stats")"
    printf '%s\n' "$STATS" | tee "$DIAGNOSTICS/fixture-stats.json"
    printf '%s\n' "$STATS" | python3 -c 'import json,sys; s=json.load(sys.stdin); assert s == {"fixtureInitialGets":1,"fixtureAllowedGets":1,"blockedInitialGets":0,"blockedAllowedGets":1,"allowedInitialGets":1,"allowedAllowedGets":1}, s'
    echo "WebKit CSS filter and site exception smoke check passed"
    exit 0
  fi
  sleep 2
done
xcrun simctl spawn "$DEVICE" defaults read com.browsercore.mobile filterSmokeStatus || true
echo "Fixture status file:"
if [ -f "$STATUS" ]; then cat "$STATUS"; else echo "No app status file"; fi
if [ -f "$STATUS" ]; then cp "$STATUS" "$DIAGNOSTICS/filter-smoke-status.txt"; fi
curl --max-time 5 -fsS "http://127.0.0.1:$PORT/stats" | tee "$DIAGNOSTICS/fixture-stats.json" || true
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
