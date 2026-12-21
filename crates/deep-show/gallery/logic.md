# Logic: work across steps, and rolls keyed by the action

A logic item's step has two limits. Its fuel budget caps one step at 10,000,000 fuel. Its step ceiling is the fuel one step may use in a live frame: the budget class's frame CPU × 3/4 ÷ ⌈step rate ÷ 60⌉ ÷ the host's ns per fuel unit, never above the fuel budget's 10,000,000. The ns per fuel unit is the slowest reading in the metering record, one reading a reference Mac, in the app and in headless Chrome. deep_kinds answers op step_ceilings with every class, host and rate, and rests_on names the Macs whose readings it rests on; a ceiling failure names the Mac its ceiling came from. logic.budget fails each step past its piece's ceiling on each host it names, from the bake's fuel alone, so every machine fails the same step. A step run in a check or an export is held to the same ceiling.

An item stepping at 30 Hz or slower runs pipelined: step k + 1 runs on the logic thread across the frames that draw k − 1 to k, so its ceiling is twice the 60 Hz one, never above 10,000,000.

## Split work that doesn't fit across steps

Work past the ceiling, such as an AI's turn, a search over a large grid or a level generator, goes in shares. Keep the progress in memory or in mutable globals, do a share each step under the ceiling, and show the work as pending in the arrays until it ends. Checkpoints, saves and seeks hold memory and globals, so seeking into the middle of the work equals playing.

