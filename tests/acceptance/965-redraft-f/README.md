# #965 AC2, blind redraft f

Criterion `#965.5d7d9dbf`: what starts a looping session's held journey mid-loop, a claim of the agent's or your words.

Nothing was run: no test, build, type check, lint or repo script.

## What was read

- The issue, as handed over.
- At the base commit `d9d324236c`: AGENTS.md; in `docs/technical-design.md`, "An agent says it's done", the setup, spec-draft, done-gate and untrusted-repos entries, the loops fixture under the tests, and Dogfooding; in `docs/parallel-proof.md`, the twin rules.
- `tests/acceptance/965/helpers.ts`, its `fixtures/agent.mjs` and `tsconfig.json`, and `tests/acceptance/29/h-d.ts`, all used or copied unchanged.
- For how your approval of a repo's checks is driven: `tests/acceptance/1716-redraft-322b7615-b/world.ts` and `tests/acceptance/2120-redraft-1223-a/world.ts`.
- Product code, for how a surface is called and where a wrong program goes: the hub's gate runner, core, server, stop reply, stop judging, box, approved spec, project trust, ask-tasks and named requests, and `scripts/proof-runs.mjs`.
- Searches also printed single lines of `packages/hub/test/loop-starters.test.ts`, `loop-transcript.test.ts`, `codex-loop-verdict.test.ts` and `verdict-chat.test.ts`. None of them was opened.

## Starting state, the same in every test

| State | Why the design asks for it |
|---|---|
| The repo has a `.deepbuild/done.yaml`, and you approved a change to it (`stop checking lint in repo` in the box, then `deep inbox answer <ask> apply`) before the session starts | Setup: "The hooks start watch-only, so no verdict blocks and no stop is held until you approve something, such as a repo's drafted checks". done-gate: "In a repo with no spec yet, it asks spec-draft for one, and only watches until you approve it". Without it no stop has the held reply and the line this criterion reads |
| The approved spec names no check of its own | The issue's session has one fast-lane check and one journey, both from the ask's definition, so "1 check waits" counts the journey alone |
| The project is trusted, by Claude Code's own record in `.claude.json` | Untrusted repos: specs run commands "only after you trust the project". Spec-draft: trust is "reused from the agents" |
| Two check slots, a 2 s check and a 300 s journey on one ask, by the record's five clean runs of each | The issue's line above the criteria. Expected time is "the median of its last clean runs" |
| The journey really runs for an hour | The run of stop 2 is still going at stop 3, as 300 s outlasts a 60 s wake-up |
| Both checks read `src/cart.ts` | "a newer claim that changes the check's inputs takes the queued place": the file each turn changes has to be an input |
| The turn you typed has ended with no work in it | The loop's turns follow it. "A stop that leaves a task open with nothing done gets one send-back", so the opening turn stops a second time when its first stop is sent on |

Each loop turn starts from a `scheduled` prompt, changes `src/cart.ts`, schedules its next wake-up in 60 s and stops. The controlled clock passes 60 s between turns.

A state that isn't reached, a stop sent back, or a 2 s check that didn't pass in the fast lane throws `BLOCKED:`.

## How unclear words were read

- "The same session" is the first criterion's, but its third turn schedules no wake-up, and here "the third turn's stop holds again". Its loop would have paused with no wake-up, so the third turn schedules one. The design's loops fixture has the same order: a start, a hold, then the turn that schedules none.
- "Starts the journey on its snapshot": one run of the journey starts on the commit that the stop's own 2 s check ran on.
- "Holds again": the line says "1 check waits for the loop · wake-up", the record has the held place with nothing having started it or taken it, and no journey ran on that snapshot.
- The criterion says nothing of a third turn after your message, so that test ends at stop 2.
- What the record says of stop 1's held place once stop 2 starts is not asserted. The issue allows either a start by the claim or the newer snapshot taking the place.
- Your message is a question, so it opens no second ask: `why do you round each line before adding them up?`

## Wrong programs

Each planted hub, by `DEEP_HUB_PLANT`, runs with a control: the starter it does not break still works at stop 3. The control is what fails when the other wrong program is laid over the change.

| Test | Fails on | At |
|---|---|---|
| `deep_claim` | `holds-claims-stop` | `expectStarted` for stop 2, "of the turn that ran deep_claim" |
| `gh pr create` | `holds-claims-stop` | `expectStarted` for stop 2, "of the turn that ran gh pr create" |
| your message | `words-count-only-opening-a-turn` | `expectStarted` for stop 2, "of the turn you typed a message in" |
| planted `holds-claim-stop-for-loop` | `words-count-only-opening-a-turn` | `expectStarted` for stop 3, "of the turn you typed a message in" |
| planted `words-only-at-turn-start` | `holds-claims-stop` | `expectStarted` for stop 3, "of the turn that ran deep_claim" |

- `holds-claims-stop` (`packages/hub/src/gate-runner.ts`): a claim is never a starter, so its stop holds for the loop.
- `words-count-only-opening-a-turn` (`packages/hub/src/core.ts`): your words count only from a prompt that opens a turn, never from one typed while it runs.
