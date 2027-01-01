# A blind redraft for #6364: "Pause the run", and the waits that raise nothing

Drafted blind, in the job's 30 minutes, from issue #6364's body, the design sections it links and the base commit
`50841cc862`. No comment, pull request, other branch, other draft of #6364 or implementation was read. **Nothing here
was run, built or type checked**, so there is no `BASE-FAILURE.txt`. What follows about the base and the twin is worked
out from the base's code.

| ID | Criterion | File | Shown to fail on |
| --- | --- | --- | --- |
| `#6364.2cf6f3f4` | "Pause the run" pauses it as `deep work pause` does | `pause.test.ts` | the base: no ask offering "Pause the run" is raised |
| `#6364.1b9ee033` | A run that waits only for its plan window, for a blocker or for the check queue raises nothing in 8 hours | `waits.test.ts`, `check-queue.test.ts` | the twin `waits-raise-the-ask`; both pass on the base |

Each title starts with the criterion's ID and full text (`#6364.` and the first 8 hex digits of SHA-256 of the text,
white space collapsed, as `scripts/proof-change.mjs` computes it).

## Sources read at the base

- `AGENTS.md`, `GLOSSARY.md`; in `docs/technical-design.md`: An ask, and your answer getting back; Ask; Attempt and
  lead's plan; the R6 work-run paragraphs (`deep work pause` stops new starts while running turns finish).
- `packages/hub/src/work.ts` (`pause`, `runs`, the pass's rows and `stopped`, `checksHeld`), `starts.ts` (`pause`,
  `planHeld`), `check-queue.ts`, `hub-control.ts` (`work.pause`, `windows.report`).
- The suites `1332` (`World`), `29/h-d.ts` (`control`), `6357-redraft-ac2-ac3-b` (a played `claude` that answers
  `--version` from a list), `5168-redraft-b` (both check slots taken, a claim waiting in the queue) and `6365` (how a
  plan window is reported). Their helpers are imported by path.

## Surfaces

- `deep work "<scope>"`, `deep inbox answer <ask> <option>`, `deep work show --json` (`runs[].paused`), `deep work pause
  --repo <checkout> --json` (`paused`, the runs it paused).
- The record: `ask.created` (its `options[].label`, `question`), `work.run` with `step: "paused"`, `work.attempt` with
  `step: "started"`, `work.state` (`word`, `waits_on`, `why`).
- `DEEP_HUB_TEST_CLOCK_STEPS=1` and `test.clock`; `windows.report` for the plan window.

## Each criterion: surface, expected value, wrong program

**AC5 `#6364.2cf6f3f4`** (`pause.test.ts`). Surface: the stuck ask a run raises after its starts are refused for 15
minutes (Claude Code on `99.0.0`, two ready issues), answered with `deep inbox answer` on the option labelled "Pause the
run". Expected, each as `deep work pause` gives at the base: the run reads not paused before the answer and paused
after it in `deep work show`; the record holds `work.run` `paused` for the run; with Claude Code covered again and 18
minutes stepped, no attempt starts and each issue's row waits on `the run's pause`; and `deep work pause --repo` run
afterwards finds the run already paused (it lists it under `paused` only if it still lacked `work.run` `paused` or
`start.paused`). Wrong programs: the base (no such ask in 40 stepped minutes); an answer that closes the ask and pauses
nothing (an attempt starts once covered); one that pauses only the run's rows but not its starts, or the reverse (`deep
work pause` still lists it); one that pauses on raising the ask (read paused before the answer).

**AC6 `#6364.1b9ee033`.** Surface: `ask.created` events after the run's approval that name the run's ask or its issue,
over 8 hours of the hub's clock in 30-minute steps, each followed by real passes. Three runs, each on #100 alone:

- its plan window: `up to 50% of each plan window`, the account reported 60% used with a reset 3 hours ahead, reported
  again after each step so it never resets (`waits.test.ts`);
- a blocker: #100 blocked by #101, which is open and outside the run (`waits.test.ts`);
- the check queue: `with claims waiting at most 5 min for checks`, both check slots taken and a claim on lee's PR #1
  waiting 6 minutes before the approval (`check-queue.test.ts`).

Each row must name its wait before and after the 8 hours, or the test is `BLOCKED` (the world did not hold). Expected:
no such ask. Wrong program: a run that counts these waits as refusals and asks; the twin `waits-raise-the-ask` raises a
"Keep trying" / "Pause the run" ask for each row that waits on anything but a free slot. Its one `find` line is the
pass's `work.state` append in `packages/hub/src/work.ts`, matched once at the base; if the change rewrites it, the twin
reads `BLOCKED` and needs a redraft.

## Not covered

AC1 to AC4, what the ask says, and the other waits the Scope lists (somebody else's pull request, a pause, the run's end).
