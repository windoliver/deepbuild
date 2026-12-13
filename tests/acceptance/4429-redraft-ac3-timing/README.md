# Blind redraft of #4429's AC3, its timing clause

A blind redraft of the timing reading in `tests/acceptance/4429/`'s AC3 (`#4429.9ed70f0e`), written at the base
`d80cb4477` (origin/main) plus the first draft, nothing else. The job saw no fix, no branch and no pull request; it saw
the dispute only as the coordinator restated it. The pass count, the parity and the twins stay with the first draft
(`fusion-cpu.test.ts`, `fusion-gpu.test.ts`). AGENTS.md (Proof): a dispute about a blind suite goes to a blind redraft
of that job; this is it.

## The criterion

AC3 `#4429.9ed70f0e`: "A 5-operator post-processing chain (`grade` + `film_grain(noise)` + `vignette` +
`bloom_composite(add)` + `depth_ink_outline(depth@pixel)`) compiles into `<= 2` full-screen GPU passes (down from 5),
cutting post-chain GPU frame time by >= 40% p50 on the reference Mac with pixel parity <= 1/255 against unfused
execution; a planted fusion pass that drops a member's seed or misreads `depth` fails"

This folder covers "cutting post-chain GPU frame time by >= 40% p50 on the reference Mac".

## The dispute

The first draft's `fusion-timing.test.ts` read the GPU spans of `live`'s pass report over 46 frames. In a `live` call
nothing changes the document and `t` doesn't advance by itself, so only frame 0 records passes, and on frame 0 every
pass reports `start_ns` = `end_ns` = 0. The first draft's test so sees no frame to time, for any program.

## The test

`timing.test.ts`: with `timings: true`, `deep-gpu run`'s `view3d` call reports each drawn frame's `passes_ms`, the
GPU time of each pass by its profiler label; the effects module times each pass operator under `op.<item>`, and a
fused run under `op.<item>+<item>…`. A probe at the base showed that a `view3d` of these documents settles after
frame 0 (later frames report `passes_ms: {}` and `gpu_ms` 0, though `film_grain` reads `t`), while frame 0 times
every operator pass above 0 ms (BASE-FAILURE.txt). So each reading is its own `view3d` call of one frame: in one
`deep-gpu run` at 1920 × 1080, 26 rounds of the unfused document (`fuse: "none"` on each operator) then the fused
one (the first draft's `postChainDoc`, the five operators of `../4429/chain.json`). A call's post-chain GPU time is
the sum of frame 0's `passes_ms` entries named `op.`, which must be above 0 ms; over the 23 rounds after 3 warm-up
rounds, the fused p50 must be at least 40% under the unfused p50.

One reading, recorded with the one-minute load: under the line with the load below half the cores is a FAIL; at or
above that load the test fails with a message starting `INCONCLUSIVE:`, never a pass. Off a reference Mac it is
skipped `INCONCLUSIVE:`.

## How it runs

```
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4429-redraft-ac3-timing --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4429-redraft-ac3-timing/tsconfig.json
```

It imports `../4429/helpers.ts` and `../4392/helpers.ts`: the debug `deep-gpu` build is brought up to date through
`scripts/lease cargo build --locked --bin deep-gpu --message-format=json` and copied out of `<target>/debug`.
`lane.json` runs the folder alone with the file timed. The first draft's `fusion-timing.test.ts` is the retired first
draft for this clause; the implementation runs this one in its place.

## Surfaces these tests read that the base lacks

None beyond the first draft's. Read as they are at the base: `view3d`'s `frames`, `fps`, `timings` and `capture`,
and each frame's `passes_ms`, with operator passes under `op.` labels.

## Base run

`BASE-FAILURE.txt`.
