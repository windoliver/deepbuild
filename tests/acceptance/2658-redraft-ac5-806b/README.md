# #2658's fifth criterion, its 806 clause: `tests/acceptance/806/` passes unchanged

A fresh blind run of the acceptance-test job for one clause of criterion `#2658.cc340abe` of issue #2658 (deep-show
evaluates and presents a 3D revision without copying its document, compiling its motion again or building a renderer per
layer):

> `tests/acceptance/393/` and `tests/acceptance/806/` pass unchanged, and `canvas-scene-read` and `canvas-patch-settled`
> in `benchmarks/budgets.json` retire no more instructions than on the merge base

This folder holds the clause "`tests/acceptance/806/` pass unchanged" and nothing else: the 393 clause and the two
instruction budgets are other jobs'.

## What this job read

Written at the base `4e16c97ca19550bbe80b391046f4cd9133707c51` from the issue's body as the brief quoted it, with no
implementation of #2658 in sight. Read: `AGENTS.md` (Proof); `docs/technical-design.md` (Render-back, Dogfooding,
Numbers version 0 has to hold) and `docs/canvas-primitives.md` (The cost model), the design the issue links;
issue #3044's body, which read "806 passes" as run as the lanes run `tests/acceptance/806/`; the lane rules
(`scripts/lanes.mjs`: `aloneCommand`, `readRun`, `reportResults`, `aloneReasons`; `scripts/lanes-lists.mjs`: `alone`,
`byHand`, `redrafted`, lane files; `scripts/affected.mjs`: how the alone block runs a folder's files;
`scripts/known-lists.mjs` and the known failures, which list none of 806's tests); `tests/acceptance/806/`'s README,
helpers and file list; `tests/acceptance/2660/ac7.mjs`, `ac7-suites.long.test.mjs` and `README-ac7.md`, and
`tests/acceptance/2694/ac5-806.test.ts` and `suites.ts`, precedents for this clause on other issues;
`scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`) and `scripts/twins-lint.mjs` for the twin's form; and, for the twin,
`crates/deep-show/src/hub/presented.rs`, `crates/deep-app/src/show.rs` and `crates/deep-replica/src/canvas.rs`. Nothing
under `tests/acceptance/2658/` or any other `tests/acceptance/2658-redraft-*` folder was read, nor issue #5810 or
#2658's comments.

## The test

`ac5-806.test.ts`, one test: `AC5 #2658.cc340abe tests/acceptance/806/ passes unchanged: its files are the merge base's,
and every test of the files the lanes run of it passes`.

**Unchanged.** Every file git holds or would add under `tests/acceptance/806/` (`ls-files --cached --others
--exclude-standard`, so Vitest's ignored cache is out) has the blob the merge base (`git merge-base HEAD origin/main`)
holds at that path, and none is new or gone. A changed suite FAILs before anything runs, since a suite edited to pass
is not the suite passing.

**Passes, as the lanes run it.** The lanes run the folder as one alone group: one `vitest run --no-file-parallelism`
of its test files under the root's config, without the files `byHand` keeps out of every lane. On the merge base those
are `live.test.ts` (a live file) and `unbound.test.ts` (whose first test went to its blind redraft,
`tests/acceptance/806-redraft-ac3/`, which runs as a lane of its own and is not part of this folder's run). So the test
runs the merge base's `*.test.ts` files of the folder less those two, today `closed`, `replay384`, `replay393` and
`sessions`, by this checkout's Vitest, from the repository root, and reads Vitest's JSON report:

- a test that passed is PASS; one that failed is FAIL, or BLOCKED, INCONCLUSIVE or INVALID when its message starts with
  that word, as the lanes read a failure (`stateOf` in `scripts/lanes.mjs`); a file that failed outside its tests reads
  the same way;
- a skipped, todo or pending test is INCONCLUSIVE: it ran nothing on this machine, and nothing unrun passes;
- a lane file missing from the report is BLOCKED; no report, or no Vitest, is BLOCKED; a run past 55 minutes is
  stopped with its whole process group and reads INCONCLUSIVE; a run where no test passed is INCONCLUSIVE.

The test takes the worst state there is, FAIL before INVALID before BLOCKED before INCONCLUSIVE, and prints every test's
outcome either way.

Why the merge base's exclusions and not the checkout's: "unchanged" holds the suite as the lanes ran it before the
change. A change that put one of 806's files into `byHand`, or listed one of its failures in the known failures, would
leave the lanes green on a suite that no longer passes; here that file still runs and its failure still counts. If main
itself later keeps another 806 file by hand or lists a failure, this test fails on the merge base too, and the failure
is main's.

## The twin

`twins.json` names one planted wrong program for `#2658.cc340abe`, laid as `twins/layers-draw-nothing/lines.json`:
in `crates/deep-show/src/hub/presented.rs`, inside the per-layer closure of a presented revision (the closure the issue
moves the renderer out of), each layer's `items` becomes an empty list instead of the items it draws. The app reads
each presented layer's items (`crates/deep-app/src/show.rs`), so the app's replica reports no layer holding the figure,
and `tests/acceptance/806/sessions.test.ts`'s layer checks fail ("the app drew no layer for the figure"). 806's files
rebuild `deep-show` themselves, so the laid twin is what the hub runs. This job did not run the twin: laying it means
editing a file outside this folder, which its brief forbids. The proof lanes lay it (`scripts/proof-runs.mjs`).

## Run it

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # 806 runs the built CLI, packages/cli/dist/main.js
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-replica-canvas
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-hook
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-evidence
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/2658-redraft-ac5-806b/ac5-806.test.ts
```

It needs macOS with an unlocked screen (806 opens the app's replica); on the base it took about three minutes at a load
of 30 to 55 on 18 cores. The builds are 806's own (`cargo build --locked --bin deep-show` and `--bin
deep-replica-canvas` in its files) and the hub's deep-hook and deep-evidence, which the lanes build before this file
runs (`selectBinaries` in `scripts/proof-binaries.mjs`); made first, the test grant compiles nothing. Run them with the
same environment as the test, or 806's own builds compile again. `lane.json` keeps the folder alone (it shares the GPU,
as 806 does) and its file slow.

## Base result

`BASE-RESULT.txt`: FAIL on the base `4e16c97ca1`. 19 of 806's 22 lane tests pass; the three of `replay384.test.ts` fail
there, the hub refusing #384's scenario patches with `over_quota` where the stand-in applies them, so 806 does not pass
on main at this commit and that failure is main's.
