#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
set -eu
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
cc -std=gnu17 -Wall -Wextra -Werror -O2 -fsanitize=address,undefined -fno-sanitize-recover=all tests/probes/topology.c -o "$scratch/topology"
"$scratch/topology"
c++ -std=c++17 -Wall -Wextra -Werror -O2 -fsanitize=address,undefined -fno-sanitize-recover=all tests/probes/drift.cpp -o "$scratch/drift"
"$scratch/drift"
