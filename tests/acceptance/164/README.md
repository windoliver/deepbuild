# Acceptance tests for #164: measured physics labs: inputs from controls, values at occurrences, replays

Written first, by a job that never saw an implementation. It had issue #164 as saved (title, opening paragraph, Scope,
Fields, sixteen acceptance criteria, Proof line, Oracle line and its one comment), the seven design sections the issue
links and those they lean on, the issues #164 names for the words it cites, the Oracle page and base commit
`9cfbd1cd7`. No other worktree, branch, pull request or plan was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The suite is lean: one
file per criterion (7 and 8 share a run), one test per sentence that needs its own run, the three documents the issue
plants (the 15 Hz spring, the 50% balance, the kinematic ball) and eleven planted programs. The Oracle page's two
ported criteria (12 and 13) are in `tests/acceptance/164-oracle/`.

**Run at the base.** Every file was run once on the base's own `deep-show` (the full set) and `deep-physics`
(`BASE-FAILURE.txt`): 43 of 50 tests fail there, each at an assertion of its own, and 7 pass, each a sentence the
base already holds (listed under What the base already does). No implementation exists, so no failing test has been
seen to pass and no new planted program has run: what each test does past its first failing assertion is checked by
the type-check, by the judges' planted sets (every judge fails each of its own under plain Node) and by the two
logic programs run on planted regions.

## Files

| File | Holds |
|---|---|
| `ac01-fire-press.test.ts` | criterion 1 `#164.89937301`, 5 tests |
| `ac02-muzzle.test.ts` | criterion 2 `#164.cb619a8d`, 3 tests |
| `ac03-grab-plane.test.ts` | criterion 3 `#164.1aa8da94`, 3 tests |
| `ac04-landings.test.ts` | criterion 4 `#164.204915f5`, 4 tests |
| `ac05-series.test.ts` | criterion 5 `#164.a4eae435`, 4 tests |
| `ac06-honest.test.ts` | criterion 6 `#164.1560bc51`, 2 tests |
| `ac07-08-replay.test.ts` | criteria 7 `#164.5367fc5d`, 3 tests, and 8 `#164.a8ac429e`, 2 tests |
| `ac09-logic-order.test.ts` | criterion 9 `#164.ee499ec7`, 4 tests |
| `ac10-relaunch.test.ts` | criterion 10 `#164.1402cec2`, 4 tests |
| `ac11-budgets.test.ts` | criterion 11 `#164.cd0ad6e1`, 1 test |
| `ac12-foley-contacts.test.ts` | criterion 12 `#164.a92cdba9`, 3 tests |
| `ac13-heard-in-3d.test.ts` | criterion 13 `#164.30d41db3`, 5 tests |
| `ac14-spring-balance.test.ts` | criterion 14 `#164.aea80ecb`, 3 tests |
| `ac15-momentum-balance.test.ts` | criterion 15 `#164.6320b07b`, 3 tests |
| `ac16-taste.test.ts` | criterion 16 `#164.ce790cc1`, 1 test |
| `judges.ts` | the numbers, the judges and the planted sets each judge must fail; no test runner in it |
| `fixtures.ts` | the documents, the scenario and its calls, the planted names; no test runner in it |
| `programs.ts` | the two logic programs, written as bytes, and the planted regions they must read rightly |
| `helpers.ts` | the builds, the runners, the reply readers, WAV and PNG tools |
| `twins.json` | each criterion's ID to its planted program |
| `lane.json` | the folder runs alone; `ac11-budgets.test.ts` is timed |
| `BASE-FAILURE.txt` | each file run once at the base |

## What was read

- `issue-164.md` and its body alone for the criterion IDs (each is `scripts/budget-window.mjs`'s `criterionId` of its
  text; `judges.ts` `CRITERIA`), `oracle-164.md` and its five vendor files, and, for the words #164 cites, issues
  #155, #499, #525, #1834, #2371 and #540.
