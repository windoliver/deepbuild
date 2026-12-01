# #358, blind redraft of the window test for `#358.c98ecd01`

Written blind, at base commit `32fabf012`, by a job that saw only the inputs below. No earlier draft of this test,
dispute about it, later commit or pull request was read. The implementing agent does not edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

## What this job was given

- Issue #358's body: Scope, Fields, the six acceptance criteria, Proof, Depends on.
- The design: `node scripts/design-section.mjs --issue 358` (Threats; Panel; Panel runtime and panel host);
  `docs/technical-design.md` (Dogfooding, Tests written first, the Decided row "Where agent-built panels run");
  `docs/canvas-primitives.md` (Panel runtime and panel host); `docs/extension-guide.md` (`deep.registerView`); and
  where the design and the base say how a `sidebar` view opens: as a page of its own from ⌘K and the View menu
  (`crates/deep-app/src/installed.rs`, `views.rs`, `open.rs`, `actions.rs`, `commands.rs`).
- `AGENTS.md` and `GLOSSARY.md`.
- The owner's direction for this redraft: a sidebar panel opens as a page from ⌘K and the View menu.

## The criterion

> In the real app, a panel `deep install` loads from a package outside DeepBuild's signed release runs in
> deep-panel-host: the app's process loads none of its scripts, and its tree reaches the window from the host. The
> merge base mounts it in the app's process and fails, naming the panel

Its ID is `#358.c98ecd01`, carried by the one test in `hosted.test.ts`.

## What the test does

1. Builds `deep-hook`, `deep-replica` (the hub's `panel@1` kit runs it), `deep-panel-host` and `deep-app` into the
   checkout's `target/debug`, one `cargo build --locked -p <crate> --bin <crate>` each, `deep-app` last.
2. Twice, each in a fresh temp home with its own `deep hub run`: writes a package `test/lantern` made by the test (so
   on no signed release's list), whose view `ext.lantern.view` is a `sidebar` panel that imports only
   `@deepbuild/panel`. The panel's script, as it loads, fills a byte array of N MiB and keeps it, and draws
   `Lantern panel holds N MiB`. The first home gets N = 0, the second N = 192. Each is installed with `deep install`.
3. Starts `target/debug/deep-app` with no flag, at the reference window, and opens the panel's page as a person does:
   ⌘K posted to the app's PID, the view's name typed, Return. It repeats that for up to two minutes, since the view
   reaches ⌘K only once the app has read the hub, until the window's pixels read the panel's words.
4. While the page shows, reads the process table: the app's footprint (`top`'s MEM, the physical footprint, which
   counts compressed pages) and every process named `deep-panel-host` under the app or the hub, with its footprint.

It passes only when both pages drew their words, a `deep-panel-host` ran under the app or the hub, the host's
footprint grew by at least 144 MiB (three quarters of 192) from the empty panel to the full one, and the app's grew
by less than 96 MiB (half of 192). The empty panel is the control: the same package, page and steps, with only the
script's bytes changed, so the app's own drift between two launches is not read as the panel's.

## How to run

macOS, a logged-in, unlocked session, with the app's window visible and uncovered: a covered GPUI window stops
drawing, and its pixels would say nothing. The process that runs the test needs Accessibility (keys posted to the
app, its window list) and Screen Recording (the window's pixels). Without them, or when the window never draws ⌘K's
query, the test stops `BLOCKED`, never passes. It needs an official Node 24 build first on `PATH` (a Homebrew Node
can't run a sandboxed package: `deep install` then reads `BLOCKED`), the workspaces built (`npm ci`,
`npm run build --workspaces`), cargo and Xcode's command line tools. Leave `CARGO_TARGET_DIR` unset: the hub's kit
looks for `deep-replica` under the checkout's `target/`, and the test builds there.

Build first, so the test's own builds are no-ops inside the lane's 20 minutes:

```sh
for c in deep-hook deep-replica deep-panel-host deep-app; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p $c --bin $c
done
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/358-redraft-c98ecd01 --no-file-parallelism --testTimeout=1200000 hosted.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/358-redraft-c98ecd01/tsconfig.json
```

One test, two app launches, two hubs; about 5 to 8 minutes once built. Homes are under `/tmp`; only the hub, the
app and the commands the test started are stopped, by PID. Nothing touches the real `~/.deepbuild`. Vitest writes
`node_modules/.vite/` under the folder; delete it before committing.

## What the merge base does, and the failure expected there

At the base, `installed::load` mounts every listed view in the app's process at launch, and a `sidebar` view is a
page by its name in ⌘K and the View menu. So both pages draw their words, no `deep-panel-host` runs, and the app's
footprint carries the 192 MiB. The test fails at its one assertion with:

```
panel ext.lantern.view: no deep-panel-host process ran under the app (pid …) or the hub (pid …) while its page showed
panel ext.lantern.view: the app's process loaded its script: the app's footprint was … MiB with the 192 MiB panel against … MiB with the empty one, … MiB more, at least 96
```

A program that starts a host and still mounts the panel in the app fails on the second line; one that starts a host
but runs the script elsewhere fails on the host's growth; one whose host never sends a tree the window draws fails on
the page's words. Every line starts with `panel ext.lantern.view:`. This test has not run: this job may not build or
run tests.

## Pinned here, which the issue doesn't say

1. **The route to the panel.** A `sidebar` view opens as a page from ⌘K, listed by its view name, as the base does
   (#1461, #1462): ⌘K, the name typed, Return. The View menu lists the same page; the test doesn't use it, since a
   menu bar can overflow past the notch on a laptop screen.
2. **What "its tree reaches the window" is read from.** The window's pixels, read as words (Vision OCR of a capture
   by window ID). The panel draws a number its script computes from the bytes it holds, so the words come from the
   script that holds them.
3. **What "the app's process loads none of its scripts" is read from.** The physical footprint of the app and of the
   host, as `top` reports it, against the control. A script that runs in the app's process puts its 192 MiB there.
4. **What the host is.** A process whose executable is named `deep-panel-host`, a descendant of the app's or the hub's
   process, running while the page shows.
5. **Where the host is found.** The app is `target/debug/deep-app`, with `deep-panel-host` built beside it in the same
   target folder; an app that looks for its host anywhere must find it there.
6. **Outside the signed release.** A package the test writes and installs with `deep install` is on no release's
   list, so by the design it is a `plugin` panel and runs in the panel host.
7. **The panel stays inside the host's limits.** 192 MiB is under the design's 256 MiB heap limit; the work is done as
   the script loads, not in a render.

## Assumptions a later redraft may revisit

- That filling 192 MiB as the script loads is allowed: a host that counts loading against the 4 ms update budget, or
  refuses it, would leave no tree and fail this test on the page's words, not on where the script ran.
- That a covered or hidden window is detected by ⌘K's query never reaching the pixels; a window that drew the query
  and then froze would fail, not block.
- That two launches of the same build, at the same window size with the same page open, differ in footprint by much
  less than 96 MiB.
- That the host is a descendant of the app or the hub; a host started some other way (by launchd, say) is not found.
- That `top`'s MEM is the physical footprint on the macOS this runs on.
- The helpers it imports: `App` from `../1462/helpers.ts` (launch, keys posted to the PID, window list), and
  `captureWindow`, `ocr`, `reads`, `sees` from `../1454/helpers.ts`, each suite's `probe.swift` compiled once.
