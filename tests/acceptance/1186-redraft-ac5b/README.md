# Blind redraft b of #1186.fc83893a, its first test: a bridge for hands@1 plays the camera's track

Written blind on December 11, 2026, from issue #1186's body, the words of #310, #76, #3267 and #3347, the design
(`docs/technical-design.md`: Control and input track, Device bridge, Device gate and capture, Privacy;
`docs/canvas-primitives.md`: Control: device, Control: device bridges, Input track), `AGENTS.md` and the base
`974eb6fc0` with the first draft (`37deb4ec72`, `tests/acceptance/1186/`) cherry-picked on it. No implementation, pull
request, issue comment, other branch or other redraft was read; nothing implements #1186 in the tree this was written
in. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

It replaces the first test of the first draft's `ac05-bridge-builds.test.ts` and keeps its name, starting
`AC5 #1186.fc83893a`. That file's other two tests (the build without a camera backend, and the release build with
`camera.clip`) stand as written.

## What was read

- The first draft: `README.md` (the surface under test), `helpers.ts`, `fixtures.ts`, `ac05-bridge-builds.test.ts`.
- At the base: `crates/deep-show/src/input/device.rs` (`install_devices`, `bridged`, `bridge_call`: a send is stamped at
  the first step at or after its arrival and delivered only to the focused piece, else dropped with `device.dropped`),
  `crates/deep-canvas-input/src/device.rs` (`stamp`), `crates/deep-show/src/ring.rs` (`route`: a press gives its panel
  keyboard focus), `crates/deep-show/src/picks.rs` (`logic`'s steps, arrays named `<item>.<write>`, checkpoints), and
  #207's bridge suite `tests/acceptance/207/ac06-bridge.test.ts`, which gives a piece focus with a click in its panel.

## What changed from the first draft, and why

- **Focus.** The design delivers a bridge's entries "only to controls that name the extension on the piece you
  focused" (Device bridge), and at the base a send while no piece has your focus is dropped with `device.dropped`. The
  first draft's bridge run pressed nothing, so a right program dropped every send. Both runs now click in `p1` at
  0.5 s, as #207's suite does: the bridge run so its piece has focus while the bridge sends, the camera run so the two
  runs' own input is the same and differs only in where the hands@1 entries come from.
- **Nothing equal by being empty.** The comparison could pass with both runs reading nothing. The camera run must now
  step the logic 1,320 times, its `rules.entries` at the last step must count every hands@1 entry its track stamps by
  then, and it must hold full-state checkpoints of `rules`; the bridge run must step as many times.

Kept from the first draft: the fixture (`handsPiece`, its `hands` control naming `hands-bridge` in `from` for the bridge
run), the bridge's install with `device:hands@1`, each recorded entry's bytes sent half a step before the step it was
stamped at, and the judgement: every send taken, as many entries as the camera's, each `writer: plugin`,
`plugin: hands-bridge`, no serial and stamped at the camera's entry's time, the same arrays at every step and the same
checkpoints.

## Test (`ac05-bridge.test.ts`)

| Test | What it holds |
| --- | --- |
| `AC5 #1186.fc83893a a test bridge registered for hands@1 that plays the same recorded track drives the fixture to the same occurrences and full-state hashes, every one of its entries stamped as the plug-in` | The camera's run, focused, records hands@1 entries its logic counts; a test bridge, with the piece focused, plays them back to the same stamps, arrays and checkpoints, every entry stamped as the plug-in with no serial |

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186-redraft-ac5b --no-file-parallelism \
  --testTimeout=1200000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1186-redraft-ac5b/tsconfig.json
```

macOS with the Vision framework, Node 24 or later, cargo. It builds `deep-show` with `--features camera-clip` once (the
first draft's `prebuild`) and copies it out of `target/`; the camera run plays the drawn clip (#3347) through
`camera.clip`. Files go to temporary folders named `deep-1186-*`, removed after the test. No network, no model call.

`lane.json` runs the folder alone. `BASE-FAILURE.txt` holds the base run.
