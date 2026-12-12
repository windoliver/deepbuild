# Blind redraft of #1186's AC5, first test: a test bridge playing the camera's track into the piece you focused

Written blind on December 11, 2026, for criterion 5 (`#1186.fc83893a`) of #1186, by a job that saw the issue's body,
the design, the base commit `974eb6fc0` and the first draft `tests/acceptance/1186/` (cherry-picked onto it, tests
only), and nothing that implements #1186: no other branch, commit, pull request, worktree, issue comment or session,
and no other redraft folder. It redrafts only the criterion's first test, "a test bridge registered for hands@1 that
plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its
entries stamped as the plug-in". The criterion's other two tests, the build without a camera backend and the release
build with `camera.clip`, stand in `../1186/ac05-bridge-builds.test.ts`. The implementing agent doesn't edit this
folder (AGENTS.md, Proof).

## The dispute, a fact of the base

The design says a bridge's entries are delivered "only to controls that name the extension on the piece you focused"
(technical design, Device bridge; canvas primitives, Control: device bridges: "on the piece you focused or the one
present mode shows; entries for any other piece are dropped and counted"). At the base,
`crates/deep-show/src/input/device.rs`'s `bridge_call` reads the ring's keyboard focus (`ring_focus`) and drops a send
for any piece but the focused one with `{dropped: true, issue: {code: "device.dropped", …}}`. The first draft's bridge
run installs the plug-in, presents the piece and sends without anything ever focusing it, so every send is dropped on
every program, a right one included.

## What was read

- Issue #1186's body and #3267's body; `AGENTS.md`.
- The design: technical design, the extension table's Device bridge row and its paragraph; canvas primitives, Control:
  device bridges and Input track (a stamp is the first step at or after the input's time, or the first step not yet
  run; a bridge's time is the core's arrival time).
- At the base, for call shapes only: `crates/deep-show/src/input/device.rs` (`bridge_call`),
  `crates/deep-canvas-input/src/device.rs` (`stamp`), `crates/deep-show/src/ring.rs` (`ring_focus`, `route`: a press
  moves keyboard focus to its panel), `crates/deep-show/src/input.rs` (`input_taken` routes a press in a presented
  piece's panel); `tests/acceptance/207/ac06-bridge.test.ts`, which focuses its piece with a click in its panel before
  its bridge sends.
- The first draft: its README (The surface under test), `helpers.ts`, `fixtures.ts` and
  `ac05-bridge-builds.test.ts`.

## What changed from the first draft, and why

- **Your click focuses the piece before the bridge plays.** In the bridge's run, after the install (2 flicks) and the
  piece's presenting (3 flicks), a click in the piece's view at 0.5 s: `input` events `down` then `up` at (24, 24) in
  `p1`, `button: primary`, with no `aim` (`Script.click`, #207's form). That is a press of yours in the panel, which
  gives the piece keyboard focus, as #207's bridge suite does. It comes before the first send: the camera's entries
  start after its press at 1 s, so each send, half a step before its entry's step, is after the click. No camera device
  is in the bridge's scenario, and its `hands` control reads `from: hands-bridge`, so the click starts no camera.
- **Two checks that keep the proof from being empty.** The bridge's run must give as many logic steps as the camera's
  (the first draft compared step by step and passed on a shorter list), and the camera's run must hold full-state
  checkpoints of its logic item `rules` (two empty checkpoint lists would compare equal).
- **Everything else is the first draft's.** The camera's run: the fixture (`handsPiece`) in `p1`, the press on its
  camera control at 1 s, `track` at 22 s, `logic` for 1,320 steps, through `camera.clip` playing the clip. The bridge's
  run: `install` of `hands-bridge` with `device:hands@1`, the fixture reading `from: hands-bridge`, then one `bridge`
  send of each of the camera's `hands` entries, its bytes in hex, half a step before the step it was stamped at; no
  send dropped or refused; as many entries as the camera's, each `writer: plugin`, `plugin: hands-bridge`, no serial,
  at the camera's entry's time; the same logic arrays at every step and the same checkpoints.

## The surface under test

The first draft's (`../1186/README.md`, The surface under test): the cargo feature `camera-clip`, the scenario's
`devices` entry with `backend: "camera.clip"`, the press with `aim: {camera: <control>}`, `hands@1` among the device
classes a manifest's `devices` and `device:hands@1` may name, `bridge` sends of `{class, bytes}` stamped and recorded
as #207's, and a track entry's `bytes` in hex. Nothing new here: the click is #207's `input` call.

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186-redraft-ac5 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1186-redraft-ac5/tsconfig.json
```

macOS with the Vision framework, Node 24, cargo. The file builds `deep-show` once with
`cargo build --locked -p deep-show --bin deep-show --features camera-clip` and #544's assembler, as the first draft's
helpers do, into the checkout's `target/`. Temporary folders are the first draft's (`deep-1186-*`, removed after the
test). It runs alone (`lane.json`): it shares cargo's builds of `deep-show` and the hand-pose detector over the clip.
**Body motion:** the track comes from the clip, whose statement says `drawn`, and is played back by a test bridge;
nobody is recorded, and no real camera is read.

## Criterion to test

| ID | File (tests) | What it holds |
|---|---|---|
| AC5 `#1186.fc83893a` | `ac05-bridge-focused.test.ts` (1) | The camera's run gives `hands` entries and `rules` checkpoints; in the bridge's run, after your click focuses the piece, every send is taken, the bridge's entries are as many as the camera's, each `writer: plugin`, `plugin: hands-bridge`, no serial, at the camera's entry's time, with the same logic arrays at every step, as many steps, and the same full-state checkpoints |

The wrong programs this test refuses: a bridge whose entries carry a serial, are written as you or with another
plug-in's ID, are stamped from the send's own time and not the core's step, or are dropped while the piece holds your
focus; and a replay that differs from the camera's run in any logic step or checkpoint.

## The base run

`BASE-FAILURE.txt`: the one run of this folder at the base, through the throttle, with its outcome.
