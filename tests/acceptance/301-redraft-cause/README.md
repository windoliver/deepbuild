# #301 blind redraft: an ended drag's entry names what ended it

Written before the change, from the issue, the design and the base commit 0d3a703fb2 only. It covers the words "with its own cause" in the sixth criterion; the rest of that criterion is in `tests/acceptance/301/ac06-slider-window.test.ts`.

## What was read

- The issue with its comments (`gh issue view 301`), including the owner's decision of 2026-12-30, [the ruling](https://github.com/windoliver/deepbuild/issues/301#issuecomment-8231411630) that sets the field and its values.
- The design: the sections `node scripts/design-section.mjs --issue 301` prints, and AGENTS.md.
- At the base commit, for surfaces and conventions: the suite 301, ADR 0180, `crates/deep-input/src/main.rs`, `crates/deep-canvas-input/src/session.rs`, `session/leaves.rs` and `track.rs`, `scripts/proof-runs.mjs`, `scripts/lanes-lists.mjs`, and the `lane.json` and `twins.json` files of a few other suites.
- Not read: any other branch, worktree, PR, diff or note about the change.

## The criterion

#301.67b17996: "The window losing activation gives the same, with its own cause".

| | |
|---|---|
| Surface | a `deep-input input` line whose `input_leaves` operation takes `cause: "window"` or `cause: "card"`; the answer's `track` and `hash` |
| Expected | a slider drag pressed at step 240 and left at step 300 is one entry with `ended: "focus"` for the window and `ended: "card"` for the card, at 30, 60 and 120 frames a second; one hash a cause, and the two causes' hashes differ; a drag you let go at step 400 and one Esc ends at step 300 have no `ended` field, a null included |
| Wrong programs | the merge base, whose entries have no `ended` field; `drag_names_card_as_window_leaves` |

One test, `ac06-ended-cause.test.ts`, holds all of it. The drags you end yourself are in the same test since they pass on the base alone. The checks on what input left come first, so the base fails on the missing field and never reaches the planted run.

## Name the program must take

It doesn't exist at the base.

| Name | Passed as | Wrong behavior | Failure text the test wants |
|---|---|---|---|
| `drag_names_card_as_window_leaves` | a `deep-input input` line's `planted` | on `input_leaves` with `cause: "window"` the drag ends as it should, but its entry says `ended: "card"` | `the entry says ended "card", not ended "focus": the entry {control: gain, `, then the entry's time, value and serial |

## Assumed

- The operations `card` and `window` stand for the four causes, as the ruling names them. A focus move and an ask have no operation of their own on this line.
- The suite reads the input module's session, as the ruling says a test can. It doesn't show that the app's own window or card reaches it.
- Not tested here: the hash of a track saved before the change, held actions' releases, lock ends, and `turn`, `drag_along` and `point` drags.

## How to run

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/301-redraft-cause --no-file-parallelism --testTimeout=600000 --hookTimeout=3600000
```

## The base run

NOT RUN. Nothing was built, typechecked, linted or run. Expected on 0d3a703fb2, from reading: the test fails on `the drags that input left`, with `the entry says no ended field, not ended "focus"` at three rates, the same for `"card"`, and the two causes' hashes the same.
