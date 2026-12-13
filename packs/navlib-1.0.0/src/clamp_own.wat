(module
  (import "env" "__linear_memory" (memory 256 256))
  (import "lib:nav.astar" "clamp" (func $clamp (param i32 f64 f64 f64 f64 f64 f64 i32) (result i32)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 65536))
  (global (export "assets_at") i32 (i32.const 4194304))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const 65536) (call $clamp (i32.const 4194308) (f64.const 0.6) (f64.const 0.0) (f64.const 5.0) (f64.const 1.0) (f64.const 0.0) (f64.const 7.3) (i32.const 65544)))))