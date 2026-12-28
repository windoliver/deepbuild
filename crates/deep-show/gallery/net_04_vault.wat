(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param $seed i64)
    (local $i i32) (local $r i64)
    (local.set $r (local.get $seed))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (i32.const 16)))
        (local.set $r (i64.add (i64.mul (local.get $r) (i64.const 6364136223846793005)) (i64.const 1442695040888963407)))
        (i32.store (i32.add (i32.const 1024) (i32.shl (local.get $i) (i32.const 2)))
          (i32.add (i32.const 1) (i32.wrap_i64 (i64.rem_u (i64.shr_u (local.get $r) (i64.const 33)) (i64.const 9)))))
        (i32.store (i32.add (i32.const 1088) (i32.shl (local.get $i) (i32.const 2))) (i32.add (local.get $i) (i32.const 1)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each))))
  (func (export "step") (param $k i64)
    (local $n i32) (local $i i32) (local $e i32) (local $at i32) (local $v i32)
    (local.set $n (i32.load (i32.const 0)))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
        (local.set $e (i32.add (i32.const 8) (i32.shl (local.get $i) (i32.const 4))))
        (local.set $at (i32.shl (i32.sub (i32.load (local.get $e)) (i32.const 1)) (i32.const 2)))
        (local.set $v (i32.trunc_sat_f64_s (f64.load (i32.add (local.get $e) (i32.const 8)))))
        (if (i32.lt_u (local.get $at) (i32.const 64))
          (then
            (i32.store (i32.add (i32.const 1152) (local.get $at)) (local.get $v))
            (if (i32.eq (local.get $v) (i32.load (i32.add (i32.const 1024) (local.get $at))))
              (then (i32.store (i32.add (i32.const 1216) (local.get $at)) (i32.const 1))))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))))
