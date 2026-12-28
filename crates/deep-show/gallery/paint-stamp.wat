;; The logic guide's paint stamp split across steps (deep_kinds search "paint stamp"): a stamp
;; claims every cell within its radius of its centre in rings, nearest the centre first by squared
;; distance in cells, ties by row then column, and takes a fixed number of its cells a step, its
;; share, on the grid or off it, so a step costs the same wherever the stamp lands. Its progress is memory, so checkpoints, saves and seeks
;; hold it, and the cells and their order are the same on every host, at any step rate and whatever
;; step its entry lands in. Its math is integer only.
;; The item `stamp` reads one control, stamp: each entry stamps at the cell its value names, y * 96
;; + x; an entry while a stamp is still claiming is dropped. It writes `grid`, a 96 by 96 grid row by
;; row (0 unclaimed, else the claim's number, the first cell claimed 1), `claimed`, the cells
;; claimed so far, and `done`, 1 once the stamp has claimed every cell.
;; Region map: reads stamp at 0 (a u32 count, 4 zero bytes, then 16 entries of a u32 player, 4 zero
;; bytes and an f64), the step's seed at 264; writes grid at 1024 (9,216 i32s), claimed at 37,888,
;; done at 37,896.
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  ;; The share: the stamp's cells a step takes, claiming those on the grid. With it at least the
  ;; stamp's cell count, one step claims every cell.
  (global $share i32 (i32.const 900))
  ;; The stamp's radius, squared, in cells.
  (global $radius2 i32 (i32.const 1100))
  ;; Progress: 1 while claiming; the centre; the ring (a squared distance) and its root; the row's
  ;; offset from the centre; and 1 when the row's right-hand cell is next.
  (global $active (mut i32) (i32.const 0))
  (global $cx (mut i32) (i32.const 0))
  (global $cy (mut i32) (i32.const 0))
  (global $d2 (mut i32) (i32.const 0))
  (global $r (mut i32) (i32.const 0))
  (global $dy (mut i32) (i32.const 0))
  (global $right (mut i32) (i32.const 0))
  ;; The cells claimed so far, kept here as well as at 37,888 so a claim reads no memory.
  (global $claimed (mut i32) (i32.const 0))
  (func (export "init") (param i64))
  ;; The largest r with r * r <= n, by bisection: a root in a 96-cell grid is under 64.
  (func $isqrt (param $n i32) (result i32) (local $lo i32) (local $hi i32) (local $mid i32)
    (local.set $hi (i32.const 64))
    (block $done (loop $halve
      (br_if $done (i32.le_u (i32.sub (local.get $hi) (local.get $lo)) (i32.const 1)))
      (local.set $mid (i32.shr_u (i32.add (local.get $lo) (local.get $hi)) (i32.const 1)))
      (if (i32.le_u (i32.mul (local.get $mid) (local.get $mid)) (local.get $n))
        (then (local.set $lo (local.get $mid)))
        (else (local.set $hi (local.get $mid))))
      (br $halve)))
    (local.get $lo))
  ;; Claims the cell at (x, y) if it lies in the grid.
  (func $claim (param $x i32) (param $y i32) (local $n i32)
    (if (i32.and (i32.lt_u (local.get $x) (i32.const 96)) (i32.lt_u (local.get $y) (i32.const 96)))
      (then
        (local.set $n (i32.add (global.get $claimed) (i32.const 1)))
        (global.set $claimed (local.get $n))
        (i32.store (i32.const 37888) (local.get $n))
        (i32.store (i32.add (i32.const 1024) (i32.shl (i32.add (i32.mul (local.get $y) (i32.const 96)) (local.get $x)) (i32.const 2))) (local.get $n)))))
  (func (export "step") (param $k i64) (local $i i32) (local $n i32) (local $v i32) (local $left i32) (local $rem i32) (local $dx i32)
    (local.set $n (i32.load (i32.const 0)))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $i) (local.get $n)))
      (if (i32.eqz (global.get $active))
        (then
          (local.set $v (i32.trunc_f64_s (f64.load (i32.add (i32.const 16) (i32.mul (local.get $i) (i32.const 16))))))
          (global.set $cx (i32.rem_u (local.get $v) (i32.const 96)))
          (global.set $cy (i32.div_u (local.get $v) (i32.const 96)))
          (global.set $d2 (i32.const 0))
          (global.set $r (i32.const 0))
          (global.set $dy (i32.const 0))
          (global.set $right (i32.const 0))
          (global.set $active (i32.const 1))
          (i32.store (i32.const 37896) (i32.const 0))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (if (i32.eqz (global.get $active)) (then (return)))
    (local.set $left (global.get $share))
    (block $out (loop $next
      (br_if $out (i32.eqz (local.get $left)))
      (if (i32.gt_s (global.get $d2) (global.get $radius2))
        (then
          (global.set $active (i32.const 0))
          (i32.store (i32.const 37896) (i32.const 1))
          (br $out)))
      ;; Past the ring's last row: the next ring, from its first row.
      (if (i32.gt_s (global.get $dy) (global.get $r))
        (then
          (global.set $d2 (i32.add (global.get $d2) (i32.const 1)))
          (global.set $r (call $isqrt (global.get $d2)))
          (global.set $dy (i32.sub (i32.const 0) (global.get $r)))
          (global.set $right (i32.const 0))
          (br $next)))
      (local.set $rem (i32.sub (global.get $d2) (i32.mul (global.get $dy) (global.get $dy))))
      (local.set $dx (call $isqrt (local.get $rem)))
      ;; No cell of this ring in this row.
      (if (i32.ne (i32.mul (local.get $dx) (local.get $dx)) (local.get $rem))
        (then
          (global.set $dy (i32.add (global.get $dy) (i32.const 1)))
          (br $next)))
      (if (i32.eqz (global.get $right))
        (then
          (call $claim (i32.sub (global.get $cx) (local.get $dx)) (i32.add (global.get $cy) (global.get $dy)))
          (local.set $left (i32.sub (local.get $left) (i32.const 1)))
          (if (local.get $dx)
            (then (global.set $right (i32.const 1)))
            (else (global.set $dy (i32.add (global.get $dy) (i32.const 1))))))
        (else
          (call $claim (i32.add (global.get $cx) (local.get $dx)) (i32.add (global.get $cy) (global.get $dy)))
          (local.set $left (i32.sub (local.get $left) (i32.const 1)))
          (global.set $right (i32.const 0))
          (global.set $dy (i32.add (global.get $dy) (i32.const 1)))))
      (br $next))))
)
