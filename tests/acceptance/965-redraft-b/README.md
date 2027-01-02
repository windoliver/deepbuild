# Blind redraft b of #965's AC1 (`#965.2723aec9`) and AC3 (`#965.3dfb5f43`)

Nothing was run: no test, build, type check, lint or repo script.

## What was read

- The body of issue #965; every expected value and wrong program here is from it.
- At base commit `bc1b00c00c44faacde19994421427effbc4955a4`: `docs/technical-design.md` (An agent says it's done, with
  Slow runs start when the turn ends and A loop's turn end isn't a hand-back; Stops, send-backs and loops on a
  controlled clock; Wrong programs; Dogfooding; A drafted `done.yaml`; the done-gate and spec-draft rows; How it
  installs; Threats), `AGENTS.md`, and searches of `GLOSSARY.md` and `docs/parallel-proof.md`.
- Hub code, for how a surface is called and where a wrong program goes: `gate-runner.ts`, `stop-reply.ts`,
  `stop-judging.ts`, `server.ts`, `core.ts`, `turn-loops.ts`, `approved-spec.ts`, `box.ts`, `verdict-chat.ts`,
  `plant.ts`, and the files they led to.
- The shared harness `tests/acceptance/965/helpers.ts` with `fixtures/agent.mjs` and `tests/acceptance/29/h-d.ts`,
  imported unchanged. Other suites for how the repo's checks are approved: 2120-redraft-1223-a, 84-redraft-1223-a,
  83/redraft-1833. `965-redraft-5d7d9dbf`, for the form of a redraft; it covers AC2.

`tests/acceptance/965/`'s tests, README and BASE-FAILURE.txt were not opened.

## The starting state

- **The machine:** the harness's hub, with two check slots and a clock the test steps. Both slots are free at each
  stop and no slow check is queued, so the expected queue wait is none. The record holds five clean runs of each check,
  which give the expected times: 2 s, 300 s and, for AC3, 20 minutes ("its expected time, the median of its last clean
  runs").
- **The repo is trusted and its checks are approved,** which the harness's own `begin` does not do. The design says
  "no verdict blocks and no stop is held until you approve something, such as a repo's drafted checks when an agent
  first starts there", that the done gate in a repo with no spec "only watches until you approve it", and that a repo's
  specs "run only after you trust the project". Both criteria read a held stop's reply and line, so your approval comes
  first. The repo holds a drafted `.deepbuild/done.yaml` whose one check is `lint`; you say "stop checking lint in
  repo" in the box and apply it with `deep inbox answer`, and the approved file is committed before the session starts
  ("`deep` writes the files for you to commit"). Its done list is then empty, so a claim's checks are the ask's own.
- **The session:** you type the ask, its definition locks, and that turn ends with no tool call. The design gives a stop
  that leaves a task open with nothing done one send-back, then lets it go, so the setup answers one if it comes.

## Scenarios

**AC1.** Three turns, each from a `scheduled` prompt, each changing `src/cart.ts`. The first two schedule a wake-up in
60 s, and the clock moves to that time before the next prompt. Stops 1 and 2: no journey on the snapshot, a reply that
ends the turn once the fast-lane check has ended with no slow hold, the line "1 check waits for the loop · wake-up", and
the held place in the record. Stop 3: one journey on its own snapshot. Then the record: the first place replaced by the
second snapshot, the second started by `loop_paused`, and no journey on either snapshot.

**AC3.** One turn from a `scheduled` prompt changes `src/cart.ts` and creates a cron job next due in 15 minutes. The
journey starts once the fast-lane check has ended. The 20-minute check has no run, its place is held for the cron, and
the line names the cron.

## Unclear words, as read here

- "starts when its fast-lane checks end": not before the 2 s check's recorded end, and within 45 s of real time, less
  than the 60 s grace window, so a runner that waits the window out does not pass.
- "its line reads": the stop's line contains the quoted text; the design gives the line other parts too.
- "whose line names the cron": "1 check waits for the loop · " and a reason with the word cron. The issue quotes no
  exact text here.
- "a turn whose cron job is next due in 15 minutes": the turn itself is a loop's (a `scheduled` prompt) and its
  CronCreate reports that next time. A recurring job that has already fired once is not covered.
- "second started by `loop_paused`": stop 3's own journey takes stop 2's place, so that place's record reads started,
  while no run exists on stop 2's snapshot.

## Wrong programs

Each is a program the hub already plants (`packages/hub/src/plant.ts`), driven by a test that expects the named failure.

| Criterion | Wrong program | Plant | Must fail at |
| --- | --- | --- | --- |
| AC1 | the issue's merge base, which starts the journey at every green stop | `starts-on-every-green-stop` | stop 1, a journey on its snapshot |
| AC1 | holds every loop check | `holds-every-loop-check` | stop 3, no journey on its snapshot |
| AC3 | holds every loop check | `holds-every-loop-check` | the journey check, never started |

Commit `bc1b00c00c` already carries #965's work, so these tests are expected to pass there and the first plant stands for the
merge base the issue names.

An unmet expectation ends as vitest's assertion error. A world that fails to open throws an error beginning `BLOCKED:`,
which the wrong-program tests pass on, never counting it as the expected failure.

## The wrong program laid as files

`twins.json` names one program for both tags, `twins/starts-at-every-green-stop`, two edits to
`packages/hub/src/gate-runner.ts` in `queueSlow`. Its lines were matched by reading at `bc1b00c00c`; it was not built or run.

- With no plant, or with `holds-every-loop-check`, no session reads as looping, so every green stop starts its slow
  checks: the issue's first wrong program for AC1.
- With the plant `starts-on-every-green-stop`, it holds every loop check instead. So that plant no longer starts the journey at
  stop 1, and its test has a wrong program of its own to fail on. A plant that behaved as the right program would not
  do: the scenario would then return no failure, and `toMatch` on null is a TypeError, which the before lane does not
  count as an assertion.

| Test | Must fail at |
| --- | --- |
| AC1, the three turns | "stop 1: no journey runs on its snapshot": one ran |
| AC1, starts at every green stop | "the planted runner must fail, naming stop 1": its failure names stop 3 |
| AC1, holds every loop check | "the planted runner must fail, naming stop 3": its failure names stop 1 |
| AC3, the cron | the 20-minute check "is held for the cron job": it waits for a check slot, not the cron |
| AC3, holds every loop check | "the planted runner must fail at the journey it never started": the journey started, and the failure names the 20-minute check |

Read for this section, after the tests were written: `docs/parallel-proof.md` and `scripts/proof-runs.mjs` at the base,
`packages/hub/src/slow-queue.ts`, three other suites' twins, and the installed vitest's and chai's matchers.