The two searches below find the same shortest route on the same grid. They search breadth first over the four neighbours, from the start to the goal. Each reads one data asset, the grid: a u32 width, height, start cell and goal cell, then one byte a cell, row by row, 0 open and 1 wall. Each writes `done` (1 once the search has ended), `route_len` (the route's cells, start and goal included, or 0 when there is none) and `route` (the cells, start first). `grid_search` does the whole search in one step, which on a large grid passes the ceiling. `grid_search_split` does at most 20,000 cells a step, about 2,000,000 fuel, under every live class's ceiling on both hosts at 60 Hz, and keeps its queue in memory between steps.

```wat grid_search
(module
  (memory (export "memory") 128 128)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 64))
  (global (export "assets_at") i32 (i32.const 5308416))
  ;; Progress: the queue's head and tail, and 0 not started, 1 searching, 2 ended.
  (global $head (mut i32) (i32.const 0))
  (global $tail (mut i32) (i32.const 0))
  (global $state (mut i32) (i32.const 0))
  ;; Memory: done at 64, route_len at 72, route at 80; at 65,536 one byte a cell (0 unseen, 1 to 4 the
  ;; move that reached it, 5 the start); at 1,114,112 the queue, an i32 a cell; the grid at 5,308,420.
  (func (export "init") (param i64))
  (func $try (param $n i32) (param $d i32)
    (if (i32.eqz (i32.or (i32.load8_u (i32.add (i32.const 5308436) (local.get $n)))
                         (i32.load8_u (i32.add (i32.const 65536) (local.get $n)))))
      (then
        (i32.store8 (i32.add (i32.const 65536) (local.get $n)) (local.get $d))
        (i32.store (i32.add (i32.const 1114112) (i32.shl (global.get $tail) (i32.const 2))) (local.get $n))
        (global.set $tail (i32.add (global.get $tail) (i32.const 1))))))
  (func $back (param $c i32) (param $w i32) (result i32) (local $d i32)
    (local.set $d (i32.load8_u (i32.add (i32.const 65536) (local.get $c))))
    (if (result i32) (i32.eq (local.get $d) (i32.const 1)) (then (i32.sub (local.get $c) (i32.const 1)))
      (else (if (result i32) (i32.eq (local.get $d) (i32.const 2)) (then (i32.add (local.get $c) (i32.const 1)))
        (else (if (result i32) (i32.eq (local.get $d) (i32.const 3)) (then (i32.sub (local.get $c) (local.get $w)))
          (else (i32.add (local.get $c) (local.get $w)))))))))
  (func $route (param $goal i32) (param $w i32) (local $c i32) (local $n i32)
    (local.set $c (local.get $goal))
    (local.set $n (i32.const 1))
    (block $b (loop $l
      (br_if $b (i32.eq (i32.load8_u (i32.add (i32.const 65536) (local.get $c))) (i32.const 5)))
      (local.set $c (call $back (local.get $c) (local.get $w)))
      (local.set $n (i32.add (local.get $n) (i32.const 1)))
      (br $l)))
    (i32.store (i32.const 72) (local.get $n))
    (local.set $c (local.get $goal))
    (block $b (loop $l
      (local.set $n (i32.sub (local.get $n) (i32.const 1)))
      (i32.store (i32.add (i32.const 80) (i32.shl (local.get $n) (i32.const 2))) (local.get $c))
      (br_if $b (i32.eqz (local.get $n)))
      (local.set $c (call $back (local.get $c) (local.get $w)))
      (br $l))))
  (func (export "step") (param $k i64) (local $left i32) (local $c i32) (local $x i32) (local $y i32) (local $w i32) (local $h i32)
    (if (i32.eq (global.get $state) (i32.const 2)) (then (return)))
    (local.set $w (i32.load (i32.const 5308420)))
    (local.set $h (i32.load (i32.const 5308424)))
    (if (i32.eqz (global.get $state))
      (then (call $try (i32.load (i32.const 5308428)) (i32.const 5)) (global.set $state (i32.const 1))))
    ;; The share a step does: every cell here.
    (local.set $left (i32.const -1))
    (block $out (loop $each
      (if (i32.ge_u (global.get $head) (global.get $tail))
        (then (global.set $state (i32.const 2)) (i32.store (i32.const 64) (i32.const 1)) (return)))
      (br_if $out (i32.eqz (local.get $left)))
      (local.set $left (i32.sub (local.get $left) (i32.const 1)))
      (local.set $c (i32.load (i32.add (i32.const 1114112) (i32.shl (global.get $head) (i32.const 2)))))
      (global.set $head (i32.add (global.get $head) (i32.const 1)))
      (if (i32.eq (local.get $c) (i32.load (i32.const 5308432)))
        (then (call $route (local.get $c) (local.get $w)) (global.set $state (i32.const 2))
          (i32.store (i32.const 64) (i32.const 1)) (return)))
      (local.set $x (i32.rem_u (local.get $c) (local.get $w)))
      (local.set $y (i32.div_u (local.get $c) (local.get $w)))
      (if (i32.lt_u (i32.add (local.get $x) (i32.const 1)) (local.get $w)) (then (call $try (i32.add (local.get $c) (i32.const 1)) (i32.const 1))))
      (if (local.get $x) (then (call $try (i32.sub (local.get $c) (i32.const 1)) (i32.const 2))))
      (if (i32.lt_u (i32.add (local.get $y) (i32.const 1)) (local.get $h)) (then (call $try (i32.add (local.get $c) (local.get $w)) (i32.const 3))))
      (if (local.get $y) (then (call $try (i32.sub (local.get $c) (local.get $w)) (i32.const 4))))
      (br $each)))))
```

```json grid_search
{"writes": {"done": {"type": "i32"}, "route_len": {"type": "i32"}, "route": {"type": "i32", "count": 4096}}, "budget": {"fuel": 10000000, "memory": 8}}
```

`grid_search_split` is the same program but for the share a step does: 20,000 cells, not every cell.

```wat grid_search_split
(module
  (memory (export "memory") 128 128)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 64))
  (global (export "assets_at") i32 (i32.const 5308416))
  ;; Progress: the queue's head and tail, and 0 not started, 1 searching, 2 ended.
  (global $head (mut i32) (i32.const 0))
  (global $tail (mut i32) (i32.const 0))
  (global $state (mut i32) (i32.const 0))
  ;; Memory: done at 64, route_len at 72, route at 80; at 65,536 one byte a cell (0 unseen, 1 to 4 the
  ;; move that reached it, 5 the start); at 1,114,112 the queue, an i32 a cell; the grid at 5,308,420.
  (func (export "init") (param i64))
  (func $try (param $n i32) (param $d i32)
    (if (i32.eqz (i32.or (i32.load8_u (i32.add (i32.const 5308436) (local.get $n)))
                         (i32.load8_u (i32.add (i32.const 65536) (local.get $n)))))
      (then
        (i32.store8 (i32.add (i32.const 65536) (local.get $n)) (local.get $d))
        (i32.store (i32.add (i32.const 1114112) (i32.shl (global.get $tail) (i32.const 2))) (local.get $n))
        (global.set $tail (i32.add (global.get $tail) (i32.const 1))))))
  (func $back (param $c i32) (param $w i32) (result i32) (local $d i32)
    (local.set $d (i32.load8_u (i32.add (i32.const 65536) (local.get $c))))
    (if (result i32) (i32.eq (local.get $d) (i32.const 1)) (then (i32.sub (local.get $c) (i32.const 1)))
      (else (if (result i32) (i32.eq (local.get $d) (i32.const 2)) (then (i32.add (local.get $c) (i32.const 1)))
        (else (if (result i32) (i32.eq (local.get $d) (i32.const 3)) (then (i32.sub (local.get $c) (local.get $w)))
          (else (i32.add (local.get $c) (local.get $w)))))))))
  (func $route (param $goal i32) (param $w i32) (local $c i32) (local $n i32)
    (local.set $c (local.get $goal))
    (local.set $n (i32.const 1))
    (block $b (loop $l
      (br_if $b (i32.eq (i32.load8_u (i32.add (i32.const 65536) (local.get $c))) (i32.const 5)))
      (local.set $c (call $back (local.get $c) (local.get $w)))
      (local.set $n (i32.add (local.get $n) (i32.const 1)))
      (br $l)))
    (i32.store (i32.const 72) (local.get $n))
    (local.set $c (local.get $goal))
    (block $b (loop $l
      (local.set $n (i32.sub (local.get $n) (i32.const 1)))
      (i32.store (i32.add (i32.const 80) (i32.shl (local.get $n) (i32.const 2))) (local.get $c))
      (br_if $b (i32.eqz (local.get $n)))
      (local.set $c (call $back (local.get $c) (local.get $w)))
      (br $l))))
  (func (export "step") (param $k i64) (local $left i32) (local $c i32) (local $x i32) (local $y i32) (local $w i32) (local $h i32)
    (if (i32.eq (global.get $state) (i32.const 2)) (then (return)))
    (local.set $w (i32.load (i32.const 5308420)))
    (local.set $h (i32.load (i32.const 5308424)))
    (if (i32.eqz (global.get $state))
      (then (call $try (i32.load (i32.const 5308428)) (i32.const 5)) (global.set $state (i32.const 1))))
    ;; The share a step does: 20,000 cells.
    (local.set $left (i32.const 20000))
    (block $out (loop $each
      (if (i32.ge_u (global.get $head) (global.get $tail))
        (then (global.set $state (i32.const 2)) (i32.store (i32.const 64) (i32.const 1)) (return)))
      (br_if $out (i32.eqz (local.get $left)))
      (local.set $left (i32.sub (local.get $left) (i32.const 1)))
      (local.set $c (i32.load (i32.add (i32.const 1114112) (i32.shl (global.get $head) (i32.const 2)))))
      (global.set $head (i32.add (global.get $head) (i32.const 1)))
      (if (i32.eq (local.get $c) (i32.load (i32.const 5308432)))
        (then (call $route (local.get $c) (local.get $w)) (global.set $state (i32.const 2))
          (i32.store (i32.const 64) (i32.const 1)) (return)))
      (local.set $x (i32.rem_u (local.get $c) (local.get $w)))
      (local.set $y (i32.div_u (local.get $c) (local.get $w)))
      (if (i32.lt_u (i32.add (local.get $x) (i32.const 1)) (local.get $w)) (then (call $try (i32.add (local.get $c) (i32.const 1)) (i32.const 1))))
      (if (local.get $x) (then (call $try (i32.sub (local.get $c) (i32.const 1)) (i32.const 2))))
      (if (i32.lt_u (i32.add (local.get $y) (i32.const 1)) (local.get $h)) (then (call $try (i32.add (local.get $c) (local.get $w)) (i32.const 3))))
      (if (local.get $y) (then (call $try (i32.sub (local.get $c) (local.get $w)) (i32.const 4))))
      (br $each)))))
```

```json grid_search_split
{"writes": {"done": {"type": "i32"}, "route_len": {"type": "i32"}, "route": {"type": "i32", "count": 4096}}, "budget": {"fuel": 10000000, "memory": 8}}
```

## Key a game's rolls by the action

A game draws its rolls, such as a hit, a drop or a die, from streams keyed by the seed `init` gets and the action's number, never from the step's seed. So the step a click lands on can't change a roll, and a throw stamped one step later rolls the same face. The grid core kit's check rng.timing holds a game to this: it replays each run with an action stamped one step later and requires the same outcome.

`dice` reads the control `roll`. Each entry of it a step reads is one throw, numbered 1, 2, 3 and on in the order the track gives them. Each throw's face, 1 to 6, comes from hash(the seed `init` got, the throw's number), and `die` holds the latest throw's face, 0 before the first.

