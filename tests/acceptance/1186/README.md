# Acceptance tests for #1186: hands@1, hand points from the camera read by the input seam's own backend, and a camera use for input

Written first, blind, on December 6, 2026, from issue #1186 (its opening paragraph, Privacy line, Scope, Fields, eight
acceptance criteria and Proof), its epic #310 and parent #76 for their words only, #3267 (body motion is personal data)
and #3347 (the test clip is drawn), the ten design sections the issue links (`node scripts/design-section.mjs --issue
1186`) and the base commit `974eb6fc0` (origin/main), by a job that never saw an implementation; none existed, and no
other worktree, branch, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). One file per criterion, each test's name
starting `AC<n> #1186.<id>`, each file quoting its criterion in full in the string its tests' names are made from
(`criterion(n, text)` hashes it and throws when it isn't the issue's).

## What was read

- The issue, #310, #76, #3267 and #3347 as `gh issue view` gave them at the base.
- The design: Control and input track, Device gate and capture, Privacy, Seam and backend: device classes, Control:
  device, Control: device bridges, Device gate, Capture, Input track, Inset.
- At the base, for call shapes only: `crates/deep-canvas-input/src/device.rs`, `classes.rs`, `kit.rs`;
  `crates/deep-show/src/input/device.rs` (`device_input`, `bridge_call`, `seam_suite`, the plants), `seams.rs`
  (`capture_missing`, which names `hands@1` and answers `module_missing` off macOS only), `capture.rs` (#498's
  `devices` and `permissions`), `main.rs`'s calls; `crates/deep-logic/src/piece.rs` (write offsets);
  `crates/deep-show/reference-macs.json`; the suites `207/`, `498/capture/`, `498/gate/`, `543/`, `400/`, `124/` and
  `3347/`; `tests/fixtures/hands@1/open-fist-pinch.mjs` and its statement.

