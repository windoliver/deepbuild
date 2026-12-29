# Acceptance tests for #5979, criterion 5 (#5979.16bdef29)

Written blind from `issue.md`, `design-sections.md`, `docs/`, `AGENTS.md` and the base commit, then corrected once after a reviewer's read. Nothing here was run: the writer could run no program, so every import, name and type was checked by reading only.

One file, `ac5-walk-drive-walk.test.ts`, two tests on the playtest check over real replicas, as `tests/acceptance/923/` and `tests/acceptance/273/` run theirs.

## Expected values

| Value | Expected | From | Sentence |
| --- | --- | --- | --- |
| Runs that reach the goal | 20 of 20: playtest `passed`, `testsRun` 20, no failure | `issue.md`, criterion 5; `packages/checks/playtest/run.ts` header and `tests/acceptance/923/ac1-three-laps.test.ts` for the count | "the walker with a drive leg reaches the goal in 20 of 20 seeded runs"; "testsRun counts runs" |
| Gates | four, counted in order from the unit's positions, a gate on the first step of a stay in its box and only when it is the next one | `issue.md`, criterion 5; `design-sections.md`, the driver and the vehicle form | "its gates counted in order from the unit's positions"; "a gate counts on the first step of a stay in its box, and only when it is the next one" |
| Walk to the car | 30 m ± 0.05 m between the unit's first position and the parked car's centre, on the level | `issue.md`, criterion 5 | "a 30 m walk to a parked car" |
| Loop | 400 m of line (two straights and two bends of radius 20 m) | `issue.md`, criterion 5 | "a 400 m loop of four gates" |
| Goal | its centre 20 m beyond the stop region's edge | `issue.md`, criterion 5 | "a stop region and a goal 20 m beyond it" |
| Goal reached | a step, after the walker's leave, at which the unit's position lies in the region's box | `design-sections.md`, the walker and the roamer; `issue.md`, Scope | "a goal `{region, unit}` is reached at the first step that unit's position lies in it"; "leaves and walks on" |
| The unit rides | a board press before the first gate, and g1 to g4 in fewer steps than 260 m of line takes at the piece's walk speed (4 m/s, 3,900 steps) | `issue.md`, Scope | "it walks to the vehicle, boards through the listed action, drives by the driver's rules along the leg's line" |
| Where it leaves | the first leave press after the last gate is stamped at a step where the unit lies in the stop region and moved at most 0.5 m/s over that step | `issue.md`, Scope and Fields | "until its unit lies in the leg's region, brakes to rest, leaves"; "leave_below: m/s = 0.5" |
| Capsule | radius 0.3 m, half height 0.6 m | `issue.md`, criterion 1 | "A character body of radius 0.3 m and half height 0.6 m" |
| `reach` | 1.5 m (the default, not written in the fixture) | `issue.md`, Fields | "reach: m = 1.5" |
| Seat and exits | anchors `seat`, `exit_left`, `exit_right` (the defaults) | `issue.md`, Fields | "seat: anchor name = seat, exits: [anchor name] ≤ 4 = [exit_left, exit_right]" |
| Control's action indices | board 0, brake 1, leave 2, throttle 3, though written throttle, leave, brake, board | `design-sections.md`, Control: actions | "an action's index in `actions` by name, in code-point order as canonical JSON sorts keys, never as written (#6075)" |
| Legal rows' action | an index into the interface's `actions`, which the fixture writes in code-point order (board, brake, leave, move, steer, throttle, turn), so declaration order and name order agree | `design-sections.md`, Play interface | "`action` an index into `actions` in declaration order" |
| Listed rows | all seven every step, `turn` included | `design-sections.md`, Play interface | "An action whose args is `stick` or `look` is listed as a row with a and b of 0 while its control is live" |
| Entry in the read region | value 16 B: tag 0 action, 1 stick (0 left, 1 right), 2 look, 3 release; before the first value an 8 B control header and an 8 B player field, so the first value sits 16 B in and values are 24 B apart | `design-sections.md`, Control: actions; `docs/canvas-primitives.md`, Logic item semantics; `tests/acceptance/923/programs.ts` and `tests/acceptance/273/programs.ts` read it so | "In a logic item's read region, 16 B"; "for each control a u32 count and 4 zero bytes, then each entry as a u32 player, 4 zero bytes and its value as the control's own row lays it out" |
| Look | yaw falls by `rate` × dx | `design-sections.md`, Play interface and Control: actions | "rate: deg (the turn one look unit gives)"; "A stick's +x is right"; "degrees about +Y, 0 facing +Z" |
| `ride.seated` | 0 on foot, 1 seated in the only vehicle | `issue.md`, Fields | "an i32 a unit: 0 on foot, else 1 + the index of its vehicle" |
| Walker's `to` | `[{drive: {body, line, until}}, goal]` | `issue.md`, Fields | "Walker: `to: [region | {drive: {body, line: curve@1 item, until: region}}]`" |
| Fire region | i32 count then f64s, inputs in declaration order; `move` three f64 | `docs/canvas-primitives.md`, Logic item fields | "an i32 count, then one f64 for each number field the input's kind takes ... `move`: its `velocity`, three f64" |
| Span and stuck | span 240 s (a number is seconds); stuck after moving under 1 m over 600 steps (`{steps}`), 10 s at 60 Hz | `packages/checks/playtest/run.ts` ("A span or a stuck rule's time as the piece's steps"), `tests/acceptance/273/fixtures.ts` for `{steps}`, `tests/acceptance/923/ac1-three-laps.test.ts` for a span in seconds | A 4 m/s walk covers 40 m in 600 steps, so it cannot trip the window |
| Planted runs | every run fails `playtest.stuck` in `bot 0 run <i>`, its message naming the leg; the planted walker presses board; the unit ends beyond `reach` of the parked car's seat and of each exit, passes no gate, never reaches the goal | `issue.md`, criterion 5 and Scope; test name from `packages/checks/playtest/run.ts` header and `tests/acceptance/923/ac1-three-laps.test.ts` | "A planted walker that presses board from beyond `reach` ends every run stuck at the car, naming the leg"; "A board is taken when its centre lies within `reach` of the named body's `seat` anchor or of one of its exits"; "a failure names its run (`bot <b> run <i>`)" |

## Wire shapes and the files that showed them

- Playtest input, hub, replica pool, `lockPlay`, the `bot <i> run <n>` test names, `values[<pos>]`, `'walker' in call.bot` under `Obj`: `tests/acceptance/923/helpers.ts`, `tests/acceptance/923/ac1-three-laps.test.ts`, `tests/acceptance/273/helpers.ts`, `tests/acceptance/556/helpers.ts` (exports only).
- Bot entries (`entries`, `writer: bot`, `control`, `value.action`, `t` in flicks): `tests/acceptance/273/helpers.ts` (`botEntries`, `stepOfEntry`, `isPressOf`).
- Vehicle body, its world, inputs with `on: {logic}`, world outputs and `world_reads`, the layout probe, the fire slots: `tests/acceptance/923/fixtures.ts`, `tests/acceptance/923/programs.ts`, `tests/acceptance/251/helpers.ts`.
- Space form and navigation graph asset (`graphBytes`, `readNav`, `assets: [sha]`): `tests/acceptance/273/fixtures.ts`, `tests/acceptance/273/helpers.ts`.
- Character body and capsule shape: `tests/acceptance/182/helpers.ts`, `tests/acceptance/183/level.ts` (grep lines). Anchors as `{name: local point}`: `tests/acceptance/2371/helpers.ts` (grep lines).
- Ride part's field names: `packages/checks/playtest/iface.ts`. Expanded fire fields (`velocity.0..2`): `crates/deep-canvas-physics/src/doc/inputs.rs`.
- Which reads of a character body a logic item may name: `crates/deep-logic/src/play.rs`, `world_reads` (`grounded | sliding | crouched | seated`, and `pos | yaw`). How the replica fills them: `crates/deep-replica/src/drive/vehicle.rs`, `reading` (`pos` a vector; `seated` the number 1 while the body sits and 0 while it doesn't, never a body's index, so no body can be confused with none).
- Width and type of each world read in a logic item's read region: `crates/deep-logic/src/piece/checks.rs` (`sources_of`: a name ending `.pos` is a place, 24 B `vec3`; `.yaw` and `.speed` a number, 8 B `f64`; any other world read, `seated` among them, a world's reading) and `crates/deep-logic/src/world/count.rs` (`fill`: "a world's reading as an i32 of 0 or 1 ... a published mean place as three f64", a number as one f64). So the piece loads `walker.pos` and `kart.pos` as three f64, `kart.yaw` as one f64 and `walker.seated` as one i32 tested against 0; the layout probe requires at least 24, 8 and 4 B for them and 16 B for the pad, and that `seated` is written as one i32. Every read's and write's offset comes from the probe's layout, never from a sum of widths, so what follows the 4 B read sits where the layout puts it. The first run stopped here: the draft had read `seated` as an 8 B f64.
- The first position a play answers is the body as placed: `crates/deep-replica/src/drive/vehicle.rs`, `step_to` (a reading at the start before any step).
- The steer stick: the driver writes x = 64 × the steer angle it wants ÷ `steer_full`, positive for a target on its left (`crates/deep-logic/src/driver.rs`, `left.atan2(fwd)` to `stick(x)`), and #923's piece fires `angle = x ÷ 64 × steer_full` (`tests/acceptance/923/programs.ts`). The piece here does the same.
- The plant's name `walker-boards-from-afar`: `crates/deep-replica/src/drive/plant.rs`.
- A play's reply carries `entries`, `values`, `legs` and `tracks` (`crates/deep-logic/src/play.rs`, `crates/deep-replica/src/drive/play.rs`), not the world's occurrences.