```wat dice
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 512))
  ;; Reads: roll's entry count at 0, the step's seed at 264. Writes: die at 512. The seed init got at
  ;; 1,024 and the throws so far at 1,032.
  (func (export "init") (param $seed i64) (i64.store (i32.const 1024) (local.get $seed)))
  (func (export "step") (param $k i64) (local $n i32) (local $key i64) (local $x i64)
    (local.set $n (i32.load (i32.const 0)))
    (block $done (loop $each
      (br_if $done (i32.eqz (local.get $n)))
      (local.set $n (i32.sub (local.get $n) (i32.const 1)))
      (i32.store (i32.const 1032) (i32.add (i32.load (i32.const 1032)) (i32.const 1)))
      (local.set $key (i64.load (i32.const 1024)))
      ;; splitmix64 of the key and the throw's number
      (local.set $x (i64.add (local.get $key) (i64.mul (i64.extend_i32_u (i32.load (i32.const 1032))) (i64.const -7046029254386353131))))
      (local.set $x (i64.mul (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 30))) (i64.const -4658895280553007687)))
      (local.set $x (i64.mul (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 27))) (i64.const -7723592293110705685)))
      (local.set $x (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 31))))
      (i32.store (i32.const 512) (i32.add (i32.wrap_i64 (i64.rem_u (local.get $x) (i64.const 6))) (i32.const 1)))
      (br $each))))
)
```

```json dice
{"reads": ["roll"], "writes": {"die": {"type": "i32"}}}
```

## Pose a character from its own logic

