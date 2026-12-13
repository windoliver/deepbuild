# Acceptance tests for #1809: the menu bar's count is always the count, and a click on it opens the window

Written first and blind, at base commit `2787cb642` (Merge pull request #4992), from issue #1809 (its problem, Scope, four
acceptance criteria and Proof; it has no comments), the design and the base, before any implementation. The implementing
agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
`TASTE.json` is the one file here a person's call changes.

## What was read

- Issue #1809; its epic #1453 named only.
- `docs/technical-design.md`: First-party extensions that ship on by default (the DeepBuild app row: "The menu bar (the
  tray on Windows and Linux) shows one count: its item draws the mark and the number and nothing else, keeps the number
  when notifications are off, and at a click opens the window on the first open ask"); States people see.
- At the base, for surfaces only: `crates/deep-app/src/{main,lib,single,notify,plain,setup}.rs`, `copy/en.json`
  (`views.asks_need_you`), `Cargo.toml` (`env-plants`); the suites `1462` (`real.test.ts`, `shown.test.ts`, `probe.swift`,
  `helpers.ts`), `1531` (its plants and README) and `26` (`helpers.ts`, imported).

## How to run

With Node 24 first on `PATH`, the workspaces built (`npm ci --ignore-scripts; npm run build --workspaces`), cargo on
`PATH`, Xcode's command line tools (`swiftc`), on macOS, in a logged-in, unlocked session whose runner has Accessibility
and Screen Recording:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1809 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/1809/tsconfig.json
```

- **Every file opens the real app.** Each test starts the real `deep-app` on a real hub in a temp home (#26's world, two
  or one asks seeded before the hub starts, setup marked finished), reads it from outside its process with `probe.swift`
  through the Accessibility API, and stops only what it started, by PID. Without Accessibility, Screen Recording or an
  unlocked screen each test fails `BLOCKED: …`, never passes.
- **Builds.** `helpers.ts` builds `deep-app` plain and with `--features env-plants` (then plain again, so the target
  never ends on a plant), with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0`, and copies each out under its own
  name into `$TMPDIR/dd1809-bin-<uid>-<hash of the checkout's path>`, so two checkouts never share a binary. It builds
  `deep-hook` where #26's agent stand-in finds it. `CARGO_TARGET_DIR` is honored for `deep-app`.
- **Notifications.** "Denied" and "allowed" are `DEEP_APP_NOTIFICATION_SETTING=denied|allowed`, the debug build's
  stand-in for the OS's setting (#1457). "Notifies" is the notifier's own line, `deep-app: notified <session> ask:<id>`,
  on the app's error stream (#994), the one surface that sees a notification posted without a bundle.
- **`--root` cache.** Vitest writes `tests/acceptance/1809/node_modules/.vite/`; delete it before committing.

## The surfaces

- **The item's title** is the status item's title as an assistive client reads it: the first element of the app's
  `AXExtrasMenuBar`, else the element at the centre of a status-layer window (level 25) the app owns, its `AXTitle`, else
  its description or value (`probe item`). "Holds 2" means the numbers in the title are exactly `2`.
