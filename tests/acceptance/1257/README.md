# Acceptance tests for #1257: camera follow

Written first, blind, from issue #1257 (its opening paragraph, its Scope, its Fields with their "It can never" line,
its seven acceptance criteria and its Proof line), the epic #310, the issues it depends on (#543, #457, #424, #493,
#172, #1897), the design sections `node scripts/design-section.mjs --issue 1257` prints, and base commit `513165b9d`,
by a job that never saw an implementation; no other worktree, branch, pull request or session was read. The base was
read for call shapes only. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). One file per criterion, each test's name starting `AC<n> #1257.<id>`,
each file quoting its criterion in full in the string its tests' names are made from.

**The base run has not been made (`BASE-FAILURE.txt`).** The base build under a build grant was still compiling
when its 60-minute bound ended it (666 crates built, no error, load average 29 to 40). A second attempt got no
grant within 10 minutes. What ran at the base: the typecheck (exit 0) and `vitest list`, which collected all 8 tests
and so ran every file's criterion hash. No test has run against a `deep-show`. The test messages were written from
the base's code and never seen fire, and no twin has been tried.

**Disclosure.** The blind worktree had no `node_modules`. The typecheck and `vitest list` ran with a symlink to the
main checkout's installed packages, which was removed before the commit. `node scripts/repo-rules.mjs` gave no FAIL.
It gave two BLOCKED lines: that install lacks `playwright`, and `deep-physics` is not built.

## What was read

- The issue's body, saved as it was when the job began; the criteria are hashed from it.
- The design sections: Camera `camera@1`: goto and edge pan (where `camera.follow` is defined), Camera `camera@1`:
  framing, Selection (session state), Check input: loop kinds: camera paths, Export: web player.
- The sibling suites for their surfaces and their shapes: `tests/acceptance/543/` (the viewer control `camera.goto`,
  the scenario envelope, the taste call), `tests/acceptance/1217/` (a viewer setting that must never reach the track,
  the export and data hashes, the web player in headless Chrome), `tests/acceptance/457/` (camera paths' readings),
  `tests/acceptance/172/` (`probe()`).
- At the base: `crates/deep-show/src/input.rs` (events, the `presented` frames and their `camera`),
  `crates/deep-show/src/input/camera.rs` (goto only), `crates/deep-canvas/src/camera.rs` (`Pose`, orbit, framing),
  `crates/deep-canvas/src/scope.rs` (drag, framing to a bounding sphere).

## Where the issue and the design part

- **Camera paths and the viewer's camera.** The design's camera-paths check reads the cameras a document or a shot
  moves and "can never … check the camera you move as a viewer"; the issue says "the loop's camera-paths check reads
  every followed frame". The issue is the narrower and later word, so criterion 2 holds a camera-paths reading for
  every followed frame of the session, and checks the clearance itself from the frame's camera pose as well, so the
  criterion does not hang on which of the two the check's reading means.
- **The bounding radius.** The issue says "`distance` × the entity's bounding radius" and does not say which bound.
  The base frames an item by its box's bounding sphere (`scope.rs`, `frame`: the half-diagonal's length), so the
  tests take the same: a 2 m cube's bounding radius is √3 m.
- **The spring.** The issue says "a critically damped spring ... in closed form" and "eases the distance over 0.55 s";
  the design gives no settling rule. Reading: `ease` is the time the remaining change takes to fall to 2% (see
  Derivations).

