# Acceptance tests for #5943: a trusted project's pack that doesn't load says so in the app

Written blind at `e85beb58f445b9fec643bdcadb37c9ce7e52de83`, from issue #5943, the design and the base commit only. No
branch, worktree, pull request or session for #5943 was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #5943: its problem, Scope and three criteria.
- `docs/technical-design.md`: Malicious extensions (Threats), Declared edges, Dogfooding; AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/workspace-actions.ts` (`enteredProject`),
  `packages/hub/src/core.ts` (where a `session.start` hook enters the project), `packages/extension-host/src/host.ts`
  (`enterProject`, conformance), `packages/hub/src/install.ts` (`deep install`), `project.trust` in
  `packages/hub/src/trusted-actions.ts`, `crates/deep-app/src/notice.rs` and `installed.rs` (#1462's notice for a view
  that doesn't load).
- Suites 1462 (the real app read as an assistive client reads it), 26 (hub, agent stand-in), 4477 (packages that
  replace an installed one) and 67 (project packs), for conventions.

## Criteria and tests

All three are in `notice.test.ts`, one test each.

| Criterion | Test | What it drives |
| --- | --- | --- |
| `#5943.79305862` | first test | `acme/notes` installed with `deep install`; a trusted project whose pack `acme/team-notes` replaces it; the real app open; a Claude Code session starts in the project. Within 60 s, and read 30 s or more after the start, exactly one notice names `acme/team-notes`, and it names `acme/notes` and `deep install <project>/pack`. |
| `#5943.77011e49` | second test | The same world. First session: one new notice naming the pack. A second session with the pack's bytes unchanged: no new notice in 30 s. Then the pack's `index.ts` changes (digest stamped again, same id and version) and a third session starts: exactly one new notice. |
| `#5943.7d1ed1f8` | third test | A trusted project whose pack `acme/ledger` registers the check kind `acme.stray` that its manifest doesn't declare, so it fails conformance. One notice names `acme/ledger` and gives its reason, read as the words naming `acme.stray`. |

## The surfaces, pinned here

1. **The app is open first.** The real `deep-app` (a plain build) in a temp home whose setup is finished, on #26's real
   hub in that home (`deep hub run`, the OS confirmation is the `DEEP_HUB_TEST_CONFIRM` file holding `confirmed`). It is
   launched and its window placed before the session starts.
2. **A session starting in the project** is #26's agent stand-in sending Claude Code's `SessionStart` hook from the
   project folder, as Claude Code does. A second session is a new session ID in the same folder, after the first's
   `SessionEnd`.
3. **Trusted** is your answer through the hub's `project.trust`, as you, before the app opens. **Installed** is
   `deep install <folder>`, as you.
4. **A notice** is #1462's: a node of the window whose accessibility identifier is `notice` or starts with `notice:`,
   read from outside the app's process by `../1462/probe.swift` (`tree`). Its words are its title, description and
   value. A notice names something when its words hold it.
5. **A new notice** is one whose identifier wasn't among those already seen naming the pack. #1462's notice takes a new
   identifier each time it is shown, the same words included, so a second showing reads as new even when the words
   match the first's.
6. **The command** is `deep install ` and the pack folder's real path, `<project>/pack`, as the issue's example gives it.
7. **Bytes changed** means `index.ts` changed and the manifest's `digest` stamped again; id and version stay
   `1.0.0`.
8. **Its own reason**: the conformance failure names what broke it, here the undeclared check kind `acme.stray`. The
   test doesn't require that the notice leaves out `deep install`.

Bounds: a notice has 60 s from the session's hook being acknowledged to appear; counts are read 30 s or more after the
start, so a second notice that comes late is still seen. A second session with the same bytes is watched 30 s.

## Why each fails on the base

At the base `enteredProject` catches the refusal and writes it to the hub's error stream only; nothing reaches the app.

- First test: `noticesNamingThePack` is 0, `namesWhatItReplaces` and `namesTheCommand` false.
- Second test: `firstSession` is 0 and `thirdSessionChangedBytes` 0, against 1 and 1.
- Third test: `noticesNamingThePack` 0 and `givesItsReason` false.

Each failure message holds the window's notices and the tail of the hub's log, where the base's
`deep hub: the packs of … didn't load: …` line shows the refusal did happen.

## How to run

On macOS, logged in and unlocked, with the test process holding Accessibility and Screen Recording (as #1462's real
tests need), Node 24 first on `PATH`, the workspaces built and cargo on `PATH`:

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/5943 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5943/tsconfig.json
```

`../1462/helpers.ts` builds `deep-app` and `deep-hook` with cargo (into its per-user temp folder), compiles
`probe.swift` and stops only the processes it started, by PID. Without the permissions or an unlocked screen the tests
stop `BLOCKED: …`, never pass. Every HOME is a temp folder under `/tmp/dh26-*`; no model, no network.

`lane.json` runs the folder alone: it builds binaries with cargo, starts a hub that runs `deep-hook` from `target/`,
and drives a real window on the screen.
