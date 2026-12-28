(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 8192))
  (global (export "emits_at") i32 (i32.const 12288))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const 12288) (i32.const 0))
    (if (i32.and (i32.load (i32.const 0)) (f64.lt (f64.load (i32.const 8192)) (f64.const 5)))
      (then
        (f64.store (i32.const 8192) (f64.add (f64.load (i32.const 8192)) (f64.const 1)))
        (i32.store (i32.const 12288) (i32.const 1))
        (i32.store (i32.const 8200) (f64.ge (f64.load (i32.const 8192)) (f64.const 5)))))))
