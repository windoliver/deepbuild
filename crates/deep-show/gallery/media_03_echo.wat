(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $ago i32)
    (local.set $ago (i32.load (i32.const 1024)))
    (if (i32.and (i32.load (i32.const 0)) (i32.eqz (i32.load (i32.const 1040))))
      (then
        (if (i32.and (i32.ge_u (local.get $ago) (i32.const 28)) (i32.le_u (local.get $ago) (i32.const 34)))
          (then (i32.store (i32.const 1032) (i32.add (i32.load (i32.const 1032)) (i32.const 1)))))
        (local.set $ago (i32.const 1)))
      (else
        (if (i32.and (i32.gt_u (local.get $ago) (i32.const 0)) (i32.lt_u (local.get $ago) (i32.const 120)))
          (then (local.set $ago (i32.add (local.get $ago) (i32.const 1)))))))
    (i32.store (i32.const 1024) (local.get $ago))
    (i32.store (i32.const 1040) (i32.ge_s (i32.load (i32.const 1032)) (i32.const 4)))))