- **The first open ask** is the ask seeded first, the older of the two. "Opens the window on it" means the app has a
  window again, and its page node's identifier, the window's address (#1460), is `ask/<ULID>` of that ask.
- **The window closed** is ⌘W posted to the app's PID (#1462 holds ⌘W); the app must keep running and list no window.

### The three doors, each driven from outside the process as a person or the OS drives it

1. **A click on the count**: `probe pressitem` sends the status item the press a screen reader sends (`AXPress` on the
   item found as above), the same action a click on an `NSStatusBarButton` performs, without moving your pointer. If a
   menu opens under the item, the probe closes it with `AXCancel` and the door is judged on the window alone.
2. **A Dock click**: `probe dock` finds the app's own icon in the Dock's accessibility tree (an `AXDockItem` whose
   `AXURL` is the binary the test launched) and presses it as a screen reader does. That is the Dock's own click: the
   Dock activates the running app and sends it the reopen event (`kAEReopenApplication`), as for a mouse click.
3. **A second launch**: the same binary started again with the same home and environment, as a person double-clicking
   the app or the login item starting it would. The window is looked for in the first app's process, the one app per
   user (#994); the second process is left to exit and is stopped by PID if it doesn't.

Each door is tried after its own ⌘W, in that order, on one running app, and each failure starts with the door's name.

## Plants

App plants, set the way the base sets them: `DEEP_HUB_PLANT=<name>` in the app's environment, read through
`deep_app::plain::planted` in `deep-app` built with `--features env-plants`. The implementer adds each name; at the base
none exists, so a planted run is the base program.

| Plant | The wrong program it stands for |
| --- | --- |
| `count-gives-way-to-notice` | with notifications off, the item's title reads the notifications notice in place of the count, as the issue says the merge base does |
| `stays-windowless` | once its window is closed, nothing brings it back: a click on the item, a Dock click and a second launch all leave the app windowless |
| `closed-window-stops` | with its window closed the app stops moving the count and stops notifying, until the window comes back |

## Criterion to tests

IDs are `criterionId` in `scripts/proof-change.mjs`.

| Criterion | ID | File | Tests | Wrong program it fails on |
| --- | --- | --- | --- | --- |
| AC1 | `#1809.668c6262` | `count.test.ts` | the title with notifications denied and two asks open holds 2 | `count-gives-way-to-notice`, naming the title |
| AC2 | `#1809.ff4d8019` | `doors.test.ts` | each door, after ⌘W, opens the window on the first open ask | `stays-windowless`, naming each door; the base |
| AC3 | `#1809.c55330ce` | `closed.test.ts` | with the window closed, a new ask (`deep_ask` from the agent stand-in) takes the title from 1 to 2 and is notified | `closed-window-stops`, naming the count and the notification |
| AC4 | `#1809.dda23169` | `shown.test.ts` | the pictures, each state read first; then `TASTE.json` | no call, or a call on other files: `INCONCLUSIVE`; `looks_wrong` fails |

## AC4's pictures

`shown.test.ts` launches the plain app twice on one world with notifications denied and two asks open, forced light and
then dark with `DEEP_APP_APPEARANCE=light|dark` (#1172). Each time it reads the title first (holds 2), pictures the menu
bar around the item's frame (`menu-bar-item-<look>.png`), closes the window, presses the item, checks the window is on the
first open ask, and pictures that window by its window ID (`window-from-item-<look>.png`). It writes them with `run.json`
(the app binary's SHA-256) to the screens folder: `$DA1809_SCREENS`, else `$TMPDIR/dd1809-screens-<uid>`, which no
cleanup removes. No criterion reads a picture. A person records the one taste call in `TASTE.json` (verdict, who, when,
and each file's SHA-256); without it on exactly this run's files the test reads `INCONCLUSIVE`, never passes. The menu
bar itself follows the system's appearance, not the app's, so the item's two pictures differ only if the system's does.

## Disputes and assumptions a redraft may revisit

1. **"Holds 2"** is read strictly: the title's numbers are `2` and nothing else, so a title that adds a time or another
   number fails. The design's "the mark and the number and nothing else" is not read beyond that.
2. **The first open ask** is the older of two open asks, Needs you's order (oldest first).
3. **The Dock door** needs the Dock to list the unbundled binary with its path as `AXURL`. If a macOS release stops
   doing so, the door fails naming the Dock's list; a redraft may send the reopen event to the PID instead.
4. **The second launch** is judged on the first process's window; a right program that kept the second process as the
   app, with its own window, would fail here.
5. **The status item on this Mac.** At the base the unbundled `deep-app` shows no status item to an assistive client:
   no `AXExtrasMenuBar` value and no status-layer window (`BASE-FAILURE.txt`, and #1462's Disputes 9). AC1, AC3, AC4 and
   the first door then fail naming the missing item, never pass. A redraft may make that `BLOCKED` once something
   outside the app can tell "macOS keeps it out of the menu bar" from "the app makes none".

## Files

- `helpers.ts`: builds, the probe, the real app, the worlds, the doors and the judges. Imports `../26/helpers.ts`.
- `count.test.ts` (AC1), `doors.test.ts` (AC2), `closed.test.ts` (AC3), `shown.test.ts` (AC4).
- `probe.swift`, `TASTE.json`, `tsconfig.json`, `lane.json`, `BASE-FAILURE.txt`.
