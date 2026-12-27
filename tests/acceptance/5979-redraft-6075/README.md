# Acceptance tests for #5979, criterion 5 (`#5979.16bdef29`): the walker with a drive leg walks, boards, drives the loop, leaves and walks on

Written from `issue.md` and `design-sections.md`, which holds the six sections the issue links plus "Control: actions,
key repeat and gamepads", "Control: actions: held actions and fine sticks" and "Logic: world pages". The code in this
folder was read only to find how to call the surfaces those name, never for an expected value. Nothing was run. Model:
`tests/acceptance/923`, a document whose logic item fires a physics world's inputs and reads its outputs, and `273`, the
space form, the walker and a nav graph baked by #271's navigate tool. One file, two tests.

## Expected values

| Value | File | Source sentence |
|---|---|---|
| a 30 m walk from the hero's start to the car's `exit_left` | `fixtures.ts` `WALK_TO_CAR`, `HERO_START` | issue, criterion 5: "a 30 m walk to a parked car" |
| a closed `curve@1` loop 400 m long (a circle of radius 400 ÷ 2π) | `fixtures.ts` `LOOP_LENGTH`, `loopLine` | criterion 5: "a 400 m loop of four gates" |
| four gates, counted in order from the unit's positions, a gate counting at the first step its box holds the unit and only as the next one | `fixtures.ts` `GATES` and the gate goal `loop` `{gates: [g1..g4], laps: 1}`, `each: true`, which the playtest counts; `helpers.ts` `gatesInOrder`, this suite's own count over the seated span | criterion 5: "its gates counted in order from the unit's positions"; design, the driver and the vehicle form: "A gate goal `{gates, laps: 1, unit}` is judged from the unit's positions: a gate counts on the first step of a stay in its box, and only when it is the next one"; issue, Scope: "gate goals (#923) may name it" |
| the unit lies in the stop region when it leaves, and the four gates fall between its board and its leave | test 1 | issue, Scope: "drives … along the leg's line until its unit lies in the leg's region, brakes to rest, leaves and walks on" |
| a stop region; a goal 20 m beyond it | `fixtures.ts` `REGIONS.stop`, `GOAL_BEYOND_STOP` | criterion 5: "a stop region and a goal 20 m beyond it" |
| 20 of 20 seeded runs reach the goal | test 1 | criterion 5: "reaches the goal in 20 of 20 seeded runs" |
| a region `{min, max}`, both corners inclusive; a region goal reached at the first step the unit lies in it | `fixtures.ts` | design, the walker and the roamer: "A region is `{min: [x, y, z], max: [x, y, z]}`, both corners inclusive" |
| `board: {seat, exits: [exit_left, exit_right], reach: 1.5, leave_below: 0.5}` | `fixtures.ts` `cityWorld` | design, Body `body@1`: character, Fields |
| the capsule of radius 0.3 m and half height 0.6 m | `../182` `CAPSULE` | issue, criterion 1 |
| inputs `move {velocity}`, `board {body}`, `leave`; `drive {force}`, `steer {angle}`, `brake {force}`, each declared with `on: {logic}` | `fixtures.ts` `cityWorld` | design, Input track entries: "On a declared input: `on: … \| {logic: ID}`"; Body character, Inputs |
| `board`'s `body` written beside the input's kind and targets | `fixtures.ts` | design, Input track entries: "`inputs: {ID → {kind, targets: [ID \| pattern], and the kind's defaults}}`" |
| the world reads `<world>.<body>.pos` | `fixtures.ts` `WORLD_READS` | design, the driver and the vehicle form: "A world's output `{from, read: pos \| …}` … is the logic read `<world>.<body>.pos`" |
| the character's `read: seated` output, read by the piece as `city.hero.seated` and published as `play.seated` (1 while seated in the one vehicle, index 0, else 0) | `fixtures.ts` `WORLD_READS`, outputs; `programs.ts` `seatedFlag` | issue, Fields: "Output: `read: seated`" and "`seated: name (an i32 a unit: 0 on foot, else 1 + the index of its vehicle)`"; design, Body character: "Outputs: `read: … \| seated`" |
| the ride part `{seated, vehicles, at, board, leave, throttle, brake, steer, steer_full}`, `seated` 0 on foot, else 1 + vehicle index | `fixtures.ts` `rideIface` | issue, Fields: "Space form: `ride: …`" |
| walker `to: [{drive: {body, line, until}}, region]` | `fixtures.ts` `DRIVE_LEG` | issue, Fields: "Walker: `to: …`" |
| action indices: `board` 0, `brake` 1, `leave` 2, `throttle` 3 | `fixtures.ts` `ACTION_INDEX` | design, Control: actions: "an action's index in `actions` by name, in code-point order as canonical JSON sorts keys, never as written (#6075)" |
| a pad entry in the read region is 16 B: tag (0 action, 1 stick, 2 look), the action's index or the stick (0 left, 1 right), the repeat or x, then y | `programs.ts` `PAD_ENTRY_BYTES` | design, Control: actions: "In a logic item's read region, 16 B: …" |
| a release is tag 3 with the action's index, written only for an action declared `release: true` | `fixtures.ts` `CONTROLS`; `programs.ts` | design, held actions and fine sticks: "On an action: `release: bool = false`" and "tag 3 a release (`u32 3`, `u32` the action's index, `i32 0`, `i32 0`)" |
| a stick's x and y run from −64 to 64; +x is right and +y is pushed away from the player | `programs.ts` `FULL` | design, Control: actions, Values and Semantics |
| `legal.rows` index the interface's `actions` in declaration order | `fixtures.ts` `ROW_NAMES` | design, `game.play@1`: "`action` an index into `actions` in declaration order" |
| a stick action names `left` or `right`; a look action names `look` | `fixtures.ts` `rideIface` | design, `game.play@1`: "On an action whose args is `stick`, `action` names the actions control's `left` or `right` stick" |
| planted walker: never seated, ends near the car beyond `reach` of its seat and both exits, passes no gate, and each run fails `playtest.stuck` naming the leg (`leg 0`) and its body (`car`) | test 2 | criterion 5: "ends every run stuck at the car, naming the leg" |

