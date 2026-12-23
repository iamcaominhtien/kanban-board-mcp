#!/usr/bin/env bash
# Lets `cargo check --target aarch64-apple-darwin` run on Linux, with no Mac and no Apple SDK.
#
# Build scripts of a few dependencies (SQLite, ring) compile C for the target. `cargo check` never links the result, so
# this makes a stand-in C compiler and archiver that write empty files, and prints the variables that select them
# (NAME=value lines, for $GITHUB_ENV). Only for `cargo check`: nothing built with it can run.
#
#   .github/scripts/apple-check-env.sh [folder] >> "$GITHUB_ENV"
set -euo pipefail

dir="${1:-${RUNNER_TEMP:-/tmp}/apple-check}"
mkdir -p "$dir/sdk"

# cc: `-E` is how the cc crate asks which compiler this is; any other call names its output after -o
cat > "$dir/cc" <<'SH'
#!/bin/sh
out=
while [ $# -gt 0 ]; do
  case "$1" in
    -E) echo "clang"; exit 0 ;;
    -o) out="$2"; shift ;;
    -o*) out="${1#-o}" ;;
  esac
  shift
done
[ -z "$out" ] || : > "$out"
SH
# ar: the archive is the first argument that ends in .a
cat > "$dir/ar" <<'SH'
#!/bin/sh
for arg in "$@"; do
  case "$arg" in *.a) : > "$arg"; exit 0 ;; esac
done
SH
chmod +x "$dir/cc" "$dir/ar"

for triple in aarch64_apple_darwin x86_64_apple_darwin; do
  echo "CC_$triple=$dir/cc"
  echo "CXX_$triple=$dir/cc"
  echo "AR_$triple=$dir/ar"
done
echo "SDKROOT=$dir/sdk"