A piece whose characters react to play, with feet planted on the ground, gear that swings from a hit and an arm that follows the aim, writes their pose as numbers, and the canvas skins it. The logic item writes a quat array, one rotation per bone relative to the bone's rest, and a skinned `mesh.asset` reads it with `pose: {array, bones, from, blend}` (Asset: skinned playback: poses from logic). The program draws nothing. One array can hold every character: give it a count of characters × bones and set each item's `from` to its first element. Write every element a pose reads as a unit quat: an element never written is a zero quat, and a zero, a non-finite or a quat whose length strays past 1 ± 0.001 puts its bone at rest and raises `column.out_of_range`. Declare the array `interpolate: linear` and a 20 Hz walk draws smoothly at 60 frames a second, one step late.

Logic never reads the evaluated bones. Anything the piece needs from the pose, such as a muzzle, a socket, a hit shape or where a foot lands, comes from its own forward kinematics of the numbers it wrote, with the rig's rest lengths as its constants. Footsteps are occurrences: emit one at the step a foot strikes, and a sound or a puff reads the list.

`pose_walk` walks in place at 20 Hz. Its rig's legs hang from hips at (±0.1, 0.9, 0) m, a thigh and a shin of 0.45 m each, and its right arm reaches 0.75 m along +z from a shoulder at (−0.2, 1.4, 0) m to the muzzle, in the character's own space. Each thigh swings 25° forward and back over 20 steps, a shin bends up to 40° while its leg swings forward, and the arm sweeps 40° each way about +y over 80 steps. It writes `pose` (thigh_l, shin_l, thigh_r, shin_r, upper_arm_r, forearm_r) and `muzzle`, and emits `footstep` with the foot (0 left, 1 right) and where it lands at each heel strike.

```wat pose_walk
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (global (export "emits_at") i32 (i32.const 2048))
  ;; Writes: pose, six quats as x, y, z, w, at 1,024; muzzle, a vec3, at 1,216. Emits: footstep's
  ;; count at 2,048, then one row of a and b (u32), foot (i32) and at (vec3), 36 bytes.
  (func (export "init") (param i64))
  (func $sin (param $x f64) (result f64) (local $x2 f64)
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    (f64.mul (local.get $x)
      (f64.sub (f64.const 1)
        (f64.mul (local.get $x2) (f64.sub (f64.const 0.16666666666666666)
          (f64.mul (local.get $x2) (f64.sub (f64.const 0.008333333333333333)
            (f64.mul (local.get $x2) (f64.const 0.0001984126984126984)))))))))
  (func $cos (param $x f64) (result f64) (local $x2 f64)
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    (f64.sub (f64.const 1)
      (f64.mul (local.get $x2) (f64.sub (f64.const 0.5)
        (f64.mul (local.get $x2) (f64.sub (f64.const 0.041666666666666664)
          (f64.mul (local.get $x2) (f64.const 0.001388888888888889))))))))
  ;; A unit quat at $at turning $a radians about x ($axis 0) or y ($axis 1).
  (func $turn (param $at i32) (param $axis i32) (param $a f64)
    (f64.store (local.get $at) (f64.const 0))
    (f64.store offset=8 (local.get $at) (f64.const 0))
    (f64.store offset=16 (local.get $at) (f64.const 0))
    (f64.store (i32.add (local.get $at) (i32.shl (local.get $axis) (i32.const 3)))
      (call $sin (f64.mul (local.get $a) (f64.const 0.5))))
    (f64.store offset=24 (local.get $at) (call $cos (f64.mul (local.get $a) (f64.const 0.5)))))
  ;; A swing from -1 to 1 and back over 2 × $n steps, 1 at step $n of it.
  (func $swing (param $p i32) (param $n i32) (result f64) (local $h i32)
    (local.set $h (i32.shr_u (local.get $n) (i32.const 1)))
    (f64.div
      (f64.convert_i32_s (select
        (i32.sub (local.get $p) (local.get $h))
        (i32.sub (i32.add (local.get $n) (local.get $h)) (local.get $p))
        (i32.lt_s (local.get $p) (local.get $n))))
      (f64.convert_i32_s (local.get $h))))
  ;; A leg at phase $p of 20: its thigh pitches forward 25 degrees at 1; its shin bends up to 40
  ;; degrees while the leg swings forward, steps 0 to 9.
  (func $leg (param $at i32) (param $p i32) (local $s f64)
    (local.set $s (call $swing (local.get $p) (i32.const 10)))
    (call $turn (local.get $at) (i32.const 0) (f64.mul (local.get $s) (f64.const -0.4363323129985824)))
    (call $turn (i32.add (local.get $at) (i32.const 32)) (i32.const 0)
      (select
        (f64.mul (f64.sub (f64.const 1) (f64.abs (local.get $s))) (f64.const 0.6981317007977318))
        (f64.const 0)
        (i32.lt_s (local.get $p) (i32.const 10)))))
  (func (export "step") (param $k i64) (local $p i32) (local $aim f64)
    (local.set $p (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 20))))
    (call $leg (i32.const 1024) (local.get $p))
    (call $leg (i32.const 1088) (i32.rem_u (i32.add (local.get $p) (i32.const 10)) (i32.const 20)))
    (local.set $aim (f64.mul (f64.const 0.6981317007977318)
      (call $swing (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 80))) (i32.const 40))))
    (call $turn (i32.const 1152) (i32.const 1) (local.get $aim))
    (call $turn (i32.const 1184) (i32.const 1) (f64.const 0))
    ;; The muzzle by the piece's own forward kinematics: the shoulder, then 0.75 m along the arm.
    (f64.store (i32.const 1216) (f64.add (f64.const -0.2) (f64.mul (f64.const 0.75) (call $sin (local.get $aim)))))
    (f64.store (i32.const 1224) (f64.const 1.4))
    (f64.store (i32.const 1232) (f64.mul (f64.const 0.75) (call $cos (local.get $aim))))
    ;; A heel strikes when its thigh is furthest forward: the left at phase 10, the right at 0. Its
    ;; foot lands 0.9 m along the straight leg from its hip, pitched 25 degrees forward.
    (if (i32.eqz (i32.rem_u (local.get $p) (i32.const 10)))
      (then
        (i32.store (i32.const 2048) (i32.const 1))
        (i64.store (i32.const 2052) (i64.const 0))
        (i32.store (i32.const 2060) (i32.eqz (local.get $p)))
        (f64.store (i32.const 2064) (select (f64.const -0.1) (f64.const 0.1) (i32.eqz (local.get $p))))
        (f64.store (i32.const 2072) (f64.sub (f64.const 0.9) (f64.mul (f64.const 0.9) (call $cos (f64.const 0.4363323129985824)))))
        (f64.store (i32.const 2080) (f64.mul (f64.const 0.9) (call $sin (f64.const 0.4363323129985824)))))))
)
```

