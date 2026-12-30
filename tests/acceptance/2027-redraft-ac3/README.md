# Blind redraft ac3 of #2027: ten asks answered in turn by click and by the Next ask key

Written blind at base commit `d9bef6de06` (main, "Merge pull request #6517"), before any implementation of #2027 was read.
This job saw the issue, the design and that base only: no implementation branch, diff or other draft of this test. The
first draft's test was described to it in the brief, with the dispute; it was not read. The implementer doesn't edit these
files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

## What was read

- Issue #2027's body; `node scripts/design-section.mjs --issue 2027 --all`, above all the rows "Clicks on the question
  card" and "Answers from the terminal", and the Needs-you view.
- At the base: `crates/deep-app/src/{card,arming,question,trusted_input}.rs`, `crates/deep-app/src/actions.json` (Next
  ask is `cmd-j`), `crates/deep-app/copy/en.json` (`arming.hold_still`), `crates/deep-app/Cargo.toml` (`test-confirm`),
  `crates/deep-replica/src/drive/{mod,hubcopy}.rs` (`act` click and drag, `stored`, `wait_for`, `launch.size`).
- The suites `1461` (its `Replica` and builds, used by import), `1462` (its README's Pinned 9 and fixture shape), `2354`,
  `4438-redraft-ac4` and `1454-redraft-5595a`, for their conventions.

## The reading of the dispute

The design's row "Clicks on the question card" says hardware input answers the card, and "any other input, a synthetic
event or an accessibility action, answers the card only after the OS confirms you, as a CLI answer does". At the base the
card judges a press as hardware only by `trusted_input::delivered` (read by `edge` in `card.rs`), which no replica `act`
satisfies, `source: "hid"` included (that flag feeds `input_from_hardware`, which the card doesn't read). So a replica
click is held for your confirmation, and in a build without a stand-in for the OS prompt it can never answer. This test
uses the base's stand-in, as #1462, #2354 and #1461 do: `deep-drive` built with `deep-app/test-confirm`, started with
`DEEP_APP_TEST_CONFIRM` naming a file that holds `confirmed` (both through `../1461/helpers.ts`). With that, a click on an
armed card answers once the confirmation returns, and an early click still writes nothing, since the card refuses it
before any prompt.

## Criterion, test and twin

| Criterion | Test | Twin (`twins.json`) | What the twin plants |
|---|---|---|---|
| `#2027.1b44116e`, its answered-in-turn half: ten fixture asks answered in turn by click and by the key that walks to the next ask; a click before a card arms writes nothing and shows the hold-still note; a presented card never moves while its view is open; no answer lands on a card the pointer wasn't on at mouse-down | `answers.test.ts` | `early-click-answers` | `arming.rs` takes a press on any shown card, armed or not: a click before the card arms goes to the OS prompt and answers, and no hold-still note shows |

The planted-view half of the criterion (a view that draws its own answer button or moves a presented card failing the
headless check) is not this draft's.

## What the test does

The replica launches on `fixtures/ten-asks.events.jsonl` (ten sessions, one open two-option choice each, oldest first) at
the reference window, 1512 × 982. It opens the oldest ask's page, then for each presented card in turn:

1. reads the card's bounds; a click on its second option before it arms must show the note `arming.hold_still` names in
   `en.json` ("Hold still") on the card, and once it arms the record holds no answer for it;
2. a press that goes down on the list and up on the card's first option writes no answer and leaves the page where it was;
3. a click on the armed card's first option answers it: the card reads `answered`, and the record (`stored`) holds exactly
   one `ask.answered` for each card clicked so far, with the option clicked, and none for any other ask;
4. the card's bounds never change across those readings; then the Next ask key from `actions.json` walks to the next ask,
   which must be the page of a fixture ask not yet answered.

## Surfaces

All are at the base: `deep-drive`'s `launch` (`fixture`, `center`, `size`), `open`, `act` click, drag (`to`) and press,
`wait_for` on a node's value, `see` (address, snapshot) and `stored`; the card's `question-card` node and its values
`presented`, `armed`, `answered`; `card-option:<id>`; the list's node `list`; `test-confirm` and `DEEP_APP_TEST_CONFIRM`.
What the implementation must provide is the behavior the issue names: the Next ask key walking from an answered card to
the next open ask's page, and the card holding its place through all of it.

## How to run

macOS, Node 24.22, cargo on `PATH`:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2027-redraft-ac3 --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/2027-redraft-ac3/tsconfig.json
```

The test builds `deep-drive` with `deep-app/test-confirm` itself through `../1461/helpers.ts`, so a twin's source is the
one it runs. Homes are temp folders under `/tmp`; processes are stopped by their own PID. `lane.json` runs it alone.
Vitest writes `node_modules/` under `--root`; delete it before committing.
