# Acceptance tests for #1638: the camera you move in 3D

Written first, blind, from issue #1638 (its opening paragraph, its Scope, its eight acceptance criteria and its Proof
line), the epic #241, the issues it depends on (#457, #543), the design sections
`node scripts/design-section.mjs --issue 1638` prints, and base commit `8e14a71eb`, by a job that never saw an
implementation; no other worktree, branch, pull request or session was read. The base was read for call shapes and
conventions only. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). One file per criterion, each test's name starting `AC<n> #1638.<id>`, each
file quoting its criterion in full in the string its tests' names are made from.

**The base fails all 15 tests (`BASE-FAILURE.txt`)**, run once under a test grant on the final files, each at an
assertion of its own: AC1 to AC6 at the refusal of the new `user` fields (`unknown_field` for `fling`, `idle_turn`,
`move` and `drag`; `out_of_range` for `pivot: "free"`), AC7 at `state.axes` and the tree's markers, and AC8 at an
empty selection, with all 41 cubes of the analytic list named. The typecheck exits 0.

**Disclosure.** The blind worktree had no `node_modules`; `npm ci --prefer-offline` installed them there (not
committed), and its install scripts did not run for `better-sqlite3`, `fsevents` and `unrs-resolver`, which no file
here uses. The base build ran under `scripts/lease` into a scratch `CARGO_TARGET_DIR`; the helpers read
`CARGO_TARGET_DIR` when it is set and the checkout's `target/` otherwise. The fixtures were checked against the base
where the base can present them: the projection the marquee's analytic list uses matched render-back's boxes of the
200 cubes within 0.21 px, render-back drew none of the hidden or zero-opacity cubes, and a golden, render-back, the
live view and an export's first frame of the plain-sky crate were the same picture with four uniform corners.
`node scripts/repo-rules.mjs` gave no FAIL and `secrets:` PASS; it gave one BLOCKED line, `physics-build`: this
worktree's `target/` holds no `deep-physics`. `node scripts/alone-lint.mjs` and `node scripts/public-text.mjs` pass.
No twin has been tried, and no test has run against an implementation.

## What was read

- The issue's body, saved as it was when the job began; the criteria are hashed from it. #241, #457 and #543 beside
  it.
- The design sections: Camera `camera@1`, Selection (session state), Check input: loop kinds: camera paths.
- The sibling suites for their surfaces and shapes: `tests/acceptance/1257/` (the closest: `camera_paths`, a planted
  walker-like twin "naming the first frame inside", the scenario envelope, track and golden hashes),
  `tests/acceptance/543/` (`motion`, `pointer_lock`, Esc, focus by panel, the key event's `code` and `phase`),
  `tests/acceptance/457/`.
- At the base: `crates/deep-canvas/src/camera.rs` (the `user` fields and their refusals), `scope.rs` (the drag, the
  selection, focus), `crates/deep-show/src/input.rs` and `input/camera.rs`, `input/actions.rs` (the key event's
  `code` and `phase`), `ask.rs`, `access.rs` (`see`), `evidence.rs`, `crates/deep-canvas-loop/src/paths.rs`,
  `crates/deep-canvas-scene3d/src/follow.rs`.

## Where the issue and the design part

- **`pivot: orbit | free`.** The design's field is `user.pivot: target | eye`, and the base refuses any other value.
  The issue names `orbit | free`. Reading: `free` is a third value, and the issue's `orbit` is the design's `target`;
  the tests write `pivot: "free"` and never write `orbit`.
- **`pan.on`.** The design says "a pan moves the target in the view plane"; the issue adds `pan.on: view | ground`.
  The tests write `pan: {on: "ground", bounds: "none"}`; `bounds` is the design's.
- **The new `user` fields.** The design's `user` lists `turn, tilt, pitch, zoom, zoom_rate` (and `pivot`, `yaw`,
  `pan`, `zoom_at`); the base refuses any other key with `unknown_field`. `fling`, `idle_turn`, `move` and `drag` are
  the issue's, written as the issue spells them.
- **"Move without a shot, navigation or your input."** The design's camera can never do that; the idle turn does it by
  the issue's word. The issue is the narrower and later word.
