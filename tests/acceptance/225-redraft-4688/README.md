# Blind redraft of #225's budget criterion: 1,000 streams of 60 steps integrate in under 30 ms at check

Criterion `#225.18b68534`: "Budgets, on the reference Mac in the local preflight: 1,000 streams of 60 steps integrate in
under 30 ms at check". A first draft from the sources below, judged under the rule of #4609: a timing run counts by the
cores the machine left idle over it, never by the one-minute load.

## What was read

Issue #225's body and #4609's body (as saved for this job) and the criterion's text; `AGENTS.md`, `GLOSSARY.md`;
`docs/technical-design.md` ("How we know version 0 works", with Dogfooding, Wrong programs, "Failing on an assertion",
Criteria to tests); `docs/parallel-proof.md`; `docs/canvas-primitives.md` (Vector field `vector_field@1`: fields,
semantics and Cost, "about 25 ms for 1,000 streams of 60 steps (estimate)"); `scripts/benchmark.mjs` (`references`,
`fingerprint`, `judgeLimit`, `idleMark`, `idleSince`, `measureOnce`); `scripts/lanes-lists.mjs` (the lane file's
shape); `scripts/wait-ratchet.mjs` and `scripts/comment-ratchet.mjs` (the `// deadline:` marker);
`tests/acceptance/1832/README.md` (the line form of a twin); at the base, `crates/deep-canvas-marks/src/vector_field.rs`
and `vector_field/arrows.rs` (`integrated`, `answer`'s `integrate_ms`, `streams_of`'s defaults), `crates/deep-show`
(`main.rs`: the host clock handed to the field, the `vector_field` call; `frames.rs`; `Cargo.toml`: `full` by default);
for conventions, `tests/acceptance/223/` (its `deep-show run` scenario shape, its film envelope) and
`tests/acceptance/311-redraft-4609/` (a timing test under #4609 and its `tsconfig.json`).

## The surface

`deep-show run` (release build, default features, so the data module is in): one JSON scenario line in, one answer
line out. Each of five films holds one `vector_field@1` item `field`, `fn {x: "-y", y: "x"}`, with
`streams: {starts: {points: [1,000 points]}, step: 0.05, time: 3}`: 60 steps of 0.05 each, 61 points a stream. The film
is shown with `deep show`, which checks it, and the `vector_field` call answers the field's streams and `integrate_ms`,
the milliseconds the field's integration took by the host's clock. The integration is kept by its field, vars, starts
and options, so a field integrated at check answers the check's time.

## How to run

On a reference Mac, on mains power, Low Power Mode off, thermal state nominal, the machine otherwise idle, Node 24:

```sh
npm ci   # once, if node_modules is missing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/225-redraft-4688 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/225-redraft-4688/tsconfig.json
```

The test runs `cargo build --locked --release --bin deep-show` itself (with `CARGO_TARGET_DIR` if set) and copies the
binary into a temporary folder. With `--root`, Vitest writes `node_modules/.vite/` in this folder; delete it after a run.

Run time: the release build, minutes from cold and seconds when warm, then six `deep-show run` processes (one warm-up,
five timed) of a few seconds each. About one minute on a warm target.

## Expected values

| | Value |
|---|---|
| Work | per field: 1,000 streams, each of 60 steps (61 points) of RK4 at step 0.05 for time 3 |
| Starts | a 40 × 25 grid over [−1, 1]²: x = −1 + 2i/39 + k/1000 for field k, y = −1 + 2j/24; every stream stays within its box (starts ± `pad` 3), so none stops early |
| Limit | 30 ms an integration |
| A run | one `deep-show run` process showing five fields; its reading is the mean `integrate_ms` of its five fields |
| Runs | one warm-up run, discarded, then five timed runs |
| A run's idle | `idleSince(idleMark())` from `scripts/benchmark.mjs`, read just before the process starts and just after it ends |
| A run's loads | `{ start, end }` one-minute load read at the same two moments (planted, below) |
| Judge | `judgeLimit({ limit: 30, runs, fingerprint: fingerprint(), loads, idle })`, imported from `scripts/benchmark.mjs`, the fingerprint read after the runs |

A run counts only if every field was presented with no error, answered 1,000 streams of 61 points each, and gave an
`integrate_ms` above 0; anything else fails with `FAIL`, so nothing unmeasured passes.

Outcomes: PASS passes. FAIL fails at an assertion starting `FAIL`. BLOCKED is thrown. INCONCLUSIVE is a skip whose
message starts `INCONCLUSIVE` with `judgeLimit`'s reason when the machine is not a fit reference Mac (as `references`
and `fingerprint` define it: model, chip and memory of one of them, mains power, Low Power Mode off, thermal state
nominal, a macOS build), when a run's `idle` is under 1,000 or unread, or when the five runs are neither all within the
limit nor all over it by more than the margin. INCONCLUSIVE on a fit reference Mac with every run's `idle` at least
1,000 and the runs on one side of the limit is a failed assertion saying the judge read the load.

## The planted load

Before the runs the test replaces `loadavg` on `node:os` in the process that calls `judgeLimit` with one that reads
2 × cores + 1 (cores from `os.cpus()`), and calls `module.syncBuiltinESMExports()`, so every ESM import of `loadavg`
reads it; `os.cpus()` stays real, so `idleSince` reads the kernel's ticks. The test checks that every run's loads read
above the cores, and restores `loadavg` at the end. A judge that decides by the load reads INCONCLUSIVE on every run; a
judge that decides by idle cores judges the five runs.

## The twin

`twins/load-judge/lines.json` (line form, `tests/acceptance/1832/README.md`) replaces, in `scripts/benchmark.mjs`'s
`judgeLimit`, the three lines that read each run's `idle` with three that read each run's `loads`: a run whose load at its
start or end is at or above `cpus().length` is loaded, and `idle` is ignored. Under it, on a fit reference Mac with the
machine idle, the planted load makes the judge read INCONCLUSIVE, and the test fails at the assertion saying the judge
read the load. `twins.json` maps `#225.18b68534` to it.

## Readings where the issue leaves a choice

- "Integrate at check" is read as the field's `integrate_ms` from the `vector_field` call after `deep show`, the host
  clock's time of the one integration the check made, not the wall time of the process.
- "1,000 streams of 60 steps": the field (−y, x) of the issue's other criteria, the defaults step 0.05 and time 3
  (60 steps), 1,000 explicit start points, no arrows, no flow.
- One integration lasts tens of ms, under the 100 ms the cores' counters need, so a run holds five fields (distinct
  starts, so none reuses another's integration) and the whole process is the run; its reading is the mean per
  integration.
- The document names `requires.modules.data`, as the design asks of a document using a module's kinds.
- `lane.json`'s `timed` names the file relative to this folder (`budgets.test.ts`), as `scripts/lanes-lists.mjs` reads a
  lane file; a repo path there would make the lane file unreadable.

Type-checked with `tsc --noEmit -p tests/acceptance/225-redraft-4688/tsconfig.json` (clean). Not run: no machine slot
was granted for this draft.
