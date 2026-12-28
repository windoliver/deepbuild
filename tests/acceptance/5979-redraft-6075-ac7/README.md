# Acceptance tests for #5979, criterion 7 (#5979.7868cd4c)

Written blind from `issue.md`, `design-sections.md`, `docs/` and the base commit, then corrected once after a read-only review. Nothing here was run: no program could be started while writing, so every import, name and type was checked by reading only.

One test, `ac7-taste.test.ts`:

1. It plays the walker bot once on the level criterion 5 describes, in a replica, through the playtest check.
2. From that run's own values it asserts the board, the four gates passed in order while seated, the last seated step in the stop region, and the goal reached after the leave.
3. It replays the inputs the run fired at the world through `deep-gpu`'s `view3d` and draws three stills and two recordings.
4. It asserts that each still's replay has the car and the character where the run has them.
5. It reads `TASTE.json` beside the test file. With no file, or one whose hashes are not this run's, it throws `INCONCLUSIVE: … this is not a pass`. Off the reference Mac it throws INCONCLUSIVE too.

## Where the pictures go

`AGENTS.md`, Proof: "Pictures and recordings never enter main's tree: `node scripts/evidence-media.mjs push <n> <file>…` puts them on `refs/evidence/<n>`". So the run writes nothing into the checkout. The five files go to `$DEEPBUILD_EVIDENCE_DIR`, or to `deep-<this folder's name>-taste` in the system's temporary folder, as `tests/acceptance/5989/ac7-taste.test.ts` and `tests/acceptance/524/helpers.ts` (`evidenceDir`) do. The test prints each path with its hash, the home folder written `~`. `useFolders()` (`tests/acceptance/2014/helpers.ts`) deletes its folder after the test, so it holds only the frames, not what a person is shown. Every path and message comes from the test file's own folder; the issue number 5979 names only the issue.

## Expected values (the issue's and the design's)

| Value | Constant | Source | Sentence |
| --- | --- | --- | --- |
| Capsule radius 0.3 m, half height 0.6 m | `CAPSULE` | `issue.md`, criterion 1 | "A character body of radius 0.3 m and half height 0.6 m" |
| `board: {seat, exits: [exit_left, exit_right], reach: 1.5, leave_below: 0.5}` | `BOARD` | `issue.md`, Fields | "`board: {seat: anchor name = seat, exits: [anchor name] ≤ 4 = [exit_left, exit_right], reach: m = 1.5, leave_below: m/s = 0.5}`" |
| `snap` 0.2 m, `offset` 0.01 m | `SNAP`, `OFFSET` | `design-sections.md`, Body: character | "`snap: m = 0.2, offset: m = 0.01`" |
| 30 m walk, 400 m loop, four gates, goal 20 m beyond | `WALK_TO_CAR`, `LOOP_LENGTH`, `GATE_NAMES`, `GOAL_BEYOND` | `issue.md`, criterion 5 | "a 30 m walk to a parked car, a 400 m loop of four gates, a stop region and a goal 20 m beyond it" |
| Walker `to: [{drive: {body, line, until}}, region]` | `WALKER` | `issue.md`, Fields | "Walker: `to: [region \| {drive: {body, line: curve@1 item, until: region}}]`" |
| The ride part's fields; `seated` 0 on foot, 1 in vehicle 0 | `rideIface`, `rideProgram` | `issue.md`, Fields | "`ride: {seated: name (an i32 a unit: 0 on foot, else 1 + the index of its vehicle), vehicles: [body ID] ≤ 16, at: name (a vec3 a vehicle, its position), board, leave, throttle, brake, steer: action names, steer_full: deg}`" |
| Action indexes board 0, brake 1, leave 2, throttle 3 | `ACTION_INDEX` | `design-sections.md`, Control: actions | "an action's index in `actions` by name, in code-point order as canonical JSON sorts keys, never as written (#6075)" |
| Entry tags 0 press, 1 stick, 2 look, 3 release | `rideProgram` | `design-sections.md`, Control: actions; held actions | "`u32 tag` (0 an action, 1 a stick, 2 a look)"; "tag 3 a release" |
| Stick from −64 to 64 | `FULL` | `design-sections.md`, Control: actions | "a stick's `{stick, x, y}`, each from −64 to 64" |
| A gate counts only when it is the next one | the test's `passed` | `design-sections.md`, the driver and the vehicle form | "a gate counts on the first step of a stay in its box, and only when it is the next one" |
| The unit lies in the stop region before the leave | `STOP` assertion | `issue.md`, Scope | "drives by the driver's rules along the leg's line until its unit lies in the leg's region, brakes to rest, leaves and walks on" |
| A goal is reached when the unit's position lies in its box | `GOAL` assertion | `design-sections.md`, Play interface | "A goal that names a region and a unit is reached at the first step the unit's position lies in the region's box" |
| A board is taken within `reach` of an exit | the `beside` assertion | `issue.md`, Scope | "A board is taken when its centre lies within `reach` of the named body's `seat` anchor or of one of its exits" |
| A seated body is at the seat anchor | the `seated.png` replay assertion | `issue.md`, Scope | "its pose is the seat anchor's world position with the boarded body's rotation at every step" |
| Stills and a recording from the canvas's frames; no call, INCONCLUSIVE | `stills`, `films`, `inconclusive` | `issue.md`, criterion 7 | the criterion's text |
| A fixed shot | every camera | `issue.md`, Scope | "the camera that follows the change (#266, tested here with a fixed shot)" |