## Run

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1257 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1257/tsconfig.json
```

Each file builds `deep-show` with `cargo build --locked --bin deep-show --no-default-features --features full` and
copies it out of `target/debug/` into its own temporary folder. `ac06` needs Google Chrome (or `CHROME_BIN`);
`ac06` and `ac07` run on macOS only, as the issue's "Runs on" line says.

## The surface under test

Almost all of it is new. Every name marked *(chosen)* is this suite's pick where neither the issue nor the design
names one; the implementer meets it or disputes it through a blind redraft.

| What | Shape | Status |
|---|---|---|
| the follow control | `controls.ride: {kind: "press", class: "viewer", label, role: "button", verb: "camera.follow", follow: {distance: "mid", radii: [3, 8, 20], ease: 0.55, clear: 0.25}}`; the issue's Fields, on the shape of #543's `camera.goto` press | **new**; the control's ID `ride` *(chosen)* |
| picking and following | an `input` call's event `{type: "control", control: "ride", value: {entity: "truck", distance: "close" \| "mid" \| "wide"}}`; `value: null` ends the follow | the `control` event exists; its value for a follow *(chosen)* |
| the session state | `state.following`: `{entity: "truck", distance: "mid"}` or `null`, in the reply of `scope` and `input` | **new**; the issue's `following: {entity: ID, distance} \| none`, `none` written as `null` *(chosen)* |
| the camera each frame | `{call: "presented", panel: "p1"}`'s `frames[]`: `{vsync, rev, t, camera: {position, target, azimuth, elevation, distance, fov, view_width, zoom}}` | existing |
| the camera's state | `scope`'s `state.camera` with the same fields | existing |
| the drag | `input` events `down` / `move` × 5 / `up` over 0.25 s from (480, 270) by (60, −20) px | existing |
| camera paths | `{call: "camera_paths", panel: "p1"}` → `paths: [{vsync, t, measure: "clearance", item, value}]`, one clearance row per presented frame of the panel, `value` the least distance in m to `item`'s bounds | **new** *(chosen)*, on #457's row shape `{shot, t, measure, item, value}` with `vsync` for `shot` |
| reduced motion | the scenario's `reduced_motion: true` | existing (#543) |
| track, data, export | `{call: "track", doc}` → `{track, hash}`; `{call: "eval", doc, t, data_hash: true}` → `data_hash`; `{call: "export", doc, out, video: {codec: "png_seq"}, frame_rate: [6, 1]}` → `receipt.frame_hashes`; `video: {codec: "web"}` for the bundle | existing (#172, #1217) |
| the player's host | `<deep-player>.follow(id, distance)` (the design's name), awaited; then `currentTime` set to each of the app's frame times and `probe()` read after two animation frames | `follow` **new**, in the design; the seek-and-read *(chosen)* |
| the player's camera | `probe().camera: {position, target, …}`, the app's pose fields | **new** *(chosen)*; the design's `probe()` lists `values by stable ID` and no camera |
| the window's picture | `deep-show screen` with `{…scenario, out, t, scale}` (#1162) | existing |

## Fixtures

`fixtures.ts`, `circling(n, options)`: a scene document, 960 × 540 frame, 40 s span at 60 frames a second, camera
`cam` (perspective, fov 40°, orbit azimuth 30°, elevation 25°, distance 120 m about (0, 1, 0)), a sky, a sun, a
400 × 400 m road plate at y = 0, and `truck`, a 2 m `slab@1` cube driven round a 50 m circle about the origin by two
drivers on time, x = 50 cos(0.24 t), z = 50 sin(0.24 t): 12 m/s. With `bridge`, a 16 × 1 × 60 m concrete slab whose
underside is 6 m above the road, across x = 0 from z = 20 m to z = 80 m, so the truck passes under it at
t = (π/2)/0.24 ≈ 6.54 s. With `lift`, a document slider `lift` that raises a 1 m block (for criterion 5's real
entries). `ac07` takes the same at the reference window, 1512 × 982.

## Derivations

- 12 m/s on r = 50 m: ω = 12/50 = 0.24 rad/s; one lap is 2π/0.24 ≈ 26.18 s.
- The bounding radius of a 2 m cube: √3 ≈ 1.732 m. So close, mid and wide are 5.196, 13.856 and 34.641 m from the
  entity.
- The projected radius at depth z: focal × r / z, with focal = (wider side / 2) / tan(fov / 2) (the base's own,
  `camera.rs`); the mid distance's size is focal × r / (8 r) = focal / 8 ≈ 164.8 px on the 960-wide frame, within 10%.
- 2% of the view's height: 10.8 px on 540. A frame late at 12 m/s is 0.2 m of travel at 13.856 m, ≈ 0.83° of view,
  up to ≈ 19 px on the 960-wide frame (focal 1318.8 px) when the travel is across the view: past the bound, so the twin
  fails. The tests judge by the bound, never by a
  reading of their own.
- The spring: x(t) = Δ (1 + ωt) e^(−ωt), with ω fixed so the remainder after `ease` = 0.55 s is 2% of Δ:
  (1 + ωT) e^(−ωT) = 0.02 gives ωT ≈ 5.83, ω ≈ 10.6 /s. The largest change one 60 Hz step may make is
  max over t of x(t) − x(t + 1/60); for Δ = 13.856 − 5.196 = 8.660 m that is ≈ 0.56 m.
- Flicks: 705,600,000 a second; a 60 Hz frame is 11,760,000.

## Criteria to tests

A criterion's ID is `#1257.` and the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed.
Each file's `criterion(n, text)` hashes the text it quotes and throws when it isn't the issue's. Test count: 8.

