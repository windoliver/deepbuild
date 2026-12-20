# 0112: board and leave

Status: accepted (#5979). The design states board and leave under Body `body@1`: character, their rows under Occurrence list, and the ride part and the walker's drive leg as built (`docs/canvas-primitives.md`, As built #5979); the decisions below are the ones written nowhere else.

## Board and leave in the physics module

- **Boards and leaves run first in a step, before any character walks, each character in canonical order.** `crates/deep-physics-rapier/src/board.rs`, `Rapier::boards`. Two boards of one seat on one step are then taken in canonical (priority, ID) order with no tie to break: the second sees the first seated and is refused `taken`.
- **A board is checked in the order `no_seat`, `far`, `taken`.** A body with no seat anchor can't be boarded from anywhere, so a board onto it is refused `no_seat` wherever the capsule stands. Reach is measured from the capsule's centre to the seat and to each exit, so a board from the seat side or from inside reach of either door counts.
- **A seated capsule's collider is disabled, not removed.** Disabled colliders leave the broad phase at the next engine step, so the capsule meets no contact, cast or sensor, and the checkpoint, which restores the whole world, restores it disabled. Its touches end on the board's step with `contact_end`, as a `place` ends them.
- **The seat pose is set after the engine step, from the boarded body's pose as the step left it.** `Rapier::seat`. Setting it before the step would trail the car by one step's travel: at 20 m/s that is 17 cm, far outside the criterion's 1 mm.
- **Move and jump entries to a seated body are recorded and leave its wanted walk and its jump unset.** The entry stays in the track, and `sit` zeroes the walk it wanted on foot, so a leave starts with no move, as the issue says.
- **A leave snaps the capsule's lowest point down to the ground within `snap`, by a cast from `snap` above the exit over twice `snap`, then tests the pose against every shape but its own.** An exit over a drop deeper than `snap` puts the capsule where the anchor says, upright, and it falls from there as any character does. The capsule's `offset` is kept above the ground, so it reads grounded on the next step.
- **`seated` joins the state only when set.** A body on foot hashes as before #5979, so every existing golden and hash holds.
- **The four occurrence kinds are appended after the existing ones.** A row's bytes carry its kind's index, so appending keeps every recorded row's bytes.

## The ride part and the drive leg

- **The ride part sits on the space form, so the walker plays it.** The vehicle form stays the driver's; an interface naming both is refused `play.missing`, naming both forms, before any bot is asked, as the craft form is.
- **The replica steps the ride's world itself, as it does the vehicle form's, and gives the piece every world read: the vehicle's and the character's `grounded`, `sliding`, `crouched`, `seated`, `pos` and `yaw`.** The piece reads whether its own body sits, and where the car is, from the world, not from the walker.
- **The walker drives with the driver's wheel.** `crates/deep-logic/src/driver.rs`, `Wheel`, shared by the driver and the walker's drive leg, so a drive leg follows its line, brakes for its bends and holds its controls as the driver does. Its speed is read from the unit's positions a step apart, and not across a board or a leave, whose jump to or from the seat would read as a burst of speed.
- **A drive leg ends once the unit is on foot after it sat; it stops once inside `until` after leaving it, and presses leave once its speed is under the body's `leave_below`.** A car that starts inside `until` drives out of it first, so a loop that starts and ends at a stop region is driven whole.
- **The walker walks to the body by its `at` read and presses board once within `reach`; it rounds the body by 40° when the navigate tool gives no route to it.** The body is a moving obstacle, so the level's baked grid holds no cell for it.
- **A stuck run names the leg it was on.** `playtest.stuck` and `playtest.goal_missed` add the walker's leg, `drive <body>` for a drive leg, from the replica's `legs`, the step each leg began.
