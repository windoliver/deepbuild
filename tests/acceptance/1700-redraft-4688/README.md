# Blind redraft of #1700's budget criterion under #4609's timing rule

Criterion `#1700.b24f5071`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: every
reading on a closed 100,000-triangle part takes under 50 ms, and one section under 10 ms".

Written by a job that saw only issue #1700's body, issue #4609's body (the rule a timing judge follows now), the
criterion text, and the export of `main` at `8bb1ff2e8`. The issue's own test folders were not in the export and were
not looked for. Nothing outside this folder was changed.

## What was read

- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`: How we know version 0 works (Criteria to tests, Criteria in a
  checked shape, the edit guard's timing rule, Wrong programs, Dogfooding, Repo guards); `docs/parallel-proof.md` 12a.
- `docs/canvas-primitives.md`, Check input: shape readings: the fields, the readings, `timing.check_ms` ("counts from
  the evaluated arrays to the compared results") and the Cost line the criterion repeats.
- For surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`),
  `scripts/wait-ratchet.mjs`, `crates/deep-show` (`src/geometry/shape.rs`, `src/geometry.rs`, `Cargo.toml`),
  `crates/deep-canvas-scene3d/src/builders.rs` (`lathe@1`'s params), `benchmarks/canvas.mjs` (how a release
  `deep-show` is built), and the suites `405-redraft-ac4`, `262-redraft-1830`, `4291-redraft2-merge-base`,
  `1406-redraft-4689`, `1431`, `440`, `484` and `1832/README.md` (the line form) for form.

## Run

```sh
npx vitest run tests/acceptance/1700-redraft-4688/
npx tsc -p tests/acceptance/1700-redraft-4688/tsconfig.json
```

It runs alone and in the timed lane (`lane.json`). Off a fit reference Mac it builds nothing and both tests skip with
`INCONCLUSIVE: …`. On one it runs `cargo build --locked --release -p deep-show --bin deep-show` (cargo reuses a fresh
release binary; `CARGO_TARGET_DIR` is honoured), copies the binary out of `target/`, and runs it.

## The part and the readings

- **The part**: one `lathe@1` item, `torus`, in a `scene` document: a closed outline of 100 points on a circle of radius
  0.25 m centred 1 m from the axis, turned a full turn in 500 segments: 100 bands × 500 segments × 2 = 100,000
  triangles, the issue's torus (radius 1 m, tube radius 0.25 m). It is lifted 0.25 m so its lowest points are on the
  ground. The warm-up run also asks `geometry` for the item's mesh and fails unless it holds exactly 100,000
  triangles.
- **One process (`deep-show run`) is one timed run**: the agent's `deep_show` of the document, then the `verdict` on a
  claim of 40 `geometry.shape` requirements, each reading one thing of the torus: `parts` (expect 1), `closed` (true),
  `holes` (1), `volume` (the polyhedron's own volume, computed here by the divergence theorem from the same 100 × 500
  rings, within 1e-9 relative), `section {axis: y, at: 0.35}` (2 loops), `probe` down through the tube (meets), `tips
  {axis: y}` (no expect) and `rests {on: ground}` (true), each five times. Every run fails unless each row reads
  PASS (INCONCLUSIVE for `tips`, which has no expect), holds a result for its reading and reports `timing.check_ms`,
  so the time judged is of readings that were really made.
- **The values**: per run, the slowest `timing.check_ms` of the 40 rows, judged against 50 ms; and the slowest of the
  five section-only rows, judged against 10 ms. A section-only check reads the section alone.

## How each run lasts over 100 ms

The idle reading spans the whole `deep-show run` process: start-up, the show of a 100,000-triangle part, and 40
checks, each of which builds and reads the part again. The values are the rows' own `check_ms`, so the process can be
as long as it needs to be without changing the reading. A run whose idle reading is null (under 100 ms or unread)
makes the verdict INCONCLUSIVE and the test skips.

## Timing rule (#4609)

- Every call to `judgeLimit` passes `limit`, `runs`, `fingerprint`, `loads` and `idle`. Each run's `idle` is
  `idleSince(idleMark())` around its process; `loads` is the one-minute load read at its start and end.
- **The load is pinned**: `helpers.ts`, loaded before `scripts/benchmark.mjs` is imported, replaces `os.loadavg` in the
  vitest worker with `[4 × cores + 1, …]` and calls `syncBuiltinESMExports()`. `os.cpus()` stays real. So a judge
  that decides by the load reads every run loaded; one that decides by `idle` does not.
- **Whether this machine can judge**: `judgeLimit` on five stand-in runs of 0 with this machine's fingerprint, loads of
  0 and every core idle. PASS there means a fit reference Mac (the judge's own fingerprint checks). It is asked before
  the build (to skip the build off a fit machine) and again after the five runs, on the fingerprint the deciding call
  uses.
- **Verdicts**: FAIL fails. PASS passes. INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more
  fails when its reason calls the machine off the reference Macs: the judge read the load. An INCONCLUSIVE whose five
  runs straddle the limit (some within it, some over, past no margin) is the judge's own word on a mixed set: it, and
  any other INCONCLUSIVE, skips with a message starting `INCONCLUSIVE`, never a pass.

## Twins (`twins.json`)

| Twin | Edit | What fails |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`: `judgeLimit` calls a run loaded when its load at start or end is at or above `cpus().length`, and ignores `idle` | Both tests, on a fit reference Mac with a core idle over each run: the planted load makes the verdict INCONCLUSIVE, and each fails at its assertion on the verdict |
| `reading-over-budget` | `crates/deep-show/src/geometry/shape.rs`: 300 ms of sleep after the reading's clock starts | Both tests: every row's `check_ms` is over 300 ms, so all five runs are over 50 ms and 10 ms past the margin, even with a spike of 100 ms or more in one run, and `judgeLimit` reads FAIL |

## Readings where the issue leaves a choice

- **"Every reading"** is each of the eight readings the issue lists, each alone in its own check, so a row's
  `check_ms` is that reading's time. The run's value is the slowest row, so all of them have to be under 50 ms.
  `section` counts as a reading too.
- **"One section"** is a check whose only reading is one `section`.
- **"On the reference Mac in the local preflight"**: `judgeLimit` and `fingerprint` from `scripts/benchmark.mjs`,
  five release runs after one warm-up, in the timed lane.
- **"Compared with the merge base"**: the limits are the issue's own, absolute numbers. Comparing them with the merge
  base's run is the budget window's job (parallel proof 12a). This suite doesn't build the merge base: a second
  release build of `deep-show` would not fit the folder's time bound. It adds no `benchmarks/budgets.json` task.
- **The part** is a torus from `lathe@1`, since its triangle count follows from its params and a geometry call checks
  it. The criterion doesn't say which closed part to use.

## Wall time

The release build is most of it: seconds when the binary is fresh, and minutes cold. Then 12 `deep-show` processes of
about a second or two each. Each test is bounded at 7 minutes, the build at 16, the folder at the lane's 20.

## Not covered

- The merge base's own reading of the same budgets (see above).
- The values of the readings, which other criteria prove. They are checked here only so that the times judged are
  times of readings that were really made. `tips` has no expected value on the torus.
