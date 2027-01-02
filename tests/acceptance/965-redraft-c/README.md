# Blind redraft c of #965: the grace window (`#965.a4f3c27b`) and the background command (`#965.a7572fd4`)

Nothing was run: no test, build, type check, lint or repo script.

## What was read

The issue's text as handed over; at base `d9d324236c`, the design, AGENTS.md, `docs/parallel-proof.md` and
`scripts/proof-runs.mjs` in part, the shared harness `tests/acceptance/965/helpers.ts` with its `fixtures/agent.mjs`,
and `tests/acceptance/29/h-d.ts`. For how surfaces are driven: `tests/acceptance/965-redraft-5d7d9dbf/`,
`324-redraft-a`, `324-redraft-b`, `82-ac8`, `19-redraft-2070`, and the hub's own `approve-checks.ts`,
`approved-loop.ts` and `loop-starters.test.ts`. Product code was read for how to call it and where a wrong program goes.
The earlier tests of these two criteria were not opened.

## The starting state, and the design's words for it

Every scenario starts from the same place (`approved-world.ts`):

| State | Why |
| --- | --- |
| The project is trusted, in Claude Code's own trust record | "They run only after you trust the project. [...] Until then, `deep` only watches." (Untrusted repos) |
| You approved the repo's checks, through the box and `deep inbox answer`, before the session starts, and the approved file is committed | "The hooks start watch-only, so no verdict blocks and no stop is held until you approve something, such as a repo's drafted checks" (Setup). Without it a stop is not held and shows no line |
| Both checks read `src/cart.ts` | A newer claim takes a held place only when it "changes the check's inputs" (Latest snapshot wins, in the queue) |
| Two check slots, and no journey has run | Slow runs hold "at most all but one slot of a pool of two or more", and a check has "at most one snapshot running and one queued", so an earlier journey would keep the one under test waiting |
| You typed the ask, and that turn did nothing and has ended, after its one send-back | "A stop that leaves a task open with nothing done gets one send-back [...] then the task's row says the session is idle with it open." The task is open and locked, and nothing has been claimed |

- Grace window: the turn under test is started by a peer's message (origin `session`), with no wake-up, cron job or
  background work, so its next prompt is one "no fact foresees".
- Background command: the turn under test is started by a `scheduled` prompt and schedules no further wake-up, so the
  command is the only thing that can start another turn. A typed turn was avoided, since your words start held checks.

A missing precondition, including a stop sent back or not green, throws `BLOCKED:`.

## How unclear words were read

- "Stop 1" and "stop 2" are the first and second green stops of the turns under test; the opening turn is not counted.
- "60 s after its reply": the clock is moved to 60 s after the reply as the session saw it. The lower bound counts from
  just before the stop was sent, which is never later than the hub's own reply time.
- "Its verdict reaches the session at its next prompt or through its waiter": the prompt is used. No waiter runs here.
  Both checks pass, so the verdict expected is PASS, read from the next prompt's hook output.
- The held journey that the command's end releases is recorded `loop_paused`: of the issue's five starters it is the
  only one that fits. At the 30-minute limit it is `cap`.
- "The end notice wakes the agent at 20 minutes": the notice's prompt is sent, then the first command's process group is
  ended, so the session is never idle with the command gone before the notice.
- "No journey starts on the first snapshot" is read after the second snapshot's own grace window, once its journey runs.

## Wrong programs, and where each test fails

`twins.json` lists programs laid as line edits. Plant tests drive a program of `packages/hub/src/plant.ts`; they fail on
`plants-ignored`, where every planted hub behaves correctly, at their one `expect` on the scenario's failure.

| Test | Fails on | At |
| --- | --- | --- |
| AC4, quiet for 60 s | `no-grace-timer` | "stop 1: the journey starts once 60 s pass after its reply with no automatic prompt" |
| AC4 twin, message at 40 s | `starts-at-every-green-stop` | "stop 1: the journey is held when a turn another session started ends green" |
| AC4 plants `no-grace-window`, `starts-on-every-green-stop` | `plants-ignored` | the `expect` on the failure |
| AC5, command ends at 4 minutes | `facts-read-only-at-stops` | "stop 1: the journey starts when the command ends at 4 minutes with the session idle" |
| AC5 twin, never ends | `background-without-limit` | "stop 1: the journey starts 30 minutes after it, though the command never ends" |
| AC5 twin, notice at 20 minutes | `limit-from-first-stop` | "stop 2: its journey waits its own 30 minutes, past the 30th minute of stop 1" |
| AC5 plants `holds-background-without-limit`, `caps-from-first-stop`, `rechecks-facts-at-stops-only` | `plants-ignored` | the `expect` on the failure |

A plant test takes only an assertion error as its program's failure; any other error is thrown on.
