# Blind redraft for #4688 of #1636's budget criterion

A blind draft of `#1636.2d5eb798`, written for #4688 from #1636's body, #4609's rule for timing judges and the
design, on a plain export of `main` at `8bb1ff2e8`. #1636's own test folder was left out of the export and was not read.

## What it read

- `inputs/issue-1636.md`, `inputs/issue-4609.md` and `inputs/criteria.md` (the job's inputs).
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works) and `docs/parallel-proof.md`.
- Sources, for surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`,
  `references`), `benchmarks/canvas.mjs` (the `tree` workload: its fixture and how it reads `build_ms` and draws),
  `benchmarks/ground.mjs`, `benchmarks/tasks/0167-canvas-tree.json`, `crates/deep-canvas-scene3d/src/tree.rs`,
  `crates/deep-show/src/geometry.rs`, `crates/deep-scene3d-render/src/lib.rs` (`encode`, `count_draws`),
  `crates/deep-gpu-layer/src/view3d.rs` (`draws` under `counts`), `scripts/wait-ratchet.mjs`.
- Other suites for form: `tests/acceptance/1832/README.md` (the line form), `1015-redraft-4644a`,
  `1406-redraft-4689`, `4291-redraft2-merge-base`. `fixtures/look.json` is a copy of
  `tests/acceptance/465/fixtures/look.json`, the base look the benchmark also starts from; the test lays the same
  plain physical overrides on it.

## Run

```sh
npx vitest run tests/acceptance/1636-redraft-4688/
```

macOS on a reference Mac for a verdict; anywhere else the timed test skips `INCONCLUSIVE`. `beforeAll` builds
`cargo build --locked --release -p deep-show --bin deep-show` and `cargo build --locked --release -p deep-gpu-layer
--bin deep-gpu`, the two commands the `canvas-tree` benchmark runs, so a warm `target/` (or `CARGO_TARGET_DIR`) is
reused. Expected wall time on a warm target: two to four minutes (builds a few seconds each, six deep-show runs of
twenty tree builds, one deep-gpu frame). Cold release builds of both binaries can take far longer; each build is bounded
at 8 minutes and fails the tests `BLOCKED` past that.

## Tests (both carry `#1636.2d5eb798`)

| Test | Expected values | How |
|---|---|---|
| `#1636.2d5eb798 a 4-level tree of about 20,000 triangles builds in under 20 ms ...` | 4 levels; about 20,000 triangles; under 20 ms | Release `deep-show run` presents a `showpiece` scene (the work_product class refuses its 3.1 ms GPU estimate against 2 ms) holding one `tree@1` (seed 1636, levels 4, split 4, 12 sides, 10 rings, 6 leaf cards a twig: 21,360 triangles by the builder's closed form) and asks `geometry` with `timings` twenty times; each call builds the tree afresh and reports its `build_ms`. One run is one process; its value is the mean `build_ms` of its twenty builds. A warm-up run, then five, each wrapped in `idleMark()`/`idleSince()` with the one-minute load read at its start and end. `judgeLimit({limit: 20, runs, fingerprint, loads, idle})` decides. |
| `#1636.2d5eb798 10,000 instances of 8 seeded tree variants draw in one instanced draw per (variant, material) ...` | 16 (variant, material) pairs, one draw each, 1,250 instances in each | Release `deep-gpu run` draws one frame (`view3d`, `counts: true`) of a forest: 8 hidden `tree@1` variants, seeds 1 to 8, each in `bark` with its leaves in `leaf`, and an `instance@1` of 10,000 elements, element k of variant k mod 8. The frame's color-pass draws of `forest` are grouped by mesh and material. |

### Each run lasts well over 100 ms

A timed run is a whole release `deep-show` process: start, present the scene, twenty fresh 21,000-triangle builds, and
twenty geometry rows (each the full mesh as JSON, a few MB) written out. Twenty builds alone at the 20 ms budget are
400 ms; even at 2 ms a build the process writes some 50 MB of JSON. The idle reading is taken around that process only.

### The load is pinned

At the top of `budget.test.ts`, before `scripts/benchmark.mjs` is imported, `pinLoad()` replaces `os.loadavg` on
Node's `os` module with one answering twice the core count plus one and calls `module.syncBuiltinESMExports()`, so
`loadavg` read through `node:os` in this worker, by the test or by `benchmark.mjs`, reads above the cores. `os.cpus()`
stays real, so `idleSince` reads the machine's real per-core ticks. The test asserts each run's recorded load is at or
above the cores, so the pin is known to hold.

### Verdicts

FAIL fails. PASS passes. INCONCLUSIVE fails at an `expect` on the verdict when the machine is a fit reference Mac
(its fingerprint matches one of `benchmark.mjs`'s exported `references` by model, chip and memory, on mains power, Low
Power Mode off, thermal state nominal, with a macOS build) and every run left 1000 thousandths of a core or more idle:
then the judge can only have read the load (or the five runs straddle the limit, which the rule also counts against
the test). Otherwise INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

## Twins (`twins.json`)

- `decides-by-load` (`twins/decides-by-load/lines.json`): in `scripts/benchmark.mjs`'s `judgeLimit`, the three lines
  that call a run loaded by its `idle` are replaced by two that call a run loaded when its `loads[k].start` or `.end`
  is at or above `cpus().length`, ignoring `idle`. With the pinned load every run reads loaded, so the timed test reads
  INCONCLUSIVE and, on a fit reference Mac with every run's idle at one core or more, fails at its assertion on the
  verdict. Checked: each `find` line matches exactly one place in the export, and the edited file passes
  `node --check`.
- `splits-draws` (`twins/splits-draws/lines.json`): in `crates/deep-scene3d-render/src/lib.rs`'s `encode`, the one
  line recording an opaque set's draw records it as two draws of half its instances each. The draws test then reads two
  draws for every (variant, material) and fails at `one instanced draw per (variant, material)`.

## Readings where the issue leaves a choice

- "About 20,000 triangles": read as within 10% of 20,000. The fixture builds 21,360 (85 branches of 240 triangles and
  480 leaf cards of 2).
- "Against the merge base": the merge base has no tree builder, so the 20 ms is an absolute budget; the preflight's
  own comparison of the whole command's p50 and memory with the merge base is not this criterion's number and is not
  run here.
- "On the reference Mac": the timed test gives a verdict only there. The draw count is a count, not a time; it is
  checked on any machine where release `deep-gpu` draws.
- The run's value is the builder's own time as `geometry` with `timings` reports it (`build_ms`), the reading the
  `canvas-tree` benchmark takes, averaged over twenty builds in one process.

## Not covered

- "In the local preflight": this suite runs in a lane, not inside the preflight.
- The draw count is read from deep-gpu's own `draws` report of the color pass (what the bundle records), not from a
  GPU capture.
