;; The logic guide's arena controller (deep_kinds search "arena controller"): a controller of the
;; piece's own, in its logic, over the level's static shapes, for the moves a character body doesn't
;; make. Its one data asset is the level's static.shapes@1 asset (Asset job: navigate, with
;; `shapes`); init reads its boxes, axis aligned, into a table, and every step collides the capsule
;; against them by the capsule's box. Its math is integer: millimetres and millimetres a step.
;; The item `controller` (60 Hz) reads three controls: move (each entry's value, -1 to 1, sets the
;; walk at 6 m/s times it, held until the next), jump (each entry a press) and arc (each entry
;; starts the scripted arc from the ground). It writes `feet`, x and y of the capsule's lowest point
;; in mm; `state`, 0 on the ground, 1 in the air, 2 climbing, 3 on the arc; and `open`, 1 once its
;; rules have opened the wall.
;; Its moves: a ground probe that keeps it on a floor within 40 mm below; a step up onto a box at
;; most 0.4 m above its feet; a jump of about 1.3 m; a jump buffer, so a press up to 6 steps before
;; it lands jumps as it lands; a coyote window, so a press up to 6 steps after it walks off an edge
;; still jumps; a climb up a wall face, at 3 m/s while it walks into it, only once its rules have
;; opened that wall; and a scripted arc of 40 steps, 3 m forward and 1.2 m up and down again, that
;; follows its own path whatever gravity does. Its rules open the box named `wall` at step $opens.
;; Region map: reads move at 0, jump at 264, arc at 528 (each a u32 count, 4 zero bytes, then 16
;; entries of a u32 player, 4 zero bytes and an f64), the step's seed at 792; writes feet at 1024
;; (two i32s), state at 1032, open at 1040. The box table at 2048, 20 bytes a box: x0, x1, y0, y1
;; and 1 for the wall. The asset at 4096: a u32 of its length, then its bytes.
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (global (export "assets_at") i32 (i32.const 4096))
  ;; The step at which its rules open the wall.
  (global $opens i64 (i64.const 300))
  (global $boxes (mut i32) (i32.const 0))
  (global $walk (mut i32) (i32.const 0))
  (global $x (mut i32) (i32.const 0))
  (global $y (mut i32) (i32.const 0))
  (global $vy (mut i32) (i32.const 0))
  ;; Steps since it last stood on a floor, 0 while it stands; whether it jumped since; the steps
  ;; a press stays buffered; the box it climbs, plus 1; the arc's step and where it started.
  (global $air (mut i32) (i32.const 0))
  (global $jumped (mut i32) (i32.const 0))
  (global $buffer (mut i32) (i32.const 0))
  (global $climb (mut i32) (i32.const 0))
  (global $arc (mut i32) (i32.const 0))
  (global $ax (mut i32) (i32.const 0))
  (global $ay (mut i32) (i32.const 0))
  (func $mm (param $at i32) (result i32)
    (i32.trunc_f64_s (f64.nearest (f64.mul (f64.promote_f32 (f32.load (local.get $at))) (f64.const 1000)))))
  (func $box (param $i i32) (result i32) (i32.add (i32.const 2048) (i32.mul (local.get $i) (i32.const 20))))
  ;; The boxes of the static.shapes@1 asset: header 44 bytes, then 76 a shape (an ID of 32 bytes,
  ;; kind at +32, 0 a box, position at +36, half extents at +64).
  (func (export "init") (param i64) (local $n i32) (local $i i32) (local $s i32) (local $b i32)
    (local.set $n (i32.load (i32.const 4140)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $s (i32.add (i32.const 4144) (i32.mul (local.get $i) (i32.const 76))))
      (if (i32.and (i32.eqz (i32.load (i32.add (local.get $s) (i32.const 32)))) (i32.lt_u (global.get $boxes) (i32.const 64)))
        (then
          (local.set $b (call $box (global.get $boxes)))
          (i32.store (local.get $b) (i32.sub (call $mm (i32.add (local.get $s) (i32.const 36))) (call $mm (i32.add (local.get $s) (i32.const 64)))))
          (i32.store offset=4 (local.get $b) (i32.add (call $mm (i32.add (local.get $s) (i32.const 36))) (call $mm (i32.add (local.get $s) (i32.const 64)))))
          (i32.store offset=8 (local.get $b) (i32.sub (call $mm (i32.add (local.get $s) (i32.const 40))) (call $mm (i32.add (local.get $s) (i32.const 68)))))
          (i32.store offset=12 (local.get $b) (i32.add (call $mm (i32.add (local.get $s) (i32.const 40))) (call $mm (i32.add (local.get $s) (i32.const 68)))))
          (i32.store offset=16 (local.get $b)
            (i32.and (i32.eq (i32.load (local.get $s)) (i32.const 0x6c6c6177)) (i32.eqz (i32.load8_u offset=4 (local.get $s)))))
          (global.set $boxes (i32.add (global.get $boxes) (i32.const 1)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each))))
  ;; Whether box $b lies under the capsule's footprint at x.
  (func $under (param $b i32) (param $x i32) (result i32)
    (i32.and (i32.lt_s (i32.load (local.get $b)) (i32.add (local.get $x) (i32.const 300)))
             (i32.gt_s (i32.load offset=4 (local.get $b)) (i32.sub (local.get $x) (i32.const 300)))))
  ;; The highest top under the footprint from $low up to $high, or $none.
  (func $floor (param $low i32) (param $high i32) (param $none i32) (result i32) (local $i i32) (local $b i32) (local $top i32) (local $best i32)
    (local.set $best (local.get $none))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (global.get $boxes)))
      (local.set $b (call $box (local.get $i)))
      (local.set $top (i32.load offset=12 (local.get $b)))
      (if (i32.and (call $under (local.get $b) (global.get $x))
            (i32.and (i32.ge_s (local.get $top) (local.get $low)) (i32.le_s (local.get $top) (local.get $high))))
        (then (if (i32.or (i32.eq (local.get $best) (local.get $none)) (i32.gt_s (local.get $top) (local.get $best)))
          (then (local.set $best (local.get $top))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (local.get $best))
  ;; The walk: blocked by a box's face, stepping up onto one at most 0.4 m above its feet while it
  ;; stands, and climbing a face its rules have opened.
  (func $walk (local $nx i32) (local $i i32) (local $b i32)
    (if (i32.eqz (global.get $walk)) (then (return)))
    (local.set $nx (i32.add (global.get $x) (global.get $walk)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (global.get $boxes)))
      (local.set $b (call $box (local.get $i)))
      (if (i32.and
            (i32.and (i32.gt_s (i32.load offset=12 (local.get $b)) (global.get $y))
                     (i32.lt_s (i32.load offset=8 (local.get $b)) (i32.add (global.get $y) (i32.const 1800))))
            (call $under (local.get $b) (local.get $nx)))
        (then
          (if (i32.and (i32.eqz (global.get $air))
                (i32.le_s (i32.sub (i32.load offset=12 (local.get $b)) (global.get $y)) (i32.const 400)))
            (then (global.set $y (i32.load offset=12 (local.get $b))))
            (else
              (local.set $nx (select
                (i32.sub (i32.load (local.get $b)) (i32.const 300))
                (i32.add (i32.load offset=4 (local.get $b)) (i32.const 300))
                (i32.gt_s (global.get $walk) (i32.const 0))))
              (if (i32.and (i32.load offset=16 (local.get $b)) (i32.load (i32.const 1040)))
                (then (global.set $climb (i32.add (local.get $i) (i32.const 1)))))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (global.set $x (local.get $nx)))
  ;; Up the face at 3 m/s while it walks into it; over the top onto the box once its feet reach it.
  (func $climbing (local $b i32)
    (local.set $b (call $box (i32.sub (global.get $climb) (i32.const 1))))
    (if (i32.eqz (global.get $walk))
      (then (global.set $climb (i32.const 0)) (global.set $air (i32.const 1)) (global.set $vy (i32.const 0)) (return)))
    (global.set $y (i32.add (global.get $y) (i32.const 50)))
    (if (i32.ge_s (global.get $y) (i32.load offset=12 (local.get $b)))
      (then
        (global.set $y (i32.load offset=12 (local.get $b)))
        (global.set $x (select
          (i32.add (i32.load (local.get $b)) (i32.const 300))
          (i32.sub (i32.load offset=4 (local.get $b)) (i32.const 300))
          (i32.gt_s (global.get $walk) (i32.const 0))))
        (global.set $climb (i32.const 0))
        (global.set $air (i32.const 0))
        (global.set $jumped (i32.const 0))
        (global.set $vy (i32.const 0)))))
  ;; The scripted arc: its own path, 75 mm forward and 3 t (40 - t) mm above its start at its t-th
  ;; step, whatever gravity does; at its end it falls from there.
  (func $arcing (local $t i32)
    (local.set $t (global.get $arc))
    (global.set $x (i32.add (global.get $ax) (i32.mul (local.get $t) (i32.const 75))))
    (global.set $y (i32.add (global.get $ay) (i32.mul (i32.const 3) (i32.mul (local.get $t) (i32.sub (i32.const 40) (local.get $t))))))
    (global.set $arc (i32.add (local.get $t) (i32.const 1)))
    (if (i32.ge_s (local.get $t) (i32.const 40))
      (then (global.set $arc (i32.const 0)) (global.set $air (i32.const 1)) (global.set $jumped (i32.const 1)) (global.set $vy (i32.const 0)))))
  ;; Falls, rises and lands, or stands on the floor its probe finds within 40 mm below.
  (func $fall (local $ny i32) (local $top i32) (local $i i32) (local $b i32) (local $bottom i32)
    (if (i32.eqz (global.get $air))
      (then
        (local.set $top (call $floor (i32.sub (global.get $y) (i32.const 40)) (global.get $y) (i32.const -2147483648)))
        (if (i32.ne (local.get $top) (i32.const -2147483648))
          (then (global.set $y (local.get $top)) (return)))
        (global.set $air (i32.const 1))
        (global.set $vy (i32.const 0))
        (return)))
    (global.set $vy (i32.sub (global.get $vy) (i32.const 3)))
    (local.set $ny (i32.add (global.get $y) (global.get $vy)))
    (if (i32.lt_s (global.get $vy) (i32.const 0))
      (then
        (local.set $top (call $floor (local.get $ny) (global.get $y) (i32.const -2147483648)))
        (if (i32.ne (local.get $top) (i32.const -2147483648))
          (then
            (global.set $y (local.get $top))
            (global.set $vy (i32.const 0))
            (global.set $air (i32.const 0))
            (global.set $jumped (i32.const 0))
            (return))))
      (else
        (block $done (loop $each
          (br_if $done (i32.ge_u (local.get $i) (global.get $boxes)))
          (local.set $b (call $box (local.get $i)))
          (local.set $bottom (i32.load offset=8 (local.get $b)))
          (if (i32.and (call $under (local.get $b) (global.get $x))
                (i32.and (i32.ge_s (local.get $bottom) (i32.add (global.get $y) (i32.const 1800)))
                         (i32.lt_s (local.get $bottom) (i32.add (local.get $ny) (i32.const 1800)))))
            (then
              (local.set $ny (i32.sub (local.get $bottom) (i32.const 1800)))
              (global.set $vy (i32.const 0))))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br $each)))))
    (global.set $y (local.get $ny))
    (global.set $air (i32.add (global.get $air) (i32.const 1))))
  (func $count (param $read i32) (result i32) (i32.load (local.get $read)))
  (func (export "step") (param $k i64) (local $n i32)
    (local.set $n (call $count (i32.const 0)))
    (if (local.get $n)
      (then (global.set $walk (i32.trunc_f64_s (f64.nearest (f64.mul (f64.const 100)
        (f64.load (i32.add (i32.const 16) (i32.mul (i32.sub (local.get $n) (i32.const 1)) (i32.const 16))))))))))
    (if (call $count (i32.const 264)) (then (global.set $buffer (i32.const 8))))
    (if (i64.ge_s (local.get $k) (global.get $opens)) (then (i32.store (i32.const 1040) (i32.const 1))))
    (if (i32.and (i32.ne (call $count (i32.const 528)) (i32.const 0))
          (i32.and (i32.eqz (global.get $air)) (i32.eqz (i32.or (global.get $climb) (global.get $arc)))))
      (then (global.set $arc (i32.const 1)) (global.set $ax (global.get $x)) (global.set $ay (global.get $y))))
    (block $moved
      (if (global.get $arc) (then (call $arcing) (br $moved)))
      (if (global.get $climb) (then (call $climbing) (br $moved)))
      (call $walk)
      (if (global.get $climb) (then (br $moved)))
      (if (i32.and (i32.gt_s (global.get $buffer) (i32.const 0))
            (i32.and (i32.eqz (global.get $jumped)) (i32.le_s (global.get $air) (i32.const 6))))
        (then
          (global.set $vy (i32.const 90))
          (global.set $jumped (i32.const 1))
          (global.set $buffer (i32.const 0))
          (global.set $air (i32.const 1))))
      (call $fall))
    (if (i32.gt_s (global.get $buffer) (i32.const 0)) (then (global.set $buffer (i32.sub (global.get $buffer) (i32.const 1)))))
    (i32.store (i32.const 1024) (global.get $x))
    (i32.store (i32.const 1028) (global.get $y))
    (i32.store (i32.const 1032)
      (select (i32.const 3) (select (i32.const 2) (select (i32.const 0) (i32.const 1) (i32.eqz (global.get $air))) (global.get $climb)) (global.get $arc))))
)
