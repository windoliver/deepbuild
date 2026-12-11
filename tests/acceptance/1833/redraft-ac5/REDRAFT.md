# #1833 AC5 blind redraft: the Finder Set up tests with a `deep` that ends with its line

AC5's two success tests, redrafted blind at base `1c55869618`. #1833's AC5 is #41's AC17 word for word ("Set up from
an app opened by Finder, on a test account whose `deep` and runtime are only on the login shell's PATH, succeeds;
with a login shell DeepBuild can't read, Set up names it"), ID `#41.fb18eabe`, which #1833 calls `#1833.fb18eabe`.
Written from issue #1833's body and #41's AC17 and scope line (`gh issue view`, bodies only; no comments or linked
pull requests), the design section #1833 links (`node scripts/design-section.mjs --issue 1833`: How it installs),
`AGENTS.md`, `GLOSSARY.md`, the first draft (`tests/acceptance/41/app/finder.test.ts` and `helpers.ts`; that folder
has no `tsconfig.json` or lane file), `crates/deep-app/Cargo.toml` (its plant features, for the twin), and for form
`tests/acceptance/1833/redraft-ac4/` at `08dc767e56` (`REDRAFT.md`, `lane.json`, `tsconfig.json` only). No branch,
pull request, diff, other worktree or session was read.

**What reached this job beyond its inputs.** The dispute, in its instructions: the first draft's two success tests
fail on a right program because their stand-in `deep` exits 0 and prints nothing, which the app's Set up treats as
not finished; the real `deep setup` always ends with its line. For that dispute only I read, at the base,
`crates/deep-app/src/setup.rs` (`set_up`, `deep`, `login_path`), `crates/deep-app/src/main.rs` (what `--set-up` does
with `set_up`'s result), `crates/deep-app/copy/en.json` (`setup.finished_without_a_word`) and
`packages/hub/src/setup.ts`. Both facts hold at the base:

- `set_up` (setup.rs) takes the last non-empty stdout line of `deep setup`; when `deep` exited 0 and printed none it
  returns `Stopped` with `setup.finished_without_a_word`, and `deep-app --set-up` prints `deep-app: Set up finished
  without a word. Press Set up to try again.` to stderr and exits 1 (main.rs).
- `deep setup` ends with `console.log(end.line)` (`packages/hub/src/setup.ts`, the end of `install`), once a row
  that changes an agent's settings ran. One correction to the dispute's wording: there is no `SET_UP_LINE` in
  `packages/hub/src/setup.ts` at the base; the line's one definition (#1455) is `setUpLine` in
  `packages/hub/src/setup-steps.ts`, which `setup.ts` imports and prints.

## What the redraft replaces

| Original (path › describe › it) | Criterion | Why the old expectation no longer holds | Replaced by |
| --- | --- | --- | --- |
| `tests/acceptance/41/app/finder.test.ts` › AC17 #41.fb18eabe Set up from an app opened by Finder › AC17 #41.fb18eabe with /bin/zsh as the login shell and deep and its runtime only on its PATH, Set up succeeds, running that deep with that runtime, reading the login shell once | #41 AC17 = #1833 AC5, `#41.fb18eabe` | Its stand-in `deep`, run as `deep setup`, exits 0 and prints nothing. The installed `deep setup` ends with its one line on stdout, and the app's Set up reads a `deep setup` that exits 0 with no line as not finished (exit 1, `Set up finished without a word`). A right app fails the test only because the stand-in doesn't act as the installed command does | `tests/acceptance/1833/redraft-ac5/finder.test.ts` › the same describe › the same it title with ` (redraft ac5)` |
| the same file › the same describe › AC17 #41.fb18eabe with /bin/bash as the login shell and deep and its runtime only on its PATH, Set up succeeds, running that deep with that runtime, reading the login shell once | #41 AC17 = #1833 AC5, `#41.fb18eabe` | As above | the same file › the same describe › the same it title with ` (redraft ac5)` |

## The one change

The stand-in `deep`, run as `deep setup`, ends with one line on stdout, as the installed command does:
`DeepBuild's hooks are in your agents' settings, watch-only until you approve a project's checks; deep setup --undo
removes it all.` (a line of the shape the design gives, "It tells you in one line what it added and how to remove
it", not a copy of `setUpLine`'s text: no assertion reads its words).

## Kept as they are

- The describe title, word for word; each it title with ` (redraft ac5)`; the criterion ID `#41.fb18eabe`.
- The scene: Finder's launchd environment (HOME, USER, LOGNAME, TMPDIR, SHELL, `PATH=/usr/bin:/bin:/usr/sbin:/sbin`,
  working folder `/`, and only `DEEP_HUB_LAUNCHER` added, a stand-in that starts nothing); the temp-HOME test account;
  the real /bin/zsh or /bin/bash login shell started through a wrapper that logs each start, its profile
  (`~/.zprofile`, `~/.bash_profile`) putting `<tmp>/login-bin` first on PATH; `deep` (a `#!/usr/bin/env node` script
  that logs its arguments and PATH) and `node` only there, with the BLOCKED check that neither is on launchd's PATH;
  `deep-app --set-up` as the Set up click, capped at 150 s.
- Every assertion, with the original's messages: exit 0; `deep` ran once, as `deep setup`; it ran with the login
  shell's PATH; Set up's stdout is not empty; the login shell started once.
- The first draft's `helpers.ts` is imported unchanged (`appBinary`, `cleanup`, `failsWith`, `NODE`, `run`, `script`,
  `shown`, `tempDir`). What the test file needed of `finder.test.ts` is copied, since a test file can't be imported
  without running its tests; its helpers are renamed to say what they do, and its comments are dropped.