```json pose_walk
{"step_rate": 20, "writes": {"pose": {"type": "quat", "count": 6, "interpolate": "linear"}, "muzzle": {"type": "vec3", "unit": "m"}}, "emits": {"footstep": {"fields": {"foot": "i32", "at": "vec3"}, "max_per_step": 1}}}
```

The character reads the pose by its bones, in the order the program writes them:

```json pose_walk_character
{"kind": "mesh.asset@1", "params": {"sha256": "<the rig's glTF>", "node": {"scene": 0}, "pose": {"array": "walker.pose", "bones": ["thigh_l", "shin_l", "thigh_r", "shin_r", "upper_arm_r", "forearm_r"]}}}
```

Eight characters of a crowd read one array of 8 × 6 quats, each item with its own `from`: 0, 6, 12 and on to 42. A step that changes one character's slice uploads that character's palette alone.

## A real-time arena game

An arena game adds four things to the work above: moves a character body doesn't make, an effect too large for one step, a match window that fits the frame, and rolls that don't move with the step. Each has an example in the gallery, with its program's source; deep_kinds finds it by the words in its title.

### A controller of the piece's own

A character body (body@1, kind character) walks, steps up and jumps by the physics module's own controller, the same on every backend. It never climbs, keeps no jump buffer or coyote window, and moves only by its inputs, its controller and gravity. When a game needs a move the body doesn't make, the piece writes a controller of its own in its logic item, over the level's static shapes: the navigate job, with `shapes`, writes them as a static.shapes@1 asset, and the item reads it as its one data asset. Pick from this table by the moves your game needs: a row whose `body` is true is a move a character body makes on the course below, with the same capsule; a row whose `body` is false needs the controller.

```json moves
[
{"id": "ground", "move": "walks the floor, held to it by a ground probe", "controller": true, "body": true, "why": "A character body stays grounded on a walkable surface within its snap, 0.2 m, below; the controller probes 40 mm below its feet."},
{"id": "step_up", "move": "steps up the 0.35 m step with no jump", "controller": true, "body": true, "why": "A step no higher than its step height, 0.4 m on this course, lifts it."},
{"id": "ledge_jump", "move": "jumps onto the 1 m ledge", "controller": true, "body": true, "why": "A jump on a grounded step lifts it by its jump height, 1.25 m on this course; walking at 3 m/s, it lands on the ledge, where at 6 m/s it flies over it."},
{"id": "jump_buffer", "move": "a jump pressed up to 6 steps before it lands jumps as it lands", "controller": true, "body": false, "why": "A jump off the ground does nothing, so a press before it lands is lost."},
{"id": "coyote", "move": "a jump pressed up to 6 steps after it walks off an edge still jumps", "controller": true, "body": false, "why": "It jumps only on a grounded step."},
{"id": "wall_climb", "move": "climbs a wall face its rules open", "controller": true, "body": false, "why": "It never climbs: a face higher than its step height stops it, so its lowest point never rises more than its step height at the wall."},
{"id": "scripted_arc", "move": "moves along a scripted arc, whatever gravity does", "controller": true, "body": false, "why": "It moves only by its inputs, its controller and gravity."}
]
```

