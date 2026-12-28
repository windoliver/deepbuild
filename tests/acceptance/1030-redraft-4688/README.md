# #1030's budget criterion, blind redraft for #4609's timing rule

Drafted blind at base `8bb1ff2e8` (an export of `main`, no git), from issue #1030's body, issue #4609's body (the rule a
timing judge follows now) and the criterion below.

## What was read

- `inputs/issue-1030.md`, `inputs/issue-4609.md`, `inputs/criteria.md` of the job.
- In the export: `AGENTS.md`; `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`,
  `references`); `benchmarks/reading.mjs` and `benchmarks/tasks/0075-reading-links.json` (the base's own workload for
  this criterion); `packages/reading/src/slices.ts` and `packages/reading/package.json`;
  `docs/adr/0039-slices-link-onward.md`; for conventions, `tests/acceptance/63/budgets.test.ts`,
  `tests/acceptance/4291-redraft2-merge-base/` (test, lane.json, tsconfig.json, README), `tests/acceptance/4609/plants/counters.mjs`
  and `lane.json`, `tests/acceptance/1015-redraft-4644a/twins.json` and `lane.json`, the line form in
  `tests/acceptance/1832/README.md`, and a few other suites' `lines.json` and `// deadline:` lines.
- No implementation was changed and no test was run.

## The criterion

| ID | Text | Expected |
|---|---|---|
| `#1030.87ceafaa` | Budgets, on the reference Mac in the local preflight, compared with the merge base: links add under 5 ms to a read on a record of 200 sessions | `judgeLimit` reads PASS with a limit of 5 ms a read, for each of the three kinds of read below |

## How to run

```sh
npm ci                        # once, if node_modules is missing
npm run build --workspaces    # the test reads packages/*/dist, as benchmarks/reading.mjs does
npx vitest run tests/acceptance/1030-redraft-4688
npx tsc -p tests/acceptance/1030-redraft-4688 --noEmit
```

The lane runs it alone (`lane.json`): it times reads and is judged on the machine's idle cores.

## What the test does

`budgets.test.ts` runs one child, `node --import ./pin-load.mjs ./links-reads.mjs`, from the repo root, and asserts on
the verdicts it prints. The child:

1. Builds the record `benchmarks/reading.mjs links` builds, with the same seeded transcripts and the same calls into the
   built packages (copied, since that script can't be imported): 200 sessions of 6 messages, archived by the archive's
   pass; 199 of them each raise two asks answered with an option (so each saves a decision) and make two claims, each
   judged by a run whose finish cites kept evidence; the 200th raises 45 asks, so its links pass 20. The record holds
   exactly 200 sessions (the base task holds 201: 200 plus the one of 45 asks).
2. Checks every session's first slice links what the session referred to (its first 20), so a slicer with no links
   can't be timed as fast.
3. For each of three kinds of handle, every session (200), every ask (443) and every run (398), times `slicer.read(handle,
   'l1')`, the slice `deep read <handle> --slice l1` returns: the source's links from the second on, with no text. Each
   read must list at least one link, or the child exits non-zero and the test fails BLOCKED.
4. Per kind: one untimed pass over every handle, one pass timed only to size the runs, then five runs. A run is
   `passes` passes over every handle, with `passes` chosen so a run lasts about 500 ms (never under one pass); the run's
   reading is its wall time divided by the reads it made, in ms a read. Around each run the child takes `idleMark()`
   before and `idleSince(mark)` after, and the one-minute load at its start and end.
5. Calls `judgeLimit({ limit: 5, runs, fingerprint: fingerprint(), loads, idle })` for each kind and prints the verdicts.

Outcomes, per test: FAIL fails; BLOCKED fails; PASS passes. INCONCLUSIVE on a fit reference Mac (model, chip and memory
one of `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every run's `idle` at
1000 or more fails (the judge read the load); any other INCONCLUSIVE is a skip whose message starts `INCONCLUSIVE`.

### Each run lasts over 100 ms

A run repeats the reads `passes` times, sized from a timed pass to about 500 ms, and the reading is divided by the reads.
A run over the 200 sessions holds at least 200 reads.

### The load is pinned

`pin-load.mjs` is preloaded with `--import` in the child, the process whose `judgeLimit` decides. It replaces
`os.loadavg` to read twice the cores plus one and calls `syncBuiltinESMExports()`, before `scripts/benchmark.mjs` is
imported. `os.cpus()` is untouched, so `idleMark`/`idleSince` read the kernel's real per-core counters. Every `loads`
reading passed to the judge is above the cores; the test asserts the planted load is above the core count.

## Wrong program

`twins/decides-by-load/lines.json` (line form) replaces the three lines of `judgeLimit` that judge `idle` with three that
judge `loads`: INCONCLUSIVE when a run's load at its start or end is at or above `cpus().length`, and `idle` ignored. Its
`find` matches once in the export's `scripts/benchmark.mjs` (line 445), and the edited file passes `node --check`.
Under it, with the load pinned above the cores, all three tests read INCONCLUSIVE; on a fit reference Mac with a core
idle over every run each fails at its `expect(...).toBe('PASS')` on the verdict. Off a fit reference Mac, or with a run
under one idle core, both the change and the twin skip as INCONCLUSIVE, so the twin is shown failing only on a fit
reference Mac. `twins.json` maps `#1030.87ceafaa` to it.

## Readings where the criterion leaves a choice

- **"Links add ... to a read" is measured as the time of a read of the links alone.** A read of a session, ask, run or
  decision computes its links (`linksOf`) and fits the first of them (`carried`) whether the text is read or not; a
  read with the cursor `l1` does the same work with no text. So its time is what links add to a read, with the read's
  small fixed cost on top: a bound on it, not a share of it. Comparing a linked record's read with a bare record's
  would leave out what the link queries cost when they find nothing, which every read pays.
- **"Compared with the merge base" is not measured as a difference against a merge-base build.** On `main` the merge
  base already carries links, so a read here minus a read there would measure about zero and not what links add.
  Read against the merge base as the issue was first written (a base with no links), what links add is exactly the
  work this test times. No merge-base checkout is built.
- **Three kinds of read are timed: session, ask and run.** A decision's slice links only the ask whose answer saved it,
  so `l1` names no slice for it, and a decision's read is not timed separately.
- **Mean per read.** Each run's reading is the mean over its reads; a single slow handle among hundreds is not judged
  on its own.
- **The record is the base task's.** `benchmarks/reading.mjs links` already builds this record; its per-read times
  can't be read from that script's run (it also archives and raises asks in the same process), so its building steps
  are copied into `links-reads.mjs`.

## Clauses left out

- "On the reference Mac in the local preflight": the test runs wherever the lane runs it; off a fit reference Mac it
  skips INCONCLUSIVE.
- "Compared with the merge base", as a build of the merge base timed beside this one (above).
- A decision's read (above).
