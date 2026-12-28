(module
  (import "wasi_snapshot_preview1" "clock_time_get" (func (param i32 i64 i32) (result i32)))
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param i64))
  (func (export "step") (param i64)
    (drop (call 0 (i32.const 0) (i64.const 0) (i32.const 2048)))
    (f64.store (i32.const 1024) (f64.div (f64.convert_i64_u (i64.load (i32.const 2048))) (f64.const 1000000000)))))
