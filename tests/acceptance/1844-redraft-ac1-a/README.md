# Blind redraft of #1844's AC1: a refused answer never reads "Answered", says why and is presented again unarmed

Criterion `#1844.9469992e`, verbatim: "With the hub refusing the answer, the card never reads "Answered": it says why and is
presented again unarmed. A planted card that keeps "Answered" fails, naming the ask".

Written blind at `16157953f7` (main's `f982cff48a` plus the first blind suite `tests/acceptance/1844/` and its base-run
record), from issue #1844, the design and the base, with no implementation seen. It redrafts the first draft's
`refused.test.ts`, which is disputed on two points (below). The first draft stays as it is; this folder only imports its
helpers. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #1844 (no comments). `node scripts/design-section.mjs --issue 1844`: Question card (arming, `arm_after` 500 ms,
  each re-presentation restarts the interval), and An ask, and your answer getting back ("After you answer").
- `docs/adr/0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md`; `AGENTS.md`.
- The first draft: `tests/acceptance/1844/{README.md,helpers.ts,refused.test.ts,watch.swift,BASE-FAILURE.txt}`; the
  sibling suite `tests/acceptance/1806/` (`helpers.ts`, `unsent.test.ts`, `probe.swift`'s commands).
- At the base: `packages/hub/src/wire.ts` (`refusal`, `refusedLine`: a refusal's words are `remediation`, and the reply
  line carries no `message`), `packages/hub/src/trusted-actions.ts` and `trusted.ts` (the signature's 10 minutes, the
  refusal `<ask> stays open: the signature's at doesn't hold (…)`), `packages/hub/src/server.ts` (`DEEP_HUB_TEST_CLOCK`),
  `crates/deep-app/src/{answer.rs,device.rs,hub.rs,arming.rs,card.rs,card/refusal.rs,card/page_card.rs,question/closed.rs}`
  and `copy/en.json` (`question.answered`, `card.not_sent`, `card.not_sent_because`).

## How it runs

With Node 24.22 and cargo (1.99.1) first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS,
in a logged-in, unlocked session whose test runner has Accessibility:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1844-redraft-ac1-a --no-file-parallelism --reporter=verbose --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1844-redraft-ac1-a/tsconfig.json
rm -rf tests/acceptance/1844-redraft-ac1-a/node_modules/.vite
```

`lane.json`: alone, as the real window shares the screen. The builds are #1806's (`deep-hook`, and `deep-app` with
`env-plants,test-confirm,test-secrets`, in one `scripts/throttle.mjs build` grant; `CARGO_TARGET_DIR` is honored). This
folder's `watch.swift` is compiled with `swiftc` into `$TMPDIR/da1844r1a-bin-<uid>-<8 hex of the checkout's path>/`. Every
HOME is a temp folder; only processes the test started are stopped, by PID. No network, no model.

## The surface

The real `deep-app` on a real hub in a temp home, from the first draft's helpers: two open choice asks; the hub started
on a clock 11 minutes behind the app's, so the real hub refuses the app's signed `ask.answer` by its own rule (signed
more than 10 minutes from its now) and the ask stays open; between app and hub a socket that passes every byte but holds
the app's first `ask.answer` 4 s and notes the hub's reply. The app is driven as #1806's suite does (`deep open
ask/<ULID>`, wait for `question-card` to read `armed`, press `card-option:files` through the Accessibility API).

This folder's `watch.swift` reads, every 20 ms from outside the app, the `question-card` on the page `ask/<ULID>`: first
its words (the title and description of the card node, and the title, description and value of every node inside it),
then its value (its state). It keeps each read that differs from the one before, with the read's start, its end and the
start of the read before it.

## The tests

| Test | What it checks |
|---|---|
| `#1844.9469992e with the hub refusing the answer, the card never reads "Answered", says why in the hub's words and is presented again unarmed when it does` | From the press to about 15 s after the hub's reply: no read of the card's words holds "Answered"; some read holds the refusal's reason in the hub's words; the first read that holds it reads the card `presented`; the hub's record holds no answer to the ask |
| `#1844.9469992e a planted card that keeps "Answered" after the hub refused (refused-keeps-answered) fails, naming the ask` | The clean run passes first; then the planted app's run fails with a line that starts with the ask's handle and says the card still read "Answered" 2 s after the hub refused it |

The plant keeps the first draft's name, `refused-keeps-answered`, selected by `DEEP_HUB_PLANT` as there. The watch lasts
20 s from just before the press; a hub reply that leaves it less than 4 s to read the card after the refusal stops the
run `BLOCKED`, as do no `ask.answer` from the app, no reply, a reply that takes the answer, and a refusal with no
`remediation`. A clean run whose only finding is the read-gap case below is `INCONCLUSIVE`.

## How this avoids the first draft's two flaws

1. **The hub's words are `remediation`.** The test takes the refusal's words from the reply's `error.remediation`, and its
   reason sentence from them (after `<ask> stays open: ` to the end of that sentence, the first draft's `reasonOf`):
   here `the signature's at doesn't hold (it was signed at <ms>, more than 10 minutes from now)`, which names the app's own
   signing time. A refusal with no `remediation`, or no refusal, stops the run `BLOCKED`, so "says why" is never matched
   against an empty string. The card says why when its words, whitespace collapsed and case folded, hold that sentence;
   the whole `remediation` holds it too.
2. **No window after the reply.** Nothing is judged from a time after the hub's reply. The read judged for "presented
   again unarmed" is the first read whose card words hold the hub's reason, whenever it came: a card that draws the
   refusal presented, unarmed, at once is read presented, since its first read with the reason comes before the card can
   arm 500 ms later. Each read takes the card's words before its state, so a state read with the reason is from the
   frame that drew the reason or a later one. Only if that read says `armed` and it ended more than 450 ms after the read
   before it began (time enough to be presented and arm anew between them) is it `INCONCLUSIVE`, never `PASS`.

"Keeps Answered" is read from what the card shows 2 s after the hub's reply and later: the read in force then (the last
change before it) and every later change. That leaves the app 2 s to take the reply in, so the base's receipt, dropped
on the refusal, isn't counted as kept.

## What the implementer must add

1. The plant `refused-keeps-answered`, read through `deep_app::plain::planted` in the `env-plants` build: after the hub
   refuses the answer, the card keeps its receipt reading "Answered: …". It doesn't exist on the base; that's expected.
2. The card's words after a refusal hold the hub's reason as the hub worded it (from its `remediation`). On the base the
   app reads the refusal's `message` (`card/refusal.rs`), which the hub's reply doesn't carry, so the card says
   "Your answer wasn't sent: DeepBuild isn't reachable. Answer again to send it." No fixture or env var beyond the base's
   is needed.
3. No "Answered" in the card's words while the answer is out, nor after the refusal.

## Readings where the issue leaves a choice

1. "The hub refusing the answer" is the real hub's own refusal (its clock behind the app's), never one this suite writes;
   the socket only delays the answer, as a slow link would, so the card can be read while the answer is out.
2. "Never reads Answered" is the card's words, not the card node's value, which is its state. Read from the press on.
3. "Says why" is on the card (the `question-card` subtree), where the base already draws its refusal line
   (`card-failed`), in the hub's words.
4. "Presented again unarmed" is the card's state, `presented`, at the first read that says why. Arming 500 ms after that
   is the design's and isn't judged.

## On the base (`BASE-RUN.txt`, one run, screen unlocked)

FAIL, naming the ask: the card read "Answered: Plain files" 34 ms after the press, before the hub replied; and after the
refusal it said "Your answer wasn't sent: DeepBuild isn't reachable. Answer again to send it.", never the hub's reason.
The plant test fails first on the clean run, as the base's already fails.

## Files

`refused.test.ts` (both tests), `watch.swift` (the 20 ms reader of the card), `lane.json`, `tsconfig.json`, `README.md`,
`BASE-RUN.txt`.
