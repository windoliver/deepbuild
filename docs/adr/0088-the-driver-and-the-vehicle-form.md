# 0088: the driver and the vehicle form

Status: accepted (#923). The design states the vehicle form under Play interface `game.play@1` and the driver under Check input: playtest (`docs/canvas-primitives.md`, As built #923); the decisions below are the ones written nowhere else.

## The play steps the vehicle's world with the piece

- **A replica play of a vehicle interface steps the world that holds its body, closed round the piece.** `crates/deep-replica/src/drive/vehicle.rs`, `Physics`; `crates/deep-logic/src/play.rs`, `play_bound`. Before logic step k, the world steps every step whose time lies before k's, each with the inputs the piece fired at a logic step whose time rounds up to it, as a bake's logic fires do; logic steps first at a shared time. The app's bake reaches the same inputs by baking the fires, then the world, until they settle; a bot that answers what the vehicle did each step can't wait for that, so the play steps both together.
- **The piece reads its vehicle through the world's outputs: `pos`, `yaw` and `speed` of a vehicle body are the logic reads `<world>.<body>.pos` (a vec3), `.yaw` and `.speed` (each an f64).** `world_reads` in `crates/deep-logic/src/play.rs`. Each is the last value the world's steps before the logic step's time left, as #182's character readings are. `pos` names the pose's position, `yaw` the heading in degrees about +Y, 0 facing +Z, and `speed` the length of the velocity, as the output read always has. They are the world's, so the recorded track leaves them out and a replay steps the world again to make them.
- **The world's state joins every checkpoint's and the final full-state hash.** Its bodies' canonical state and every vehicle's own state, so a replay that drove the vehicle differently differs at the first checkpoint after.

## The driver

- **It runs in the replica's play beside the piece, as the walker does, and reads only the interface's names.** `crates/deep-logic/src/driver.rs`, `Driver`. The host hands it the course: the line's points, sampled from its curve@1, and the body's wheelbase (as #251 measures L), least wheel grip and the world's gravity.
- **The line is resampled every 0.5 m, and its radius at a point is the circle through the points 2 m either side.** `Line::of`. A curve@1's sample spacing follows its spans; a fixed spacing makes the least-radius search a fixed count of samples.
- **The distance it needs to brake is v² ÷ 2a, with a the deceleration it has seen under full brake.** `Driver::act`. The interface gives no brake force, so it learns the most its speed fell in one step while it held brake; before it has braked, a is grip_use × the least grip × g.
- **A steer entry every step; throttle and brake are pressed when they become wanted and released when they stop.** Throttle is wanted below the target speed, and brake from when the speed passes the target by more than 0.5 m/s until it is back at the target; otherwise it coasts. A brake let go at target + 0.5 enters a bend up to 0.5 m/s fast, and a vehicle coasting through a bend loses little, so a braking pass ends at the target and the 0.5 m/s only keeps small excesses from braking.
- **The wander's lap counts the times its nearest point on a closed line wraps past the start, and its gate is the last of the form's regions the unit stood in, in declaration order.** The bot doesn't see the goal's gates; the form's regions are what it reads.

## Gates and laps

- **A gate counts on the first step of a stay in its box, and only when it is the next gate.** `gateTest` in `packages/checks/playtest/iface.ts`. A unit standing in a gate's box when it becomes the next one must leave it and enter again.
- **A lap's time is its end step less the one before, the first from the run's first step.** A run's best lap is the least of them; a lap band reads the share of runs whose best lap lies in `best` as a share band does, Wilson's interval at the same looks.
