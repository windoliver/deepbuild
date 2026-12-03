# Blind redraft for #3407: AC2's one delivery, AC4's signed approval and AC7's `why-to-agent` twin

Issue #3407 lets the person an ask reached hand it on to one named person, with one line of why; it stays one ask with
the deadline it had. This folder redrafts three disputed criteria' tests of its blind suite, `tests/acceptance/3407/` (first draft
at commit `8c84a3d9e`), after the dispute below:

| AC | ID | Criterion | File |
|---|---|---|---|
| AC2 | `#3407.36fa6e02` | The second person's answer is recorded as theirs and reaches the session once. The first person is told it was answered and is asked nothing. A hub that notifies the first person as an ask fails | `answered.test.ts` (the test and its `notify-first-as-ask` twin) |
| AC4 | `#3407.d7af19e3` | An authority ask that spends the first person's plan offers nobody to hand it to, and the command refuses it, naming the kind. A signed approval can be handed only to a person on the approvers list, and a hand-on to anyone else is refused, naming the list | `signed-approval.test.ts` (the signed-approval half only) |
| AC7 | `#3407.694bea11` | The line of why is on the second person's card and in the record, and in no text the session receives. A hub that delivers it to the agent fails, naming the delivery | `why.test.ts` (the test and its `why-to-agent` twin) |

