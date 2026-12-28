# #358.c98ecd01: an installed panel from outside the signed release runs in deep-panel-host

Written blind from issue #358, `docs/technical-design.md` (Dogfooding; Tests written first; Panel; the Decided row "Where agent-built panels run"), `docs/canvas-primitives.md` (Panel runtime and panel host), `docs/extension-guide.md` (`deep.registerView`), `AGENTS.md` and the base commit `32fabf01`. The implementing agent doesn't edit these files; a dispute goes to a blind redraft of this job.

Criterion: "In the real app, a panel `deep install` loads from a package outside DeepBuild's signed release runs in deep-panel-host: the app's process loads none of its scripts, and its tree reaches the window from the host. The merge base mounts it in the app's process and fails, naming the panel".

## Run

```sh
npm run build --workspaces        # once: the hub and the CLI run from dist
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/358/installed --no-file-parallelism --testTimeout=1200000 installed.live.test.ts
```

- **macOS, logged in and unlocked**, with an official Node 24 build, as `tests/acceptance/1454/README.md` says. With Homebrew's Node, `deep install`'s sandboxed package dies, and the test stops `BLOCKED`.
- **The window must be visible and uncovered** while the test reads it, which takes about two minutes. The process that runs the test needs Accessibility and Screen Recording permission, for #1454's `probe.swift`. Without them, the window step stops `BLOCKED`, after the process steps have run. The process steps need no window permission.
- The file builds `cargo build --locked -p deep-app --bin deep-app -p deep-panel-host --bin deep-panel-host -p deep-replica --bin deep-replica -p deep-show --bin deep-show -p deep-hook --bin deep-hook` (dev profile, `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, as #1454's builds). It then runs the plain `target/debug/deep-app` in place, with no `panel-check` feature.
- Homes are temporary folders under `/tmp`, removed after the run. Every process is stopped by its PID: the hub, the app and the CLI runs the test started, and any `deep-panel-host` the app started that outlives it.
- Vitest leaves `tests/acceptance/358/installed/node_modules/.vite`; delete it.

## The surface

Used as it is at the base: `deep hub run`, `deep install <folder>`, `views.installed`, `deep.registerView`, the app's `installed::load` at launch with no flag, `deep-panel-host run --panel <dir> --renders 1 --out <file>`, #1454's `probe.swift` (`windows`, `place`, `front`) with `screencapture` and Vision OCR, and `/bin/ps`.

Pinned here, since the issue doesn't say it:

1. **The app starts the host it ships beside it.** It runs the `deep-panel-host` in its own executable's folder, as a direct child of the app's process, with `--panel <dir>`. `<dir>` holds a `main.js` byte for byte the installed panel's. A copy of the folder, as the base already makes, is fine.
2. **Nothing else of a plug-in panel runs in the app.** That covers evaluating its module, even once, to read anything from it.

## The test

The package `test/burn358` registers one view, `ext.burn358.view`, area `sidebar`, whose `panel/main.js` is a script on `@deepbuild/panel`:

- At module load, it spins a loop a number of times the test sets.
- Its render draws `Burn panel <n>`, with `n` drawn per run, in `#111111` on `#ffffff`.

1. **The cost of loading.** The test calibrates the loop through `deep-panel-host run` alone, timed by `/usr/bin/time -p`, so loading the script costs about 5 s of CPU on this machine, and records what it measured.
2. **The loading panel, in a fresh home.** The test starts a real hub, runs `deep install` on the package, and launches the app with no argument. Then, from outside:
   - within 3 minutes, a `deep-panel-host` child of the app's PID appears, with `--panel` naming a folder that holds the installed `main.js`;
   - that host uses at least 60% of the loading cost in CPU;
   - the window, captured and read by OCR, shows `Burn panel <n>` within 2 minutes;
   - then the app's CPU time and the host's are read.
3. **The same with a quiet panel**, whose loop runs zero times, in another fresh home.
4. **The app's process loads none of its scripts:** the app's CPU with the loading panel exceeds the quiet run's by less than 30% of the loading cost. The host's CPU exceeds the quiet host's by more than 60% of it. Since the script only runs in the host, and the app never evaluates it, the words in the window came from the host's tree.

Every failure starts `panel ext.burn358.view:`.

**The wrong program is the merge base.** It mounts every installed view in the app's process (`crates/deep-app/src/installed.rs`, `mount_panel`), so no `deep-panel-host` child ever appears. The test fails at that first assertion: `panel ext.burn358.view: no deep-panel-host process the app started runs it: the app mounted it in its own process, which used <s> s of CPU`. No twin is needed. `BASE-FAILURE.txt` holds the base run, once the caller has made it.

## Assumptions a redraft may revisit

- **CPU attribution stands for "loads none of its scripts".** No outside tool here sees which files a process reads without root. A script whose load costs seconds of CPU shows where it was evaluated, and an app that evaluated it, even once beside the host, gains that CPU. The thresholds are mine: 60% of the cost on the host, under 30% extra on the app. The app's own CPU between two launches varies by much less than 1.5 s.
- **Words read off the window, by OCR**, stand for "its tree reaches the window". This needs a visible window and the two permissions; a covered window freezes (the app stops drawing).
- **The host is a direct child of the app**, found by `ps`, and gets the panel's folder as `--panel <dir>`, the base host's own interface. A host started through a launcher, or handed the folder another way, fails here.
- **"Outside DeepBuild's signed release"** is a package installed from a temporary folder. No signed release list exists at the base, and the design says a package's own manifest never sets its origin.
- **The module's top-level loop** must be allowed to finish. The design names a `limits.interrupt` with no value. A host that cuts a module's load at under about 5 s of CPU fails this test, and that would need a redraft with a smaller cost.
- **`views.installed` naming each view's origin** is in the issue's Scope, not in this criterion, and isn't asserted here.
