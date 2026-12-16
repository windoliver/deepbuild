# Acceptance test for #2658's fifth criterion, its 806 clause: `tests/acceptance/806/` passes unchanged

A fresh blind run of the acceptance-test job for criterion `#2658.cc340abe` of issue #2658 ("deep-show evaluates and
presents a 3D revision without copying its document, compiling its motion again or building a renderer per layer"), for
one clause of it: "`tests/acceptance/806/` pass unchanged". The criterion's other parts, `tests/acceptance/393/` and the
two instruction budgets `canvas-scene-read` and `canvas-patch-settled`, are not this folder's. Criteria 1 to 4 are not
either. Written from the issue alone, by a job that never saw an implementation of #2658 (none was on its base), and run
once at its base. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## Base

`4e16c97ca1` (`origin/main`), the worktree's HEAD. It does not hold `dffdab1aae`
(`git merge-base --is-ancestor dffdab1aae HEAD` exits 1).

## What was read

- The issue as the brief gives it (title, its three findings, Scope, criterion 5, Proof), and its body from
  `gh issue view 2658 --json body` only, so `scripts/design-section.mjs --issue 2658 --all` could print its linked
  sections (the issue is closed, so the open issues the script reads don't hold it). No comment of #2658 and nothing of
  #5810 was read.
- The sections it links: `docs/canvas-primitives.md#render-back`, `#the-cost-model`, and
  `docs/technical-design.md#numbers-version-0-has-to-hold`; `docs/technical-design.md#dogfooding`; AGENTS.md, Proof.
- How the lanes run and read a folder at the base: `scripts/lanes.mjs` (`readRun`, `reporting`, `testsOf`,
  `knownFailures`, `worst`, the alone reasons), `scripts/lanes-lists.mjs` (`alone`, `byHand`, `redrafted`, `timed`,
  lane files), `scripts/affected.mjs` (`plan`, the alone block's run), `scripts/known-lists.mjs`, `scripts/proof-runs.mjs`
  (`childEnv`, `twinsOf`, `twinOverlay`), `scripts/proof-binaries.mjs` (`selectBinaries`), `scripts/proof-vitest-reporter.mjs`,
  `scripts/twins-lint.mjs`.
- Issue #3044's body, which reads "806 passes" as "run as the lanes run `tests/acceptance/806/`", its lane files being
  `closed`, `replay384`, `replay393` and `sessions`.
- `tests/acceptance/806/` (README, helpers, figure, the test files) for what its run needs; `tests/acceptance/806-redraft-ac3/`
  for its base record; `tests/acceptance/2660/ac7.mjs` (`edits`, `mergeBase`, `runSuite`), its twins; and
  `tests/acceptance/2694/` (`ac5-806.test.ts`, `suites.ts`), an earlier test of the same clause for another issue.
- At the base, for the twin only: `crates/deep-show/src/hub.rs` (`present`), `crates/deep-show/src/shared/calls.rs`
  (the canvas side's deep_show reaching `present`), `packages/hub/src/canvas.ts` (which `deep-show` the hub starts).

Nothing under `tests/acceptance/2658/` or any `tests/acceptance/2658-redraft-*` folder was read.

## What "pass unchanged" means here, and why

One test, `ac5-806.test.mjs`, titled `AC5 #2658.cc340abe tests/acceptance/806/ passes unchanged: ...`. It holds the
clause when all of these hold, in this order:

1. **Unchanged.** Every file of `tests/acceptance/806/` is the merge base's (`edits` of `2660/ac7.mjs`: none added,
   gone or differing from `git merge-base HEAD origin/main`). A test the change edits doesn't pass unchanged.
2. **The lanes' run of it.** The files run are those the lanes take from the folder, by the lanes' own `plan`
   (`scripts/affected.mjs`): every test file but those left to a person or to a lane of their own. On the base the
   lanes leave out exactly `live.test.ts` (a live file) and `unbound.test.ts` (by hand; its blind redraft
   `806-redraft-ac3/` runs alone in its place), so the run is `closed`, `replay384`, `replay393` and `sessions`, the
   four #3044 names. A change that leaves out any other file of the folder (a failing one moved to `byHand`, say) fails
   here: its lanes no longer run the folder the merge base's rules run.
3. **Run as the lanes run it.** First the binaries the lanes build for those files (`selectBinaries` of
   `scripts/proof-binaries.mjs`: `deep-hook`, `deep-show` and `deep-evidence`, without which the hub answers a
   `deep_claim` `unavailable`), each `cargo build --locked --bin <name>`, a no-op when they are fresh; a build that
   doesn't finish reads BLOCKED. Then `node node_modules/vitest/vitest.mjs run --no-file-parallelism <the four files>`,
   from the repository root under its own Vitest config, with the lanes' report added by `reporting` (the proof
   reporter) and the environment `childEnv` gives a lane's child (no `DEEP_BIN_DIR`, no `NODE_TEST_CONTEXT`). The
   folder's tests build `deep-show` and `deep-replica-canvas` again themselves. The run is stopped after 90 minutes,
   with its whole process group, and then reads INCONCLUSIVE.
4. **Read as the lanes read it.** The report goes through `testsOf` and `readRun` against `scripts/known-failures.json`
   and `known-failures/*.json`. Each test must read PASS. A test LISTED because a `skips` entry with `redraft` retires
   it to its blind redraft is not counted against the clause, as the lanes don't count it (that redraft runs as a lane
   of its own, not in this one); a test LISTED as a known failure is a failing test, so it fails the clause. A test
   that reads BLOCKED or INCONCLUSIVE (a message so marked, a skip, no grant) leaves the clause BLOCKED or INCONCLUSIVE,
   never PASS. Every file run must report at least one test, and at least one must pass.