The ID is `#3407.` and the first 8 hex digits of the SHA-256 of the checkbox's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`); all three were recomputed here. Written blind on December 2, 2026, at the base
`f555c1195` (main before #3407), by a job that saw no implementation of #3407; none was in its checkout. Per AGENTS.md
the implementing agent doesn't edit these files.

## Files

| File | What it is |
|---|---|
| `answered.test.ts` | AC2's test and its planted twin |
| `signed-approval.test.ts` | AC4's signed-approval half |
| `why.test.ts` | AC7's test and its planted twin |
| `helpers.ts` | The surfaces and scenarios, copied from the first draft's `helpers.ts` where the dispute isn't about them, plus `installApprovalTagGuard` and, for AC2, `rowOf` and `openInNeedsYouThroughout` (the first draft's `opensInMayasNeedsYou`, for any person) |
| `lane.json` | Alone, all three test files slow |
| `tsconfig.json` | As the first draft's |

`helpers.ts` imports `../1340/helpers.ts` and `../16/helpers.ts`, which exist at the base. It doesn't import
`../3407/helpers.ts`: that folder isn't at the base, so this one type-checks and runs whether or not the first draft is
beside it. What it copies from there is unchanged but for two things: `whatTheSessionReceives` awaits the deep_ask
reply without its own 60 s timer (the agent stand-in bounds it, and the test's limit bounds the rest), and the marker
the judgment looks for is one constant, `MARKER`, inside `WHY`.

## What was read

- Issue #3407 (`gh issue view 3407`): Scope, the eight criteria, Proof.
- `node scripts/design-section.mjs --issue 3407`.
- `AGENTS.md`.
- The first draft, `tests/acceptance/3407/` at `8c84a3d9e`: `README.md`, `helpers.ts`, `answered.test.ts`, `kinds.test.ts`, `why.test.ts`,
  `tsconfig.json`, `lane.json`.
- At the base, for surfaces only: `tests/acceptance/1340/helpers.ts` and `fixtures/agent.mjs` (the world, the person's
  session, the hook stand-in), `tests/acceptance/16/helpers.ts` (`hookRequest`, `startHub`, `REPO`),
  `tests/acceptance/1501/helpers.ts` (`installRules`), `crates/deep-hook/default-rules.json` (the `no-approval-tag-push`
  entry), `packages/hub/src/approval-asks.ts` (`askForApproval`), `packages/hub/src/server.ts` (`reply`, which blocks a
  matched entry in block mode by rules.json, and `rules`, which reads rules.json again whenever the file changes),
  `packages/hub/src/guards.ts` (`writeHookTables`, `rewriteRules`), `packages/asks/src/routes.ts` (`.deepbuild/approvers`
  read at the merge base).

## The dispute

- **AC2, "reaches the session once".** The first draft counted every delivery whose text held the option ID
  `keep-seven-days` or its label, across the deep_ask reply and the replies to two later UserPromptSubmit hooks, and
  held that count at 1. On main, for any answered deep_ask, handed on or not, the session receives three such texts:
  the deep_ask reply (`{"status":"answered","answer":"keep-seven-days"}`, the option only); UserPromptSubmit #1's
  additionalContext, with the rules notice listing the decision the answer was saved as and the "DeepBuild delivers
  answers" block carrying the question, the label the person chose, the option ID and the ask's handle; and
  UserPromptSubmit #2, the same block again, since the delivery stays in flight until the session's transcript shows it
  (#906) and the test's session writes none. So the first draft counted 3 on every program, main included, and a
  program that passed it would have had to drop the next-prompt delivery, which carries the person's words.
- **AC4, the signed-approval half.** `signedApprovalAsk` sends a PreToolUse whose request carries `matched:
  ['no-approval-tag-push']`, but the #1340 world (`world()` in `../1340/helpers.ts`) installs no rules.json in the hub's
  root, so the hub holds no guard entries, never blocks the push, and raises no `Approve commit …` ask; the record holds
  the `tool.before` with `matched` and no denial, and the hub's stderr is empty. The test read BLOCKED ("raised no signed
  approval ask in 20 s") at the base and with an implementation alike.
- **AC7, the planted twin.** The judgment `expect(carrying.map((d) => d.name), msg).toEqual([])` fails with a message
  chai cuts at its truncate threshold, `expected [ …(2) ] to deeply equal []`, so no delivery's name is ever in the
  failure text and `failure!.includes(d.name)` can never hold, whatever the hub does.

## How "once" is read (AC2)

From the design's "An ask, and your answer getting back" and "Where asks reach you, and how answers are delivered":
an answer is delivered "through the adapter's best route" and the hub then confirms "delivery from the transcript";
each delivery ends in one of four outcomes, "delivered and acknowledged, when the agent's next prompt or turn shows it",
stalled, timed out or replaced, and "a retry reads the session first". So one answer is one delivery, which the hub may
carry again until the session shows it; the copies of that one delivery on later hooks are not more answers. The same
section says one item is one thread, "you're never asked twice", and the ask's table checks that "no ask closes
twice" and "nothing is delivered from a closed ask". So "reaches the session once" is read as: the session gets the
answer, as one answer to the one ask, and is never handed it as two answers, as a second ask, or once per person. The
test holds what of that it can see:

1. The record holds one `ask.answered` of the ask, by bob.
2. At least one delivery to the session holds the option ID or its label (it arrives).
3. No single delivery holds the chosen option's label more than once (the answer is never handed as two answers in one
   go, such as once as bob's and again as maya's). Read per text: a JSON string and the strings parsed out of it are
   counted apart, never added.
4. The record holds one `ask.created` for maya's session or the ask's question, the ask itself (never a second ask).
5. maya's Needs you, read back to back for 10 s around bob's answer, holds nothing open, and her row for the ask names
   `answered_by: bob` and is closed (told, asked nothing).

What it can't tell apart: the same delivery carried again on a later hook and a second, separate delivery of the same
answer on a later hook read alike in text. It doesn't count deliveries across hooks.

## What each test holds

- **AC2, `answered.test.ts`, the test.** maya's session changes `api/orders.ts` and asks a choice; it reaches maya; she
  hands it to bob; it reaches bob; while bob answers with `keep-seven-days`, maya's Needs you is read back to back for
  10 s; then the deep_ask reply and the replies to two UserPromptSubmit hooks are read. The judgment is the five points
  above, each message naming what it found. At the base it is expected to fail at maya's `ask.hand_on`, which the
  base doesn't serve; not run.
- **AC2, `answered.test.ts`, the twin.** The same scenario on a hub started with `DEEP_HUB_PLANT=notify-first-as-ask`;
  the same judgment must fail. A hub that doesn't list the plant refuses to start, which reads BLOCKED.
- **AC4, `signed-approval.test.ts`.** The #1340 world, then `installApprovalTagGuard`: the `no-approval-tag-push` entry,
  as `crates/deep-hook/default-rules.json` ships it (mode `block`), is added to `<hub root>/rules.json` (the file's other
  keys kept, written whole and renamed into place); the running hub reads it at the next connection. carol is added as
  a third person with a clone of her own. maya's clone commits `.deepbuild/approvers` listing maya then carol, pushes it
  as `main`, and commits a change on top, so the merge base holds the list. maya's session sends the PreToolUse for `git
  push origin refs/tags/deep/approved/orders` with `matched: ['no-approval-tag-push']`, as deep-hook would. The setup
  is BLOCKED unless the hub's reply is exit 2 (the block) and the record then holds an `ask.created` from that session
  whose question starts `Approve commit` (BLOCKED names the session's rows and the hub's stderr), and unless the ask
  reaches maya's Needs you. Then it holds: maya's card's `hand_on.to` is `["carol"]`; `ask.hand_on` to bob is an error
  whose JSON names `approvers`; to carol it is accepted and the ask is open in carol's Needs you; the record holds one
  `ask.handed` of the ask, to carol. At the base it is expected to fail at the card (no `hand_on`), not run; the first
  draft's wording of every assertion is kept.
- **AC7, `why.test.ts`, the test.** maya's session changes `api/orders.ts` and asks a choice; maya hands it to bob with
  the line of why; bob answers. Bob's card's `handed` carries the line, the record's `ask.handed` carries it, and none of
  the session's deliveries (the deep_ask reply, the replies to two UserPromptSubmit hooks after the answer, strings and
  JSON inside strings) holds the line's marker. The judgment's message lists by name each delivery that carried it, in
  its own text, which chai never cuts.
- **AC7, `why.test.ts`, the twin.** The same scenario on a hub started with `DEEP_HUB_PLANT=why-to-agent`. The same
  judgment must fail, and its failure text must name every delivery that carried the marker. A hub that doesn't list
  the plant refuses to start, which reads BLOCKED.

## Run

As #1340's suite, with the repo's Node:

```sh
npm ci
npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3407-redraft --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3407-redraft/tsconfig.json
```

**Not run here:** none of the three test files, at the base or anywhere; this job runs no hub test (runs on this machine go through
the queue coordinator). The type-check passed, and `node scripts/wait-ratchet.mjs` and `node scripts/comment-ratchet.mjs`
list no finding in this folder.