The course runs along +x with +y up, in metres, each block named by its top face: the floor at 0 from x −2 to 24, the step at 0.35 from 2 to 4, the ledge at 1 from 7 to 10 and the wall at 3 from 13 to 16. The capsule is 0.3 m in radius and 1.8 m tall, and starts with its lowest point at (0, 0). `shapes` is the course's static.shapes@1 asset in base64, as the navigate job writes it (params {"form":"grid","capsule":{"radius":0.3,"height":1.8},"climb":0.4,"cell":0.25,"shapes":true}); `world` is the same course for deep-physics, with a character body `hero` of that capsule whose step height is 0.4 m and jump height 1.25 m, and the inputs `walk` (move) and `hop` (jump).

```json arena_course
{"shapes":"U0hQUwEAAAAIBotj6ZwNJuZdceXTwJj4u3ucoMlx/0yb8siChLt9MgQAAABmbG9vcgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADBBAAAAvwAAAAAAAAAAAAAAAAAAAAAAAIA/AABQQQAAAD8AAABAbGVkZ2UAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIQQAAAD8AAAAAAAAAAAAAAAAAAAAAAACAPwAAwD8AAAA/AAAAQHN0ZXAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEAzMzM+AAAAAAAAAAAAAAAAAAAAAAAAgD8AAIA/MzMzPgAAAEB3YWxsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGhBAADAPwAAAAAAAAAAAAAAAAAAAAAAAIA/AADAPwAAwD8AAABA","world":{"kind":"physics.world@1","dimensions":3,"step_rate":60,"substeps":4,"gravity":[0,-9.81,0],"seed":275,"mode":"dynamic","capacity":{"bodies":8,"shapes":8,"joints":0,"contacts":64,"particles":0},"backend":{"name":"rapier3d","version":"=0.36.1"},"contact_materials":{"m":{"friction":0.5,"restitution":0,"density":1000}},"shapes":{"capsule":{"kind":"capsule","half_height":0.6,"radius":0.3},"floor":{"kind":"box","half":[13,0.5,2]},"step":{"kind":"box","half":[1,0.175,2]},"ledge":{"kind":"box","half":[1.5,0.5,2]},"wall":{"kind":"box","half":[1.5,1.5,2]}},"bodies":{"floor":{"kind":"static","shapes":[{"shape":"floor","contact_material":"m"}],"pose":{"pos":[11,-0.5,0]}},"step":{"kind":"static","shapes":[{"shape":"step","contact_material":"m"}],"pose":{"pos":[3,0.175,0]}},"ledge":{"kind":"static","shapes":[{"shape":"ledge","contact_material":"m"}],"pose":{"pos":[8.5,0.5,0]}},"wall":{"kind":"static","shapes":[{"shape":"wall","contact_material":"m"}],"pose":{"pos":[14.5,1.5,0]}},"hero":{"kind":"character","shapes":[{"shape":"capsule","contact_material":"m"}],"pose":{"pos":[0,0.91,0]},"character":{"step":{"height":0.4},"jump":{"height":1.25}}}},"inputs":{"walk":{"kind":"move","targets":["hero"]},"hop":{"kind":"jump","targets":["hero"]}}}}
```

The arena controller (Logic: an arena controller over the level's static shapes; its source arena-controller.wat) reads the controls `move`, `jump` and `arc` and writes `feet` (x and y of the capsule's lowest point in mm), `state` (0 on the ground, 1 in the air, 2 climbing, 3 on the arc) and `open` (1 once its rules have opened the wall). It collides the capsule against the asset's boxes in integer millimetres, so every host moves it the same. Its rules open the wall at a step, the one line `(global $opens i64 (i64.const 300))`: before step 300 the wall stops it as any face does. Each example ships with its fixtures, an input track and the arrays expected at given steps, as a library's do; deep-logic's call `fixture` runs one, with logic.determinism. `arena_controller_course` walks the course at 3 m/s, `move` 0.5: up the step, a jump onto the ledge, a wait at the wall until it opens at step 300, the climb, and the scripted arc off the wall's far side. `arena_controller_feel` jumps by its buffer, a press 6 steps before it lands, and by its coyote window, a press 6 steps after it walks off the ledge.