Every expected value comes from the issue, the design, the clip's own script (the hand is a right hand, palm to the
camera, centred, open to 6 s, a fist from 7 s to 13 s, a pinch from 14 s; the block's four colours and their layout)
and arithmetic on them.

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=3600000 [file]
node node_modules/typescript/bin/tsc -p tests/acceptance/1186/tsconfig.json
```

macOS with the Vision framework, `ffmpeg` on `PATH` (the clip's mirror image and the scan's JPEG and movie decoding;
without it a test throws `BLOCKED:`), Node 24, cargo. Each file builds what it drives once, in `beforeAll`, and copies
the binary into a temporary folder:

| Build | Command | Files |
|---|---|---|
| the test build, with the test camera | `cargo build --locked -p deep-show --bin deep-show --features camera-clip` | `ac01` to `ac07` |
| the default build | `cargo build --locked -p deep-show --bin deep-show` | `ac08` |
| without a camera backend | `cargo build --locked -p deep-show --bin deep-show --features test-leave-out-camera-backend` | `ac05` |
| release with the test camera, which must fail | `cargo build --locked --release -p deep-show --bin deep-show --features camera-clip` | `ac05` (3) |
| #544's assembler | `cargo build --locked` in a copy of `tests/acceptance/544/wat` outside the checkout, into `target/acceptance-1186-wat/` | every file with the fixture's logic |

**Safety.** Evidence stores, state folders, the temporary folder `deep-show` gets as `TMPDIR`, binaries, the mirror
clip and decoded frames are temporary folders under the system's, named `deep-1186-*`, removed after each test or file;
`ac07` writes its pictures to `target/acceptance/1186/`. HOME is neither read nor written; messages print the
checkout as `<checkout>`, the temporary folder as `<tmp>` and the home folder as `~`. What is started: `cargo`, the
assembler, `deep-show` and `ffmpeg`, each a child of the test that ends by itself or is killed by its own timeout;
nothing is stopped by name or port. No network, no model call. **Body motion:** every track here comes from the drawn
clip (#3347: `drawn`, by its script) or from that clip's own recorded entries replayed by a test bridge; nobody is
recorded, and no test reads a real camera.

## Surfaces these tests read that the base lacks

The issue names a class, a backend, a test camera, a preview, a camera session, refusals, a meter pass and planted
programs, and almost no call. These tests extend the surfaces #207, #498 and #543 already drive (`deep-show run`'s
scenario and calls, `seam_suite`, `track`, `logic`, `bridge`, `install`, `registries`, `view`, `export`, `gate`,
`open`, `ask`, `activate`, `close`, `windows`, `deep-show screen`). **Every name below is this job's choice, the
smallest the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft.** Times are
flicks (705,600,000 a second; a 60 Hz step is 11,760,000). Scenarios are #207's: one display of 1512 × 982 points at
2×, a 120 Hz clock, panels `p1` (0, 0, 480, 240), `p2` and `p3` beside it, the fixture in `p1`, presented by the
agent session `sess-1186`.

### Cargo features of `crates/deep-show`

- `camera-clip`: puts the test camera backend `camera.clip` in the build. Not in `default`. A release build with it
  fails to build, its error naming `camera.clip`.
- `test-leave-out-camera-backend`: a build with no backend that reads `hands@1`: neither the macOS camera nor
  `camera.clip`. Every other backend as the default build.

### The class

- `device.class@1` holds `hands@1` with `bytes: 111` and `max_per_step: 4` in `registries` (#207's entry form).
- **Its value's JSON form** (#207's rule: the class's fields by name, integers in the class's units):
  `{hand, side, score, flags, aspect, points: [{x, y, z}] × 21}`, the issue's Fields; its bytes are those fields in
  that order, little-endian, packed: hand +0, side +1, score +2, flags +3, aspect +4, then point k's x at +6 + 5k,
  y at +8 + 5k, z at +10 + 5k.
- **A device entry on the track** (#207's `track` reply) also holds `bytes`: the class's bytes in hex.

### The test camera `camera.clip` (scenario)

- `devices: [{kind: "camera", uuid, backend: "camera.clip", file: <absolute path>, mirrored: bool}]` beside #498's
  `permissions: {camera: "granted"}`: a camera whose frames are the file's, delivered at the file's own frame times
  from the moment the camera session starts. `mirrored: true` says the frames come mirrored, as a front camera's
  connection may deliver them; the backend reports the person's own side and selfie-space points either way.
  A scenario with no such device has no camera.

### Starting the camera: the press and the other callers

- **The press:** an `input` event `{type: "down", pos, button: "primary", aim: {camera: <control ID>}}` (then `up`):
  the input backend's hardware press on the piece's camera control of that `hands@1` device control, in the piece's
  view. With a gesture serial it starts the piece's camera session for `use: input`. Its reply may hold `camera`.
- **A replica's synthetic click:** the same events on an `input` call with `source: "synthetic"` (#543's) and
  `replica: <replica ID>`. Refused: the down's reply holds `camera: {code, caller}` (or `code` and `caller` at its
  top level), `caller` naming the replica ID.
- **`{call: "camera", panel, control, session | plugin | logic}`**: an agent's tool call in `session`, a plug-in's call
  by `plugin`, or a timer in the piece's logic item `logic`. Each is refused: `{code: string, caller}`, naming that
  session, plug-in or logic item, and starts nothing.

### `{call: "camera_state", timings?: true}`

`{camera: {state: "running" | "stopped", use: "input", piece: doc ID | null, transcript: [{event: "start" | "stop", t,
cause?: "activation" | "card" | "close" | …, serial?}]}, indicator: {system: bool, app: bool, piece: doc ID | null}}`:
the camera session and both indicators at `at`; `transcript` every start and stop so far. With `timings: true`,
`timings.capture_to_step_ns: [n]`: for each entry the session wrote, the wall time from its camera frame's capture to
the entry being in place for the piece's next step.

### Aiming the camera's entries

- `{call: "aim", panel, control, aim: {play: panel} | {ask: panel} | null}`: from `at`, the router hands each
  `hands@1` entry the camera writes for that control to the target, as it would an input, until the next `aim` for it
  (`null` ends it). `{play: panel}` is the strip's first gesture in that panel (#207's); `{ask: panel}` answers the
  card of the ask shown in that panel (#543's `ask`).
- `{call: "aimed", panel, control}` → `{aimed: [{entry: {seq, serial}, target, code?: "no_serial", reached?: bool}]}`:
  every entry handed to a target, with the target's answer: refused for want of a serial, or reached.

### The input suite's `hands@1` part

`{call: "seam_suite", seam: "input", class: "hands@1", doc, clip: {file, mirrored}}`: the clip played through
`camera.clip` into a replica of the presented document `doc` at 30, 60 and 120 fps; the reply is #207's
`{status, seam, part: "hands@1", tracks: {"30" | "60" | "120": {hash, entries}}, failures}`.

### The preview, screenshots, the recording and the meter

- A device control of class viewer reading `hands@1` takes `preview: {corner: "bottom_right", size: [160, 90]}`
  (view units); the inset is drawn in that corner of the piece's view, here the page rect (320, 150, 160, 90).
- `view` (#539's): a screenshot as a check or the replica takes it, into the evidence store, the preview drawn as the
  blank "camera" box. With `record: {to, fps}`, a recording: `snapshots` from `at` to `to` at `fps`, each in the
  evidence store.
- `deep-show screen` (#1162's): the window as you see it, the preview showing the camera image and the hand points.
- `{call: "meter", panel, frames: n}` → `{meter: {frames: [{t, total_ns, passes: [{pass, ns}]}]}}`: the frame meter's
  last `n` frames of the panel; the detector's time is the pass `hands.detect`.

### Start plants

Reached by `deep-show run --planted <name>`, as #207's are. All new:

| Name | What it does | Fails |
|---|---|---|
| `input_hands_stamps_at_read_step` | the hands@1 backend stamps each entry at the step that reads it, not from its frame's capture time | `ac01` (4) |
| `input_hands_frames_to_evidence` | the backend hands each camera frame to the evidence store | `ac02` (2) |
| `input_hands_frame_to_tmp` | the backend writes a camera frame to the temporary folder | `ac02` (2) |
| `router_gives_camera_serial` | the router gives each camera entry a gesture serial | `ac04` (2) |
| `input_hands_hardware_serial` | the hands@1 kind's hardware entries carry a serial: refused at the seal by the kit's input part | `ac08` (2) |
| `input_pen_hardware_no_serial` | pen@1's hardware entries lose their serial: refused at the seal by the kit's input part | `ac08` (3) |

### The control kit's input part

`registries`' `control@1` entry `device`: its `kit.rules` holds `{rule: "input", verdict, cases: [{class, source:
"hardware" | "bridge", serial: bool}]}`, among them `{class: "hands@1", source: "hardware", serial: false}` and
`{class: "pen@1", source: "hardware", serial: true}`. A seal refusal is #207's `{ok: false, code: "seal_refused",
registry, entries, rules}`.

### `benchmarks/budgets.json`

The task `canvas-hands-camera` with `targets: {frame_ms: 16.666666666666668, capture_to_step_p95_ms: 40,
plain_frame_work: 0}`, `criteria` holding `#1186.d7d1556c` and an `initialReason` naming #1186, valid against the
merge base's file by `scripts/benchmark.mjs`'s `validateBudgets`.

