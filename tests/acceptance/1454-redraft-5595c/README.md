# Blind redraft c of #1454 AC4: a session's canvas in the real app's window

Written blind at base commit `a7314d9509` (main), from issue #1454's body, its design sections and the base, for one
criterion: `#1454.913e347e`, "A session's canvas drawn by `deep_show` appears in the real app's window". No
implementation, diff, other draft of #1454's criteria or reason for this redraft was read. The implementing agent does
not edit these files (AGENTS.md, Proof).

## What was read

- Issue #1454's body (Scope, the seven acceptance criteria, Proof).
- `node scripts/design-section.mjs --issue 1454`: Replica; Panels and devices (trusted ring), its Keymap, placement,
  window (the window's list and page, every page's address, `deep open`); An ask, and your answer getting back (not
  needed for this criterion). `docs/technical-design.md` Dogfooding.
- At the base: `packages/hub/src/mcp-operations.ts` (`deep_show`), `packages/hub/src/hub-canvas.ts` and `canvas.ts`
  (the canvas side: with no world file every shown document draws on the app's one canvas panel, `main`, at
  `[0, 0, 800, 600]`; a presented revision carries the session that drew it), `crates/deep-canvas/src/document/rules.rs`
  (`numbers_of`), `crates/deep-app/src/main.rs`, `show.rs` (the canvas panel follows the hub's `canvas.drawn` every
  100 ms), `views.rs` (a session's page draws the panel when it shows that session's revisions), `sourced.rs`,
  `canvas.rs`, `address.rs`, `crates/deep-app/Cargo.toml` (features `test-confirm`, `test-secrets`),
  `packages/cli/src/main.ts` (`deep open` writes the address to the app's own socket), `scripts/proof-runs.mjs`
  (`twinsOf`, the lines.json reader), `scripts/alone-lint.mjs`.
- Merged tooling imported as it is: `tests/acceptance/806/helpers.ts` (the agent stand-in `Stand` with its own `deep
  mcp`, the hub in a temp HOME, `deepShow`, cleanup by PID), through it `tests/acceptance/26` and `393` (the document
  builders); `tests/acceptance/1806/helpers.ts` and `probe.swift` (the window probe: access, windows, tree, place,
  front).

## Criterion → test → twin

| Criterion | Test (`canvas.test.ts`) | Twin |
|---|---|---|
| `#1454.913e347e` | `#1454.913e347e the phrase a fixture session draws through deep_show is read off the real app's window on that session's page` | `session-page-drops-canvas` |

**The surface.** A real hub (`deep hub run`) in a temp HOME, with only `DEEP_HUB_TEST_CONFIRM` and no world file; a live
fixture session, #806's Claude Code stand-in, established through its hooks with its own `deep mcp`; the real
`deep-app` binary on that HOME, built with `test-confirm` and `test-secrets` so it touches neither the OS prompt nor the
login Keychain. The window is placed at the reference size (1512 × 982), brought forward, and opened on
`session/<id>` by `deep open`, read back as the page node's identifier through the accessibility tree. The session
then calls `deep_show` with an 800 × 600 board holding one text item, "Marigold lantern harbor", at size 48: no digit,
so `number_unsourced` can't refuse it. A reply that isn't `presented` stops the test BLOCKED, naming the reply. The test
then pictures the window with `screencapture -l<window>` and reads its text with Vision's text recognition
(`read.swift`), both outside the app's process, for up to 30 s. The phrase read off the window passes. With no phrase,
a locked screen, a sleeping display, the window off screen, or another app's window in front of it overlapping it
(`read.swift above`) ends BLOCKED, naming it; on an uncovered, unlocked window the test fails at its assertion,
naming the criterion and what the window read.

**The twin.** `twins/session-page-drops-canvas/lines.json` edits `crates/deep-app/src/views.rs`: the session's page
keeps the place it lays out for the canvas but no longer puts the canvas panel in it. The panel still follows the hub
and `deep_show` still answers `presented`; only the window lacks the canvas, so the test fails at its assertion.

## How to run

With Node 24.22 and cargo first on `PATH`, Xcode's command line tools (`swiftc`), on macOS, in a logged-in, unlocked
session whose test runner has Accessibility and Screen Recording:

```sh
npm ci --ignore-scripts && npm run build --workspaces
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease /bin/sh -c 'cargo build --locked -q -p deep-show --bin deep-show && cargo build --locked -q -p deep-app --bin deep-app --features test-confirm,test-secrets && mkdir -p target/da1454c && cp target/debug/deep-app target/da1454c/deep-app'
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1454-redraft-5595c --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/1454-redraft-5595c/tsconfig.json
```

- **Builds.** When `target/debug/deep-show` or `target/da1454c/deep-app` is older than a Rust source, the test builds
  both under one `scripts/throttle.mjs build --wait 240` grant: `deep-show` (the canvas core the hub runs) into the
  checkout's target, and `deep-app --features test-confirm,test-secrets`, copied to `target/da1454c/deep-app`, so a
  plain `deep-app` another suite builds later is never the one launched. `read.swift` is compiled beside it; #1806's
  `probe.swift` into its own folder. The prebuild above makes both fresh, so the test needs no build grant.
- **Folders and processes.** Every HOME is a temp folder (#806's `makeHome`); nothing touches the real
  `~/.deepbuild`, `~/.claude`, `~/Library/LaunchAgents` or the login Keychain. Only what the test started is stopped,
  by PID. No network, no model.
- **Lane.** `lane.json`: alone, since the real window shares the screen.
- **The twin by hand.** Apply its one line to `crates/deep-app/src/views.rs`, run the test (it rebuilds the app), then
  put the line back.
- Vitest writes `tests/acceptance/1454-redraft-5595c/node_modules/.vite/` under `--root`; delete it before committing.

## Assumptions a reviewer may revisit

1. "Appears in the real app's window" is read as: on the drawing session's own page (`session/<id>`), the page the
   base draws a session's canvas on, the canvas's pixels show what the session drew. Another place the canvas might
   show (a page of its own from ⌘K) would need its address here.
2. The canvas core rasterizes text into the layer's picture, and the base gives the accessibility tree no node for a
   text item, so the window is read by text recognition of its picture, not by the tree.
3. The document is shown with `doc: null`, so the hub mints its ID, and no world file, so it draws on the app's one
   canvas panel as a person's hub would.
4. A window overlapped by another app's window at a normal or floating level (below the Dock's) counts as covered:
   with the phrase unread, that ends BLOCKED, since a covered window may not redraw. A covered window that still shows
   the phrase passes.
5. 30 s is how long the window is read for the phrase after `deep_show` answers `presented`; the panel follows the hub
   every 100 ms.
