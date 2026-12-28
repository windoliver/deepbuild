# Blind redraft for #4688 of #732's budget criterion

Written blind for one criterion of issue #732 ("PPTX export: a staged piece leaves as an editable deck"), from the
issue's body, the design and the base commit `98d8c9d0e` (main), with #4609's timing rule. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft (design: Dogfooding).

The criterion, `#732.bbcc6582`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a 20-stage piece with two 3D
> stages exports in under 5 s

## What was read

- Issue #732's body and issue #4609's body.
- `docs/technical-design.md`, How we know version 0 works (the budget rule, the loaded run by idle cores, the
  reference Macs, Dogfooding); `docs/parallel-proof.md` section 12a; `AGENTS.md`; `GLOSSARY.md`.
- `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`).
- `benchmarks/canvas.mjs`'s `pptx-export` workload and `benchmarks/tasks/0144-pptx-export.json`, for the piece and
  the `deep-show run` call shape; `crates/deep-show/src/export/pptx.rs` (the receipt's `slides` rows: `stage`,
  `native`, `pictures[].items`), `crates/deep-show/src/present.rs` (a stop's `marker` is the marker's ID),
  `crates/deep-pptx-reader/README.md` (the pinned LibreOffice); `crates/deep-show/Cargo.toml` (the default build is
  the full set).
- `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/1015-redraft-4644a` and
  `tests/acceptance/1406-redraft-4689` and `tests/acceptance/4609/plants/counters.mjs` for form only; nothing is
  imported from them.

## Run it

```sh
export PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH
node --test tests/acceptance/732-redraft-4688/
```

macOS, Node 24, the pinned LibreOffice installed where `deep-pptx-reader` finds it (without it the export is BLOCKED and
the test fails, never passes), and a GPU for the two 3D stages. The test's `before` hook builds
`cargo build --locked --release -p deep-show --bin deep-show` through `scripts/throttle.mjs build` (allowed an hour,
mostly the wait for the build slot); `CARGO_TARGET_DIR` is honoured. No npm build is needed. The test itself makes six
exports, about half a minute on a reference Mac. It runs alone (`lane.json`).

## The test

`ac10-budget.test.mjs`: `#732.bbcc6582 budget: a 20-stage piece with two 3D stages exports to a pptx deck in under 5 s,
five runs after a warm-up, on the reference Mac`.

- The piece (`deck.mjs`): a 1920 × 1080 film with 20 stage markers `s1`…`s20` half a second apart, each with notes; a
  title text box, a rounded card that moves each stage, and a 3D `display@1` with an `inset@1` on its screen, brought
  into the camera's view at stages `s7` and `s14` only (out of view elsewhere). It is the perf workload's piece.
- Each run is one fresh `deep-show run` (release build) given the piece by a `deep show` call and then an `export` call
  `{ range: 'stages', video: { codec: 'pptx' }, pptx: { slide: [1920, 1080] } }` into a temporary folder.
- Work checked on any machine, in every run: the reply is `exported`; the receipt's target is `pptx`; its slides are
  the 20 stages in order; the slides of `s7` and `s14` each hold a picture whose items include the display or its
  inset; the file is a zip whose slide parts are `ppt/slides/slide1.xml` to `slide20.xml`.
- Timed: one warm-up run, then five. Each run's time is the wall time of the whole `deep-show run` process, from spawn
  to exit, measured by the test. Each run's `idle` is `idleSince(idleMark())` around it (real per-core counters);
  each run's `loads` is `os.loadavg()[0]` at its start and end.
- The load is pinned: the test replaces `os.loadavg` with a reading of four times the cores plus one and calls
  `syncBuiltinESMExports()` before it imports `scripts/benchmark.mjs`, so `judgeLimit` sees a load above the cores in
  every run while `os.cpus()` stays real. The test asserts the planted readings are above the cores.
- Judged by `judgeLimit({ limit: 5000, runs, fingerprint: fingerprint(), loads, idle })` (ms): PASS passes, FAIL fails.
  INCONCLUSIVE on a fit reference Mac (one of `references` by model, chip and memory; mains power; Low Power Mode off;
  thermal state nominal; a macOS build) with every run's `idle` at 1000 or more fails the test. Any other INCONCLUSIVE
  (another machine, battery, thermal, a run with under one core idle) skips with a message starting `INCONCLUSIVE`.

## Readings where the issue leaves a choice

- "exports in": the time a person waits for the deck, read as the whole `deep-show run` process wall time, which
  holds the piece's load and the export (the deck written, read back by the independent reader and drawn by the
  pinned LibreOffice, as the scope requires before the file takes its name). It is an upper bound on the receipt's
  own `timing.wall`, which the test does not use as its reading.
- "compared with the merge base": the 5 s limit is absolute. The merge base this criterion was written against has no
  `pptx` target, so there is no base export to time; the perf lane's comparison of `pptx-export` in
  `benchmarks/budgets.json` with the merge base is outside this test.
- "a 20-stage piece with two 3D stages": two of the twenty stages show a 3D display (with an inset on its screen) in
  view; the others hold 2D marks only.
- The release build: what a person runs. The perf workload runs the debug build; a release build is not slower.

## The twin

`twins/judges-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit` to decide by the load, as before #4609:
a run whose `loads` reading at start or end is at or above `cpus().length` is loaded (INCONCLUSIVE), `idle` ignored.
With the planted load above the cores, it reads INCONCLUSIVE on every run; on a fit reference Mac with every run's
`idle` at 1000 or more, the test fails at its `assert.equal(verdict.status, 'PASS', ...)`. `twins.json` maps
`#732.bbcc6582` to it.

## Not covered here

- Linux: the criterion is a reference Mac budget; elsewhere the test runs the exports and their shape checks, then
  skips as INCONCLUSIVE.
- The GPU lease for 3D work: the test does not take one; `lane.json` runs it alone.
- The test was not run by this job (blind jobs build and run nothing); `node --check` passes on both `.mjs` files.
