# Acceptance tests for #4393: deterministic multi-core parallelism and a bytecode compiler for deep-canvas::expr

Written first, blind, by a job that saw only issue #4393's body (its evidence-status note, Scope, four criteria and
Proof), the design sections it links (`node scripts/design-section.mjs --issue 4393`: The canvas core, The cost
model, Numbers: The canvas) and the base commit `01c5af53e` (main). No implementation existed. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `crates/deep-canvas/src/expr.rs` (`Expr::compile`, `eval_num`, `bound_num`,
`Planted`, `Scope`, `Nothing`), `src/interval.rs` (`Iv`), `src/main.rs` (`check`, `merge`); `crates/deep-graph/src/main.rs`
and `crates/deep-canvas-graph/src/lib.rs` (`read_graph`, `read_layout`); `crates/deep-show/src/frames.rs` (the `frames`
reply); `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`), `scripts/throttle.mjs`, `scripts/lanes.mjs`;
the suites `tests/acceptance/1436` (`deep-replica --chrome-fx-check`), `399`, `1468` and `4372` (forms and runner).

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393/ac1-threads.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393/ac2-bytecode.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393/ac3-speedup.test.mjs
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393/ac4-suites.test.mjs
```

Every cargo build inside these files asks the throttle for a build grant with `--wait 60`; ac2 and ac3 take their
readings under a `timed` grant through `measure.mjs`. A grant that doesn't come fails the test with
`INCONCLUSIVE: no … grant`, never a pass. Release binaries go to the checkout's `target/` (or `CARGO_TARGET_DIR`); the
two expr probes build in `target/acceptance-4393/probe-change/` and `probe-base/`, each with its own target folder.
The base probe builds against `git archive <merge base> crates/deep-canvas`, unpacked under `target/acceptance-4393/`.
`lane.json` runs the folder alone. The Linux half of the first criterion is the same `ac1-threads.test.mjs` run on a
Linux host.

## Criteria to tests

Each ID is `#4393.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, white space collapsed.

| ID | Criterion | Tests | Wrong program each fails on |
|---|---|---|---|
| `#4393.2e056c3a` | Bit-identical SHA-256 outputs at threads 1, 4 and N on macOS and Linux | `ac1-threads.test.mjs`: six stages (below), each run at `DEEP_THREADS` = 1, 4 and `os.availableParallelism()`, their outputs' SHA-256 compared | `DEEP_THREADS_PLANT=completion_order_sum`, the issue's planted reduction: some stage must write other bytes at some thread count |
| `#4393.25f94f3b` | Bytecode ≥ 4x scalar and ≥ 10x `eval_batch` over 100k vertices against the AST walker; identical libm values and interval bounds across 10,000 seeded cases | `ac2-bytecode.test.mjs`: the probe (`probe/main.rs`) built on the change and on the merge base | `Planted::RoundsToNearest` (`rounds_to_nearest`, the base's own #493 plant) on the change must break the bounds; the merge base's walker timed against itself must miss both speedups |
| `#4393.9031447c` | scene3d 10k build, #1436 chrome-fx@1 CPU checks and 10k-node graph layout ≥ 4x p50 on 8+ cores, within the core cap under leases | `ac3-speedup.test.mjs`, readings from `measure.mjs stages` and `measure.mjs cap` | The merge base (one thread whatever `DEEP_THREADS` says) misses the 4x; `DEEP_THREADS_PLANT=ignores_core_cap` must break the cap |
| `#4393.76181b5e` | #160, #386, #389, #399, #493 and #1436 pass unchanged | `ac4-suites.test.mjs`: each folder's files are the merge base's blobs (no file added or gone), then every test the lanes run from it passes | Each suite's own planted programs, which its tests fail inside the run; an edited suite fails the unchanged check before anything runs |

## Surfaces the implementation adds

| Surface | Shape | Meaning |
|---|---|---|
| `DEEP_THREADS=<n>` | environment of any binary below | The thread count of the bounded pool every parallelized stage runs on: `threads = n` in the issue's words. The pool never keeps more than `n` cores busy |
| `DEEP_THREADS_PLANT=completion_order_sum` | the same | The planted wrong pool: some stage's float reduction sums its workers' partial results in the order the workers finish |
| `DEEP_THREADS_PLANT=ignores_core_cap` | the same | The planted wrong pool: it starts a worker on every core whatever `DEEP_THREADS` says |
| `deep_canvas::expr::Expr::eval_batch(&self, vars: &[&[f64]], out: &mut [f64])` | Rust, in `crates/deep-canvas` | The batch evaluator: `vars` holds one column per name in `Expr::vars` (in that order), each as long as `out`; `out[i]` is the value at row `i`, as `eval_num` gives it |

The plants are read only when their variable is set; the shipped program never sets one.

## Readings where the issue leaves a choice

- **The stages** are the issue's parallelized ones, each through the binary that runs it today, in release:
  `deep-canvas check` and `deep-canvas merge` on a 10,000-item board of `test.slab@3` items in one writer's layer (the
  check answers `ok` at the base; the merge edits 200 items on each side); `deep-graph layout` with a `layered` layout of 10,000 nodes in 1,000 independent components of 10,
  answered `ok`; `deep-replica --chrome-fx-check packs/chrome-fx-1.0.0` (the #1436 pack on the CPU interpreter,
  `chrome-fixture` build), every file it writes; `deep-show run` with a `deep_show` call showing a scene of 9,998
  `mark.box@1` items, a camera and a sun, then one `frames` call, no reply refused; and `eval_batch` of eight fields over 100,000 vertices through the probe. The marks/motion 10k
  evaluation has no binary of its own the issue names; the scene and the fields stand in for it.
