# #301 blind acceptance suite: input goes elsewhere

Written before the change, from the issue, the design and the base commit ee0281f002 only.

## What was read

- The issue with its comments (`gh issue view 301`), including the owner's decision of 2026-12-29: these entries are written with no new gesture, each with the serial of the press it ends; cause 1 is focus or the window, cause 2 the card or an ask; nothing is written when nothing is held.
- The design: the sections `node scripts/design-section.mjs --issue 301` prints, and AGENTS.md.
- At the base commit, for surfaces and conventions: the suites 291, 291-redraft-6075, 308, 327, 400 and 543; `crates/deep-show/src` (scenario calls, card, ask, window reports, looks, actions); `crates/deep-canvas-input/src` (the session, the kit's input part); `crates/deep-input/src/main.rs`; `crates/deep-logic/src/track.rs`; `scripts/proof-change.mjs`.
- Not read: any other branch, worktree, PR, diff or note about the change.

## Criteria to tests

| Criterion | Test | Expected | Wrong programs |
|---|---|---|---|
| AC1 #301.a27afd40 | `ac01-card.test.ts` | lock at step 50, fire held from 200, card at 300: one release of fire with its press's serial and one lock end of cause 2, both at step 300; fire let go at 350 and the card closed at 400 write nothing | `router_waits_for_next_input`, `router_releases_again_on_return` |
| AC2 #301.1feb8e3e | `ac02-focus-window.test.ts`, first test | the same with cause 1 for a press in the second panel and for the window deactivating | `input_release_without_press` |
| AC2, the issue's suggested case | `ac02-focus-window.test.ts`, second test | focus and the window leave at step 300, in both orders; focus returns at 400, fire's key-up arrives at 420; the track, read before another key press, holds one release and one cause 1 lock end | `router_ends_each_notice` |
| AC3 #301.e1f9068f | `ac03-ask.test.ts` | an ask at step 500, the agent's next call at 520, fire let go at 550: the release and a cause 2 lock end at step 500; an ask with nothing held leaves the track empty | `router_ends_at_next_agent_call` |
| AC4 #301.516def6d | `ac04-replay.test.ts` | the card, focus, window and ask fixtures each write both entries at their step and give one track hash at 30, 60 and 120 frames a second | `router_ends_held_at_next_frame` |
| AC5 #301.e262ed71 | `ac05-slider-card.test.ts` | a slider drag from 0.2 stands at 0.5 when the card presents at step 300: one entry ending at step 300 with its press's serial, 0.5 still read at step 420 after motion at 350 and the release at 400, one hash at three rates | `drag_runs_on_after_input_leaves` |
| AC6 #301.67b17996 | `ac06-slider-window.test.ts` | the same with the window losing activation | `drag_runs_on_after_input_leaves` |
| AC7 #301.b2b0cc01 | `ac07-esc-drag.test.ts` | a drag from 0.2 to 0.7, Esc at step 300: 0.2 is read afterwards, one entry, its last sample 0.2 at step 300, the 0.7 sample kept | the criterion names none; the merge base, which reads the later motion's value, is its wrong program |

## Names the program must take

None of these exists at the base.

| Name | Passed as | Wrong behavior | Failure text the test wants |
|---|---|---|---|
| `router_waits_for_next_input` | the scenario's `planted` | writes the release and the lock end when input next reaches the piece, at the return (step 400), not at the key-up the card covers at 350 | `fire's release lands at step 400, not step 300` and `the lock end lands at step 400, not step 300`, each with the entry |
| `router_releases_again_on_return` | the scenario's `planted` | right at step 300, then releases fire once more at the return, step 400 | `fire's release is written 2 times, not once`, with both entries |
| `router_ends_each_notice` | the scenario's `planted` | ends what is held at each notification, doubling the release or the lock end | `is written 2 times, not once`, with the entries, in both orders |
| `router_ends_at_next_agent_call` | the scenario's `planted` | on an ask, stamps the entries at the agent's next call, the `messages` call at step 520 | `fire's release lands at step 520, not step 500` |
| `router_ends_held_at_next_frame` | the scenario's `planted` | stamps the entries at the display's next vsync | the hashes at 30 and 120 differ, with the entry at each rate |
| `input_release_without_press` | `deep-show run --planted` | the kit's actions fixture writes a release for an action no press holds | exit 2, `seal_refused`, `control@1`, `actions`, rule `input`, and the word `release` |
| `drag_runs_on_after_input_leaves` | a `deep-input input` line's `planted` | ignores input leaving, so later motion and the release extend the entry | `gain's entry runs to step 400, not step 300`, with the entry |

One new operation is needed on a `deep-input input` line: `{"op": "input_leaves", "cause": "card" | "window", "t": <flicks>}`, which tells the session that input went elsewhere at `t`. Where the program refuses the operation (`path` is `op`), an unplanted run replays the same gestures without it, so the base fails on the criterion, an entry that runs to step 400, and not on the missing name.

## Fixtures

`fixtures.ts` has the piece `held`, whose actions `crouch` (0) and `fire` (1) carry `release` and whose look has `lock_end`, with a logic item that keeps the last lock end's cause, the count of lock ends and which actions are held; and the board `gain`, a slider from 0.2 over a 200 px track. `play.ts` plays the gestures and judges the tracks. AC4 to AC7 put each gesture 0.37 of a step after its step, between two frames.

## Assumed

- "The card presenting at step 300" is the scenario card's `at`, the time the base stamps the lock's release with, not the first vsync after it.
- The scenario's `ask` call stands for an ask an agent opens. The base has no other call that opens one.
- A lock end is an entry whose value has the key `lock_end`. Its written value for causes 1 and 2 is not pinned; the cause is read from the logic's read region, tag 4.
- The slider criteria run in the input module's session, since the headless app has no slider drag at the base. Whether the app's real card and window reach that session is not tested here, nor are `turn`, `drag_along` and `point` drags.
- An ended drag's end is the later of its entry's time and its last sample's.

## Open questions

- The lock end's serial. AC1 says each entry carries fire's press serial; the scope and the owner's decision say the serial of the press it ends, which for the lock is the click that took it. The tests take either and refuse any other serial or none.
- AC6's "with its own cause". Neither the issue nor the design says where an ended slider entry shows its cause, so no test reads it.

## How to run

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/301 --no-file-parallelism --testTimeout=600000 --hookTimeout=3600000
```

## The base run

NOT RUN. Nothing was built, typechecked, linted or run. Expected on ee0281f002, from reading: AC1 to AC4 fail with no lock end written and fire released late; AC5 and AC6 fail with an entry that runs to step 400; AC7 fails reading a value other than 0.2.
