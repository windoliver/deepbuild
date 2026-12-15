# Blind redraft b of #1454 AC1: an answer on the real app's card reaches the live session, once

Drafted afresh by a job that saw only issue #1454's body, the design and the base commit `5f4657f3b4` (main, Merge pull
request #5641), never an implementation, a diff, another draft of this criterion or why it is drafted again. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #1454's body: its problem (card answers don't reach the hub), Scope and acceptance criteria.
- `node scripts/design-section.mjs --issue 1454` (Replica; Panels and devices; An ask, and your answer getting back) and
  `docs/technical-design.md` Dogfooding.
- At the base: `crates/deep-app/src/{answer,hub,keystore}.rs` whole, `crates/deep-app/src/{card,device,question,arming,
  trusted_input}.rs` where the card presses, arms, confirms and sends, `crates/deep-app/Cargo.toml` (`test-confirm`, `test-secrets`), `packages/hub/src/{trusted,trusted-actions,confirm}.ts`,
  `packages/hub/src/mcp-operations.ts` (`deep_ask`, `deep_wait`), `packages/hub/src/tools.ts` (their schemas),
  `packages/contracts/schemas/ask.answered@1.json`, `packages/cli/src/main.ts` (`deep open`), `scripts/proof-runs.mjs`
  (`twinsOf`, the lines.json reader), the wait and comment ratchets.
- Merged tooling imported as is: `tests/acceptance/26/helpers.ts` (a real hub in a temp HOME, an agent stand-in whose
  hooks and `deep mcp` are its children, `events.read`) and `tests/acceptance/1806/helpers.ts` with `probe.swift` and its
  README (the assistive client that reads and presses the real app's window).

## Criterion → test → twin

| Criterion | ID | Test | Twin |
|---|---|---|---|
| In the real app, answering a card on a live fixture session reaches that session, and the record shows the answer once | `#1454.67866115` | `answer.test.ts` | `answer-never-sent` |

`answer-never-sent` (`twins/answer-never-sent/lines.json`) makes the app's `answer::send` return the params it was given
and call no hub: the card takes the press and reads answered, and nothing reaches the hub, the issue's own problem
("Card answers don't reach the hub"). With it the test fails at its one assertion, naming the criterion.

## The surface

- A real hub (`deep hub run`) in a temp HOME, its OS confirmation the file `DEEP_HUB_TEST_CONFIRM` names (#26's
  `startHub`).
- The live fixture session: #26's agent stand-in in a git worktree, its session made by its own hooks, calling its own
  `deep mcp`. It raises a taste call through `deep_ask` (Blue or Green header, Blue recommended), which returns at once
  as provisional; what reaches the session later is what `deep_wait` on its handle returns from that same `deep mcp`.
- The real `deep-app` binary, built with `--features test-confirm,test-secrets` (the device key in a file, a file
  holding `confirmed` standing in for the OS prompt; neither is in a shipped build), on the same HOME. `deep open
  ask/<id>` opens the ask's page; the app is brought forward once; the card is read from outside the app's process
  through the Accessibility API (`probe.swift tree`): the page node identified by its address holding `question-card`.
  Once it reads `armed`, `card-option:green` gets the press a screen reader sends (`AXPress`), which counts once the OS
  confirms you.
- The proof: the session's `deep_wait` returns `{status: "answered", answer: "green"}`, and the hub's own `events.read`
  holds exactly one `ask.answered` for the ask, its `data.answer` `green`. The card's own value is read only to tell a
  press that never landed (BLOCKED) from an answer that never arrived (FAIL); a label on the window proves nothing.

Ends BLOCKED, never PASS: no Accessibility permission or a locked screen (`realWindowAccess`), a build that fails, the app
exiting, no running app for `deep open` in 180 s, no card drawn on the page in 60 s, a card that never reads `armed` in
60 s after the window was brought forward (covered by another app's window, or the screen locked), a missing option, an
`AXPress` the app didn't take, or a card that doesn't read `answered` or `closed` within 20 s of the press.

## How to run

With Node 24.22 and cargo first on `PATH`, on macOS, in an unlocked session whose test runner has Accessibility:

```sh
scripts/lease npm ci --ignore-scripts && scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1454-redraft-5595b --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/1454-redraft-5595b/tsconfig.json
```

The test builds what it needs when a binary is older than a Rust source, under one `scripts/throttle.mjs build --wait 60`
grant with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`: `deep-hook` into the checkout's target, where the hub runs it;
`deep-app` with `test-confirm,test-secrets`, copied to `$TMPDIR/da1454b-bin-<uid>-<8 hex of the checkout's path>/`; then
`deep-app` plain again, so the target keeps the shipped build. Prebuild the same under `scripts/lease` before asking for
a test grant. Every HOME is a temp folder under `/tmp`; nothing touches the real `~/.deepbuild`, `~/.claude`,
`~/Library/LaunchAgents` or Keychain. Processes are stopped by PID. Vitest writes `node_modules/.vite/` under `--root`;
delete it before committing.

## Assumptions a reviewer may revisit

1. "A live fixture session" is #26's agent stand-in with its own `deep mcp`, and "reaches that session" is what that
   `deep mcp` returns to it: `deep_wait` on the ask's handle, started before the press. Its wait ends at 40 s, so a
   reply of `waiting` is followed by one more `deep_wait`.
2. The answer pressed is `green`, not the recommended `blue`, so the provisional answer `deep_ask` already returned can't
   pass for the one given on the card.
3. "The record shows the answer once" is read as one `ask.answered` event for the ask in `events.read`, naming the option
   pressed. Other events an answer brings (a saved decision, usage rows) aren't counted.
4. The window is left at the size the app opens at; only its card's arming decides whether a press can count.
5. A press is the one a screen reader sends (`AXPress`), confirmed by the `test-confirm` file, as #1806's suite presses.
   A hardware click isn't sent: nothing here moves the pointer of a machine its owner is using.
6. Loops wait on the next probe or CLI call, never on a timer, so the suite holds no fixed wait (the wait ratchet).