- **Camera paths and the viewer's camera.** The design's camera-paths check "can never … check the camera you move as
  a viewer"; criterion 3 reads the walker by it. As #1257's suite did, criterion 3 asks for a clearance row for every
  presented frame of the walked panel.
- **Walls.** The design says `pivot: eye` "never moves it, so in a room your input can't take it through a wall";
  `move: walk` moves the eye by the issue's word, kept out of walls by `radius`.
- **"Exactly the cubes" and "drawn items".** The criterion selects "exactly the cubes" whose centres project inside;
  the Scope's marquee selects every drawn item whose centre projects inside. A fixture with a floor under the cubes
  would set them apart: a floor's centre is at the view's centre, inside the marquee, so a program following the Scope
  would select it and fail a list of cubes. The fixture holds only the 200 cubes, so the two readings name the same
  list. (Raised by the implementer before the suite landed; the first draft had a floor slab, `ground`.)
- **The camera's up.** No field names it; the Selection design's 3D view pose is "eye, target and up in f64". The
  tests read `state.camera.up` (chosen) for criteria 4 and 5.

## Run

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1638 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1638/tsconfig.json
```

Each file builds `deep-show` with `cargo build --locked --bin deep-show` and copies it out of `target/debug/` into
its own temporary folder, which is why `lane.json` keeps the folder alone (`binary`). Every call goes through
`deep-show run`: one JSON scenario on stdin, one answer line `{ok, replies}`.

## The surface under test

Every name marked *(chosen)* is this suite's pick where neither the issue nor the design names one; the implementer
meets it or disputes it through a blind redraft.

| What | Shape | Status |
|---|---|---|
| the fling | `user.fling: {decay: 0.3}` | **new**, the issue's |
| the idle turn | `user.idle_turn: {after: 4, rate: 6}` | **new**, the issue's |
| walk and fly | `user.move: {walk: {eye: 1.6, radius: 0.3, speed: 1.4}}`, `user.move: {fly: {speed: 5}}` | **new**; the tagged object form *(chosen)*, as the point control's `on: {plane: {y}}` is written |
| the free pivot | `user.pivot: "free"` | **new** value |
| the ground pan | `user.pan: {on: "ground", bounds: "none"}` | `on` **new**; `bounds` existing |
| the drag | `user.drag: "pan"` | **new**, the issue's |
| the camera's up | `state.camera.up: [x, y, z]`, the camera's own up in f64, unit and perpendicular to the view | **new** *(chosen)* |
| the axis widget | `state.axes: {markers: [{axis: "+x" \| "-x" \| "+y" \| "-y" \| "+z" \| "-z", pos: [x, y]}]}`, `pos` the marker's centre in window px | **new** *(chosen)* |
| a marker's announcement | a node of `see`'s `tree` per marker whose `name` names its axis with its sign (`+X`, `plus X`, `positive X`; `-X`, `−X`, `minus X`, `negative X`), its `id` the `state.focus` Tab gives it | **new**; read as the name read on focus *(chosen)* |
| the marquee | a primary drag in a 3D view with `mods: ["shift"]`; the selection in `state.selection` | the gesture *(chosen)*; `selection` existing |
| walk and fly keys | `input` `{type: "key", code: "KeyW", key: "w", phase: "down" \| "up"}`: W forward, S back, A left, D right; Q and E appear only among AC4's random inputs | the key event #543's; the bindings *(chosen)* |
| look in walk and fly | a press in the view locks the pointer, as #543's mouse look does; `{type: "motion", delta}` turns; Esc releases | the lock on a press in walk and fly *(chosen)*; the rest #543's |
| the secondary drag | `down` / `move` / `up` with `button: "secondary"` | the field in the scenario's events; read by the base's points only |
| focus | a press in a panel gives it keyboard focus; a key sent to a panel without it does not reach it | existing |
| camera paths | `{call: "camera_paths", panel}` → `paths: [{vsync, t, measure: "clearance", item, value}]`, one row per presented frame | existing (#1257) |
| presented frames | `{call: "presented", panel}` → `frames: [{vsync, t, camera}]` | existing |
| pointer lock | `{call: "pointer_lock"}` → `{held, transcript: [{t, event, cause}]}` | existing (#543) |
| reduced motion | the scenario's `reduced_motion: true` | existing |
| track, golden, render-back, export, live view | `track` → `hash`; `eval` with `pixels: true` → `snapshots[0].sha256`; `render_back` at rev 1; `export` with `video: {codec: "png_seq"}`; `view` → `snapshot.sha256`; pictures read from the evidence store | existing |
| point and ask | `ask` with no pointer → `message.attachment: {handles: ["doc:<doc>#<id>"], precision}` | existing |

## Fixtures

`fixtures.ts`, each a scene document at 480 × 240 with a sky, a sun and two lit materials; fov 40° across the wider
side.

- `turntable(n, user, options)`: a perspective orbit camera about (0, 0.5, 0), azimuth 30°, elevation 20°, distance
  8 m, `turn` and `tilt` 0.25°/px; a 20 × 0.2 × 20 m floor under y = 0 and a 1 m crate. `mark` adds a document toggle
  `mark` (for AC2's track); `bare` leaves out the floor; `PLAIN_SKY` has one colour top and low (for AC7's pictures).
- `house(n)`: a 12 × 16 m house of two rooms: a floor under y = 0; four outer walls 2.6 m high and 0.2 m thick at
  x = ±5.9 and z = ±7.9; a hall wall at z = 0 with a 1 m doorway from x = −0.5 to 0.5 under a lintel from 2.1 m to
  2.6 m. The camera starts at (−2, 1.6, 5) facing −z.
- `field(n)`: a 40 × 0.2 × 40 m floor and four 1 × 4 × 1 m pillars at (±10, ±10); `pan: {bounds: "content",
  margin: 0}`, so the pan bounds are (−20, −0.2, −20) to (20, 4, 20). The camera starts at (0, 2, 10) facing the
  origin.
- `cubes(n)`: 200 cubes of 0.4 m in a 20 × 10 grid and no other part (no floor), x = −9.5 + (k mod 20),
  z = −4.5 + ⌊k / 20⌋, seen from (0, 12, 16). Every k ≡ 6 (mod 13) is driven 0.5 m along +x by a driver on time
  (`<x> + 0 * t`), so its evaluated centre is not its authored one; every k ≡ 3 (mod 7) is `visible: false`; every
  k ≡ 5 (mod 11) is `adjust: {opacity: 0}`.

## Derivations

- Flicks: 705,600,000 a second. 30, 60 and 144 Hz vsyncs meet every 1/6 s (117,600,000 flicks).
- AC1: 13 moves of 5 px every 1/120 s is 600 px/s; v = 600 × 0.25 = 150°/s, so the coast is v·τ = 45° in all and
  45 (1 − e^(−5/3)) ≈ 36.50° at 0.5 s. The press is at 127/120 s, so the release is at 7/6 s, a common vsync, and the
  readings at 1/6, 1/3, 0.5, 1 and 2 s after it are too. A per-frame lerp with factor 0.05 keeps 0.95^15 ≈ 0.46 of the
  remaining turn after 15 frames at 30 Hz and 0.95^72 ≈ 0.025 after 72 at 144 Hz: about 24° and 44° in, so the poses
  differ.
- AC2: 6°/s is 12° from 5 s to 7 s after the last input; one 60 Hz frame of it is 0.1°.
- AC3, the route from 1 s (W forward −z, S +z, A −x, D +x, at 1.4 m/s; a walker stops 0.3 m from a wall):

  | From (s) | Key | Held (s) | Ends at (x, z) |
  |---|---|---|---|
  | 0 | W | 5 | (−2, 0.4): the hall wall |
  | 5.5 | S | 0.5 | (−2, 1.1) |
  | 6.5 | D | 2/1.4 | (0, 1.1) |
  | 8.5 | W | 8 | (0, −7.5): through the doorway to the north wall |
  | 17 | S | 1 | (0, −6.1) |
  | 18.5 | A | 5 | (−5.5, −6.1): the west wall |
  | 24 | D | 1 | (−4.1, −6.1) |
  | 25.5 | S | 3 | (−4.1, −1.9) |
  | 29 | D | 6 | (4.3, −1.9) |
  | 35.5 | S | 3 | (4.3, −0.4): the hall wall |
  | 39 | W | 1 | (4.3, −1.8) |
  | 40.5 | A | 4.3/1.4 | (0, −1.8) |
  | 44 | S | 6 | (0, 6.6): back through the doorway |
  | 51 | W | 1 | (0, 5.2) |
  | 53 | A | 2 | (−2.8, 5.2) |
  | 56 | D | 2 | (0, 5.2) |

  The doorway leaves 0.5 m each side of x = 0 and the lintel 0.5 m above the eye. The eye moves for about 42 s of
  the 60, over 2,500 frames at 60 Hz; the test asks for at least 1,800 and an end within 0.05 m of (0, 1.6, 5.2),
  which allows a frame of travel (0.023 m) at each of the two odd-length key holds.
- AC4: 5 m/s for 0.75 s is 3.75 m. The view from (0, 2, 10) to the origin dips atan(2/10) ≈ 11.3°, so W held reaches
  the bound y = −0.2 after 2.2 / (5 · sin 11.3°) ≈ 2.24 s; 21 s of it ends on a bound.
- AC5: four drags of 180 px straight down at 0.25°/px turn 180°, over the pole; each 4 px move turns 1°, so a smooth
  up turns about 1° a move, and a flip at the pole about 180°.
- AC6: at elevation 35° the view's top edge looks atan(tan 20° · 240/480) ≈ 10.3° above its centre, so all of the
  view is ground.
- AC7: from azimuth 30°, elevation 20° to 90°, 0°; at base the pose at azimuth a and elevation e puts the eye at
  target + d (cos e sin a, sin e, cos e cos a), so 90°, 0° is the +X side.
- AC8: the marquee is (64, 20) to (306, 150) in panel px. The analytic list projects each cube's evaluated bounds'
  centre (its base centre + 0.2 m in y) through the pose `state.camera` gives just before the marquee, with
  focal = (480 / 2) / tan 20° (the base's, `camera.rs`). It selects 41 cubes; 8 hidden and 5 zero-opacity cubes
  project inside it; driven `cube-084` projects inside by its evaluated centre and outside by its authored one; no
  centre is within 2.27 px of an edge.

## Criteria to tests

A criterion's ID is `#1638.` and the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed.
Each file's `criterion(n, text)` hashes the text it quotes and throws when it isn't the issue's. Test count: 15.

