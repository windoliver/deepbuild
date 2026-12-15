# Acceptance tests for #5719: a notice you click to dismiss leaves the window

Written blind at base commit `b62be64306` from issue #5719 (the problem, Scope, criteria 1 and 2, Proof) and the design
(`docs/canvas-primitives.md`, Frame clock and scheduler), before any implementation. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job. Criterion 3 is a kit test on a real `App` and
`Window` that ships with the change, so it isn't here.

## What was read at the base

`crates/deep-app/src/notice.rs` (`show`, `dismiss`, the id `notice:<n>`), `actions.rs` (`hub_write`, whose refusal is one
notice), `crates/deep-shell/src/ui/app.rs` (`refresh_windows`), `crates/deep-replica` (its README, `src/drive/frames.rs`,
`mod.rs`, `see.rs`, `hubcopy.rs`), and the suites `1546` (the `frames: "dirty"` replica and its report), `1462` (how a notice
reads in a snapshot) and `4439` (`hub.state: "failing"`).

## The surface

`deep-drive`, launched with `frames: "dirty"` on #1546's record through #1546's `Replica`, imported. Each frame of its clock
draws only what the window asked for, as a real window does, and `see` reads the last frame drawn. `close` answers, for each
step, the frames of the clock it passed, the frames drawn, and whether the last drawn frame equals a forced one.

## The journey, the same for both tests

1. Open a session, set the replica's copy of the hub to `failing`, and press ⌘. (Pause). The write fails, so the window says
   so in one notice.
2. Two seconds of the clock. The second one must draw no frame with the notice up, so the fixture draws nothing on its own and
   the frames counted after the click are the click's.
3. Click the notice by its id, `see`, then one second of the clock with no input.

Every step before the click must be equal. A step that isn't is the fixture's fault and fails with the node that differs.

- **AC1**: after the click `see` holds no `notice:<n>`, and the click's step is equal. The two together say the notice is in
  neither the drawn frame nor the forced one.
- **AC2**: the notice is gone first, so the click drew a frame. The second after it passes 60 frames and draws none.

No planted twin: the wrong program for both is the merge base, as the issue says. `BASE-FAILURE.txt` is its run.

## How to run

macOS, with `cargo` on `PATH`, after `npm ci` and `npm run build --workspaces --if-present`:

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5719 --testTimeout=3600000
npx tsc -p tests/acceptance/5719/tsconfig.json
```

#124's helper builds `deep-drive` with `--features env-plants` into this checkout's `target/`, so `lane.json` has the suite
run alone (`binary`). Replicas run in temporary homes and are stopped by PID. Nothing touches your `~/.deepbuild`.
