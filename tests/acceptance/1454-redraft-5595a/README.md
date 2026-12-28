# Blind redraft a of #1454 AC1: a card answered in the real app reaches its session once

Written blind at base commit `5f4657f3b4` (main, "Merge pull request #5641"). The brief named `2f4303fcdd`; the
coordinator moved the base to `5f4657f3b4`, where this worktree already was, and said it holds no change made for
this criterion. This job saw only the issue, the design and that base: no implementation, diff, other draft of this
criterion or reason for the redraft. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to another blind redraft (design: Dogfooding).

## What was read

- Issue #1454's body (its problem, Scope, acceptance criteria and Proof), not its comments or any PR.
- `node scripts/design-section.mjs --issue 1454` (Replica; Panels and devices (trusted ring); An ask, and your answer
  getting back), and `docs/technical-design.md`'s Dogfooding.
- At the base: `crates/deep-app/src/{answer,card,question,keystore,hub}.rs` and the features in
  `crates/deep-app/Cargo.toml`; `packages/hub/src/{trusted-actions,confirm}.ts`; `packages/hub/src/mcp-operations.ts`
  (`deep_ask`, `deep_wait`) and `tools.ts`; `packages/record/src/rules.ts` (`TRUSTED`); the schemas
  `ask.answered@7` and `answer.refused@1`; `packages/cli/src/main.ts` (`deep open`); `scripts/proof-runs.mjs`
  (`twinsOf`, the lines.json reader, `atAssertion`), `scripts/proof-binaries.mjs` (a test's own `cargo build`) and the
  wait, comment and alone lints.
- The merged tooling this suite imports: `tests/acceptance/26/helpers.ts` (a real hub in a temp HOME, the agent
  stand-in with its own `deep mcp`, `events.read`) and `tests/acceptance/1806/helpers.ts` (the accessibility probe,
  `probe.swift`, and its access check), with `tests/acceptance/1806/README.md`.

## Criterion, test and twin

IDs are `#1454.<first 8 hex of SHA-256 of the criterion's text>` (`scripts/proof-change.mjs`).

| Criterion | Test | Twin (`twins.json`) | What the twin does |
|---|---|---|---|
| AC1 `#1454.67866115`: in the real app, answering a card on a live fixture session reaches that session, and the record shows the answer once | `answer.test.ts` | `card-answer-stays-in-app` | `answer::send` in `crates/deep-app/src/answer.rs` returns its params as if the hub took them and sends nothing: the card reads answered, and no answer leaves the app |

## The surface

- **A live fixture session.** `agentWorld()` of #26's helpers: a temp HOME, a git worktree with its spec, the agent
  stand-in (`tests/acceptance/26/fixtures/agent.mjs`) whose Claude Code session is established through its hooks, a
  real `deep hub run` on that HOME (its OS confirmation stand-in, `DEEP_HUB_TEST_CONFIRM`, set to confirmed), and the
  stand-in's own `deep mcp`. The session raises a taste call through its `deep_ask`: options `blue` and `green`,
  `blue` recommended, so it goes on provisionally with `blue` (#84).
- **The real app.** `deep-app` built by the test with `--features test-confirm,test-secrets` (a file holding
  `confirmed` stands in for the OS prompt, a file in a temp folder for the secret store, so no Keychain is touched),
  launched on the same HOME. Its window is placed at the reference size (1512 × 982) and brought forward. `deep open
  ask/<ULID>` opens the ask's page over the app's own socket; the card, identified `question-card`, must read
  `armed`. `card-option:green` is then pressed with the press a screen reader sends (`AXPress`), read and pressed from
  outside the app's process by `tests/acceptance/1806/probe.swift`.
- **What reached the session** is what the session's own `deep mcp` returns from `deep_wait` on the ask: a call made
  before the press, and once more after the card reads `answered` if the first gave up waiting. It must be
  `{ask, status: answered, answer: green}`.
- **What the record shows** is the hub's own `events.read`: exactly one `ask.answered` for the ask, with option `green`
  and `via: card`, and no `answer.refused` for it. It is read after the card reads `answered`, which the card sets
  once all its sends are done.

The test fails at its one assertion, naming the criterion, when either reading is wrong. It stops `BLOCKED` when the
surface isn't there: no Accessibility permission, a locked screen, a failed build, no window, no page, a card that
never arms, or no option to press.

## How to run

With Node 24.22 and cargo first on `PATH`, the workspaces built, Xcode's command line tools (`swiftc`), on macOS in a
logged-in, unlocked session whose test runner has Accessibility:

```sh
npm ci --ignore-scripts && npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-app --bin deep-app --features test-confirm,test-secrets
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1454-redraft-5595a --testTimeout=900000
node node_modules/typescript/bin/tsc -p tests/acceptance/1454-redraft-5595a/tsconfig.json
```

The test runs the same `cargo build` itself, a no-op once that build is fresh, so a twin's source is the one it
launches. Its HOME and folders are temp folders under `/tmp`; it never touches the real `~/.deepbuild`, `~/.claude`,
`~/Library/LaunchAgents` or Keychain, and it stops only the processes it started, by PID. `lane.json`: alone, since
the real window shares the screen. Vitest writes `node_modules/` under `--root`; delete it before committing.

## Assumptions a reviewer may revisit

1. **"A live fixture session"** is #26's agent stand-in, a process the hub knows through its hooks, with its own
   `deep mcp`; no model runs.
2. **"Reaches that session"** is read as the session's own `deep_wait` returning the answer pressed on the card. The
   pressed option, `green`, isn't the one the call went on with provisionally, so only the card's answer can give it.
   A delivery into a running turn (a steer) or at the next prompt isn't read: the stand-in has no transcript turns.
3. **"The record shows the answer once"** is one `ask.answered` for the ask, from the card (`via: card`, the hub's
   word for an answer the app sent), with the pressed option, and no `answer.refused` for it, which an answer sent a
   second time would leave.
4. **The press** is the press a screen reader sends, which the card counts once the OS confirms you, here the
   `test-confirm` file. A press posted from the keyboard is not tried. The card is pressed only once it reads
   `armed`, which the app sets only while its window is seen and the session unlocked; the readings themselves are
   the hub's record and the session's reply, never pixels, so no screenshot is taken. A window covered only in part
   can still arm; that is the app's judgement, not the test's.
5. **The window** is placed at the reference size, as #1806's suite places it, so the card and its page fit; the
   issue's 960 × 640 opening size isn't what this criterion judges.
6. **The twin** is the program the issue describes ("Card answers don't reach the hub"): the card goes through its
   whole press, confirmation and receipt, and its answer never leaves the app.
