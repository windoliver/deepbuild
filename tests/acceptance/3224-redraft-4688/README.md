# #3224, criterion `#3224.0a5393b3`: the budget of `document.changes`, blind redraft under #4609

A blind redraft of the one timing criterion of #3224, written under #4609's rule: a timing run counts by the cores the
machine left idle over it, never by the one-minute load.

## What was read

- The body of #3224 and of #4609, and the criterion text.
- In this checkout: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Dogfooding,
  Wrong programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` (12a),
  `docs/canvas-primitives.md` (Check input, and Check input: `document.changes`, whose Cost line is this budget),
  `docs/adr/0050-document-changes.md`, `crates/deep-canvas/src/changes.rs`, `crates/deep-show/src/verdict/changes.rs`,
  `crates/deep-show/src/verdict.rs`, `crates/deep-show/tests/document_changes.rs`, `scripts/benchmark.mjs`
  (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), `benchmarks/canvas.mjs` (the release build and
  its 10,000-rect board), and other suites' conventions (`tests/acceptance/1832/README.md` for the line form,
  `1830-redraft-4609`, `3266`, `262-redraft-1830`, `4291-redraft-4609`).

## How to run

```
npx vitest run tests/acceptance/3224-redraft-4688/
```

It runs alone (`lane.json`). It builds deep-show with `cargo build --locked --release -p deep-show --bin deep-show`
and runs the copy of `target/release/deep-show` (or `$CARGO_TARGET_DIR/release/deep-show`).

## The criterion and its expected values

| Criterion | Test | Expected |
|---|---|---|
| `#3224.0a5393b3`: on the reference Mac, the check on a 10,000-item document takes under 50 ms, inside the cheap checks' bound | `budget.test.ts` | `judgeLimit` with `limit: 50` (ms) on five runs reads PASS |

**The surface.** `deep-show run` (release) with one scenario: `deep_show` of a board of 10,000 `rect@1` items, 100 to a
row (the shape of `benchmarks/canvas.mjs`'s board), then `deep_show` of the same board with one item, `r05050` (the
door), 2 px shorter, then 20 `verdict` calls on a claim whose one requirement is
`document.changes {since: <the first revision's hash>, within: ["r05050"], created: "refuse"}`. The hash is read by a
`revisions` call in an earlier, unmeasured run of the same first show.

**What each verdict must say** (checked on every one of the 20 verdicts of every run, the warm-up's included): the row's
result is PASS, `changed` is `["r05050"]`, `created` and `removed` are empty, `unchanged` holds 9,999 IDs, and
`timing.check_ms` is a positive number. So the 10,000 entries were read on both sides.

**What is timed.** `timing.check_ms`, which the design's result shape and ADR 0050 define as the whole row's time:
reading the input, finding `since` through the revision history and the comparison. A run's value is the mean of its 20
verdicts' `check_ms`. The whole `deep-show run` process (two shows of 10,000 items, 20 verdicts) is one run for the
idle reading, so each run lasts well over 100 ms (seconds, by the two 10,000-item shows alone), though the check itself
may take a few ms.

**How it is judged.** One warm-up run, then five runs. Around each, `idleMark()` before and `idleSince(mark)` after,
and the one-minute load at its start and end. `judgeLimit({limit: 50, runs, fingerprint, loads, idle})` from
`scripts/benchmark.mjs` decides:

- FAIL fails the test; BLOCKED fails the test.
- PASS passes.
- INCONCLUSIVE on a fit reference Mac (the judge's own conditions: a `references` model, chip and memory, mains power,
  Low Power Mode off, thermal state nominal, a macOS build) with every run's `idle` at 1000 or more fails the test: the
  judge read something other than the idle cores.
- Any other INCONCLUSIVE skips, with a message starting `INCONCLUSIVE`. A machine that is not a fit reference Mac
  skips before the build.

**The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test process's `os.loadavg` answers
4 × cores + 4 for every reading (`createRequire('node:os')`, then `syncBuiltinESMExports()`), and `os.cpus()` stays
real. Every `loads` entry the judge gets is that planted load, above the core count. A judge that decides by the load
reads INCONCLUSIVE on every fit run; one that decides by `idle` does not.

## Wrong program

`twins/decides-by-load/lines.json` (line form, `tests/acceptance/1832/README.md`) replaces the three lines of
`judgeLimit` that read `idle` with three that read `loads`: a run is loaded when its load at start or end is at or
above `cpus().length`, and `idle` is ignored. Under it, on a fit reference Mac with every run leaving a core idle, the
judge reads INCONCLUSIVE on the planted load and the test fails at its own assertion on the verdict
(`expect(...).toBe('PASS')`). The edited file passes `node --check`.

## Readings where the issue leaves a choice

- **"The check"** is read as the `document.changes` row's own `timing.check_ms`, not the verdict call's wall time: a
  verdict also does work for other check kinds, and the design gives `check_ms` as this check's time.
- **"A 10,000-item document"** is read as 10,000 items of the working agent's one layer, on a board, with a revision
  that changes one item inside the bound: the case the design's Cost line describes ("an entry whose JSON is equal is
  read once, and only one written differently is brought to its canonical form"). A revision that rewrites every entry
  is not timed.
- **"Inside the cheap checks' bound"** is the same number, 50 ms per 10,000 items (Check input, Cost), so the one limit
  covers both.
- **"In the local preflight"**: the folder is a timed lane run alone (`lane.json`); it does not run the preflight itself.
- The criterion compares with no merge base, so no merge-base build is made.

## What this does not prove

- The criterion on a reference Mac other than the one that runs it: each run judges the machine it runs on.
- The time of a revision whose every entry differs from `since` (see above).
