(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 8192))
  (global (export "emits_at") i32 (i32.const 12288))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const 12288) (i32.const 0))
    (i32.store (i32.const 12300) (i32.const 0))
    (if (i32.load (i32.const 16000))
      (then
        (i32.store (i32.const 16000) (i32.sub (i32.load (i32.const 16000)) (i32.const 1)))
        (f64.store (i32.const 8200) (f64.div (f64.convert_i32_u (i32.sub (i32.const 30) (i32.load (i32.const 16000)))) (f64.const 30)))
        (if (i32.eqz (i32.load (i32.const 16000)))
          (then
            (f64.store (i32.const 8200) (f64.const 0))
            (f64.store (i32.const 8192) (f64.add (f64.load (i32.const 8192)) (f64.const 1)))
            (i32.store (i32.const 12300) (i32.const 1))
            (i32.store (i32.const 8208) (f64.ge (f64.load (i32.const 8192)) (f64.const 4)))))
        (return)))
    (if (i32.and (i32.load (i32.const 0)) (i32.eqz (i32.load (i32.const 8208))))
      (then
        (i32.store (i32.const 16000) (i32.const 30))
        (i32.store (i32.const 12288) (i32.const 1))))))