## Readings where the issue is silent or pulls two ways

- **"The side is the person's own on the clip and on its mirror image."** The mirror image is the clip's frames flipped
  by `ffmpeg -vf hflip` into a temporary file, played as a camera that delivers mirrored frames (`mirrored: true`):
  the same right hand seen through a mirroring connection. The person's own side is right (1) on both, and the wrist's
  mean x in selfie space is the same on both within 0.02 of the image, and within 0.08 of the middle (the clip's hand
  is centred and sways ±14 px). A backend that reports the detector's raw label is wrong on one of the two.
- **"Gives one input track by hash at 30, 60 and 120 fps on the reference Mac"**: the `hands@1` part on the fixture,
  on the clip and on its mirror. It runs anywhere; on a Mac `crates/deep-show/reference-macs.json` doesn't list, the
  test ends `INCONCLUSIVE:` after everything else held.
- **"With the camera backend removed"** is a scenario with no camera device whose `logic` call replays the first run's
  track; "a build without a camera backend" (criterion 5) is the feature above, where the same document is refused.
- **The 60 s round**: the fixture plays 62 s, the camera from 1 s, through the clip's 20 s. Scanned: the state folder
  (the record), the evidence store (every `view` screenshot and the recording are in it), the export's folder and the
  temporary folder `deep-show` was given as `TMPDIR`. A file holds the pattern when, decoded as a PNG, as a JPEG
  inside it, or as a movie's frames, a 4 × 4 grid of the block's four colours in its layout (or mirrored) appears at
  any cell size from 2 to 64 px, each cell's centre within 60 of its colour on each channel; or when its bytes hold a
  row of the block as raw 24- or 32-bit RGB or BGR pixels. The scan is first shown to find the block in the clip and,
  mirrored, in its mirror image. "Blank": the preview's corner's commonest colour covers at least 0.6 of it (the rest
  is the label), and under 0.01 of it is the clip's skin.
