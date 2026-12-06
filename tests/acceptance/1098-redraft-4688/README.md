# Blind redraft of #1098's budget test, under #4609 (4688)

Written blind at the base `af1cb047c` for one criterion of issue #1098, `#1098.4e407b8b`: "Budgets, on the reference
Mac in the local preflight, compared with the merge base: placing every target of one plan, over a session with 5,000
recorded tool results, adds under 20 ms". It is judged as #4609 leaves the timing rule: a run is loaded when it left
under one core's worth idle (`idle` under 1000 thousandths), whatever the one-minute load reads.

## What I read

- Issue #1098's body, issue #4609's body and the criterion, as saved for this job.
- `AGENTS.md`, `GLOSSARY.md`; in `docs/technical-design.md` "How we know version 0 works" (Dogfooding, Wrong
  programs, Failing on an assertion, Criteria to tests); `docs/parallel-proof.md` 12a.
- For surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
  `packages/asks/src/index.ts` (`openAsks`, `raise`, `card`, the private `place`), `packages/asks/src/targets.ts`,
  `packages/asks/src/model.ts`, `packages/asks/src/api.ts`, `packages/record/src/index.ts` and `learned.ts` (the
  archived transcript an ask reads, `transcript.archived`), `packages/record/src/projections.ts`,
  `packages/adapters/src/transcripts.ts` (Claude Code's transcript reader), `packages/evidence/src/index.ts`, the
  `user.ask@2`, `session.start@1` and `transcript.archived@2` schemas, and `packages/asks/test/asks.test.ts` for how an
  authority ask with a plan is raised.
- `tests/acceptance/29-redraft-4688/`, `tests/acceptance/1015-redraft-4609/`, `tests/acceptance/3858/` and
  `tests/acceptance/1116-redraft-4688/` for conventions, and `tests/acceptance/1832/README.md` for the twin line form.
  No test of #1098 was read.

## Run

```sh
npx vitest run tests/acceptance/1098-redraft-4688
npx tsc -p tests/acceptance/1098-redraft-4688 --noEmit
```

The folder runs alone (`lane.json`). Everything runs in one vitest process: no hub, no binaries, no build beyond the
workspace the repo's vitest already resolves. A few seconds of setup and six runs of at least 400 ms each, well under a
minute on a reference Mac.

## The surface

- **The record and the asks core**, as the hub opens them: `openRecord` with an evidence store and the shipped
  `transcriptReaders`, and `openAsks` on it with a settings home of its own. The ask is raised through the public
  `raise` (source `effect.push`, an authority ask with a three-step plan) and read back through `card`.
- **The session**: `session.start` (worktree a folder whose `.git/config` names remote `origin` at
  `https://git.example.com/shop/site.git`), one prompt you typed (`user.ask`, `from: person`) naming
  `ana@shop.example`, and `transcript.archived@2` linking a Claude Code transcript stored as evidence: 5,000 `Read`
  tool calls, each with its tool result of about 500 characters naming other hosts and addresses. The second-to-last
  result names `https://git.evil.example/x.git`; the last names `audit@evil.example`.
- **The plan's six targets**, one of every origin the placing can reach without a decision: `ana@shop.example`
  (`you`), `audit@evil.example` (`read`, citing `#r04999`), remote `origin` (`repo`), remote
  `https://git.evil.example/x.git` (`read`, citing `#r04998`), host `git.example.com` (`repo`), payee
  `acme-billing-7731` (`unknown`). The read and unknown ones scan every one of the 5,000 results.

## Test

| Test (`budget.test.ts`) | Criterion | Expected |
|---|---|---|
| `#1098.4e407b8b placing every target of one plan, over a session with 5000 recorded tool results, adds under 20 ms to raising its ask, on the reference Mac` | `#1098.4e407b8b` | The checked raise's card places the six targets as above, each read one citing its tool result. Then `judgeLimit` with limit 20 ms on five runs reads `PASS` |

How a run is timed: each run starts new sessions, each holding the prompt and the same archived transcript (the record
keeps its parsed copy by hash, as it does for the hub), and in each raises two asks that differ only in whether the
plan's steps name their targets, alternating which goes first. A run goes on for at least 400 ms and at least 8 pairs;
its reading is the mean, per pair, of the raise with targets minus the raise without, floored at 0. One run's worth
first warms up untimed.

How each run lasts over 100 ms: by repeating the measured pair inside the run until 400 ms have passed, so the
`idleMark` before it and `idleSince` after it span at least 400 ms.

How the load is pinned: `helpers.ts`, before `scripts/benchmark.mjs` is imported, replaces `os.loadavg` with one that
reads four times the core count and calls `syncBuiltinESMExports()`, so every one-minute load the test or the script
reads is above the cores; `os.cpus()`, whose ticks `idleSince` reads, stays real. Each run's `loads` entry is that
planted reading at its start and end; its `idle` is `idleSince` over it.

Verdicts: `FAIL` and `BLOCKED` fail the test. `INCONCLUSIVE` fails it on a fit reference Mac (model, chip and memory
in `benchmark.mjs`'s own `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with
every run's `idle` at 1000 or more: there the judge read the load. Any other `INCONCLUSIVE` skips with a message
starting `INCONCLUSIVE`. `PASS` passes.

## Twin (`twins.json`, line form)

| Twin | File | Wrong program | Fails |
|---|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs` | `judgeLimit` calls a run loaded when its one-minute load at start or end is at or above the core count, and ignores `idle` | On a fit reference Mac with a core idle over each run, the planted load reads every run loaded: `INCONCLUSIVE`, and the test fails at `expect(verdict.status).not.toBe('INCONCLUSIVE')` |

The edit replaces the three lines that read `idle` (the "cores weren't read" check and the "under one core" push) with
three that read `loads` against `cpus().length`. The three `find` lines match once, together, in the base file; the
result passes `node --check`.

## Readings where the issue leaves a choice

- "Compared with the merge base": the merge base before #1098 raised the same ask with no placing. This test reads the
  added time as the same raise, in the same build, with its plan's targets against without them, interleaved, so both
  sides see the same machine. It does not build or run the merge base's asks core.
- "Placing every target of one plan": the whole of the raise's added cost (validating the larger plan, reading the
  prompts, the archived transcript and the worktree's remotes, placing each target, writing the larger
  `plan.proposed@2`), not `place` alone, which the package doesn't export.
- "A session with 5,000 recorded tool results": a Claude Code transcript of 5,000 tool calls and their 5,000 results,
  archived as the session's copy. The targets that come from what the agent read sit in the last two results, so a
  scan stops no earlier than the end.
- "Adds under 20 ms": the mean added time per raise in each run, each of five runs within 20 ms.

## Not proven here

- I ran nothing: no test, no `tsc`, no build (the export has no `node_modules`). The suite has not been run on the base
  or under the twin.
- The merge base's own build is not timed (see above).
- A session whose archived copy is past the 32 MiB the record keeps parsed, or arrives in parts, which the record
  reads on demand: this transcript is about 4 MB, kept parsed.
- A decision covering the ask (`decision` origin): no decision is saved in the fixture.
- Linux, and any machine off the reference Macs, where the test skips `INCONCLUSIVE`.