## Readings I took

- "a goal 20 m beyond it": the goal's near edge is 20 m beyond the stop region's edge, on the side of `exit_left` (+x for a car heading +z), so the character walks away from the car. The other reading, 20 m from the region's centre, was the first draft's and is dropped.
- The first still. The reviewer asked for the character within criterion 1's 1.0 m of the exit. The issue gives 1.0 m only for criterion 1's physics fixture; for the walker it says only that it "walks to the vehicle, boards through the listed action", and a board is taken within `reach`. So the test asserts `reach` (1.5 m) plus one step's walk on the step before the first seated one, not 1.0 m. A 1.0 m bound would be a number the issue does not give the walker.
- An exit anchor is where the capsule's centre goes. The issue says a seated body's pose is the seat anchor's place; I read an exit the same way. The other reading (the anchor is where the feet go) would need another height; see "Not settled".

## The stop region

The issue says the walker drives "until its unit lies in the leg's region, brakes to rest". The driver section of the design says only how the driver brakes for its target speed ("Its brake distance is v² ÷ 2a with a the most its speed fell in a step under full brake, grip_use × grip × g before it has braked"); it says nothing on braking ahead of a stop region. So a correct walker may start to brake only once inside, and the region must hold the stopping distance. The region starts where the last bend ends (z = 0) and is 40 m long. The bend bounds the entry speed: about √(0.8 × 9.81 × 25) ≈ 14 m/s by the design's grip_use × grip × g. With my brake of 8,000 N on the 1,000 kg car (`tests/acceptance/251/helpers.ts`, `MASS`) that stops in about 12.5 m. The car is parked 5 m past the region so it does not start inside it. The region's length, the brake and where the car parks are mine.

## The gate goal

`packages/checks/playtest/iface.ts` (`gateTest`) showed how a lap is counted: gates count from the first in the list, and the lap ends on the step the last gate is entered. The car starts before g1 and stops after g4, before g1 again, so `{gates: [g1, g2, g3, g4], laps: 1}` is met on entering g4. The test file counts the gates itself from the unit's positions inside the seated span, by the design's sentence in the table.

## Exits and the ground

`SETTLED_Y` in `tests/acceptance/251/helpers.ts` is the chassis centre's height at rest (about 0.69 m). The first draft's exits at local y 0.5 put the capsule's lowest point 0.29 m above the ground, past `snap` (0.2 m), so a leave could be refused. Now `EXIT_Y` puts the capsule's centre so its lowest point is 0.1 m above the ground, half of `snap`.

## Widths and types of every read, fire and write

From `crates/deep-logic/src/piece/checks.rs` (`sources_of` and the layout code below it), `crates/deep-logic/src/world/count.rs` (`fill`) and `crates/deep-logic/src/piece.rs` (`SLOT`, `slot`, `PER_STEP`):