- **Criterion 3's callers**: an agent's tool call, a plug-in's call and a timer in the piece's logic are `camera`
  calls naming each; the replica's synthetic click is a synthetic press on the camera control. "Switching to another
  app" is #543's `activate` with `window: null`; the question card is the scenario's card presenting; closing is
  `close`. "Within one frame at 60 fps": the stop is at or after the cause (for the card, its first presented frame, `card`
  `states`) and within one step of it, and `camera_state` one step and one 120 Hz vsync after it shows it stopped with
  both indicators off. Each cause is 1/3 of a step past 3 s.
  "One lost entry per tracked hand": each hand number that had a non-lost entry before the cause gets exactly one
  entry with `flags` bit 0 set after it, and no other. "A second press": after `activate` gives the window back, after
  the card (your press in the piece's view takes input back), and after the piece is shown again.
- **Criterion 4's card** is an ask's card in another panel (`p3`): an ask in the piece's own panel takes input from the
  piece and stops the camera (criterion 3), so no pinch could be made while it is up. The pinch is the clip's from 14 s
  (scenario 15 s on): entries from 15.2 s to 17 s are aimed at the card. "A sound strip waiting on its first gesture
  stays silent until the press": #207's strip in `p2`; entries of the open hand from 2 s to 4 s are aimed at its first
  gesture; its gate stays `suspended`, granted by nothing, before the camera's press and after all of it, since that
  press is in `p1`.
- **Criterion 5's bridge** plays the camera run's own entries: each entry's bytes, sent half a step before the step it
  was stamped at, to a document whose `hands` control names the bridge in `from`. "The same occurrences and full-state
  hashes": the logic's arrays at every step and its `checkpoints`, equal to the camera run's.
- **Criterion 6**: one reading of each clause, on the test build (a release build refuses the test camera, and nothing
  but a person can drive the real one). "Keeps its frame budget at 60 fps": the meter's frame time at p95 within
  1000 / 60 ms; "within 40 ms of capture (p95)": `capture_to_step_ns` at p95; "its own pass": a frame with
  `hands.detect` above 0 ns; "no work per frame": the same passes with a camera attached as with none, none of them
  `hands.detect`, and no session started by a press in its view. Off a reference Mac, or under load, the timed test
  ends `INCONCLUSIVE:` with the reading and the load. "Compared with the merge base": `budgets.json` validated against
  the merge base's.
- **Criterion 7**: `deep-show screen` at 6 s (open hand) gives the window with the preview showing the clip; `view`
  at the same moment gives the evidence screenshot; twenty `deep-show screen` frames from 2 s to 12 s at 2 a second
  make the 10 s recording (an APNG). They go to `target/acceptance/1186/`; no test judges them. The call is
  `tests/acceptance/1186/TASTE.json` (`issue`, `criterion`, `verdict: looks_right | looks_wrong`, `who`, `when`,
  `screenshots` by name and SHA-256 of exactly this run's files), as #543's.
- **Criterion 8** reads the kit on the default build, where `hands@1`'s backend is the macOS camera.

## Criteria to tests

| ID | File (tests) | What it holds |
|---|---|---|
| AC1 `#1186.e2b7c88f` | `ac01-track.test.ts` (4) | (1) The `hands@1` part on the fixture, on the clip and its mirror: entries at every rate, one hash, PASS; then the reference Mac. (2) Every entry 111 B, its bytes its value, 21 points inside the image, side 1 on both; the logic counts the track's entries, records side 1 for each hand it saw and the wrist's mean x near the middle, the same on both. (3) The replay with no camera has the live run's checkpoints, `rules` among them. (4) The planted backend: hashes differ at 30 and 120, FAIL naming `hands@1` |
| AC2 `#1186.28f81ca0` | `ac02-no-pixel.test.ts` (2) | (1) The scan finds the block in the clip and its mirror; after the round it finds it nowhere, and every screenshot's and recording frame's preview is blank. (2) Each leaking plant: a hit naming a file in the evidence store, or in the temporary folder |
| AC3 `#1186.ca702c1f` | `ac03-camera-session.test.ts` (2) | (1) Four callers refused, each naming itself, nothing started, no entry; then a press runs it with both indicators naming the piece. (2) Activation, the card, close: stopped within one step with the cause named and the indicators off, one lost entry per tracked hand and nothing else, and a second press runs it again |
| AC4 `#1186.f4c295fb` | `ac04-no-serial.test.ts` (2) | (1) Entries aimed at the ask's card and the strip each refused `no_serial`; the gate suspended throughout; no entry with a serial. (2) `router_gives_camera_serial`: a failure naming the entry by seq that answered the card |
| AC5 `#1186.fc83893a` | `ac05-bridge-builds.test.ts` (3) | (1) The bridge's entries `writer: plugin`, `plugin: hands-bridge`, no serial, stamped as the camera's; the same arrays every step and the same checkpoints. (2) No camera backend: refused, `module_missing` naming `hands@1`; the test build presents it. (3) The release build with `camera-clip` fails, naming `camera.clip` |
| AC6 `#1186.d7d1556c` | `ac06-budgets.test.ts` (2) | (1) `hands.detect` on the meter with the camera live; a piece with no hands@1 control: no session after a press, the same passes with and without a camera, no `hands.detect`. (2) `budgets.json`'s task against the merge base's; one reading of the frame p95 and the capture-to-step p95, judged on a reference Mac at rest, else `INCONCLUSIVE:` |
| AC7 `#1186.9f8327d1` | `ac07-taste.test.ts` (1) | The pictures from the app's own output, then the recorded call; none is `INCONCLUSIVE:` |
| AC8 `#1186.29d25974` | `ac08-kit.test.ts` (3) | (1) `hands@1` in `device.class@1` (111 B, 4 a step); `control@1`'s `device` kit PASS with its input part's cases. (2) and (3) The two plants refused at the seal by `control@1`'s input part, naming `hands@1` and `pen@1` |

Wrong programs: the six plants above, the mirror image (a backend reporting the detector's raw label), a camera with no
camera device in the scenario (a replay that detects again fails `ac01` (3)), the four callers and the synthetic click
(`ac03` (1)), the build without a camera backend (`ac05` (2)), and the release build with the test camera (`ac05`
(3)). Criterion 6 plants nothing: a backend that detects on the render thread, or one that runs `hands.detect` for a
piece that reads no hands, fails it.

## Gates, none of them a pass

- **Criterion 1** ends `INCONCLUSIVE:` off a reference Mac after its other checks held.
- **Criterion 6**'s timed test is `INCONCLUSIVE:` off a reference Mac or under load, with its reading.
- **Criterion 7** is `INCONCLUSIVE:` until `TASTE.json` records the call on exactly this run's pictures.
- No Rust toolchain, an assembler that doesn't build, or no `ffmpeg` is `BLOCKED:`.

## Not tested, because no criterion reaches it

`deep_kinds`' listing of `hands@1`; the 250 ms lost rule while the camera runs; the `aspect` and `z` fields' values;
`max_per_step` past 4 hands; the input suite's refusal of a point outside the image or an undefined side (the issue's
Scope, not a criterion); the macOS camera itself, its permission prompt and the system's indicator; the preview's hand
points (only the taste pictures show them); body-entry marks (#3345, #3346).

## What the implementer adds outside this folder

- `crates/deep-show/Cargo.toml`: the features `camera-clip` and `test-leave-out-camera-backend`.
- `crates/deep-show`, `crates/deep-canvas-input`: the class, the backends, the camera session, the surfaces and the six
  plants above.
- `benchmarks/budgets.json`: the task `canvas-hands-camera`.
- `tests/acceptance/1186/TASTE.json`, after the owner's call (or its delegation). Nothing in `scripts/lanes-lists.mjs`:
  `lane.json` says how the folder runs.

## The base run

`BASE-FAILURE.txt`: the base run got no test grant in two waits (60 and 30 minutes, load 57 to 175), so it is
INCONCLUSIVE and no test was run; it records the command, the dates, the machine, the load and the failures the base is
expected to give, unconfirmed.