The test fails with the worst state among the tests that didn't pass (`worst`: FAIL, INVALID, BLOCKED, INCONCLUSIVE)
as the first word of its message, so the lanes read it the same way, and it prints each test's state and the load.

## The twin

`twins.json` names one planted wrong program for `#2658.cc340abe`: `twins/snapshot-size-transposed/lines.json`. In
`crates/deep-show/src/hub.rs`, `present`, a 2D revision's snapshot is drawn at the size asked for with its width and
height swapped (`show.size.map_or_else(.., |[w, h]| [h, w])` for `show.size.unwrap_or_else(..)`): a snapshot change of
the kind the issue's Scope rules out ("No snapshot, hash or reply changes"), at the place where the size reaches the
presentation. Both the hub's canvas side (`shared/calls.rs`) and the stand-in present through it. On it, as read
from their assertions, #806's `sessions.test.ts` (each agent's figure, presented with one snapshot "of the size asked
for", 320 x 200) and `closed.test.ts` (the app-open figure presented the same way) fail, so this test fails at its
assertion naming them. The twin was not run here (it needs a copy of the tree with its own build of `deep-show` and
its world); its lines match `hub.rs` at exactly one place at the base.

## How to run

```sh
npm ci                                        # once, if node_modules is missing
npm run build --workspaces                    # 806 runs the built CLI, packages/cli/dist/main.js
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --bin deep-show
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --bin deep-hook
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --bin deep-replica-canvas
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --bin deep-evidence
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node --test tests/acceptance/2658-redraft-ac5-806a/ac5-806.test.mjs
```

Each build goes under `scripts/lease`, and the test under `node scripts/throttle.mjs test --wait <min> --`. The test
runs with the same `CARGO_*` settings as the builds, so its own and the folder's `cargo build` calls find them fresh
and the test grant compiles nothing. It needs macOS with an unlocked screen (806 opens the app's replica, drawn with
GPUI's offscreen Metal renderer; off macOS its app tests read INCONCLUSIVE, so this one does) and `origin/main`
fetched (the merge base). The folder's run took 2.5 minutes here; the brief gave 20 to 25. `lane.json` runs the file
alone: the GPU is shared, as it is for `tests/acceptance/806/`, and the file is slow.

## Base result

FAIL (`BASE-RESULT.txt`). At `4e16c97ca1`, `tests/acceptance/806/` run as the lanes run it passes 19 of its 22 lane
tests; the three of `replay384.test.ts` fail (the hub refuses #384's patches `over_quota` where the stand-in applies
them, as read for the first of the three). They are main's failures, listed nowhere, so this clause can't pass on a
change until they pass on main. An earlier run of the first draft, before it built `deep-evidence`, failed on a fourth
test for want of that binary; the test now builds what the lanes build.