## Readings taken

- "a goal 20 m beyond it": the goal's centre lies 20 m beyond the stop region's edge, measured from the edge, to the region's left side. Ahead along the line the drive itself would cross the goal before the walker leaves.
- The driver brakes "from when the speed passes the target by more than 0.5 m/s", over a brake distance "v² ÷ 2a" (`design-sections.md`, the driver and the vehicle form), and the issue's Scope has the drive leg run "until its unit lies in the leg's region", then brake to rest. The stop region therefore gives a driver that brakes only once inside it room to stop: it is 60 m long and begins 6.6 m after the last bend, where a driver at grip_use 0.8 holds at most √(0.8 × 9.81 × 20) ≈ 12.5 m/s and 2,000 N on 1,000 kg adds under 1 m/s; 4,000 N of brake sheds that in about 23 m.
- Runs on: the issue says "the reference Mac and Spark for the playtest runs", so the stage doesn't call `macOnly()` as #923's and #273's do.

## Fields that are mine

None of these is stated by the issue or the design; each is a fixture choice the criterion's result doesn't turn on.

- Anchor points `seat [0, 0.2, 0]`, `exit_left [1.6, 0.25, 0]`, `exit_right [-1.6, 0.25, 0]`: the issue names the anchors, not where they sit. The exits clear the chassis (half width 0.8 m) by more than the capsule's radius, and a capsule there has its lowest point within `snap` 0.2 m of the ground.
- The kart of #251's fixtures (mass, wheels, 2,000 N drive, 4,000 N brake, 30° at full stick, as #923's piece) and its 200 m ground: any four-wheeled vehicle body on level ground serves.
- Loop shape (radius 20 m bends), gate boxes of 8 m, the stop region's 8 m × 60 m ending 2 m behind the car's start, the goal box of 3 m, walk speed 4 m/s, look rate 1° a unit, span and stuck window: sizes only; the lengths the criterion states (30 m, 400 m, 20 m, four gates) are kept.
- Navigation params `{form: grid, cell: 1, climb: 0.3, slope: 45}` with the capsule's size.
- `release: true` on throttle and brake, so a held action ends by a release entry as the design's held actions say.
- The piece lists board at any distance: whether a board is taken is the body's rule (`reach`), which is what the plant runs into.
- The piece turns its heading one look unit at a time by a fixed rotation, since its program has no sine; it publishes that yaw on foot and the car's yaw while seated.
- Checks of mine in the tests, and why a correct product passes them: the board press before the first gate and the g1-to-g4 time (a walker that drives presses board and a car at bend speed 12 m/s is three times faster than the walk); the planted walker presses board (the criterion says it does); no gate and no goal in a planted run (a unit that never sits cannot ride the loop, and the goal is the leg after the drive).

