# Blind redraft of #18's budget criterion: mapping and backfill timings

Written blind at base `c48d119468` (main) for one criterion of issue #18 ("Map Claude Code's hooks onto core events").
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

The criterion, `#18.42323f56`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: mapping a hook payload to events
> adds under 1 ms at p95 in the hub; backfilling 30 days of transcripts for 100 sessions takes under 2 minutes

## What was read

- Issue #18's body (not its comments). `AGENTS.md`. `docs/technical-design.md`: "Numbers version 0 has to hold",
  "How we know version 0 works" (every task carries its own budgets, the reference Macs, the loaded run, wrong
  programs) and "Dogfooding".
- `scripts/benchmark.mjs` (`measureOnce`, `judgeLimit`, `fingerprint`, `references`, `idleMark`/`idleSince`,
  `compare`, `validateBudgets`, `approvedItems`), `scripts/budget-tasks.mjs`, `scripts/perf.mjs` (how it finds the
  merge base), `benchmarks/budgets.json`, `benchmarks/tasks/0064-claude-code-map.json`,
  `benchmarks/tasks/0065-claude-code-backfill.json` and the bench `benchmarks/claude-code.mjs`.
- The lane-file rules in `scripts/lanes-lists.mjs`; the headers of `scripts/loads-lint.mjs`,
  `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`, `scripts/alone-lint.mjs`, `scripts/twins-lint.mjs`;
  `tests/acceptance/1832/README.md` (the line form of twins).
- For form only: `../15-redraft-budget/` (its test, twins and README) and `../1018-redraft-4688/` (`lane.json`,
  `twins.json`, `tsconfig.json`).
- The surface: `../18/kit/README.md`, its section "The surface under test" only.
- To place the twins' lines, and nothing else: `packages/hub/src/hookmap.ts` (`parseLine`, `mapRequest`, and its
  imports), `packages/hub/src/transcripts.ts` (`backfill`), `packages/hub/src/hub-readings.ts` (`testLoad`),
  `sha256Hex`'s signature in `packages/contracts/src/canonical.ts`, and the hook counts of the Claude Code corpus
  under `adapters/corpus/claude-code/2.1.332/` (each of the nine hooks is in it), and the keys of `events.versions` in `adapters/claude-code.facts.json`.
- Nothing else under `tests/acceptance/18/` was read: no test, helper or fixture of the first draft. A directory
  listing of `tests/acceptance/18/` and `18/kit/` showed file names only.

## The surface

From `../18/kit/README.md`, "The benches (`benchmarks/claude-code.mjs`) and the perf lane":

| task id | command | its last stdout line, one JSON object |
|---|---|---|
| `claude-code-map` | `node benchmarks/claude-code.mjs map` | `{"p95Ms", "hooks" (≥ 1,000), "byHook": {"<hook>": <events mapped>}}` |
| `claude-code-backfill` | `node benchmarks/claude-code.mjs backfill` | `{"elapsedMs", "sessions": 100, "days": 30, "lines", "events"}` |

Both tasks sit in the composed `benchmarks/budgets.json` (`benchmarks/tasks/`), valid against the merge base's by
`validateBudgets`. The tests read the bench only through the task's command and its report line, and the perf lane's
judges only through `scripts/benchmark.mjs`'s exports. Nothing of the hub or the adapters is imported.

## Criterion to tests

All three tests are in `budgets.test.ts`, each titled with `#18.42323f56`.

| Part of the criterion | Test | How |
|---|---|---|
| compared with the merge base, in the local preflight | `the map and backfill timings each have a perf-lane task …` | The design puts the merge-base comparison in the perf lane: 20 samples a side, a regression is a p50 more than 50% above the merge base's. The composed budgets must hold `claude-code-map` and `claude-code-backfill` with the surface's commands and a margin of at most 0.5, and `validateBudgets` must not throw against the merge base's budgets (`git merge-base HEAD origin/main`, as `perf.mjs` finds it) with the approvals on the commits between. No merge base fails `BLOCKED:`. |
| mapping a hook payload adds under 1 ms at p95 in the hub | `mapping a hook payload to events adds under 1 ms at p95 …` | One warm-up run, then five runs of the task's command through `measureOnce` (no instruction counter), each read from its report: `p95Ms` is the run's reading. Checked on every run, before any judging: `hooks` ≥ 1,000, and each of the nine hooks the issue maps (SessionStart, UserPromptSubmit, PreToolUse, PermissionRequest, PostToolUse, PostToolUseFailure, Stop, StopFailure, SessionEnd) mapped to at least one event in `byHook`, and `p95Ms` ≥ 0.002 ms (see below). Limit 1 ms. |
| backfilling 30 days of transcripts for 100 sessions under 2 minutes | `backfilling 30 days of transcripts for 100 sessions takes under 2 minutes …` | The same run shape over the backfill task. Two limits, both 120,000 ms, both judged by `judgeLimit` on the same five runs: the report's `elapsedMs`, and the process's own wall time as `measureOnce` measured it (writing the transcripts and starting the hub included, a few seconds). Both must PASS; a FAIL of either fails. Checked on every run: `sessions` is 100, `days` is 30, `lines` ≥ 200,000 (2,000 a session), and `events` ≥ 100 × (typed prompts + turn ends) in a session (below). |

