# Acceptance test for #358.b02d1647, redrafted blind for #4609's timing rule

Criterion `#358.b02d1647`: the decision records the panel host's element-tree cost on gpui-shell's 443-node
benchmark, with the JIT off, against the 4 ms per-update budget.

## What I read

The issue body of #358, the criterion and its ID, #4609's body, and in the base export: `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works, Wrong programs, Dogfooding, and the Decisions row "Where
agent-built panels run"), `docs/parallel-proof.md` (section 3's table and 12a), `tests/acceptance/1832/README.md`
(the line-twin form), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
`scripts/loads-lint.mjs`, `crates/deep-app/src/panel_check.rs` (`panel-bench`), `crates/deep-app/Cargo.toml` (the
`panel-check` feature), `crates/deep-panel-host/README.md` and `src/main.rs`, and `docs/spikes/358/record.json` (the
spike's tree and its P99). Other suites' folders were read for conventions only; nothing is imported from them.

## Run

```sh
node --test tests/acceptance/358-redraft-4688/cost.test.mjs
```

On macOS only. The file builds `cargo build --release --locked -p deep-panel-host -p deep-app --features
deep-app/panel-check` itself (into `CARGO_TARGET_DIR` if set, else `target/`).

## The test

`cost.test.mjs`, one test, named `#358.b02d1647 the decision records the panel host's 443-node element-tree cost with
the JIT off against the 4 ms per-update budget, and the host holds it`.

1. **The decision.** `docs/technical-design.md`'s Decisions table holds exactly one row "Where agent-built panels run",
   and it names gpui-shell's 443-node benchmark, the JIT off, the 4 ms budget, and a recorded cost `<n> ms at worst P99`
   with `n` ≤ 4 (the decision keeps the panel host, so the recorded cost must fit). At the base it reads 2.10 ms.
2. **The cost, measured again.** `fixtures/grid443/` is the benchmark panel: 40 rows of 5 cells and a Refresh button,
   443 nodes, the tree the spike's record holds. It is copied to a temporary folder per run (the host writes the panel
   module into it). One untimed `deep-app panel-bench --runs 1 --updates 200` warms up; then five timed runs, each a
   fresh `deep-panel-host` (panel-bench warms each host 64 updates before timing). Each run must report 200 updates,
   `jit.nativeEnabled: false`, `jit.nativeEntries: 0`, a host pid other than the app's, and a 443-node tree.
   A run's reading is the P99 (nearest rank) of its 200 `totalNs`, an invalidation to a tree the app holds, in ms:
   the "worst P99" the decision states is the largest of these.
3. **The verdict.** `judgeLimit({ limit: 4, runs, fingerprint: fingerprint(), loads, idle })`.

Expected: on a fit reference Mac with every run leaving a core or more idle, PASS.

## Requirements 3 to 6

- **3, timing.** Each timed run is one whole `panel-bench` process: start, 64 warm-up updates and 200 timed ones,
  about a second at the recorded 1.6 to 2.1 ms per update, so well over 100 ms. `idle` is `idleSince(idleMark())`
  taken around each run; `loads` is `{ start, end }` of `os.loadavg()[0]` around each run.
- **4, pinned load.** Before `scripts/benchmark.mjs` is imported, the test replaces `os.loadavg` with a function
  returning the machine's core count plus one and calls `syncBuiltinESMExports()`. `os.cpus()` is untouched, so
  `idle` stays real. The `loads` passed are those planted readings, always above the cores.
- **5, verdicts.** BLOCKED (and a failed build or bench) throws. FAIL fails the assertion. INCONCLUSIVE fails the
  assertion when the machine is a fit reference Mac (a model, chip and memory of `references`, mains, Low Power Mode
  off, thermal state nominal, a macOS build) and every `idle` is ≥ 1000; otherwise it is a skip whose reason starts
  `INCONCLUSIVE` and shows the readings. Off macOS the test skips `INCONCLUSIVE` after checking the decision row.
- **6, twin.** `twins/judge-reads-load/lines.json` replaces the three lines of `judgeLimit` in `scripts/benchmark.mjs`
  that read `idle` with lines that read `loads` instead: INCONCLUSIVE when a run's load `start` or `end` is ≥
  `cpus().length` (or the loads are missing), `idle` ignored. Its `find` matches once in the export's file; the result
  passes `node --check` (`cpus` is already imported there). Under it, with the planted load, every call reads
  INCONCLUSIVE, so on a fit reference Mac with idle ≥ 1000 the test fails at its `assert.equal(verdict.status,
  'PASS', ...)`, after the build and runs succeed.

## Readings where the issue leaves a choice

- **"The decision"** is the Decisions row "Where agent-built panels run" in `docs/technical-design.md`, the place the
  design keeps decisions. The spike's own `docs/spikes/358/record.json` is not required by the test.
- **"Element-tree cost"** is the per-update time from an invalidation to a tree the app holds, across the process
  boundary, as `panel-bench`'s `totalNs` reports it, and a run's figure is its P99, as the decision says "worst P99".
- **"Against the 4 ms per-update budget"** is read as: the recorded cost is at or under 4 ms, and a fresh measurement
  on a reference Mac holds it (judgeLimit PASS at limit 4).
- **Release build**: the spike measured release binaries (its record's build), so the test does too.

## Not proven here

The test runs only on a reference Mac for a verdict; elsewhere it is a reading. It does not check the decision's
median figure, nor that the recorded 2.10 ms equals a fresh measurement on another reference Mac.