| ID | File (tests) | What it asserts |
|---|---|---|
| AC1 `#1638.d3845089` | `ac1-fling.test.ts` (2) | (1) The same drag released at 600 px/s at 30, 60 and 144 Hz: the drag turns 16.25°; at 1/6, 1/3, 0.5, 1 and 2 s after release the azimuth is a₀ + v·τ·(1 − e^(−t/τ)) within 1e-6° at each rate, and `state.camera` 0.5 s after release is the same text at all three, the 30 Hz and 144 Hz poses named first when they differ. (2) A press 1/6 s after release: its reply holds the fling's azimuth at 1/6 s within 1e-6°, and the pose 0.5 s and 1 s later is the same text |
| AC2 `#1638.1da87a29` | `ac2-idle-turn.test.ts` (2) | (1) A pointer move at 1 s: the pose 0.5 s, 2 s and 3.99 s after is one pose; it has turned by 4.5 s, at 6°/s from 5 s to 7 s within 1e-6°; a move at 8 s after: one frame later within 0.1° of where the turn had reached, then the same pose at 2 s and 3.9 s. Under reduced motion every reading is the first. (2) Two sessions with the toggle entries at 1.5 s and 3.5 s, one left idle and one kept from idling by moves at 5, 7 and 9 s: the idle one has turned by 9.5 s; the track holds 2 entries; track hash and the goldens at 0, 5 and 9.5 s equal between them |
| AC3 `#1638.2ec45e69` | `ac3-walk.test.ts` (2) | (1) The 60 s route above: every presented frame of it has the eye 1.6 m up within 1e-6 m and a camera-paths clearance row of at least 0.3 m, the first frame inside named first; at least 1,800 frames; the least clearance within 0.05 m of 0.3 m; the end within 0.05 m of (0, 1.6, 5.2). (2) Two panels: a press locks the pointer; a look of 40 px turns the camera; W held 0.5 s moves it 0.7 m; Esc releases the lock with cause `esc` and later motions move nothing; with focus in p2 a W and a motion sent to p1 move nothing; with focus back W moves it 0.7 m again |
| AC4 `#1638.6e7aefe9` | `ac4-fly.test.ts` (2) | (1) W held: from 0.25 s to 1 s the eye moves at 5 m/s within 1e-6 m/s along the view direction; every 0.25 s for 21 s the eye is inside the pan bounds, and it ends on one. (2) A press, then 1,000 random inputs (seed 1638): motions up to ±30 px and W/A/S/D/Q/E presses and releases; after each, `up` has length 1 within 1e-9 and meets the view direction at a dot product within 1e-9 of 0, and the eye is inside the bounds; the looks turn the camera more than 10° |
| AC5 `#1638.b8bfe338` | `ac5-free-pivot.test.ts` (2) | (1) 1,000 random drags of at least 8 px (seed 1638): after each the eye is 8 m from the target within 1e-9 m, the target unmoved within 1e-9 m, `up` of length 1 within 1e-9; the eye travels more than 4 m. (2) From elevation 0°, 720 px straight down in 4 px moves: `up` turns less than 10° in any move, and the eye ends on the far side of the target |
| AC6 `#1638.130f3530` | `ac6-ground-pan.test.ts` (2) | (1) 1,000 random primary drags (seed 1638): after each the target's y is `Object.is` its first value; the target travels more than 1 m across the ground. (2) A primary drag of 80 px moves the target and leaves azimuth and elevation; a secondary drag of 80 px turns the azimuth more than 1° and leaves the target the same text |
| AC7 `#1638.d0bf4dbc` | `ac7-axis-widget.test.ts` (2) | (1) Six markers, one per axis. The +X marker clicked: at 0.1, 0.2 and 0.3 s the azimuth and the elevation are strictly between their start and end and move one way; at 0.4 s and 1 s azimuth 90° and elevation 0° within 1e-6°; the distance 8 m within 1e-9 m and the target unmoved throughout. Against a plain sky, the box round the markers (+12 px) is not one colour in the live view and is one colour within 2 levels in the golden, render-back and the export's first frame. (2) 12 Tabs: each of the six axes is the name of exactly one tree node, and Tab reaches each; Tab to +X then Enter: the same ease |
| AC8 `#1638.45d5e59f` | `ac8-marquee.test.ts` (1) | The marquee over the 200 cubes: `state.selection` equals the analytic list, a hidden or zero-opacity cube or one outside named with why; `ask` with no pointer sends one `doc:<doc>#<id>` handle per selected cube with precision `id` |

