# Blind redraft d of #1454 AC4: a session's canvas in the real app's window

Written blind at base commit `a7314d9509` (main, Merge pull request #5649), from issue #1454's body, its design
sections and the base, for one criterion. Nothing here saw an implementation, a diff or why this criterion is drafted
again. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft
(design: Dogfooding).

## What was read

- Issue #1454's body (Scope, the seven criteria, Proof), not its comments or any PR.
- `node scripts/design-section.mjs --issue 1454`: Replica; Panels and devices (trusted ring); An ask, and your answer
  getting back. `docs/technical-design.md` Dogfooding.
- At the base: `packages/hub/src/mcp-operations.ts` (`deep_show`), `packages/hub/src/hub-canvas.ts` and `canvas.ts`
  (the canvas side, its one panel `main` at 800 × 600, the canvas core `target/*/deep-show`), `packages/hub/src/tools.ts`
  (deep_show's arguments), `crates/deep-canvas/src/document/rules.rs` (`numbers_of`), `crates/deep-app/src/show.rs`
  (the canvas panel, `follow`, `of`), `views.rs` (a session's page takes the panel), `main.rs`, `hub.rs`, `address.rs`,
  `keystore.rs`, `answer.rs`, `setup.rs`, `crates/deep-app/Cargo.toml` (its features), `packages/cli/src/main.ts`
  (`deep open` writes the address to `<home>/.deepbuild/app.sock`), `scripts/proof-runs.mjs` (`twinsOf`, the
  lines.json reader), `scripts/lanes-lists.mjs` and `scripts/alone-lint.mjs`.
- Suites, for their tooling: `tests/acceptance/26/helpers.ts` (imported: a real hub in a temp HOME, the agent
  stand-in whose own `deep mcp` is its child), `tests/acceptance/806/helpers.ts`, `figure.ts` and
  `fixtures/agent.mjs`, `tests/acceptance/393/helpers.ts`, `tests/acceptance/1806/helpers.ts`, its README and
  `probe.swift` (how the real app is built with its stand-ins, launched and read from outside its process; copied
  with changes into `window.swift`, not imported). Nothing under `tests/acceptance/1454/` or another redraft of #1454.

## Criterion → test → twin

| Criterion | ID | Test | Twin |
|---|---|---|---|
| AC4 A session's canvas drawn by `deep_show` appears in the real app's window | `#1454.913e347e` | `canvas.test.ts` (1) | `session-page-shows-only-yours` |

The test: a real hub (`deep hub run`) in a temp HOME; a live fixture session, #26's agent stand-in, a Claude Code
session established through its hooks, whose own `deep mcp` is its child; the real `deep-app` launched on that HOME;
`deep open session/<id>` puts the session's page in its window; the session calls `deep_show` with a two-item board
whose one text item reads `Quiet harbor lantern`; then the window is captured with `screencapture -l<window>` and read
with Vision's text recognition (`window.swift ocr`) until those words are read or 60 s pass. It passes only when the
words are read off the window. `deep_show`'s reply and the record are never judged: a reply that isn't `presented`
stops the test `BLOCKED`, naming the reply.

The twin, `twins/session-page-shows-only-yours/lines.json`, edits `crates/deep-app/src/show.rs`'s `of`, which says
whether a session's page shows a presented revision, so a page shows only revisions with no session (yours) and never
the session's own. The hub still answers `presented`, so the test reaches its assertion and fails there, naming
`#1454.913e347e` and what the window read.

## The surface

- **The app.** `deep-app` built with `--features test-confirm,test-secrets` (fact 2: its device key goes to the file
  `DEEP_APP_TEST_SECRETS` names, and a file stands in for the OS prompt), copied to
  `target/acceptance-1454-redraft-5595d/deep-app`. Before launching, the test checks the binary holds the
  `DEEP_APP_TEST_SECRETS` stand-in and is `BLOCKED` when it doesn't, so no run reaches the login Keychain.
- **The window.** `window.swift`, compiled by `swiftc` beside the app copy: `access` (Screen Recording, a locked
  screen), `find` (the app's largest window by its PID from the window server's list, whether it is on screen, and the
  other apps' windows above it that overlap it), `front` (activate and raise) and `ocr` (Vision, accurate). No pointer
  moves and nothing is typed into the window.
- **Fact 3.** A reading counts only when the screen is unlocked and no other app's window overlaps the app's window,
  before and after the capture. A covered window is asked to come forward; if no reading can be made on an uncovered,
  unlocked window, or the last uncovered stretch is under 5 s, the test ends `BLOCKED`, naming why, never PASS or FAIL.
- **Fact 1.** The board's text holds no digit, so `number_unsourced` can't refuse it, and the words appear only in the
  text item, not in its title, description or names, and in no hook payload (the call isn't stamped), so nothing else
  on the session's page can show them.

## How to run

With Node 24.22 and cargo first on `PATH`, Xcode's command line tools (`swiftc`), on macOS, in an unlocked session
whose test runner has Screen Recording:

```sh
DEEP_LEASE_WAIT=60 scripts/lease npm ci --ignore-scripts
DEEP_LEASE_WAIT=60 scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DEEP_LEASE_WAIT=60 scripts/lease /bin/sh -c 'cargo build --locked -q -p deep-show --bin deep-show && cargo build --locked -q -p deep-app --bin deep-app --features test-confirm,test-secrets && mkdir -p target/acceptance-1454-redraft-5595d && cp target/debug/deep-app target/acceptance-1454-redraft-5595d/deep-app'
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1454-redraft-5595d
node node_modules/typescript/bin/tsc -p tests/acceptance/1454-redraft-5595d/tsconfig.json
```

The prebuild is the test's own build (`helpers.ts`, `BUILD`): when the app copy is older than any Rust source, the test
runs it itself under `scripts/lease`, so a twin laid over `crates/` is built before it runs. Every HOME is a temp
folder, `<tmp>/h` from #26's `makeHome`; nothing touches the real `~/.deepbuild` (beyond the lease's own table), `~/.claude`,
`~/Library/LaunchAgents` or the Keychain. Only processes the test started are stopped, by PID. No network, no model.
Vitest's `--root` leaves `node_modules/.vite/` here; delete it before committing. `lane.json`: alone, since the
screen is shared.

## Readings a reviewer may revisit

1. **"Appears in the real app's window"** is read as: the session's own page, opened by `deep open session/<id>` (the
   app's opener, #1460), shows the canvas the session drew, read as text off the window's pixels. The criterion names
   no page; the design's canvas panel is laid out in a session's page, and that is where a person looks for a
   session's canvas.
2. **Order.** The app is open on the page before the session draws, so the revision reaches an open window as a person
   would see it. A revision drawn before the app opens is not tested.
3. **The judge** is OCR of a three-word phrase, matched on the recognised lines joined and lower-cased. A canvas drawn
   too small to read, or not at all, fails the same way. 60 s is the wait for it after `presented`.
4. **Uncovered** is read strictly: any other app's window at a normal or floating level (window layer 0 to 19) that
   overlaps the app's window counts, though the capture reads the app's window alone. System chrome (Dock, menu bar,
   layer 20 and up) does not.
5. **The window's size** is whatever the app opens at; the criterion names none, and the reference window is AC7's.