- The design: Scope and input classes; Honest numbers (both sections); The closed function list; Control; Control:
  point; Tour; Time remap; Driver; Overlay; Mark set and columns; Series and decimation; Array and table: column
  view; Input, occurrence, output; Input track entries; Occurrence list; Physics output; Checkpoint ring; Bake;
  Logic `logic@1`; Logic: occurrences; Logic: readings; Emitter; Spawn; Foley; Check input: `physics.determinism`
  and logic kinds; Film brief; The physics module in the technical design. Not read whole: World and backend, Force.
- At the base, for surfaces and house form only: the suites `3036/`, `522/`, `1834/`, `540/`, `525/`, `155/`,
  `155-oracle/`, `2248/`, `1918/`, `1183/`, `409/`, `3263/`, `1383/`, `500/spawn/`, `499/mix/`, `167/`, `538/`
  (READMEs, helpers and one test each, in part); `crates/deep-canvas-physics/src/doc/inputs.rs`, `data.rs`,
  `reads.rs`, `track.rs`; `crates/deep-play/src/derive.rs`, `fires.rs`, `read.rs`; `crates/deep-show/src/main.rs`
  (the calls, the startup arguments), `played.rs`, `physics.rs`, `frames.rs`, `generator.rs`, `spawn.rs`,
  `verdict.rs`, `tour.rs`, `timings.rs`, `probe.rs`; `crates/deep-canvas-motion/src/occurrence.rs`, `remap.rs`,
  `program.rs` (the replay); `crates/deep-canvas-input/src/tour.rs`; `crates/deep-logic/src/piece.rs` and
  `piece/checks.rs` (read entries); `crates/deep-canvas/src/template.rs`, `kinds.rs` (`series@1`);
  `benchmarks/budgets.json`, `scripts/benchmark.mjs` (its exports), `scripts/taste.mjs` (the record's name).
- Probes on the base's two binaries, not committed: the launch lab's landings (30°, 45° and 60° land 8.81, 10.19
  and 8.82 m out, at steps 123, 174 and 213 after the launch's step; a resting ball writes `contact_begin` and no
  `hit`); the spring (its energy passes 1% at step 2 at 120 Hz with 4 substeps, so criterion 14's first sentence is
  false on the base's backend); the duel (contact at step 55, summed momentum exactly 0; a kinematic ball ignores
  `velocity` and follows a channel at −2 m/s with single-precision jitter up to 5e-6); the session (below).

Code was read only to learn the surface. Every expected value comes from the issue's numbers and formulas.

## What the base already does, and these tests don't credit

The world side of a control-derived input is built (#522, #540, #2371): `on: {control, each}`, `data` expressions
over controls read at the entry's flick, `set`, a launch `from` a pose, and `world` and `physics_bake` bake a world
again on the hub's track. The occurrence-list functions, a readout by a template, rows from a marker list, the
replay preset with its defaults, output `sample` and `keep`, Spawn's `at` and `distance`, foley jobs named by an
action, `logic` with logic.determinism and `deep-physics`'s seek and physics.determinism exist. Seen at the base:

- **The session never launches** (the issue's comment): after a press, `world` keeps one launch and its bake lands
  at 10.19 m, and every `eval` frame of that session still draws the ball at rest.
- `from: launcher#muzzle` is refused (`physics.unsupported`, naming #164); a logic item that fires into a world and
  reads it is refused (`fires_and_reads`, naming #164); a `series@1` whose `source` is an output is `bad_column`; a
  media document's remap takes only keys (`bad_media`); a spawn's `foley.hit` on a world's list is `foley.unbound`;
  a world with `balance` isn't presented; a typed `10.19 m` in a readout passes honest numbers with no number found;
  each entry of a point control derives every input on it (eight grabs for one drag); no `derive_ms`, no
  `--register-first`, and none of the nine new planted names.
- **Seven tests pass at the base**, each a sentence the base already holds, held by its wrong program:
  criterion 1's angle moved after the press, its tour and its one set (wrong programs: `derive_reads_controls_latest`;
  entries stored at the press, so a tour derives none; a set for each entry); criterion 13's pan and gain, its
  −12.04 dB and its seek (wrong programs: a pan from the item's origin, which the base's `spawn_pans_from_item_origin`
  plants; a distance model that isn't inverse; a seek that restarts the voice); criterion 15's seek (wrong program:
  `deep-physics --planted restore_without_warm_start` or any restore that isn't the whole world).

## Run them

Every file asks cargo for `deep-show` or `deep-physics`, so the folder runs one file at a time (`lane.json`).

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/164 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/164/tsconfig.json
rm -rf tests/acceptance/164/node_modules
```

- **Builds.** `cargo build --locked -p deep-show --bin deep-show` (the full set) and `cargo build --locked --bin
  deep-physics`, once per file, each binary copied to a temporary folder. No other build, no cargo feature, no
  assembler: the logic programs are bytes this suite writes. With no cargo a test is `BLOCKED:`.
- **Time.** On the base each file takes 3 to 8 s once the two binaries are made; the whole suite under a minute.
- **Isolation.** Evidence stores and bake stores are temporary and deleted. `ac16-taste.test.ts` writes
  `docs/evidence/164/` and keeps it. Node built-ins and vitest only; `ac11` imports `scripts/benchmark.mjs`. No
  process is started but `cargo`, `deep-show` and `deep-physics`, each waited for.
- **Gates.** Criterion 11 off a reference Mac or under load is `INCONCLUSIVE:` with the load. Criterion 16 with no
  GPU is `BLOCKED:`, and with no recorded call `INCONCLUSIVE:`. None is a pass.

## The surface under test

Everything is driven through `deep-show run` (#393's scenario, on #383's virtual clock; a `media_mix` scenario is
#499's `{evidence, jobs?, planted?, calls}`) and `deep-physics` (one JSON call a line). **Bold marks every name the
issue and the design don't give: each is this job's choice, the least the criteria need.** An implementation builds
exactly these, or disputes them.

### A press in a session

No new call. `input` with `event: {type: "control", control, value}` appends an entry stamped at the call's `at`
(base). **The session's frames must then draw the world baked on the session's track**: `eval`'s `paths` read
`items/ball/at/pos` where `world`'s bake has the ball after the frame's step (criteria 1, 2, 4, 5, 6, 7).

### World inputs (criteria 1, 2, 3)

| Field | As written |
|---|---|
| launch from sliders | `fire: {kind: "launch", targets: ["ball"], on: {control: "fire", each: "entry"}, data: {linear: "vec3(speed * cos(rad(angle)), speed * sin(rad(angle)), 0)"}}` (base forms) |
| the wind | `wind: {kind: "set", targets: ["breeze"], path: "strength", value: 0, on: {control: "wind", each: "change"}, data: {value: "wind"}}`; `breeze` a drag in a medium moving at 1 m/s whose `strength` is the input (base forms; the base's wind pushes boxes only) |
| `from` | `from: "launcher#muzzle"` (the design's), the static body `launcher` with `anchors: {muzzle: [x, y, z]}` (base form) |
| a drag | point control `hand` (`on: {plane: {y: 1}}`, `drag: "path"`, `spacing: 0.02`); inputs `hold: {kind: "grab", point: [0, 0, 0], plane?: "ground"}`, `drag: {kind: "move"}`, `drop: {kind: "release"}`, each `on: {control: "hand", each: "entry"}` |

- **The phase rule.** On a point control a `grab` takes its press entries, a `move` its move entries and a `release`
  its release entries. **A derived move's `to` is where its entry's stored `ray` meets the plane of the grab that
  holds its body**: through the grab point (here the ball's centre when grabbed), level under `ground`, and under
  `view` facing along the document camera's axis (target − position). The tests read `physics_bake`'s kept entries
  (`kind`, `step`, `data.to`) and the entries' rays from `input`'s `appended`.

### Readout, chart and series (criteria 4, 5, 6)

- The readout (base forms): `data: {landing_x: 0}`, `drivers.landing_x: {target: "data/landing_x", expr:
  "last(landings).point.x", vars: {landings: {list: "lab.occurrences", kinds: ["hit"], a: "ball", b: "floor"}},
  fallback: 0}`, item `landed: {kind: "overlay.text@1", params: {anchor: "corner", role: "readout", template:
  "{data/landing_x} m"}}`, read at `items/landed/params/text`. **`point.x` reads part x of the payload's `point`.**
- The chart (the design's `rows`): `chart: {kind: "marks@1", params: {mark: "point", rows: {from: <the landings
  filter>, columns: {x: "point.x", angle: "angle"}}, encode, paint}}`: `x` a payload field, `angle` the control at
  the match's flick. **`eval`'s `paths` read `items/chart/params/n`, the rows the frame draws, and
  `items/chart/params/columns/<name>`, that column's values in row order**, as a list of numbers or in `marks@1`'s
  `{dtype, data}` form.
- The series: output `height: {expr: "p.y", reads: {p: {from: "ball", read: "position"}}, sample: 4, keep?: "2s",
  unit: "m"}` (base forms) and `plot: {kind: "series@1", params: {source: "height", box, marks: ["line"]}}`, **the
  source the output's ID**. **`eval`'s `paths` read `items/plot/params/t` (flicks) and `items/plot/params/v`**, the
  rows the frame holds, in either form above.
- Honest numbers runs as #1183's suite runs it: `claims` with one requirement `{kind: "honest_numbers"}` and
  `verdict`. The literal is the same readout with `template: "10.19 m"`.

### The replay (criteria 7, 8, 13)

`time_remaps.again: {target: "document", map: {replay: {on: <the landings filter>}}}` (the design's, defaults left
out). In a media document, **`remaps.again: {target: "lab", map: {replay: {on: {list: "lab.occurrences", kinds:
["hit"]}}}}`**: #500's remap field taking the preset.

### Logic beside physics (criteria 9, 10)

- **A logic item's read of `<world ID>.occurrences`**, in its read region: a u32 count and 4 zero bytes, then each
  row the world wrote since the item's last step whose time is at or before this step's, oldest first, at most 16
  (any more wait); a row is 64 B: `step: u32`, `kind: u32` (its index in the Occurrence list's kinds: `hit` is 2),
  `a: u32`, `b: u32` (the body's index among the world's bodies in ID order, 0xFFFFFFFF for none), `point: 3 × f64`,
  `speed: f64`, `impulse: f64`, 8 zero bytes. The programs read the count, `kind` and `speed` (a landing is a hit
  faster than 1 m/s). Read entries sit in declaration order on 8-byte boundaries, writes too (base).
- The fire region is #1834's: per fired input an i32 count then an f64 for `vertical`, end to end.
- **`deep-show run --register-first logic | physics`**: a startup argument beside `--planted`; the named canvas
  module registers before the other. It is no wrong program: criterion 9 holds under both.
- The checks: `logic` with `check: "logic.determinism", at_times` (base) for the logic, and `deep-physics`'s
  `determinism` on the world with the entries the bake kept as its track (base) for the world.

### Budgets (criterion 11)

- **`physics_bake`'s reply gains `derive_ms`**: the time deriving the world's entries from the track took, alone.
- **`frames` with `timings: true`: a frame's `remaps` holds `{set, rows, ms}` for a mark set whose rows come from
  an occurrence list**, `rows` the rows that frame added and `ms` the time its update took (#538's field).
- `benchmarks/budgets.json`: a task **`physics-labs`** (below).

### Sound (criteria 12, 13)

- `media_mix` over a media document with `worlds`, `spawns`, `collections`, `foley_materials`, `scene.camera`
  (base forms). **A spawn that plays `foley.<action>` on a world's list takes, for each occurrence, the material its
  contact material's tag names** (the design's sentence). Voices are read as #155 left them (`occurrence`, the
  row's index in the list; `start`; `job`; `output`).
- The foley jobs are not rendered: `foley_plan` answers the requests, and the tests hand `jobs` done replies whose
  `receipt.key` is the hub's key of each request and whose twelve variants are bursts the tests write.

### Balances (criteria 14, 15)

- On the world, the issue's field: `balance: [{name, terms, equals, within, from?}]`. **A term is the ID of one of
  the world's outputs. `equals` is an expression as text (`"2.0"`, `"0"`). `within` is a number, relative to the
  value `equals` gives, or text, an amount in the terms' unit: the number, a space, the unit as the issue writes it
  (`"1e-6 kg·m/s"`). `from` is an occurrence filter in Driver's form, the first match's step, or a time.**
- **The check kind `lab.balance`**, a requirement's check input `{kind: "lab.balance"}`, judged by `verdict`. A
  failure is an error issue of code `lab.balance` that holds, at its top level or in `actual`, **`balance`** (the
  name), **`step`**, and both values (**`sum`** and **`equals`**; the tests find the two numbers anywhere in it).
- **The brief**: a claim's `brief: {goal, balance: {within: 0.5}}` allows a relative `within` up to 0.5; with no
  `balance` the default 0.01 holds. A balance past it raises an error that names the balance and `within` (on the
  show or on the verdict's row, any code but `lab.balance`), and the claim doesn't pass.

### Planted programs

Each reachable only through the scenario's `planted` (criterion 9's with `--register-first physics`), changing
nothing else. `fire_one_step_late` and `foley_first_collection_material` exist at the base.

| Name | Criterion | The wrong program | The test fails naming |
|---|---|---|---|
| `derive_reads_controls_latest` | 1 | a derived input's `data` reads each control's last entry on the track | the first step whose hash differs |
| `launch_from_blends_frames` | 2 | an output blends the ball from its old place to its new across the launch's step | the frame's time |
| `grab_drags_on_view_plane` | 3 | a grab drags on the view plane whatever its `plane` | the move and its height |
| `chart_keeps_rows_on_seek` | 4 | after a seek back a chart keeps the rows it held | the time sought to |
| `series_samples_at_frames` | 5 | a series takes a row at each frame it draws | the rows held |
| `replay_ignores_entries` | 7 | no entry ends a running replay | the time, shown at child time |
| `replay_stalls_world` | 8 | the world holds at child time while a replay shows | the step |
| `logic_steps_in_registration_order` | 9 | steps of one time run in the order their modules registered | the logic step |
| `fire_one_step_late` | 10 | the logic module writes each fire one step late (#1834's) | the physics step |
| `foley_first_collection_material` | 12 | every occurrence takes the first bound collection's material (#155's) | the contact |
| `replay_voices_at_shown_flick` | 13 | under a replay a voice starts where the replay shows its occurrence | the hit |

## The lab documents (`fixtures.ts`)

- **The launch lab**: a 3D scene, 16 s at 60 frames a second; world `lab` at 120 Hz with 4 substeps, g 9.81 m/s²;
  a 1 kg ball of radius 0.1 m resting on a floor whose top is y = 0, both of restitution 0; sliders `angle`,
  `speed`, `wind` and the press `fire`; the output `ball` writes `items/ball/at`. **The launcher lab** adds `from:
  launcher#muzzle`, the muzzle at (0, 0.1, 0) and the ball resting 2 m behind it.
- **The drag lab**: a 0.25 m ball at (0, 1, 0) with no gravity, seen from (0, 5, 10) at 40° on 800 × 600; the press
  at the view's centre, six moves across 360 px, the release.
- **The spring**: 1 kg at (0.1, 0, 0), no gravity, `spring_to_point` at 10 ÷ π Hz (400 N/m), outputs `kinetic` and
  `stretch`, the balance `energy`; planted at 15 Hz with 1 substep; and with `within: 0.5`.
- **The duel**: two 1 kg balls of radius 0.1 m at x = ∓1 m at ±2 m/s, restitution 1; outputs `p_left`, `p_right`;
  the balance `momentum`, 0 within `1e-6 kg·m/s` from the two balls' `contact_begin`. Planted: the right ball
  kinematic, following a channel from x = 1 at −2 m/s.
- **The films**: balls of radius 0.05 m dropped from 0.16 m up, materials tagged `paper` and `metal`; the 3D ones
  heard from a camera at the origin looking down −z.
- **The programs** (`programs.ts`): `referee` fires `kick` (45°) on its first press and `lob` (60°) on its second
  and counts landings; `relauncher` counts `rounds`, sets its relaunch 25 steps on (0.5 s at 50 Hz) after the first
  two landings and `done` at the third.

## Criteria to tests

| ID | File (tests) | What it holds |
|---|---|---|
| 1 `#164.89937301` | `ac01` (5) | A press at 2.004 s: one launch at step 241 at (7.071, 7.071, 0) m/s, the landing 10.19 m out, and the session's eight frames where the bake has the ball. The angle moved to 30° after: the same 1,921 hashes. A tour of the same entries: the same hashes. Two wind entries of 8: one set at the first step after the first. The plant fails naming the step |
| 2 `#164.cb619a8d` | `ac02` (3) | After step 241 the ball is at its old place; after 242 one step of flight from the muzzle; it lands 10.19 m from it. Frames a quarter, a half and three quarters through the step draw the old place or the way from the muzzle within 1 mm. The plant fails naming the frame |
| 3 `#164.1aa8da94` | `ac03` (3) | One grab, six moves, one release; each move's target on its entry's ray and, under `ground`, at the grab point's height, under `view`, at its distance along the camera's axis, within 1 mm. The plant fails under `ground` |
| 4 `#164.204915f5` | `ac04` (4) | Three presses: landings 8.83, 10.19 and 8.83 m from the muzzle; the readout at 17 times and one flick each side of every landing; the chart's count, `x` and `angle` there; 17 seeks out of order equal to play. The plant fails naming the time |
| 5 `#164.a4eae435` | `ac05` (4) | Rows at steps 4, 8, …, each the ball's height after its step: 30 in the first second, 31 at step 124, 150 at 5 s; with `keep` 60 at 3 s and at 5 s; five seeks equal to play. The plant fails naming the rows |
| 6 `#164.1560bc51` | `ac06` (2) | After the tour's launch lands the readout shows it and honest numbers passes; the typed `10.19 m` fails with an error naming `landed` |
| 7 `#164.5367fc5d` | `ac07-08` (3) | The landing within two steps of 3.44 s; 14 frames about it each equal to the lab without a replay at child time; the pose 4 s after equal to the pose 1 s before; the lab presented with no error; a press at 8 s: child time at 7.9 s, parent time from 8 s. The plant fails naming the time |
| 8 `#164.a8ac429e` | `ac07-08` (2) | With and without the replay, and with the second press, the same 1,921 hashes, while the two labs show the ball in different places. The plant fails naming the step |
| 9 `#164.ee499ec7` | `ac09` (4) | Presses read at logic steps 121 and 481 launch at physics steps 242 and 962; `count` rises at the first logic step at or after each landing's row time, one landing on a logic step's time and one between two; the same under `--register-first logic` and `physics`. The plant fails naming the logic step |
| 10 `#164.1402cec2` | `ac10` (4) | Three launches at 45° and 10 m/s, one from the press; three landings 10.19 m out; each relaunch at the first physics step at or after its 50 Hz logic step; `rounds` 1, 2, 3 and `done` at the third; both determinism checks PASS at 3, 6.2 and 9.1 s. The plant fails naming the step |
| 11 `#164.cd0ad6e1` | `ac11` (1) | 500 launches derived from 1,000 entries with `derive_ms`; the 1,000th row's frame with its `ms`; the `physics-labs` task; then `judgeLimit` on each reading |
| 12 `#164.a92cdba9` | `ac12` (3) | Eight contacts: one voice each at its flick, of its tag's hit, the mix silent the sample before and at its variant's level on it; four windows sought after playing and cold equal to play, with the same voices. The plant fails naming the metal contacts |
| 13 `#164.30d41db3` | `ac13` (5) | 99% of the energy right; the same peak at 4 m as at 1 m; −12.04 dB within 0.01 dB under the inverse model; the seek's samples equal; under the replay two hits, the second during it, each voiced on its own flick's sample. The plant fails naming the hit |
| 14 `#164.aea80ecb` | `ac14` (3) | The energy, worked from the mass's 1,201 states, within 0.02 J of 2.0 J, and the check PASS; the 15 Hz world FAIL with `lab.balance` naming `energy`, the first step this suite finds past 0.02 J and both values; the 50% balance refused, and admitted under a brief that allows it |
| 15 `#164.6320b07b` | `ac15` (3) | Σ m·v within 1e-6 at all 241 states, the check PASS; three seeks give the played sums bit for bit; the kinematic world's sum passes 1e-6 at the contact step, and the check FAILs naming `momentum` and that step |
| 16 `#164.ce790cc1` | `ac16` (1) | Four stills and a recording drawn by `render_back`, kept in `docs/evidence/164/`, and the recorded call on exactly those |

Test count: 5 + 3 + 3 + 4 + 4 + 2 + 5 + 4 + 4 + 1 + 3 + 5 + 3 + 3 + 1 = 50; the Oracle folder holds 3 more.

## Readings where the issue leaves a choice

- **"A press"** is an `input` on the session's panel; a track handed to `physics_bake` is used only for criterion
  11's 1,000 entries.
- **"Lands at 3.44 s"**: the hit's row within two steps of 2 s + 2 × 10 × sin 45° ÷ 9.81 s. The frames are read
  about the landing's own flick tc, so "7.44 s" and "2.44 s" are tc + 4 s and tc − 1 s.
- **"Its new place"** (criterion 2) is the way from the muzzle to the ball's place after the step.
- **"The grab point"** is the ball's centre when grabbed (`point: [0, 0, 0]`); the world has no gravity, so the
  plane through it then is the plane through it later.
- **"The first logic step after each landing's physics step"** is the first logic step at or after the row's time:
  a logic step runs before the physics step that starts at its time and after the one that ended there.
- **Criterion 10 runs its logic at 50 Hz** so a logic step falls between two physics steps.
- **"Within 1%"** is 0.02 J: relative to 2.0 J. **"Refused at check"** is an error naming the balance and a claim
  that doesn't pass, on the show or the verdict.
- **"Across the contact occurrence"**: the lab's balance spans from the contact on, since a kinematic ball's read
  velocity jitters past 1e-6 before it; this suite sums the real duel's momentum at every step itself.
- **"Its occurrence's parent flick"** under a replay is the occurrence's own flick: the world keeps stepping to
  parent time. One voice a hit; the replay re-voices nothing.
- **"8 m/s"** is the wind slider's value; only the derived set is read.
- **The design and the issue disagree nowhere these tests reach.**

## What the implementer adds outside this folder

- `benchmarks/budgets.json`, one task: `{"id": "physics-labs", "command": ["node", "benchmarks/canvas.mjs",
  "labs"], "margin": 0.5, "limits": {}, "targets": {"derive_1000_entries_ms": 1, "chart_row_at_1000_ms": 1},
  "initialReason": "Issue #164 first measurement (#164.cd0ad6e1): the merge base has no derive_ms and no such
  task. …; p50 and peak memory of the whole command get a 50% margin against the merge base once main has this
  task.", "criteria": ["#164.cd0ad6e1"]}` and the `labs` reading in `benchmarks/canvas.mjs`.
- The nine new planted names among those `deep-show run`'s scenario `planted` reaches, and `--register-first`.
- After the taste call: `tests/acceptance/164/TASTE.json` (`{issue: 164, criterion: "#164.ce790cc1", verdict:
  "looks_right" | "looks_wrong", who, when, screenshots: {<the five names>: sha256}, note?, maker}`), with
  `docs/evidence/164/` as the run wrote it.

## Not run, and not tested

Nothing past each test's first failing assertion has run. Not tested, because no criterion reaches it: `each:
change` beyond the wind, `plane: {normal}`, `pick_radius`, a balance's `until` and expression terms, `follow_remap`,
a replay's `.active` and `.progress`, a fork of the track, trails, physics.query, the web player and a match.
