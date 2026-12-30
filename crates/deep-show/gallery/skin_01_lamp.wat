(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 8192))
  (global $x (mut f64) (f64.const -1.2))
  (global $way (mut f64) (f64.const 0.02))
  (global $caught (mut i32) (i32.const 0))
  (global $done (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (global.set $x (f64.add (global.get $x) (global.get $way)))
    (if (f64.ge (f64.abs (global.get $x)) (f64.const 1.2))
      (then
        (global.set $done (i32.const 0))
        (global.set $way (f64.copysign (f64.const 0.02) (f64.neg (global.get $x))))))
    (if (i32.and
          (i32.and (i32.ne (i32.load (i32.const 0)) (i32.const 0)) (i32.eqz (global.get $done)))
          (f64.lt (f64.abs (global.get $x)) (f64.const 0.3)))
      (then
        (global.set $done (i32.const 1))
        (global.set $caught (i32.add (global.get $caught) (i32.const 1)))))
    (f64.store (i32.const 8192) (global.get $x))
    (i32.store (i32.const 8200) (global.get $caught))
    (i32.store (i32.const 8208) (i32.ge_u (global.get $caught) (i32.const 3)))))
