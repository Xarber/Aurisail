#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
set -eu
cd "$(dirname "$0")/.."
tempdir="$(mktemp -d)"
trap 'rm -f "$tempdir/probe"; rmdir "$tempdir"' EXIT
rustc --edition 2021 --test tests/probes/source-rate.rs -o "$tempdir/probe"
"$tempdir/probe"
if [ "$(uname -s)" = Darwin ]; then
  xcrun clang -Wall -Werror -fobjc-arc -fsyntax-only -mmacosx-version-min=14.2 tests/probes/tap.m
  echo 'Core Audio SDK type check passed. No device access.'
fi
node tests/probes/browser.mjs