`sessions`, `days` and `lines` are counted by the bench over the files it wrote, so only `events` says what the hub
read. Its floor is derived in the test from the input the bench backfills:

- **Which transcript.** The test reads `adapters/claude-code.facts.json` as a file and takes the last key of
  `events.versions`, as the bench takes it from the same facts through the registry (2.1.332 at the base), and reads
  `adapters/corpus/claude-code/<that version>/tools/transcript.jsonl` (46 lines), which the bench repeats to 2,000
  lines a session. No facts or no transcript fails `BLOCKED:`.
- **What a backfill must record.** The issue maps UserPromptSubmit and Stop to events, says "a stop counts as a claim
  only after a turn that did work" and that a quiet session is read from its transcript tail, and the design's event
  intake exists for "catching up on a backlog of transcripts". So a backfill of a transcript records what those
  hooks would have: each typed prompt and each turn's end. The test counts, over a session's 2,000 lines, the user
  lines with typed text and no tool result (prompts: 519 at the base) and the turn ends, each run of assistant lines
  that call no tool, with system lines skipped, counted once (392 at the base). Counting a run once leaves room for a
  backfill that records one stop per turn where the base records one per assistant line.
- **The floor and what it proves.** 100 × (519 + 392) = 91,100 at the base. The base's backfill records 519 prompts
  and 435 stops a session, 95,400 in all, so the floor is 95.5% of what the base records, and holds that every prompt
  and every turn end of the input reached the record, give or take repeated stops within a turn. A backfill that
  drops every turn end (51,900), keeps the first 1,000 lines (about 47,600) or the first 1,090 (about 52,000) fails it.
  One that drops under 4.5% of the base's events, all of them repeated stops, would pass.
- If the facts' newest version gets a different recorded transcript, the floor follows it; it is recounted each run.

The readings are the bench's own report. Two checks keep a hollow bench from passing: the backfill's wall time is a
second limit, and a map `p95Ms` under 0.002 ms (2 µs) fails, since a hook mapping parses a JSON line and checks it
against the `hook.request@3` schema, while two back-to-back clock reads with nothing between take well under 1 µs.
That floor is an estimate, not a measurement: it was not run here.

**A deviation, stricter than the criterion:** the wall-time limit holds the whole bench process to 2 minutes, which
also counts Node's start, writing 240 MB of transcripts, starting and stopping the hub and paging the events back
through `events.read`, not only the backfill. Those take seconds at the base, so a backfill within 2 minutes by a few
seconds or less could FAIL this limit while the report's `elapsedMs` passes. It is kept because the report alone is
the bench's own word. What a hollow bench still escapes: a map bench
that times part of the mapping (anything that still takes over 2 µs at p95) reads that part only, and a backfill
bench that starts its clock late is caught only once the whole process passes 2 minutes.

## Timing

- Each timed test is one warm-up run and five runs, each run's `idle` read by `measureOnce` over the run
  (`idleMark()` before, `idleSince()` after) and its one-minute load beside it as a reading. `judgeLimit` gets
  `limit`, `runs`, `fingerprint()`, `loads` and `idle`.
- PASS passes, FAIL fails, BLOCKED fails with `BLOCKED:`. INCONCLUSIVE (off the four reference Macs, on battery, Low
  Power Mode, a thermal state other than nominal, a run with under one core idle, the cores unread, or five runs that
  straddle the limit) skips with a note starting `INCONCLUSIVE:`, never a pass.
- The machine is judged after the warm-up run (`judgeMachine(fingerprint())`): off the reference Macs, or on battery,
  in Low Power Mode or at a thermal state other than nominal, the test skips there as `INCONCLUSIVE:`, and the five
  timed runs are not made. The warm-up run's report gets every check below first, so a twin that breaks what is
  mapped or backfilled fails on any machine.
- Each run's reading must be no more than the process's own wall time, as `measureOnce` measured it.
- A bench that exits non-zero, as one with no build does, fails with `BLOCKED:`; a run with no JSON report fails.
- **The merge-base half is structural here.** This suite times nothing on the merge base. It checks that the two tasks
  exist with the surface's commands and a margin of at most 0.5, and that the budgets are valid against the merge
  base's by `validateBudgets`. The timed comparison with the merge base, 20 rounds a side with a p50 regression over
  the margin failing, is the perf lane's run of those tasks in the local preflight.

## Wrong programs (twins, `twins.json` under `#18.42323f56`)

Each is a line twin (`twins/<name>/lines.json`, the form in `../1832/README.md`) over product code, never a test file.