```json fixture arena_controller_course
{"name":"arena_controller_course","controls":{"move":{"kind":"slider","range":[-1,1],"default":0,"increment":1},"jump":{"kind":"slider","range":[0,1],"default":0,"increment":1},"arc":{"kind":"slider","range":[0,1],"default":0,"increment":1}},"item":{"kind":"logic@1","params":{"program":"218791df57123e06eeec50f3560187346c94d59c0aeedcef287aa8019dadddf1","step_rate":60,"reads":["move","jump","arc"],"writes":{"feet":{"type":"i32","count":2},"state":{"type":"i32"},"open":{"type":"i32"}},"assets":["eba89eec553f5494a261503210b03932448435b6d973936f945fb8cab8af3644"]}},"track":[{"t":0,"seq":0,"control":"move","value":0.5,"writer":"you","player":1},{"t":1411200000,"seq":1,"control":"jump","value":1,"writer":"you","player":1},{"t":2058000000,"seq":2,"control":"move","value":1,"writer":"you","player":1},{"t":4292400000,"seq":3,"control":"arc","value":1,"writer":"you","player":1},{"t":5350800000,"seq":4,"control":"move","value":0,"writer":"you","player":1}],"steps":480,"expect":{"arrays":{"60":{"feet":[3050,350],"state":[0]},"150":{"feet":[7450,1302],"state":[1]},"200":{"feet":[11250,865],"state":[1]},"280":{"feet":[12700,0],"state":[0],"open":[0]},"299":{"feet":[12700,0],"state":[0],"open":[0]},"330":{"feet":[12700,1500],"state":[2],"open":[1]},"361":{"feet":[13400,3000],"state":[0],"open":[1]},"380":{"feet":[14900,4152],"state":[3],"open":[1]},"479":{"feet":[21700,0],"state":[0],"open":[1]}}}}
```

```json fixture arena_controller_feel
{"name":"arena_controller_feel","controls":{"move":{"kind":"slider","range":[-1,1],"default":0,"increment":1},"jump":{"kind":"slider","range":[0,1],"default":0,"increment":1},"arc":{"kind":"slider","range":[0,1],"default":0,"increment":1}},"item":{"kind":"logic@1","params":{"program":"218791df57123e06eeec50f3560187346c94d59c0aeedcef287aa8019dadddf1","step_rate":60,"reads":["move","jump","arc"],"writes":{"feet":{"type":"i32","count":2},"state":{"type":"i32"},"open":{"type":"i32"}},"assets":["eba89eec553f5494a261503210b03932448435b6d973936f945fb8cab8af3644"]}},"track":[{"t":0,"seq":0,"control":"move","value":1,"writer":"you","player":1},{"t":564480000,"seq":1,"control":"jump","value":1,"writer":"you","player":1},{"t":1070160000,"seq":2,"control":"jump","value":1,"writer":"you","player":1},{"t":1764000000,"seq":3,"control":"move","value":0,"writer":"you","player":1}],"steps":180,"expect":{"arrays":{"47":{"feet":[4800,305],"state":[1],"open":[0]},"48":{"feet":[4900,392],"state":[1],"open":[0]},"97":{"feet":[9800,1000],"state":[0],"open":[0]},"98":{"feet":[9900,1087],"state":[1],"open":[0]},"179":{"feet":[12700,0],"state":[0],"open":[0]}}}}
```

### A paint stamp split across steps

A paint stamp claims every cell of a 96 by 96 grid whose squared distance from its centre, in cells, is at most its radius squared, the one line `(global $radius2 i32 (i32.const 1100))`: 3,457 cells, all of them on the grid when it lands in the middle. Done in one step it costs 9,990,853 fuel, just under the fuel budget's 10,000,000, which is also the showpiece class's ceiling at 60 Hz on both hosts; at 120 Hz it is 1.33 times the web's ceiling, 7,537,688, so logic.budget fails it on the web there. Split, it claims its cells in rings: nearest the centre first by squared distance in cells, ties by row then column, 900 of its cells a step, on the grid or off it, so a step costs the same wherever the stamp lands, the one line `(global $share i32 (i32.const 900))`. Its busiest step costs 3,101,362 fuel, under the smallest ceiling of the hosts it plays on at 60 and 120 Hz, the web's 7,537,688 at 120 Hz. Since the order is fixed and the share counts cells, not time, the cells and their order are the same on every host, at any step rate and whatever step its entry lands in, and the grid after its last ring equals the one-step grid. Set the share to 3,457 or more and the same program is the one-step stamp. The example: Logic: a paint stamp that claims its cells in rings (paint-stamp.wat). `grid` holds each cell's claim number, the first claimed 1; `paint_stamp_rings` stamps at the grid's centre at step 1.

```json fixture paint_stamp_rings
{"name":"paint_stamp_rings","controls":{"stamp":{"kind":"slider","range":[0,9215],"default":0,"increment":1}},"item":{"kind":"logic@1","params":{"program":"f1f9fa61689eceb9bb0924642f8629bf1681130a4386833fc0253e51df1fc51a","step_rate":60,"reads":["stamp"],"writes":{"grid":{"type":"i32","count":9216},"claimed":{"type":"i32"},"done":{"type":"i32"}},"budget":{"fuel":10000000}}},"track":[{"t":11760000,"seq":0,"control":"stamp","value":4656,"writer":"you","player":1}],"steps":12,"expect":{"arrays":{"1":{"claimed":[900],"done":[0]},"2":{"claimed":[1800],"done":[0]},"3":{"claimed":[2700],"done":[0]},"4":{"claimed":[3457],"done":[1]},"11":{"claimed":[3457],"done":[1]}}}}
```

