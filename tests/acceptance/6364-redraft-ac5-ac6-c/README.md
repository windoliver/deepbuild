# Blind redraft c of #6364's AC5 and AC6: "Pause the run", and waits that raise nothing

Drafted blind from issue #6364's body, the design's "An ask, and your answer getting back" and its work run and
attempt parts, and the base commit `50841cc862`. No other branch, pull request or `tests/acceptance/6364*` folder was
read. **Nothing here was run, built or type checked**, so there is no `BASE-FAILURE.txt`; what follows about the base and
the twin is worked out from the base's code.

| ID | Criterion | File | Wrong program |
| --- | --- | --- | --- |
| `#6364.2cf6f3f4` | "Pause the run" pauses it as `deep work pause` does | `pause.test.ts` | the merge base |
| `#6364.1b9ee033` | A run that waits only for its plan window, for a blocker or for the check queue raises nothing in 8 hours | `waits.test.ts` | the twin `plan-window-refused` |

## Read at the base

`AGENTS.md`; `GLOSSARY.md`; `tests/acceptance/1832/README.md` for the line form; in `packages/hub/src/`: `work.ts`
(`pause`, `show`, `passRun`, `start`, `failed`, `checksHeld`), `starts.ts` (`planHeld`, `begin`, `pause`, `outside`),
`refused-starts.ts`; `packages/runner/src/runner.ts` (`windowUsed`); the suites `1332`, `29`, `5168-redraft-a`, `6357`,
`6357-redraft-ac2-ac3-b` and `6365`.

## Surfaces

- `World` of `tests/acceptance/1332/helpers.ts`: a real hub (`deep hub run`), a played forge, played agents, a throwaway
  home, issues from #100. The hub runs with `DEEP_HUB_TEST_CLOCK_STEPS=1`; `test.clock` steps its clock.
- The played `claude` answers `--version` from a file the test writes: `99.0.0` is uncovered, the newest version in
  `adapters/claude-code.facts.json` covered.
- `deep work "<scope>"`, `deep inbox answer`, `deep work show --json` (a run's `paused`), `deep work pause --json` (its
  `paused` list).
- The record: `ask.created` (its `options[].label`), `work.attempt`, `start.started`, `work.state`.
- `windows.report` for the plan window, and the check queue world of `tests/acceptance/5168-redraft-a/helpers.ts`, both
  check slots held and a claim waiting for one.

## AC5: `pause.test.ts`

Three ready issues, Claude Code on `99.0.0`. The clock steps a minute at a time, up to 20 min, until an ask offering an
option labelled "Pause the run" is on the record. It is answered with that option. Claude Code goes back to the covered
version and the clock steps 20 more minutes, past any wait a refusal sets. Expected, as `deep work pause` leaves a run:

- no `work.attempt` started and no `start.started` for the run;
- `deep work show --json` reads the run `paused: true`;
- `deep work pause --json` run afterwards finds nothing of the run left to pause: its `paused` list lacks the run's ask.

On the base no such ask is raised, so the test fails at its first assertion. A program that raises the ask and only
closes it on "Pause the run", or stops tries without pausing the run, starts #100 once covered, or leaves the run
unpaused for `deep work show` or `deep work pause`, and fails. No twin: the code that handles the answer is not at the
base, so no `find` line can name it, and the before lane lays no twin for a test that fails on the merge base.

## AC6: `waits.test.ts`

Three worlds, each stepped 8 hours of the hub's clock in 5 min steps with Claude Code covered:

- **plan window**: one issue, a run at up to 50% of each plan window, the account's window read at 60% used and
  resetting 3 hours on, read again each step;
- **blocker**: #101 in the run, blocked by #100, which is open and out of the run;
- **check queue**: #5168-redraft-a's world, a claim waiting 6 min for a check slot past the run's 5 min bound.

Each run's row must name its wait for the whole 8 hours with no attempt started, or the test is `BLOCKED` (the world
did not hold the wait). Expected: no ask on the record after the run's approval, in any world.

The base raises no ask at all, so it passes. The twin `plan-window-refused` is the wrong program: in `Work.passRun`
it drops the check of the plan window before a start, so each start goes to `Starts.begin`, which refuses it on the plan
share, as a refused start, and the run tries again after each wait. A change that asks after 15 min of refusals raises
its ask there, and the test fails naming the count. The twin is one line; if the change rewrites it, the twin reads
`BLOCKED` and needs a redraft. It reaches the plan window world only; the blocker and the check queue worlds have no
twin of their own, since at the base their waits never come near a start.

## Not covered

What the ask says, who may answer it, the restart, "Keep trying", and a wait that ends within the 8 hours.
