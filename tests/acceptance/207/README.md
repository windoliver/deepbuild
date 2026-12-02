# Acceptance tests for #207: device controls: pens, touches, motion and MIDI through the input seam, and plug-ins' bridges for gear it doesn't read

Written first, blind, from issue #207 (its opening paragraph, its Scope with its "Not in this task" line, its Fields
with their "It can never" lines, its twelve acceptance criteria, its Proof and its Oracle line), the epic #219, the
issues it depends on (#540, #543, #140, #401, #349, #200, #412) and the issues it names (#308, #44, #187, #179, #136),
each for its words only, the eleven design sections the issue links and those they lean on, and the base commit
`19bcacdce526eec2738df454aada22db9e2ea752` (the head of the open pull request for #543, merged with main), by a job
that never saw an implementation; none existed, and no other worktree, branch, pull request or session was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Lean: one file per criterion, each test's name starting `AC<n> #207.<id>`, each file quoting
its criterion in full in the string its tests' names are made from (`criterion(n, text)` hashes it and throws when it
isn't the issue's).

**The Oracle line.** Its upstream tests count only when a runner (#136, open) feeds them our output; there is no
runner, so that lane is not part of this suite: it stays BLOCKED with its one unblock ask, the runner.

## What was read

- The issue as saved (`issue-207.md`, its body byte for byte for the IDs), #219, #540, #543, #140, #401, #349, #200,
  #412, #308, #44, #187, #179 and #136 as saved; no live issue, pull request or other checkout.
- The eleven linked sections (`node scripts/design-section.mjs --issue 207 --all` at the base): Control and input
  track, How it installs, Blocks for extensions that host something live, Extension API, Seam and backend, Control,
  Input track, Input router, focus and gesture serial, Seam and backend: device classes, Control: device, Control:
  device bridges. Beside them: Control: kinds as a registry, Registry and seal: registries, Logic `logic@1`'s read
  region, the `input.replay` check kind (Check input), Ports, Panels' raw input, the Device gate. AGENTS.md,
  CONTRIBUTING.md.
- At the base, for call shapes and conventions only: `crates/deep-show` (`main.rs`'s calls, `seams.rs`'s
  `seam_suite`, `ring.rs`'s `install`, `ports.rs`, `picks.rs`'s `logic` call with `seeks`, `track` and `check`,
  `input.rs`'s events and `view`), `crates/deep-input`, `crates/deep-canvas-input` (`kit.rs`, `session.rs`'s
  planted names), `crates/deep-canvas/src/registry/core_lists.rs` (`device.class@1`'s kit), `crates/deep-logic`
  (`piece.rs`'s read-region slots and write offsets), `crates/deep-player` (`probe()`), `crates/deep-canvas-seams`,
  `packages/contracts` (`checkManifest`, the manifest schema, `extension-api.json`, `hub-slots.json`),
  `packages/extension-host` (`registerPort`, the tally), `scripts/benchmark.mjs`'s exports; the suites `543/`,
  `541/` (its web player in headless Chrome), `539/` (hover as viewer state), `498/gate/` (the gate's `open`,
  `play`, `gate`), `401/` (raw input), `210/` (ports and `install`), `200/` and `606/`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and arithmetic on
them.

## What the base already does, which these tests don't credit

- **`device.class@1`** is declared by the core with a kit of three rules (a fixture at 30, 60 and 120 fps, one track
  hash across them, a byte cap of 128 B or 256 B for an extension's) and its own planted entries
  (`frame_rate_dependent`, `plugin_257_bytes`, `no_fixture`), and no entry. No test here reads those planted
  entries; `ac08` and `ac09` read classes #207 adds (`touches@1`, `test.wide@1`, `ext.test.grip@1`).
- **`control@1`** holds 13 kinds (#543), each passing a kit of five parts (`replay`, `read_region`, `keyboard`,
  `input`, `edges`). `ac08` fails unless it holds 14, `device` among them.
- **The manifest schema's access words** already take `device:<class>` and refuse `device:` (#606). `ac12` fails on
  the base because no manifest can say it uses a device class (`devices` is refused as an unknown field), so the
  word is never required and the manifest that uses `midi@1` with `device:midi@1` doesn't pass.
- **`deep-show`** takes `install` (#401, #210) with panels, sources, actions and ports, `open`/`play`/`gate` (#498),
  the question card (#327, #400), `connect`/`port` (#210), `seam_suite` for the network seam only (#140, #309),
  `logic` with `seeks` and `track` (#213, #548), `view`, `eval`, `export`, `registries`. It knows no `device`
  event, no `bridge` call, no input part of `seam_suite`, no `input.replay` check and no plant this README names; a
  scenario that holds one is answered whole `{"ok": false, "code": "bad_input"}` (exit 0), and an unknown `--planted`
  name the same with exit 2. So on the base every scenario here fails where the test reads the answer.

## Run

```sh
export PATH=$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/207 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=600000 [file]
node node_modules/typescript/bin/tsc -p tests/acceptance/207/tsconfig.json
```

Each file builds what it drives once, in `beforeAll`, and copies the binary into a temporary folder, since a second
feature set rebuilds `deep-show` in place:

| Build | Command | Files |
|---|---|---|
| the app and the input module's proof binary, as the lanes build them | `cargo build --locked --bin deep-show --bin deep-input --bin deep-logic --bin deep-canvas` (then `deep-show` and `deep-input` are copied out) | all but `ac12`; `deep-input` in `ac08` and `ac11` |
| the app without the motion backend | `cargo build --locked --bin deep-show --features test-leave-out-motion-backend` | `ac04`, `ac09` (only once the manifest declares the feature) |
| the app, release | the same four with `--release` | `ac11`, only on a reference Mac at rest |
| #544's assembler | `cargo build --locked` in a copy of `tests/acceptance/544/wat` outside the checkout (its lock file without the `[[patch.unused]]` rows), into `target/acceptance-207-wat/` | every file with a logic item: `ac01` to `ac09`, `ac11` |

`ac10` also starts a static page server (`node -e`) and headless Google Chrome (`CHROME_BIN` or the default path).
`ac12` builds nothing: it imports `packages/contracts/src/index.ts`.

**Safety.** Evidence stores, binaries, Chrome profiles and bundles are temporary folders under the system's, named
`deep-207-*`, removed after each test or file. HOME is neither read nor written; every message prints the checkout
as `<checkout>`, the temporary folder as `<tmp>` and the home folder as `~`. What is started: `cargo`, the
assembler, `deep-show`, `deep-input`, and in `ac10` the page server and Chrome, each a child of the test, stopped
by its own PID (Chrome and the server by their process group) at the end of its test; nothing is stopped by name or
port. No network beyond 127.0.0.1; no model call.

## The surface under test

The issue names classes, layouts, entries, read-region bytes, hashes, refusals, a registry's count, an extension
API call, a manifest word and planted programs, and almost no call. These tests extend the surfaces the family's
suites already drive. **Every name marked *(chosen)* is this job's, the smallest the criteria need; the
implementer builds exactly these, or a dispute goes to a blind redraft.** Times are flicks (705,600,000 a second; a
60 Hz step is 11,760,000). Every `deep-show run` scenario is #543's: one display of 1512 × 982 points at 2×, a 120 Hz
clock (`lead` 2 ms, `check` 0.5 ms), panels `p1` (0, 0, 480, 240), `p2` (480, 0, 480, 240) and `p3` (960, 0, 480,
240), each document in a panel of its own, presented with `deep_show` by the agent session `sess-207`.

### Hardware input: the input seam's test backend `input.test`

The test backend is `deep-show run`'s `input` events (#541, #543): the only input the app's router takes there. It
stands for a platform backend's reading of a class; which sentence it stands for is said per criterion below.

| The backend reports | Event | New or existing |
|---|---|---|
| one input of a first-party class (MIDI from the virtual port, touches, motion) | `{type: "device", class: "<name@major>", value: Value, t}`: `t` the event's platform timestamp in flicks; `value` the class's fields in the class's own units (below). An input that doesn't fit the class (an eleventh contact, a field past its range) is refused: the reply holds a string `code` and names the class (in `class`), and the track gains nothing | **new** *(chosen)* |
| a pen on the pointer's samples | the pointer's `down`, `move` and `up` events (#383) with `pen: {pressure, tilt_x, tilt_y, twist, tool}` and `t` | `pen` **new** *(chosen)* |
| keys | `{type: "key", key}` (Tab, ArrowRight) | existing |
| a press in a panel, which gives it keyboard focus | `down` and `up` | existing |

With `timings: true` on such an `input` call *(chosen)*, its reply holds `timings.backend_ns`: the time in the
binary from taking the backend's event to the entry being in place for the next step's read region.

**A value's JSON form** *(chosen)*: an object of the class's fields by name, integers in the class's units:
`pen@1 {pressure, tilt_x, tilt_y, twist, tool}`; `touches@1 {count, contacts: [{id, phase, x, y, pressure}]}` with
`phase` 0 down, 1 move, 2 up, 3 cancel and `x`, `y` in 1/64 px of the control's view (the panel, whose view is the
page at 1 px a unit); `motion@1 {gyro: [x, y, z], accel: [x, y, z]}`; `midi@1 {port, status, data1, data2}`; a
extension's class, its declared fields. A device entry's `value` on the track is the same form.

**The read region** (Control: device; Logic `logic@1`): a `u32` count, 4 zero bytes, then each entry as a `u32`
player, 4 zero bytes and the class's bytes padded to a multiple of 8. A class's bytes are its fields in the order
the issue's Fields list them (an extension's in its declaration's order, which these tests keep alphabetical too),
little-endian, packed with no padding between fields, arrays element by element: so `touches@1` is 1 + 10 × 12 =
121 B as the design counts it. The tests' programs read `midi@1`'s `status` at +1 and `data2` at +3, `pen@1`'s
`pressure` at +0, `touches@1`'s contact k at 1 + 12k (its `x` at +2, `y` at +6), `motion@1`'s `accel` at +6, and
`ext.test.tilt@1`'s `x` (i16) at +0.

### Documents

A device control is the issue's Fields, as written: `{kind: "device", class: "document" | "viewer", label, role,
device: {class, from?}, fallback?}`; each fixture's fallback is a slider of the same document. A driver reads a
viewer-class device control's latest value by the path `controls/<id>/value/<field>[/<index>/<field>]`, such as
`controls/finger/value/contacts/0/x` *(chosen; #539's drivers read `controls/<id>/hover/0` the same way)*. A
document refused at check answers `outcome: "refused"` with an error issue (`severity: "error"`) whose JSON names
what the criterion says; `module_missing` is that error's `code`.

### `deep-show run`: calls and fields

| Call or field | What the tests send | What they read | New or existing |
|---|---|---|---|
| `track` | `{doc}` | `track` (each entry `{t, seq, control, value, writer, serial}`, and `plugin` for a bridge's entry, whose `writer` is `"plugin"` and `serial` null or absent), `hash` | existing; device entries **new** |
| `logic` | `{doc, steps}`; `seeks: [{to}]`; `track` (a track to replay in place of the hub's); `check: "input.replay"` | `steps[].{step, hash, arrays}` (arrays as `<item>.<name>`), `checkpoints` (the full-state hashes, the base's shape: an object keyed by logic item ID, each a list of `{step, deep_hash, ns}`, such as `{"marble": [...]}`; `ns` is a timing and never compared), `seeks[0].steps[].{step, hash}`; with the check, `check: {kind: "input.replay", verdict: "PASS" \| "FAIL", failures: [{step, …}]}`: the input module's check kind replays the recorded track, compares every step with the record and fails at the first step that differs, naming it | existing; `check: "input.replay"` **new** *(chosen, beside `prompt.agree` and `logic.tuning`)* |
| `seam_suite` | `{seam: "input", class, fixture?: [{t, value}]}`: the class's part of the input suite, on the given recording or the class's own fixture | `{status: "PASS" \| "FAIL", seam, part: <class>, tracks: {"30" \| "60" \| "120": {hash, entries}}, failures: [object]}`: the recording played into a replica at each rate, its track hash and entry count; a failure names the class | **new** *(chosen, beside #140's network part)* |
| `seam_suite` | `{seam: "input", part: "lock", backend: "input.macos" \| "input.web", motions: [{t, delta: [dx, dy]}]}`: the lock part on that backend | as above with `part: "lock"`; for `input.macos` also `locked` (a press in the suite's look piece's view locked the pointer) and `pointer: {before, after}`, the system pointer's screen position read before and after the motions. `input.macos` opens a real window and posts the press and the motions as system mouse events; without a window server it answers `{code: "no_window_server"}`, without the right to post events `{code: "not_permitted"}` | **new** *(chosen)* |
| `install` | `{plugin, manifest}` with `manifest.access.words` (`device:<class>`, approved once) and `manifest.devices: {<class>: Declaration}`, the recorded form of each `deep.registerDevice(class, bridge)` the extension made, as `manifest.ports` is of `deep.registerPort` (#210) | `installed: true` and `devices: [{class, kit: {verdict, rules}}]`, the class kit's result at install; a class the kit refuses refuses the install: `{code, class, …}` naming the rule's numbers (a cap's 256) | existing; `access`, `devices` **new** *(chosen)* |
| Declaration | `{fields: {name: type}, bytes, range: {field: [min, max]}, max_per_step, class, fixture: [{at, bytes}]}`: an extension's own class, its layout and its fixture recorded from its bridge (each entry's arrival in flicks from the recording's start and its bytes in hex); `{}` for a registered class | | **new** *(chosen; `range` is the class's field ranges, the design's "range it declares")* |
| `bridge` | `{plugin, payload: {class, bytes (hex), …}, aim?, timings?}` at `at`: one message the extension's bridge connection delivers at host time `at`; `plugin` is the connection's, never the payload's; any other payload field (`writer`, `serial`, `plugin`, `t`, `seq`) is the extension's word and ignored | taken: `{entry: {t, seq, class, writer: "plugin", plugin, value}}`; dropped (another piece focused, or the 64 waiting full): `{dropped: true, issue: {code: "device.dropped", plugin, class, count}}`, `count` the total dropped for that extension and class; refused (bytes that don't fit the layout, a field out of range, an extension not installed): `{code, class, field?}`. With `timings: true`, `timings.bridge_ns`: from arrival to the entry stamped, checked and queued | **new** *(chosen)* |
| `aim` | `{play: panel}` (the strip's first gesture, #498's `play`), `{answer: option}` (the question card), `{connect: {panel, port}}` (#210's Connect), `{raw_input: panel}` (#401's raw input): the router hands the entry to that target as it would an input | `aimed: {code: "no_serial"}` when the target refuses it for want of a serial; `reached`, where the entry went | **new** *(chosen)* |
| `registries` | | `device.class@1`'s entries, each with `name`, `bytes` (at the entry or in its `value`), its `kit` result, and an extension's class naming the extension; `control@1`'s 14 entries and kit | existing; the entries **new** |
| `gate`, `open` | #498's: `{call: "open", panel, doc, strips}`, `{call: "gate", panel}` | `gate.state`: `suspended` until your first gesture | existing |
| `card`, `port` | #400's, #210's | `card.states[].state`; `port.state` | existing |
| `view`, `eval`, `export` | #539's | the live view's snapshot, the golden's frame, the PNG sequence | existing |

### Start plants and builds

Reached by `deep-show run --planted <name>` (`deep-input`'s `planted` for none), as #308's and #543's are; a plant
the seal must refuse makes the startup exit 2 with `{ok: false, code: "seal_refused", registry, entries, rules}`.
**All names new, chosen:** `input_midi_stamps_at_arrival_frame`, `input_pen_pressure_f32`,
`input_replay_reads_device`, `input_opens_without_backend`, `router_gives_bridge_serial`,
`input_keyboard_skips_fallback`, `input_device_bridge_serial`, `input_device_hardware_no_serial`,
`input_class_129_bytes`, `input_class_kit_skips_range`, `input_macos_cursor_attached` (Wrong programs says what each
does). The cargo feature `test-leave-out-motion-backend` builds the app with no backend that reads `motion@1`, every
other backend as the default build.

### `deep-input`

`{op: "device", class, value, t}` *(chosen)*: one input of a first-party class from the backend, as the `device`
event above; `{op: "key", control, key, t, mods}` is #308's, a key on the control's keyboard path, which for a
device control is its fallback; `{op: "advance", t}` is #308's, with `input_work` counting the input module's units of work in the
frames played, a frame that writes a device entry doing at least one.

### The web player (`crates/deep-player`)

The bundle is `deep-show`'s `export` with `video: {codec: "web"}` (#541), served from 127.0.0.1 and played in
headless Chrome with WebGPU. `probe()` (#541) holds `entries`, `track_hash`, `step` and, **new** *(chosen)*,
`pointer_lock`: `{control}` while the piece holds a lock, else `null`. A press is a DevTools mouse press at the
player's centre; motion is DevTools mouse moves 10 px apart; Esc is a DevTools key press.

### The contracts and the extension API

`checkManifest(manifest)` (`packages/contracts/src/index.ts`) with a manifest field `devices: [<class>]`
*(chosen)*: the classes the package's bridges send, each needing `device:<class>` among `access.words`; a missing
word is an issue whose `actual` is the word. `packages/contracts/extension-api.json` lists `deep.registerDevice`
and `hub-slots.json` its slot, whose `kit` is `device.class@1`. `benchmarks/budgets.json` holds the task
`canvas-device-input` (What the implementer adds).

## Backends: which sentence a test backend stands for

- **Criteria 1 to 4** name no platform. They are held through `input.test`: criterion 1's "virtual port" is the
  test backend's MIDI port 0, each `device` event of `midi@1` one message it delivers; the recordings play through
  it. The macOS backends (GPUI's tablet and trackpad input, the game controller framework, CoreMIDI) and the web's
  are not driven here: this Mac has no pen, pad or MIDI keyboard. "Played into a replica at 30, 60 and 120 fps" is
  the input suite's class part (`seam_suite`), whatever backend it qualifies.
- **Criterion 10** names the macOS backend and the web player: `input.macos` is driven for real through the lock
  part's window and system mouse events, and the web player through Chrome's Pointer Lock API. Its replica sentence
  is the lock part on each of `input.macos` and `input.web`.

## Readings where the issue is silent or pulls two ways

- **The bridge's process.** A bridge is the extension's connection; `bridge` is one message on it, and `plugin` names
  the connection, so the extension's ID comes from it and never from the payload. Arrival is the call's `at`. Focus is
  #401's: a press in a panel gives it keyboard focus.
- **"Replays with the extension off"** is a second scenario with no `install` and no `bridge` call, whose
  `registries` lists no `ext.test.tilt@1`, and whose `logic` call replays the first run's track: its `checkpoints`,
  item by item and each by `step` and `deep_hash`, equal the first run's, which holds some for the logic item `marble`.
- **Criterion 7's four parties** are #498's strip in `p2` waiting on its first gesture (its gate `suspended`), the
  question card (#400), the port `gear`'s Connect (#210) and the raw input of an extension's panel `p3` (#401). The first
  sentence is a plain delivery while the strip waits; each party is also aimed at once.
- **Criterion 8's 14** are the base's 13 and `device`. "Plays from the keyboard alone through that slider": in
  `deep-input`, three Right presses sent to the pen control (#308's `key` op, which names the control the keyboard
  path belongs to) write its fallback slider's entries 2, 3 and 4, yours, and none on the pen control. At the base
  `deep-show`'s keys reach no slider at all, so the app is not where this sentence is held. "Naming both": the
  device control and its fallback, or `fallback` itself when there is none.
- **"Seeking back to 0.25 s"** is 0.25 s into the spread, which starts at 1 s: step 75. "Playing on" is the `logic`
  call's seek, through the next checkpoint; each step it runs has the straight run's hash.
- **"The replay draws the same widths by evaluated value"**: the brush width is a logic array, 1 + 8 × pressure ÷
  65,535 px for the step's last entry; the replay is the track alone given to `logic` in a fresh scenario.
- **"A 30° tilt"**: gravity as `accel` (2048, 0, 3547) in 1/4,096 g, atan2(x, z) = 30.0° within 0.05°.
- **"A test build without that backend"** is the cargo feature above; "a build without it" (criterion 9) is the
  default build with the extension not installed.
- **The 200 notes** are 0.05 s apart from 1 s, each a note-on and a note-off 30 ms later, the note-ons' velocities
  summing to 15,873; every message is an entry, and only note-ons with a velocity count.
- **Criterion 11**: "reaches the piece's next step within one frame" is a wall time, `backend_ns`, since the input
  lead itself is a step; "within 2 ms of arrival (p99)" is the 99th percentile of 200 entries' `bridge_ns`; "gains no
  work per frame" is #543's count, which no load moves.

## Criteria to tests

Test count: 3 + 3 + 2 + 3 + 2 + 4 + 2 + 6 + 3 + 5 + 2 + 3 = 38.

| ID | File (tests) | What it holds |
|---|---|---|
| AC1 `#207.6cabf8c8` | `ac01-midi.test.ts` (3) | (1) 400 messages on the track in order, yours with serials; the logic reads 200 and 15,873 at its last step. (2) The `midi@1` part on the recording: 400 entries and one hash at 30, 60 and 120 fps, PASS. (3) The planted backend: hashes differ at 30 and 120 fps, FAIL, a failure naming `midi@1` |
| AC2 `#207.5151cd95` | `ac02-pen.test.ts` (3) | (1) 16 pen entries, pressure 0 to 65,535 by 4,369; widths 1 at step 0, 9 at the end, each sample's width drawn, never falling; `input.replay` PASS; the track alone replays every step's width. (2) `--planted input_pen_pressure_f32`: the seal's refusal names `pen@1` and `pressure`. (3) `input_replay_reads_device`: `input.replay` FAIL, naming a step of the stroke or after |
| AC3 `#207.69c2a730` | `ac03-touches.test.ts` (2) | (1) 11 entries with the recorded positions; scale 3.0 within 1e-12 at the last step; the seek from step 75 runs at least 5 steps, each with the straight run's hash. (2) Ten contacts taken, eleven refused naming `touches@1`, the track holding only the ten |
| AC4 `#207.1b10cba6` | `ac04-motion.test.ts` (3) | (1) Default build: presented, ten readings on the track, the logic reads 30°. (2) Without the motion backend: refused, `module_missing` naming `motion@1`. (3) That build with `input_opens_without_backend`: presented, and the 30° check fails naming the control `tilt` |
| AC5 `#207.28ec682a` | `ac05-viewer.test.ts` (2) | (1) On a page with an `ink` band over its top quarter, away from the row the tests read, so the export's frames aren't flat for `film.blank`: the live view shows the cursor at 120 px, then at 360 px; the golden after equals the golden before at both; no entry on the track; every export frame is the golden's at both. (2) A logic item reading the slider is presented, and one reading the same control made class document; one reading the viewer control is refused, an error naming `finger` |
| AC6 `#207.c6e7ab3c` | `ac06-bridge.test.ts` (4) | (1) `deep.registerDevice` in the API and the hub's slots with kit `device.class@1`; 80 tilts taken, each `writer: plugin`, `plugin: test`, no serial; the marble reaches 6,000; the extension-off replay lists no class, reaches the goal and has the live run's checkpoints, `marble`'s among them, by `step` and `deep_hash`. (2) A payload saying writer you, serial 7, plugin other, t 0: recorded as the extension's, stamped at or after arrival. (3) 300 B refused naming `ext.test.tilt@1`, nothing on the track. (4) After a press in `p2`, five sends dropped, `device.dropped {plugin: test, class: ext.test.tilt@1, count: 1…5}` |
| AC7 `#207.62ed4635` | `ac07-no-serial.test.ts` (2) | (1) The delivered entry leaves the strip's gate `suspended`; the entries aimed at Play, the card, Connect and raw input are each `aimed.code: no_serial`; the gate stays suspended, the card unanswered, the port closed, raw input not reached. (2) `router_gives_bridge_serial`: at least one failure, each naming the entry by its seq |
| AC8 `#207.88dac7f0` | `ac08-kinds.test.ts` (6) | (1) `control@1` holds 14, the base's 13 and `device`, which passes every kit part. (2) In `deep-input`, three Rights on the pen control write the slider's 2, 3, 4, yours, none on the pen. (3) No fallback: refused naming `stylus` and `fallback`; fallback a device control: naming `stylus` and `tablet`. (4) `input_keyboard_skips_fallback`: seal refused naming `control@1` and `device`. (5) `input_device_bridge_serial` and `input_device_hardware_no_serial`: seal refused naming both, rules holding `input`. (6) `touches@1` 121 B passing its kit; `input_class_129_bytes`: seal refused naming `test.wide@1` and 128 |
| AC9 `#207.d749023e` | `ac09-plugin-class.test.ts` (3) | (1) In a scenario with the suite's clock, 200 B installs with kit PASS and is listed as `test`'s; 257 B refused naming 256. (2) With no extension the grip piece is presented, a send refused, no entry, the logic reads none; a `motion@1` control reading from the input seam (no `from`) on the build without its backend refused `module_missing`. (3) Force 1,000 taken and 5,000 refused naming `force`; with `input_class_kit_skips_range` 5,000 is admitted and the check fails naming `force` |
| AC10 `#207.4b3dc059` | `ac10-pointer-lock.test.ts` (5) | (1) `input.macos`: locked, the pointer unmoved, one hash at three rates with entries, PASS. (2) `input.web`'s lock part: the same. (3) Chrome: the press asks for and holds the lock, `probe().pointer_lock` set, motion writes looks; after Esc (or, where headless Chrome keeps the lock on Esc, the page's `exitPointerLock`, which stands for the browser's own end) the piece holds none and 200 px write nothing. (4) The API removed: no lock, 200 px write nothing. (5) `input_macos_cursor_attached`: the pointer moves, FAIL, a failure naming `input.macos` |
| AC11 `#207.8482c39f` | `ac11-budgets.test.ts` (2) | (1) 60 MIDI notes, one a step, 60 entries and `input_work` above 0; the plain piece's 600 frames `input_work` 0. (2) `budgets.json`'s task, validated against the merge base's; one debug reading of `backend_ns` (the largest of 60) and `bridge_ns` (p99 of 200); then, only on a reference Mac at rest, five release runs judged with `judgeLimit`. Elsewhere `INCONCLUSIVE:` with the reading and the load |
| AC12 `#207.355a8b4f` | `ac12-manifest.test.ts` (3) | (1) `devices: ["midi@1"]` without the word fails with an issue whose `actual` is `device:midi@1`. (2) With it, no issue. (3) With `device:` too, exactly one issue, `actual` `device:` |

### Wrong programs

The merge base fails every test. Each wrong program the criteria plant, in a sentence to plant from:

| Criterion | Name: what it does | How it is reached | The test that fails, and what its message names |
|---|---|---|---|
| AC1 | `input_midi_stamps_at_arrival_frame`: the MIDI backend stamps each message at the first step of the frame it arrives in, not from its own timestamp | start plant | `ac01` (3) passes only when the suite FAILs naming `midi@1` with the 30 and 120 fps hashes apart |
| AC2 | `input_pen_pressure_f32`: the pen@1 backend writes `pressure` as an f32, not the layout's u16 | start plant, refused at the seal | `ac02` (2): the refusal names `pen@1` and `pressure` |
| AC2 | `input_replay_reads_device`: a replay reads the backend's current reading of the control's class instead of the recorded entry | start plant | `ac02` (3) passes only when `input.replay` FAILs naming a step |
| AC4 | `input_opens_without_backend`: a build without the class's backend opens the document and reads zeros for it | start plant on the build without the motion backend | `ac04` (3): `the control tilt reads the acceleration [0,0,0] (1/4,096 g), a tilt of 0°, not the fixture's recorded 30°` |
| AC6 | a bridge payload with `writer: "you"`, a serial, another extension and its own time; a 300 B entry; sends while `p2` is focused | inputs the test sends | `ac06` (2), (3), (4) |
| AC7 | `router_gives_bridge_serial`: the router mints a gesture serial for each bridge entry | start plant | `ac07` (2) passes only when the criterion's check fails, naming `the bridge entry seq <n>` |
| AC8 | `input_keyboard_skips_fallback`: the kit's keyboard part never reads a device kind's `fallback`, so it admits a device kind declared without one | start plant, refused at the seal | `ac08` (4) |
| AC8 | `input_device_bridge_serial` / `input_device_hardware_no_serial`: the device kind's bridge entries carry a gesture serial / its hardware entries carry none | start plants, refused at the seal by the kit's input part | `ac08` (5) |
| AC8 | `input_class_129_bytes`: a canvas module fills `device.class@1` with `test.wide@1` of 129 B | start plant, refused at the seal | `ac08` (6): names `test.wide@1` and 128 |
| AC9 | `input_class_kit_skips_range`: the class kit doesn't check an extension class's field ranges, at install or on a bridge's entry | start plant | `ac09` (3): `the bridge entry of force 5000, outside the range [0, 1000] ext.test.grip@1 declares for its field force, is admitted` |
| AC10 | `input_macos_cursor_attached`: the macOS backend reads the mouse's deltas without detaching the cursor | start plant | `ac10` (5): `the system pointer moved from … to … while locked on the backend input.macos` |
| AC12 | `manifest-skips-device-word`: `checkManifest` doesn't require `device:<class>` for the classes in `devices` | twin, `tests/acceptance/207/twins/manifest-skips-device-word/lines.json` in `twins.json` (`scripts/proof-runs.mjs`'s form) | `ac12` (1): `an issue names the word device:midi@1` |
| AC3, AC5 | an eleventh contact taken; a viewer-class value on the track or in a step | inputs and documents the test sends | `ac03` (2), `ac05` |

Criterion 11 plants nothing. One wrong program for each clause, named here, each the work with one fault:

| Clause | The work with one fault | The test that fails |
|---|---|---|
| a backend's input within one frame | the backend's events are taken only at the next frame's start, a frame late | `ac11` (2) on the reference Mac: `a backend's input reaching the next step against 16.666667 ms: …FAIL` |
| a bridge's entry within 2 ms | each bridge entry is checked by decoding it to JSON and encoding it back, field by field, through the hub's event loop | `ac11` (2): `a bridge's entry at p99 against 2 ms: …FAIL` |
| no work per frame | every frame asks each device class's backend for a reading, whatever the document reads | `ac11` (1): `a piece with no device control does N units of input work over 600 frames, want 0` |

## Gates, none of them a pass

- **Criterion 11's times** are judged only on a reference Mac at rest, from five release runs. Elsewhere, after the
  count, `budgets.json` and one debug reading have passed, `ac11`'s second test fails `INCONCLUSIVE:` with the
  reading and the load; that box stays unticked. No release build is made here.
- **Criterion 10** reads `BLOCKED:` where the lock part answers `no_window_server` or `not_permitted`, where Chrome
  is missing, gives no WebGPU, or refuses the page a pointer lock headless; each message names its unblock.
- **The Oracle line** is BLOCKED until #136's runner exists; not in this suite.
- No Rust toolchain and an assembler that doesn't build are each `BLOCKED:`.

## Not tested, because no criterion reaches it

`deep_kinds`' listing of each class's layout, origin and backends; `max_per_step` and the 64 waiting past it;
`quantize` rules beyond integers; a filter on a device control; the agent's parameter tool on a device control;
present mode's piece; `hands@1` and `body`; the Linux and Windows candidates; a bridge in a match (#179); the
macOS backends of criteria 1 to 4 and the web's device backends. They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- **`crates/deep-show/Cargo.toml`**: the feature row `test-leave-out-motion-backend = […]`, which builds the app with
  no `motion@1` backend.
- **`crates/deep-show`**, **`crates/deep-canvas-input`**, **`crates/deep-input`**, **`crates/deep-player`**: the
  surfaces above, the eleven start plants, `device` in `control@1`.
- **`packages/contracts`**: `devices` in the manifest and its rule; `deep.registerDevice` in `extension-api.json`
  and `hub-slots.json` (kit `device.class@1`).
- **`benchmarks/budgets.json`**: the task `canvas-device-input` with `targets: {backend_step_ms: 16.666666666666668,
  bridge_p99_ms: 2, plain_frame_work: 0}` (the first is `1000 / 60` as JavaScript computes it), `margin: 0.5`,
  `criteria` holding `#207.8482c39f` and an `initialReason` naming #207, with the benchmark the lane runs for it.
- After the work: `tests/acceptance/207/twins/manifest-skips-device-word/lines.json` and
  `tests/acceptance/207/twins.json` mapping `#207.355a8b4f` to `["manifest-skips-device-word"]`. Nothing in
  `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.

## The base run, and what wasn't run

Every file ran once on the base under a test grant (`BASE-FAILURE.txt`): 12 files, 38 tests, all failing at an
assertion or at a refusal the base gives because the behaviour is missing, each file in 1 to 16 s with its
binaries built. #544's assembler was built inside `ac01`'s test grant after a build grant asked for it had waited 44
minutes; `ac04` and `ac09`'s build without the motion backend can't be made at the base. Not run: any test against
an implementation (none exists), the release build and `ac11`'s timed runs, and `ac10`'s macOS lock part with a
real window (the base answers `bad_input` before it opens one). No guess at the change was written. The probes this
job ran outside the throttle were two scenarios on the base's `deep-show` and `deep-input` (whether keys reach a
slider, how `deep-input` answers a device kind) and a parenthesis check of the programs' text; they were deleted.
`node scripts/repo-rules.mjs` prints no `secrets:` line for this folder; the studied-names check prints nothing.
