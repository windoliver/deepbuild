(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 2048))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $j i32) (local $row i32) (local $kind i32) (local $pair i32)
    (block $done
      (loop $rows
        (br_if $done (i32.ge_u (local.get $j) (i32.load (i32.const 0))))
        (local.set $row (i32.add (i32.const 8) (i32.shl (local.get $j) (i32.const 6))))
        (local.set $kind (i32.load offset=4 (local.get $row)))
        (local.set $pair (i32.add (i32.load offset=8 (local.get $row)) (i32.load offset=12 (local.get $row))))
        (if (i32.eqz (i32.or (i32.load (i32.const 2048)) (i32.load (i32.const 2056))))
          (then
            (if (i32.and (i32.eq (local.get $kind) (i32.const 4)) (i32.eq (local.get $pair) (i32.const 1)))
              (then (i32.store (i32.const 2048) (i32.const 1))))
            (if (i32.and (i32.eqz (local.get $kind)) (i32.eq (local.get $pair) (i32.const 4)))
              (then (i32.store (i32.const 2056) (i32.const 1))))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $rows)))))
