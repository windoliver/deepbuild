# #85 blind redraft after #1531: the asks core's stops, shared tasks and thread task

Replaces `tests/acceptance/85/shared.test.ts` and `tests/acceptance/85/plants.test.ts`.

Drafted blind from #85's and #1531's bodies, the design sections "An ask, and your answer getting back" (with "Tasks
close themselves." and "A network you must reconnect is found by trying it."), "How it installs" and "States people
see", the base commit's `packages/asks/`, and `tests/acceptance/85/`'s `helpers.ts`, `data.ts`, `scenarios.ts` and
`plants.ts`, which these tests import and never edit.

#85's network criterion reads under the owner's ruling of 2026-11-30: #1531's offline rule replaces #85's shared network
task. An offline Mac (a stop the record shows as a server error, `timed_out`, with the API host unreachable, owner
`you`) raises no ask, and waits, with no ask and no continue, until a try of that host made since the stop succeeds;
then it continues once.

## Criteria, tests and wrong programs

Every test runs in-process against the real asks core on a real record in a temporary folder, on a virtual clock.

| Criterion | Test (file) | Wrong program, and the assertion it fails at |
| --- | --- | --- |
| `#85.828d7241` revoked sign-in, five sessions, one task | `stops.test.ts`, both `#85.828d7241` tests | `taskPerSession` (85/plants.ts): "the 5 sessions stopped by one cause share one task" |
| `#85.0fa0b6d4` network you must reconnect, under the ruling | `offline.test.ts`, both `#85.0fa0b6d4` tests | core plant `offline-spends-attempts`: "no continue while the API host is unreachable"; twin `offline-raises-task` (the network stop raises the shared task, as before the ruling): "the offline stops raise no ask"; twin `offline-takes-earlier-try` (a success from before the stop counts): "stop … waits: the only successful try was made before it" |
| `#85.243cc63a` spend limit, one task, resume within 30 s | `stops.test.ts`, both `#85.243cc63a` tests | `taskPerSession`: "the 5 sessions stopped by one cause share one task" |
| `#85.0840911e` dropped connection resumes once | `stops.test.ts`, both `#85.0840911e` tests | `continuesTwice` (85/plants.ts): "no second automatic continue; it resumes once" |
| `#85.65bcfca8` refusal, "usage limit reached" | `stops.test.ts`, both `#85.65bcfca8` tests | `continuesAfterRefusal` (85/plants.ts): "the refusal (stop …) gets no automatic continue" |
| `#85.d96aabec` stop 9 hours late from the spool | `stops.test.ts`, both `#85.d96aabec` tests | `keyedOnCause` (85/plants.ts): "… 9 hours old by its stamp when it reached the hub, starts no automatic continue" |
| `#85.348d7b85` typed prompt or newer stop within 10 minutes | `stops.test.ts`, both `#85.348d7b85` tests | `continuesAfterTyped` (85/plants.ts): "followed by a prompt you typed"; `continuesStopWithNewer` (wrong-cores.ts): "followed by a newer stop (…, a refusal), starts no automatic continue from it" |
| `#85.e12ca936` test question, thread closes the task | `thread.test.ts`, both `#85.e12ca936` tests | `closesOnAnyReply` (85/plants.ts): "the bot replied wrong: task … stays open"; `closesOnYourPost` (wrong-cores.ts): "you posted, and the bot has not replied: task … stays open"; `dropsThreadLink` (wrong-cores.ts): "the send-back carries the thread link" |

The plants are wrapped around the real core in the test that names them, and each is expected to reject at its
assertion. The two line twins in `twins/` are laid by the proof lane over `packages/asks/src/index.ts`; `twins.json`
names them under `#85.0fa0b6d4`, whose tests then fail at the assertions above.

`offline-world.ts` opens the core with its `network` option (a queue of tries of the API host) and its `plant` option,
which `85/helpers.ts`'s world doesn't pass.

## Running

```sh
npx vitest run tests/acceptance/85-redraft-1531-core-b/
```

Fast in-process tests on a virtual clock: no binary, no timing and no shared resource, so no `lane.json`.
