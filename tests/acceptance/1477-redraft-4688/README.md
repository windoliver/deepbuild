# #1477, redrafted blind under the timing rule of #4609

A blind redraft of #1477's measured criteria for #4688: every budget is judged by `judgeLimit` in
`scripts/benchmark.mjs` on five runs after a warm-up, each run giving its `idle` (the cores the machine left idle over
the run, from `idleMark()` / `idleSince()`) beside its one-minute `loads`. A run is loaded when it left under one core
idle, whatever the load reads.

## What this job read

Issue #1477's body, issue #4609's body, the criterion list it was given, `docs/technical-design.md` (How we know
version 0 works, Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md`
(12a), `AGENTS.md`, `GLOSSARY.md`, and in the base export: `scripts/benchmark.mjs`, `scripts/loads-lint.mjs`,
`scripts/wait-ratchet.mjs`, `scripts/lanes.mjs`, `crates/deep-app/lists_1477.rs` and its `Cargo.toml` entry,
`crates/deep-app/lists_1477/table/view.rs` (`sort`), and other suites' conventions (`tests/acceptance/1832/README.md`
for the line form, `4291-redraft2-merge-base`, `262-redraft-1830`, `1583`). #1477's own suite folder was not read.

## How to run

```
npx vitest run tests/acceptance/1477-redraft-4688
```

On the reference Mac, alone (`lane.json`), with the screen unlocked: the arms draw in a real 1,200 x 700 window. The
file builds `cargo test --release --locked -p deep-app --test lists_1477 --no-run` once and runs the release binary:

- `lists_1477 measure --out <tmp>/record.json`, the full record, once. Its arm runs are the warm-up of the arms.
- `lists_1477 measure --out <tmp>/record-blank-only.json --arms blank`, a record with four arms left unrun.
- Five rounds of `lists_1477 arm blank`, `arm list-100k`, `arm ours`, each arm in a process of its own.
- Six `lists_1477 sort --data <tmp>/shuffled.json` sessions (one warm-up, five judged).

Expected wall time on a reference Mac with a warm `target/`: about 7 to 9 minutes; a cold release build of deep-app
adds to it (bounded at 12 minutes, past which it reads BLOCKED).

## Criteria and expected values

| ID | Judged reading | Limit |
|---|---|---|
| `#1477.b2b9d158` | the ours arm's update p99 net of the blank arm, judged on the fingerprint each arm line records itself | 4 ms |
| `#1477.46aa3ab4` | `list-100k` update p99 net of the blank arm; its working set above its data net of the blank arm | 4 ms; 64 MB |
| `#1477.97f5d7c9` | `ours` (100,000 x 8 for 8 s) update p99 net of the blank arm; allocations a frame net of the blank arm | 4 ms; 200 |
| `#1477.fd384f01` | a cold sort of 1,000,000 shuffled rows by a number | 40 ms |

Besides the verdicts, the tests check the readings are the criterion's workload: the record's arms all ran (blank, kit,
list-10k and list-100k measured or, for kit, missed; panel missed with its reason), each arm that ran carries this
machine's fingerprint, the decision is one line reading `build`, arms left out of a record read INCONCLUSIVE with no
fingerprint, the list runs are 100,000 rows naming what drew them, the ours runs are 100,000 x 8 for 8 s, and each
sort returns all 1,000,000 rows smallest first.

## Verdicts

FAIL fails. On a fit reference Mac (by the judge's own fingerprint checks: a probe call with zero loads and every core
idle reads PASS) where every run left one core or more idle, anything but PASS fails, at an `expect` on the verdict.
INCONCLUSIVE for any other reason (not a reference Mac, a run under one core idle, an arm whose window drew nothing)
skips with a message starting `INCONCLUSIVE`.

## Runs over 100 ms

Each judged run is a whole process: an arm runs 60 warm-up frames, 8 counted seconds (and the list arms 240 frames of
return), so several seconds; a sort session loads 1,000,000 rows of JSON and opens GPUI's headless window before it
sorts, so well over 100 ms. The idle window spans the process from spawn to exit. For a reading net of the blank
arm, the run's idle is the lower of the two arms' readings in that round, and either unread makes it unread.

## The load, pinned

At the top of `budgets.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced by one that
answers `2 x cores + 1` for all three averages and `module.syncBuiltinESMExports()` is called. Every `loads` reading
the file hands the judge therefore sits above the core count, while `os.cpus()` (the ticks `idleMark`/`idleSince`
read) stays real. A judge that decides by the load reads every run loaded; one that decides by `idle` does not. The
arms' own `load` fields (read by the binary itself) are not used.

## The twin

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit`: the three lines that read `idle` are
replaced by lines that call a run loaded when its load at start or end is at or above `cpus().length`, and ignore
`idle`. With the load pinned, every judged call reads INCONCLUSIVE under it; on a fit reference Mac with idle runs,
each of the four tests then fails at its `expect(v.status).toBe('PASS')`. The fitness probe passes zero loads, so it
reads the same under the twin and never turns the failure into a skip.

## Readings where the issue leaves a choice

- "Under 4 ms" and "under 64 MB" are judged as `judgeLimit` judges, within the limit (at most).
- 64 MB is 64,000,000 bytes, the stricter reading. Working set above data net of the blank arm is the bench's own
  formula: the arm's physical footprint less its data bytes less the blank arm's footprint.
- A net reading below zero is judged as 0 (the judge refuses negative runs; such a run is within any limit).
- "Or the record names what was built instead": the bench's list arm is drawn by the element built for #1477, and its
  line names it (`list`). The test requires that name and judges the arm's numbers; it never accepts a name in place
  of the numbers.
- The sort's time runs from writing the sort command to reading the session's `sorted` line, so it includes the pipe
  both ways and collecting the 1,000,000-row order: an upper bound of the sort itself. "From cold" is one sort in a
  fresh process; each judged run is its own session.
- The record test's judged reading is the ours arm's p99 (the number the record's decision line cites for ours),
  judged on the fingerprint the arm lines record rather than one the test reads, so a record whose arms carry no
  real fingerprint fails on the reference Mac. The warm-up of the arms is the full record's own run of each arm.

## Left out

- `#1477.b2b9d158`: the record's shape beyond what makes a reading count (it is checked, not judged), and the stop
  branch of the line (on this machine the panel arm misses, so the line reads build).
- `#1477.97f5d7c9`: the planted twin that builds an element per cell, naming the count (a wrong program, not a
  measurement on the reference Mac).
- `#1477.fd384f01`: the typed path equal to a plain comparator on random columns with NaN, infinities, ties and a
  filter, and the planted unstable text sort naming the row (not measurements).
- `#1477.46aa3ab4`: nothing beyond the reading above.
