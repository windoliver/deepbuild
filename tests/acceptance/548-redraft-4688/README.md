# #548.154ef157, the budgets: blind redraft under the timing rule of #4609

Criterion (issue #548, criterion 3): "Budgets, on the reference Mac in the local preflight, compared with the merge
base: an idle item on the turn clock adds no work per frame; 64 occurrence rows add under 0.05 ms to a step; drawing
1,000 vec3 elements of a linear write adds under 0.1 ms a frame; a preview of a 4 MiB state takes under 1 ms; a
checkpoint of 3 written pages of a 32 MiB memory takes under 0.5 ms; and a piece that uses none of these gains no
work per frame". The whole criterion is in scope.

## What I read

Issue #548's body, issue #4609's body, and in the base copy (main `98d8c9d0e`): `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works, The reference Mac, Dogfooding, The logic module),
`docs/parallel-proof.md` 12a, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`,
`references`), `crates/deep-logic` (its JSON-lines binary: `open`, `step`, `bake`, `view`, `frame`, `baked`; the frame
reply's `steps`, `previews`, `blends`, `eval_ns`, `traps`; the bake's `occurrences` and `ring`),
`benchmarks/logic-budgets.mjs` and its task `benchmarks/tasks/0153-canvas-logic-budgets.json` for the shapes of the
piece params, and `tests/acceptance/1832/README.md` for the twin line form. No test of issue #548 was in the copy.

## Run

Node 24, macOS (a reference Mac for a verdict), from the repo root:

```
node --test --test-reporter=spec tests/acceptance/548-redraft-4688/budgets.test.mjs
```

The file builds what it needs once, in `before`: `cargo build --locked --release --bin deep-logic` (honours
`CARGO_TARGET_DIR`, copies the binary to a temporary folder). It needs no `npm run build`. The programs are
WebAssembly binaries the suite encodes itself in `helpers.mjs` (no assembler build), each checked with
`new WebAssembly.Module` first; one that doesn't compile reads `BLOCKED`.

## The tests (one file, `budgets.test.mjs`; every name carries `#548.154ef157`)

| Test | Counted on any machine | Timed (limit) |
|---|---|---|
| 64 occurrence rows add under 0.05 ms to a step | the item's bake has rows, a multiple of 64; its twin's has none | per step: wall time of 4,800 `step`s of an item emitting 64 rows a step, less 4,800 of the same program emitting none, in alternated chunks of 400, ÷ 4,800 (0.05 ms) |
| per frame: 1,000 vec3 linear, idle turn clock, a piece using none | see below; the linear swarm's frames blend 1,000 elements, the held one's 0 | median frame of a 10 Hz swarm writing 1,000 vec3 `interpolate: linear`, less the same swarm with no interpolation, 600 alternated `play` frames each after 12 (0.1 ms) |
| a preview of a 4 MiB state takes under 1 ms | each hover-change frame ran 1 preview, each still frame 0, no frame stepped, nothing trapped | median frame whose point hover changed, less the median still frame, 400 of each alternated (1 ms) |
| a checkpoint of 3 written pages of a 32 MiB memory | the timed checkpoints hold pages 0, 200 and 400 of 512, at least 20 a bake | median store time (`ns`) the bake's ring reports over its non-whole checkpoints of 3 pages, a 4,800-step bake checkpointing every 60 steps (0.5 ms) |

The "no work per frame" parts are counters, asserted in the second test before its timing: over 120 live frames, an
idle item on `clock: on_input` (it reads nothing, so nothing asks for a step after step 0) runs 0 steps, 0 previews and
0 blends in every frame from the third, and its session's bake (`baked`) has the same step count and the same bytes at
frame 10 and frame 120; a 60 Hz item using none of the features runs exactly its one step a frame with 0 previews and 0
blends; and a piece with no logic item reports 0 steps and 0 `eval_ns` in every frame.

## The timing rule

Each timed reading is five runs after one warm-up run; each run is a fresh `deep-logic` process, sized to last well
over 100 ms. `idle` comes from `idleMark()` before a run and `idleSince(mark)` after it; `loads` is `os.loadavg()[0]` at
each run's start and end. Before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced with a reading of
cores + 1 and `syncBuiltinESMExports()` is called, so every `loads` reading the judge could see is above the cores,
while `os.cpus()` stays real. Then: PASS passes; FAIL fails; INCONCLUSIVE on a fit reference Mac (model, chip and
memory of one in `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every run's
`idle` at least 1000 fails; any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

## Twin

`twins/judge-reads-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: its three lines that read `idle`
become four that read `loads`, INCONCLUSIVE when any run's start or end load is at or above `cpus().length`, and `idle`
is ignored. With the planted load every tagged test then fails at its `assert.equal(result.status, 'PASS', ...)` on a
fit reference Mac. `twins.json` maps `#548.154ef157` to it.

## My readings where the issue leaves a choice

- "Compared with the merge base": the merge base has no previews, occurrence rows, linear writes or turn clock, so
  each timed "adds" is read against the same build doing the same work without the feature (a twin program, a held
  write, a still frame), as `benchmarks/tasks/0153-canvas-logic-budgets.json` records the task. "No work per frame"
  is read as counts of what a frame runs, not time.
- "A piece that uses none of these": both a logic item with none of the features (one step a 60 Hz frame and nothing
  else) and a piece with no logic item (nothing at all).
- The preview's time is the whole frame's extra time for a changed hover, which holds the copy of 4 MiB and the
  preview's run.
- The checkpoint's time is the ring's own reported store time per checkpoint; a wall-clock difference of bakes can't
  separate the paged checkpoints from the whole one every eighth.
- Wall times are read around each JSON-lines call to one long-lived `deep-logic`, so they hold the call's reply; both
  sides of each difference carry the same kind of reply.
