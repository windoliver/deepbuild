(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 2048))
  (func (export "init") (param $seed i64))
  (func $flip (param $i i32)
    (local $at i32)
    (if (i32.lt_u (local.get $i) (i32.const 5))
      (then
        (local.set $at (i32.add (i32.const 2048) (i32.shl (local.get $i) (i32.const 2))))
        (i32.store (local.get $at) (i32.xor (i32.load (local.get $at)) (i32.const 1))))))
  (func (export "step") (param $k i64)
    (local $i i32) (local $lit i32)
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (i32.const 5)))
      (if (i32.and (i32.load (i32.mul (local.get $i) (i32.const 264))) (i32.const 1))
        (then
          (call $flip (i32.sub (local.get $i) (i32.const 1)))
          (call $flip (local.get $i))
          (call $flip (i32.add (local.get $i) (i32.const 1)))))
      (local.set $lit (i32.add (local.get $lit) (i32.load (i32.add (i32.const 2048) (i32.shl (local.get $i) (i32.const 2))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const 2072) (i32.eq (local.get $lit) (i32.const 5)))))
