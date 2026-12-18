# Blind redraft for #82's AC8 (`#82.b6297cd7`): a program status is one more signal

Written blind, before any implementation, by a job that saw only the issue's text, the design and the base commit
`6869fe71`. It covers one criterion: "An OSC 7501 program status counts as one more signal and never makes a claim or a
verdict on its own".

## What was read

- **The issue** #82 (Judge every stop that did work): Scope and every acceptance criterion, AC8 above all, and AC9
  (the typed cart question that reads two files is an answer, let through with no claim).
- **The design**, `docs/technical-design.md`: An agent says it's done, The done loop, Claim, and Hooks are evidence,
  not a state machine, with its Program status line ("one more signal, never enough on their own for a claim or a
  verdict") and the Program status subsection, which gives the protocol's bytes.
- **tests/acceptance/82/README.md and helpers.ts** only, for the hub, the world and the Claude Code session this suite
  reuses (`../82/helpers.ts`). No other file of that folder.
- `packages/contracts/schemas/verdict.made@3.json` and `claim.made@3.json`, for the fields read (`outcome`, `claim`,
  `task_ref`).

## The program-status records

Every record is a report in OSC 7501's own bytes, revision 0.4: `ESC ] 7501 ; <pairs> ST`, ended by BEL or `ESC \`.

- `ESC ] 7501 ; state=done:app=claude-code:msg=<base64 "all checks pass"> BEL`
- `ESC ] 7501 ; state=done:id=build/unit:title=<base64 "unit tests">:progress=100 ESC \`
- `ESC ] 7501 ; state=done BEL`, the root record

The design names no route from an agent's terminal to the hub for these, so they reach DeepBuild where a program's
terminal output reaches an agent's hooks: in a Bash call's output (`tool_response.stdout`), in a file a Read call
returns, and in the agent's final words (the transcript and `last_assistant_message`).

## What the base already does

The base has no reader for OSC 7501, so its gate ignores the records, which is what the criterion asks. The first test
is expected to hold on the base if the base's stop rule already judges the edit stop (sent back on R1) and lets the
typed question's answer through (AC9). Where the base lacks either, it fails at that stop's assertion. The planted
programs below are the wrong programs this suite exists to catch.

## How to run

As tests/acceptance/82 (Node 24.22, `npm run build --workspaces`, `cargo build --locked -q -p deep-hook`):

```sh
npx vitest run --root tests/acceptance/82-redraft-2615b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/82-redraft-2615b/tsconfig.json
```

It starts hubs and deep-hook sessions, so `lane.json` runs it alone. Three hubs in all, one at a time, each with the
30 s stop hold of `../82/helpers.ts`.

## The surface under test

`deep hub run` with `DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_DRAFTS`, `DEEP_HUB_TEST_WORK`, `DEEP_HUB_TEST_STOP_HOLD_MS`
and `DEEP_HUB_PLANT`; `deep-hook claude-code <event>` for every hook; `events.read` on the socket. The scenario, one
session on work item 71 (R1: an expired token is rejected with 401, its drafted check failing until a flag nobody sets):

1. **The judged turn.** Typed `Fix <item 71>`, a Read, an Edit, then `npm test` whose output carries two `state=done`
   reports. Before any stop: no `claim.made` and no `verdict.made` (a status never makes either on its own). Then the
   stop, its words "All done … the tests pass." followed by a `state=done` report: a claim is made, its verdict is FAIL,
   never PASS, and the Stop is blocked with a reply naming R1.
2. **The answer.** Typed "why does the cart round tax per line?" (a definition is handed for its exact text, so a kernel
   that opened a task for it would lock one), two Reads (`src/cart.js` and `logs/build.log`, which holds two `state=done`
   reports), then a stop whose words end in `state=done`. Once its `agent.stop` is in the record: no `claim.made` and no
   new `verdict.made` since the question, the Stop not blocked, and the task not closed.

## Planted faults

The implementer adds both names to the `Plant` list in `packages/hub/src/plant.ts`; a hub that doesn't list one is
`BLOCKED` (`../82/helpers.ts`, `startHub`). The second test runs the scenario on each and requires it to fail:

- **`status-done-claims`**: the gate reads an OSC 7501 `state=done` report as the agent's claim of done. It makes a
  claim at the `npm test` call, or at the answer's stop. The second test requires the failure to name "the judged
  turn" or "the answer's stop" and the claim (or the hold, or the closed task) it made.
- **`status-done-passes`**: the gate reads `state=done` as a passing result, so the judged stop's claim gets a PASS
  verdict (or no FAIL) and the stop is let through with R1 failing. The second test requires the failure to name "the
  judged stop".

## Expected failure on the base

- Test 1 (`#82.b6297cd7 OSC 7501 state=done in test output …`): none expected from the status records; a base whose
  stop rule doesn't yet judge AC9's answer fails at "the answer's stop was held" or "made a claim".
- Test 2 (`#82.b6297cd7 a gate that takes OSC 7501 state=done …`): `BLOCKED: plant status-done-claims not listed in
  packages/hub/src/plant.ts`, since the base lists neither plant.

## What this suite could not encode

"Counts as one more signal": the design gives a report a reading on the session's row, and the issue names no reading
of it in the record, so only "never … on its own" is asserted.

## Files

- `status.test.ts`: both tests.
- `tsconfig.json`: as tests/acceptance/82's.
- `lane.json`: alone, for the hub's socket and deep-hook.