| Twin | File | What it breaks | Fails at |
|---|---|---|---|
| `map-spins-per-payload` | `packages/hub/src/hookmap.ts` | After the request's schema check, hashes the payload's JSON over and over for 3 ms, on every hook mapped | the map test's `judgeLimit` FAIL: every run's p95 ≥ 3 ms against 1 ms (on a reference Mac; off one it reads INCONCLUSIVE) |
| `map-drops-events` | `packages/hub/src/hookmap.ts` | Maps every hook but SessionStart to no event, a fast mapping that does nothing | the map test's check on the warm-up run: eight hooks with no event in `byHook`, on any machine |
| `backfill-rereads-input` | `packages/hub/src/transcripts.ts` | Rereads each session's transcript from disk for 1.5 s before backfilling it: about 150 s more a run | the backfill test's `judgeLimit` FAIL: every run over 120 s by more than the margin (on a reference Mac) |
| `backfill-reads-nothing` | `packages/hub/src/transcripts.ts` | Reads each transcript as empty, so nothing is backfilled | the backfill test's check on the warm-up run: `events` under the floor, on any machine |
| `backfill-reads-first-lines` | `packages/hub/src/transcripts.ts` | Backfills only each transcript's first 46 lines: about 22 events a session and some 40 times faster | the backfill test's check on the warm-up run: about 2,200 events against the floor of 91,100, on any machine |
| `backfill-keeps-half` | `packages/hub/src/transcripts.ts` | Backfills only each transcript's first 1,000 lines: about 47,600 events, about twice as fast | the backfill test's check on the warm-up run: under the floor of 91,100, on any machine |
| `backfill-drops-turn-ends` | `packages/hub/src/transcripts.ts` | Records each prompt and no turn end: 51,900 events | the backfill test's check on the warm-up run: under the floor of 91,100, on any machine |
| `bench-map-times-nothing` | `benchmarks/claude-code.mjs` | The map bench maps each payload before it starts its clock, so it times two clock reads | the map test's check on the warm-up run: `p95Ms` under 0.002 ms, on any machine |
| `backfill-slow-bench-hollow` | `benchmarks/claude-code.mjs`, `packages/hub/src/transcripts.ts` | The backfill rereads each transcript for 1.5 s (as `backfill-rereads-input`), and the bench starts its clock after the backfill, so it reports about 0 ms | the backfill test's wall-time limit: `judgeLimit` FAIL, every run's process over 120 s by more than the margin (on a reference Mac) |
| `budget-claude-code-tasks-dropped` | `scripts/budget-tasks.mjs` | Leaves every `-claude-code-` task out of the composed budgets, on both sides | the first test: both timings have no perf-lane task |
| `budget-map-margin-widened` | `benchmarks/tasks/0064-claude-code-map.json` | Widens the map task's margin from 0.5 to 1 against the merge base, with no approval | the first test: `validateBudgets` throws (a widened margin) inside its `expect(…).not.toThrow()`; where the approvers are `merge`, so every item reads approved, the margin check (≤ 0.5) fails instead |

Each `find` matches once at the base. The hub twins were typechecked with `packages/hub/tsconfig.json` (see What was
run). The three timing twins (`map-spins-per-payload`, `backfill-rereads-input`, `backfill-slow-bench-hollow`) can be
caught only on a reference Mac, in the Mac line, with a core idle: on the Spark, or any other machine, every timing
check here reads INCONCLUSIVE after the warm-up run and the twin is not shown to fail. The other twins fail on any
machine.

## Run it

From the checkout root, on a reference Mac, alone (`lane.json`):

```sh
npm ci --no-audit --no-fund
npm run build
NO_COLOR=1 npx vitest run tests/acceptance/18-redraft-budget --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/18-redraft-budget/tsconfig.json
```

The benches need the built `packages/*/dist`. The backfill bench writes about 240 MB of transcripts a run under
`/tmp` and starts a hub on a temp home, which it stops by PID; six runs take a few minutes at the base's speed.

## What was run

Revised after a review of the first commit (`9f06546e1c`): the events floor tied to the lines read, the
`backfill-reads-first-lines` twin, the machine judged after the warm-up run, readings held to the wall time, and the
merge-base half said to be structural. Revised again after a second review (`dcce9a9780`): the floor derived in the
test from the corpus transcript, the backfill's wall time judged as a second limit, the map reading's floor, and the
twins `backfill-keeps-half`, `bench-map-times-nothing` and `backfill-slow-bench-hollow`. The checks below were run
again on each revision. Revised a third time after a third review (`29c12fbe28`): turn ends counted in the floor, the
twin `backfill-drops-turn-ends`, the transcript's version read from the facts file as the bench reads it, and the
wall-time limit named as a deviation.


Only static checks, on a Mac that is not in the measuring line, with this worktree's `node_modules` linked to the
main checkout's for the run and removed after: `tsc --noEmit` on this folder (exit 0); the comment ratchet, wait
ratchet and alone lint (each PASS, exit 0); the loads lint (exit 1, its one finding `tests/acceptance/284/helpers.ts`,
none here); the twins lint (exit 1 on 728 whole-file twins elsewhere, none here; `--listed` PASS, exit 0); each twin's
`find` matched once by a script; and `tsc --noEmit -p packages/hub/tsconfig.json` with each hub twin laid, compared
with the same run on the unchanged base: the base run has errors of its own (dependencies resolved to the main
checkout's builds), and the hub twins add none in `hookmap.ts` or `transcripts.ts`. The tests themselves have not
been run on any machine, and no twin has been run against them.
