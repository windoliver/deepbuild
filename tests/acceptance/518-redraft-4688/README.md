# Blind redraft for #518.b0585e2f: the hand-off's budget, judged by idle cores (#4609)

Criterion (#518, the eighth): "Budgets, on the reference Mac in the local preflight, compared with the merge base: the
hand-off to the encode job adds under 5% to a 1080p60 export's time over the merge base". Its ID is `#518.b0585e2f`,
and every test name here carries it.

This folder is the redraft #4609 asks for: the timing is judged by `judgeLimit` in `scripts/benchmark.mjs` on each run's
`idle`, the cores the machine left idle over it, and the one-minute load decides nothing.

## What was read

Only these: issue #518's body, #4609's body, the criterion, and the base export: `docs/technical-design.md` (How we
know version 0 works, Dogfooding, Wrong programs), `docs/parallel-proof.md` (section 3's table, 12a), `AGENTS.md`,
`GLOSSARY.md`, `tests/acceptance/1832/README.md` (the line-twin form), `scripts/benchmark.mjs` (`judgeLimit`,
`idleMark`, `idleSince`, `references`, `fingerprint`, `measureOnce`), `scripts/loads-lint.mjs`, `docs/canvas-primitives.md`
(Export: encode job), `benchmarks/canvas.mjs` (`export-fidelity`, the 10 s 1080p60 film this suite's film copies),
`benchmarks/tasks/0142-export-fidelity.json`, `Cargo.toml`, `crates/deep-show/build.rs`,
`crates/deep-show/src/export/{work,run,tools}.rs` (the receipt's `timing.wall`, `encoder`, `handoff`), and, for
conventions only, `tests/acceptance/157/` and `tests/acceptance/1015-redraft-4644a/`. No other folder of #518 was read,
and nothing is imported from another suite.

## Run

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/518-redraft-4688
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/518-redraft-4688
```

It builds `deep-show` (`cargo build --locked --bin deep-show`, dev profile, `CARGO_INCREMENTAL=0` and
`CARGO_PROFILE_DEV_DEBUG=0` unless set) and needs `git` with `origin/main`. Off a fit reference Mac it skips before
building anything.

## What it does

`handoff-budget.test.ts`, one test:

1. Off a fit reference Mac, by the judge's own conditions (a model, chip and memory of `references`, mains power, Low
   Power Mode off, thermal state nominal, a macOS build), it skips with a reason starting `INCONCLUSIVE`.
2. It builds this checkout's `deep-show`, and finds the merge base: `git merge-base HEAD origin/main`, or `HEAD^1` when
   HEAD is on `origin/main` (a merged commit is measured against its parent, as the budget window does).
3. The merge base's `deep-show`: when nothing built differs between the merge base and this checkout (the working
   tree, untracked files included, outside `tests/`, `docs/` and `scripts/`, none of which a crate or build script reads),
   this checkout's build is the merge base's build and both sides run it. Otherwise it is built in a `git worktree` of the
   merge base, in the same target folder so the registry crates aren't built again, and this checkout's binary is put
   back in `target/debug/` after it.
4. The film: 600 frames of 1920 × 1080 at 60 fps, a bar moving a pixel a frame over a ground, with 10 s of a 48 kHz
   stereo tone, exported as H.264 with AAC by one `deep-show run` (present, then `export`). One warm-up export per side;
   the change's warm-up receipt must name an `encoder` and read `handoff: surface` or `handoff: copy`, so the timed
   export goes through the encode job.
5. Five runs. Each run is a pair: the change's export and the merge base's, the order swapped each run. The run's
   reading is the change's export time over the merge base's (the receipt's `timing.wall`, seconds from the command to
   the file). Its `idle` is `idleSince(idleMark())` over the pair, two exports of several seconds, well over 100 ms.
   Its `loads` are `os.loadavg()` read at the pair's start and end.
6. The load is pinned: before anything runs, `os.loadavg` in the test's process is replaced by one that reads the
   machine's core count plus 4, and `module.syncBuiltinESMExports()` is called, so every load the judge could read is
   above the cores. `os.cpus()` stays real, so `idle` is real. It is put back after the file.
7. `judgeLimit({ limit: 1.05, runs, fingerprint, loads, idle })`. PASS passes. FAIL fails. BLOCKED throws.
   INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more fails (the judge read the load);
   INCONCLUSIVE for any other reason skips, its reason starting `INCONCLUSIVE`.

Expected: on a fit reference Mac with a core idle, PASS, each run's ratio at most 1.05. When the merge base and the
change build the same binary, each ratio reads about 1.

## The twin

`twins/judge-reads-load/lines.json` (line form, `tests/acceptance/1832/README.md`), named under `#518.b0585e2f` in
`twins.json`: in `judgeLimit` it swaps the three lines that read `idle` for four that read `loads`, so a run is loaded
when its load's `start` or `end` is at or above `cpus().length`, and `idle` is ignored. Its `find` matches one place in
`scripts/benchmark.mjs`; the result passes `node --check`. Under it the pinned load makes every run loaded, so on a fit
reference Mac with every run's `idle` at 1000 or more the judge reads INCONCLUSIVE and the test fails at its
assertion, never at setup or by a skip. The twin edits nothing a crate builds from, so step 3 finds the same sources
and builds once.

## Readings where the issue leaves a choice

- "A 1080p60 export's time": the export's `timing.wall` in its receipt, from the command to the file, which leaves out
  the process start and the document's presentation common to both sides. The film is the export kinds' bench film at
  10 s, as #157's budget task uses, H.264 with AAC as the issue's fixture film is exported.
- "Under 5% over the merge base": `limit` 1.05 on the per-pair ratio, the judge's own margin (the larger of 5% and the
  five runs' spread) deciding FAIL. Pairs alternate their order so drift and a warm cache favor neither side.
- "Compared with the merge base": measured in the test, both sides on the same machine in the same minutes. The budget
  window's comparison (`benchmarks/tasks/0142-export-fidelity.json` names this criterion) is the window's, not this
  test's.
- "The hand-off": the export through the encode job, which the change's receipt names; the test doesn't pick a tool.
- Cost: with one build and twelve exports, a few minutes past the build. When the merge base's sources differ, a second
  `deep-show` build of the workspace crates comes first and may take much of the lane's 20 minutes on a cold target.
