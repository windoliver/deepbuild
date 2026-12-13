;; The logic guide's two-seat arena match (deep_kinds search "rollback window"): a match whose
;; window is the largest net.budget passes on each host it plays on, or 0, lockstep, when none
;; does, since the class's frame CPU stays as it is. Its step is heavy on purpose: every step it
;; recounts each seat's painted cells over the whole grid and folds the grid into a digest, 120
;; rounds of a multiply a cell, so rolling back more than a step in one frame costs more than a
;; frame.
;; The item `arena` reads four sliders: move1 and move2 (-1 to 1: each entry sets its seat's mover
;; moving at 6 m/s that way, until the next) and fire1 and fire2 (each entry one shot, which paints
;; a 9 by 9 square round its seat's mover). Only seat 1's player moves and fires for seat 1, and
;; only seat 2's for seat 2; any other entry changes nothing. Each step each mover paints the cell
;; under it. It writes `movers`, each mover's x in mm; `shots`, each seat's shots so far; and
;; `cover`, each seat's painted cells, recounted over the grid every step; and `digest`, the grid
;; folded cell by cell, each cell added and then multiplied 120 times by the digest's key.
;; Region map: reads move1 at 0, move2 at 264, fire1 at 528, fire2 at 792 (each a u32 count, 4
;; zero bytes, then 16 entries of a u32 player, 4 zero bytes and an f64), the step's seed at 1056;
;; writes movers at 2048 (two i32s), shots at 2056, cover at 2064, digest at 2072. Each mover's
;; speed at 3072; the digest's key at 3084; the grid, a byte a cell (0, or the seat that painted it
;; last), row by row from 4096.
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 2048))
  ;; The grid's side in cells, a cell 0.1 m across; seat 1's mover runs along row 32, seat 2's
  ;; along row 96.
  (global $side i32 (i32.const 128))
  (func (export "init") (param i64)
    (i32.store (i32.const 2048) (i32.const 3200))
    (i32.store (i32.const 2052) (i32.const 9600))
    (i32.store (i32.const 3084) (i32.const 0x9e3779b1)))
  (func $paint (param $col i32) (param $row i32) (param $seat i32)
    (if (i32.and (i32.lt_u (local.get $col) (global.get $side)) (i32.lt_u (local.get $row) (global.get $side)))
      (then (i32.store8 (i32.add (i32.const 4096) (i32.add (i32.mul (local.get $row) (global.get $side)) (local.get $col))) (local.get $seat)))))
  (func $row (param $seat i32) (result i32) (select (i32.const 32) (i32.const 96) (i32.eq (local.get $seat) (i32.const 1))))
  (func $col (param $seat i32) (result i32)
    (i32.div_s (i32.load (i32.add (i32.const 2044) (i32.shl (local.get $seat) (i32.const 2)))) (i32.const 100)))
  ;; Forty rounds of a multiply by the key, each on the last's product.
  (func $mix (param $d i32) (param $key i32) (result i32)
    (local.set $d (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (local.get $d)
      (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key))
      (local.get $key)) (local.get $key)) (local.get $key)))
    (local.set $d (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (local.get $d)
      (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key))
      (local.get $key)) (local.get $key)) (local.get $key)))
    (local.set $d (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (local.get $d)
      (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key))
      (local.get $key)) (local.get $key)) (local.get $key)))
    (local.set $d (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (local.get $d)
      (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key))
      (local.get $key)) (local.get $key)) (local.get $key)))
    (local.set $d (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (i32.mul (local.get $d)
      (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key)) (local.get $key))
      (local.get $key)) (local.get $key)) (local.get $key)))
    (local.get $d))
  ;; A seat's entries on its move and fire controls, from its own player only.
  (func $seat (param $seat i32) (local $read i32) (local $n i32) (local $i i32) (local $e i32) (local $dx i32) (local $dy i32)
    (local.set $read (i32.mul (i32.sub (local.get $seat) (i32.const 1)) (i32.const 264)))
    (local.set $n (i32.load (local.get $read)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $e (i32.add (i32.add (local.get $read) (i32.const 8)) (i32.mul (local.get $i) (i32.const 16))))
      (if (i32.eq (i32.load (local.get $e)) (local.get $seat))
        (then (i32.store (i32.add (i32.const 3068) (i32.shl (local.get $seat) (i32.const 2)))
          (i32.trunc_f64_s (f64.nearest (f64.mul (f64.load offset=8 (local.get $e)) (f64.const 100)))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (local.set $read (i32.add (local.get $read) (i32.const 528)))
    (local.set $n (i32.load (local.get $read)))
    (local.set $i (i32.const 0))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $e (i32.add (i32.add (local.get $read) (i32.const 8)) (i32.mul (local.get $i) (i32.const 16))))
      (if (i32.eq (i32.load (local.get $e)) (local.get $seat))
        (then
          (i32.store (i32.add (i32.const 2052) (i32.shl (local.get $seat) (i32.const 2)))
            (i32.add (i32.load (i32.add (i32.const 2052) (i32.shl (local.get $seat) (i32.const 2)))) (i32.const 1)))
          (local.set $dy (i32.const -4))
          (block $rows (loop $r
            (br_if $rows (i32.gt_s (local.get $dy) (i32.const 4)))
            (local.set $dx (i32.const -4))
            (block $cols (loop $c
              (br_if $cols (i32.gt_s (local.get $dx) (i32.const 4)))
              (call $paint (i32.add (call $col (local.get $seat)) (local.get $dx)) (i32.add (call $row (local.get $seat)) (local.get $dy)) (local.get $seat))
              (local.set $dx (i32.add (local.get $dx) (i32.const 1)))
              (br $c)))
            (local.set $dy (i32.add (local.get $dy) (i32.const 1)))
            (br $r)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each))))
  ;; A mover moves at its speed and stays on the grid.
  (func $move (param $seat i32) (local $at i32) (local $x i32)
    (local.set $at (i32.add (i32.const 2044) (i32.shl (local.get $seat) (i32.const 2))))
    (local.set $x (i32.add (i32.load (local.get $at)) (i32.load (i32.add (i32.const 3068) (i32.shl (local.get $seat) (i32.const 2))))))
    (if (i32.lt_s (local.get $x) (i32.const 0)) (then (local.set $x (i32.const 0))))
    (if (i32.ge_s (local.get $x) (i32.mul (global.get $side) (i32.const 100)))
      (then (local.set $x (i32.sub (i32.mul (global.get $side) (i32.const 100)) (i32.const 1)))))
    (i32.store (local.get $at) (local.get $x))
    (call $paint (call $col (local.get $seat)) (call $row (local.get $seat)) (local.get $seat)))
  (func (export "step") (param $k i64) (local $at i32) (local $end i32) (local $one i32) (local $two i32) (local $v i32)
    (local $key i32) (local $d i32)
    (call $seat (i32.const 1))
    (call $seat (i32.const 2))
    (call $move (i32.const 1))
    (call $move (i32.const 2))
    (local.set $key (i32.load (i32.const 3084)))
    (local.set $at (i32.const 4096))
    (local.set $end (i32.add (i32.const 4096) (i32.mul (global.get $side) (global.get $side))))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $at) (local.get $end)))
      (local.set $v (i32.load8_u (local.get $at)))
      (local.set $one (i32.add (local.get $one) (i32.eq (local.get $v) (i32.const 1))))
      (local.set $two (i32.add (local.get $two) (i32.eq (local.get $v) (i32.const 2))))
      (local.set $d (call $mix (call $mix (call $mix (i32.add (local.get $d) (local.get $v)) (local.get $key))
        (local.get $key)) (local.get $key)))
      (local.set $at (i32.add (local.get $at) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const 2064) (local.get $one))
    (i32.store (i32.const 2068) (local.get $two))
    (i32.store (i32.const 2072) (local.get $d)))
)