## The planted program

`DEEP_DRIVE_PLANT=walker-boards-from-afar` is the replica's own plant (`crates/deep-replica/src/drive/plant.rs`,
`WalkerBoardsFromAfar`; `crates/deep-logic/src/walker.rs`, `Plants::boards_from_afar`). The walker presses board while
its unit is farther than `reach` from the car's seat and every exit, so every board is refused `far`, the unit never
sits and the stuck rule fires at the car.

## Surfaces taken from the code, by file

- **Anchors on a body**: `anchors: {name → [x, y, z]}` in the body's frame. `crates/deep-canvas-physics/src/doc.rs`
  reads `anchors` among a body's fields into `Body.anchors: BTreeMap<String, [f64; 3]>`. In
  `crates/deep-physics-rapier/src/board.rs`, `anchor_point` takes `seat` and the exits from it, by `body#name`.
- **`board`, `leave` and `move` as inputs**: `crates/deep-canvas-physics/src/doc/inputs.rs` declares
  `("board", [("body", Field::Body)])`, `("leave", [])` and `move`'s `velocity` as `Field::Fired`. A declared input's
  fields other than `kind`, `targets`, `on` and `data` are its defaults, so `body: car` sits beside them. A string in
  `data` is read as an expression, so `data` isn't used for it.
- **The fire region**: `crates/deep-logic/src/piece/fires.rs` gives each fired input a slot, in declaration order, of an
  i32 count, then one f64 for each number field. A field written `<name>.<i>` is element i of a vector field.
  `number_fields` in `inputs.rs` gives `move`'s as `velocity.0`, `velocity.1`, `velocity.2`, and none for `board` or
  `leave`. So the probe's `fires` list `walk: ['velocity.0', 'velocity.1', 'velocity.2']`, and `board: []`, `leave: []`.
- **The leg in a stuck failure**: `packages/checks/playtest/run.ts` (`told`, `legAt`) ends a run's `playtest.stuck`
  with "the walker was on its leg <n>, the drive of <drive>". `types.ts` gives `legs: {step, leg: number, drive?:
  string}`. Test 2 asserts `leg 0` (the drive leg is `to[0]`) and `car`.
- **The `seated` read**: `crates/deep-canvas-physics/src/reading.rs` gives `Read::Seated` as one number, 1 when the
  character sits in a body and 0 otherwise, the same as `grounded`. A logic item reads it as `<world>.<body>.seated`,
  as #182's `ac6-readers` reads `course.hero.grounded`. The piece takes the read's size from the probe's layout and
  loads it as an f64, an i32 or a bool, the three types #182's test accepts for `grounded`. It doesn't guess one.
- **`count` on a logic write**: it counts the write's elements, not its rows. #923's piece writes 3 rows of (action, a,
  b) into `rows: {type: 'i32', count: 9}`. This piece writes 7 rows of 3 i32, so `count` is 21, and the program
  refuses to build if the slot is smaller.
- **The steer sign**: #923's piece fires steer = +stick x ÷ 64 × `steer_full`. Its README says "a positive x is a
  positive (left) steer angle", and its driver criterion 2 holds that sign. This piece fires steer the same way, so a
  driver turning right along this loop writes a negative x and the body turns right, as #923's driver does on its own
  oval. The walk keeps #273's own-frame sign, "a stick's +x moves it right", which at yaw 0 is −X. These are two
  conventions: the driver's for a steer, the walker's for a walk.
- **Occurrences in a play**: `packages/checks/playtest/types.ts` `PlayAnswer` carries no occurrence list. So test 2
  can't read the world's `board_refused` rows with why `far`. It holds the plant by the unit never seated, ending
  beyond `reach` of the seat and both exits, and the stuck failure naming the leg.
- **`values` on a reply**: `Obj` is `{ [key: string]: any }` (`../184/helpers.ts`), so `reply['values']?.[name]`
  type-checks, as #923's `positions` does.
- **The pad read's header**: the count at the read's offset, with entries from 16 B past it. This is #923's
  `programs.ts`. It wasn't checked in the code.

## Readings that are this suite's own

- The gate goal names no `unit`, so it judges `units.self`: the walker's own unit, which the ride part keeps across
  walking and driving. Neither the issue nor the design says how a gate goal "names" the ride part beyond that.
- "Lies in the stop region when it leaves" is read at the last seated step before `play.seated` turns 0.
- The piece never turns (`yaw` 0). The design says "A piece's logic turns dx and dy into its own turn", and this
  piece's own turn is none.
- The stuck rule `{measure, by: 1, within: {steps: 600}}` takes #273's shape. The 600 steps and the 240 s span are this
  suite's, because the issue gives neither.
- The level's layout is this suite's: 12 m gate squares at 72° steps, the stop at 340° of the loop, and the goal 20 m
  outward from it. The issue gives only the distances in the table.

## Run

As #923's README: build the workspaces, then
`node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5979 --testTimeout=600000 --no-file-parallelism`.
Off macOS it fails `INCONCLUSIVE:` (`macOnly`).