### Wrong programs

The merge base fails every test. Each criterion has a twin the implementer plants after the work, as
`twins/<name>/lines.json` listed in `twins.json` (`scripts/proof-runs.mjs`): the work with a few lines replaced,
reached by no environment variable, flag or name the shipped program takes. AC1's and AC3's are the issue's own.

| Criterion | The wrong program, in a sentence to plant from | The test that fails, and what its message names |
|---|---|---|
| AC1 | `fling-lerps-per-frame`: after release each presented frame moves the azimuth 5% of the way to a₀ + v·τ, instead of the closed form at the session's time | `ac1` (1): `the pose 0.5 s after release differs between 30 Hz and 144 Hz: at 30 Hz position …, azimuth …; at 144 Hz position …, azimuth …`, then each reading off the closed form |
| AC2 | `idle-turn-ignores-input`: the idle turn starts 4 s after the piece was shown and keeps turning whatever input comes | `ac2` (1): `3.99 s after the last input the pose is …, not the pose at 0.5 s …: it turned before 4 s with no input` (or, if only the stop is lost, `2 s after the input at 9 s the pose is …: it did not stop within one frame`) |
| AC3 | `walker-without-clearance`: the walker moves the eye by its keys and never stops at `radius` | `ac3` (1): `the first frame inside: frame <k> (t = <s> s): the camera-paths clearance reads <m> m to hall-west with the eye at (…), inside the 0.3 m radius` |
| AC4 | `fly-up-stays-world-y`: the fly camera reports and draws with up (0, 1, 0) whatever its pitch | `ac4` (2): `after input <k> (…) the up vector (0, 1, 0) and the view direction (…) meet at a dot product of …` |
| AC5 | `free-pivot-flips-at-pole`: past the pole the free pivot turns the azimuth by 180° and keeps world up, as an orbit does | `ac5` (2): `at drag <d>, move <k> (… px down) the up vector turns 178.… ° in one 4 px move, from (…) to (…): the view flips` |
| AC6 | `ground-pan-in-view-plane`: `pan.on: ground` pans the target in the view plane, as `view` does | `ac6` (1): `after pan <k> from (…) by (…) px the target's height is …, not bit for bit 0.5` |
| AC7 | `axis-marker-jumps`: a marker sets the camera to its side at once, with no ease | `ac7` (1) and (2): `0.1 s into the ease the azimuth is 90°, not on its way from 30° to 90° …` |
| AC8 | `marquee-keeps-hidden-cubes`: the marquee selects by projected centre without asking whether the cube draws | `ac8` (1): `cube-<k> is selected, but it is hidden` (and `… zero opacity`) |

