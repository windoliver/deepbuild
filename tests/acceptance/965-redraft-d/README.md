# #965, redraft d: the grace window and background work

A blind draft of two criteria of #965, `#965.a4f3c27b` and `#965.a7572fd4`. Nothing was run: no test, build, type check, lint or repo script.

## What was read

- The issue's text, and at base d9d324236c6b2d30937daaf165fa01318c44c80c the design ("An agent says it's done", "Coverage and whose checks count", "Lease", "What each agent gives us", "How it installs", "Wrong programs", "Dogfooding"), AGENTS.md and docs/parallel-proof.md.
- `tests/acceptance/965/helpers.ts` with its `fixtures/agent.mjs`, `tests/acceptance/29/h-d.ts`, and the lane and tsconfig files of `965-redraft-5d7d9dbf`. The shared harness is imported unchanged.
- How a repo's checks are approved through the box, in `322-redraft-b/world.ts`, `324-redraft-b/approved.ts`, `82-redraft-2615/status.test.ts` and the two `2652-redraft-1223` folders.
- Product code in `packages/hub/src`, for how a surface is called and where a wrong program goes, and `scripts/proof-runs.mjs` for how one is laid.

## Starting state

Every test starts from a repo whose checks you approved.

- "The hooks start watch-only, so no verdict blocks and no stop is held until you approve something, such as a repo's drafted checks when an agent first starts there" (How it installs). The criteria need a stop that is held for its fast-lane check and gets a verdict line, so the shared harness's world, which approves nothing, is not enough. The repo commits a drafted `.deepbuild/done.yaml`, "stop checking lint in repo" goes to the box, and its card is answered `apply` before the session starts. The approved spec lists no check of its own, so the ask's two checks are the only ones on the claim: one fast, one journey.
- "Only checks whose inputs changed run again", and a newer claim takes a held place when it "changes the check's inputs" (Coverage and whose checks count; Latest snapshot wins). So both checks read `src/cart.ts`, the file every turn changes.
- The machine has two check slots, and no other run holds either. The 2 s check has to be admitted to the fast lane and pass, or the test reads BLOCKED.

Grace window: your typed ask opens the task, and the session goes idle with it open before the other session's message comes. "A stop that leaves a task open with nothing done gets one send-back", so the opening stop may be sent back once and is then repeated. Nothing is held or running when the message comes. A green turn of yours first would start a journey of its own and take the one slot slow runs may hold.

Background: the turn your typed ask opened makes the change, starts the command and ends. "Background work holds a claim's slow checks until it ends", whoever started the turn.

## How unclear words were read

- "By 60 s after its reply", "at 60 s": not before 60 s from when the stop was sent, and within a minute after 60 s from when its reply was seen. The reply lies between the two, and the minute is for the hub's poll and a loaded machine.
- "The journey starts then" (4 minutes): after the command's group was stopped and within two minutes, so well before the 30-minute cap.
- "At its next prompt or through its waiter": no waiter runs here, so the next prompt's hook output has to carry the outcome the record gives the claim after the journey ended. That test's journey really takes 1 s; the gate runner still expects 300 s of it.
- "The end notice wakes the agent": the notice is the prompt, and the command's group is stopped once the prompt is in. Stopping it first would leave the session idle with nothing in the background, which starts the held journey by the first scenario's rule.
- "Another background command": a second process, started with the same command text.
- "The session's row names `npm run e2e` as still running": a `session.reading` of the session that holds the command and "still running".
- "The record's held places": the `check.held` events for the journey on a snapshot. A later wait for a CPU slot on the same snapshot has another reason and is left out.

## Wrong programs

Each is a `lines.json` over `packages/hub/src/gate-runner.ts`. No test here drives a plant of `plant.ts`. The last column quotes the expectation's message.

| Test | Program | Should fail at |
| --- | --- | --- |
| grace, 60 s | `starts-at-the-stop` | "no journey starts at the stop, before the 60 s are over"; if its run is not in the record yet, "the stop's held place is started by the loop's pause" |
| grace, 60 s | `no-grace-timer` | "the journey starts at 60 s on the stop's snapshot" |
| grace, 40 s | `starts-at-the-stop` | "no journey starts on the first stop's snapshot" |
| grace, 40 s | `no-grace-timer` | "the journey starts on the second stop's snapshot" |
| background, 4 minutes | `facts-read-at-stops-only` | "the stop's journey starts once its command has ended" |
| background, never ends | `background-without-limit` | "the stop's journey starts at 30 minutes" |
| background, 20 minutes | `cap-from-first-stop` | "no journey starts 30 minutes after the first stop"; if its run is not in the record yet, "the second stop's held place starts 30 minutes after that stop, not after the first" |
| background, 20 minutes | `background-without-limit` | "the second stop's journey starts" |
