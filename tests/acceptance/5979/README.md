# Acceptance tests for #5979: board and leave, and a walker that walks, drives and walks on

Written first, blind, from issue #5979 (its body: Scope, seven acceptance criteria and Proof), the design sections it
links and the base commit `688ae8c4f2` (main, holding #182, #251, #273, #923, #924 and #2371), by a job that never saw
an implementation; none existed, and no other worktree, branch, pull request or comment was read. There is no Oracle
page for this issue. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). Lean: one file per criterion, one or two tests each.

## What was read

- The issue body, live (`gh issue view 5979 --repo windoliver/deepbuild --json body`), and
  `node scripts/design-section.mjs --issue 5979 --all`: Character body; vehicle bodies; Input track entries;
  `game.play@1`; the walker and roamer as built (#273, #922); the driver and the vehicle form as built (#923).
  AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: the suites `182` (helpers, ac14), `251` (helpers, ac10), `923` (README, helpers,
  fixtures, programs, ac1), `924` (README, helpers, ac4, piece, lane.json, twins.json), `273` (helpers, fixtures),
  `556` and `184` (the replica pool and hub), `190`, `271`, `524`, `1921`, `5992` (README, lane.json);
  `crates/deep-physics-rapier` (`planted.rs`, `runner.rs`, `runner/walk.rs`, `runner/timeline.rs`),
  `crates/deep-canvas-physics/src/{doc.rs, doc/inputs.rs, occurrence.rs}`, `crates/deep-replica/src/drive/{play.rs,
  vehicle.rs}`, `crates/deep-play/src/{beside.rs, fires.rs}`, `crates/deep-logic/src/{play.rs, grid_bot.rs,
  piece/checks.rs, world/count.rs}`, `packages/checks/playtest/run.ts`, `packages/jobs/asset-tools/nav/`.

## Run it

```sh
scripts/lease npm ci                                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5979 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5979/tsconfig.json
```

The files build what they drive through the helpers they import, each honoring `CARGO_TARGET_DIR`: `deep-physics`
(#182's helper: ac1 to ac4, ac6, ac7), `deep-logic` (#190's: ac5 to ac7), #416's assembler (#939's `wat.ts`),
`deep-drive` with `env-plants` (#184's and #556's pool: ac5 to ac7) and `deep-gpu` (#524's: ac7). The navigate tool
runs by Node. `lane.json` sets the folder alone and names its slow files. Each process is the helpers' own, stopped by
its own timeout; nothing leaves 127.0.0.1; no model is called.

## The surface

The issue names the anchors `seat`, `exit_left` and `exit_right`, the refusals `far`, `taken`, `blocked`, `moving`
and `no_seat`, the entries `board` and `leave`, a seated state, `reach`, a ride part, a walker's drive leg and
`play.missing`. **Every name below that the issue or the design doesn't give is this job's invention, marked
*mine***; the implementer builds exactly these, or a dispute goes to a blind redraft. What stays as its own suite
defines it: `deep-physics`'s `bake`, `seek` and their replies (#182, #522), the vehicle body (#251), the replica's play,
the playtest and its walker and driver (#273, #923), `deep-gpu`'s `view3d` (#524, #251's ac10).

### Bodies and entries (`deep-physics`)

- A vehicle body takes `anchors: {name: [x, y, z]}` in its own frame, as the base's `doc.rs` reads them. The car
  (#251's four-wheeled body: 1,000 kg, chassis half extents 0.8 × 0.15 × 1.5 m, heading +z, its left +x) holds
  *mine*: **`seat` [0.4, 0.5, 0]**, **`exit_left` [1.5, 0.25, 0]**, **`exit_right` [−1.5, 0.25, 0]**. An exit is where
  the capsule's frame goes before it settles; set down at #251's settled height, the capsule's lowest point is
  about 3 cm above the ground.
- A character body takes *mine* **`character.board: {seat: "seat", exits: ["exit_left", "exit_right"], reach: 1.5,
  leave_below: 0.5}`**: the anchor names it sits on and leaves by, in order; `reach`, the most its frame may lie from
  the nearer exit to board (m); `leave_below`, the car's speed under which it may leave (m/s).
- World inputs *mine*: kinds **`board`** and **`leave`**, targets the characters. Track entries: `{step, kind: "board",
  target: <character>, data: {body: <vehicle>}}` and `{step, kind: "leave", target: <character>, data: {}}`; an input's
  own `body` is the default for `data.body`, as `inputs: {ID → {kind, targets, on, ...defaults}}` reads at the base.
- Seated state *mine*: each state of a character in `bodies.<id>[k].character` gains **`seated`**: the vehicle's ID,
  or `null` on foot. While seated, `pos` is the seat's world position and `rot` the vehicle's; the capsule takes part in
  no contact and no sensor.
- Rows *mine*: a refusal is an occurrence row **`board_refused`** or **`leave_refused`** naming the character and the
  vehicle (`a`, `b` in either order) with **`why`**: `far`, `taken`, `no_seat`, `blocked` or `moving`.
- Checkpoints: the base's `checkpoint: {every: 240}` on the world; a seek restores and compares `seated` with the rest.

### Planted programs (*mine*: the names)

| Name | Where | Criterion | The wrong program |
|---|---|---|---|
| `board_keeps_capsule` | `deep-physics --planted` | 1 | board leaves the capsule in the world, at the seat |
| `leave_takes_first_exit` | `deep-physics --planted` | 2 | leave puts the body at the first exit listed, clear or not |
| `seated_applies_moves` | `deep-physics --planted` | 3 | the controller applies move and jump to a seated body |
| `checkpoint_drops_seated` | `deep-physics --planted` | 4 | checkpoints leave out `seated`, restored as `null` |
| `walker-boards-from-afar` | `DEEP_DRIVE_PLANT` (`env-plants`) | 5 | the walker presses board as soon as it sets out for the car, from beyond `reach`, and keeps pressing it there |
| `ride-gate-skips-seat` | `DEEP_DRIVE_PLANT` (`env-plants`) | 6 | the check before any run doesn't look for the seat anchor |

`twins.json` lists them by criterion; criterion 7 names none.

### The level and its piece (`fixtures.ts`, `programs.ts`)

Metres, y up, the town world at 120 Hz with a static ground. The car parks at (0, 20) heading +z; the walker starts at
(30, 0, 20), 28.5 m from `exit_left`. The loop (`loop`, a closed `curve@1`) is a stadium: the straight x = 0 from z 0 to
121.46, a bend of radius 25 m about (−25, 121.46), the straight x = −50 back down and a bend about (−25, 0): 400 m.
Gates `g1` (x −4 to 4, z 50 to 54), `g2` (8 m square at the top bend's apex), `g3` (the west straight's middle), `g4`
(8 m square at the bottom bend's apex); `stop` x −4 to 4, z 0 to 12; `goal` x 18 to 22, z 4 to 8, 20 m beyond the stop
region's centre. The navigate tool bakes the ground as a grid at cell 0.5 m, bounded to x −10 to 36, z −6 to 60.

The piece *mine* is one logic item `hero` at 60 Hz, WebAssembly text:

- World reads *mine*: a character's outputs `{from, read: "pos"}` and `{from, read: "seated"}` give the logic reads
  `town.walker.pos` (three f64) and `town.walker.seated` (an i32, 1 seated, else 0), beside the car's `pos`, `yaw` and
  `speed` (#923).
- Fires *mine*: `walk` (a `move` whose **`velocity` is fired, three numbers `velocity.0` to `velocity.2`**), `get_in`
  (`board`, `body: "car"`), `get_out` (`leave`), and `drive`, `steer`, `brake` on the car, all `on: {logic: hero}`.
- On foot it walks at 4 m/s from the left stick in its own frame, #273's sign conventions, the look turning it; board
  fires `get_in`. Seated, throttle fires `drive` 2,000 N, brake `brake` 4,000 N, the left stick's x `steer` at x / 64 ×
  30°, its yaw the car's, and leave fires `get_out`.
- It writes `hero.pos` (the walker's), `yaw`, `speed`, `alive`, `side`, `hp`, **`hero.seated`** and **`hero.at`** (the
  car's position) and its legal rows: move, turn and board on foot; leave, throttle, brake and steer seated.

### The interface, the ride part and the drive leg (*mine*)

- The space form (#273) gains **`ride: {seated: "hero.seated", vehicles: [<body>], at: "hero.at", board: "board",
  leave: "leave", throttle: "throttle", brake: "brake", steer: "steer", steer_full: 30}`**. Each body it names must hold
  a `seat` anchor in the document's world, or the check fails `play.missing` before any run, the message naming the
  body.
- The play's **`values: {seated: {name: "hero.seated", range: [0, 16]}}`** puts `hero.seated` in each play reply's
  values beside the stuck measure.
- The walker's leg **`{drive: {body: <vehicle>, line: <curve item>, until: <region>}}`** in `walker.to`: walk to the
  body's nearer exit, press board until seated, drive the line (as #923's driver) until the unit is inside `until`
  after passing the line's far half, press leave until on foot, then the next leg. A stuck run on the leg fails
  `playtest.stuck` naming **`drive <body>`**.
- The play reply gains **`tracks: {<world ID>: [{step, kind, target, data}]}`**, the world entries the piece fired,
  stamped in world steps: what the recording redraws.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#5979.75d0f64c` | `ac1-board` (2) | boarded at step 0 from 1.0 m, seated `car` from state 1; the car drives at least 100 m at 3,000 N over 1,440 steps; the pose within 1 mm of the seat's world position and the rotation within 0.01° of the car's at every state; no contact or sensor row names the capsule from the drive on (nor one naming it with the car at all, a capsule leaving its contacts excepted), while a sensor across the road names the car; a board from 3.0 m refused `far`, a second board onto the seat on the same step `taken`; `board_keeps_capsule` fails naming the step |
| 2 | `#5979.eb97a612` | `ac2-leave` (2) | a wall 0.2 m from the left side: on foot after the leave's step at `exit_right` within 1 cm horizontally, grounded on the next, never inside the wall; walls on both sides: `leave_refused` `blocked`, seated throughout; at 10 m/s (9.5 to 10.5 read): `moving`, seated throughout; `leave_takes_first_exit` fails naming the step and `wall_left` |
| 3 | `#5979.af902896` | `ac3-seated-inputs` (2) | moves and jumps stamped 30 to 150 leave the pose at the seat's within 1 mm at every state; `seated_applies_moves` fails naming the step |
| 4 | `#5979.e25dbd13` | `ac4-seek` (2) | board at 60, drive 120 to 1,320, brake, leave at 1,920, walk from 1,980; checkpoints every 240, five or more inside the seated span; each seek equals the straight run's `pos`, `rot`, `vertical`, `grounded`, `wants`, `seated` and step hash; `checkpoint_drops_seated` fails naming the first step and field |
| 5 | `#5979.16bdef29` | `ac5-drive-leg` (2) | 20 of 20 runs pass; by the unit's positions and `hero.seated`, each run is seated then on foot, passes `g1` to `g4` in order while seated and reaches `goal` on foot after; `walker-boards-from-afar` presses board, is never seated, ends within 6 m of the car and fails `playtest.stuck` in every run naming `drive` and `car` |
| 6 | `#5979.52e23d9f` | `ac6-ride-gate` (2) | a ride naming the seatless `van`: no run plays, `play.missing` naming `van`; vehicle beside space: `play.missing` naming both forms; `ride-gate-skips-seat`: all 20 runs play, the bot presses board, `hero.seated` stays 0, a failure names `van`; a `deep-physics` board onto `van` is refused `no_seat` |
| 7 | `#5979.7868cd4c` | `ac7-taste` (1) | taste: stills and recording, INCONCLUSIVE without your recorded call |

## Readings where the issue leaves a choice

- **Steps.** #522's: `states[k]` is the state after k steps; an entry stamped k applies in the step from k to k + 1.
  "Every step" is states 1 on. "Grounded on the next step" is the state after the one the leave lands in.
- **"1.0 m from exit_left"** is the distance from the capsule's frame to the anchor's world position; 3.0 m likewise.
- **"Beside a wall 0.2 m from its left side":** a static box 1 × 2.5 × 1.2 m whose inner face lies 0.2 m from the
  chassis's left face, covering `exit_left`; the right wall mirrors it.
- **At 10 m/s:** the car is driven to 10 m/s, the drive cut on that step and the leave stamped on the next, read 9.5 to
  10.5 m/s on the leave's step.
- **"The step" a planted twin is named by** is the first step this suite's judge finds wrong: a row naming the capsule
  (criterion 1), the capsule inside the wall (2), off the seat (3), the first field differing in a seek (4).
- **"Stuck at the car, naming the leg":** the unit ends within 6 m of the parked car, and the stuck failure names
  `drive` and `car`.
- **"Every board is refused `no_seat`"** is held where it is read, the `deep-physics` row on the same world; in the
  planted play it shows as the unit never seated while the bot presses board.

## Criterion 7: the taste call

Two scene documents in #251's ac10 form. One holds the criterion's world (`lab`): the body beside the car, board at
step 60, drive from 120, brake from 480, leave at 720, a walk from 780; its stills are the `view3d` final targets at
0.4 s, 3 s and 7.5 s, 640 × 360. The other is the town, the walker run's fired entries (`tracks.town` from one play of
the level) passed to `view3d` as `tracks`, recorded at 640 × 360 and 5 fps over the run into one animated PNG (#252's
`apng`). The car is a box, the bodies cylinders, drawn by the worlds' own pose outputs; the gates, stop and goal flat
boxes; the cameras fixed. They are kept in `DEEPBUILD_EVIDENCE_DIR` (else a folder under the temporary folder) and
their paths printed. The taste call is a file named by `DEEPBUILD_TASTE_5979`: `{"criterion": "#5979.7868cd4c", "by":
"you", "screenshots": [sha256 × 3], "recordings": [sha256], "call": "looks_right" | "looks_wrong"}`. Without one on
these files the test is INCONCLUSIVE, never a pass. No other test reads a picture.

## Gates

- Off macOS, ac5, ac6's replica halves and ac7 are INCONCLUSIVE: the replica and the renderer run on macOS only.
- When cargo can't run, a file that builds is BLOCKED (#182's and #184's helpers).

## Not covered, because no criterion reaches it

Mounts and crafts other than the car, a seat on a craft (#5992's pilot), the camera following the seated body (#266),
the kit's fixtures and any capability listing for board and leave.

## At the base (`BASE-FAILURE.txt`)

See the file: the run, each file's result and why.
