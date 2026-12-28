#!/bin/bash
# #2033 hand e2e: AC4's wall scene and AC3's sphere (subdivision 4) and box under a shadowed spot and point light at
# 1, 4 and 16 m, drawn by a base deep-gpu and by this branch's; leaks behind the wall and stripes on lit faces in magenta.
# Usage: bash docs/evidence/2033/e2e.sh <base deep-gpu> <fix deep-gpu> <out dir>
# Each binary is `cargo build --bin deep-gpu` in a checkout of its commit.
set -u
WT=$(/usr/bin/git -C "$(dirname "$0")" rev-parse --show-toplevel)
BASE=$1 FIX=$2 OUT=$3
case "$(node -v 2>/dev/null)" in v24.*) ;; *) echo "e2e.sh needs Node 24 as node on PATH" >&2; exit 2;; esac
cd "$WT" || exit 2
echo "#2033 e2e: head $(/usr/bin/git rev-parse --short HEAD), last code commit $(/usr/bin/git log -1 --format=%h -- crates)"
echo "machine $(sysctl -n hw.model), $(date '+%Y-%m-%d %H:%M %Z'), load $(sysctl -n vm.loadavg)"
echo
run() { DEEP_GPU_BIN=$1 E2E_OUT=$2 node --no-warnings --experimental-transform-types docs/evidence/2033/e2e.ts "${@:3}" 2>&1 | grep '^judged'; }
for subject in wall sphere4 box; do
  for kind in spot point; do
    for d in 1 4 16; do
      set -- $(run "$BASE" "$OUT/base" $kind $d $subject); b=$4 n=$2
      set -- $(run "$FIX" "$OUT/fix" $kind $d $subject); f=$4
      printf '%-7s %-5s at %2s m: %6s px judged, %3s: base %5s, fix %5s\n' $subject $kind $d $n "$3" "$b" "$f"
    done
  done
done
for subject in wall sphere4 box; do
  node --no-warnings --experimental-transform-types docs/evidence/2033/e2e.ts grid "$OUT/$subject.png" "$OUT/base" "$OUT/fix" \
    spot-1-$subject.rgb spot-4-$subject.rgb spot-16-$subject.rgb point-1-$subject.rgb point-4-$subject.rgb point-16-$subject.rgb
done
echo
echo "grids written (rows spot 1/4/16 m, point 1/4/16 m; columns base, fix; marks in magenta): wall.png sphere4.png box.png"
echo "e2e run finished"
