# Blind redraft a of #965 AC1 (`#965.2723aec9`) and AC3 (`#965.3dfb5f43`)

Nothing was run: no test, build, type check, lint or repo script.

## What this job read

The body of issue #965; at base commit `bc1b00c00c`, `docs/technical-design.md` (An agent says it's done, Dogfooding,
Lease, Pinned to a commit, Carried across sessions, Traced programs, And what it used, Task, and the Loops fixture),
`AGENTS.md`, `GLOSSARY.md`, parts of `docs/parallel-proof.md`, product code under `packages/hub/src`, the shared
harness `tests/acceptance/965/helpers.ts` with its `fixtures/agent.mjs`, `tests/acceptance/29/h-d.ts`, and the folder
`tests/acceptance/965-redraft-5d7d9dbf/` (AC2's redraft, for how the harness is driven). It did not open the earlier
tests of these two criteria.

## The starting state, and the design's words for it

Every test starts from a loop in which your words are already spent and no slow run is going:

1. You type the ask. The agent changes `src/cart.ts` and ends on a green stop.
2. That stop starts every slow check on its own snapshot, and the test waits until each has run and passed.
3. Only then do the `scheduled` turns begin.

Why each part is needed:

- **A green stop before the loop.** "your own words, typed into the session, ... after which the first green stop whose
  reply ends the turn starts them." The ask is typed. If the opening turn ended with no work, the loop's first green
  stop would be the first after your words, and by this rule it would start the journey that AC1 says it holds. Such an
  opening also isn't a turn's end: "A stop that leaves a task open with nothing done gets one send-back".
- **The opening's slow runs have ended.** "For each ask, a check has at most one snapshot running and one queued", and
  slow runs take "at most all but one slot of a pool of two or more". A journey still going on the opening snapshot
  would leave the third stop's journey queued, where AC1 says the stop starts it.
- **Each check reads `src/cart.ts`.** "only checks whose inputs changed run again", and inputs include "the files its
  runs read". The harness's checks read only their own file, so `session.ts` commits versions that read the cart.
- **Short real runs, long expected times.** The journey and the 20-minute check really take 3 s here. Expected time is
  "the median of its last clean runs"; the harness seeds five at 300 s and five at 20 minutes, and one short run on the
  opening snapshot leaves each median where it was.
- **The machine.** Two check slots (`DEEP_HUB_TEST_CORES=4`), a fast-lane check that fits the 10 s budget, and memory for
  the journey ("a run also starts only while the kernel reads at least its expected peak available").

A starting state that isn't reached throws `BLOCKED:`. So does a stop that is sent back, one whose 2 s check didn't pass
in the fast lane, and a journey the hub says waits for memory.

## What the tests expect

`loops.test.ts`, AC1. Three `scheduled` turns each change `src/cart.ts`. The first two schedule a wake-up in 60 s. At
each of those stops no journey starts on the snapshot, the line contains "1 check waits for the loop · wake-up", the
reply comes no earlier than the fast-lane check's end, and the stop's recorded hold has no slow part. The third stop
starts the journey on its own snapshot. The record holds the first held place replaced by the second snapshot, and the
second started by `loop_paused`.

`cron.test.ts`, AC3. One `scheduled` turn changes `src/cart.ts` and has a cron job next due in 15 minutes. Its green stop
starts the 300 s journey after its fast-lane check ends. The 20-minute check never starts, even once the journey has
ended and freed its slot. Its held place names the cron, and the line contains "1 check waits for the loop · cron".

## How unclear words were read

- "its line reads": the line contains the quoted words, since the verdict line carries other parts too.
- "schedules its next wake-up in 60 s": the clock moves to 2 s before the due time, and the next prompt follows.
- "whose line names the cron": the issue quotes no cron line. The form is that of its quoted wake-up line, with the
  reason "cron", one of the two due-time kinds the scope names. The harness's `CRON_LINE` says the same.
- "the second started by `loop_paused`": the second snapshot's held place carries that starter, though the journey then
  runs on the third snapshot, which took the place.
- "A green stop in a turn whose cron job is next due in 15 minutes": the turn has an automatic origin (`scheduled`),
  since a turn you typed isn't looping and would hold nothing. The job is created in that turn.
- The third turn also changes `src/cart.ts`, as "Each ... changes `src/cart.ts`" says.

No fixed wait is added here; the harness's `Clock.pass` waits one real second after each step. "No journey runs" is read
once the record shows the stop's held place or a started journey, and again after the third stop's journey has started.

## Wrong programs

All are the hub's existing plants (`packages/hub/src/plant.ts`), so there is no `twins.json`.

| Criterion | Plant | Fails at |
|---|---|---|
| AC1 | `starts-on-every-green-stop` (what the merge base did) | "stop 1: no journey starts on its snapshot" |
| AC1 | `holds-every-loop-check` | "stop 3: it schedules no wake-up, so the journey starts on its own snapshot" |
| AC3 | `holds-every-loop-check` | the journey's path, `.deepbuild/checks/journey.sh`, not started at the stop |
