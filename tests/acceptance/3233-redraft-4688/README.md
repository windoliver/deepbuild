# #3233's budget criterion, redrafted blind for #4609: the rules' time judged on each run's idle cores

Written blind at the export of `main` at 8bb1ff2e8. It covers one criterion, `#3233.640994cd`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: the three rules add under 1 ms
> to the check of a 500-node update. The 1 ms is a target, to be measured

## What was read

Issue #3233's body, issue #4609's body and the criterion text. In the export: `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works, Failing on an assertion), `docs/parallel-proof.md` (12a),
`scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`, imported and called, never copied),
`benchmarks/panel-rules.mjs` and `benchmarks/tasks/0135-panel-rules-500.json`, `crates/deep-app/src/panel_check.rs`
(`panel-check`, `panel-bench`), `crates/deep-app/src/panel_rules.rs`, `crates/deep-app/src/panel_tree.rs`,
`crates/deep-app/src/hosted.rs`, `docs/spikes/358/record.json`, and for conventions
`tests/acceptance/358-redraft-2956/`, `tests/acceptance/1491/harness.mjs`, `tests/acceptance/4291-redraft-4609/`,
`tests/acceptance/1015-redraft-4644a/` and `tests/acceptance/1832/README.md` (the line form of a twin). The issue's own
test folders were not in the export and were not looked for.

## Run

```
node --test tests/acceptance/3233-redraft-4688/
```

The file builds what it times itself: `cargo build --locked --release -p deep-panel-host -p deep-app --features
deep-app/panel-check` (the panel spike's own build, `docs/spikes/358/record.json`), then runs
`target/release/deep-app panel-bench` (or under `CARGO_TARGET_DIR`). It runs alone (`lane.json`), on macOS.

## What it does

| Step | |
|---|---|
| Panel | A panel of 500 nodes that passes revision 2 and gives each rule its most work: a `v_flex` root on `#ffffff` with an empty `div` and 249 rows, each a `div` that takes a press and focus, sets its text color `#595959` and holds its text `Row n`. The test asserts the tree `panel-bench` reports holds 500 nodes |
| Timed run | One `deep-app panel-bench --runs 1 --updates 300` process: a fresh panel host, its own 64 warm-up updates, then 300 updates, each update's tree read by the three rules (`rulesNs`, one reading per update). The run's number is the median of its 300 `rulesNs`, in ms |
| Runs | One warm-up run, then five timed runs |
| Idle | `idleMark()` just before each run's process starts, `idleSince(mark)` just after it ends: the cores left idle over the whole process |
| Load | Each run's one-minute load at its start and end, as `{ start, end }`, read from `os.loadavg`, which this file plants (below) |
| Judge | `judgeLimit({ limit: 1, runs, fingerprint: fingerprint(), loads, idle })` |

## Expected values

| Verdict | Test |
|---|---|
| PASS | passes |
| FAIL | fails, at `assert.equal(verdict.status, 'PASS', …)` |
| BLOCKED | fails, at the same assertion |
| INCONCLUSIVE, on a fit reference Mac with every run's `idle` at 1000 or more | fails, at the same assertion: the judge read the load, or the runs straddled 1 ms |
| INCONCLUSIVE, anywhere else (not a reference Mac, not on mains, Low Power Mode, heat, a run with `idle` under 1000 or unread) | skips, with a message starting `INCONCLUSIVE` |

"A fit reference Mac" is the judge's own reading of the fingerprint: `judgeLimit` called on five runs of 0 ms against
the same limit, with the same fingerprint and the five runs' own `idle`, and a load of 0 at each run's start and end.
It reads PASS only when the fingerprint is one of the reference Macs in fit conditions (and, under the judge as main
has it, every run left a core idle). The loads of 0 there ask only about the machine; the verdict that decides is the
call above with the planted loads.

## How each run lasts well over 100 ms

A run is a whole `panel-bench` process: starting the app and a panel host, 64 untimed updates of the 500-node panel
in the host's script, then 300 timed ones, each a full script render, its tree across the process boundary and
parsed. The rules' own time is microseconds; the span `idleSince` reads is the whole process, seconds. Each run's
span is printed in the test's diagnostic. A run under 100 ms would read `idle` null, and the verdict INCONCLUSIVE,
a skip.

## How the load is pinned

Before `scripts/benchmark.mjs` is imported, the file replaces `os.loadavg` with one that answers four times the
machine's cores plus 16, and calls `module.syncBuiltinESMExports()`, so the `loadavg` binding `benchmark.mjs` imports
reads the same. `os.cpus()` is untouched, so `idleMark`/`idleSince` read the kernel's real per-core ticks. Every
`loads` entry this file gives the judge is above the core count: a judge that decides by the load reads every run
loaded, and one that decides by `idle` does not. The kernel's real one-minute load is printed beside it, as a reading.

## Wrong program

`twins/decides-by-load/lines.json` (line form, `tests/acceptance/1832/README.md`), named for `#3233.640994cd` in
`twins.json`. It replaces the three lines in `judgeLimit` that read `idle` with four that read `loads`: a run is
loaded when its one-minute load at start or end is at or above `cpus().length`, and `idle` is ignored. Under it, on a
fit reference Mac with every run's `idle` at 1000 or more, the pinned load makes the verdict INCONCLUSIVE while the
fitness call (loads of 0) still reads PASS, so the test fails at `assert.equal(verdict.status, 'PASS', …)`. The edit
was applied to a copy of `scripts/` outside the export; `node --check` passes on the result, and the copy's
`judgeLimit` was called on fixed readings to confirm it reads INCONCLUSIVE under a planted load where main's reads
PASS.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** At the merge base `panel@1` has no rule on reading or reach
  (`benchmarks/tasks/0135-panel-rules-500.json`'s first measurement says the same), so the rules add nothing there and
  what they add to the check is their own time on each update's tree. This file times that, as
  `crates/deep-app/src/panel_check.rs`'s `panel-bench` reads it around `panel_rules::findings`, the function
  `panel-check` and the loader call on every update. It does not build the merge base: a second release build of
  `deep-app` would not fit the lane's time, and on `main`, long after #3233 merged, a whole-check difference against
  its merge base would measure every later change to the check as well.
- **The time is the binary's own reading.** `rulesNs` is taken inside `deep-app`, around the rules' call. No outside
  timer can separate the rules from the rest of an update across two processes; this file checks the reading is there
  for each of the 300 updates and above zero, and that the tree is 500 nodes.
- **Median per run.** Each run's 300 updates read the same tree, so they differ only by what the machine did. The
  median is what the rules add to a typical update; a single preempted update is the machine, not the rules.
- **A 500-node update.** One that passes revision 2 and holds as many presses, named texts and set colors as 500
  nodes allow, so each rule walks its most.

## What this does not prove

- A wrong program that under-reports `rulesNs` while the rules run slow would pass here: the reading is the binary's.
- A real merge-base build is not timed (above).
- Off a reference Mac in fit conditions, or with a run under one idle core, the test skips; it proves the budget only
  on a reference Mac.

## Expected wall time

With `target/release` warm, the build step takes seconds and the six `panel-bench` runs a few seconds each: under a
minute. A cold release build of `deep-app` with `panel-check` and `deep-panel-host` takes most of the file's time; the
build is bounded at 14 minutes and the test at 17.
