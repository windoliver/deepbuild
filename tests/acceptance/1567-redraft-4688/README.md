# #1567's budget criterion, blind redraft for #4688: judged on each run's idle cores

Redrafted blind at base `8bb1ff2e8` (main). The suite proves one criterion of issue #1567:

| ID | Criterion |
|---|---|
| `#1567.87aa0767` | Budgets, on the reference Mac in the local preflight, compared with the merge base: deciding whether to start a read adds nothing to the hook path, and costs the hub under 5 ms per ended session |

It replaces the first draft's budget test for this criterion (not read here). Nothing outside this folder changes.

## What was read

The issue's body, issue #4609's body (the timing rule), the criterion text; in the export: `AGENTS.md`, the design's
"How we know version 0 works" (Criteria to tests, Failing on an assertion, Wrong programs, Dogfooding, the edit
guard's timing rule), `docs/parallel-proof.md` 12a, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
`fingerprint`), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `tests/acceptance/1832/README.md` (the line
form), `benchmarks/wiki.mjs` and `benchmarks/tasks/0206-wiki-read-decision.json`, the hub's session-end path
(`packages/hub/src/core.ts`, `wiki-learning.ts`, `hub-shared.ts`'s `hubConfig`, `server.ts`'s `stream.subscribe`),
`packages/archive/src/index.ts`, and other suites' conventions (`304`, `304-redraft-2956`, `567`,
`4291-redraft2-merge-base`).

## How to run

```
npx vitest run tests/acceptance/1567-redraft-4688/
```

It needs this checkout's TypeScript built (`packages/cli/dist/main.js`; the lane builds it) and `origin/main` for
`git merge-base HEAD origin/main`. The test builds the release `deep-hook` itself (`cargo build --release --locked -p
deep-hook`, a no-op when the binary is fresh). Typecheck: `npx tsc -p tests/acceptance/1567-redraft-4688/tsconfig.json`.

## What it does

- **Two sides.** This checkout's hub (`node packages/cli/dist/main.js hub run`) and release `deep-hook`, and the merge
  base's (`git merge-base HEAD origin/main`, the baseline the design names for the repo's own code). When the merge
  base's hub code (`packages`, `adapters`, `contracts`, `package*.json`) and hook code (`crates`, `adapters`, `vendor`,
  `.cargo`, `Cargo.*`) equal this checkout's, both sides run the same build. Otherwise the merge base is laid out by
  `git archive`, its packages built with `npm run build --workspaces`, and its release `deep-hook` built into
  `target/redraft-1567-base` when its hook code differs.
- **Each hub** runs in a temporary home of its own, with `config.json`'s `reading.after_sessions` set past the
  sessions the test ends, so every decision runs in full (the last read's time, then the count of unread sessions)
  and none starts a read: the criterion is about deciding, not reading. A `cli` connection follows the hub's
  `stream.subscribe` so the test waits on each ended session's `transcript.archived` event, never on a sleep.
- **One run** ends 100 sessions on each side, each a Claude Code transcript under the home's `.claude/projects` and a
  `deep-hook claude-code SessionEnd` call carrying it, in pairs whose order alternates. The run ends when both hubs
  have archived every one of its sessions. One warm-up run, then five judged runs. Each run lasts a few seconds
  (200 hook calls and both hubs' archives), well over 100 ms.
- **Readings per run.** Hook path: the median, over the run's 100 pairs, of this checkout's SessionEnd call less the
  merge base's (spawn to exit of the release `deep-hook`), read in whole milliseconds, never below 0. Hub cost: this
  checkout's hub CPU time over the run less the merge base's (`ps -o time` on macOS, `/proc/<pid>/stat` on Linux),
  divided by the 100 ended sessions, never below 0. `idleMark()` before and `idleSince(mark)` after each run, over
  the whole run.
- **The judge.** `judgeLimit` from `scripts/benchmark.mjs` (imported, never copied): the hook path against 0 ms, the
  hub cost against 5 ms, each with the five runs, `fingerprint()`, `loads` and `idle`. A probe call (limit 1, five
  zero runs, loads of 0, idle of 1000 each) asks only whether the judge's own fingerprint checks call this a fit
  reference Mac.
- **Outcomes.** FAIL fails. On a fit reference Mac with at least one core idle over every run, anything but PASS fails
  at an `expect` on the verdict. Otherwise INCONCLUSIVE skips with a message starting `INCONCLUSIVE`. PASS passes.
- **The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test file replaces `os.loadavg` with one that
  reads twice the core count and calls `module.syncBuiltinESMExports()`, so every one-minute load the judge could read
  (the `loads` it is given, and `loadavg` inside it) is above the cores, while `os.cpus()` stays real. The real load is
  still read and printed beside it. A judge that decides by the load reads INCONCLUSIVE; one that decides by `idle`
  doesn't.

## Expected values

| Reading | Limit | From |
|---|---|---|
| What deciding adds to the SessionEnd hook path over the merge base | 0 ms ("adds nothing") | the criterion |
| What the hub spends per ended session over the merge base | under 5 ms | the criterion |

## Wrong programs (`twins.json`)

- `decides-by-load` (`scripts/benchmark.mjs`): `judgeLimit` calls a run loaded when its one-minute load at start or end
  is at or above the core count, and ignores `idle`. With the load pinned, both tests read INCONCLUSIVE on a fit
  reference Mac and fail at the `expect` that the verdict is PASS.
- `slow-decision` (`packages/hub/src/wiki-learning.ts`): each decision spins 30 ms of CPU before it reads the record.
  The hub's cost per ended session reads about 30 ms over the merge base's on every run, a FAIL against 5 ms, and the
  hub test fails at `expect(...).not.toBe('FAIL')`. Laid over this checkout, it makes the merge base's hub code differ,
  so the merge base is built apart.

## Readings where the issue leaves a choice

- **"Adds nothing" in whole milliseconds.** `judgeLimit` passes only runs at or under the limit, and two builds of
  one program never time equal to the microsecond. The criterion's other number is in whole milliseconds, so the hook
  path's addition is read as the median paired difference rounded to a whole millisecond: under half a millisecond is
  nothing. With a limit of 0 the judge can't read FAIL (its margin is a share of the limit); on a fit reference Mac
  anything but PASS fails the test, so an addition of half a millisecond or more fails there.
- **"Costs the hub" is the hub process's CPU time** per ended session, over the merge base's on the same ended
  sessions, archive and all; what this checkout adds over the merge base is what deciding costs. The last decision of
  a run can land just after the run's CPU reading, moving at most one decision between runs.
- **The record's size.** The issue gives none. Each hub's record grows to 600 archived sessions over the warm-up and
  the five runs, and every decision counts the unread ones over all of them.
- **The hook path** is one `deep-hook claude-code SessionEnd` process from spawn to exit, release build, with its hub up.
- **`reading.after_sessions`** is set past the test's sessions so no read starts; the drafted 10 would start reads that
  cost far more than deciding and would charge them to the decision.

## What this suite does not prove

- It was not run: this job may not build or run tests. Nothing here has been shown passing at the base or failing on
  either twin.
- Off a reference Mac, or with a run under one core idle, every outcome but FAIL is a skip, so neither twin fails
  there; the twins fail only on a fit reference Mac.
- At the base the merge base is HEAD, so both sides run one build and the readings are about 0: that run shows the
  suite builds, drives two hubs and judges, not that a change's decision is cheap.
- That a SessionEnd for a session the hub never saw start is archived as one that did start; the test sends no
  SessionStart.
