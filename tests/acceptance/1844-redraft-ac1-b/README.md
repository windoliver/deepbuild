# Blind redraft of #1844 AC1: a refused answer never reads "Answered", says why in the hub's words, and is presented again unarmed

Written blind at base `16157953f7` (main's `f982cff48a` plus the first blind suite `tests/acceptance/1844/` and its
base-run record), from issue #1844, the design and the base, before any implementation. The implementing agent does not
edit these files (AGENTS.md, Proof). This folder replaces the first draft's `refused.test.ts` for AC1 only; its
`undo.test.ts` (AC2) and `shown.test.ts` (AC3) stay where they are.

The criterion, AC1 `#1844.9469992e`:

> With the hub refusing the answer, the card never reads "Answered": it says why and is presented again unarmed. A
> planted card that keeps "Answered" fails, naming the ask

## Why a redraft

The first draft is disputed on two points of the base:

1. Its `hubsRefusal` takes the refusal's words from the reply's `error.message`. The hub writes a refusal's words as
   `remediation` (`packages/hub/src/wire.ts`, `refusal` and `refusedLine`), so its `why` is the empty string, every page
   includes it, and "says why" never checks anything.
2. Its watcher keeps only readings that changed and judges the first one at least 150 ms after the hub's reply. A card
   that draws the refusal, presented and unarmed, sooner than that leaves no changed reading in the window, so the first
   one judged is the card arming 500 ms later (`arm_after`), and a right program fails.

## How this draft avoids them

1. **The hub's own words.** `theHubsRefusal` reads the reply's `error.remediation`, whitespace collapsed, and its reason
   sentence: after `<ask> stays open: ` to the end of that sentence. For this world's refusal that is the signature's
   `at` not holding, "it was signed at <ms>, more than 10 minutes from now" (`packages/hub/src/trusted-actions.ts` and
   `trusted.ts`). A refusal with no words there stops the test `BLOCKED`, never a pass. The card says why when its own
   words hold the reason sentence; the whole remediation holds it too, so either form passes. The reason carries the
   signature's millisecond stamp, so no card could hold it before the hub's reply.
2. **No window, and no torn reading.** The card is judged at the first reading whose words hold the reason, whenever it
   comes after the press; nothing is cut at 150 ms or any other time. `watch.swift` streams each changed reading as it
   reads it and reads the card's state before and after its words: a reading whose state changed between the two is
   dropped, so a frame that drew the reason and the new state at once is never judged half old. That reading must read
   `presented`. Only when it reads `armed` and the read before it began more than 450 ms earlier, time enough for a card
   presented again to arm in between, is the test INCONCLUSIVE; otherwise a state other than `presented` fails.

## What was read

- Issue #1844 (body; it has no comments); `node scripts/design-section.mjs --issue 1844`: "Question card" (arming,
  `arm_after` 500 ms, each re-arm returns the card to presented and restarts the interval) and "An ask, and your answer
  getting back" ("After you answer"); `docs/adr/0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md`;
  `AGENTS.md`.
- The first draft: `tests/acceptance/1844/` (`README.md`, `helpers.ts`, `refused.test.ts`, `watch.swift`, `lane.json`,
  `BASE-FAILURE.txt`); `tests/acceptance/1806/` (`helpers.ts`, `unsent.test.ts`, `lane.json`); `tests/acceptance/16/helpers.ts`.
- At the base: `packages/hub/src/wire.ts` (`refusal`, `refusedLine`), `trusted-actions.ts` (`trusted`), `trusted.ts`
  (`verify`, the 10 minutes), `server.ts` (the test clock, the refused reply line); `crates/deep-app/src/answer.rs`
  (`signed`), `device.rs` (`sign`), `hub.rs` (`call`, `HubError::Refused`), `card.rs` (the send and `not_sent`),
  `card/refusal.rs` (`why`), `card/page_card.rs` (`card-failed` inside `question-card`), `question/closed.rs`
  (`not_sent`), `views.rs` (the page node `ask/<ULID>`), `copy/en.json` (`question.answered`, `card.not_sent`,
  `card.not_sent_because`).

## The surface