| Entry | Kind in the code | Width and type |
| --- | --- | --- |
| `town.hero.pos`, `town.kart.pos` | `Read::Centre` | 24 B, three f64 |
| `town.kart.yaw`, `town.kart.speed` | `Read::Number` | 8 B, one f64 |
| `town.hero.seated` | `Read::World` | 4 B, one i32, 0 or 1: a flag, not a body |
| `pad` | control slot | 8 B header (u32 count, 4 zero bytes), then entries of 24 B (8 B, then the 16 B value) |
| fires `board`, `leave` | fire | 4 B, an i32 count |
| fires `brake`, `drive`, `steer` | fire | 12 B, an i32 count and one f64 |
| fire `move` | fire | 28 B, an i32 count and three f64 |

The probe is now the item as it is played: the same params (writes, reads, step rate, the navigation asset, the budget) with two differences the check call needs. Its program is the empty probe. Its `fires` are in the expanded form, because `deep-logic check` takes no `worlds`; the form is the one the replica derives for the played piece (`crates/deep-replica/src/drive/vehicle.rs`, `fields`, and `crates/deep-canvas-physics/src/doc/inputs.rs`, `number_fields`): `move` gives `velocity.0`, `velocity.1`, `velocity.2`, and `board` gives no number field. The helper asserts every world read's exact size, `kart.speed` included, every fire's exact size, that the pad's slot is its header and whole entries, and that reads, the program's own bytes, fires, writes and assets do not overlap. Each read offset has `READS_AT` added. The program stops at the pad's count or its slot's entries, whichever is less.

## Checking the replay against the run

A `view3d` call takes `evaluate` paths `items/<id>/…` and returns them in each frame's `values` (`crates/deep-gpu-layer/src/view3d_args.rs`, `view3d.rs`; `tests/acceptance/284/helpers.ts`). `view3d` bakes each world with the call's `tracks` and writes an output to an item path as channels on the document (`crates/deep-gpu-layer/src/physics.rs`, `crates/deep-physics-rapier/src/channels.rs`), and `crates/deep-gpu-layer/src/fed.rs` (`values`, `transforms`) answers `items/<id>/at/…` as those channels move it. So each still asks for `items/hero_mark/at/pos` and `items/kart_mark/at/pos`, each an `[x, y, z]`. The first draft's `bounds` path is dropped: `fed.rs` answers it only for skinned meshes, icons and vertices. The drawn document's frame rate is the logic rate, so a still's step falls on a channel key and is not blended across the board or the leave. The two places must lie within 0.25 m of the run's `rider.at` and `rider.pos` at that step, and for the seated still, of the car's place plus the seat anchor. Each still is drawn at 60 frames a second from its step, so a frame is a logic step. The seated and on-foot stills are 6 steps past the change, and every step within 6 of them must read the same. The design sections say nothing on what a recording must show.

## Fields and numbers that are mine

None is an expected value. Each shapes the level or the picture, or lets the run happen.

