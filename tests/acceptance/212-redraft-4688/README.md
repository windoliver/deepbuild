# Blind redraft of #212's budgets criterion under #4609

Written blind for `#212.bc3751ef`, the issue's ninth criterion, from issue #212's body, issue #4609's body (the rule a
timing judge follows now) and the criterion text, at `main` 98d8c9d0e. Nothing an implementer wrote for this criterion
was read; #212's own test folders were not in the export and were not looked for.

## What was read

- The two issue bodies and the criterion.
- `docs/technical-design.md` (How we know version 0 works, Step blocks), `docs/parallel-proof.md`, `AGENTS.md`,
  `GLOSSARY.md`.
- Source: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
  `benchmarks/step-blocks.mjs` and `.json`, `crates/deep-logic` (`main.rs`, `build.rs`, `lib.rs`'s `about` and `bake`,
  `world/step_blocks*.rs`, `world.rs`'s step record, `piece.rs`'s budgets and exports),
  `crates/deep-canvas-sandbox` (`check.rs`'s logic exports, `rewrite.rs`'s bulk-memory fuel).
- Other suites for conventions only: `3975/`, `3976/`, `3530/`, `1830-redraft-4609/`, `1015-redraft-4644a/`,
  `4609/plants/`, `1832/README.md` (the line form).

## Files

| File | What it is |
|---|---|
| `budgets.test.ts` | the one test, `#212.bc3751ef ...`, timed |
| `helpers.ts` | the ID, a small WebAssembly encoder, the three programs and their pieces, the release build, the bake runner, the fit check |
| `twins.json`, `twins/decides-by-load/lines.json` | the wrong program: `judgeLimit` decides "loaded" by the load and ignores `idle` |
| `lane.json`, `tsconfig.json` | alone for timing; the type check |

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/212-redraft-4688 --noEmit
npx vitest run tests/acceptance/212-redraft-4688
```

The test builds `cargo build --locked --release -p deep-logic --bin deep-logic` (under `CARGO_TARGET_DIR` when set,
else `target/`), with 12 minutes for the build and 4 for the test. The bakes themselves take well under a minute on a
reference Mac.

## The programs

All three are built by `helpers.ts` from instruction bytes, so their text is the code there; the test checks nothing
about their bytes beyond deep-logic accepting them.

- `steer`, the 8,000-agent fixture with 8 blocks: positions and velocities as i32 pairs, 1,000 agents a block.
  `step(k)` copies last step's new positions and velocities in and stores the crowd's centre; `block(k, b)` steers each of
  its agents by 8 fixed neighbours and the centre and writes its slice of `npos` and `nvel` (stride 8,000 bytes each) and
  one word of its 4,096-byte scratch. No `join`. `budget.fuel` 1,000,000, `parallel.fuel` 1,000,000, class showpiece.
- `steer_plain`: the same `init` and `step` with no `block` export, as an item without `parallel`.
- `fill_1mb`: 8 blocks, each `memory.fill`s its 64 KiB slice of two out regions, so every step merges exactly
  1,048,576 bytes of slices.

## Expected values

On any machine (the warm-up round, asserted before timing):

- every bake answers `ok`, with no traps, `host.form` the verdict asked and `host.threads` 1 or 4, and 360 step records;
- `crowd` runs all 8 blocks at every step, each with fuel above 0, and records `wall_ns` above 0; under
  `worker_buffers` it records `sync_ns` and `map_ns`;
- `fill` records `merge_bytes` 1,048,576 and a `merge_ns` above 0 at every step;
- an item without parallel gains no work per step: `plain`'s records carry none of `blocks`, `order`, `wall_ns`,
  `merge_ns`, `merge_bytes`, `map_ns`, `sync_ns` and `synced_pages`, and its fuel at each step equals `crowd`'s fuel less
  its blocks' fuel at the same step (the same `step(k)`, no `join`), the same on 1 thread under `one_instance` and on 4
  under `worker_buffers`.

Timed, five runs after a warm-up, each run one round of both forms' bakes (two deep-logic processes, about a second or
more, so every run is far over the 100 ms floor), each budget judged by `judgeLimit` with `loads` and `idle`:

| Budget | Reading per run | Limit | When |
|---|---|---|---|
| merge, one-instance form | p50 over steps 60 to 359 of `merge_ns` scaled to 1 MiB, ms | under 0.1 | always |
| merge, `worker_buffers` form on 4 threads | the same | under 0.1 | always |
| step ratio | p50 `wall_ns` of `crowd` under `worker_buffers` on 4 threads over p50 under `one_instance` on 1 | at most 0.5 | the build's verdict is the copy-on-write one |
| sync and mapping | p95 of `sync_ns + map_ns` of `crowd` under `worker_buffers`, ms | under 0.3 | the same |

FAIL fails the test. Any other verdict on a fit reference Mac (the judge's own `references` and `fingerprint`
conditions) with every run's `idle` at 1000 or more fails it too: there the judge must have read the load. Otherwise
it is a skip whose message starts `INCONCLUSIVE`. After a PASS, every "under" reading must be strictly under its limit.

## The load is pinned

At the top of `budgets.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` reads the core count plus 8
and `syncBuiltinESMExports()` carries it to every ES import of `node:os`; `os.cpus()` stays the kernel's. So a judge
that decides by `idle` reads the real cores, and one that decides by the load reads INCONCLUSIVE every time.

## The wrong program

`twins/decides-by-load/lines.json` swaps `judgeLimit`'s three `idle` lines for three that mark a run loaded when its
load at start or end is at or above `cpus().length`, and ignore `idle`. Its `find` matches once in the export's
`scripts/benchmark.mjs`, and the result passes `node --check`. Under it every judged budget reads INCONCLUSIVE beside the
pinned load, so on a fit reference Mac with a core idle the test fails at its `expect` on the open verdicts.

## Readings where the issue leaves a choice

- "The copy-on-write verdict": the design replaced #245's copy-on-write instances with `worker_buffers`, and deep-logic
  names only `one_instance` and `worker_buffers`. The copy-on-write verdict is read as `worker_buffers`, and its
  "mapping and faults" as the step's `sync_ns + map_ns`. The build's verdict is `about.step_blocks.verdict`.
  `benchmarks/step-blocks.json` on `main` stores `one_instance`, so on `main` the ratio and the sync budget are only
  readings, printed in the test's JSON line, and are not judged; the merge budgets and the work check are.
- "Under either verdict": the merge is timed under `deep-logic --verdict one_instance` on 1 thread and
  `--verdict worker_buffers` on 4, whichever the build recorded.
- "1 MB of slices": a step merging exactly 1 MiB, so the reading is that step's merge, not an extrapolation. The merge
  is read at p50 of each run's steps, the ratio at p50, the sync and mapping at p95.
- "The 8,000-agent fixture": #212's own fixture lives in its test folder, which this job may not read, so this suite
  has its own with the same agent and block counts.
- "Gains no work per step": read as no step-block work on such an item's records and no fuel beyond its own `step(k)`.

## What isn't tested

- "Compared with the merge base": a lane runs one checkout, so these tests never run the merge base's binary. The
  work check compares the item without parallel with the same `step(k)` inside a parallel item instead. A merge-base
  comparison is the local preflight's (its budget tasks and `judgeWork`), not this suite's.
- The step ratio and the sync and mapping budget run only under a `worker_buffers` verdict, which `main` doesn't have.

## What this job ran

`node --experimental-strip-types --check` on both `.ts` files, and the twin's edit laid on a copy of
`scripts/benchmark.mjs` outside the export, checked with `node --check`. Not run: `tsc` (the export has no
`node_modules`), any build, any bake, the test itself.
