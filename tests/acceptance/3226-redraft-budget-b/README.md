# #3226's budget criterion, blind redraft b

A blind draft of one criterion of issue #3226, written from the issue's body, the design and `main` at `3691bbc57`
(the base commit; the issue's work is in it). The merge base the criterion compares with is `0e7c1cd77`, `main` just
before the work landed.

- `#3226.5104c23d`: "Budget, on the reference Mac in the local preflight, compared with the merge base: the audit stays
  within 500 ms per 1,000 parts"

## What was read

- Issue #3226's body (the job's input file), and nothing of its comments, PRs or tests.
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works: Load and "Every task carries its
  own budgets"; Wrong programs; Dogfooding; Repo guards), `docs/canvas-primitives.md` (Geometry audit, whose Cost is
  "≤ 500 ms per 1,000 parts"; Geometry audit: scenes, whose Cost is "within the audit's 500 ms per 1,000 parts").
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`, `compare`), the headers
  of `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`, `scripts/alone-lint.mjs`, `scripts/twins-lint.mjs`, and
  "The line form" in `tests/acceptance/1832/README.md`.
- Code, for the surface only: `crates/deep-show/src/geometry_audit.rs` (`Audit::config`, `audit_document` and its
  `ms`, `solids_at` for which kinds are solids), `crates/deep-show/src/verdict.rs` (`judge_audit`'s row and its
  `timing.check_ms`, also present at the merge base), the header of `crates/deep-canvas/src/geometry_audit.rs`.
- For suite shape: `tests/acceptance/1636-redraft-4688/`, `1397-redraft-4688/` (building deep-show at the merge base
  from a `git archive`), `3266-redraft-4688/`, and `tests/acceptance/2013/` for the `deep-show run` scenario of a claim
  with a `geometry.audit` requirement and its `verdict`.

## Run

```sh
npx vitest run tests/acceptance/3226-redraft-budget-b/
```

`beforeAll` makes a release deep-show on each side the way the preflight does. A release build seals only modules
whose kit-ledger record passed at their digest (`crates/deep-show/src/kit/ledger.rs`), and the committed ledger may lag
the code, so on each side it:

1. builds `cargo build --locked -p deep-show --bin deep-show` (debug, `CARGO_PROFILE_DEV_DEBUG=0` unless set);
2. runs the conformance kit through it, `scripts/canvas-kit.mjs`'s call `{call: kit, ledger}`, writing the ledger to
   `<target>/acceptance-3226-redraft-budget-b/kit-ledger.json`. A kit that doesn't read PASS leaves the tests `BLOCKED`,
   naming the modules, since the release would refuse them;
3. builds `DEEP_KIT_LEDGER=<that ledger> cargo build --locked --release -p deep-show --bin deep-show` (default
   features, `full`) and copies the binary out.

The head side builds in the checkout, into `CARGO_TARGET_DIR` or `target/`. The merge base side builds in a git worktree
of the checkout at `0e7c1cd77`, `$TMPDIR/deep-3226-redraft-budget-b-base-0e7c1cd77166.noindex`, with its own
`target/` inside it. It sits outside the checkout so cargo doesn't merge the checkout's `.cargo/config.toml` (whose
`[patch]` table the base's lock doesn't match). It is a worktree, not an archive, because deep-show's `build.rs` reads
the player bytes from git. `.noindex` keeps Spotlight off it. A later run reuses it; remove it with
`git worktree remove --force <path>`. Each build, the kit and each git call are bounded, and leave the tests
`BLOCKED` past that. The commit `0e7c1cd77` must be in the checkout's history, and so must the `refs/player/*` the
build names. `lane.json` runs the folder alone; `budget.test.ts` is timed.

## The surface and the scenario

One `deep-show run` process is one run: a scenario line with alpha's session, one document on the panel and a claim
whose locked definition holds one requirement, `{kind: geometry.audit, scope: scene, support: {gravity: [0, -1, 0],
floating: [floor]}}`. Its calls are the agent's `deep_show` of the document and `verdict` on the claim. The value read is
the audit row's `timing.check_ms`: the time `audit_document` spends auditing the deliverable, the audit alone, without
the process's start or the show. The row must be decided (`PASS` or `FAIL`) and carry a finite `check_ms`, or the test
is `BLOCKED`.

The document, `stacksDoc` in `helpers.ts`: 1,000 parts, all `mark.box@1` (each one closed solid): a floor 24 × 0.2 ×
24 m with its top at y = 0, declared floating, and 333 stacks of three 0.4 m cubes on a 1 m grid, each cube resting on
the one under it, each shifted 0.05 m along +X from the one below, so every cube rests along gravity and is balanced.
It is the kind of scene the issue's support reading works on: everything rests on something, item on item.

## Readings

- **"500 ms per 1,000 parts"**: the limit is 500 × parts / 1,000 ms; with 1,000 parts it is 500 ms. Each run's value
  is `check_ms` × 1,000 / parts.
- **"On the reference Mac"**: `judgeLimit` decides the limit on five runs after a warm-up run, each wrapped in
  `idleMark()`/`idleSince()` and the one-minute load read at its start and end. Off a fit reference Mac (one of
  `references`, mains power, Low Power Mode off, thermal state nominal) or with a run that left under one core idle, it
  reads `INCONCLUSIVE`, and the test skips with a message starting `INCONCLUSIVE`, never passes.
- **"Compared with the merge base"**: as the design's budget rule states it, each side takes 20 samples, alternated
  with the side that runs first swapped each round after one warm-up round, and a regression is a p50 more than 50%
  above the merge base's. The second test computes both sides' p50 of `check_ms` on the same scenario and judges it
  with `benchmark.mjs`'s `compare` at margin 0.5 on `p50Ms`. It decides only on a fit reference Mac with every one of
  the 40 runs leaving a core or more idle; otherwise it skips `INCONCLUSIVE`, with the regression reading in its
  message. A side whose p50 can't be read is `BLOCKED`. The merge base reads `support.gravity` nowhere, which leaves
  its audit of this scene unchanged.

## Verdicts

| Test | PASS | FAIL | INCONCLUSIVE (skips) | BLOCKED (fails) |
|---|---|---|---|---|
| the limit | `judgeLimit` PASS: all five within 500 ms | `judgeLimit` FAIL: all five over 500 ms by more than the margin | off a fit reference Mac, a loaded run, or five runs that straddle the limit | a build, a run or the row can't be read |
| against the merge base | head p50 ≤ 1.5 × base p50 on a fit, unloaded Mac | head p50 > 1.5 × base p50 there | off a fit reference Mac or any loaded run | a build, a run, the row or a p50 can't be read |

Both lines are logged with all readings.

## Twins (`twins.json`)

- `slow-audit` (`twins/slow-audit/lines.json`): in `crates/deep-show/src/geometry_audit.rs`'s `audit_document`, right
  after `started` is taken, the audit sleeps 600 µs for every item of the document: 600 ms for the 1,000-part scene,
  inside `check_ms`. On a fit reference Mac the limit test reads all five runs over 525 ms (500 ms plus the 5% margin,
  the sleep adding no spread) and fails at `expect(verdict.status).not.toBe('FAIL')`; the comparison reads the head's
  p50 at the base's plus 600 ms and fails at `expect(regression).toBe('')` naming the p50 that regressed. The edit is
  two whole lines found once, with three lines of valid Rust between them (`Value` indexed by `"items"`, `as_object`,
  `map_or` to a `u64`).

## Not covered

- **"In the local preflight"**: this suite runs in its own timed lane, not as a step of the preflight.
- The 20 samples a side are `check_ms` readings, not the preflight's whole-command `measure` (which times the process
  under `/usr/bin/time`); the criterion names the audit, so the audit's own time is what is compared.
- Nothing here was run: only the type check and the lints below. The reference-Mac readings go through the run
  coordinator.