## The planted program

`walker-boards-from-afar` (the replica's `DEEP_DRIVE_PLANT`): the walker presses board while still beyond `reach` of the car and stops walking there. The body refuses each board, the unit never sits, and the same playtest input fails `playtest.stuck` in every run. The second test requires that, with the failure naming the leg, the unit ending beyond `reach` of the seat and of both exits, no gate passed and the goal never reached.

## Not settled

- Not run. The suite follows #923's and #273's helpers by reading; a wrong import or type shows at the first run.
- The character's position read. The design lists a character's outputs as `grounded | sliding | velocity | pose | seated` and gives `pos` to a vehicle; the code's list of reads a logic item may name on a character (`crates/deep-logic/src/play.rs`) holds `pos` and `yaw` and no `pose`, and the replica's `reading` has no `pose` either. No suite or code here shows a `pose` read's layout in a logic item's read region, so the fixture keeps `pos` rather than guess one. This is a difference between the design and the code for the coordinator.
- The steer sign. "A stick's +x is right" and "a positive angle turns the heading about +Y, to the left" give angle = −x ÷ 64 × steer_full, while the driver in this folder writes +x for a left turn and #923's proven piece fires +x as a positive angle; the play interface says only "the steer angle a full stick gives". The fixture follows the driver and #923. If the design's stick sentence governs the driver's stick, both the driver and this piece change sign together.
- The `far` refusal in planted runs is not asserted: the play's reply carries no occurrences, and no suite here reads a world's occurrences from a replica play.
- The leg's number in the stuck message: neither the issue nor the design says how a leg is numbered, so the test requires the word `leg` only.
- Whether a `board` input's `body` may be given as the declared input's own field (`board: {kind, targets, on, body}`) is read from the design's "the kind's defaults"; no existing suite shows a logic-fired board.
- Whether the navigation bake handles the 200 m ground at cell 1 within the item's 16 MiB memory budget is unknown.
- Whether the entry a leave press writes is stamped at a step whose answered position is the seated one is read from "stamped at the next step"; an off-by-one there would show as a position at the exit, 1.6 m to the side and still inside the 8 m wide stop region.
- On a machine where the replica doesn't start, the suite fails at `Pool.open` instead of reading INCONCLUSIVE, since `macOnly()` is gone.
- `lane.json` has the keys #923's and #273's have (`alone`, `why`, `slow`); no timed file.
- `GLOSSARY.md` was not opened.
