# #85, redrafted after #1531: the asks core's shared tasks, continues, offline wait and chat-app task

Blind redraft of eight #85 criteria, written from #85's and #1531's bodies, the design sections "An ask, and your answer
getting back", "How it installs" and "States people see", and the base commit 5aee25592. #85's network criterion reads
by the owner's ruling of 2026-11-30: an offline Mac (a stop the record shows as a server error with the API host
unreachable, `timed_out` owned by you) raises no ask and waits, with no ask and no continue, until a try of that host
made since the stop succeeds; then it continues once.

Replaces `tests/acceptance/85/shared.test.ts` and `tests/acceptance/85/plants.test.ts`.

The tests run in-process against the real asks core and record, through `../85/helpers.ts` and `../85/scenarios.ts`.
The offline tests reopen the asks core on the same record with a network check (`network.ts`), since #85's world
opens it with none. Every wrong program is a line twin under `twins/`, listed in `twins.json`.

| Criterion | Test | Wrong program (twin) | Fails at |
| --- | --- | --- | --- |
| `#85.828d7241` revoked sign-in, five sessions, one task | `shared.test.ts` sign-in | `task-per-session`: a stop's task never joins the open task of its block | "share one task, open in your inbox" |
| `#85.0fa0b6d4` network you must reconnect (offline rule) | `offline.test.ts` waits | `offline-raises-task`: an offline stop raises the block's task | "an offline Mac raises no ask" |
| | | `offline-continues-at-once`: an offline stop continues at once | "no session continues" |
| | | `offline-row-shows-timed-out`: the row shows `timed_out`, not offline | "row reads that the Mac is offline" |
| | `offline.test.ts` continues once | `try-before-stop-resumes`: any successful try, even one from before the stop, resumes | "a try that started before the stops ... resumes no session" |
| `#85.243cc63a` spend limit, one task, resume within 30 s | `shared.test.ts` spend limit | `task-per-session` | "share one task, open in your inbox" |
| `#85.0840911e` dropped connection resumes once | `continue.test.ts` dropped | `continues-twice`: the count since a normal turn end is ignored for `timed_out` | "no second automatic continue" |
| `#85.65bcfca8` refusal gets no continue; "usage limit reached" sent back | `continue.test.ts` refusal | `continues-refusal`: a refusal continues as a transient does | "the refusal ... gets no automatic continue" |
| `#85.d96aabec` stop 9 hours late starts no continue | `continue.test.ts` late stop | `continues-old-stops`: the 10-minute window is 1,000 minutes | "9 hours old ... starts no automatic continue" |
| `#85.348d7b85` typed prompt or newer stop within 10 minutes | `continue.test.ts` typed or newer | `continues-past-typed-prompt`: a prompt typed since is ignored | "followed by a prompt you typed" |
| | | `keeps-first-stop`: a newer stop never replaces the session's first | "followed by a newer stop" |
| `#85.e12ca936` chat-app task closes from the thread, send-back with link | `thread.test.ts` | `closes-on-post`: the task closes on your post, with no reply | "the bot has not replied: task ... stays open" |
| | | `send-back-without-link`: the send-back carries no link | "the send-back carries the thread link" |

Not covered by a twin: the "usage limit reached" half of `#85.65bcfca8` (the adapter's cause mapping) is asserted in
the same test but no twin plants it.

## Run

```
node node_modules/vitest/vitest.mjs run tests/acceptance/85-redraft-1531-core-b/
```

Fast in-process tests on a virtual clock; no `lane.json`.