The real `deep-app` on a real hub in a temp home, driven as #1806's suite does, through the first draft's helpers,
imported unchanged from `../1844/helpers.ts`: `worldWhoseHubRefusesTheAppsAnswers` (#1806's world, two open choice asks,
its hub's clock 11 minutes behind the app's, so the real hub refuses the app's signed `ask.answer` by its own rule and
the ask stays open), `holdTheAnswerOnItsWay` (a socket at `hub.address` that passes every byte unchanged but holds the
first `ask.answer` 4 s, and notes the hub's reply), `App` (launch, `deep open ask/<ULID>`, armed, a press on
`card-option:files` through the Accessibility API). The hub's record is read beside it: an answer recorded for the ask
means the hub didn't refuse, which stops the test `BLOCKED`.

`watch.swift` here (not the first draft's) reads, every 20 ms from outside the app, the `question-card` inside the ask's
page node `ask/<ULID>` (another ask's card doesn't count), its state (the card node's own value) and its words (title,
description and value of every node inside it, not the card node's own value), and writes each changed reading as one
JSON line with its time and the time of the read before it. It is compiled with `swiftc` into
`$TMPDIR/da1844b-bin-<uid>-<8 hex of the checkout's path>/`.

The watch runs from before the press until 10 s after the hub's reply. "Answered" is `\bAnswered\b` in the card's words.

## Tests

| Criterion | ID | Test | What it checks |
|---|---|---|---|
| AC1 | `#1844.9469992e` | `with the hub refusing the answer, the card never reads "Answered", says why in the hub's words and is presented again unarmed when it says why` | no reading of the card's words holds "Answered"; one holds the refusal's reason sentence; the first that does reads `presented` |
| AC1 twin | `#1844.9469992e` | `a planted card that keeps "Answered" after the hub refused (refused-keeps-answered) fails, naming the ask` | the clean run passes first (a program that already fails can't make the plant look caught); the planted run then fails with a line that starts with the ask's handle and reads `read "Answered"` |

## What the implementer must add

- **The plant `refused-keeps-answered`**, the first draft's name, reused here: an app plant selected by
  `DEEP_HUB_PLANT=refused-keeps-answered` and read through `deep_app::plain::planted` in the `env-plants` build. The wrong
  program: after the hub refuses the answer, the card keeps its receipt reading "Answered: …". It doesn't exist on the
  base.
- **The card says why in the hub's words**: after a refusal, the refusal's `remediation` or its reason sentence is a
  string inside `question-card`. On the base the app reads the refusal's `message`, which the hub never writes, so the
  card says "Your answer wasn't sent: DeepBuild isn't reachable. Answer again to send it." (`card/refusal.rs`).
- No fixture or env var beyond the base's.

## Readings where the issue leaves a choice

1. **"The hub refusing the answer"** is the real hub's own refusal (the first draft's reading 1, kept): its clock behind
   the app's by more than the signature's 10 minutes. The socket only delays the answer, so the card can be read while
   the answer is out.
2. **"Never reads Answered"** is read on the card's words from the start of the watch, before the press, to 10 s after
   the hub's reply; the card node's own value is its state (#1459), not words.
3. **"It says why"** is read on the card (`question-card` on the ask's page), as the criterion's "it" is the card; the
   base draws its refusal line there (`card-failed`). The hub's own words, not a paraphrase.
4. **"Presented again unarmed"** is the card's state at the first reading that says why.

## How to run

With Node 24.22 and cargo (1.99.1) first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS,
in a logged-in, unlocked session whose test runner has Accessibility:

```sh
npm ci --ignore-scripts && npm run build --workspaces
CARGO_TARGET_DIR=<this checkout>/target node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1844-redraft-ac1-b --no-file-parallelism --reporter=verbose --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1844-redraft-ac1-b/tsconfig.json
rm -rf tests/acceptance/1844-redraft-ac1-b/node_modules/.vite
```

The builds are #1806's (`deep-hook`, and `deep-app` with `env-plants,test-confirm,test-secrets`, in one
`scripts/throttle.mjs build` grant). Every HOME is a temp folder; only what a test started is stopped, by PID. No
network, no model. `lane.json`: alone, since the real window shares the screen. `BASE-RUN.txt` is the run at the base:
BLOCKED, as the app sent no `ask.answer` after the press, so no criterion was read there.

## Files

`refused.test.ts` (the two tests and the judging), `helpers.ts` (the refusal's words, the watch), `watch.swift`,
`lane.json`, `tsconfig.json`, `BASE-RUN.txt`.
