# Blind redraft of #25 AC8, the budgets

A blind redraft (design, Dogfooding). It stands in for `../25/live/budgets.test.ts`. It never saw an issue comment, a
pull request or #25's git history.

AC8 `#25.e5d5c962`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a held stop
adds under 20 ms beyond the checks it waits for; the background waiter uses under 5 MB and no CPU while it waits; an
answer reaches an idle session within 2 s at p95". Every describe and it title in `budgets.test.ts` carries the tag
literally.

## What it read

- Issue #25's body, not its comments.
- `AGENTS.md` and `docs/technical-design.md`: Numbers version 0 has to hold (the Memory row, "Every task carries its own
  budgets", "The reference Macs"), An ask and your answer getting back, What each agent gives us, Hooks are evidence,
  How we know version 0 works, Dogfooding, and the hook protocol's acknowledgement.
- At base `c48d119468`: `scripts/benchmark.mjs` and `benchmark.d.mts` (`references`, `fingerprint`, `judgeMachine`,
  `judgeLimit`, `idleMark`, `idleSince`, `compare`), `scripts/lanes-lists.mjs` (`LANE_FILE`, `laneLists`),
  `scripts/proof-guard.mjs` (`laneFileProblem`), `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/comment-ratchet.mjs`,
  `scripts/wait-ratchet.mjs`, `scripts/twins-lint.mjs`, `tests/acceptance/25/live/` (`helpers.ts`, `measure.ts`,
  `budgets.test.ts`, `fixtures/claude.mjs`), `tests/acceptance/25-redraft-3289/` for the layout,
  `tests/acceptance/1015-redraft-4609/judging.ts` for how a TypeScript suite calls `judgeLimit`, and where the twins act:
  `packages/hub/src/stop-judging.ts` (`stopHold`), `answer-delivery.ts` (`offer`, `session.wait`), `setup.ts` (the waiter
  entry), `packages/cli/src/main.ts` (`deep waiter`), `crates/deep-hook/src/waiter.rs` and `claude-settings.ts`
  (`ASK_WAIT_MS`, `STOP_HOLD_MS`).

## The surface under test

What a person and Claude Code see, nothing inside the hub. `deep setup` writes Claude Code's user settings in a temporary
home, and the Claude Code stand-in (`../25/live/fixtures/claude.mjs`) runs those entries as Claude Code runs them: the
foreground Stop entry and the `asyncRewake` waiter, each through `/bin/sh -c`. Sessions ask through their own
`deep mcp`'s `deep_ask`. You answer on the hub's socket with `ask.answer`, the request `deep inbox answer` sends. The
hub's record (`events.read`) says when an ask was filed and when a Stop reached it. `ps` gives the waiter's processes,
their resident memory and their CPU time.

`readings.ts` takes one run of a checkout: ten sessions that each ask and stop, and ten that ask, stop and go idle.

- Held stop: each of the ten stops while its ask is open. Once the hub has recorded the Stop and it has stayed held
  300 ms, you answer. The reading is the Stop entry's end, with `decision: block` carrying your answer, less when your
  answer's line was written to the socket. A Stop let through before you could answer is tried again, up to three
  times.
- Waiter: the other ten stop together and their holds run out with nothing answered, so each session is idle with its
  waiter waiting. For 30 s the process table is read every second. Memory is each waiter's largest resident set, its
  processes summed. CPU is the CPU time those processes used over the 30 s.
- Wake: you answer each idle session in turn. The reading is when its waiter exits 2 with your answer on stderr, less
  when your answer was written. A session not woken within 30 s reads 30,000 ms, since the answer didn't reach it.

`budgets.test.ts` takes a warm-up, two runs of the merge base and five runs of this checkout, then judges each budget
on the five runs, using the repository's own rules from `scripts/benchmark.mjs`.

- Where it counts: `judgeLimit` with each run's idle cores (`idleMark`/`idleSince`) and the machine's `fingerprint`. A
  reading counts only on one of the reference Macs `scripts/benchmark.mjs` lists, on mains power, with Low Power Mode
  off and a nominal thermal state, and only if every run left at least one core idle. Anywhere else, or on a loaded
  run, each test prints its readings and skips as `INCONCLUSIVE` with the cause. It never passes there and never fails
  at an assertion there.
- Limits: a held stop's p95 per run is under 20 ms. The waiter's largest resident memory per run is under 5 MB
  (5,000,000 bytes). Its most CPU per run is 0 ms at `ps`'s 10 ms resolution. The wake's p95 per run is at most 2,000 ms.
  `judgeLimit` passes when all five runs are within the limit, fails when all five are over it by more than the margin
  (the larger of 5% and the five runs' spread), and is INCONCLUSIVE otherwise. With a limit of none, `judgeLimit` has
  no margin, so the CPU test passes when all five read 0 ms, fails when all five read above it, and is INCONCLUSIVE
  otherwise.
- The merge base: once a limit passes, the samples of the five runs (50 per budget) are compared with the merge base's
  (20). A median more than 50% above the merge base's fails. The base's median is first raised by the reading's
  resolution (1 ms, 1 KiB, 10 ms), as `compare` in `scripts/benchmark.mjs` does for `time`'s truncation. If the merge
  base has no reading because its route doesn't deliver, the comparison is printed as missing there and nothing
  regresses, as `compare` reads a task with no base (`INITIAL`). The merge base is built by `mergeBase` from
  `../25/live/measure.ts`, the one piece taken from the original suite. It builds the base checkout and measures
  nothing.
- Missing readings: a held stop that never held, or never continued with your answer, or a waiter that wasn't running
  to be read, leaves the budget with no reading. On a machine where readings count, that test fails `BLOCKED`, not at
  an assertion. A measurement that couldn't start (hub, setup, asks) fails every test `BLOCKED`.
- A deciding reading over its limit fails at `expect`. The message's first line names the budget, its limit and the
  least amount any of the five runs went over by, for example
  `a held stop beyond the answer it waits for, p95 of each run went over its limit (under 20 ms) by at least 217 ms in every one of the five runs, past the 263.2% margin`.
  A regression's first line names the budget and its percentage over the merge base's median.

## How to run

From the clone root, on a reference Mac, with Node 24, `npm ci`, `npm run build --workspaces` and
`cargo build --locked -p deep-hook` done, under the timed grant and with nothing beside it:

```sh
node scripts/throttle.mjs test --wait 720 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/25-redraft-budgets/budgets.test.ts
npx tsc --noEmit -p tests/acceptance/25-redraft-budgets
```

One run takes about two and a half minutes: 40 s for `deep_ask` to say still waiting, the held stops, a 60 s hold for
the idle sessions, the 30 s window and the wakes. The series is eight runs, plus building the merge base the first
time. `lane.json` runs the folder alone and lists `budgets.test.ts` as `timed` and as `slow`, since the series (about 22 minutes, plus the merge base's build) is past the before lane's 20-minute cap and within its 60-minute slow cap. Each test's Vitest timeout is 55 minutes. A series that runs past it times out the first test, and the second test then waits on the same unfinished series with a fresh 55 minutes, so the lane's 60-minute cap kills the Vitest process and the before lane marks the file unrunnable: it is stopped, never PASS, and no test fails at an assertion.

## The twins

Each one is laid the way `twinOverlay` lays `twins/<name>/lines.json`. Then run `npm run build --workspaces` (the
Rust twin rebuilds when `setup` runs cargo), run the file, and restore. Each one can only decide on a reference Mac
under the conditions above. Anywhere else every test reads INCONCLUSIVE, so off those machines no twin fails at an
assertion, and nor does the right program.

- `stop-hold-looks-every-250ms` (`packages/hub/src/stop-judging.ts`): the held stop sleeps 250 ms between looks for
  its answer instead of being woken by it. Each held stop adds 0 to 250 ms, so p95 is about 240 ms. It should fail the
  held-stop test at its `expect`, on "a held stop beyond the answer it waits for … went over its limit (under 20 ms) by at least …".
- `waiter-in-node` (`packages/hub/src/setup.ts`, `packages/cli/src/main.ts`): setup writes the waiter as
  `node deep waiter` whenever no plant is set (its condition gains `plant() === undefined ||`, so `claudeCommand` keeps its one use and the hub still builds under `noUnusedLocals`), the Node waiter that asks the hub every 50 ms. Its resident memory is tens of MB, and it uses CPU
  while it waits. It should fail the memory test at its `expect` ("the background waiter's resident memory … went over
  its limit (under 5 MB) by at least …"), and the CPU test too.
- `waiter-spins-1ms` (`crates/deep-hook/src/waiter.rs`): the macOS waiter's `kevent` call waits in 1 ms slices instead
  of blocking until its socket or Claude Code's process has news. It uses no more memory but wakes a thousand times a
  second. It should fail the CPU test at its `expect` ("the background waiter's CPU time … went over its limit (no CPU …) by at least …"). This
  code is macOS only, which the reference Macs are.
- `waiter-handed-on-5s-tick` (`packages/hub/src/answer-delivery.ts`): the hub hands an answer to a waiting waiter only
  on a 5 s tick from when the waiter connected, instead of when you answer. Wakes spread over 0 to 5 s, so a run's p95
  of ten is about 4.5 s. It should fail the wake test at its `expect` ("your answer to the idle session's wake … went
  over its limit (within 2 s) by at least …"). A run whose p95 falls near 2 s can leave it INCONCLUSIVE; a tick-aligned answer is
  about 2% likely per sample.

## Readings and ambiguities

- "Beyond the checks it waits for": in #25 a stop is held for your answer when the agent left a question, so the
  reading runs from your answer to the Stop's continue. The criterion gives no percentile for the held stop. This takes
  p95, as the design's hook-overhead row does. "Under 20 ms" is strict, and readings are whole ms, so `judgeLimit` is
  given 19.999.
- "5 MB" is read as 5,000,000 bytes, stricter than 5 MiB. "No CPU" is read as no CPU time `ps` can see over 30 s of
  waiting (under its 10 ms resolution).
- "While it waits" is read as while the session is idle with its waiter waiting, after its hold ran out, not during
  the hold.
- The design's comparison is p50 over 20 samples a side, and p95 doesn't gate a regression. Here the five runs give 50
  samples, the merge base's two runs give 20, and only medians are compared. The resolution allowance added to the base
  median is a choice, made so that a 1 ms clock tick can't read as a 50% regression of a 2 ms median. It is the
  allowance `compare` makes for `time`.
- The design says a timing or memory budget counts on mains power. `../25/live/helpers.ts` allows battery too, and keeps
  two reference Macs where `scripts/benchmark.mjs` lists four. This suite follows the design and `scripts/benchmark.mjs`.
- "In the local preflight" is met by `lane.json`, which puts the file in the preflight's alone and timed lists. No test
  here checks that list.

## Not run

Nothing was run: no Vitest, no `tsc` (there is no `node_modules` in the checkout this was drafted in), no cargo, no
build, no twin. Each twin's `find` lines were checked by script to match exactly once at the base. Whether each twin
fails where this README says is unproven until a timed run on a reference Mac.
