#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
set -eu
[ "$(uname -s)" = Darwin ] || { echo "Apple SDK required" >&2; exit 1; }
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
check_clang() {
  xcrun clang -std=gnu17 -Wall -Wextra -Werror -fobjc-arc -Icrates/audio-io/include "$@"
}
for arch in arm64 x86_64; do
  check_clang -target "$arch-apple-macos12" -fsyntax-only crates/audio-macos/src/device.m crates/system-integration/src/mac.m
done
check_clang -fsanitize=address,undefined -fno-sanitize-recover=all -framework Foundation -framework CoreAudio tests/probes/hal.m -o "$scratch/hal"
"$scratch/hal"
