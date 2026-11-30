#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
TEST_BIN="$(mktemp -d "${TMPDIR:-/tmp}/browsercore-tests.XXXXXXXX")"
trap 'rm -rf -- "$TEST_BIN"' EXIT
swiftc Sources/BrowserCore/Address.swift Tests/Host/main.swift -o "$TEST_BIN/address-tests"
"$TEST_BIN/address-tests"

swiftc Sources/BrowserCore/TabLifecycle.swift Tests/LifecycleHost/main.swift -o "$TEST_BIN/lifecycle-tests"
"$TEST_BIN/lifecycle-tests"
node Tests/lifecycle.cjs
node Tests/fixture-server.cjs
