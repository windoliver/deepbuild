# #1427, blind redraft for #4688: the motion check's budget

## What I read

The issue's body (#1427), #4609's body (the timing rule), the criterion list for this job, and in the export:
`AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` and `docs/parallel-proof.md` (the sections the brief names),
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `benchmarks/replica.mjs` (how a
deep-drive process is driven), `crates/deep-replica/src/drive/motion.rs`, `mod.rs` and `see.rs` (the `motion` and
`motion_check` calls, the shipped journeys, `wait_for`), `crates/deep-replica/Cargo.toml`, and other suites' build,
skip and twin conventions (`tests/acceptance/1832/README.md` for the line form, 3234, 4744, 4291-redraft-4609).

## How to run

```
npx vitest run tests/acceptance/1427-redraft-4688
```

It runs alone (`lane.json`). It builds `cargo build --locked --release -p deep-replica --bin deep-drive` through
`scripts/throttle.mjs build`, copies `target/release/deep-drive` (or `$CARGO_TARGET_DIR/release/deep-drive`) to a temp
folder, and drives that one process over stdin.

## The criterion

| ID | Test | Expected |
|---|---|---|
| `#1427.dd0b4e03` | `budget.test.ts` | On a fit reference Mac, five runs after a warm-up, each the wall time of `motion_check` over a 30-second journey less the wall time of the same journey unchecked, all within 2000 ms: `judgeLimit` reads PASS |

## Readings where the issue leaves a choice

- **A 30-second journey.** The shipped Needs you journey the check itself replays (launch on `deepbuild/needs-you`
  from #338's fixture on the virtual clock, hover the row `ask:01MCBHM300GP83QANM5WDCWNNP`), held to 30 s of the
  virtual clock with `wait_for { t }`. The issue gives no other workload, and no benchmark task in
  `benchmarks/budgets.json` times this check, so none is driven.
- **What the check adds.** One run is both halves in one deep-drive process: the plain journey (launch, hover,
  hold to 30 s, close) and `motion_check { journey }` over the same calls, which records every 1/120 s step and reads
  the recording. The run's reading is checked minus plain, in ms (0 if negative). The halves alternate which goes
  first. Recording is part of the check: the criterion's "the check" is the recording plus its reading, since the
  check can't be had without its recording.
- **Proof the journey was what it says.** The plain hold answers at t of 30 s or later; the check's recording holds at
  least 3,600 frames (30 s at 120 steps a second) and its answer says pacing was not measured. Findings and the check's
  own claim are not asserted: they are other criteria.
- **In the local preflight.** Read as "timed on the reference Mac by the timing rule"; this file is a lane's timed
  file.

## How the timing rule is met (#4609)

- Every `judgeLimit` call gives `loads` and `idle`. Each run's `idle` is `idleSince(idleMark())` over the whole run.
  Each run is two 30 s virtual journeys (thousands of drawn frames), far over 100 ms.
- The load is pinned: at the top of the test file `os.loadavg` is replaced by one reading the cores plus 8, and
  `syncBuiltinESMExports()` runs before `scripts/benchmark.mjs` is imported; `os.cpus()` stays real. The test asserts
  every load it gives the judge is above the cores.
- Fitness is asked of the judge itself: a probe `judgeLimit` with five runs of 0, loads of 0 and idle of 1000 reads
  PASS only on a fit reference Mac. The probe's loads are 0 so that it asks about the machine, not the load. Before
  anything is built, a machine the probe refuses, or not macOS, skips `INCONCLUSIVE`.
- Verdicts: FAIL fails. INCONCLUSIVE on a fit reference Mac with every run's idle at 1000 or more fails (the judge read
  the load). Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`. PASS passes.

## Twin

`twins/decides-by-load/lines.json` replaces the idle lines of `judgeLimit` with a load reading: a run whose `loads`
start or end is at or above `cpus().length` is loaded, and `idle` is ignored. With the load pinned above the cores, the
real call reads INCONCLUSIVE on a fit, idle machine, and the test fails at its `expect` on the verdict.

## Left out, and limits

- Nothing of the criterion's text is left out; it names no planted program and no equality across platforms.
- The wall time is a release build of deep-drive (minutes cold, near nothing warm) plus a warm-up and five runs of two
  30 s journeys. The build has a 14-minute bound; a cold build near that bound on a busy machine could take the file
  past 18 minutes.
