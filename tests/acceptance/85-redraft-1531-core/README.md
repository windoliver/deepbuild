# Acceptance tests for #85, redrafted after #1531: shared tasks, the offline wait, the automatic continue and the chat-app task

Written blind, from issue #85's and issue #1531's bodies (no comments), the design sections "An ask, and your answer
getting back" (with "Tasks close themselves." and "A network you must reconnect is found by trying it."), "How it
installs" and "States people see", and base commit `5aee25592`: the asks core in `packages/asks/` and
`tests/acceptance/85/{helpers,data,scenarios,plants}.ts`, read only to learn how to drive the core in-process.

The network criterion reads as the owner's ruling of 2026-11-30 has it now that #1531 landed: an offline Mac (a stop
the record shows as a server error, with the API host unreachable) raises no ask, and waits, with no ask and no
continue, until a network try of the same host made since the stop succeeds; then it continues once.

## Replaces

This folder replaces `tests/acceptance/85/shared.test.ts` and `tests/acceptance/85/plants.test.ts`.

## Criteria, tests and wrong programs

Every test is in `core.test.ts` and runs the real asks core in-process on a SQLite record and the virtual clock. Each
test runs its criterion's scenario on the real core, then on an in-process wrong program, and asserts that the wrong
program fails at the assertion naming what the criterion names. Each criterion also has a line twin in `twins/`,
listed in `twins.json`, which the before lane lays over the change.

| ID | Criterion | Test | In-process wrong program, and where it fails | Line twin |
|---|---|---|---|---|
| `#85.828d7241` | A revoked sign-in that stopped five sessions shows as one task and resumes all five after `/login` | `#85.828d7241 a revoked sign-in ...` | `taskPerSession` (85/plants.ts): "share one task" | `task-per-session`: a stop's task never joins the open one of its block |
| `#85.0fa0b6d4` | Sessions stopped by a network you must reconnect share one task and resume within 30 s ... (as ruled: no task, no ask, one continue after a try since the stop succeeds) | `#85.0fa0b6d4 sessions stopped with the API host unreachable ...` | core plant `offline-spends-attempts`: "an offline Mac gets no continue while it waits" | `offline-continues-at-once`: an offline stop continues at once; `try-before-stop-counts`: a success from before the stop ends the wait |
| `#85.243cc63a` | Sessions stopped by a spend limit share one task and resume within 30 s of its check passing | `#85.243cc63a sessions stopped by a spend limit ...` | `taskPerSession`: "share one task" | `task-per-session` |
| `#85.0840911e` | A dropped connection resumes once by itself | `#85.0840911e a dropped connection resumes once ...` | `continuesTwice`: "no second automatic continue" | `continues-twice`: the per-session count is ignored |
| `#85.65bcfca8` | A refusal stop gets no automatic continue, and a stop whose last message only says "usage limit reached" is sent back like any other | `#85.65bcfca8 a refusal gets no automatic continue ...` | `continuesAfterRefusal`: "gets no automatic continue" | `continues-refusal`: a refusal continues as a transient |
| `#85.d96aabec` | A dropped-connection stop that reaches the hub 9 hours after its stamp starts no automatic continue | `#85.d96aabec a dropped-connection stop reaching the hub 9 hours ...` | `keyedOnCause`: "9 hours old by its stamp ... starts no automatic continue" | `continues-old-stops`: the 10-minute age is ignored |
| `#85.348d7b85` | A dropped-connection stop followed within its 10 minutes by a prompt you typed, or by a newer stop of the same session, starts no automatic continue from it | `#85.348d7b85 a dropped-connection stop followed by a prompt ...` | `continuesAfterTyped`: "followed by a prompt you typed, starts no automatic continue" | `ignores-typed-prompt`: a prompt you typed never counts |
| `#85.e12ca936` | After you post a test question, the task closes from the thread without you typing, and a missing or wrong bot reply sends the claim back with the thread link | `#85.e12ca936 the test-question task closes from the thread ...` | `closesOnAnyReply`: "the bot replied wrong" | `closes-on-any-reply`: the thread check closes on any bot reply |

## How to run

```sh
npm ci && npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/85-redraft-1531-core
node node_modules/typescript/bin/tsc -p tests/acceptance/85-redraft-1531-core/tsconfig.json
```

The tests are in-process and fast, so the folder has no `lane.json`.
