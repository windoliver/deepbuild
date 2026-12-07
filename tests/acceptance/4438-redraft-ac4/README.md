# Blind redraft of #4438 AC4: ask 1 of 3, a 10 s Undo (⌘Z) that rolls back at the hub, then ask 2

Criterion `#4438.09c3ef44` (`scripts/proof-change.mjs`'s criterionId of the issue's text as it reads now): "Answering ask 1
of 3 confirms with the hub, keeps a 10 s `Undo (⌘Z)` receipt live that genuinely rolls back at the hub if triggered, and
advances immediately to ask 2".

Written blind at `69410ed1e` (main at `e6669b4ff` and the first blind draft in `tests/acceptance/4438/`), before any
implementation. No implementation, branch or PR was read. The implementer doesn't edit these files; a dispute goes to
another blind redraft.

## What was read

- Issue #4438 and its one comment; `node scripts/design-section.mjs --issue 4438` (An ask, and your answer getting back).
- The first draft: `tests/acceptance/4438/README.md` (its Conflicts 1 and 2), `helpers.ts` (used by import) and
  `undo.test.ts`.
- `docs/adr/0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md`.
- At the base: `packages/hub/src/human-answers.ts` (`answer`'s hold, `undo`), `packages/asks/src/index.ts`
  (`holdSteps`, `withdraw`, `endHolds`, how `approval.held`, `approval.started` and `approval.withdrawn` fold);
  `crates/deep-app/src/{card,question,kinds,states,answer,plain}.rs` (`tick`, `RECEIPT_KEEPS_PAGE_MS`, `undo`,
  `counting_down`, `hold_changed`, `held_by_yes`, `undo_answer`, `HOLD_MS`, `kinds::hold`, `Reading::read`) and
  `actions.json` (`cmd-z` is Undo answer); `crates/deep-replica/src/drive/hubcopy.rs`.
- The suites `1101` (the hold, Undo inside it), `1461` (the replica and its builds), `1462` (its fixture, copied with new
  IDs and ask order), `1806` (AC2's receipt 5 s on), `1807` (the plant reused here) and `1843`.

## The reading: the owner's two rulings of 2026-12-07

1. **ADR 0057 stands ("Keep receipt, then move").** After you answer a card while another ask is open, its receipt (with
   Undo) keeps the page for 10 s, then the window opens the next ask; a hold counting down keeps the page until it ends.
   So "advances immediately to ask 2" is read as: with no Undo, the window opens ask 2 once the 10 s and the hold end,
   with no other step from you. Nothing here contradicts `tests/acceptance/1806` AC2 or `tests/acceptance/1843`: the
   window is on ask 1's page at 1 s and 9 s.
2. **The hub's `ask.undo` stays as it is.** It reopens a defaulted ask or a yes the hub still holds before its step starts
   (#1101), and refuses a plain answer. So ask 1 is a push approval (`git push origin main`, public, can't be undone),
   whose yes the hub holds 10 s, and "genuinely rolls back at the hub" is that hold withdrawn and ask 1 open again in the
   record the window reads.

#1462's AC8 (a key typed on a card never reaches the box) is untouched: the only key sent is ⌘Z.

## The surface: the replica and its hub copy

`deep-drive` (headless, on its virtual clock) launched on `fixtures/three-asks.events.jsonl`, driven through the first
draft's `../4438/helpers.ts` (and through it `../1461/helpers.ts`'s `Replica` and builds). The issue's Proof names a
"3-ask triage + ⌘Z hub-undo end-to-end replica test", and the virtual clock reads the 10 s and the hold exactly, where a
real hub on real time can't. The hub is the replica's hub copy (`crates/deep-replica/src/drive/hubcopy.rs`); what the app
sent it is `see`'s `hub` list.

**The fixture** is #1462's record with new IDs and ask 1 moved first: three open asks, ask 1
`ask:01KB4438AK0000000000000001` "Push main to origin?" (authority, options `approve` allow and `decline` deny, its
`plan.proposed` one step `git push origin main`, `public: true`, "can't be undone"), then a taste call and a choice. Ask 2
is the other ask the list shows first.

## What each test checks

`undo.test.ts`:

1. `AC4 a yes the hub holds on ask 1 of 3: the hub takes it, Undo (⌘Z) is live on ask 1's receipt at 1 s and 9 s, and ⌘Z
   at 9 s sends ask.undo that leaves ask 1 open in the record again`. The list shows the 3 asks; ask 1's page opens, its
   card arms, `card-option:approve` is clicked. The hub got an `ask.answer` naming ask 1 with no error. At 1 s and 9 s the
   window is on ask 1's page, which draws Undo (`card-undo`, or a node named Undo) and the words `⌘Z`. `cmd-z` at 9 s sends
   an `ask.undo` naming ask 1 with no error; then ask 1's page shows its card `presented` or `armed`, which the app draws
   only for an ask the record holds open (`Controller::present`: open, a yes still held, or a default), so the hold was
   withdrawn at the hub, not just the receipt cleared.
2. `AC4 a yes the hub holds on ask 1 of 3, not undone: once the receipt's 10 s and the hold end the window opens ask 2's
   card`. The same yes, no Undo: 12 s after it the window's address is ask 2's page and its card reads `presented` or
   `armed`.
3. The twin: `AC4 wrong program: an Undo that clears only the card's receipt and sends the hub nothing
   (undo-clears-receipt-only) is caught leaving ask 1 answered`. It first needs test 1's clean run to pass, then test 1's
   run in the `env-plants` build with `DEEP_HUB_PLANT=undo-clears-receipt-only` must fail naming no `ask.undo` or the hub
   still holding the yes. The plant exists at the base (`question.rs` `undo_answer`, #1807's `undoSendsNothing`) and builds
   exactly that wrong program, so it's reused, not added.

## What the implementer must add

- **The hub copy holds a yes as the hub does.** On an `ask.answer` whose option allows on an ask whose plan holds a public
  step that can't be undone: record `ask.answered`, the row unlisted, then `approval.held` (writer `core`, subject the
  ask, `data.until` the answer's time on the replica's clock + 10 000 ms, `data.steps` the held steps' `does`), and reply
  `held: true, hold_s: 10` as `human-answers.ts` does. When the replica's clock passes `until` with the yes not undone,
  record `approval.started` (writer `core`) as the asks core's `endHolds` does, so the hold ends and the page moves on.
- **The hub copy's `ask.undo` rolls a held yes back.** For an ask it holds, before `approval.started`: record
  `approval.withdrawn` (writer `core`, `data.steps`, `restarted: false`) and the ask's row listed again, and reply
  `{ask, deadline, withdrawn: true}`. It refuses a plain answer's undo as the hub does (`not_found`, "nothing to undo").
  At the base it answers `{}` and records nothing, so ask 1 stays answered and the page leaves it.
- **The receipt says `⌘Z`** beside its Undo on ask 1's page; at the base it reads "Undo" alone.

## How to run

On macOS, Node 24 first on `PATH`, `npm ci --ignore-scripts`, cargo 1.99.1 on `PATH`, this tree's own
`CARGO_TARGET_DIR`:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 10 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4438-redraft-ac4 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4438-redraft-ac4/tsconfig.json
rm -rf tests/acceptance/4438-redraft-ac4/node_modules/.vite
```

The first test builds `deep-drive` with `deep-app/test-confirm` (and the twin with `env-plants` too) through
`../1461/helpers.ts`, each copied out of the target under its own name. Each replica runs in a temp home and is stopped by
its PID; nothing reaches the real `~/.deepbuild`, the network or a model. `lane.json` runs the folder alone, since its
builds write `deep-drive` into the shared target. A missing build, list, page, card or control stops a test
`BLOCKED: …`, never a pass. The base run is in `BASE-FAILURE.txt`.

## Files

`helpers.ts`, `undo.test.ts`, `fixtures/three-asks.events.jsonl`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
