# Blind redraft for #304.cabba859: the guard engine's budgets, judged on idle cores

A first draft, written blind from these sources only:

- issue #304's body and the criterion text of `#304.cabba859`
- issue #4609's body: a timing run counts by the cores the machine left idle over it, not by the one-minute load
- the base export at main `98d8c9d0e`: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` ("How we know version 0
  works"), `docs/parallel-proof.md`, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`,
  `measureOnce`), `scripts/lanes-lists.mjs` (the lane file's shape), `tests/acceptance/1832/README.md` (the line form of
  a twin), `benchmarks/deep-hook.mjs` (mode `guards`) and `benchmarks/tasks/0035-deep-hook-guards.json`,
  `crates/deep-hook/src/main.rs` (`check`), `crates/deep-hook/src/bin/deep-hook-floor.rs`,
  `crates/deep-hook/default-rules.json`, `packages/hub/src/guards.ts`, `packages/hub/src/setup.ts` (`installRules`),
  `packages/hub/src/server.ts` (the ready line), and the suites `tests/acceptance/1015-redraft-4644a/`, `315/` and
  `4609/` for conventions.

## The criterion

> Budgets, on the reference Mac in the local preflight, compared with the merge base: matching every installed entry
> adds under 2 ms at p95 to the hook path, inside deep-hook's hook overhead budget of 10 ms at p95 on top of process
> start (#17), and checking one entry's planted call and twin at install runs the check mode twice, each inside that
> budget

## Test

`budgets.test.mjs`, one top-level `node:test` test, named with `#304.cabba859`.

1. Builds the release deep-hook through `scripts/throttle.mjs build` (`cargo build --locked -q --release -p
   deep-hook`, which also builds `deep-hook-floor`, the native no-op the perf bench subtracts as process start).
   A failed build, or a missing `target/release/deep-hook`, `target/release/deep-hook-floor` or
   `packages/cli/dist/main.js`, fails the test with `BLOCKED`.
2. Installs every shipped entry as `deep setup` does (`rules.json` holds `crates/deep-hook/default-rules.json` without
   its proofs, `proofs.json` holds the proofs) in a temporary home, starts `deep hub run` there, and reads back the
   `rules.json` the hub wrote. A second home gets the same `rules.json` with no entries and a `config.json` that points
   at the same hub.
3. Shows the timed work is the work the criterion names: with every entry, the hook denies `no-kill-by-name`'s planted
   call; with none, it allows it; `deep-hook check` answers `{"matched":true}` for that entry's planted call and
   `{"matched":false}` for its twin.
4. After 10 warm-up rounds, five runs. Each run times 100 rounds of five processes, from spawn to exit, their order
   rotated each round: a forwarded `ls` PreToolUse with every entry, the same with no entry, the floor, `deep-hook
   check` on the planted call, `deep-hook check` on the twin. Each run gives four figures:
   - matching added: p95(every entry) - p95(no entry), limit 2 ms
   - hook overhead with every entry: p95(every entry) - p95(floor), limit 10 ms
   - check on the planted call: p95(check planted) - p95(floor), limit 10 ms
   - check on the twin: p95(check twin) - p95(floor), limit 10 ms

   A negative difference is read as 0. Each run lasts seconds, well over the 100 ms `idleSince` needs.
5. Each limit is judged by `judgeLimit` from `scripts/benchmark.mjs` (imported, not copied), with the five runs, each
   run's `loads` (`os.loadavg()` at its start and end) and each run's `idle` (`idleMark()` before, `idleSince()` after)
   in order, and `fingerprint()`.

### The load is pinned

Before anything runs, the test replaces `os.loadavg` in its own process with a one-minute load of `3 x cores + 1` and
calls `module.syncBuiltinESMExports()`, so `scripts/benchmark.mjs` and the `loads` passed beside the runs read that
planted load. `os.cpus()` stays real, so `idle` is the machine's. The hub and deep-hook run in their own processes and
see the real load.

### Outcomes

- Any `FAIL`: the test fails at an assertion starting `FAIL`, naming each limit's verdict and every run.
- Any `INCONCLUSIVE` on a fit reference Mac (a `judgeLimit` probe with the same fingerprint, zero loads and two idle
  cores per run reads `PASS`) with every run's `idle` at 1000 or more: the test fails at an assertion saying the judge
  read the load.
- Any other `INCONCLUSIVE` (not a reference Mac, mains, Low Power Mode or thermal state off, a run with under one core
  idle or no idle reading): skipped, the message starting `INCONCLUSIVE`.
- Any other status from the judge: fails, `BLOCKED`.
- All four `PASS`: passes.

## Twin

`twins.json` maps `#304.cabba859` to `judge-reads-load`. `twins/judge-reads-load/lines.json` (line form of
`tests/acceptance/1832/README.md`) replaces the three lines of `judgeLimit` in `scripts/benchmark.mjs` that read
`idle` with one line that marks a run loaded when its `loads` entry is at or above `cpus().length`, and ignores `idle`.
With the planted load the twin's judge reads every limit `INCONCLUSIVE`; on a fit reference Mac with idle cores the
test fails at its assertion. The `find` lines were copied from the base file by a script and match it at exactly one
place; the edited file passes `node --check`.

## Run

```sh
npm ci && npm run build --workspaces --if-present
node --test tests/acceptance/304-redraft-4688/budgets.test.mjs
```

The lane file puts it in the alone block as a timed file. Estimate: the release build of deep-hook when not current
(minutes), then about 15 to 40 s of timed processes (2,600 spawns of a few ms each) and one hub start.

## Readings where the issue leaves a choice

- **"Compared with the merge base".** Read as the perf lane's comparison: task `deep-hook-guards`
  (`benchmarks/tasks/0035-deep-hook-guards.json`, running `benchmarks/deep-hook.mjs guards`) is compared with the merge
  base by the perf lane. This test judges the issue's absolute limits on the change's own build; the cost matching
  adds is the same binary with every entry against no entry, not this build against the merge base's deep-hook. No
  merge-base build is made here.
- **"The hook path"**: a forwarded PreToolUse Bash call (`ls`, which no shipped entry denies) with the hub up, as the
  `guards` bench times it.
- **"Every installed entry"**: every entry of `crates/deep-hook/default-rules.json`, installed as `deep setup` installs
  it and as the hub rewrites `rules.json` at start.
- **"Process start"**: `deep-hook-floor`, the native no-op the perf bench subtracts.
- **"One entry"**: `no-kill-by-name`, the entry the `guards` bench checks; its planted call and twin are its proofs in
  `default-rules.json`. The check mode is timed as the hub's install calls it, with the entry, the call and the
  classes from `rules.json` on stdin.
- **"Each inside that budget"**: each check call's p95 over process start is under 10 ms; the two calls are judged
  apart, not summed.
- **Five runs**: each run's figure is a p95 over 100 calls per process kind; `judgeLimit` judges the five figures.
- **The lane file's `timed`**: names relative to the suite's folder, as `scripts/lanes-lists.mjs` reads them (a repo
  path there makes the lane file unreadable).

## Not proven here

- The comparison against a merge-base deep-hook build (see above).
- Type-checking: the suite is plain JavaScript (`.mjs`), so there is no `tsconfig.json`; only `node --check` was run.
- The test has not been run: this draft was written without a machine slot.
