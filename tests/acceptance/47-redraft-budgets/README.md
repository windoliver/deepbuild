# Blind redraft of #47's budget criterion: the corpus's size and its full replay

Written blind at main `c48d119468` for one criterion of issue #47 ("Fixture corpus: recorded hook payloads and
transcripts per agent version"). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job.

The criterion, `#47.3f704ae4`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: the corpus stays under 200 MB and
> replays fully in under 2 minutes

## What was read

Issue #47's body (not its comments). `AGENTS.md`; `docs/technical-design.md` (How we know version 0 works: every task
carries its own budgets, the reference Macs, five runs after warm-up, the margin). `adapters/corpus/README.md`, which
names the surfaces: `node scripts/corpus.mjs replay` and `node scripts/corpus.mjs check` (the preflight's corpus lane,
which holds the corpus under 200 MB). `scripts/corpus.mjs`, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`,
`idleMark`, `idleSince`, `validateBudgets`, `approvedItems`), `scripts/budget-tasks.mjs`, `scripts/lanes.mjs` (`checks`),
`scripts/lanes-lists.mjs` (lane file rules), `benchmarks/tasks/0009-corpus-replay.json`. For form:
`../15-redraft-budget/`, `../980-redraft-4688/`. Neither `tests/acceptance/47/` nor any other draft for #47 was read.

## Criterion to tests

Four node:test tests, each titled with `#47.3f704ae4`. The three untimed ones are in `size.test.mjs`. The timed replay is alone in `budgets.test.mjs`, the only file `lane.json` lists as timed.

| Part of the criterion | Test | How |
|---|---|---|
| the corpus stays under 200 MB | `the corpus under adapters/corpus is under 200 MB …` | Sums the logical size of every file under `adapters/corpus` and holds it under 200,000,000 bytes. Runs `node scripts/corpus.mjs check` and requires its `size` line to read under 200 MB with a limit of at most 200 MB, and no FAIL line naming 200 MB. The check's own reading isn't held to this sum, so a check that counts another way (allocated blocks, tracked files) still passes if it reads under 200 MB. |
| the size is a gate, not a reading | `a corpus of 200 MB or more fails the preflight's corpus check …` | Copies the corpus to a temp folder, writes a dense 200,000,000-byte file at its top (real bytes, so a check counting logical size or allocated blocks reads it alike; no set is added), runs `corpus.mjs check --corpus <copy>`, and requires its size line to read 200 MB or more, a FAIL line naming 200 MB and a non-zero exit. The temp copy is outside git, so a check counting only git-tracked files can't be planted this way and would fail this test. |
| in the local preflight, compared with the merge base | `the local preflight runs the corpus check, and the full replay is a perf-lane task …` | `scripts/lanes.mjs`'s `checks` hold a lane running `scripts/corpus.mjs check`. The composed `benchmarks/budgets.json` holds exactly one task running `scripts/corpus.mjs replay`, with `limits.p50Ms` at most 120,000 and a margin of at most 0.5, and `validateBudgets` accepts the budgets against the merge base's (`git merge-base HEAD origin/main`) with the approvals between. No merge base fails `BLOCKED:`. |
| replays fully in under 2 minutes, on the reference Mac | `the corpus replays fully in under 2 minutes …` | One warm-up and five timed runs of `node scripts/corpus.mjs replay` as a child process; each run's wall time, its idle cores (`idleMark`/`idleSince`) and its one-minute load. Every run must print a `payload` line for every recorded payload of every set (counted from each `events.jsonl`) and its `summary` line. Then `judgeLimit` at 120,000 ms with `fingerprint()`: PASS passes, FAIL fails, BLOCKED fails, INCONCLUSIVE (off the reference Macs, on battery, Low Power Mode, thermal state not nominal, a run with under one core idle, or runs that straddle the limit) skips with the reason, never a pass or a fail. |

"Fully" is read as every payload replayed, not as every payload matching its expected events; that is the corpus's
other criteria, which `check` holds.

## Wrong programs (twins)

| Twin | What it breaks | Fails |
|---|---|---|
| `corpus-limit-raised` | `scripts/corpus.mjs`'s size limit is 2,000,000,000 bytes | the 200 MB gate test (no FAIL line for the planted corpus); the size test too (reported limit over 200 MB) |
| `corpus-lane-dropped` | the preflight's `corpus` lane is taken out of `scripts/lanes.mjs` | the preflight/perf-task test |
| `replay-limit-raised` | `benchmarks/tasks/0009-corpus-replay.json`'s p50 limit is 240,000 ms | the preflight/perf-task test (limit over 2 minutes) |
| `replay-margin-widened` | the same task's margin is 0.6 | the preflight/perf-task test (margin over 50%) |
| `replay-skips-versions` | the replay maps only the first version of each agent | the timed replay test, at the every-payload check, on any machine |
| `replay-waits-150s` | the replay waits 150 s once before its first set, so every run is over 2 minutes by more than the margin whatever the corpus holds | the timed replay test, FAIL from `judgeLimit`, on a reference Mac only (elsewhere it reads INCONCLUSIVE and skips) |

## Run it

From the checkout root, on a reference Mac, alone (`lane.json`), with `origin/main` fetched:

```sh
npm ci --no-audit --no-fund
node --test tests/acceptance/47-redraft-budgets/
```

No cargo and no hub. The gate test writes a copy of the corpus (about 8 MB) and a 200 MB file to the OS temp folder
and removes them. Expected wall time is six replays plus two checks; on the `replay-waits-150s` twin, at least 15
minutes (six runs of 150 s and the replay). The timed test's own timeout, 65 minutes, is above its six runs' ten-minute
bounds together.

## What was run

Only `node --check` on the test files, the comment and wait ratchets, `node scripts/twins-lint.mjs --listed`, and a
check that each twin's `find` lines occur once in their file. The suite itself has not been run on any machine.
