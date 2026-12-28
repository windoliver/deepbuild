(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $swing i32)
    (local.set $swing (i32.load (i32.const 1032)))
    (if (i32.load (i32.const 0))
      (then
        (i32.store (i32.const 1024) (i32.add (i32.load (i32.const 1024)) (i32.const 1)))
        (local.set $swing (i32.const 30)))
      (else
        (if (local.get $swing)
          (then (local.set $swing (i32.sub (local.get $swing) (i32.const 1)))))))
    (i32.store (i32.const 1032) (local.get $swing))
    (i32.store (i32.const 1040) (i32.ge_s (i32.load (i32.const 1024)) (i32.const 5)))))