| ID | File (tests) | What it asserts |
|---|---|---|
| AC1 `#1257.172daaec` | `ac01-circling-mid.test.ts` (1) | Follow at mid from 0.5 s; `state.following` holds it; every 60 Hz frame from 2.5 s to 30.5 s is presented, the truck's center projects within 10.8 px of the frame's center, and its bounding radius within 10% of focal / 8; each miss names the frame |
| AC2 `#1257.155b74b2` | `ac02-bridge-clearance.test.ts` (1) | The bridge fixture followed at mid to 12 s; under the bridge `state.following` still holds; camera paths give a clearance row for every followed frame, each above 0.25 m; each frame's camera is more than 0.25 m from the road's, the deck's and the truck's boxes; the first frame inside is named first; the camera moved in from mid in some frame, so the fixture reached the clearance |
| AC3 `#1257.fd3e2779` | `ac03-distance-switch.test.ts` (2) | (1) Mid at 0.5 s, close at 4 s: at mid before; the first frame after is under 10% of the way; halfway through 0.55 s on its way; from 0.55 s after within 2% of close; no step changes the distance by more than the spring's step. (2) Under reduced motion every frame after the switch is at close within 1e-4 m |
| AC4 `#1257.e2faca48` | `ac04-drag-ends.test.ts` (1) | Follow from 0.5 s, the drag at 5 s; `state.following` is mid just before, `null` after; a second run with no follow whose camera starts at the pose `state.camera` held just before the drag, under the same drag: every presented frame after it at the same vsync has the same position and target within 1e-6 m |
| AC5 `#1257.839013b1` | `ac05-hashes.test.ts` (1) | Two sessions with the two slider entries at 1.5 s and 3.5 s, one following mid from 0.5 s and wide from 2.5 s: the track holds 2 entries, data differs across the times, the export holds 36 frames; track hash, the six data hashes and the 36 frame hashes equal between used and unused |
| AC6 `#1257.45926f1b` | `ac06-web-player.test.ts` (1) | The app follows at mid from 1 s and exports the web bundle; in headless Chrome on WebGPU the host calls `follow('truck', 'mid')`, and at each of the app's frame times from 1 s to 4 s `probe().camera` matches the app's position and target within 1e-5 m |
| AC7 `#1257.a74f6cad` | `ac07-taste.test.ts` (1) | The taste call (below) |

### Wrong programs

The merge base fails every test. The issue's Proof plants two wrong programs; each is a twin the implementer plants
after the work, as `twins/<name>/lines.json` listed in `twins.json` (`scripts/proof-runs.mjs`): the work with a few
lines replaced, reached by no environment variable, flag or name the shipped program takes.

| Criterion | The wrong program, in a sentence to plant from | How it is reached | The test that fails, and what its message names |
|---|---|---|---|
| AC1 | `follow-reads-pose-a-frame-late`: the follow takes the entity's drawn position from the frame before the one it draws | twin | `ac01` (1): `frame <k> (t = <s> s): the truck's drawn center is <px> px from the view's center, more than 2% of the view's 540 px height (10.80 px)` |
| AC2 | `follow-without-clearance`: the follow keeps the eased pose as it is, never moving in along the view line | twin | `ac02` (1): `the first frame inside: frame <k> (t = <s> s): the camera-paths check reads <m> m to bridge, not above 0.25 m` (or the same frame named from the camera's pose), and the camera never moving in from mid |

## Gates, none of them a pass

- **Criterion 7** is `INCONCLUSIVE:` until `tests/acceptance/1257/TASTE.json` records the call on exactly this run's
  pictures, and on a platform other than macOS.
- **Criterion 6** is `INCONCLUSIVE:` off macOS, and `BLOCKED:` with no Google Chrome or no DevTools port.
- No Rust toolchain is `BLOCKED:`.

## The taste call

`ac07` takes, from the app's window at the reference window (1512 × 982 at 2×) with `deep-show screen`, after the
same `deep_show` and `input` calls as a run whose replies show the follow held: `follow-close.png`, `follow-mid.png`
and `follow-wide.png` at 4 s, `bridge-pass.png` at 6.54 s, and `follow-and-drag.apng`, ten frames from 0.5 s to 6 s
of a mid follow with the drag at 5 s, two a second. It writes them under `target/acceptance/1257/` and prints their
SHA-256s. They are attached to the pull request and shown in the session; whoever judges them (AGENTS.md, Delivery:
delegated) writes `tests/acceptance/1257/TASTE.json`:
`{"issue": 1257, "criterion": "#1257.a74f6cad", "verdict": "looks_right" | "looks_wrong", "who", "when" (ISO 8601),
"maker": {"person": …} | {"agent": …}, "screenshots": {<name>: <sha256> × 5}, "note"?}`. `looks_wrong` fails; a
call on other pictures is `INCONCLUSIVE`. No other file takes a picture or reads the call; `ac07` checks that.

## Readings where the issue leaves a choice

- **"Followed at mid"** is a control event on the follow control naming the entity and the distance at 0.5 s; picking
  by a click is not exercised, since the criteria name the follow and not the pick.
- **"After the first 2 s"**: 2 s after the follow starts, through 30 s of it, at 60 frames a second on a 60 Hz display.
- **"Its drawn center"** is the truck's box center at the frame's `t`, projected through the frame's camera; the
  frame's camera is the camera it was drawn with.
- **"Every mesh's bounds"** are the road's, the deck's and the truck's boxes; the plate is taken as a box of zero
  thickness at y = 0.
- **"Eases the distance over 0.55 s"**: see Derivations; "the distance" is the camera's distance to its target.
- **"Lands in one frame"**: every frame from the first after the switch is at close.
- **"A scripted drag at 5 s"**: a press at 5 s, five moves and a release 0.25 s later. **"The orbit's for the same
  drag"**: the same document with its camera's orbit set to the pose `state.camera` gives just before the drag, the
  same drag, compared from the release on.
- **"A session with follow used and unused"**: the same calls, the follow events present or absent; the entries are
  slider entries, so the track and the data are not empty.
- **"The same session"** in the player: the bundle of the app's document, followed from the same time at the same
  distance, read at the app's frame times.
