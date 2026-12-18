# #205: the WGSL subset's budgets, redrafted blind under #4609

One criterion of #205, drafted blind for #4688 from the issue's body, #4609's body (the rule a timing judge follows
now), `docs/technical-design.md` (How we know version 0 works: Criteria to tests, Wrong programs, Dogfooding; How runs
become one of five verdicts: Failing on an assertion), `docs/parallel-proof.md`, `AGENTS.md`, `GLOSSARY.md` and the
source in the export at `main` 98d8c9d0e (`scripts/benchmark.mjs`, `crates/deep-gpu-layer/src/effects/check_operator.rs`,
`crates/deep-gpu-layer/src/live.rs`, `crates/deep-show/src/packs.rs`, `crates/deep-canvas-effects/src/{module,source}.rs`,
`benchmarks/operator-subset.mjs`, `packs/fx-1.0.0` and `packs/chrome-fx-1.0.0` for the pack shapes, and other suites'
conventions: `tests/acceptance/161`, `tests/acceptance/1830-redraft-4609`, `tests/acceptance/1832/README.md`). No
earlier suite of #205 was read.

## Run

```
npx vitest run tests/acceptance/205-redraft-4688
```

The file builds `deep-gpu` and `deep-show` once, release, with `cargo build --locked --release --bin deep-gpu --bin
deep-show`, copies both out of the target folder, and runs them with `run` (one scenario line on stdin, one answer line
out). It is a timed lane (`lane.json`): it runs alone. On a warm target the whole file takes a few minutes; the build is
bounded at 12 minutes, each test at 4 to 6.

## The criterion and its expected values

| ID | Criterion | Test (`budgets.test.ts`) | Expected |
|---|---|---|---|
| `#205.addd3dca` | Budgets, on the reference Mac in the local preflight, compared with the merge base: parsing and lowering a 300-line source takes under 2 ms off the UI thread; a pack of 50 graphs and 50 step functions checks in under 1 s; and an operator written in the subset costs the same GPU time per frame as its hand-written graph, within 2% | `#205.addd3dca parsing and lowering a 300-line source ...` | each `check_operator` reply's `timing.lower_ms`, averaged over the run's sources, within 2 ms; `timing.lower_thread` is never `timing.ui_thread`; the source lowers (a `canonical` graph, no `operator_source`/`operator_unbounded`) |
| | | `#205.addd3dca a pack of 50 graphs and 50 step functions checks in under 1 s ...` | each `install_pack` reply `installed`, its `check_ms` averaged over the run's packs within 1,000 ms |
| | | `#205.addd3dca an operator written in the subset costs the same GPU time ...` | the median GPU span of the `shade` pass over frames 4 to 119, from the source and from the hand-written graph, apart by at most 2% of the hand-written graph's |

Each limit is judged by `judgeLimit` in `scripts/benchmark.mjs`, imported, on five runs after one warm-up run, with
each run's `loads` (`{start, end}`) and `idle` (`idleMark()` before the run, `idleSince(mark)` after it, the run being
the whole process or, for the GPU time, both processes). PASS passes; FAIL fails. INCONCLUSIVE fails the test when the
same judge, asked about the same machine and the same runs' `idle` with no load beside them (`runs` of 0 against a
limit of 1, loads of 0), reads PASS: a fit reference Mac with every run's `idle` at a core or more, so the verdict could
only have read the load or the runs straddled the limit. Any other INCONCLUSIVE skips with a message starting
`INCONCLUSIVE`, as does a Mac whose passes carry no GPU timestamps and any platform but macOS for the two GPU tests.

### Each run lasts well over 100 ms

- Lowering: one `deep-gpu run` process with 100 `check_operator` calls, each a different 300-line source (its constants
  moved by the call's number, so nothing is reused), the run's value the mean `lower_ms`. While a warm-up process
  takes under 400 ms, the count grows (`1.5 × 400 / its ms`) and another warm-up runs at the new count.
- Pack check: one `deep-show run` process installing fresh 50-graph packs, each with its own name and folder, so each
  runs its own check, the value the mean `check_ms`. After a first warm-up (the copied binary's first launch), the count
  starts at one and grows the same way until a warm-up process lasts 400 ms, so `idleSince` (100 ms floor) reads.
- GPU time: two `deep-gpu run` processes of a `live` call drawing 120 frames at 60 fps, which is seconds.

### The load is pinned

At the file's load, before `scripts/benchmark.mjs` is imported, `os.loadavg` answers this machine's core count plus 7.5
and `module.syncBuiltinESMExports()` carries it to every importer in the vitest worker; `os.cpus()` stays the kernel's.
Every run's `loads` is read from it, and each test asserts it reads the pinned value. So a judge that decides by the load
reads every run loaded, and one that decides by `idle` reads the cores the runs really left idle. The pin is undone after
the file.

## Wrong program

`twins/decides-by-load/lines.json` (line form, `tests/acceptance/1832/README.md`): `judgeLimit` in
`scripts/benchmark.mjs` reads a run as loaded when its load at start or end is at or above `cpus().length`, and no
longer reads `idle`. Under it, on a fit reference Mac, each test's verdict is INCONCLUSIVE (the pinned load) while the
judge's own reading of the machine and the runs' `idle` with no load is PASS, so each test fails at
`expect(verdict.status).toBe('PASS')` in `settle` (`helpers.ts`). Off a fit reference Mac the twin, like the change,
reads a skip.

## Readings where the issue leaves a choice

- "Compared with the merge base": the merge base has no WGSL subset, no pack graphs of every kind and no lowering, so
  there is no base run to set beside these; the criterion's own limits (2 ms, 1 s, 2% of the hand-written graph in the
  same build) are judged absolutely, the third against its in-build counterpart.
- "Parsing and lowering takes under 2 ms": `timing.lower_ms`, which `check_operator` reports from reading the source to
  its lowered graph, on the worker thread it names beside the UI thread. Each run's value is its sources' mean, so a run
  is long enough for its idle cores to be read; the 300 lines are counted by the test.
- The 300-line source is 148 literal `let`s, each scaling the running value by one of them, between the entry's head and
  its return: about 150 steps, under the 256-step limit. It declares no `In` or `Out`: the front end declares them from
  the operator's inputs and outputs (`crates/deep-effects-source/src/lib.rs`, `prelude`), and a second is a redefinition.
- "A pack of 50 graphs and 50 step functions": 50 pass graphs shaped as fx@1's, each calling its own step function
  (`<pack>.f<n>@1`, a gain, a lift and a clamp) through `use@1`; the time is `install_pack`'s `check_ms`, the pack
  check's own wall time, release build.
- "The same GPU time per frame": the median GPU timestamp span of the operator's pass, frames 4 to 119 of a 120-frame
  live session at 1280×720, for the source and for a hand-written graph of the same operations in the same order (60
  lines of `sin(x * a + y)`, a clamp and a compose); the two processes alternate which goes first each run, and the
  value is `100 × |source / hand-written − 1|`, judged against 2.

## What this suite does not prove

- The merge-base comparison, for the reason above.
- That the GPU time holds on a reference Mac that reads its passes without GPU timestamps; such a run skips.
- That the pack check's time is the issue's own pack (toon@1); it is a pack of the size the criterion names.
