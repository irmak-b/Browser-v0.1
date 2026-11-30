#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$PWD/build-local}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
STAGE="$(mktemp -d "$OUT/stage.XXXXXXXX")"
trap 'rm -rf -- "$STAGE"' EXIT
if ! xcodebuild -project BrowserCore.xcodeproj -target BrowserCore -configuration Release -sdk iphoneos CONFIGURATION_BUILD_DIR="$STAGE/device" CODE_SIGNING_ALLOWED=NO build > "$STAGE/xcode.log" 2>&1; then
  tail -n 120 "$STAGE/xcode.log"
  grep 'error:' "$STAGE/xcode.log" | head -n 12 | while IFS= read -r line; do printf '::error::%s\n' "$line"; done || true
  exit 1
fi
mkdir -p "$STAGE/ipa/Payload"
cp -R "$STAGE/device/BrowserCore.app" "$STAGE/ipa/Payload/"
(cd "$STAGE/ipa" && zip -qry "$STAGE/BrowserCore-unsigned.ipa" Payload)
unzip -Z1 "$STAGE/BrowserCore-unsigned.ipa" > "$STAGE/contents.txt"
grep -q "^Payload/BrowserCore.app/Resources/blocker-" "$STAGE/contents.txt"
cp "$STAGE/BrowserCore-unsigned.ipa" "$OUT/BrowserCore-unsigned.ipa"
echo "Unsigned IPA: $OUT/BrowserCore-unsigned.ipa"
echo "This IPA requires AltStore Classic to sign it. No installation or signing was performed."
