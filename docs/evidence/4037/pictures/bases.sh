#!/bin/sh
set -e
E="$PWD/target/evidence-4037"
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$E/target"
for pair in main:f933c6fb74 pre2238:154fa80ff2; do
  name=${pair%%:*}
  rev=${pair#*:}
  rm -rf "$E/$name"
  mkdir -p "$E/$name/tree"
  git archive --format=tar "$rev" | tar -xf - -C "$E/$name/tree"
  (cd "$E/$name/tree" && sh "$OLDPWD/scripts/lease" cargo build --locked -p deep-physics-rapier --bin deep-physics)
  cp "$E/target/debug/deep-physics" "$E/$name/deep-physics"
  rm -rf "$E/$name/tree"
done
rm -rf "$E/target"
