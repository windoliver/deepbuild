# Acceptance tests for #1844: an answered card says Answered only once the hub took it, and offers no Undo the hub can't do

Written first and blind, at base commit `f982cff48a` (main, Merge pull request #5180), from issue #1844 (its problem,
Scope, three acceptance criteria and Proof; it has no comments), the design and the base, before any implementation. The
implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). `TASTE.json` is the one file here a person's call changes.

## What was read

- Issue #1844, and #1806, #1101, #1807 and #4438 (closed) for context only.
- `node scripts/design-section.mjs --issue 1844`: Question card; An ask, and your answer getting back ("After you answer").
- `docs/adr/0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md`; `AGENTS.md`.
- At the base: `crates/deep-app/src/{answer.rs,card.rs,card/refusal.rs,question.rs,question/closed.rs,device.rs,plain.rs}`,
  `crates/deep-app/copy/en.json` (`question.answered`, `card.not_sent_because`); `packages/hub/src/{human-answers.ts,
  trusted-actions.ts,trusted.ts,server.ts}` (`ask.answer`, `ask.undo`, the signature's ten minutes, `DEEP_HUB_TEST_CLOCK`);
  the suites `1806` (its `helpers.ts` is imported: `world`, `App`, the builds; `probe.swift` is its reader), `1807`, `1101`
  and `4438` for how cards, receipts, refusals and Undo are driven.

## How to run

With Node 24.22 and cargo (1.99.1) first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS,
in a logged-in, unlocked session whose test runner has Accessibility (and Screen Recording, for `shown.test.ts`):

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1844 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1844/tsconfig.json
rm -rf tests/acceptance/1844/node_modules/.vite
```

- **Builds.** `tests/acceptance/1806/helpers.ts` builds `deep-hook`, and `deep-app` with `env-plants,test-confirm,test-secrets`,
  in one `scripts/throttle.mjs build` grant, and copies `deep-app` out of the target; `CARGO_TARGET_DIR` is honored. This
  folder's `watch.swift` is compiled with `swiftc` into `$TMPDIR/da1844-bin-<uid>-<8 hex of the checkout's path>/`.
- **Folders and processes.** Every HOME is a temp folder (#16's `makeHome`); nothing touches the real `~/.deepbuild`,
  `~/.claude` or Keychain. Only what a test started is stopped, by PID. No network, no model. `DA1844_SCREENS=<dir>` keeps
  the pictures of `shown.test.ts`.
- **Lanes.** `lane.json`: alone, since the real window shares the screen; `shown.test.ts` slow.

## The surfaces

The real `deep-app` on a real hub in a temp home, launched, driven and read as #1806's suite does (`App.launch`, `deep open
ask/<ULID>`, the card `question-card` with its value `presented`, `armed` or `answered`, options `card-option:<id>`,
presses through the Accessibility API, the record read beside it). Two worlds:

- **A hub that takes answers**: #1806's `world` with two open choice asks, "Which store keeps the release notes?" (answered
  here) and "Which store keeps the search index?", each `SQLite` or `Plain files`.
- **A hub that refuses the answer**: the same world, its hub started on a clock 11 minutes behind the app's
  (`DEEP_HUB_TEST_CLOCK`), so the real hub refuses the app's signed `ask.answer` by its own rule (signed more than 10
  minutes from its now) and the ask stays open. Between the app and the hub a socket (its path in `config.json`'s
  `hub.address`, as #1806's AC7 does) passes every byte unchanged, but holds the app's `ask.answer` 4 s on its way, so the
  card can be read while the answer is out, and notes the hub's reply.

`watch.swift` reads the ask's page node (`ask/<ULID>`) and its `question-card` every 20 ms from outside the app, as an
assistive client does, and keeps each change with its time and the time of the read before it.

### What the implementation must provide

1. **Plants**, each an app plant selected by `DEEP_HUB_PLANT=<name>` and read through `deep_app::plain::planted` in the
   `env-plants` build. Neither exists on the base; that's expected. Each plant's test first holds the clean run to the same
   judge, so a program that already fails can't make its plant look caught.

   | Plant | Criterion | The wrong program | Must fail naming |
   |---|---|---|---|
   | `refused-keeps-answered` | AC1 | after the hub refuses the answer, the card keeps its receipt reading "Answered: …" | the ask |
   | `undo-presents-closed-ask` | AC2 | a plain answer's receipt draws Undo, and Undo presents the closed ask's card again, sending nothing (the base's behaviour) | the ask |

2. **AC1**: after a refusal, the hub's reason as the hub worded it (its message from after `<ask> stays open: ` to the end
   of that sentence) is a string on the ask's page. No fixture or env var beyond the base's is needed.
3. **AC3**: one run of `shown.test.ts` writes `receipt-after-answer.png`, `card-after-refused-send.png` and `run.json`; the
   taste call goes in `TASTE.json` (`verdict`: `looks_right` or `looks_wrong`, with `files` naming exactly those files by
   SHA-256).

## Criterion to tests

IDs are `#1844.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).

| Criterion | ID | File | Test | Planted twin |
|---|---|---|---|---|
| AC1 refused: never "Answered", says why, presented again unarmed | `#1844.9469992e` | `refused.test.ts` | `with the hub refusing the answer, the card never reads "Answered", says why and is presented again unarmed` | `a planted card that keeps "Answered" after the hub refused (refused-keeps-answered) fails, naming the ask` |
| AC2 no Undo the hub can't do | `#1844.f596c612` | `undo.test.ts` | `the receipt of a plain answer, which the hub can't undo, has no Undo control in the tree` | `a planted card whose Undo presents a closed ask again (undo-presents-closed-ask) fails, naming the ask` |
| AC3 Shown to you | `#1844.9a1336bf` | `shown.test.ts`, `TASTE.json` | `Shown to you: the real app's receipt after an answer and its card after a refused send, at the reference window, judged only by the recorded taste call` | none: INCONCLUSIVE until a call is recorded, never PASS |

No test passes when its surface is missing: a missing build, hub, window, page or control stops it `BLOCKED: …` or fails
naming what's missing. What each read on the base is in `BASE-FAILURE.txt`.

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **"The hub refusing the answer"** is a real refusal from the real hub, never one this suite writes: the hub's clock
   behind the app's by more than the signature's 10 minutes. The socket only delays the answer, as a slow link would;
   without the delay the base's "Answered" lasts one round trip and no outside reader could be sure to see it.
2. **"Never reads Answered"** is read as the card's words: the title, description and value of every node inside
   `question-card`, but not the card node's own value, which is its state (#1459; the design's states have no "sending").
   Read from the press until about 15 s after the hub's reply.
3. **"Says why"** is the hub's own reason on the ask's page (above, item 2). The base already prints the hub's whole
   message there after a refusal ("Your answer wasn't sent: … Answer again to send it.").
4. **"Presented again unarmed"**: the first read, at least 150 ms after the hub's reply, whose page holds the reason reads
   the card `presented`. If it reads `armed` and the read before it was more than 450 ms earlier, the card may have armed
   anew in the gap, so the test reads INCONCLUSIVE, never PASS.
5. **"An answer the hub can't undo"** is a plain answer to a choice ask, which the hub's `ask.undo` refuses ("didn't take
   its default … nothing to undo"). The receipt is read 1 s and 5 s after the answer, while ADR 0057 keeps it on the page
   with another ask open. A receipt missing then fails, naming it, and is no pass. Where an Undo control is found, it is
   pressed, and a card presented again while `deep inbox` doesn't list the ask is named as presenting a closed ask again.
6. **AC3's pictures** are two, at the reference window (1512 × 982), light appearance; the issue names no theme.
   "Attached to the PR and shown to you in the session" no test can see.

## Conflicts with the base's settled rules, and the reading chosen

1. **ADR 0057's last bullet** says Undo inside the 10 s drops the timer "whether it opens the ask again in the record (a
   held yes) or only takes the card's receipt back (a plain answer)". AC2 removes the plain answer's Undo, so that half no
   longer happens. Reading chosen: the issue's; ADR 0057 needs that bullet amended, which is the implementer's (or the
   owner's) to write. The receipt keeping its page 10 s is unchanged and is what AC2 reads.
2. **#4438's reading of a plain answer's Undo.** The owner's ruling on #4438 (Dec 7) kept the hub's `ask.undo` for a
   default or a held yes only, and that issue's model (`formal/tla-ux/AnswerAndUndoFlow.tla`) treats a plain answer's
   card-only Undo as correct. Under AC2 that card-only Undo is the wrong program (`undo-presents-closed-ask`). Reading
   chosen: the issue's, on the hub's contract as the owner kept it; no Undo on a plain answer, and ⌘Z there does nothing
   (not tested here, as no criterion names ⌘Z). The model is the implementer's to bring in line.
3. **#1806's AC7** covers an answer that never reached the hub, and reads "wasn't sent … can be sent again". A refusal is
   an answer that did reach the hub, and the base gives it the same words. AC1 asks only for why and for the card
   presented again, so those words aren't judged here either way.
4. **The issue's problem says the receipt is gone within a tick** (`card.rs`, `tick`). On the base, ADR 0057 (#1843) already
   keeps it 10 s with another ask open and for good with none, so AC2 has a receipt to read on the base and fails on its
   Undo, not on a missing receipt.

## Scope the criteria don't cover

Undo reaching the hub for a default or a held step (#1806's AC1, #1101), whether and where the receipt stays (#1806,
#1807), ⌘Z, and the refusal's exact words.

## Files

`helpers.ts` (IDs, plants, the two worlds, the socket that holds the answer, the watch), `watch.swift` (the 20 ms reader),
`refused.test.ts` (AC1), `undo.test.ts` (AC2), `shown.test.ts` (AC3), `TASTE.json`, `lane.json`, `tsconfig.json`,
`BASE-FAILURE.txt`.