- Not redrafted: the three unreadable-shell tests, and every other file of `tests/acceptance/41/`. The originals
  are not edited.
- `tsconfig.json` sets `noUnusedParameters: false`: the imported `helpers.ts` has an unused parameter (`req` in
  `updateServer`). With the option on, `tsc` reports only that line; this folder's files have none.

## The twin, pinned

- **The wrong program:** an app whose Set up runs `deep` on its own PATH, the short one launchd gives it, instead of
  the login shell's. No cargo plant feature of `crates/deep-app` at the base does this (its features plant other
  issues' wrong programs), so it is a stand-in app: `twins/deep-app-runs-deep-on-its-own-path.mjs`, run by a
  `#!/bin/sh` wrapper with this test's Node. As the app does, it takes `--set-up`, reads the login shell's PATH once
  (`$SHELL -l -c 'printf %s "$PATH"'`, naming a shell it can't read), and on `deep setup` exiting 0 with a line prints
  that line and exits 0; else it says Set up stopped and exits 1. Its one wrong step: it runs `deep setup` with its own
  environment, so `deep` is looked up on launchd's PATH.
- **The test:** `AC17 #41.fb18eabe (wrong program) an app that runs deep on its own launchd PATH instead of the login
  shell's fails the /bin/zsh test: Set up doesn't succeed (redraft ac5)`. It runs the
  redrafted success test's body, in the same scene, with the stand-in app in the real app's place, and passes only
  when that body fails with `must succeed when deep and its runtime are on the login shell's PATH` (`failsWith`).
- **How it fails:** at the base run the twin test passed, so the redrafted body failed on the stand-in app at its
  first assertion, `must succeed when deep and its runtime are on the login shell's PATH`: Set up exited non-zero.
  The cause is meant to be that `deep` isn't on launchd's PATH, so the stand-in app's `deep setup` doesn't start
  (`spawnSync deep ENOENT`); the run doesn't print the stand-in app's stderr, so that cause is not seen in it.

## Run

```sh
DEEP_LEASE_WAIT=120 scripts/lease cargo build --locked -q -p deep-app --bin deep-app
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1833/redraft-ac5 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1833/redraft-ac5/tsconfig.json
```

On macOS, with cargo on PATH (`/opt/homebrew/opt/rustup/bin` first) and `npm ci` done. The build first is optional:
`appBinary` builds the app through `scripts/lease` itself and copies it to `target/acceptance-41-app/`. No workspace
build is needed: the stand-in `deep` is found on the login shell's PATH, so the checkout's CLI is never run. The base
run is in `BASE-RUN.txt`: the app built, the folder type-checks, and under a test grant all three tests pass, the
two redrafted success tests on the right app and the twin on the wrong one.
