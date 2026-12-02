(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 2048))
  (global $first (mut i32) (i32.const -1))
  (global $second (mut i32) (i32.const -1))
  (global $hide (mut i64) (i64.const 0))
  (func $up (param $i i32) (result i32) (i32.add (i32.const 2048) (i32.shl (local.get $i) (i32.const 2))))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $i i32)
    (if (i32.ge_s (global.get $second) (i32.const 0))
      (then
        (br_if 0 (i64.lt_u (local.get $k) (global.get $hide)))
        (i32.store (call $up (global.get $first)) (i32.const 0))
        (i32.store (call $up (global.get $second)) (i32.const 0))
        (global.set $first (i32.const -1))
        (global.set $second (i32.const -1))))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (i32.const 4)))
      (if (i32.and (i32.ne (i32.load (i32.mul (local.get $i) (i32.const 264))) (i32.const 0)) (i32.eqz (i32.load (call $up (local.get $i)))))
        (then
          (i32.store (call $up (local.get $i)) (i32.const 1))
          (if (i32.lt_s (global.get $first) (i32.const 0))
            (then (global.set $first (local.get $i)))
            (else
              (if (i32.eq (i32.load8_u (i32.add (i32.const 4096) (local.get $i))) (i32.load8_u (i32.add (i32.const 4096) (global.get $first))))
                (then
                  (i32.store (i32.const 2064) (i32.add (i32.load (i32.const 2064)) (i32.const 1)))
                  (global.set $first (i32.const -1)))
                (else
                  (global.set $second (local.get $i))
                  (global.set $hide (i64.add (local.get $k) (i64.const 30)))))
              (br $done)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const 2072) (i32.eq (i32.load (i32.const 2064)) (i32.const 2))))
  (data (i32.const 4096) "\00\01\01\00"))
