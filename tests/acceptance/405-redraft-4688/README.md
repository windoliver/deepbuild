# Blind redraft of #405's budget criterion under #4609's timing rule

Criterion `#405.17969a94`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: the geometry audit of a
> 1,000-part figure takes under 500 ms, and determinism hashing adds under 5% to render time

Written by a blind job from issue #405's body, the criterion, issue #4609's body (the timing rule) and the base export
only. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs);
  `docs/parallel-proof.md` (section 12a, the table in section 3); `tests/acceptance/1832/README.md` (the line-twin form).
- `docs/canvas-primitives.md`: Geometry audit (cost: 500 ms per 1,000 parts), Geometry audit: scenes (`scope: figure |
  scene = figure`), Control sweep.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`.
- `crates/deep-show/src/geometry_audit.rs` and `geometry_audit/exceptions.rs` (the check's input, `floating`, its
  states, `audit_document`'s `ms`), `crates/deep-canvas/src/geometry_audit.rs` (`audit`, what holds a part in a
  figure), `crates/deep-show/src/verdict.rs` (`judge_audit`'s `timing.check_ms`; `determinism_runs`' summed
  `timing.render_ms` and `timing.hash_ms`), `crates/deep-show/src/time.rs` and `determinism.rs` (where a render and its
  GPU pixel hash are timed), `crates/deep-show/Cargo.toml`, `benchmarks/canvas.mjs` (the perf lane's release builds),
  `scripts/lanes-lists.mjs` (`alone`, `timed`, `byHand`, `lane.json`).
- For conventions only: `tests/acceptance/2013/helpers.ts` (claims, `verdict` rows), `1897/helpers.ts`
  (`document.determinism`), `408-redraft-ac5/`, `2760-redraft-ac8/`, `307/helpers.ts`, `3300/`, `4609/lane.json`,
  `25/twins.json`.

## Run it

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 npx vitest run --root tests/acceptance/405-redraft-4688
npx tsc --noEmit -p tests/acceptance/405-redraft-4688/tsconfig.json
```

Each test first reads `fingerprint()`. Off a fit reference Mac it skips with `INCONCLUSIVE: not a fit reference Mac: ...`
before building anything. On one it builds `cargo build --locked --release -p deep-show --bin deep-show` (the perf
lane's build, so its `target/release` is usually warm), copies the binary out, and times. `lane.json` runs the folder
alone and marks `budgets.test.ts` timed.

## The surfaces

- `deep-show run`, one scenario line in, one answer line out: the agent's `deep_show` of the figure, then `verdict` on
  six claims, each with one requirement of the same check on the figure.
- The geometry audit: requirement check `{kind: "geometry.audit", floating: ["p0000"]}` (scope defaults to `figure`,
  states default to every state the figure can reach: rest). Its verdict row's `timing.check_ms` is the audit's time.
- Determinism hashing: requirement check `{kind: "document.determinism", at_times: ["0s"]}` (same machine). Its row's
  `timing.render_ms` and `timing.hash_ms` are the canonical renders' time and their GPU pixel hashes' time.
- `scripts/benchmark.mjs`'s `judgeLimit`, `fingerprint`, `references`, `idleMark` and `idleSince`, imported into the test
  process.

## The figure

Profile `figure`, `scene3d`, a camera and 1,000 `mark.box@1` parts `p0000` to `p0999`, 0.1 m cubes on a 10 × 10 × 10
grid 0.1 m apart, each face touching its neighbours. `p0000` is declared floating in the check, so every other part is
held through contacts. One fault is planted: `p0999`, the last part, moved 0.05 m along −x into `p0899`. Every timed
audit must FAIL naming a `geometry.overlap` of `p0899` and `p0999`, so a run that skips parts or audits nothing fails
before any timing. Every timed determinism row must PASS with `render_ms > 0` and `hash_ms > 0`.

## Expected values and the timing

- Audit: each run's reading is the mean `check_ms` of audits 2 to 6 in one process (audit 1 is a warm-up); limit 500 ms.
- Hashing: each run's reading is `100 × Σ hash_ms ÷ Σ render_ms` over determinism rows 2 to 6 in one process (row 1
  builds the hash pipeline and warms the renderer); limit 5 (percent).
- One warm-up process, then five timed processes. Each run's `idle` is `idleSince(idleMark())` around the whole
  `deep-show run` process (it lasts well over 100 ms: a release start, a 1,000-item `deep_show`, six audits or twelve
  renders on the GPU). Each run's `loads` is `{start, end}`, `os.loadavg()[0]` read just before and after it.
- The load is pinned: before the runs the test process replaces `os.loadavg` with one returning `2 × cores + 1` and
  calls `module.syncBuiltinESMExports()`, and restores both after. `os.cpus()` stays real. So the loads passed to
  `judgeLimit` are planted above the cores, and only `idle` can decide (#4609).
- Verdicts: PASS passes. FAIL fails. BLOCKED throws. INCONCLUSIVE is a skip whose reason starts `INCONCLUSIVE` when the
  machine is not a fit reference Mac (model, chip, memory, mains power, Low Power Mode off, thermal state nominal,
  macOS build) or a run's `idle` is under 1000 or unread; otherwise, on a fit reference Mac with every run's `idle` at
  1000 or more, INCONCLUSIVE is a test failure.

## Wrong program

`twins.json` maps `#405.17969a94` to the line twin `twins/judge-reads-load/lines.json`. It replaces the three lines of
`judgeLimit` that read `idle` with lines that read `loads` instead: a run whose load `start` or `end` is at or above
`cpus().length`, or a `loads` that isn't one per run, puts the result INCONCLUSIVE, and `idle` is ignored. The `find`
matches once in `scripts/benchmark.mjs`; the result passes `node --check`. Under it, each test's planted loads make
`judgeLimit` read INCONCLUSIVE on a fit reference Mac whose runs left a core idle, and each test fails at its assertion
`not.toBe('INCONCLUSIVE')`. The merge base already holds #405's implementation, so the twin is the wrong program that
proves these tests.

## Readings where the issue leaves a choice

- **"A 1,000-part figure"**: a `figure` document of 1,000 solid parts, audited at the default `scope: figure`, with one
  planted overlap so that each timed audit is shown to reach the last part.
- **"Takes under 500 ms"**: the audit's own `timing.check_ms` per audit, the mean of five audits in one process, as the
  reading of a run; the budget is per audit, and one process holds several so each run lasts well over 100 ms.
- **"Determinism hashing adds under 5% to render time"**: the share `hash_ms ÷ render_ms` the `document.determinism`
  row reports, on the same 1,000-part figure at 640 × 480, after the first row (pipeline creation) of each process.
- **"Compared with the merge base"**: these tests judge the criterion's absolute limits on this checkout with
  `judgeLimit`. They don't build or time the merge base; the perf lane's comparison with the merge base is not proven
  here.
- **Release build**: the budgets are of the product, which ships release; the perf lane builds `deep-show` release.
  A cold release build may take much of the lane's 20-minute cap; on a warm `target/release` the suite takes a few
  minutes.
- **No GPU**: on a fit reference Mac there is one; a determinism row without timing fails at its assertion.

Not run here: this job never built or ran these tests (no `node_modules` in the export, so `tsc` wasn't run either).