## Gates, none of them a pass

- No Rust toolchain is `BLOCKED:`. A failed build fails the file's tests by the build's message.
- No test is gated by platform. At this base the live view, goldens, render-back and exports draw with the CPU
  renderer (`headless.vello-cpu`), so AC7's pictures can be read on any machine; the issue runs the widget's drawing
  on the reference Mac, and the test runs there unchanged.

## Readings where the issue leaves a choice

- **AC1 "released at 600 px/s"**: 13 moves of 5 px 1/120 s apart and the release at the 13th step. **v** is 600 px/s
  times `turn`, signed as the drag turned; **a₀** is the azimuth in the release's reply; **t** is session time since
  the release. **"The pose"** is the whole `state.camera`, compared as JSON text. **"Stops the fling at once"**: the
  press's reply holds the fling's pose at the press, and it holds after.
- **AC2 "any input"** is a pointer move with no button. **"Within one frame"**: one 60 Hz frame after the input the
  pose is within one frame's turn (0.1°) of the pose the turn had reached, and holds from there. **"Every golden"**:
  `eval` pictures at 0, 5 and 9.5 s, against a session where the turn never starts.
- **AC3 "every frame"**: every frame `presented` lists for the panel during the route; **"every solid"**: that frame's
  camera-paths clearance row, at least 0.3 m with 1e-9 m slack; **"above the floor"**: the eye's y over the floor's
  top at y = 0. **"The piece has focus"**: its panel holds keyboard focus, given by a press in it.