- **An output's SHA-256** is the SHA-256 of the stage's answers with keys that read a clock, a thread or memory
  (`ms`, `ns`, `us`, `elapsed`, `timing`, `took`, `wall`, `thread`, `threads`, `allocs`, `heap`, `reading`, `footprint`,
  alone or after `_`) left out; the probe's raw little-endian f64s; and the chrome-fx check's files, each JSON one read
  the same way.
- **"10,000 seeded expression cases"** are `seededCases()`: expressions over `x`, `y`, `z` from the closed function
  list, seeded at 4393, depth 1 to 5, the exponent of every `^` and `pow` a number. The exponent is a number because
  at the base the walker's interval `pow` recurses without end when its base reaches 0 from below and its exponent
  spans more than 64 whole numbers: the first draft's case 7578, `(y ^ (y * deg(-3.401)))`, overflowed the stack and
  stopped every case after it. Each case compares, with the merge base's walker: the refusal if any, four
  seeded points' `eval_num` values (and the same points through `eval_batch`) and two seeded boxes' `bound_num` ends,
  as f64 bits; any NaN reads as `nan`.
- **The speedups in ac2** are p50 over seven rounds (after one) of eight fields over 100,000 vertices: the change's
  scalar `eval_num` time and its `eval_batch` time over the merge base's `eval_num` time, judged by `judgeLimit` on
  five runs after a warm-up, against 1/4 and 1/10.
- **"Speed up by ≥ 4x on 8+ cores"** in ac3 reads the change at `DEEP_THREADS` = every core against the change at
  `DEEP_THREADS = 1`, each stage's whole process time, five runs after a warm-up, judged by `judgeLimit` against 1/4.
  Under 8 cores it is INCONCLUSIVE.
- **"Respecting the core cap"** is read with `DEEP_THREADS = 4` as the cap: each stage's CPU time (user + sys, from
  `/usr/bin/time -p`) over its wall time stays within 4 × 1.1, three runs a stage, under the timed grant the lease
  gives.

## At the base

`BASE-FAILURE.txt` has one run of each of ac1, ac2 and ac3 at `01c5af53e`: every test fails, for want of `eval_batch`
and the plants, and the base's one-thread readings miss 4x by about 4x. ac4 was not run at the base: INCONCLUSIVE
(no `node_modules` in the worktree, and hours of GPU-bound suites). `TWINS-RUN.txt` shows the AC2 plant breaking the
bounds in 3,839 of the 10,000 cases on the base walker; the AC1 and AC3 plants exist only after the change.

## Main's own breakage at the base

`cargo build --release -p deep-replica --bin deep-replica --features chrome-fixture` does not compile at `01c5af53e`:
`crates/deep-replica/src/chrome.rs` has three errors (`clear` on an `Option`, `save` on `Screenshot`, mismatched types),
left by #4382. Until main builds it, the chrome-fx stage of ac1 and ac3 and the #1436 suite of ac4 read BLOCKED, for a
reason outside this issue; a binary that doesn't build blocks only the stages it runs, never the others.

## Not asserted

- The flat `Vec<Inst>` layout, the 4- or 8-wide lanes, the WGSL lowering and the choice of `rayon` or a scoped pool:
  the criteria's how, not a reading.
- The cross-host equality of a stage's bytes between macOS and Linux: the criterion asks for invariance on each.