### A match window from net.budget

net.budget plays a match's busiest stretch with a full window to roll back each frame and reports, for each host it names, the largest window whose worst frame fits the class's frame CPU there. A match declares at most the smallest window the report gives for the hosts it plays on; where that is 0, it plays lockstep, window 0, and net.budget measures one match step against the frame instead. The class's frame CPU stays as the class table sets it, 4 ms in the showpiece class, so a heavy step shrinks the window, never the other way round.

The two-seat arena match (Net: a two-seat arena match at its rollback window; arena-match.wat) moves each seat's mover, paints a 9 by 9 block where a seat fires, and every step counts each seat's cover over its 128 by 128 grid and folds the grid into `digest`, 108 rounds of a multiply a cell, each on the last's product. That costs about 8.23 million fuel a step, under the web's step ceiling at 60 Hz, the fuel budget's cap of 10,000,000, and its time follows the multiplies, so its window is small and steady. Keys a person plays it by: seat 1 moves on a, s and d and fires on w; seat 2 moves on j, k and l and fires on i. On the reference Mac, with `on: [app, web]`, net.budget reports a window of 1 on both the app and the web; its net item declares the smallest window the two report, `window` 1, the largest both pass, with `delay` 0: each seat's entries go out on the step that makes them, and the window hides a message up to a step late. At window 2 net.budget fails on both hosts, naming the host and the logic module. At window 0 it passes net.budget's lockstep form. net.rollback passes at window 1 with the app and the web player in one match.

```json fixture arena_match_rounds
{"name":"arena_match_rounds","controls":{"move1":{"kind":"slider","range":[-1,1],"default":0,"increment":1},"move2":{"kind":"slider","range":[-1,1],"default":0,"increment":1},"fire1":{"kind":"slider","range":[0,1],"default":0,"increment":1},"fire2":{"kind":"slider","range":[0,1],"default":0,"increment":1}},"item":{"kind":"logic@1","params":{"program":"1cf0354b60e7646ba233f9361e806260633b32b12da4919fff21e234d0f1c546","step_rate":60,"reads":["move1","move2","fire1","fire2"],"writes":{"movers":{"type":"i32","count":2},"shots":{"type":"i32","count":2},"cover":{"type":"i32","count":2},"digest":{"type":"i32"}},"budget":{"fuel":10000000}}},"track":[{"t":0,"seq":0,"control":"move1","value":1,"writer":"you","player":1},{"t":0,"seq":1,"control":"move2","value":-1,"writer":"you","player":2},{"t":352800000,"seq":2,"control":"fire1","value":1,"writer":"you","player":1},{"t":529200000,"seq":3,"control":"fire2","value":1,"writer":"you","player":2},{"t":1058400000,"seq":4,"control":"move1","value":-1,"writer":"you","player":1},{"t":1411200000,"seq":5,"control":"fire1","value":1,"writer":"you","player":1}],"steps":180,"expect":{"arrays":{"60":{"movers":[9300,3500],"shots":[1,1],"cover":[133,133],"digest":[-1983122865]},"120":{"movers":[9100,0],"shots":[2,1],"cover":[234,168],"digest":[-68492678]},"179":{"movers":[3200,0],"shots":[2,1],"cover":[235,168],"digest":[1487723131]}}}}
```

### Rolls by shot

A shot's spread is a roll, so it follows the rule above: each comes from hash(the seed `init` gets, the seat, the shot's number), never the step's seed, so a fire entry stamped one step later draws the same spread. The example: Logic: each shot's spread keyed by its seat and number (shot-spread.wat). It reads the control `fire`, each entry one shot by the seat its entry's player names, 1 or 2, and writes `spread`, each seat's latest shot's spread in milliradians, −60 to 60, and `shots`, each seat's shots so far.

```json fixture shot_spread_shots
{"name":"shot_spread_shots","controls":{"fire":{"kind":"slider","range":[0,1],"default":0,"increment":1}},"item":{"kind":"logic@1","params":{"program":"3b98b0febcc19a478e8ab66732e12be707e165edf644aec49103333362dc7171","step_rate":60,"reads":["fire"],"writes":{"spread":{"type":"i32","count":2},"shots":{"type":"i32","count":2}}}},"track":[{"t":58800000,"seq":0,"control":"fire","value":1,"writer":"you","player":1},{"t":235200000,"seq":1,"control":"fire","value":1,"writer":"you","player":2},{"t":352800000,"seq":2,"control":"fire","value":1,"writer":"you","player":1},{"t":1058400000,"seq":3,"control":"fire","value":1,"writer":"you","player":1},{"t":1176000000,"seq":4,"control":"fire","value":1,"writer":"you","player":2}],"steps":120,"expect":{"arrays":{"10":{"spread":[-53,0],"shots":[1,0]},"40":{"spread":[19,-36],"shots":[2,1]},"119":{"spread":[-52,31],"shots":[3,2]}}}}
```