- Level: `BEND` 25 m and `STRAIGHT` from the 400 m; `STOP_LENGTH` 40; `PARKED_Z`; `GATE_HALF` 5; `GOAL_HALF` 1; region heights −1 to 3; `GROUND_HALF`, `GROUND_AT`; `EXIT_OUT` 1.5; the seat at [0, 0.5, 0]; `NAV_PARAMS` with a 1 m cell.
- Piece: `WALK_SPEED` 4, `LOOK_RATE` 1, `STEER_FULL` 30, `DRIVE_N` 2000 (the values #273's and #923's suites use), `BRAKE_N` 8000, the brake held on foot so the parked car stays, `side` 0, `hp` 1, keys and pad buttons, `release: true` on throttle and brake, the right stick for steer, `LOGIC_RATE` 60, memory addresses, `OWN_BYTES`.
- Run: `SEED`, one run, `SPAN_SECONDS` 120, `STUCK`.
- Pictures: `SIZE`, `FPS` 10, cameras (`KERB_OFFSET`, `KERB_TARGET`, `ABOVE`, `BY_THE_CAR`), colours, a box for the car, a cylinder for the character, `MARGIN_STEPS` 6, `REPLAY_WITHIN` 0.25 m. Each still's camera is fixed, placed from the run's car position at that step. The second recording, from beside the stop region, is there because from above the character is a few pixels.

## Wire shapes and where each was found

- Body `anchors`, inputs `board` with `{body}` and `leave`: `crates/deep-physics-rapier/tests/board_5979.rs`, `crates/deep-canvas-physics/src/doc/inputs.rs`.
- World reads a logic item may name: `crates/deep-logic/src/play.rs` (`world_reads`).
- The ride part and the drive leg: `crates/deep-logic/src/grid_bot.rs`, `crates/deep-logic/src/walker.rs`, `crates/deep-replica/src/drive/vehicle.rs`, `packages/checks/playtest/params.ts`, `iface.ts`, `bots.ts`.
- Vehicle body and world: `tests/acceptance/251/helpers.ts`. Logic item, probe, fires: `tests/acceptance/923/`. Space form, navigation bake, move and look rules: `tests/acceptance/273/`, `183/level.ts`, `271/helpers.ts`.
- Playtest through a hub: `tests/acceptance/556/helpers.ts`, `5991/drive.ts`.
- A play reply's `values` (first run's failure): `crates/deep-logic/src/play.rs` (`play`). The call lists `values: [path]`, each `<item>.<array>` of the piece's own items, and the reply's `values` holds, under each path asked for, one entry a step: that array's whole contents. A path not asked for is not in the reply. `packages/checks/playtest/run.ts` asks only for what its goals and `stuck` read (here `rider.pos`), so the suite's hub adds `rider.seated` and `rider.at` to the check's own play call. `tests/acceptance/923/helpers.ts` (`positions`) reads a vec3 entry as `[x, y, z]` or `[[x, y, z]]`; this suite reads both the same way.
- A play reply's `tracks`: `crates/deep-replica/src/drive/play.rs` and `vehicle.rs` (`tracks`): `{<world>: [{step, kind, target, data}]}`, the inputs fired at the world, there whenever the piece has a physics world. `steps`: the logic steps played (`play.rs`). `legs` is not read.
- A `view3d` reply: `frames`, each with `final` when `targets` lists it (`crates/deep-gpu-layer/src/view3d_reply.rs`) and `values` when `evaluate` is given (`view3d.rs`).
- Stopping replicas: `tests/acceptance/184/helpers.ts` kills each started replica by PID in its `afterAll`; `Pool` has no close and no suite calls one. The first run still left one, so `walkerRun` now also stops its own pool's replicas by PID in a `finally`, waiting for each exit (`Replica.child`, `pid`, as `184/ac14-machines.test.ts` reads them).
- `view3d` with `tracks`, PNG by hash, APNG, `TASTE.json` fields (`issue`, `criterion`, `verdict`, `who`, `when`, `files`): `tests/acceptance/5991/ac8-taste.test.ts`, `5991/TASTE.json`, `5994/ac4-taste.test.ts`, `5989/ac7-taste.test.ts`, `524/helpers.ts`, `2014/helpers.ts`.

## Planted programs

Criterion 7 names none, and `5994/twins.json` and `5991/twins.json` list none for their taste criterion. This folder has no `twins.json`. The wrong outcome the criterion names is a PASS without a call: the test throws INCONCLUSIVE when `TASTE.json` is missing or names other hashes.

## Not settled

- I ran nothing. The first run on the Mac type-checked, passed the layout probe and started the run, then stopped where the reply held no `rider.seated`; everything after that line is still untried.
- Whether a `board` input may carry `body: kart` as a declared default, so a logic fire that holds only numbers boards the car. The design says an input holds "the kind's defaults".
- Whether an exit anchor places the capsule's centre or its feet. If the feet, `EXIT_Y` is 1 m too high and a leave is refused `blocked`.
- Whether the channels an output writes for `items/<id>/at` are named so that `items/<id>/at/pos` answers an `[x, y, z]`; I read `fed.rs` and the head of `channels.rs`, not the channel's key. If not, the replay assertions fail and say what came back.
- Why the first run left a replica: #184's `afterAll` should have stopped it. The `finally` is a second stop, not a found cause.
- Whether `view3d` replays a world whose inputs say `on: {logic: rider}` in a document without that item. #5991's lap film does the same.
- Whether a value at index k of the play reply is the reading before or after logic step k. The 6-step margin and the 0.25 m bound allow either.
- Whether the walker's unit position should be the capsule's centre or its feet. The program publishes the world's `pos` read.
- The played item's layout is not read back from the play; the probe has the same params, but no reply field I found carries the layout.
- The design sections say nothing on what a taste call records; the fields are the other suites'.
- The bake at a 1 m cell over 240 m × 300 m, the run's length against 120 s, and two recordings of up to 1,200 frames are untried.
- Steer and look signs follow #923's and #273's programs.
