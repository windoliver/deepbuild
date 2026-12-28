# #3443, blind redraft for #4688: the step budget judged on idle cores, and the step hashes

Drafted blind at the export of `main` at `8bb1ff2e8`, for two criteria of #3443 (a rigid body the engine disabled for a
non-finite state writes a `nan` fault):

| ID | Criterion | File |
|---|---|---|
| `#3443.56d96881` | Budget: a step's p95 on the pile of twelve boxes and a ball (#2012) reads within its margin of the merge base | `budget.test.ts` (timed) |
| `#3443.a01a532a` | Two runs of each fixture give the same step hashes, and a world in which nothing is disabled writes the same lists as before: the cross-machine goldens on main keep every step hash | `hashes.test.ts` (untimed) |

## What was read

Issue #3443's body, issue #4609's body (the timing rule), issue #2012's body; `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` (12a and the lane file);
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/loads-lint.mjs`;
`benchmarks/physics.mjs` (the `time` call, release builds, p95 of a world's steps); `crates/deep-physics-rapier`
(`Cargo.toml`'s `test-nan-plant` feature, the runner's `bake` and `time` calls, the 2D backend's shapes); the evidence
goldens `docs/evidence/2012/golden-macos.json` and `docs/evidence/2010/golden-macos.json`; for conventions only,
`tests/acceptance/2009`, `2010`, `2098`, `191/helpers.ts`, `4291-redraft2-merge-base`, `262-redraft-1830`, `3551`,
`1832/README.md` (the line form). Nothing is imported from another suite.

## How to run

```
npx vitest run tests/acceptance/3443-redraft-4688/ --no-file-parallelism
```

`budget.test.ts` is listed as timed in `lane.json`, so the lanes run it on its own, last. cargo and git must be on the
PATH (rustup's at `/opt/homebrew/opt/rustup/bin` is put first when it exists). Builds go to this checkout's target
(or `CARGO_TARGET_DIR`); the merge base is exported by `git archive` to
`<target>/acceptance-3443-redraft-4688-base/<sha12>/` and built there in its own `target/`, kept for later runs.

## `budget.test.ts`, `#3443.56d96881`

- The pile: the world of `docs/evidence/2012/golden-macos.json`, #2012's golden world (#2010's pile and flyer):
  twelve 0.5 m boxes dropped onto a floor and a 0.1 m ball moving at 1.5 m/s, 120 Hz, 4 substeps.
- Both sides: `cargo build --locked --release -p deep-physics-rapier --bin deep-physics`, here and at
  `git merge-base HEAD origin/main` (the base suites' reading of the merge base, as `../4291-redraft2-merge-base`).
- A run: each side's binary is sent N `time` calls of 600 steps in one process; the side's reading is the 95th
  percentile of every step's time in it. The run's value is this build's p95 over the merge base's. The two sides
  alternate which goes first, run by run.
- Well over `idleSince`'s 100 ms floor: a first warm-up run with N = 4 takes each fresh binary's first launch, a
  second with N = 4 is timed, and N is set so a run lasts about 3 s (at least 4, at most 400 calls a side), then five
  timed runs. The Mac run of the first draft timed the first launch, set N = 5, and its runs most likely fell under the floor:
  every idle reading came back null, so the judge read INCONCLUSIVE. `idleMark()` is taken before each run
  and `idleSince(mark)` after it.
- The limit: 1.05. Reading: "its margin" is the design's timing margin, whose floor is 5%; `judgeLimit` passes when all
  five ratios are at most 1.05 and fails when all five are over 1.05 by more than its own margin (the larger of 5% and
  the runs' spread).
- The load is pinned: at the top of the file, before `scripts/benchmark.mjs` is imported, `os.loadavg` answers
  2 x cores + 1 for every reading (`syncBuiltinESMExports()`), and `os.cpus()` stays real. The five `loads` passed are
  read from it, so all are above the cores.
- Verdicts: PASS passes; FAIL or BLOCKED fails. Anything else: when a judge call with the same fingerprint, quiet loads
  and every core idle reads PASS (a fit reference Mac) and every run left 1,000 thousandths of a core or more idle, it
  fails (the judge read the load); otherwise it skips with a message starting `INCONCLUSIVE`. Before any build the same
  probe call skips the test as `INCONCLUSIVE` when this machine can't judge a budget now. Every `judgeLimit` call gives
  `loads` and `idle`.
- Wrong program: `twins/decides-by-load/lines.json` makes `judgeLimit` call a run loaded when its load at start or end
  is at or above `cpus().length`, and ignore `idle`. With the planted load every run reads loaded and the verdict is
  INCONCLUSIVE, so on a fit reference Mac with idle cores the test fails at its `expect(...).toBe('PASS')`.
- Wall time: two release builds (cold, a few minutes each; warm, seconds), then about 20 to 40 s of runs. Test
  timeout 17 minutes.
- Reading: on a fit reference Mac with idle cores, a genuinely mixed INCONCLUSIVE (five ratios neither all within 1.05
  nor all over it by the margin) also fails, as the brief's rule says.

## `hashes.test.ts`, `#3443.a01a532a` (untimed)

- The fixtures, written here from the issue: four worlds, each with a floor and two resting dynamic bodies beside the
  planted one. 3D (`rapier3d`): `nan_velocity`, a 0.5 m box at 1.5 m/s with gravity scale 0; `nan_shape`, a body with
  two shape uses (a box, then a 0.1 m sphere: use 1). 2D (`rapier2d`, `dimensions: 2`): the same with circles over a
  segment floor. The test build `--features test-nan-plant` makes `nan_velocity`'s linear velocity and `nan_shape`'s
  shape use 1 non-finite as step 11 starts.
- Two runs: each fixture baked 60 steps twice, in two processes of the debug test build; the 61 step hashes are equal.
- Same lists as before: in the debug build without the plant, here and at the merge base (debug, its own target), the
  #2012 pile (240 steps) and the four fixtures (60 steps, nothing disabled there) give equal `occurrences` and
  `occurrences_hash`.
- The goldens: the cross-machine goldens on main are `docs/evidence/2012/golden-macos.json` (241 hashes, verify on
  x86_64 Linux and wasm32) and `docs/evidence/2010/golden-macos.json` (361 hashes, verify on x86_64 Linux). Each
  world is baked here for its hashes' count less one steps; every step hash equals the golden's.
- Wrong program: `twins/stray-step/lines.json` edits the 3D step in `crates/deep-physics-rapier/src/lib.rs` where it
  writes the `nan` faults: with nothing disabled it still writes a `fault {kind: nan}` row for the world's first body,
  and after each step it gives the first dynamic body an impulse of 1 to 1,000 micro-units along x, sized by the clock's
  nanoseconds. Under it the 3D fixtures' two runs differ (first test), the pile's list differs from the merge base's
  (second), and the goldens' step hashes differ (third), each at its `expect`. Not compiled here (no builds allowed in
  this job): its Rust was checked by reading only.
- Builds: debug, as the #2009/#2010 suites verify goldens with. Test timeout 18 minutes each, the first two tests bearing the
  builds.

## What isn't tested

- `hashes.test.ts` doesn't check that the plant fired (the fault rows are criteria 1, 2 and 5); it checks only that the
  test build's runs repeat.
- The goldens are replayed on this machine only; their other machines are #2012's lanes.
- The budget is judged on a reference Mac only; elsewhere it skips as INCONCLUSIVE.