- **AC4 "moves along the view direction"**: W held; the direction is target − position. **"Orthonormal"**: the view
  direction and `up` are unit and perpendicular within 1e-9; the third axis is their cross product.
- **AC5 "a drag over the pole"**: a vertical drag that takes the eye from level across the top to level on the far
  side. **"Doesn't flip"**: `up` turns less than 10° in any 1° move.
- **AC6 "the target's height"**: the target's y, by `Object.is`. **"A secondary drag turns"**: it changes the azimuth.
- **AC7 "over 0.4 s"**: under way at 0.1, 0.2 and 0.3 s, there from 0.4 s; **"at the same distance"**: within 1e-9 m.
  **"Announced by its axis"**: the marker's accessible name, read when Tab focuses it, names its sign and axis.
  **"Never draws"**: the markers' box, padded 12 px, is one colour within 2 levels against a plain sky in a golden,
  render-back and an export's first frame, and is not in the live view.
- **AC8 "project inside it"**: strictly inside the rectangle; **"that draw"**: neither `visible: false` nor at
  opacity 0, and in front of the camera; **"evaluated bounds"**: after the drivers, so a driven cube is judged where
  it is drawn. The fixture has no part but the cubes, so "the cubes … that draw" and the Scope's "drawn items" are the
  same list. **"A point and ask"**: `ask` with no pointer, after the marquee.
