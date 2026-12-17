# Blind redraft a of #3226's budget criterion

Criterion `#3226.5104c23d`: "Budget, on the reference Mac in the local preflight, compared with the merge base: the
audit stays within 500 ms per 1,000 parts".

Written blind from issue #3226's body, the design and the base commit `3691bbc57` only. The implementing change's diff,
the issue's other suites and earlier drafts were not read. The implementing agent doesn't edit these files (AGENTS.md,
Proof).

## What was read

- Issue #3226's body (scope and the eight criteria; this suite covers the last).
- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md` (How we know version 0 works, Wrong programs, Dogfooding, Repo
  guards); `docs/canvas-primitives.md` (Geometry audit, whose Cost is "≤ 500 ms per 1,000 parts, off the UI thread";
  Geometry audit: scenes, whose `support` holds `gravity`, `tolerance` and `floating`; Constraint: rest_on; Check
  input: shape readings).
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`); the headers of
  `scripts/wait-ratchet.mjs`, `comment-ratchet.mjs`, `size-ratchet.mjs`, `alone-lint.mjs`, `twins-lint.mjs`; "The line
  form" in `tests/acceptance/1832/README.md`; root `Cargo.toml` (`deep-canvas` builds at `opt-level = 3` in dev).
- At the base: `crates/deep-canvas/src/geometry_audit.rs` (`audit`, `near_pairs`, `Config`) and
  `geometry_audit/support.rs` (`rests_on`, `gap_along`, `overhang`, `centre`); `crates/deep-show/src/geometry_audit.rs`
  (`Audit::config`, `Audit::run`, `issue`), `geometry_audit/exceptions.rs` and `wrong_support.rs`;
  `crates/deep-show/src/verdict.rs` (`judge_audit`'s `timing.check_ms`); `crates/deep-canvas/src/refs.rs` and
  `document/mod.rs` (an item's `relations`).
- At the merge base `0e7c1cd77`: only `crates/deep-show/Cargo.toml`'s features and
  `geometry_audit/exceptions.rs`, to know the same scenario runs there.
- For suite shape: `tests/acceptance/457-redraft-4688/` (whose scene-audit fixture and `deep-show run` driver this
  follows), `405-redraft-4688/` and `1018-audit-budgets-redraft-4609/`.

## The surface

`deep-show run`: one scenario line in, one answer line out, holding one stored scene document, one claim with one
requirement and six `verdict` calls on it. The requirement is
`{kind: "geometry.audit", scope: "scene", support: {gravity: [0, -1, 0], tolerance: 0.005, floating: ["floor"]}}`.
Each verdict's row for it carries `timing.check_ms`, the audit's own time in that process.

## The scenario: a warehouse of 1,000 parts

A `scene` document with a camera, a sky and 1,000 solid `mark.box@1` parts, each one item, so items and parts are one
count:

- `floor`, 60 × 0.2 × 60 m, its top at y = 0, declared floating;
- 10 walls, 3 × 3 × 0.2 m, standing on the floor; on each, a shelf `fixed_to` it (an item's `relations`), touching the
  wall's face, and 3 books standing on the shelf, apart from each other;
- `cup`, 0.08 m, touching the first wall's face 1.5 m above the floor, with nothing under it;
- 316 stacks of three 0.5 m blocks (`stack-NNNN-low|mid|top`), 1.2 m apart: each block stands on the one under it, the
  middle 0.1 m and the top 0.2 m off the bottom's axis, so each stands balanced, except the last stack's top, whose
  centre stands 0.05 m past the middle block's edge.

So the timed audit does the issue's new work on every part: a rest test along gravity on each pair of items that come
near each other (about a thousand), the holding chain from the floor up through each stack, the balance of each of the
~980 resting items that no stated relation joins, the stated relation, and the fall of an unheld item.

Every audit at this checkout must FAIL with exactly two issues, `geometry.floating` naming `cup` and
`geometry.unbalanced` naming `stack-0315-top` and `stack-0315-mid` with `by` 0.05 m (within 1e-6 m). An audit that
skipped parts, read no gravity or held by any contact gives another list and fails before any time is judged. At the
merge base the same scene is only timed: its audit held by any contact and had no balance reading, so its issues are
not asserted.

## "Compared with the merge base"

The limit is absolute, 500 ms per 1,000 parts, and is judged on this checkout. The comparison is made on the same
machine in the same test: `deep-show` is built at the merge base `0e7c1cd771669d29bee7ed3d87fe697e3ebc8d32` (main just
before the work landed) in a temporary `git worktree`, and its audit of the same warehouse is timed by the same runs,
one merge-base run after each run here. Its five readings, their `judgeLimit` status against the same limit (a reading
only) and the ratio of the two means are printed. A merge base that can't be checked out, built or run makes the test
`BLOCKED`, never passed: the comparison is part of the criterion.

## "On the reference Mac in the local preflight"

- Reference Mac: `fingerprint()` and `judgeLimit` from `scripts/benchmark.mjs`, so one of its `references`, on mains
  power, Low Power Mode off, thermal state nominal, with a macOS build. The test first runs `judgeLimit` on the machine
  alone; anything but PASS skips with `INCONCLUSIVE not a fit reference Mac` before anything is built.
- Local preflight: the acceptance lanes build `deep-show` in the dev profile, where `deep-canvas` builds at
  `opt-level = 3` (root `Cargo.toml`). Both binaries are built that way:
  `cargo build --locked --bin deep-show --no-default-features --features full`, `CARGO_INCREMENTAL=0` and
  `CARGO_PROFILE_DEV_DEBUG=0` unless set. This checkout's build uses `CARGO_TARGET_DIR` (or `target/`); the merge base's
  uses `<that target>/merge-base-3226-budget`, kept between runs so only the first is cold. Each binary is copied out
  of its target before it is timed.

## How a run is read and judged

- One run is one `deep-show run` process of six audits. The first audit is left out; the run's reading is the mean
  `check_ms` of the other five × 1,000 ÷ 1,000 parts.
- One warm-up run for each build, then five runs each, alternating this checkout and the merge base.
- Each run's `idle` is `idleSince(idleMark())` around the whole process (seconds, well over the 100 ms floor); its
  `loads` is `os.loadavg()[0]` just before and after, a reading that decides nothing.
- This checkout's five readings go to `judgeLimit({limit: 500, runs, fingerprint, loads, idle})` under the fingerprint
  read before the runs and again under the one read after. BLOCKED throws `BLOCKED`. FAIL fails. INCONCLUSIVE
  (off a reference Mac, a run that left under one core idle, or runs neither all within nor all over by the margin)
  skips with a note starting `INCONCLUSIVE`. Only PASS under both passes.
- An audit row that is BLOCKED, INVALID or INCONCLUSIVE, or carries no `check_ms` above 0, throws `BLOCKED`: an unrun
  audit has no time.

## Run it

On a fit reference Mac, alone (`lane.json`), with `origin/main` fetched so the merge base is in the checkout:

```sh
npm ci --ignore-scripts   # once, if node_modules is missing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3226-redraft-budget-a --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3226-redraft-budget-a/tsconfig.json
```

Nothing must be built first: the test builds both binaries itself. Cold, the two builds take most of the time; warm,
the twelve processes take a minute or two.

## The wrong program

`twins/audit-sleeps-per-rest-test/lines.json`, named in `twins.json` under `#3226.5104c23d`: in
`crates/deep-canvas/src/geometry_audit/support.rs` it keeps the line that opens `rests_on` and adds
`std::thread::sleep(std::time::Duration::from_millis(1));` after it, so the audit spends 1 ms on each rest test it makes
along gravity, about two thousand an audit here: an audit made too slow by the rest pass, 2 s or more per 1,000 parts.
Its `find` matches once at the base, and the result compiles (a statement before the function's tail expression). The
twin is laid on this checkout only; the merge base is built from git and is unchanged. Under it, on a fit reference
Mac, every run reads over 500 × (1 + margin) and the test fails with `FAIL the scene audit takes ... ms per 1,000 parts
against 500`. Its issues are unchanged, so it fails on time and nothing else.

## Not proven here, or not run

- Not run: this job never built `deep-show` or ran the suite (no cargo, no timed runs on this machine). Run locally:
  `tsc` and the ratchets and lints listed in the report.
- A release build's time: the budget is read off the dev binaries the lanes build.
- Scenes unlike this one: the rest test and the fall of an unheld item grow with near pairs and with unheld items; a
  scene with many unheld items or many relations is not timed here.
- The issue's other criteria, which other suites cover.
