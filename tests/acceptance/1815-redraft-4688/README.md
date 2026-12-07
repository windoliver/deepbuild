# #1815 budget, blind redraft under #4609's timing rule

Written blind for issue #1815 (⌘F finds words on the page you're reading), criterion `#1815.e2a26281` only:

> Budgets, on the reference Mac in the local preflight: the first match shows within 100 ms on a 10,000-line page

The suite's earlier draft judged the load. #4609 moved the rule to each run's idle cores, so this draft follows it.

## What was read

- The issue's body (#1815), the body of #4609 (the timing rule) and the criterion with its ID.
- `AGENTS.md`, `GLOSSARY.md`. From `docs/technical-design.md`: How we know version 0 works, including Wrong programs, Dogfooding, Failing on an assertion and Criteria to tests. From `docs/parallel-proof.md`: 12a.
- To learn the surfaces: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/wait-ratchet.mjs`, `crates/deep-app/src/find.rs`, `lines.rs`, `views.rs` and `views/read.rs` (a session page's lines are its names and its newest failed run's text), `states.rs` (`run.finished` and `failure`), `actions.rs` and `actions.json` (Find is `cmd-f`), `copy/en.json` (`find.place` is `{0} of {1}`), `crates/deep-replica` (`deep_drive.rs`, `drive/mod.rs`, `drive/see.rs`, `drive/locate.rs`, `drive/frames.rs`).
- Other suites, for their conventions only: `tests/acceptance/1498` (driving the replica, the fixture record's shape), `3234` and `1482` (a release `deep-drive`), `262-redraft-1830` and `4291-redraft2-merge-base` (judged budgets, INCONCLUSIVE skips), `4689/plants/counters.mjs` (planting `os.loadavg`), and `1832/README.md` (the line form of a twin).

## How to run

macOS, Node 24 and cargo, after `npm ci` once:

```sh
npx vitest run tests/acceptance/1815-redraft-4688/
```

`lane.json` runs the folder alone, and `budget.test.ts` is its one timed file.

## What the test does

`budget.test.ts`, test `#1815.e2a26281 on a session page of 10,000 lines in the release replica, ...`:

1. **Pins the load.** Before it loads `scripts/benchmark.mjs`, the test sets `os.loadavg()` in its own process (the one where `judgeLimit` decides) to `2 × cores + 1` and calls `syncBuiltinESMExports()`. `os.cpus()` stays real, so the idle counters that `idleMark`/`idleSince` read are the kernel's own. Every `loads` reading the test gives the judge is this pinned load, which is above the cores.
2. **Asks whether this machine can judge now.** It calls `judgeLimit` with five zero runs, every core idle (`idle` = cores × 1000), and the real `fingerprint()`. It makes the call twice, once beside the pinned loads and once beside loads of 0, and asserts that the two verdicts (status and reason) are the same. The load decides nothing. If the machine is not a fit reference Mac (the judge's answer is not PASS), the test skips with `INCONCLUSIVE: not built or timed, ...` before it builds anything.
3. **Builds the release replica** with `cargo build --locked --release -p deep-replica --bin deep-drive` in the checkout's target (`CARGO_TARGET_DIR` if set). When the binary is fresh, cargo reuses it. The test then copies it into a temp folder. The build uses no plants and no test features: `env-plants` refuses a release build.
4. **Writes a record**: one session (`01DD1815RS0000000000000001`) whose newest check run failed. The failure text has exactly 10,000 lines, so the page holds those 10,000 lines plus the four name lines the start gives. "backoff" is on lines 9,001, 9,501 and 9,901 ("1 of 3"), and "jitter" is on lines 1,001 and 5,001 ("1 of 2"). No other line, title or name holds either word.
5. **Drives the real app** in `deep-drive` with the real clock. It opens `session/<id>`. Each op presses ⌘F (`cmd-f`), which opens the field or selects its text, and is not timed. The timed part types the word, waits until `find-place` reads `1 of N`, and waits until the first match's line, a `label` named with that line's full text, is visible in the lane. The words alternate, so each op's first match sits 8,000 lines away from the last one's, and the page has to search all 10,000 lines and bring the match into the lane.
6. **Times it.** A warm-up run of 20 ops comes first. Five runs follow, and each one is `ops` ops long: at least 20, and enough that the warm-up says a run lasts about 500 ms. A run's value is the timed milliseconds divided by `ops`, the mean time for the first match to show. Each run gets an `idleMark()` before it and an `idleSince(mark)` after it, plus the pinned load at its start and end.
7. **Judges.** `judgeLimit({ limit: 100, runs, fingerprint, loads, idle })`. A second call is made with the same runs beside loads of 0, and the test asserts it reads the same. It also asserts that the verdict is not BLOCKED and not FAIL. If the judge's own fingerprint check still says fit after the runs and every run left 1,000 or more thousandths of a core idle, the test asserts the verdict is not INCONCLUSIVE: the judge read the load. Any other INCONCLUSIVE skips with a message that starts `INCONCLUSIVE`. PASS passes.

Expected values, all from the issue: a 10,000-line page, the first match showing, 100 ms.

## Readings where the issue leaves a choice

- **"The first match shows"** is read as: from the word arriving in the field to the frame where the field says `1 of N` and the first match's line shows inside the reading lane. The ⌘F that opens or refocuses the field is not counted. The time includes the replica's own call and frame-reading overhead, so the judgement is conservative.
- **"10,000-line page"** is read as a session page whose failure text has 10,000 lines (#1348's lines, the ones ⌘F searches). The first match is put far down the page, the costly case, because only the lines near the view are drawn.
- **One op is far shorter than 100 ms of counted idle time.** A run therefore repeats ops for about 500 ms (never fewer than 20) and reports the mean, so each run is well over the counters' 100 ms floor.
- **"On the reference Mac in the local preflight"**: under parallel proof 12a, the budget window proves this through a task in `benchmarks/budgets.json` that names the criterion. This job may write only its own folder, so it adds no task there. The test is the timed check the lane runs.

## Wrong programs

`twins.json` maps `#1815.e2a26281` to `decides-by-load` (line form, `twins/decides-by-load/lines.json`). In `judgeLimit` in `scripts/benchmark.mjs`, the twin replaces the three lines that read `idle` with lines that read `loads`. A run whose load at its start or end is at or above `cpus().length` makes the verdict INCONCLUSIVE, and `idle` is ignored. The `find` matches one place in the base. The edited file passes `node --check`.

On that twin, the first judge call already fails at its own assertion. The readings beside the pinned load come back INCONCLUSIVE, with the load named in the reason, while the same readings beside a load of 0 do not. This holds on any machine, so the twin fails without being built or timed, and never skips or crashes. On a fit reference Mac, the final verdict would fail on the same grounds and on the not-INCONCLUSIVE assertion.

## What this suite does not prove

- **The budget window's record.** No `benchmarks/budgets.json` task names this criterion from here, as above.
- **Off macOS, or off a fit reference Mac**, nothing is timed. The test skips as INCONCLUSIVE after the judge calls. Those calls still assert that the load decides nothing.
- **A cold release build** of `deep-drive` (tens of minutes) does not fit the 15-minute test bound or the lane's 20-minute cap. The lane relies on a release `deep-drive` that is fresh, or nearly fresh, in the target.
- **The match's outline itself** (the selection fill) is not read. "Shows" is read as the field's place and the line in the lane. The issue's other criteria and the screenshots are out of scope for this redraft.
